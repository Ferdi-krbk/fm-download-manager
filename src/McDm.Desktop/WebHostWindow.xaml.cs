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
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWA_SYSTEMBACKDROP_TYPE = 38;
    private const int DWMWCP_ROUND = 2;
    private const int DWMSBT_TRANSIENTWINDOW = 3; // Win11 Acrylic Liquid Glass
    private const uint WM_NCLBUTTONDOWN = 0x00A1;
    private const int HTCAPTION = 2;

    [StructLayout(LayoutKind.Sequential)]
    private struct MARGINS
    {
        public int Left, Right, Top, Bottom;
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    [DllImport("dwmapi.dll")]
    private static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref MARGINS pMarInset);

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

        SourceInitialized += (_, _) =>
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            if (HwndSource.FromHwnd(hwnd)?.CompositionTarget is { } target)
                target.BackgroundColor = Colors.Transparent;
            var margins = new MARGINS { Left = -1, Right = -1, Top = -1, Bottom = -1 };
            DwmExtendFrameIntoClientArea(hwnd, ref margins);
            int corner = DWMWCP_ROUND;
            DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref corner, sizeof(int));
            int backdrop = DWMSBT_TRANSIENTWINDOW;
            DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ref backdrop, sizeof(int));
            ApplyWindowTheme(_settings.AppTheme == "dark");
        };

        Loaded += async (_, _) => await InitializeWebViewAsync();
        Closed += (_, _) => _hub?.Dispose();
    }

    public void ApplyWindowTheme(bool isDark)
    {
        Dispatcher.BeginInvoke(() =>
        {
            Background = Brushes.Transparent;
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd != IntPtr.Zero)
            {
                int dark = isDark ? 1 : 0;
                DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int));
                int backdrop = DWMSBT_TRANSIENTWINDOW;
                DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ref backdrop, sizeof(int));
            }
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
