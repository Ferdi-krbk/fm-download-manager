import { motion } from 'framer-motion';
import {
  File,
  FileArchive,
  FileText,
  Film,
  Image as ImageIcon,
  Magnet,
  Music,
  Package,
} from 'lucide-react';
import { getFileVisual } from '../lib/format';
import type { DownloadItemDto } from '../lib/types';

interface Props {
  item: Pick<DownloadItemDto, 'displayName' | 'kind'>;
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

export function FileGlyph({ item, size = 'md' }: Props) {
  const visual = getFileVisual(item);
  const grad = TILE_GRADIENTS[visual.kind] ?? TILE_GRADIENTS.file;
  const dim = size === 'lg' ? 'w-12 h-12 rounded-full' : 'w-11 h-11 rounded-full';
  const iconSize = size === 'lg' ? 21 : 19;

  return (
    <motion.div
      whileHover={{ scale: 1.09, rotate: -4 }}
      transition={{ type: 'spring', stiffness: 460, damping: 24 }}
      className={`${dim} shrink-0 flex items-center justify-center relative overflow-hidden`}
      style={{
        background: `linear-gradient(155deg, ${grad.top} 0%, ${grad.bottom} 100%)`,
        color: '#FFFFFF',
        border: '1px solid rgba(255,255,255,0.45)',
        boxShadow: `0 6px 14px -4px ${grad.glow}, inset 0 1.5px 2px rgba(255,255,255,0.68), inset 0 -2px 4px rgba(0,0,0,0.16)`,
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
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" className="relative z-10 drop-shadow-sm">
          <circle cx="12" cy="12" r="9" fill="rgba(255,255,255,0.22)" stroke="white" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="3.2" fill="rgba(255,255,255,0.85)" />
          <circle cx="12" cy="12" r="1.2" fill={grad.bottom} />
        </svg>
      ) : (
        <InnerIcon kind={visual.kind} size={iconSize} />
      )}
    </motion.div>
  );
}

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
  return <Icon size={size} strokeWidth={2} className="relative z-10 drop-shadow-sm" />;
}
