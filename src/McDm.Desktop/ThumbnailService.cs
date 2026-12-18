using System.Collections.Concurrent;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using McDm.Core;

namespace McDm.Desktop;

/// <summary>
/// Extracts crisp 96x96 Windows Shell thumbnails & app/file icons for EVERY download type:
/// - Videos & images: actual video frame / photo preview (via IShellItemImageFactory)
/// - Executables (.exe, .msi, .lnk): real embedded application logo
/// - Documents, archives, audio, other files: real Windows Shell associated icon (even while downloading via extension!)
/// Results are cached as PNGs in %LocalAppData%\FMDownloadManager\thumbs and served via https://thumbs.fm.local/.
/// </summary>
public sealed class ThumbnailService
{
    public const string VirtualHost = "thumbs.fm.local";
    private const int ThumbSize = 96;

    private static readonly HashSet<string> PreviewExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp4", ".mkv", ".webm", ".mov", ".avi", ".flv", ".m4v", ".wmv", ".ts", ".3gp",
        ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".ico", ".tif", ".tiff", ".heic", ".avif", ".svg",
    };

    private static readonly HashSet<string> PerFileIconExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".exe", ".msi", ".lnk", ".ico", ".cur", ".appx", ".msix", ".scr",
    };

    public static string CacheDirectory { get; } = EnsureCacheDirectory();

    private readonly ConcurrentDictionary<string, CachedEntry> _cache = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, byte> _inFlight = new(StringComparer.OrdinalIgnoreCase);
    private readonly Action _onThumbnailReady;

    private sealed record CachedEntry(string? Url, string Kind);

    public ThumbnailService(Action onThumbnailReady)
    {
        _onThumbnailReady = onThumbnailReady;
    }

    private static string EnsureCacheDirectory()
    {
        var dir = Path.Combine(AppPaths.DataDirectory, "thumbs");
        try { Directory.CreateDirectory(dir); } catch { }
        return dir;
    }

    public (string? Url, string? Kind) Resolve(DownloadItem item)
    {
        bool fileExists = !string.IsNullOrEmpty(item.SavePath) && File.Exists(item.SavePath);
        string ext = GetExtension(item);
        bool isVisualMedia = PreviewExtensions.Contains(ext) || item.Request?.Kind == DownloadKind.Video;
        bool hasUniquePerFileIcon = PerFileIconExtensions.Contains(ext);

        // 1. If a completed local file is visual media (video/photo) or an executable with its own embedded icon,
        //    extract its real per-file thumbnail/icon. (PDF/DOCX/ZIP/etc. share a single crisp extension icon
        //    which avoids blank white COM fallback icons and cuts disk/RAM overhead dramatically.)
        if (fileExists && (isVisualMedia || hasUniquePerFileIcon))
        {
            var fileInfo = new FileInfo(item.SavePath);
            string fileKey = $"file-{item.Id}-{fileInfo.LastWriteTimeUtc.Ticks}";
            if (_cache.TryGetValue(fileKey, out var hit))
            {
                if (hit.Url != null) return (hit.Url, hit.Kind);
            }
            else
            {
                string pngName = $"f-{item.Id}.png";
                string pngPath = Path.Combine(CacheDirectory, pngName);
                QueueExtraction(fileKey, () => ExtractForLocalFile(item.SavePath, pngPath, pngName, isVisualMedia));
            }
        }

        // 2. Remote thumbnail URL (YouTube / yt-dlp / extension video poster) — instant while downloading or fallback
        if (!string.IsNullOrWhiteSpace(item.ThumbnailUrl))
        {
            return (item.ThumbnailUrl, "preview");
        }

        // 3. Even before download finishes (or if file was moved), show the real Windows Shell icon for its file extension
        if (!string.IsNullOrWhiteSpace(ext))
        {
            string safeExt = SanitizeExt(ext);
            string extKey = $"ext-{safeExt}";
            if (_cache.TryGetValue(extKey, out var extHit))
            {
                return (extHit.Url, extHit.Kind);
            }

            string pngName = $"e-{safeExt}.png";
            string pngPath = Path.Combine(CacheDirectory, pngName);
            QueueExtraction(extKey, () => ExtractForExtension(ext, pngPath, pngName));
        }

        return (null, null);
    }

    private void QueueExtraction(string cacheKey, Func<CachedEntry> work)
    {
        if (!_inFlight.TryAdd(cacheKey, 0)) return;
        _ = Task.Run(() =>
        {
            try
            {
                var entry = work();
                _cache[cacheKey] = entry;
                if (entry.Url != null) _onThumbnailReady();
            }
            catch
            {
                _cache[cacheKey] = new CachedEntry(null, "icon");
            }
            finally
            {
                _inFlight.TryRemove(cacheKey, out _);
            }
        });
    }

    private static CachedEntry ExtractForLocalFile(string filePath, string pngPath, string pngName, bool preferPreview)
    {
        IntPtr hBitmap = IntPtr.Zero;
        string kind = "icon";
        try
        {
            if (preferPreview)
            {
                // Try actual video frame / photo thumbnail first
                hBitmap = GetShellBitmap(filePath, SIIGBF.SIIGBF_BIGGERSIZEOK | SIIGBF.SIIGBF_THUMBNAILONLY);
                if (hBitmap != IntPtr.Zero)
                {
                    kind = "preview";
                }
            }

            if (hBitmap == IntPtr.Zero)
            {
                // Embedded .exe/.msi app icon or associated Windows Shell icon
                hBitmap = GetShellBitmap(filePath, SIIGBF.SIIGBF_BIGGERSIZEOK | SIIGBF.SIIGBF_ICONONLY);
                if (hBitmap != IntPtr.Zero)
                {
                    kind = "icon";
                }
            }

            if (hBitmap == IntPtr.Zero)
            {
                hBitmap = GetShellBitmap(filePath, SIIGBF.SIIGBF_BIGGERSIZEOK);
                if (hBitmap != IntPtr.Zero)
                {
                    kind = preferPreview ? "preview" : "icon";
                }
            }

            if (hBitmap != IntPtr.Zero && SaveHBitmapAsPng(hBitmap, pngPath))
            {
                long ver = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                return new CachedEntry($"https://{VirtualHost}/{pngName}?v={ver}", kind);
            }
        }
        finally
        {
            if (hBitmap != IntPtr.Zero) DeleteObject(hBitmap);
        }

        return new CachedEntry(null, "icon");
    }

    private static CachedEntry ExtractForExtension(string ext, string pngPath, string pngName)
    {
        if (File.Exists(pngPath) && new FileInfo(pngPath).Length > 0)
        {
            return new CachedEntry($"https://{VirtualHost}/{pngName}", "icon");
        }

        var shfi = new SHFILEINFO();
        uint flags = SHGFI_ICON | SHGFI_LARGEICON | SHGFI_USEFILEATTRIBUTES;
        IntPtr res = SHGetFileInfo("dummy" + ext, FILE_ATTRIBUTE_NORMAL, ref shfi, (uint)Marshal.SizeOf<SHFILEINFO>(), flags);
        if (res == IntPtr.Zero || shfi.hIcon == IntPtr.Zero)
            return new CachedEntry(null, "icon");

        try
        {
            using var icon = Icon.FromHandle(shfi.hIcon);
            using var bmp = icon.ToBitmap();
            var tmp = pngPath + ".tmp";
            bmp.Save(tmp, ImageFormat.Png);
            File.Move(tmp, pngPath, overwrite: true);
            return new CachedEntry($"https://{VirtualHost}/{pngName}", "icon");
        }
        catch
        {
            return new CachedEntry(null, "icon");
        }
        finally
        {
            DestroyIcon(shfi.hIcon);
        }
    }

    private static IntPtr GetShellBitmap(string filePath, SIIGBF flags)
    {
        Guid iid = new("bcc18b79-ba16-442f-80c4-8a59c30c463b"); // IShellItemImageFactory
        int hr = SHCreateItemFromParsingName(filePath, IntPtr.Zero, ref iid, out IShellItemImageFactory? factory);
        if (hr != 0 || factory == null) return IntPtr.Zero;
        try
        {
            var size = new SIZE { cx = ThumbSize, cy = ThumbSize };
            int hrImg = factory.GetImage(size, flags, out IntPtr hBitmap);
            return hrImg == 0 ? hBitmap : IntPtr.Zero;
        }
        finally
        {
            Marshal.ReleaseComObject(factory);
        }
    }

    private static bool SaveHBitmapAsPng(IntPtr hBitmap, string destPath)
    {
        try
        {
            using var raw = Image.FromHbitmap(hBitmap);
            // Preserve 32-bit ARGB alpha channel when available (critical for crisp .exe / system icons)
            using var bmp = PreserveAlpha(hBitmap, raw);
            var tmp = destPath + ".tmp";
            bmp.Save(tmp, ImageFormat.Png);
            File.Move(tmp, destPath, overwrite: true);
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static Bitmap PreserveAlpha(IntPtr hBitmap, Bitmap fallback)
    {
        var bm = new BITMAP();
        if (GetObject(hBitmap, Marshal.SizeOf<BITMAP>(), ref bm) == 0 || bm.bmBitsPixel != 32 || bm.bmWidth <= 0 || bm.bmHeight <= 0)
            return new Bitmap(fallback);

        int w = bm.bmWidth;
        int h = Math.Abs(bm.bmHeight);
        var bi = new BITMAPINFOHEADER
        {
            biSize = (uint)Marshal.SizeOf<BITMAPINFOHEADER>(),
            biWidth = w,
            biHeight = -h, // top-down
            biPlanes = 1,
            biBitCount = 32,
            biCompression = 0, // BI_RGB
        };

        byte[] pixels = new byte[w * h * 4];
        IntPtr hdc = GetDC(IntPtr.Zero);
        try
        {
            int lines = GetDIBits(hdc, hBitmap, 0, (uint)h, pixels, ref bi, 0);
            if (lines == 0) return new Bitmap(fallback);
        }
        finally
        {
            ReleaseDC(IntPtr.Zero, hdc);
        }

        // Check whether any pixel has non-zero alpha; some video thumbnails return 0 alpha for all pixels.
        bool hasAlpha = false;
        for (int i = 3; i < pixels.Length; i += 4)
        {
            if (pixels[i] != 0) { hasAlpha = true; break; }
        }
        if (!hasAlpha)
        {
            for (int i = 3; i < pixels.Length; i += 4) pixels[i] = 255;
        }

        var result = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        var data = result.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        try
        {
            Marshal.Copy(pixels, 0, data.Scan0, pixels.Length);
        }
        finally
        {
            result.UnlockBits(data);
        }
        return result;
    }

    private static string GetExtension(DownloadItem item)
    {
        var name = !string.IsNullOrWhiteSpace(item.SavePath) ? item.SavePath : item.FileName;
        if (string.IsNullOrWhiteSpace(name)) name = item.Request?.FileName ?? "";
        var ext = Path.GetExtension(name);
        return string.IsNullOrWhiteSpace(ext) || ext.Length > 10 ? "" : ext.ToLowerInvariant();
    }

    private static string SanitizeExt(string ext)
    {
        var chars = ext.TrimStart('.').Where(char.IsLetterOrDigit).ToArray();
        return chars.Length == 0 ? "file" : new string(chars).ToLowerInvariant();
    }

    // ───────────────────────── Win32 / Shell COM interop ─────────────────────────

    [Flags]
    private enum SIIGBF : uint
    {
        SIIGBF_RESIZETOFIT = 0x00,
        SIIGBF_BIGGERSIZEOK = 0x01,
        SIIGBF_ICONONLY = 0x04,
        SIIGBF_THUMBNAILONLY = 0x08,
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SIZE { public int cx; public int cy; }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
    private interface IShellItemImageFactory
    {
        [PreserveSig]
        int GetImage([In, MarshalAs(UnmanagedType.Struct)] SIZE size, [In] SIIGBF flags, [Out] out IntPtr phbm);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
    private static extern int SHCreateItemFromParsingName(
        [MarshalAs(UnmanagedType.LPWStr)] string pszPath,
        IntPtr pbc,
        [In] ref Guid riid,
        [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory? ppv);

    private const uint SHGFI_ICON = 0x000000100;
    private const uint SHGFI_LARGEICON = 0x000000000;
    private const uint SHGFI_USEFILEATTRIBUTES = 0x000000010;
    private const uint FILE_ATTRIBUTE_NORMAL = 0x00000080;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct SHFILEINFO
    {
        public IntPtr hIcon;
        public int iIcon;
        public uint dwAttributes;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szDisplayName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)]
        public string szTypeName;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SHGetFileInfo(string pszPath, uint dwFileAttributes, ref SHFILEINFO psfi, uint cbFileInfo, uint uFlags);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool DestroyIcon(IntPtr hIcon);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr hObject);

    [StructLayout(LayoutKind.Sequential)]
    private struct BITMAP
    {
        public int bmType;
        public int bmWidth;
        public int bmHeight;
        public int bmWidthBytes;
        public ushort bmPlanes;
        public ushort bmBitsPixel;
        public IntPtr bmBits;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct BITMAPINFOHEADER
    {
        public uint biSize;
        public int biWidth;
        public int biHeight;
        public ushort biPlanes;
        public ushort biBitCount;
        public uint biCompression;
        public uint biSizeImage;
        public int biXPelsPerMeter;
        public int biYPelsPerMeter;
        public uint biClrUsed;
        public uint biClrImportant;
    }

    [DllImport("gdi32.dll")]
    private static extern int GetObject(IntPtr hObject, int nCount, ref BITMAP lpObject);

    [DllImport("gdi32.dll")]
    private static extern int GetDIBits(IntPtr hdc, IntPtr hbmp, uint uStartScan, uint cScanLines, [Out] byte[] lpvBits, ref BITMAPINFOHEADER lpbi, uint uUsage);

    [DllImport("user32.dll")]
    private static extern IntPtr GetDC(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
}
