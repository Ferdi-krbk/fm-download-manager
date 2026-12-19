using System.Drawing;
using System.IO;
using System.Windows;
using System.Windows.Threading;
using McDm.Core;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

namespace McDm.Desktop;

public partial class App : System.Windows.Application
{
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunValue = "FM Download Manager";
    private const string ShowEventName = @"Local\MCDownloadManager.Show";
    private const string QuitEventName = @"Local\MCDownloadManager.Quit";

    private Mutex? _singleInstance;
    private EventWaitHandle? _showEvent;
    private EventWaitHandle? _quitEvent;
    private Forms.NotifyIcon? _tray;
    private DownloadManager? _manager;
    private TorrentDownloader? _torrentEngine;
    private BridgeServer? _bridge;
    private DesktopSettings? _settings;
    private WebHostWindow? _window;
    private ConfirmHostWindow? _confirmWindow;
    private int _bridgePort;
    private UpdateInfo? _latestUpdate;
    private DispatcherTimer? _trayTimer;
    private DispatcherTimer? _schedulerTimer;
    private bool _schedulerWasInWindow;
    private bool _quitting;
    private readonly SemaphoreSlim _confirmGate = new(1, 1);

    [System.Runtime.InteropServices.DllImport("shell32.dll", SetLastError = true)]
    private static extern int SetCurrentProcessExplicitAppUserModelID([System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.LPWStr)] string AppID);

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        if (e.Args.Length == 3 && e.Args[0] == "--antivirus-provider")
        {
            Shutdown(WindowsAntivirus.RunProviderWorker(e.Args[1], e.Args[2]));
            return;
        }
        if (e.Args.Length == 2 && e.Args[0] == "--antivirus-file")
        {
            Shutdown(WindowsAntivirus.RunWorker(e.Args[1]));
            return;
        }
        try
        {
            SetCurrentProcessExplicitAppUserModelID("FM.DownloadManager.3.0");
        }
        catch { }

        bool standalone = e.Args.Contains("--standalone");
        bool quitRequested = e.Args.Contains("--quit");
        if (!standalone)
        {
            _singleInstance = new Mutex(true, @"Local\MCDownloadManager.SingleInstance", out bool first);
            if (!first)
            {
                try
                {
                    using var ev = EventWaitHandle.OpenExisting(quitRequested ? QuitEventName : ShowEventName);
                    ev.Set();
                }
                catch { }
                Shutdown();
                return;
            }
            if (quitRequested) { Shutdown(); return; }

            _showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, ShowEventName);
            _quitEvent = new EventWaitHandle(false, EventResetMode.AutoReset, QuitEventName);
            new Thread(() =>
            {
                var handles = new WaitHandle[] { _showEvent, _quitEvent };
                while (!_quitting)
                {
                    int which = WaitHandle.WaitAny(handles);
                    if (_quitting) return;
                    if (which == 0) Dispatcher.BeginInvoke(ShowWindow);
                    else Dispatcher.BeginInvoke(Quit);
                }
            }) { IsBackground = true, Name = "NextInstanceSignal" }.Start();
        }

        _settings = DesktopSettings.Load();
        var data = AppPaths.DataDirectory;
        var tokenStore = new TokenStore(Path.Combine(data, "bridge.token"));
        var toolPaths = new ToolPaths(ResolveToolsRoot());

        var videoEngine = new VideoDownloader(
            ytDlp: () => toolPaths.YtDlpPath is { } p ? new ToolLauncher(p) : null,
            ffmpeg: () => toolPaths.FfmpegPath,
            options: () => new VideoOptions
            {
                Container = _settings.PreferredVideoFormat,
                MaxHeight = _settings.MaxVideoResolution,
                SpeedLimitBytes = _manager != null ? _manager.SpeedLimiter.BytesPerSecond : (long)_settings.SpeedLimitKbps * 1024L,
            });

        _torrentEngine = new TorrentDownloader(() => _manager != null ? _manager.SpeedLimiter.BytesPerSecond : (long)_settings.SpeedLimitKbps * 1024L);
        _manager = new DownloadManager(
            data,
            downloadDirectory: _settings.DownloadDirectory,
            uiContext: new DispatcherSynchronizationContext(Dispatcher),
            videoEngine: videoEngine,
            torrentEngine: _torrentEngine)
        {
            DefaultConnections = _settings.ConnectionsPerDownload,
            MaxConcurrentDownloads = _settings.MaxConcurrentDownloads,
            AutoCategorizeSubfolders = _settings.AutoCategorizeSubfolders,
            VirusScanEnabled = _settings.VirusScanEnabled,
            CustomAntivirusPath = _settings.CustomAntivirusPath,
            CustomAntivirusArgs = _settings.CustomAntivirusArgs,
        };

        if (_settings.SpeedLimitKbps > 0)
            _manager.SpeedLimiter.BytesPerSecond = (long)_settings.SpeedLimitKbps * 1024;

        var hooks = new BridgeHooks
        {
            YtDlpAvailable = () => toolPaths.YtDlpAvailable,
            CaptureExtensions = () => (_settings.CapturedExtensions ?? "").Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
            MinCaptureSizeMB = () => _settings.MinCaptureSizeMb,
            AccentColor = () => _settings.AccentColor,
            Language = () => _settings.Language,
            ThemeMode = () => _settings.AppTheme,
            ConfirmDownloadAsync = async (req) =>
            {
                if (req.SubtitlesOnly) return true;
                if (!await _confirmGate.WaitAsync(TimeSpan.FromSeconds(20)))
                    return false;
                try
                {
                    Task<bool> confirmTask = Task.FromResult(false);
                    await Dispatcher.InvokeAsync(() =>
                    {
                        _confirmWindow ??= new ConfirmHostWindow(_settings);
                        confirmTask = _confirmWindow.RequestConfirmAsync(req);
                    });
                    return await confirmTask;
                }
                finally
                {
                    _confirmGate.Release();
                }
            },
        };

        _bridge = new BridgeServer(_manager, tokenStore, hooks);
        try { await _bridge.StartAsync(); } catch { }

        _bridgePort = _bridge.Port > 0 ? _bridge.Port : BridgeServer.DefaultPort;
        BuildTray();
        StartTrayUpdater();
        StartScheduler();

        if (!e.Args.Contains("--background"))
            EnsureWindowAndShow();

        // Silently pre-warm the standalone Liquid Glass confirm popup in the background
        // so browser download clicks appear instantly (<30ms) without cold-starting WebView2.
        _ = Dispatcher.BeginInvoke(DispatcherPriority.Background, () =>
        {
            if (_quitting || _settings == null) return;
            _confirmWindow ??= new ConfirmHostWindow(_settings);
            _confirmWindow.PrewarmInBackground();
        });

        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(4000);
                var info = await UpdateChecker.CheckAsync();
                if (info is { HasUpdate: true })
                {
                    _latestUpdate = info;
                    await Dispatcher.InvokeAsync(() => _window?.NotifyUpdate(info));
                }
            }
            catch { }
        });
    }

    private void BuildTray()
    {
        var menu = new Forms.ContextMenuStrip { ShowImageMargin = false };
        menu.Items.Add("Open FM Download Manager", null, (_, _) => ShowWindow());
        menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add("Quit", null, (_, _) => Quit());

        Icon icon = SystemIcons.Application;
        try
        {
            var sri = GetResourceStream(new Uri("pack://application:,,,/Resources/app.ico"));
            if (sri?.Stream != null) icon = new Icon(sri.Stream, 32, 32);
        }
        catch { }

        _tray = new Forms.NotifyIcon
        {
            Icon = icon,
            Text = "FM Download Manager",
            Visible = true,
            ContextMenuStrip = menu,
        };
        _tray.DoubleClick += (_, _) => ShowWindow();
    }

    private void StartTrayUpdater()
    {
        _trayTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _trayTimer.Tick += (_, _) =>
        {
            if (_tray == null || _manager == null) return;
            int active = _manager.Items.Count(i => i.Status == DownloadStatus.Downloading);
            string text = active > 0 ? $"FM Download Manager ({active} active)" : "FM Download Manager";
            if (text.Length > 63) text = text[..63];
            _tray.Text = text;
        };
        _trayTimer.Start();
    }

    private void StartScheduler()
    {
        _schedulerTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(15) };
        _schedulerTimer.Tick += (_, _) => CheckScheduler();
        _schedulerTimer.Start();
        CheckScheduler();
    }

    private void CheckScheduler()
    {
        if (_settings == null || !_settings.SchedulerEnabled || _manager == null)
        {
            _schedulerWasInWindow = false;
            return;
        }
        if (!TimeOnly.TryParse(_settings.SchedulerStartTime, out var start) ||
            !TimeOnly.TryParse(_settings.SchedulerStopTime, out var stop))
            return;

        var now = TimeOnly.FromDateTime(DateTime.Now);
        bool inWindow = start <= stop ? (now >= start && now < stop) : (now >= start || now < stop);

        if (inWindow && !_schedulerWasInWindow)
        {
            _schedulerWasInWindow = true;
            if (_settings.SchedulerAutoResume) _manager.ResumeAll();
        }
        else if (!inWindow && _schedulerWasInWindow)
        {
            _schedulerWasInWindow = false;
            if (_settings.SchedulerAutoPause) _manager.PauseAll();
        }
    }

    private void ShowWindow()
    {
        if (_quitting) return;
        EnsureWindowAndShow();
    }

    private void EnsureWindowAndShow()
    {
        if (_quitting || _manager == null || _settings == null) return;
        if (_window == null)
        {
            _window = new WebHostWindow(_manager, _settings, _bridgePort, UnloadWindowToTray);
            if (_latestUpdate != null)
                _window.NotifyUpdate(_latestUpdate);
            _window.Show();
        }
        else
        {
            _window.ShowAnimated();
        }
    }

    private void UnloadWindowToTray()
    {
        // Window stays warm (hidden) for instant <40ms popup; only hint GC lightly without destroying WebView2.
        GC.Collect(1, GCCollectionMode.Optimized, blocking: false);
    }

    private async void Quit()
    {
        if (_quitting) return;
        _quitting = true;
        _showEvent?.Set();
        _quitEvent?.Set();
        _trayTimer?.Stop();
        _schedulerTimer?.Stop();
        if (_tray != null) { _tray.Visible = false; _tray.Dispose(); }
        if (_manager != null) await _manager.DisposeAsync();
        _torrentEngine?.Dispose();
        if (_bridge != null) await _bridge.DisposeAsync();
        _confirmWindow?.AllowClose();
        _window?.AllowClose();
        Shutdown();
    }

    private static string? ResolveToolsRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        for (var i = 0; i < 8 && dir != null; i++, dir = dir.Parent)
        {
            var toolsDir = Path.Combine(dir.FullName, "Tools");
            if (File.Exists(Path.Combine(toolsDir, "yt-dlp.exe")) ||
                File.Exists(Path.Combine(toolsDir, "ffmpeg.exe")))
                return dir.FullName;
        }
        return null;
    }

    public static void SetStartup(bool on)
    {
        using var k = Registry.CurrentUser.OpenSubKey(RunKey, writable: true);
        if (k == null) return;
        if (on) k.SetValue(RunValue, $"\"{Environment.ProcessPath}\" --background");
        else k.DeleteValue(RunValue, throwOnMissingValue: false);
    }
}
