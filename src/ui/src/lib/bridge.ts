import type {
  AntivirusStatusDto,
  AppStateDto,
  ConfirmDownloadRequestDto,
  DownloadItemDto,
  SettingsDto,
  ToastMessage,
} from './types';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

interface WebViewHost {
  postMessage: (msg: unknown) => void;
  addEventListener: (type: 'message', listener: (ev: MessageEvent) => void) => void;
}

declare global {
  interface Window {
    chrome?: {
      webview?: WebViewHost;
    };
  }
}

export type WindowTransitionPhase = 'enter' | 'exit-tray' | 'exit-min';

type StateListener = (state: AppStateDto) => void;
type ToastListener = (toast: ToastMessage) => void;
type TransitionListener = (phase: WindowTransitionPhase) => void;
type ConfirmListener = (req: ConfirmDownloadRequestDto) => void;

export const isWebViewHost = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.chrome?.webview);

class DesktopBridge {
  private seq = 0;
  private pending = new Map<string, PendingCall>();
  private stateListeners = new Set<StateListener>();
  private toastListeners = new Set<ToastListener>();
  private transitionListeners = new Set<TransitionListener>();
  private confirmListeners = new Set<ConfirmListener>();
  private initialized = false;

  // Demo state for browser preview / standalone mode
  private demoTimer: number | null = null;
  private demoState: AppStateDto = buildInitialDemoState();

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const webview = window.chrome?.webview;
    if (webview) {
      webview.addEventListener('message', (event) => {
        const msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!msg) return;
        if (msg.id && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(String(msg.error)));
          else p.resolve(msg.result);
          return;
        }
        if (msg.event === 'state:update' && msg.payload) {
          for (const cb of this.stateListeners) cb(msg.payload as AppStateDto);
        } else if (msg.event === 'toast' && msg.payload) {
          for (const cb of this.toastListeners) cb(msg.payload as ToastMessage);
        } else if (msg.event === 'window:transition' && msg.payload?.phase) {
          for (const cb of this.transitionListeners) cb(msg.payload.phase as WindowTransitionPhase);
        } else if (msg.event === 'download:confirm' && msg.payload) {
          for (const cb of this.confirmListeners) cb(msg.payload as ConfirmDownloadRequestDto);
        }
      });
    } else {
      this.startDemoLoop();
    }
  }

  onState(cb: StateListener): () => void {
    this.init();
    this.stateListeners.add(cb);
    if (!isWebViewHost()) cb(structuredClone(this.demoState));
    return () => {
      this.stateListeners.delete(cb);
    };
  }

  onToast(cb: ToastListener): () => void {
    this.init();
    this.toastListeners.add(cb);
    return () => {
      this.toastListeners.delete(cb);
    };
  }

  onWindowTransition(cb: TransitionListener): () => void {
    this.init();
    this.transitionListeners.add(cb);
    return () => {
      this.transitionListeners.delete(cb);
    };
  }

  onConfirmDownload(cb: ConfirmListener): () => void {
    this.init();
    this.confirmListeners.add(cb);
    return () => {
      this.confirmListeners.delete(cb);
    };
  }

  async invoke<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
    this.init();
    const webview = window.chrome?.webview;
    if (!webview) {
      return this.handleDemoCall(method, params) as T;
    }
    const id = `req-${++this.seq}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (v) => resolve(v as T),
        reject,
      });
      webview.postMessage({ id, method, params: params ?? {} });
    });
  }

  private emitDemo(): void {
    recomputeSummary(this.demoState);
    const snap = structuredClone(this.demoState);
    for (const cb of this.stateListeners) cb(snap);
  }

  private emitToast(kind: ToastMessage['kind'], text: string): void {
    const t: ToastMessage = { id: `t-${Date.now()}-${Math.random()}`, kind, text };
    for (const cb of this.toastListeners) cb(t);
  }

  private startDemoLoop(): void {
    if (this.demoTimer != null) return;
    this.demoTimer = window.setInterval(() => {
      let changed = false;
      for (const item of this.demoState.items) {
        if (item.status !== 'Downloading') continue;
        changed = true;
        const cap = this.demoState.settings.speedLimitKbps > 0
          ? this.demoState.settings.speedLimitKbps * 1024
          : Infinity;
        const baseSpeed = item.id === 'demo-1' ? 18_400_000 : 9_200_000;
        const jitter = 0.9 + Math.random() * 0.2;
        const speed = Math.min(cap, baseSpeed * jitter);
        item.speed = speed;
        item.downloadedBytes = Math.min(item.totalBytes, item.downloadedBytes + Math.round(speed * 0.25));
        item.progress = item.totalBytes > 0 ? item.downloadedBytes / item.totalBytes : 0;
        item.etaSeconds = speed > 0 ? (item.totalBytes - item.downloadedBytes) / speed : null;
        if (item.downloadedBytes >= item.totalBytes) {
          item.status = 'Completed';
          item.speed = 0;
          item.activeConnections = 0;
          item.progress = 1;
          item.stage = null;
          item.etaSeconds = null;
          this.emitToast('success', `${item.displayName} completed`);
        }
      }
      if (changed) this.emitDemo();
      else {
        const last = this.demoState.speedHistory[this.demoState.speedHistory.length - 1] ?? 0;
        if (last > 0) {
          this.demoState.speedHistory = [...this.demoState.speedHistory.slice(1), 0];
          this.emitDemo();
        }
      }
    }, 250);
  }

  private handleDemoCall(method: string, params: Record<string, unknown> = {}): unknown {
    switch (method) {
      case 'app:getState':
        return structuredClone(this.demoState);
      case 'download:pause': {
        const ids = (params.ids as string[]) ?? [];
        for (const it of this.demoState.items) {
          if (ids.includes(it.id) && (it.status === 'Downloading' || it.status === 'Queued')) {
            it.status = 'Paused';
            it.speed = 0;
            it.activeConnections = 0;
          }
        }
        this.emitDemo();
        return true;
      }
      case 'download:resume': {
        const ids = (params.ids as string[]) ?? [];
        for (const it of this.demoState.items) {
          if (ids.includes(it.id) && (it.status === 'Paused' || it.status === 'Failed')) {
            it.status = 'Downloading';
            it.activeConnections = 8;
            it.speed = 11_500_000;
          }
        }
        this.emitDemo();
        return true;
      }
      case 'download:cancel': {
        const ids = (params.ids as string[]) ?? [];
        for (const it of this.demoState.items) {
          if (ids.includes(it.id)) {
            it.status = 'Cancelled';
            it.speed = 0;
            it.activeConnections = 0;
          }
        }
        this.emitDemo();
        return true;
      }
      case 'download:remove': {
        const ids = new Set((params.ids as string[]) ?? []);
        this.demoState.items = this.demoState.items.filter((x) => !ids.has(x.id));
        this.emitDemo();
        return true;
      }
      case 'download:pauseAll':
        for (const it of this.demoState.items) {
          if (it.status === 'Downloading' || it.status === 'Queued') {
            it.status = 'Paused';
            it.speed = 0;
            it.activeConnections = 0;
          }
        }
        this.emitDemo();
        return true;
      case 'download:resumeAll':
        for (const it of this.demoState.items) {
          if (it.status === 'Paused' || it.status === 'Failed') {
            it.status = 'Downloading';
            it.activeConnections = 8;
          }
        }
        this.emitDemo();
        return true;
      case 'download:addBatch': {
        const urls = (params.urls as string[]) ?? [];
        for (const raw of urls) {
          const url = raw.trim();
          if (!url) continue;
          const fileName = url.startsWith('magnet:?')
            ? 'Linux-Mint-22-cinnamon.iso'
            : decodeURIComponent(url.split('/').pop()?.split('?')[0] || 'download.bin');
          const newItem: DownloadItemDto = {
            id: `demo-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
            fileName,
            displayName: fileName,
            url,
            savePath: `${this.demoState.settings.downloadDirectory}\\${fileName}`,
            directory: this.demoState.settings.downloadDirectory,
            kind: url.startsWith('magnet:?') ? 'Torrent' : /youtube|youtu\.be|mp4/i.test(url) ? 'Video' : 'File',
            category: 'Files',
            status: 'Downloading',
            totalBytes: 420_000_000,
            downloadedBytes: 12_000_000,
            progress: 12 / 420,
            speed: 14_200_000,
            activeConnections: 12,
            supportsRanges: true,
            stage: 'Downloading · 12 connections',
            createdAt: new Date().toISOString(),
          };
          this.demoState.items.unshift(newItem);
        }
        this.emitDemo();
        this.emitToast('success', `${urls.length} download(s) added`);
        return true;
      }
      case 'download:paste': {
        this.emitToast('info', 'Clipboard paste handled natively in desktop mode');
        return false;
      }
      case 'download:scan': {
        const id = String(params.id ?? '');
        const found = this.demoState.items.find((x) => x.id === id);
        if (found) {
          found.scanResult = 'passed';
          this.emitDemo();
          this.emitToast('success', `${found.displayName}: clean`);
        }
        return true;
      }
      case 'settings:update': {
        const patch = (params.settings as Partial<SettingsDto>) ?? {};
        this.demoState.settings = { ...this.demoState.settings, ...patch };
        this.emitDemo();
        return this.demoState.settings;
      }
      case 'settings:speedLimit': {
        this.demoState.settings.speedLimitKbps = Number(params.kbps ?? 0);
        this.emitDemo();
        return true;
      }
      case 'av:detect': {
        const av: AntivirusStatusDto = {
          products: ['Microsoft Defender Antivirus'],
          routeName: 'Microsoft Defender',
          routeKind: 'amsi-microsoft',
        };
        return av;
      }
      case 'dialog:browseFolder':
        return this.demoState.settings.downloadDirectory;
      case 'download:openFile':
      case 'download:openFolder':
      case 'app:openBrowserSetup':
      case 'window:minimize':
      case 'window:maximize':
      case 'window:close':
      case 'window:drag':
        return true;
      default:
        return null;
    }
  }
}

function recomputeSummary(state: AppStateDto): void {
  let totalSpeed = 0;
  let activeCount = 0;
  let queuedCount = 0;
  let pausedCount = 0;
  let completedCount = 0;
  for (const item of state.items) {
    if (item.status === 'Downloading') {
      activeCount++;
      totalSpeed += item.speed;
    } else if (item.status === 'Queued') queuedCount++;
    else if (item.status === 'Paused') pausedCount++;
    else if (item.status === 'Completed') completedCount++;
  }
  state.totalSpeed = totalSpeed;
  state.activeCount = activeCount;
  state.queuedCount = queuedCount;
  state.pausedCount = pausedCount;
  state.completedCount = completedCount;
  state.speedHistory = [...state.speedHistory.slice(1), totalSpeed];
}

function buildInitialDemoState(): AppStateDto {
  const wave = Array.from({ length: 48 }, (_, i) => {
    const mb = 21 + 5.5 * Math.sin(i * 0.25) + 2.8 * Math.cos(i * 0.55);
    return Math.round(mb * 1024 * 1024);
  });

  const items: DownloadItemDto[] = [
    {
      id: 'demo-1',
      fileName: 'ubuntu-24.04.2-desktop-amd64.iso',
      displayName: 'ubuntu-24.04.2-desktop-amd64.iso',
      url: 'https://releases.ubuntu.com/24.04/ubuntu-24.04.2-desktop-amd64.iso',
      savePath: 'C:\\Users\\Ferdi\\Downloads\\ubuntu-24.04.2-desktop-amd64.iso',
      directory: 'C:\\Users\\Ferdi\\Downloads',
      kind: 'File',
      category: 'Compressed',
      status: 'Downloading',
      totalBytes: 6_210_000_000,
      downloadedBytes: 2_608_200_000,
      progress: 0.42,
      speed: 18_400_000,
      activeConnections: 16,
      supportsRanges: true,
      stage: '16 connections',
      etaSeconds: 195,
      createdAt: new Date(Date.now() - 120_000).toISOString(),
    },
    {
      id: 'demo-2',
      fileName: 'Lecture 07 - Distributed Consensus.mp4',
      displayName: 'Lecture 07 - Distributed Consensus.mp4',
      url: 'https://cdn.university.edu/courses/ds/lecture07.mp4',
      savePath: 'C:\\Users\\Ferdi\\Downloads\\Videos\\Lecture 07 - Distributed Consensus.mp4',
      directory: 'C:\\Users\\Ferdi\\Downloads\\Videos',
      kind: 'Video',
      category: 'Videos',
      status: 'Downloading',
      totalBytes: 920_000_000,
      downloadedBytes: 699_200_000,
      progress: 0.76,
      speed: 9_100_000,
      activeConnections: 8,
      supportsRanges: true,
      stage: '1080p MP4 · Merging audio',
      etaSeconds: 24,
      createdAt: new Date(Date.now() - 320_000).toISOString(),
    },
    {
      id: 'demo-3',
      fileName: 'design-assets.zip',
      displayName: 'design-assets.zip',
      url: 'https://assets.example.com/design-assets.zip',
      savePath: 'C:\\Users\\Ferdi\\Downloads\\design-assets.zip',
      directory: 'C:\\Users\\Ferdi\\Downloads',
      kind: 'File',
      category: 'Compressed',
      status: 'Completed',
      totalBytes: 155_189_248,
      downloadedBytes: 155_189_248,
      progress: 1,
      speed: 0,
      activeConnections: 0,
      supportsRanges: true,
      scanResult: 'passed',
      createdAt: new Date(Date.now() - 900_000).toISOString(),
    },
    {
      id: 'demo-4',
      fileName: 'Architecture-Spec.pdf',
      displayName: 'Architecture-Spec.pdf',
      url: 'https://docs.example.com/Architecture-Spec.pdf',
      savePath: 'C:\\Users\\Ferdi\\Downloads\\Documents\\Architecture-Spec.pdf',
      directory: 'C:\\Users\\Ferdi\\Downloads\\Documents',
      kind: 'File',
      category: 'Documents',
      status: 'Completed',
      totalBytes: 13_002_342,
      downloadedBytes: 13_002_342,
      progress: 1,
      speed: 0,
      activeConnections: 0,
      supportsRanges: true,
      scanResult: 'passed',
      createdAt: new Date(Date.now() - 3_600_000).toISOString(),
    },
    {
      id: 'demo-5',
      fileName: 'rustup-init.exe',
      displayName: 'rustup-init.exe',
      url: 'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe',
      savePath: 'C:\\Users\\Ferdi\\Downloads\\Programs\\rustup-init.exe',
      directory: 'C:\\Users\\Ferdi\\Downloads\\Programs',
      kind: 'File',
      category: 'Programs',
      status: 'Completed',
      totalBytes: 88_290_099,
      downloadedBytes: 88_290_099,
      progress: 1,
      speed: 0,
      activeConnections: 0,
      supportsRanges: true,
      scanResult: 'passed',
      createdAt: new Date(Date.now() - 7_200_000).toISOString(),
    },
    {
      id: 'demo-6',
      fileName: 'Ambient-Focus-Mix.mp3',
      displayName: 'Ambient-Focus-Mix.mp3',
      url: 'https://audio.example.com/Ambient-Focus-Mix.mp3',
      savePath: 'C:\\Users\\Ferdi\\Downloads\\Music\\Ambient-Focus-Mix.mp3',
      directory: 'C:\\Users\\Ferdi\\Downloads\\Music',
      kind: 'File',
      category: 'Music',
      status: 'Paused',
      totalBytes: 54_000_000,
      downloadedBytes: 17_280_000,
      progress: 0.32,
      speed: 0,
      activeConnections: 0,
      supportsRanges: true,
      createdAt: new Date(Date.now() - 10_800_000).toISOString(),
    },
  ];

  return {
    items,
    totalSpeed: 27_500_000,
    activeCount: 2,
    queuedCount: 0,
    pausedCount: 1,
    completedCount: 3,
    speedHistory: wave,
    diskFreeBytes: 53_900_000_000,
    defaultDirectory: 'C:\\Users\\Ferdi\\Downloads',
    bridgePort: 48213,
    version: '2.0.0',
    settings: {
      downloadDirectory: 'C:\\Users\\Ferdi\\Downloads',
      connectionsPerDownload: 16,
      maxConcurrentDownloads: 3,
      speedLimitKbps: 0,
      minCaptureSizeMb: 0,
      capturedExtensions: 'zip,rar,7z,iso,exe,msi,mp4,mkv,mp3,pdf,torrent',
      preferredVideoFormat: 'mp4',
      maxVideoResolution: 0,
      language: 'en',
      appTheme: 'light',
      accentColor: '#FF2E93',
      animationLevel: 'full',
      startWithWindows: false,
      clipboardWatcherEnabled: true,
      notificationsEnabled: true,
      autoCategorizeSubfolders: true,
      virusScanEnabled: false,
      schedulerEnabled: false,
      schedulerStartTime: '02:00',
      schedulerStopTime: '07:00',
      schedulerAutoResume: true,
      schedulerAutoPause: true,
    },
    updateAvailable: null,
  };
}

export const bridge = new DesktopBridge();
