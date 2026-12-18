export type DownloadStatus =
  | 'Queued'
  | 'Downloading'
  | 'Paused'
  | 'Completed'
  | 'Failed'
  | 'Cancelled';

export type DownloadKind = 'File' | 'Video' | 'Torrent';

export type FilterView = 'all' | 'active' | 'paused' | 'completed';
export type CategoryFilter = 'all' | 'video' | 'audio' | 'torrents' | 'files';
export type ThemeMode = 'light' | 'dark';
export type AnimationLevel = 'full' | 'reduced' | 'off';

export interface DownloadItemDto {
  id: string;
  fileName: string;
  displayName: string;
  url: string;
  savePath: string;
  directory: string;
  kind: DownloadKind;
  category: string;
  status: DownloadStatus;
  totalBytes: number;
  downloadedBytes: number;
  progress: number;
  speed: number;
  activeConnections: number;
  supportsRanges: boolean;
  stage?: string | null;
  error?: string | null;
  scanResult?: string | null;
  etaSeconds?: number | null;
  isTotalEstimated?: boolean;
  thumbnailUrl?: string | null;
  thumbnailKind?: 'preview' | 'icon' | null;
  createdAt: string;
}

export interface SettingsDto {
  downloadDirectory: string;
  connectionsPerDownload: number;
  maxConcurrentDownloads: number;
  speedLimitKbps: number;
  minCaptureSizeMb: number;
  capturedExtensions: string;
  preferredVideoFormat: string;
  maxVideoResolution: number;
  language: 'auto' | 'en' | 'tr';
  appTheme: ThemeMode;
  accentColor: string;
  animationLevel: AnimationLevel;
  startWithWindows: boolean;
  clipboardWatcherEnabled: boolean;
  notificationsEnabled: boolean;
  autoCategorizeSubfolders: boolean;
  virusScanEnabled: boolean;
  schedulerEnabled: boolean;
  schedulerStartTime: string;
  schedulerStopTime: string;
  schedulerAutoResume: boolean;
  schedulerAutoPause: boolean;
}

export interface AntivirusStatusDto {
  products: string[];
  routeName?: string | null;
  routeKind?: string | null;
}

export interface UpdateInfoDto {
  hasUpdate: boolean;
  latestVersion: string;
  releaseUrl: string;
  releaseNotes?: string;
}

export interface AppStateDto {
  items: DownloadItemDto[];
  totalSpeed: number;
  activeCount: number;
  queuedCount: number;
  pausedCount: number;
  completedCount: number;
  speedHistory: number[];
  diskFreeBytes: number;
  defaultDirectory: string;
  bridgePort: number;
  version: string;
  settings: SettingsDto;
  updateAvailable?: UpdateInfoDto | null;
}

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'error';
  text: string;
}

export interface ConfirmVideoQualityDto {
  height: number;
  label: string;
  formatId?: string | null;
}

export interface ConfirmAudioTrackDto {
  trackId: string;
  label: string;
  lang: string;
  formatId?: string | null;
  isDefault?: boolean;
}

export interface ConfirmSubtitleTrackDto {
  url: string;
  lang: string;
  label?: string | null;
}

export interface ConfirmDownloadRequestDto {
  requestId: string;
  url: string;
  host: string;
  fileName: string;
  directory: string;
  kind: DownloadKind;
  audioOnly?: boolean;
  writeSubtitles?: boolean;
  subtitleLangs?: string;
  videoQualities?: ConfirmVideoQualityDto[];
  audioTracks?: ConfirmAudioTrackDto[];
  subtitles?: ConfirmSubtitleTrackDto[];
}

export interface AccentPreset {
  key: string;
  labelEn: string;
  labelTr: string;
  hex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { key: 'neon-pink', labelEn: 'Neon Pink', labelTr: 'Neon Pembe', hex: '#FF2E93' },
  { key: 'apple-blue', labelEn: 'Apple Blue', labelTr: 'Apple Mavi', hex: '#0A84FF' },
  { key: 'iris', labelEn: 'Iris Violet', labelTr: 'İris Moru', hex: '#7C5CFF' },
  { key: 'emerald', labelEn: 'Emerald', labelTr: 'Zümrüt Yeşil', hex: '#10B981' },
  { key: 'coral', labelEn: 'Sunset Coral', labelTr: 'Mercan', hex: '#FF5E3A' },
  { key: 'amber', labelEn: 'Amber Gold', labelTr: 'Altın Sarısı', hex: '#F59E0B' },
  { key: 'graphite', labelEn: 'Graphite', labelTr: 'Grafit', hex: '#3F3F46' },
];
