using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using McDm.Core;
using Microsoft.Web.WebView2.Core;

namespace McDm.Desktop;

public partial class WebHostWindow : Window
{
    private const uint WM_NCLBUTTONDOWN = 0x00A1;
    private const int HTCAPTION = 2;
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWCP_ROUND = 2;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    private readonly DownloadManager _manager;
    private readonly DesktopSettings _settings;
    private readonly int _bridgePort;
    private readonly Action? _onUnloadedToTray;
    private BridgeHub? _hub;
    private UpdateInfo? _pendingUpdate;
    private bool _allowClose;
    private bool _isHiding;
    private bool _isMinimizing;
    private WindowState _prevWindowState = WindowState.Normal;

    public WebHostWindow(DownloadManager manager, DesktopSettings settings, int bridgePort, Action? onUnloadedToTray = null)
    {
        _manager = manager;
        _settings = settings;
        _bridgePort = bridgePort;
        _onUnloadedToTray = onUnloadedToTray;

        InitializeComponent();
        ApplyWindowTheme(_settings.AppTheme == "dark");

        SourceInitialized += (_, _) => ApplyDwmWindowStyle();
        StateChanged += (_, _) =>
        {
            if (_prevWindowState == WindowState.Minimized && WindowState != WindowState.Minimized)
                _hub?.EmitWindowTransition("enter");
            _prevWindowState = WindowState;
        };

        Loaded += async (_, _) => await InitializeWebViewAsync();
        Closed += (_, _) =>
        {
            _hub?.Dispose();
            _hub = null;
            try { WebView.Dispose(); } catch { }
        };
    }

    private void ApplyDwmWindowStyle()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;

        int corner = DWMWCP_ROUND;
        DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref corner, sizeof(int));

        int dark = _settings.AppTheme == "dark" ? 1 : 0;
        DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int));
    }

    private void ApplyWebViewBackground(bool isDark)
    {
        try
        {
            WebView.DefaultBackgroundColor = isDark
                ? System.Drawing.Color.FromArgb(255, 0x10, 0x12, 0x1C)
                : System.Drawing.Color.FromArgb(255, 0xF4, 0xF7, 0xFF);
        }
        catch { }
    }

    public void ApplyWindowTheme(bool isDark)
    {
        Dispatcher.BeginInvoke(() =>
        {
            Background = new SolidColorBrush(isDark ? Color.FromRgb(0x10, 0x12, 0x1C) : Color.FromRgb(0xF4, 0xF7, 0xFF));
            ApplyWebViewBackground(isDark);
            ApplyDwmWindowStyle();
        });
    }

    public void ShowAnimated()
    {
        if (!IsVisible) Show();
        if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
        Activate();
        _hub?.EmitWindowTransition("enter");
    }

    public async Task HideToTrayAnimatedAsync()
    {
        if (_isHiding || _allowClose) return;
        _isHiding = true;
        try
        {
            _hub?.EmitWindowTransition("exit-tray");
            await Task.Delay(150);
            if (_allowClose) return;
            _allowClose = true;
            Close();
            _onUnloadedToTray?.Invoke();
        }
        finally
        {
            _isHiding = false;
        }
    }

    public async Task MinimizeAnimatedAsync()
    {
        if (_isMinimizing) return;
        _isMinimizing = true;
        try
        {
            _hub?.EmitWindowTransition("exit-min");
            await Task.Delay(160);
            WindowState = WindowState.Minimized;
        }
        finally
        {
            _isMinimizing = false;
        }
    }

    public void BeginNativeDrag()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;
        ReleaseCapture();
        SendMessage(hwnd, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
    }

    public void NotifyUpdate(UpdateInfo info)
    {
        _pendingUpdate = info;
        _hub?.SetUpdateInfo(info);
    }

    public void AllowClose()
    {
        _allowClose = true;
        Close();
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        if (!_allowClose)
        {
            e.Cancel = true;
            _ = HideToTrayAnimatedAsync();
        }
        base.OnClosing(e);
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            ApplyWebViewBackground(_settings.AppTheme == "dark");
            var userDataDir = Path.Combine(AppPaths.DataDirectory, "WebView2");
            Directory.CreateDirectory(userDataDir);
            var options = new CoreWebView2EnvironmentOptions(
                "--disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-features=CalculateNativeWinOcclusion");
            var env = await CoreWebView2Environment.CreateAsync(null, userDataDir, options);
            await WebView.EnsureCoreWebView2Async(env);

            var core = WebView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsBuiltInErrorPageEnabled = true;

            _hub = new BridgeHub(this, WebView, _manager, _settings, _bridgePort);
            if (_pendingUpdate != null)
                _hub.SetUpdateInfo(_pendingUpdate);
            core.WebMessageReceived += async (_, args) =>
            {
                if (_hub != null)
                    await _hub.HandleWebMessageAsync(args.WebMessageAsJson);
            };

            var devUrl = Environment.GetEnvironmentVariable("MCDM_UI_DEV_URL");
            if (!string.IsNullOrWhiteSpace(devUrl))
            {
                core.Navigate(devUrl);
                return;
            }

            var wwwroot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
            if (Directory.Exists(wwwroot))
            {
                core.SetVirtualHostNameToFolderMapping("app.fm.local", wwwroot, CoreWebView2HostResourceAccessKind.Allow);
                core.Navigate("https://app.fm.local/index.html");
            }
            else
            {
                core.NavigateToString("<html><body style='font-family:sans-serif;padding:32px'><h2>UI bundle missing</h2><p>Run <code>npm run build</code> in <code>src/ui</code> and rebuild.</p></body></html>");
            }
        }
        catch (Exception ex)
        {
            System.Windows.MessageBox.Show($"WebView2 could not initialize:\n{ex.Message}", "FM Download Manager");
        }
    }

    private void Window_DragOver(object sender, System.Windows.DragEventArgs e)
    {
        if (e.Data.GetDataPresent(System.Windows.DataFormats.FileDrop) ||
            e.Data.GetDataPresent(System.Windows.DataFormats.UnicodeText) ||
            e.Data.GetDataPresent(System.Windows.DataFormats.Text))
        {
            e.Effects = System.Windows.DragDropEffects.Copy;
            e.Handled = true;
        }
    }

    private void Window_Drop(object sender, System.Windows.DragEventArgs e)
    {
        if (_hub == null) return;
        try
        {
            if (e.Data.GetDataPresent(System.Windows.DataFormats.FileDrop) &&
                e.Data.GetData(System.Windows.DataFormats.FileDrop) is string[] files)
            {
                foreach (var file in files)
                {
                    var ext = Path.GetExtension(file).ToLowerInvariant();
                    if (ext == ".torrent") _hub.AddSingleUrl(file, null);
                    else if (ext == ".txt")
                    {
                        foreach (var line in File.ReadAllLines(file))
                        {
                            var u = line.Trim();
                            if (!string.IsNullOrEmpty(u) && !u.StartsWith('#')) _hub.AddSingleUrl(u, null);
                        }
                    }
                    else if (ext == ".url")
                    {
                        foreach (var line in File.ReadAllLines(file))
                        {
                            if (line.StartsWith("URL=", StringComparison.OrdinalIgnoreCase))
                            {
                                _hub.AddSingleUrl(line[4..].Trim(), null);
                                break;
                            }
                        }
                    }
                }
                _hub.PushStateNow();
                return;
            }

            if (e.Data.GetData(System.Windows.DataFormats.UnicodeText) is string text && !string.IsNullOrWhiteSpace(text))
            {
                foreach (var line in text.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                    _hub.AddSingleUrl(line.Trim(), null);
                _hub.PushStateNow();
            }
        }
        catch { }
    }
}
