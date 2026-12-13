import type { DownloadItemDto } from './types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  const digits = idx === 0 ? 0 : val >= 100 ? 0 : val >= 10 ? 1 : 2;
  return `${val.toFixed(digits)} ${units[idx]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatEta(seconds: number | null | undefined, isTr: boolean, estimated?: boolean): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const s = Math.max(1, Math.round(seconds));
  const prefix = estimated ? '~' : '';
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (isTr) {
    if (days >= 1) return `${prefix}${days}g ${hours}sa`;
    if (hours >= 1) return `${prefix}${hours}sa ${mins}dk`;
    if (mins >= 1) return `${prefix}${mins}dk ${secs}sn`;
    return `${prefix}${secs}sn`;
  }
  if (days >= 1) return `${prefix}${days}d ${hours}h`;
  if (hours >= 1) return `${prefix}${hours}h ${mins}m`;
  if (mins >= 1) return `${prefix}${mins}m ${secs}s`;
  return `${prefix}${secs}s`;
}

export type FileIconKind = 'video' | 'audio' | 'archive' | 'disk' | 'document' | 'app' | 'torrent' | 'image' | 'file';

export interface FileVisual {
  kind: FileIconKind;
  bgLight: string;
  bgDark: string;
  fg: string;
}

const VISUALS: Record<FileIconKind, FileVisual> = {
  video: { kind: 'video', bgLight: '#FFEAF3', bgDark: 'rgba(255,46,147,0.16)', fg: '#FF2E93' },
  audio: { kind: 'audio', bgLight: '#F3EAFF', bgDark: 'rgba(139,92,246,0.16)', fg: '#8B5CF6' },
  archive: { kind: 'archive', bgLight: '#FFF3E0', bgDark: 'rgba(245,158,11,0.16)', fg: '#E07B00' },
  disk: { kind: 'disk', bgLight: '#E8F4FF', bgDark: 'rgba(14,165,233,0.16)', fg: '#0284C7' },
  document: { kind: 'document', bgLight: '#E6F9F1', bgDark: 'rgba(16,185,129,0.16)', fg: '#059669' },
  app: { kind: 'app', bgLight: '#EEF0FF', bgDark: 'rgba(99,102,241,0.16)', fg: '#4F46E5' },
  torrent: { kind: 'torrent', bgLight: '#FFEBF4', bgDark: 'rgba(236,72,153,0.16)', fg: '#DB2777' },
  image: { kind: 'image', bgLight: '#FFF0EC', bgDark: 'rgba(244,63,94,0.16)', fg: '#E11D48' },
  file: { kind: 'file', bgLight: '#F1F2F6', bgDark: 'rgba(148,163,184,0.14)', fg: '#64748B' },
};

export function getFileVisual(item: Pick<DownloadItemDto, 'displayName' | 'kind'>): FileVisual {
  if (item.kind === 'Torrent') return VISUALS.torrent;
  if (item.kind === 'Video') return VISUALS.video;
  const name = (item.displayName || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1) : '';
  if (['mp4', 'mkv', 'mov', 'webm', 'avi', 'flv', 'wmv'].includes(ext)) return VISUALS.video;
  if (['mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'opus'].includes(ext)) return VISUALS.audio;
  if (['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'].includes(ext) || /\.(part\d+|00\d)$/.test(name)) return VISUALS.archive;
  if (['iso', 'img', 'dmg', 'vhd', 'vhdx'].includes(ext)) return VISUALS.disk;
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'epub', 'md'].includes(ext)) return VISUALS.document;
  if (['exe', 'msi', 'msix', 'apk', 'deb', 'rpm', 'appx', 'jar'].includes(ext)) return VISUALS.app;
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'psd', 'ai'].includes(ext)) return VISUALS.image;
  if (ext === 'torrent') return VISUALS.torrent;
  return VISUALS.file;
}

export function extractHost(url: string): string {
  if (!url) return '';
  if (url.startsWith('magnet:?')) return 'magnet';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export interface MultipartBatch {
  key: string;
  label: string;
  items: DownloadItemDto[];
  totalBytes: number;
  downloadedBytes: number;
  speed: number;
  completedCount: number;
  isActive: boolean;
}

export type DisplayEntry =
  | { kind: 'single'; item: DownloadItemDto }
  | { kind: 'group'; batch: MultipartBatch };

const MULTIPART_RE = /^(.*)\.(part\d+|z\d+|\d{3})\.(rar|zip|7z)$/i;
const VOLUME_RE = /^(.*)\.(rar|zip|7z)\.(\d{3})$/i;

function multipartKey(item: DownloadItemDto): { key: string; label: string } | null {
  const name = item.fileName || item.displayName;
  const m1 = MULTIPART_RE.exec(name);
  if (m1) {
    const label = `${m1[1]}.${m1[3]}`;
    return { key: `${item.directory}|${label}`.toLowerCase(), label };
  }
  const m2 = VOLUME_RE.exec(name);
  if (m2) {
    const label = `${m2[1]}.${m2[2]}`;
    return { key: `${item.directory}|${label}`.toLowerCase(), label };
  }
  return null;
}

export function groupDownloads(items: DownloadItemDto[]): DisplayEntry[] {
  const buckets = new Map<string, { label: string; items: DownloadItemDto[] }>();
  for (const item of items) {
    const info = multipartKey(item);
    if (!info) continue;
    const existing = buckets.get(info.key);
    if (existing) existing.items.push(item);
    else buckets.set(info.key, { label: info.label, items: [item] });
  }

  const emitted = new Set<string>();
  const entries: DisplayEntry[] = [];
  for (const item of items) {
    const info = multipartKey(item);
    if (!info) {
      entries.push({ kind: 'single', item });
      continue;
    }
    const group = buckets.get(info.key)!;
    if (group.items.length < 2) {
      entries.push({ kind: 'single', item });
      continue;
    }
    if (emitted.has(info.key)) continue;
    emitted.add(info.key);
    const allKnown = group.items.every((x) => x.totalBytes > 0);
    entries.push({
      kind: 'group',
      batch: {
        key: info.key,
        label: group.label,
        items: group.items,
        totalBytes: allKnown ? group.items.reduce((a, b) => a + b.totalBytes, 0) : -1,
        downloadedBytes: group.items.reduce((a, b) => a + b.downloadedBytes, 0),
        speed: group.items.filter((x) => x.status === 'Downloading').reduce((a, b) => a + b.speed, 0),
        completedCount: group.items.filter((x) => x.status === 'Completed').length,
        isActive: group.items.some((x) => x.status === 'Downloading'),
      },
    });
  }
  return entries;
}
