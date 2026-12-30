using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;
using McDm.Core;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Forms = System.Windows.Forms;

namespace McDm.Desktop;

/// <summary>
/// Dedicated lightweight WebView2 popup window that renders ONLY the React
/// Liquid Glass ConfirmDownloadModal (?mode=confirm) without waking MainWindow.
/// Kept warm & hidden between clicks for instant popups.
/// </summary>
public sealed class ConfirmHostWindow : Window
{
    private const uint WM_NCLBUTTONDOWN = 0x00A1;
    private const int HTCAPTION = 2;
    private const int GWL_STYLE = -16;
    private const int WS_SYSMENU = 0x00080000;
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWA_SYSTEMBACKDROP_TYPE = 38;
    private const int DWMWCP_ROUND = 2;
    private const int DWMSBT_TRANSIENTWINDOW = 3; // Windows 11 Acrylic backdrop
    private const int SW_RESTORE = 9;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool BringWindowToTop(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private sealed record Pending(string RequestId, DownloadRequest Request, object Payload, TaskCompletionSource<bool> Tcs);

    private readonly DesktopSettings _settings;
    private readonly WebView2 _webView;
    private bool _initStarted;
    private bool _uiReady;
    private bool _prewarming;
    private bool _allowClose;
    private Pending? _pending;

    public ConfirmHostWindow(DesktopSettings settings)
    {
        _settings = settings;

        Title = "FM Download Manager";
        Width = 500;
        Height = 340;
        ResizeMode = ResizeMode.NoResize;
        WindowStyle = WindowStyle.SingleBorderWindow;
        WindowStartupLocation = WindowStartupLocation.Manual;
        ShowInTaskbar = true;
        Topmost = true;

        WindowChrome.SetWindowChrome(this, new WindowChrome
        {
            CaptionHeight = 0,
            GlassFrameThickness = new Thickness(-1),
            ResizeBorderThickness = new Thickness(0),
            UseAeroCaptionButtons = false,
        });

        try
        {
            var iconUri = new Uri("pack://application:,,,/Resources/app.ico");
            Icon = System.Windows.Media.Imaging.BitmapFrame.Create(iconUri);
        }
        catch { }

        _webView = new WebView2();
        Content = _webView;
        ApplyThemeVisuals();

        SourceInitialized += (_, _) => ApplyDwmStyle();
        Loaded += async (_, _) => await EnsureInitializedAsync();
    }

    /// <summary>
    /// Silently initializes WebView2 + React confirm route offscreen at startup
    /// so the very first download click pops up in &lt;30ms instead of cold-starting Chromium.
    /// </summary>
    public void PrewarmInBackground()
    {
        if (_initStarted || _uiReady || _pending != null) return;
        _prewarming = true;
        ShowInTaskbar = false;
        Topmost = false;
        Opacity = 0;
        Left = -32000;
        Top = -32000;
        Show();
    }

    public Task<bool> RequestConfirmAsync(DownloadRequest req)
    {
        _prewarming = false;
        Opacity = 1;
        ShowInTaskbar = true;
        ApplyThemeVisuals();
        ApplyDwmStyle();

        string requestId = Guid.NewGuid().ToString("N")[..10];
        string host = Uri.TryCreate(req.Url, UriKind.Absolute, out var u) ? u.Host : "";
        string fileName = ResolveFileName(req);
        string dir = !string.IsNullOrWhiteSpace(req.Directory) ? req.Directory! : _settings.DownloadDirectory;
        var kind = (req.Kind == DownloadKind.Video || VideoDownloader.IsVideoUrl(req.Url))
            ? DownloadKind.Video
            : req.Kind;

        // Reasonable initial height before ResizeObserver snaps to exact pixels
        Height = kind == DownloadKind.Video ? 520 : 340;
        CenterOnScreen();

        var requestDto = new
        {
            requestId,
            url = req.Url ?? "",
            host,
            fileName,
            directory = dir,
            kind = kind.ToString(),
            audioOnly = req.AudioOnly,
            writeSubtitles = req.WriteSubtitles,
            subtitleLangs = req.SubtitleLangs ?? "tr,en",
            videoQualities = (req.VideoQualities ?? new List<VideoQualityInfo>()).Select(q => new
            {
                height = q.Height,
                label = q.Label,
                formatId = q.FormatId,
            }).ToArray(),
            audioTracks = (req.AudioTracks ?? new List<AudioTrackInfo>()).Select(a => new
            {
                trackId = a.TrackId,
                label = a.Label,
                lang = a.Lang,
                formatId = a.FormatId,
                isDefault = a.IsDefault,
            }).ToArray(),
            subtitles = (req.Subtitles ?? new List<SubtitleTrackInfo>()).Select(s => new
            {
                url = s.Url,
                lang = s.Lang,
                label = s.Label,
            }).ToArray(),
        };

        var payload = new
        {
            request = requestDto,
            theme = string.Equals(_settings.AppTheme, "dark", StringComparison.OrdinalIgnoreCase) ? "dark" : "light",
            accentColor = _settings.AccentColor,
            language = _settings.Language,
        };

        var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var prev = Interlocked.Exchange(ref _pending, new Pending(requestId, req, payload, tcs));
        prev?.Tcs.TrySetResult(false);

        if (!IsVisible) Show();
        if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
        ForceBringToFront();

        if (_uiReady)
        {
            PostEvent("confirm:show", payload);
        }

        return tcs.Task;
    }

    public void AllowClose()
    {
        _allowClose = true;
        var prev = Interlocked.Exchange(ref _pending, null);
        prev?.Tcs.TrySetResult(false);
        Close();
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        if (!_allowClose)
        {
            e.Cancel = true;
            var prev = Interlocked.Exchange(ref _pending, null);
            prev?.Tcs.TrySetResult(false);
            if (_uiReady) PostEvent("confirm:cancel", new { });
            Topmost = false;
            Hide();
            return;
        }
        try { _webView.Dispose(); } catch { }
        base.OnClosing(e);
    }

    private async Task EnsureInitializedAsync()
    {
        if (_initStarted) return;
        _initStarted = true;
        try
        {
            var env = await WebHostWindow.GetSharedWebViewEnvironmentAsync();
            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsBuiltInErrorPageEnabled = false;

            core.WebMessageReceived += (_, args) => HandleWebMessage(args.WebMessageAsJson);

            var devUrl = Environment.GetEnvironmentVariable("MCDM_UI_DEV_URL");
            if (!string.IsNullOrWhiteSpace(devUrl))
            {
                var sep = devUrl.Contains('?') ? "&" : "?";
                core.Navigate($"{devUrl}{sep}mode=confirm");
                return;
            }

            var wwwroot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
            if (Directory.Exists(wwwroot))
            {
                core.SetVirtualHostNameToFolderMapping("app.fm.local", wwwroot, CoreWebView2HostResourceAccessKind.Allow);
                core.Navigate("https://app.fm.local/index.html?mode=confirm");
            }
        }
        catch
        {
            var prev = Interlocked.Exchange(ref _pending, null);
            prev?.Tcs.TrySetResult(false);
        }
    }

    private void HandleWebMessage(string rawJson)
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
                "confirm:ready" => HandleReady(),
                "confirm:respond" => HandleRespond(p),
                "window:drag" => Exec(BeginNativeDrag),
                "window:resize" => HandleResize(p),
                "dialog:browseFolder" => HandleBrowseFolder(p),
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

    private object HandleReady()
    {
        _uiReady = true;
        var pending = _pending;
        if (pending != null)
        {
            PostEvent("confirm:show", pending.Payload);
        }
        else if (_prewarming)
        {
            _prewarming = false;
            Hide();
            Opacity = 1;
            ShowInTaskbar = true;
        }
        return new { ok = true };
    }

    private object HandleRespond(JsonElement p)
    {
        var pending = _pending;
        if (pending == null || p.ValueKind != JsonValueKind.Object) return false;
        var reqId = p.TryGetProperty("requestId", out var idEl) ? idEl.GetString() : null;
        if (!string.Equals(reqId, pending.RequestId, StringComparison.Ordinal)) return false;

        Interlocked.CompareExchange(ref _pending, null, pending);

        bool accepted = p.TryGetProperty("accepted", out var accEl) && accEl.ValueKind == JsonValueKind.True;
        if (accepted)
        {
            if (p.TryGetProperty("fileName", out var fnEl) && fnEl.GetString() is { } fn && !string.IsNullOrWhiteSpace(fn))
                pending.Request.FileName = fn.Trim();
            if (p.TryGetProperty("directory", out var dirEl) && dirEl.GetString() is { } dir && !string.IsNullOrWhiteSpace(dir))
                pending.Request.Directory = dir.Trim();
            if (p.TryGetProperty("customFormat", out var cfEl) && cfEl.ValueKind == JsonValueKind.String)
                pending.Request.CustomFormat = string.IsNullOrWhiteSpace(cfEl.GetString()) ? null : cfEl.GetString()!.Trim();
            if (p.TryGetProperty("audioOnly", out var aoEl) && aoEl.ValueKind is JsonValueKind.True or JsonValueKind.False)
            {
                pending.Request.AudioOnly = aoEl.GetBoolean();
                if (pending.Request.AudioOnly) pending.Request.Container = "mp3";
            }
            if (p.TryGetProperty("writeSubtitles", out var wsEl) && wsEl.ValueKind is JsonValueKind.True or JsonValueKind.False)
                pending.Request.WriteSubtitles = wsEl.GetBoolean();
            if (p.TryGetProperty("subtitleUrl", out var suEl) && suEl.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(suEl.GetString()))
                pending.Request.SubtitleUrl = suEl.GetString()!.Trim();
            if (p.TryGetProperty("subtitleLangs", out var slEl) && slEl.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(slEl.GetString()))
                pending.Request.SubtitleLangs = slEl.GetString()!.Trim();
        }

        Topmost = false;
        Hide();
        pending.Tcs.TrySetResult(accepted);
        return true;
    }

    private object HandleResize(JsonElement p)
    {
        if (p.ValueKind == JsonValueKind.Object && p.TryGetProperty("height", out var hEl) && hEl.TryGetDouble(out var h))
        {
            var clamped = Math.Clamp(h + 2, 260, SystemParameters.WorkArea.Height - 60);
            if (Math.Abs(Height - clamped) > 2)
            {
                Height = clamped;
                CenterOnScreen();
            }
        }
        return true;
    }

    private object HandleBrowseFolder(JsonElement p)
    {
        var initial = p.ValueKind == JsonValueKind.Object && p.TryGetProperty("initial", out var iEl)
            ? iEl.GetString() ?? _settings.DownloadDirectory
            : _settings.DownloadDirectory;
        using var dlg = new Forms.FolderBrowserDialog
        {
            SelectedPath = Directory.Exists(initial) ? initial : _settings.DownloadDirectory,
            ShowNewFolderButton = true,
        };
        var ok = dlg.ShowDialog() == Forms.DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.SelectedPath);
        return new { path = ok ? dlg.SelectedPath : null };
    }

    private object Exec(Action action)
    {
        action();
        return true;
    }

    private void BeginNativeDrag()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;
        ReleaseCapture();
        SendMessage(hwnd, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
    }

    private void CenterOnScreen()
    {
        var wa = SystemParameters.WorkArea;
        Left = wa.Left + (wa.Width - Width) / 2;
        Top = wa.Top + (wa.Height - Height) / 2;
    }

    private void ApplyThemeVisuals()
    {
        Background = Brushes.Transparent;
        try
        {
            _webView.DefaultBackgroundColor = System.Drawing.Color.Transparent;
        }
        catch { }
    }

    private void ApplyDwmStyle()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;
        // Strip WS_SYSMENU so the native Win32 close 'X' button never renders over the React header
        int style = GetWindowLong(hwnd, GWL_STYLE);
        if ((style & WS_SYSMENU) != 0)
            SetWindowLong(hwnd, GWL_STYLE, style & ~WS_SYSMENU);

        int corner = DWMWCP_ROUND;
        DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref corner, sizeof(int));
        int dark = string.Equals(_settings.AppTheme, "dark", StringComparison.OrdinalIgnoreCase) ? 1 : 0;
        DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int));
        int acrylic = DWMSBT_TRANSIENTWINDOW;
        DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ref acrylic, sizeof(int));
    }

    private void ForceBringToFront()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;
        if (WindowState == WindowState.Minimized)
            ShowWindow(hwnd, SW_RESTORE);

        var fg = GetForegroundWindow();
        uint curThread = GetCurrentThreadId();
        uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out _) : 0;

        bool attached = false;
        try
        {
            if (fgThread != 0 && fgThread != curThread)
                attached = AttachThreadInput(curThread, fgThread, true);

            Topmost = true;
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
            Activate();
        }
        finally
        {
            if (attached)
                AttachThreadInput(curThread, fgThread, false);
        }
    }

    private void PostEvent(string name, object payload)
    {
        try
        {
            var core = _webView.CoreWebView2;
            if (core == null) return;
            var json = JsonSerializer.Serialize(new { @event = name, payload }, JsonOpts);
            core.PostWebMessageAsJson(json);
        }
        catch { }
    }

    private void SendResponse(string id, object? result, string? error)
    {
        try
        {
            var core = _webView.CoreWebView2;
            if (core == null) return;
            var json = JsonSerializer.Serialize(new { type = "response", id, result, error }, JsonOpts);
            core.PostWebMessageAsJson(json);
        }
        catch { }
    }

    private static string ResolveFileName(DownloadRequest req)
    {
        bool isVid = req.Kind == DownloadKind.Video || VideoDownloader.IsVideoUrl(req.Url);
        if (!string.IsNullOrWhiteSpace(req.FileName))
        {
            var trimmed = req.FileName.Trim();
            if (!(isVid && FileNames.IsGenericVideoName(trimmed)))
                return trimmed;
        }
        if (Uri.TryCreate(req.Url, UriKind.Absolute, out var u))
        {
            var seg = Path.GetFileName(u.AbsolutePath);
            if (!string.IsNullOrWhiteSpace(seg) && !(isVid && (FileNames.IsGenericVideoName(seg) || long.TryParse(seg, out _))))
            {
                try { return Uri.UnescapeDataString(seg); } catch { return seg; }
            }
            return isVid ? "" : u.Host;
        }
        return isVid ? "" : "download";
    }
}
