import { memo, useEffect, useState } from 'react';
import {
  File,
  FileArchive,
  FileText,
  Film,
  Image as ImageIcon,
  Magnet,
  Music,
  Package,
  Play,
} from 'lucide-react';
import { getFileVisual } from '../lib/format';
import type { DownloadItemDto } from '../lib/types';

interface Props {
  item: Pick<DownloadItemDto, 'displayName' | 'kind' | 'thumbnailUrl' | 'thumbnailKind'>;
  size?: 'md' | 'lg';
}

const TILE_GRADIENTS: Record<string, { top: string; bottom: string; glow: string }> = {
  disk: { top: '#5EC8FF', bottom: '#2563EB', glow: 'rgba(37, 99, 235, 0.30)' },
  video: { top: '#FF6BB5', bottom: '#E11D74', glow: 'rgba(225, 29, 116, 0.30)' },
  archive: { top: '#FFC44D', bottom: '#EA6B0C', glow: 'rgba(234, 107, 12, 0.30)' },
  document: { top: '#4AE3A8', bottom: '#059669', glow: 'rgba(5, 150, 105, 0.30)' },
  app: { top: '#B197FC', bottom: '#6D28D9', glow: 'rgba(109, 40, 217, 0.30)' },
  audio: { top: '#F472B6', bottom: '#9333EA', glow: 'rgba(147, 51, 234, 0.30)' },
  torrent: { top: '#FB7185', bottom: '#BE123C', glow: 'rgba(190, 18, 60, 0.30)' },
  image: { top: '#FF8A65', bottom: '#E11D48', glow: 'rgba(225, 29, 72, 0.30)' },
  file: { top: '#94A3B8', bottom: '#475569', glow: 'rgba(71, 85, 105, 0.26)' },
};

export const FileGlyph = memo(function FileGlyph({ item, size = 'md' }: Props) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [item.thumbnailUrl]);

  const visual = getFileVisual(item);
  const thumbUrl = item.thumbnailUrl;
  const thumbKind = item.thumbnailKind;

  if (thumbUrl && !imgFailed) {
    const isPreview = thumbKind === 'preview';
    const isVideo = visual.kind === 'video' || item.kind === 'Video';
    const boxClass = size === 'lg' ? 'w-12 h-12 rounded-[17px]' : 'w-11 h-11 rounded-[16px]';

    if (isPreview) {
      return (
        <div
          className={`${boxClass} shrink-0 relative overflow-hidden transition-transform duration-200 ease-out group-hover:scale-105`}
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            boxShadow: '0 4px 12px -4px rgba(0,0,0,0.28)',
          }}
        >
          <img
            src={thumbUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover block"
          />
          {isVideo && (
            <span
              className="absolute bottom-1 right-1 w-4 h-4 rounded-full flex items-center justify-center pointer-events-none"
              style={{
                background: 'rgba(12, 14, 22, 0.72)',
                border: '1px solid rgba(255,255,255,0.28)',
              }}
            >
              <Play size={8.5} fill="#FFFFFF" color="#FFFFFF" className="translate-x-[0.5px]" />
            </span>
          )}
        </div>
      );
    }

    return (
      <div
        className={`${boxClass} shrink-0 flex items-center justify-center relative overflow-hidden transition-transform duration-200 ease-out group-hover:scale-105`}
        style={{
          background: 'var(--surface-hover)',
          border: '1px solid var(--border)',
          boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.22)',
        }}
      >
        <img
          src={thumbUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className={size === 'lg' ? 'w-8 h-8 object-contain drop-shadow-sm' : 'w-7 h-7 object-contain drop-shadow-sm'}
        />
      </div>
    );
  }

  const grad = TILE_GRADIENTS[visual.kind] ?? TILE_GRADIENTS.file;
  const dim = size === 'lg' ? 'w-12 h-12 rounded-full' : 'w-11 h-11 rounded-full';
  const iconSize = size === 'lg' ? 21 : 19;

  return (
    <div
      className={`${dim} shrink-0 flex items-center justify-center relative overflow-hidden transition-transform duration-200 ease-out group-hover:scale-105 group-hover:-rotate-3`}
      style={{
        background: `linear-gradient(155deg, ${grad.top} 0%, ${grad.bottom} 100%)`,
        color: '#FFFFFF',
        border: '1px solid rgba(255,255,255,0.45)',
        boxShadow: 'inset 0 1.5px 1.5px rgba(255,255,255,0.55), inset 0 -1.5px 2px rgba(0,0,0,0.16)',
      }}
    >
      {/* Top glossy glass crescent highlight */}
      <div
        className="absolute inset-x-1 top-0.5 h-[44%] rounded-full pointer-events-none"
        style={{
          background: 'linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.03) 100%)',
        }}
      />

      {visual.kind === 'disk' ? (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" className="relative z-10">
          <circle cx="12" cy="12" r="9" fill="rgba(255,255,255,0.22)" stroke="white" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="3.2" fill="rgba(255,255,255,0.85)" />
          <circle cx="12" cy="12" r="1.2" fill={grad.bottom} />
        </svg>
      ) : (
        <InnerIcon kind={visual.kind} size={iconSize} />
      )}
    </div>
  );
});

function InnerIcon({ kind, size }: { kind: string; size: number }) {
  const Icon = (() => {
    switch (kind) {
      case 'video':
        return Film;
      case 'audio':
        return Music;
      case 'archive':
        return FileArchive;
      case 'document':
        return FileText;
      case 'app':
        return Package;
      case 'torrent':
        return Magnet;
      case 'image':
        return ImageIcon;
      default:
        return File;
    }
  })();
  return <Icon size={size} strokeWidth={2} className="relative z-10" />;
}
