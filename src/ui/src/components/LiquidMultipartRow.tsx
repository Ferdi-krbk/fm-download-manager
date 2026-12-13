import { memo, useEffect, useState } from 'react';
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
  const [mountBody, setMountBody] = useState(false);
  const [openVisual, setOpenVisual] = useState(false);

  useEffect(() => {
    if (open) {
      setMountBody(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setOpenVisual(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    } else {
      setOpenVisual(false);
      const t = setTimeout(() => setMountBody(false), 260);
      return () => clearTimeout(t);
    }
  }, [open]);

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
            transition: 'transform 450ms linear',
            willChange: 'transform',
            background: 'linear-gradient(90deg, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.04) 0%, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.14) 100%)',
          }}
        />
      )}

      <div
        onClick={() => setOpen((v) => !v)}
        className="relative z-10 px-4 py-3 flex items-center gap-3.5 cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
      >
        <div
          className={`transition-transform duration-200 ease-out ${open ? 'rotate-90' : ''}`}
          style={{ color: 'var(--ink-2)' }}
        >
          <ChevronRight size={16} />
        </div>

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

      {mountBody && (
        <div className="accordion-grid relative z-10" data-open={openVisual}>
          <div className="accordion-body">
            <div className="accordion-card p-2.5 pl-8 space-y-1.5" style={{ borderTop: '1px solid var(--border)' }}>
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
          </div>
        </div>
      )}
    </div>
  );
});
