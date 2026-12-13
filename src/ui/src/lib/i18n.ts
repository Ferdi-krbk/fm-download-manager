export interface CopyDict {
  appName: string;
  downloads: string;
  allDownloads: string;
  active: string;
  paused: string;
  completed: string;
  library: string;
  video: string;
  audio: string;
  torrents: string;
  files: string;
  searchPlaceholder: string;
  addUrl: string;
  pasteUrl: string;
  diskFree: string;
  unlimited: string;
  speedLimit: string;
  pauseAll: string;
  resumeAll: string;
  pause: string;
  resume: string;
  cancel: string;
  openFile: string;
  openFolder: string;
  details: string;
  delete: string;
  deleteWithFile: string;
  selectAll: string;
  clear: string;
  selectedCount: (n: number) => string;
  partsProgress: (total: number, done: number) => string;
  emptyTitle: string;
  emptySubtitle: string;
  noMatchesTitle: string;
  noMatchesSubtitle: string;
  clearFilters: string;
  statusQueued: string;
  statusDownloading: string;
  statusPaused: string;
  statusCompleted: string;
  statusFailed: string;
  statusCancelled: string;
  left: string;
  connSuffix: string;
  inspectorTitle: string;
  sourceUrl: string;
  saveLocation: string;
  progress: string;
  speed: string;
  connections: string;
  resumable: string;
  yes: string;
  no: string;
  antivirus: string;
  scanNow: string;
  copied: string;
  copyUrl: string;
  addModalTitle: string;
  addModalHint: string;
  urlsPlaceholder: string;
  saveTo: string;
  browse: string;
  addAndStart: string;
  settingsTitle: string;
  tabGeneral: string;
  tabDownloads: string;
  tabAppearance: string;
  tabSecurity: string;
  tabScheduler: string;
  language: string;
  followWindows: string;
  theme: string;
  themeLight: string;
  themeDark: string;
  accentColor: string;
  customHex: string;
  apply: string;
  animations: string;
  animFull: string;
  animReduced: string;
  animOff: string;
  startWithWindows: string;
  clipboardWatcher: string;
  notifications: string;
  autoCategorize: string;
  connectionsPerDl: string;
  maxConcurrent: string;
  globalSpeedLimit: string;
  minCaptureSize: string;
  capturedExts: string;
  videoFormat: string;
  videoResolution: string;
  bestAvailable: string;
  autoVirusScan: string;
  detectAgain: string;
  detecting: string;
  schedulerEnable: string;
  schedulerStart: string;
  schedulerStop: string;
  schedulerAutoResume: string;
  schedulerAutoPause: string;
  save: string;
  close: string;
  dropTitle: string;
  dropSubtitle: string;
  browserSetup: string;
  updateAvailable: (v: string) => string;
  demoBadge: string;
}

const EN: CopyDict = {
  appName: 'FM Download Manager',
  downloads: 'Downloads',
  allDownloads: 'All Downloads',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  library: 'Library',
  video: 'Video',
  audio: 'Audio',
  torrents: 'Torrents',
  files: 'Files',
  searchPlaceholder: 'Search downloads… (Ctrl+K)',
  addUrl: 'Add URL',
  pasteUrl: 'Paste URL',
  diskFree: 'free',
  unlimited: 'Unlimited',
  speedLimit: 'Speed limit',
  pauseAll: 'Pause all',
  resumeAll: 'Resume all',
  pause: 'Pause',
  resume: 'Resume',
  cancel: 'Cancel',
  openFile: 'Open file',
  openFolder: 'Show in folder',
  details: 'Inspect',
  delete: 'Remove',
  deleteWithFile: 'Delete with file',
  selectAll: 'Select all',
  clear: 'Clear',
  selectedCount: (n) => `${n} selected`,
  partsProgress: (total, done) => `${total} parts · ${done} completed`,
  emptyTitle: 'No downloads yet',
  emptySubtitle: 'Paste a link with Ctrl+V, drop a file here, or click Add URL to get started.',
  noMatchesTitle: 'Nothing matches',
  noMatchesSubtitle: 'Try clearing the search query or switching filters.',
  clearFilters: 'Clear filters',
  statusQueued: 'Queued',
  statusDownloading: 'Downloading',
  statusPaused: 'Paused',
  statusCompleted: 'Completed',
  statusFailed: 'Failed',
  statusCancelled: 'Cancelled',
  left: 'left',
  connSuffix: 'conn',
  inspectorTitle: 'Details',
  sourceUrl: 'Source URL',
  saveLocation: 'Save path',
  progress: 'Progress',
  speed: 'Speed',
  connections: 'Connections',
  resumable: 'Resume support',
  yes: 'Yes',
  no: 'No',
  antivirus: 'Antivirus',
  scanNow: 'Scan file',
  copied: 'Copied',
  copyUrl: 'Copy URL',
  addModalTitle: 'Add Downloads',
  addModalHint: 'One URL or magnet link per line. Videos and torrents are detected automatically.',
  urlsPlaceholder: 'https://example.com/archive.zip\nmagnet:?xt=urn:btih:...',
  saveTo: 'Save folder',
  browse: 'Browse',
  addAndStart: 'Start Download',
  settingsTitle: 'Preferences',
  tabGeneral: 'General',
  tabDownloads: 'Downloads',
  tabAppearance: 'Appearance',
  tabSecurity: 'Security',
  tabScheduler: 'Scheduler',
  language: 'Language',
  followWindows: 'Follow Windows',
  theme: 'Appearance',
  themeLight: 'Light',
  themeDark: 'Dark',
  accentColor: 'Accent color',
  customHex: 'Custom HEX',
  apply: 'Apply',
  animations: 'Animations',
  animFull: 'Full',
  animReduced: 'Reduced',
  animOff: 'Off',
  startWithWindows: 'Launch when Windows starts',
  clipboardWatcher: 'Watch clipboard for download links',
  notifications: 'Show notification when a download finishes',
  autoCategorize: 'Sort downloads into category subfolders',
  connectionsPerDl: 'Connections per download',
  maxConcurrent: 'Max concurrent downloads',
  globalSpeedLimit: 'Global speed limit (KB/s, 0 = unlimited)',
  minCaptureSize: 'Minimum browser capture size (MB)',
  capturedExts: 'Captured file extensions',
  videoFormat: 'Preferred video container',
  videoResolution: 'Max video resolution',
  bestAvailable: 'Best available',
  autoVirusScan: 'Automatically scan completed downloads',
  detectAgain: 'Detect again',
  detecting: 'Detecting…',
  schedulerEnable: 'Enable download schedule window',
  schedulerStart: 'Start time',
  schedulerStop: 'Stop time',
  schedulerAutoResume: 'Auto-resume paused items at start',
  schedulerAutoPause: 'Auto-pause active items at stop',
  save: 'Save Changes',
  close: 'Cancel',
  dropTitle: 'Drop to download',
  dropSubtitle: 'Release a link, .torrent, or .txt list here.',
  browserSetup: 'Browser extension',
  updateAvailable: (v) => `Update v${v}`,
  demoBadge: 'Interactive Preview',
};

const TR: CopyDict = {
  appName: 'FM Download Manager',
  downloads: 'İndirmeler',
  allDownloads: 'Tüm İndirmeler',
  active: 'Aktif',
  paused: 'Duraklatılan',
  completed: 'Tamamlanan',
  library: 'Kitaplık',
  video: 'Video',
  audio: 'Ses',
  torrents: 'Torrent',
  files: 'Dosyalar',
  searchPlaceholder: 'İndirmelerde ara… (Ctrl+K)',
  addUrl: 'URL Ekle',
  pasteUrl: 'Yapıştır & İndir',
  diskFree: 'boş',
  unlimited: 'Sınırsız',
  speedLimit: 'Hız sınırı',
  pauseAll: 'Tümünü duraklat',
  resumeAll: 'Tümünü devam ettir',
  pause: 'Duraklat',
  resume: 'Devam ettir',
  cancel: 'İptal',
  openFile: 'Dosyayı aç',
  openFolder: 'Klasörde göster',
  details: 'Ayrıntılar',
  delete: 'Listeden kaldır',
  deleteWithFile: 'Dosyayla sil',
  selectAll: 'Tümünü seç',
  clear: 'Temizle',
  selectedCount: (n) => `${n} seçili`,
  partsProgress: (total, done) => `${total} parça · ${done} tamamlandı`,
  emptyTitle: 'Henüz indirme yok',
  emptySubtitle: 'Başlamak için Ctrl+V ile bağlantı yapıştır, dosya sürükle veya URL Ekle’ye tıkla.',
  noMatchesTitle: 'Sonuç bulunamadı',
  noMatchesSubtitle: 'Aramayı temizleyebilir veya filtreyi değiştirebilirsin.',
  clearFilters: 'Filtreleri temizle',
  statusQueued: 'Sırada',
  statusDownloading: 'İndiriliyor',
  statusPaused: 'Duraklatıldı',
  statusCompleted: 'Tamamlandı',
  statusFailed: 'Hata',
  statusCancelled: 'İptal edildi',
  left: 'kaldı',
  connSuffix: 'bağlantı',
  inspectorTitle: 'Ayrıntılar',
  sourceUrl: 'Kaynak URL',
  saveLocation: 'Kayıt konumu',
  progress: 'İlerleme',
  speed: 'Hız',
  connections: 'Bağlantı',
  resumable: 'Devam desteği',
  yes: 'Evet',
  no: 'Hayır',
  antivirus: 'Antivirüs',
  scanNow: 'Dosyayı tara',
  copied: 'Kopyalandı',
  copyUrl: 'URL kopyala',
  addModalTitle: 'İndirme Ekle',
  addModalHint: 'Her satıra bir URL veya magnet bağlantısı yaz. Video ve torrentler otomatik tanınır.',
  urlsPlaceholder: 'https://ornek.com/arsiv.zip\nmagnet:?xt=urn:btih:...',
  saveTo: 'Kayıt klasörü',
  browse: 'Gözat',
  addAndStart: 'İndirmeyi Başlat',
  settingsTitle: 'Tercihler',
  tabGeneral: 'Genel',
  tabDownloads: 'İndirmeler',
  tabAppearance: 'Görünüm',
  tabSecurity: 'Güvenlik',
  tabScheduler: 'Zamanlayıcı',
  language: 'Dil',
  followWindows: 'Windows’u takip et',
  theme: 'Tema',
  themeLight: 'Açık',
  themeDark: 'Koyu',
  accentColor: 'Vurgu rengi',
  customHex: 'Özel HEX',
  apply: 'Uygula',
  animations: 'Animasyonlar',
  animFull: 'Tam',
  animReduced: 'Azaltılmış',
  animOff: 'Kapalı',
  startWithWindows: 'Windows açılışında başlat',
  clipboardWatcher: 'Panodaki indirme bağlantılarını izle',
  notifications: 'İndirme bitince bildirim göster',
  autoCategorize: 'İndirmeleri kategori alt klasörlerine ayır',
  connectionsPerDl: 'İndirme başına bağlantı',
  maxConcurrent: 'Eşzamanlı en fazla indirme',
  globalSpeedLimit: 'Genel hız sınırı (KB/s, 0 = sınırsız)',
  minCaptureSize: 'Minimum tarayıcı yakalama boyutu (MB)',
  capturedExts: 'Yakalanan dosya uzantıları',
  videoFormat: 'Tercih edilen video biçimi',
  videoResolution: 'Maksimum video çözünürlüğü',
  bestAvailable: 'En iyi kalite',
  autoVirusScan: 'Tamamlanan indirmeleri otomatik tara',
  detectAgain: 'Yeniden algıla',
  detecting: 'Algılanıyor…',
  schedulerEnable: 'Zamanlayıcı saat aralığını etkinleştir',
  schedulerStart: 'Başlangıç',
  schedulerStop: 'Bitiş',
  schedulerAutoResume: 'Başlangıçta duraklatılanları başlat',
  schedulerAutoPause: 'Bitişte aktif indirmeleri duraklat',
  save: 'Kaydet',
  close: 'İptal',
  dropTitle: 'İndirmek için bırak',
  dropSubtitle: 'Bağlantı, .torrent veya .txt listesini buraya bırakabilirsin.',
  browserSetup: 'Tarayıcı eklentisi',
  updateAvailable: (v) => `Güncelleme v${v}`,
  demoBadge: 'Etkileşimli Önizleme',
};

export function resolveLang(setting: 'auto' | 'en' | 'tr'): 'en' | 'tr' {
  if (setting === 'en' || setting === 'tr') return setting;
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

export function getCopy(lang: 'en' | 'tr'): CopyDict {
  return lang === 'tr' ? TR : EN;
}
