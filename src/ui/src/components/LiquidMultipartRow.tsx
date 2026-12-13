import { memo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import type { CopyDict } from '../lib/i18n';
import type { MultipartBatch } from '../lib/format';
import { formatBytes, formatSpeed } from '../lib/format';
import { FileGlyph } from './FileGlyph';
import { LiquidDownloadRow } from './LiquidDownloadRow';

interface Props {
  batch: MultipartBatch;
  expandedId: string | null;
  isTr: boolean;
  copy: CopyDict;
  onToggleExpand: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onOpenFile: (id: string) => void;
  onOpenFolder: (id: string) => void;
  onScan: (id: string) => void;
  onRemove: (id: string, deleteFile: boolean) => void;
}

export const LiquidMultipartRow = memo(function LiquidMultipartRow({
  batch,
  expandedId,
  isTr,
  copy,
  onToggleExpand,
  onPause,
  onResume,
  onOpenFile,
  onOpenFolder,
  onScan,
  onRemove,
}: Props) {
  const [open, setOpen] = useState(false);
  const ratio =
    batch.totalBytes > 0
      ? Math.max(0, Math.min(1, batch.downloadedBytes / batch.totalBytes))
      : Math.max(0, Math.min(1, batch.completedCount / Math.max(1, batch.items.length)));

  return (
    <div className="glass-row overflow-hidden relative">
      {ratio > 0 && batch.completedCount < batch.items.length && (
        <div
          className="absolute inset-0 origin-left pointer-events-none"
          style={{
            transform: `scaleX(${ratio})`,
            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'transform',
            background: 'linear-gradient(90deg, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.04) 0%, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.14) 100%)',
          }}
        />
      )}

      <div
        onClick={() => setOpen((v) => !v)}
        className="relative z-10 px-4 py-3 flex items-center gap-3.5 cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
      >
        <motion.div
          animate={{ rotate: open ? 90 : 0 }}
          transition={{ type: 'spring', stiffness: 450, damping: 30 }}
          style={{ color: 'var(--ink-2)' }}
        >
          <ChevronRight size={16} />
        </motion.div>

        <FileGlyph item={{ displayName: batch.label, kind: 'File' }} />

        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-semibold truncate" style={{ color: 'var(--ink)' }}>
            {batch.label}
          </div>
          <div className="text-[12px] tabular-nums mt-0.5" style={{ color: 'var(--ink-2)' }}>
            {copy.partsProgress(batch.items.length, batch.completedCount)} · {formatBytes(batch.downloadedBytes)} / {formatBytes(batch.totalBytes)}
          </div>
        </div>

        {batch.isActive && (
          <span className="tabular-nums text-[13px] font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
            {formatSpeed(batch.speed)}
          </span>
        )}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className="relative z-10 overflow-hidden"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <div className="p-2.5 pl-8 space-y-1.5">
              {batch.items.map((item) => (
                <LiquidDownloadRow
                  key={item.id}
                  item={item}
                  expanded={expandedId === item.id}
                  isTr={isTr}
                  copy={copy}
                  onToggleExpand={onToggleExpand}
                  onPause={onPause}
                  onResume={onResume}
                  onOpenFile={onOpenFile}
                  onOpenFolder={onOpenFolder}
                  onScan={onScan}
                  onRemove={onRemove}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
