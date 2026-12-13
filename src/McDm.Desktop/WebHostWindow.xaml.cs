using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Effects;
using McDm.Core;
using Microsoft.Web.WebView2.Core;

namespace McDm.Desktop;

public partial class WebHostWindow : Window
{
    private const uint WM_NCLBUTTONDOWN = 0x00A1;
    private const int HTCAPTION = 2;

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    private readonly DownloadManager _manager;
    private readonly DesktopSettings _settings;
    private readonly int _bridgePort;
    private BridgeHub? _hub;
    private bool _allowClose;

    public WebHostWindow(DownloadManager manager, DesktopSettings settings, int bridgePort)
    {
        _manager = manager;
        _settings = settings;
        _bridgePort = bridgePort;

        InitializeComponent();
        ApplyWindowTheme(_settings.AppTheme == "dark");
        StateChanged += (_, _) => UpdateWindowChromeGeometry();

        Loaded += async (_, _) =>
        {
            UpdateWindowChromeGeometry();
            await InitializeWebViewAsync();
        };
        Closed += (_, _) => _hub?.Dispose();
    }

    private void ClipHost_SizeChanged(object sender, SizeChangedEventArgs e) => UpdateWindowChromeGeometry();

    private void UpdateWindowChromeGeometry()
    {
        if (WindowState == WindowState.Maximized)
        {
            RootGrid.Margin = new Thickness(0);
            ShellBorder.CornerRadius = new CornerRadius(0);
            ShellBorder.BorderThickness = new Thickness(0);
            ShellBorder.Effect = null;
            ClipHost.Clip = null;
            return;
        }

        RootGrid.Margin = new Thickness(12);
        ShellBorder.CornerRadius = new CornerRadius(28);
        ShellBorder.BorderThickness = new Thickness(1.2);
        ShellBorder.Effect ??= new DropShadowEffect
        {
            BlurRadius = 22,
            ShadowDepth = 6,
            Opacity = 0.24,
            Color = Color.FromRgb(0x0A, 0x0A, 0x14),
        };

        if (ClipHost.ActualWidth > 0 && ClipHost.ActualHeight > 0)
        {
            ClipHost.Clip = new RectangleGeometry(new Rect(0, 0, ClipHost.ActualWidth, ClipHost.ActualHeight), 28, 28);
        }
    }

    public void ApplyWindowTheme(bool isDark)
    {
        Dispatcher.BeginInvoke(() =>
        {
            Background = Brushes.Transparent;
            ShellBorder.BorderBrush = new SolidColorBrush(
                isDark ? Color.FromArgb(0x42, 0xFF, 0xFF, 0xFF) : Color.FromArgb(0xC8, 0xFF, 0xFF, 0xFF));
        });
    }

    public void BeginNativeDrag()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;
        ReleaseCapture();
        SendMessage(hwnd, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
    }

    public void NotifyUpdate(UpdateInfo info) => _hub?.SetUpdateInfo(info);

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
            Dispatcher.BeginInvoke(new Action(Hide));
        }
        base.OnClosing(e);
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            WebView.DefaultBackgroundColor = System.Drawing.Color.Transparent;
            var userDataDir = Path.Combine(AppPaths.DataDirectory, "WebView2");
            Directory.CreateDirectory(userDataDir);
            var env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
            await WebView.EnsureCoreWebView2Async(env);

            var core = WebView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsBuiltInErrorPageEnabled = true;

            _hub = new BridgeHub(this, WebView, _manager, _settings, _bridgePort);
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
