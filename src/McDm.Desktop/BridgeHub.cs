using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Windows;
using System.Windows.Threading;
using McDm.Core;
using Microsoft.Web.WebView2.Wpf;
using Forms = System.Windows.Forms;

namespace McDm.Desktop;

public sealed class BridgeHub : IDisposable
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        Converters = { new JsonStringEnumConverter() },
    };

    private readonly WebHostWindow _window;
    private readonly IWebView2 _webView;
    private readonly DownloadManager _manager;
    private readonly DesktopSettings _settings;
    private readonly int _bridgePort;
    private readonly DispatcherTimer _tickTimer;
    private readonly double[] _speedHistory = new double[48];
    private long _cachedDiskFree;
    private string? _cachedDiskRoot;
    private DateTime _diskCheckedUtc = DateTime.MinValue;
    private UpdateInfo? _latestUpdate;
    private bool _disposed;
    private bool _hadActive;
    private int _lastStateFingerprint;
    private readonly object _saveLock = new();
    private CancellationTokenSource? _saveCts;
    private bool _saveDirty;

    public BridgeHub(
        WebHostWindow window,
        IWebView2 webView,
        DownloadManager manager,
        DesktopSettings settings,
        int bridgePort)
    {
        _window = window;
        _webView = webView;
        _manager = manager;
        _settings = settings;
        _bridgePort = bridgePort;

        _lastStateFingerprint = ComputeStatusFingerprint();
        _hadActive = _manager.Items.Any(i => i.Status is DownloadStatus.Downloading or DownloadStatus.Queued);
        _tickTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(250) };
        _tickTimer.Tick += (_, _) =>
        {
            bool hasActive = _manager.Items.Any(i => i.Status is DownloadStatus.Downloading or DownloadStatus.Queued);
            int sig = ComputeStatusFingerprint();
            bool changed = hasActive || _hadActive || sig != _lastStateFingerprint;
            if (!hasActive && _speedHistory[^1] > 0)
            {
                Array.Copy(_speedHistory, 1, _speedHistory, 0, _speedHistory.Length - 1);
                _speedHistory[^1] = 0;
                changed = true;
            }
            _hadActive = hasActive;
            _lastStateFingerprint = sig;
            if (changed)
                PushStateNow();
        };
        _tickTimer.Start();

        _manager.Items.CollectionChanged += OnItemsCollectionChanged;
        _manager.ItemCompleted += OnItemCompleted;
    }

    private void OnItemsCollectionChanged(object? sender, System.Collections.Specialized.NotifyCollectionChangedEventArgs e)
    {
        if (!_disposed) _window.Dispatcher.BeginInvoke(PushStateNow);
    }

    private void OnItemCompleted(DownloadItem _)
    {
        if (!_disposed) _window.Dispatcher.BeginInvoke(PushStateNow);
    }

    private int ComputeStatusFingerprint()
    {
        var hc = new HashCode();
        hc.Add(_manager.Items.Count);
        foreach (var item in _manager.Items)
        {
            hc.Add(item.Id);
            hc.Add(item.Status);
            hc.Add(item.Stage);
            hc.Add(item.ScanResult);
            hc.Add(item.Error);
            hc.Add(item.FileName);
            if (item.Status != DownloadStatus.Downloading)
                hc.Add(item.DownloadedBytes);
        }
        return hc.ToHashCode();
    }

    public void SetUpdateInfo(UpdateInfo? info)
    {
        _latestUpdate = info;
        PushStateNow();
    }

    public void PushToast(string kind, string text)
    {
        PostEvent("toast", new
        {
            id = $"t-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
            kind,
            text,
        });
    }

    public void PushStateNow()
    {
        if (_disposed || _webView.CoreWebView2 == null) return;
        _lastStateFingerprint = ComputeStatusFingerprint();
        PostEvent("state:update", BuildStateSnapshot());
    }

    public async Task HandleWebMessageAsync(string rawJson)
    {
        string? id = null;
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            id = root.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
            var method = root.TryGetProperty("method", out var mEl) ? mEl.GetString() ?? "" : "";
            var hasParams = root.TryGetProperty("params", out var pEl);
            var p = hasParams ? pEl : default;

            object? result = method switch
            {
                "app:getState" => BuildStateSnapshot(),
                "window:drag" => Exec(() => _window.BeginNativeDrag()),
                "window:minimize" => Exec(() => _ = _window.MinimizeAnimatedAsync()),
                "window:maximize" => Exec(() => _window.WindowState = _window.WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized),
                "window:close" => Exec(() => _window.Close()),
                "download:pause" => ExecIds(p, ids => { foreach (var itemId in ids) _manager.Pause(itemId); PushStateNow(); }),
                "download:resume" => ExecIds(p, ids => { foreach (var itemId in ids) _manager.Resume(itemId); PushStateNow(); }),
                "download:cancel" => ExecIds(p, ids => { foreach (var itemId in ids) _manager.Cancel(itemId); PushStateNow(); }),
                "download:remove" => HandleRemove(p),
                "download:pauseAll" => Exec(() => { _manager.PauseAll(); PushStateNow(); }),
                "download:resumeAll" => Exec(() => { _manager.ResumeAll(); PushStateNow(); }),
                "download:addBatch" => HandleAddBatch(p),
                "download:paste" => HandlePaste(),
                "download:scan" => await HandleScanAsync(p),
                "download:openFile" => HandleOpenFile(p),
                "download:openFolder" => HandleOpenFolder(p),
                "settings:speedLimit" => HandleSpeedLimit(p),
                "settings:update" => HandleSettingsUpdate(p),
                "av:detect" => await DetectAntivirusAsync(),
                "dialog:browseFolder" => BrowseFolder(p),
                "app:openBrowserSetup" => OpenBrowserSetup(),
                "app:openUpdate" => OpenUpdate(),
                _ => null,
            };

            if (!string.IsNullOrEmpty(id))
                SendResponse(id, result, null);
        }
        catch (Exception ex)
        {
            if (!string.IsNullOrEmpty(id))
                SendResponse(id, null, ex.Message);
        }
    }

    private object BuildStateSnapshot()
    {
        double totalSpeed = 0;
        int active = 0, queued = 0, paused = 0, completed = 0;
        var items = new List<object>(_manager.Items.Count);

        foreach (var item in _manager.Items)
        {
            switch (item.Status)
            {
                case DownloadStatus.Downloading:
                    active++;
                    totalSpeed += item.Speed;
                    break;
                case DownloadStatus.Queued:
                    queued++;
                    break;
                case DownloadStatus.Paused:
                    paused++;
                    break;
                case DownloadStatus.Completed:
                    completed++;
                    break;
            }

            string cat = item.Request != null
                ? CategoryHelper.GetCategorySubfolder(item.Request, item.FileName)
                : CategoryHelper.GetCategorySubfolder(item.FileName, null, DownloadKind.File);

            items.Add(new
            {
                id = item.Id,
                fileName = item.FileName,
                displayName = item.DisplayName,
                url = item.Request?.Url ?? "",
                savePath = item.SavePath,
                directory = item.Directory,
                kind = item.Request?.Kind ?? DownloadKind.File,
                category = cat,
                status = item.Status,
                totalBytes = item.TotalBytes,
                downloadedBytes = item.DownloadedBytes,
                progress = item.Progress,
                speed = item.Speed,
                activeConnections = item.ActiveConnections,
                supportsRanges = item.SupportsRanges,
                stage = item.Stage,
                error = item.Error,
                scanResult = item.ScanResult,
                etaSeconds = item.Eta?.TotalSeconds,
                isTotalEstimated = item.IsTotalEstimated,
                createdAt = item.CreatedAt.ToString("O"),
            });
        }

        Array.Copy(_speedHistory, 1, _speedHistory, 0, _speedHistory.Length - 1);
        _speedHistory[^1] = totalSpeed;

        return new
        {
            items,
            totalSpeed,
            activeCount = active,
            queuedCount = queued,
            pausedCount = paused,
            completedCount = completed,
            speedHistory = (double[])_speedHistory.Clone(),
            diskFreeBytes = GetDiskFreeBytes(),
            defaultDirectory = _manager.DefaultDownloadDirectory,
            bridgePort = _bridgePort,
            version = UpdateChecker.CurrentVersion,
            settings = new
            {
                downloadDirectory = _settings.DownloadDirectory,
                connectionsPerDownload = _settings.ConnectionsPerDownload,
                maxConcurrentDownloads = _settings.MaxConcurrentDownloads,
                speedLimitKbps = _settings.SpeedLimitKbps,
                minCaptureSizeMb = _settings.MinCaptureSizeMb,
                capturedExtensions = _settings.CapturedExtensions,
                preferredVideoFormat = _settings.PreferredVideoFormat,
                maxVideoResolution = _settings.MaxVideoResolution,
                language = _settings.Language,
                appTheme = _settings.AppTheme,
                accentColor = _settings.AccentColor,
                animationLevel = _settings.AnimationLevel,
                startWithWindows = _settings.StartWithWindows,
                clipboardWatcherEnabled = _settings.ClipboardWatcherEnabled,
                notificationsEnabled = _settings.NotificationsEnabled,
                autoCategorizeSubfolders = _settings.AutoCategorizeSubfolders,
                virusScanEnabled = _settings.VirusScanEnabled,
                schedulerEnabled = _settings.SchedulerEnabled,
                schedulerStartTime = _settings.SchedulerStartTime,
                schedulerStopTime = _settings.SchedulerStopTime,
                schedulerAutoResume = _settings.SchedulerAutoResume,
                schedulerAutoPause = _settings.SchedulerAutoPause,
            },
            updateAvailable = _latestUpdate is { HasUpdate: true } u
                ? new { hasUpdate = true, latestVersion = u.LatestVersion, releaseUrl = u.ReleaseUrl, releaseNotes = u.ReleaseNotes }
                : null,
        };
    }

    private long GetDiskFreeBytes()
    {
        var dir = _settings.DownloadDirectory;
        var root = Path.GetPathRoot(dir) ?? "C:\\";
        if (_cachedDiskRoot == root && (DateTime.UtcNow - _diskCheckedUtc).TotalSeconds < 5)
            return _cachedDiskFree;
        try
        {
            var drive = new DriveInfo(root);
            if (drive.IsReady)
            {
                _cachedDiskFree = drive.AvailableFreeSpace;
                _cachedDiskRoot = root;
                _diskCheckedUtc = DateTime.UtcNow;
                return _cachedDiskFree;
            }
        }
        catch { }
        return _cachedDiskFree;
    }

    private static bool Exec(Action action)
    {
        action();
        return true;
    }

    private static bool ExecIds(JsonElement p, Action<string[]> action)
    {
        if (p.ValueKind == JsonValueKind.Object && p.TryGetProperty("ids", out var idsEl) && idsEl.ValueKind == JsonValueKind.Array)
        {
            var ids = idsEl.EnumerateArray().Select(x => x.GetString()).Where(x => !string.IsNullOrEmpty(x)).Cast<string>().ToArray();
            action(ids);
        }
        return true;
    }

    private bool HandleRemove(JsonElement p)
    {
        bool deleteFile = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("deleteFile", out var df) && df.ValueKind == JsonValueKind.True;
        return ExecIds(p, ids =>
        {
            foreach (var itemId in ids) _manager.Remove(itemId, deleteFile);
            PushStateNow();
        });
    }

    private bool HandleAddBatch(JsonElement p)
    {
        if (p.ValueKind != JsonValueKind.Object || !p.TryGetProperty("urls", out var urlsEl) || urlsEl.ValueKind != JsonValueKind.Array)
            return false;

        string? dir = p.TryGetProperty("directory", out var dirEl) ? dirEl.GetString() : null;
        if (string.IsNullOrWhiteSpace(dir)) dir = null;

        int added = 0;
        foreach (var entry in urlsEl.EnumerateArray())
        {
            var raw = entry.GetString()?.Trim();
            if (string.IsNullOrWhiteSpace(raw)) continue;
            AddSingleUrl(raw, dir);
            added++;
        }

        if (added > 0)
        {
            PushStateNow();
            PushToast("success", $"{added} download(s) started");
        }
        return added > 0;
    }

    private bool HandlePaste()
    {
        string text = "";
        try
        {
            if (System.Windows.Clipboard.ContainsText())
                text = System.Windows.Clipboard.GetText().Trim();
        }
        catch { }

        if (string.IsNullOrWhiteSpace(text))
        {
            PushToast("info", "Clipboard does not contain a link");
            return false;
        }

        var lines = text.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
        int added = 0;
        foreach (var line in lines)
        {
            var u = line.Trim();
            if (u.StartsWith("magnet:?", StringComparison.OrdinalIgnoreCase)
                || u.EndsWith(".torrent", StringComparison.OrdinalIgnoreCase)
                || (Uri.TryCreate(u, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https"))
            {
                AddSingleUrl(u, null);
                added++;
            }
        }

        if (added > 0)
        {
            PushStateNow();
            PushToast("success", $"{added} download(s) added from clipboard");
            return true;
        }

        PushToast("info", "No valid http/https/magnet URL found in clipboard");
        return false;
    }

    public void AddSingleUrl(string url, string? targetDir)
    {
        if (url.StartsWith("magnet:?", StringComparison.OrdinalIgnoreCase) || url.EndsWith(".torrent", StringComparison.OrdinalIgnoreCase))
        {
            _manager.Add(new DownloadRequest { Url = url, Directory = targetDir, Kind = DownloadKind.Torrent });
            return;
        }

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            return;

        bool isVideo = VideoDownloader.IsVideoUrl(url);
        _manager.Add(new DownloadRequest
        {
            Url = url,
            Directory = targetDir,
            Kind = isVideo ? DownloadKind.Video : DownloadKind.File,
            Container = _settings.PreferredVideoFormat,
            WriteSubtitles = isVideo,
            SubtitleLangs = isVideo ? "tr,en" : null,
        });
    }

    private async Task<bool> HandleScanAsync(JsonElement p)
    {
        var id = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
        if (string.IsNullOrWhiteSpace(id)) return false;
        await _manager.ScanExistingAsync(id);
        PushStateNow();
        return true;
    }

    private bool HandleOpenFile(JsonElement p)
    {
        var id = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
        var item = id != null ? _manager.Find(id) : null;
        if (item != null && !string.IsNullOrEmpty(item.SavePath) && (File.Exists(item.SavePath) || Directory.Exists(item.SavePath)))
        {
            Process.Start(new ProcessStartInfo(item.SavePath) { UseShellExecute = true });
            return true;
        }
        return false;
    }

    private bool HandleOpenFolder(JsonElement p)
    {
        var id = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
        var item = id != null ? _manager.Find(id) : null;
        if (item != null && !string.IsNullOrEmpty(item.SavePath))
        {
            if (File.Exists(item.SavePath))
            {
                Process.Start("explorer.exe", $"/select,\"{item.SavePath}\"");
                return true;
            }
            if (Directory.Exists(item.SavePath))
            {
                Process.Start("explorer.exe", $"\"{item.SavePath}\"");
                return true;
            }
        }
        Process.Start("explorer.exe", $"\"{_manager.DefaultDownloadDirectory}\"");
        return true;
    }

    private bool HandleSpeedLimit(JsonElement p)
    {
        int kbps = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("kbps", out var kEl) && kEl.TryGetInt32(out var v) ? Math.Max(0, v) : 0;
        _settings.SpeedLimitKbps = kbps;
        _manager.SpeedLimiter.BytesPerSecond = (long)kbps * 1024;
        ScheduleSettingsSave();
        return true;
    }

    private object HandleSettingsUpdate(JsonElement p)
    {
        if (p.ValueKind != JsonValueKind.Object || !p.TryGetProperty("settings", out var s) || s.ValueKind != JsonValueKind.Object)
            return false;

        bool needsStatePush = false;

        if (s.TryGetProperty("downloadDirectory", out var dd) && dd.GetString() is { Length: > 0 } dir && Directory.Exists(dir))
        {
            _settings.DownloadDirectory = dir;
            _manager.DefaultDownloadDirectory = dir;
            needsStatePush = true;
        }
        if (s.TryGetProperty("connectionsPerDownload", out var cpd) && cpd.TryGetInt32(out var cVal))
        {
            _settings.ConnectionsPerDownload = Math.Clamp(cVal, 1, 32);
            _manager.DefaultConnections = _settings.ConnectionsPerDownload;
            needsStatePush = true;
        }
        if (s.TryGetProperty("maxConcurrentDownloads", out var mcd) && mcd.TryGetInt32(out var mVal))
        {
            _settings.MaxConcurrentDownloads = Math.Clamp(mVal, 1, 10);
            _manager.MaxConcurrentDownloads = _settings.MaxConcurrentDownloads;
            needsStatePush = true;
        }
        if (s.TryGetProperty("speedLimitKbps", out var sl) && sl.TryGetInt32(out var slVal))
        {
            _settings.SpeedLimitKbps = Math.Max(0, slVal);
            _manager.SpeedLimiter.BytesPerSecond = (long)_settings.SpeedLimitKbps * 1024;
            needsStatePush = true;
        }
        if (s.TryGetProperty("minCaptureSizeMb", out var mcs) && mcs.TryGetInt32(out var mcsVal))
        {
            _settings.MinCaptureSizeMb = Math.Max(0, mcsVal);
            needsStatePush = true;
        }
        if (s.TryGetProperty("capturedExtensions", out var ce) && ce.GetString() is { } ceStr)
        {
            _settings.CapturedExtensions = ceStr;
            needsStatePush = true;
        }
        if (s.TryGetProperty("preferredVideoFormat", out var pvf) && pvf.GetString() is { Length: > 0 } pvfStr)
        {
            _settings.PreferredVideoFormat = pvfStr;
            needsStatePush = true;
        }
        if (s.TryGetProperty("maxVideoResolution", out var mvr) && mvr.TryGetInt32(out var mvrVal))
        {
            _settings.MaxVideoResolution = Math.Max(0, mvrVal);
            needsStatePush = true;
        }
        if (s.TryGetProperty("language", out var lng) && lng.GetString() is { Length: > 0 } lngStr)
        {
            _settings.Language = lngStr;
            needsStatePush = true;
        }
        if (s.TryGetProperty("appTheme", out var thm) && thm.GetString() is { Length: > 0 } thmStr)
        {
            _settings.AppTheme = string.Equals(thmStr, "dark", StringComparison.OrdinalIgnoreCase) ? "dark" : "light";
            _window.ApplyWindowTheme(_settings.AppTheme == "dark");
        }
        if (s.TryGetProperty("accentColor", out var acc) && acc.GetString() is { Length: > 0 } accStr)
            _settings.AccentColor = accStr;
        if (s.TryGetProperty("animationLevel", out var anim) && anim.GetString() is { Length: > 0 } animStr)
            _settings.AnimationLevel = animStr;
        if (s.TryGetProperty("startWithWindows", out var sww) && sww.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            _settings.StartWithWindows = sww.GetBoolean();
            try { App.SetStartup(_settings.StartWithWindows); } catch { }
            needsStatePush = true;
        }
        if (s.TryGetProperty("clipboardWatcherEnabled", out var cwe) && cwe.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            _settings.ClipboardWatcherEnabled = cwe.GetBoolean();
            needsStatePush = true;
        }
        if (s.TryGetProperty("notificationsEnabled", out var ne) && ne.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            _settings.NotificationsEnabled = ne.GetBoolean();
            needsStatePush = true;
        }
        if (s.TryGetProperty("autoCategorizeSubfolders", out var acs) && acs.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            _settings.AutoCategorizeSubfolders = acs.GetBoolean();
            _manager.AutoCategorizeSubfolders = _settings.AutoCategorizeSubfolders;
            needsStatePush = true;
        }
        if (s.TryGetProperty("virusScanEnabled", out var vse) && vse.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            _settings.VirusScanEnabled = vse.GetBoolean();
            _manager.VirusScanEnabled = _settings.VirusScanEnabled;
            needsStatePush = true;
        }
        if (s.TryGetProperty("schedulerEnabled", out var se) && se.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            _settings.SchedulerEnabled = se.GetBoolean();
            needsStatePush = true;
        }
        if (s.TryGetProperty("schedulerStartTime", out var sst) && sst.GetString() is { Length: > 0 } sstStr)
        {
            _settings.SchedulerStartTime = sstStr;
            needsStatePush = true;
        }
        if (s.TryGetProperty("schedulerStopTime", out var sstp) && sstp.GetString() is { Length: > 0 } sstpStr)
        {
            _settings.SchedulerStopTime = sstpStr;
            needsStatePush = true;
        }
        if (s.TryGetProperty("schedulerAutoResume", out var sar) && sar.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            _settings.SchedulerAutoResume = sar.GetBoolean();
            needsStatePush = true;
        }
        if (s.TryGetProperty("schedulerAutoPause", out var sap) && sap.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            _settings.SchedulerAutoPause = sap.GetBoolean();
            needsStatePush = true;
        }

        ScheduleSettingsSave();
        if (needsStatePush)
            PushStateNow();
        return true;
    }

    private void ScheduleSettingsSave()
    {
        CancellationToken token;
        lock (_saveLock)
        {
            _saveDirty = true;
            _saveCts?.Cancel();
            _saveCts?.Dispose();
            _saveCts = new CancellationTokenSource();
            token = _saveCts.Token;
        }

        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(350, token);
                lock (_saveLock)
                {
                    if (token.IsCancellationRequested || !_saveDirty) return;
                    _saveDirty = false;
                }
                _settings.Save();
            }
            catch (OperationCanceledException) { }
            catch { }
        });
    }

    private async Task<object> DetectAntivirusAsync()
    {
        var products = await Task.Run(AntivirusDetection.InstalledProductNames);
        var profile = await Task.Run(() => AntivirusDetection.Detect(_settings.CustomAntivirusPath, _settings.CustomAntivirusArgs));
        return new
        {
            products,
            routeName = profile?.Name,
            routeKind = profile?.Kind,
        };
    }

    private string? BrowseFolder(JsonElement p)
    {
        string? initial = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("initial", out var iEl) ? iEl.GetString() : null;
        using var dlg = new Forms.FolderBrowserDialog
        {
            UseDescriptionForTitle = true,
            SelectedPath = !string.IsNullOrWhiteSpace(initial) && Directory.Exists(initial) ? initial : _settings.DownloadDirectory,
        };
        return dlg.ShowDialog() == Forms.DialogResult.OK ? dlg.SelectedPath : null;
    }

    private bool OpenBrowserSetup()
    {
        var html = Path.Combine(AppContext.BaseDirectory, "EKLENTI_KURULUMU.html");
        if (File.Exists(html))
        {
            Process.Start(new ProcessStartInfo(html) { UseShellExecute = true });
            return true;
        }
        var extDir = Path.Combine(AppContext.BaseDirectory, "extension");
        if (Directory.Exists(extDir))
        {
            Process.Start("explorer.exe", $"\"{extDir}\"");
            return true;
        }
        PushToast("info", "Browser extension files are bundled in the extension/ folder");
        return false;
    }

    private bool OpenUpdate()
    {
        if (_latestUpdate is { ReleaseUrl.Length: > 0 })
        {
            Process.Start(new ProcessStartInfo(_latestUpdate.ReleaseUrl) { UseShellExecute = true });
            return true;
        }
        return false;
    }

    public void EmitWindowTransition(string phase) => PostEvent("window:transition", new { phase });

    private void SendResponse(string id, object? result, string? error)
    {
        if (_disposed || _webView.CoreWebView2 == null) return;
        var json = JsonSerializer.Serialize(new { id, result, error }, JsonOpts);
        _window.Dispatcher.BeginInvoke(() =>
        {
            if (!_disposed && _webView.CoreWebView2 != null)
                _webView.CoreWebView2.PostWebMessageAsJson(json);
        });
    }

    private void PostEvent(string eventName, object payload)
    {
        if (_disposed || _webView.CoreWebView2 == null) return;
        var json = JsonSerializer.Serialize(new { @event = eventName, payload }, JsonOpts);
        _window.Dispatcher.BeginInvoke(() =>
        {
            if (!_disposed && _webView.CoreWebView2 != null)
                _webView.CoreWebView2.PostWebMessageAsJson(json);
        });
    }

    public void Dispose()
    {
        _disposed = true;
        _tickTimer.Stop();
        _manager.Items.CollectionChanged -= OnItemsCollectionChanged;
        _manager.ItemCompleted -= OnItemCompleted;
        bool flush = false;
        lock (_saveLock)
        {
            _saveCts?.Cancel();
            _saveCts?.Dispose();
            _saveCts = null;
            if (_saveDirty)
            {
                _saveDirty = false;
                flush = true;
            }
        }
        if (flush)
        {
            try { _settings.Save(); } catch { }
        }
    }
}
