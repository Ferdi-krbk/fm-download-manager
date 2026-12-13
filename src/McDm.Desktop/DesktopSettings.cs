using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;
using McDm.Core;

namespace McDm.Desktop;

public sealed class DesktopSettings
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true,
    };

    public string DownloadDirectory { get; set; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");

    public int ConnectionsPerDownload { get; set; } = 16;
    public int MaxConcurrentDownloads { get; set; } = 3;
    public int SpeedLimitKbps { get; set; } = 0;
    public int MinCaptureSizeBytes { get; set; } = 0;

    public string CapturedExtensions { get; set; } =
        "zip,rar,7z,tar,gz,bz2,xz,iso,exe,msi,bin,dmg,pkg,apk,deb,rpm,appx,mp4,mkv,webm,mov,avi,flv,mp3,flac,wav,m4a,aac,ogg,pdf,epub,doc,docx,xls,xlsx,ppt,pptx,txt,csv,torrent";

    public string PreferredVideoFormat { get; set; } = "mp4";
    public int MaxVideoResolution { get; set; } = 0;

    public string Language { get; set; } = "auto";
    public string AppTheme { get; set; } = "light";
    public string AccentColor { get; set; } = "#FF2E93";
    public string AnimationLevel { get; set; } = "full";
    public bool StartWithWindows { get; set; } = false;
    public bool ClipboardWatcherEnabled { get; set; } = true;
    public bool NotificationsEnabled { get; set; } = true;
    public bool AutoCategorizeSubfolders { get; set; } = true;
    public bool VirusScanEnabled { get; set; } = false;
    public string CustomAntivirusPath { get; set; } = "";
    public string CustomAntivirusArgs { get; set; } = "\"{file}\"";

    public bool SchedulerEnabled { get; set; } = false;
    public string SchedulerStartTime { get; set; } = "02:00";
    public string SchedulerStopTime { get; set; } = "07:00";
    public bool SchedulerAutoResume { get; set; } = true;
    public bool SchedulerAutoPause { get; set; } = true;

    [JsonIgnore]
    public int MinCaptureSizeMb
    {
        get => MinCaptureSizeBytes / (1024 * 1024);
        set => MinCaptureSizeBytes = Math.Max(0, value) * 1024 * 1024;
    }

    public static DesktopSettings Load()
    {
        try
        {
            var path = AppPaths.SettingsFile();
            if (File.Exists(path))
            {
                var loaded = JsonSerializer.Deserialize<DesktopSettings>(File.ReadAllText(path), JsonOptions);
                if (loaded != null)
                {
                    loaded.ConnectionsPerDownload = Math.Clamp(loaded.ConnectionsPerDownload <= 0 ? 16 : loaded.ConnectionsPerDownload, 1, 32);
                    loaded.MaxConcurrentDownloads = Math.Clamp(loaded.MaxConcurrentDownloads <= 0 ? 3 : loaded.MaxConcurrentDownloads, 1, 10);
                    if (string.IsNullOrWhiteSpace(loaded.AccentColor)) loaded.AccentColor = "#FF2E93";
                    if (string.IsNullOrWhiteSpace(loaded.AppTheme)) loaded.AppTheme = "light";
                    loaded.AnimationLevel = loaded.AnimationLevel?.Trim().ToLowerInvariant() switch
                    {
                        "reduced" => "reduced",
                        "off" => "off",
                        _ => "full",
                    };
                    if (string.IsNullOrWhiteSpace(loaded.CustomAntivirusArgs)) loaded.CustomAntivirusArgs = "\"{file}\"";
                    if (string.IsNullOrWhiteSpace(loaded.DownloadDirectory))
                        loaded.DownloadDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
                    return loaded;
                }
            }
        }
        catch { }
        return new DesktopSettings();
    }

    public void Save()
    {
        try
        {
            var path = AppPaths.SettingsFile();
            var dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            var json = JsonSerializer.Serialize(this, JsonOptions);
            var tmp = path + ".tmp";
            File.WriteAllText(tmp, json);
            File.Move(tmp, path, overwrite: true);
        }
        catch { }
    }
}
