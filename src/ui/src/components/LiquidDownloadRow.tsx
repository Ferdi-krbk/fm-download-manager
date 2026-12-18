import { memo, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  Pause,
  Play,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { CopyDict } from '../lib/i18n';
import type { DownloadItemDto } from '../lib/types';
import { extractHost, formatBytes, formatEta, formatSpeed } from '../lib/format';
import { FileGlyph } from './FileGlyph';
import { NumberOdometer } from './NumberOdometer';

interface Props {
  item: DownloadItemDto;
  index?: number;
  expanded: boolean;
  selected?: boolean;
  selectionMode?: boolean;
  isTr: boolean;
  copy: CopyDict;
  onToggleExpand: (id: string) => void;
  onToggleSelect?: (id: string, shiftKey: boolean) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onOpenFile: (id: string) => void;
  onOpenFolder: (id: string) => void;
  onScan: (id: string) => void;
  onRemove: (id: string, deleteFile: boolean) => void;
}

export const LiquidDownloadRow = memo(function LiquidDownloadRow({
  item,
  expanded,
  selected = false,
  selectionMode = false,
  isTr,
  copy,
  onToggleExpand,
  onToggleSelect,
  onPause,
  onResume,
  onOpenFile,
  onOpenFolder,
  onScan,
  onRemove,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [mountDetail, setMountDetail] = useState(expanded);
  const [openVisual, setOpenVisual] = useState(expanded);
  const prevStatusRef = useRef(item.status);
  const [justCompleted, setJustCompleted] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const triggerRemove = (deleteFile: boolean) => {
    if (deleting) return;
    setDeleting(true);
    setTimeout(() => onRemove(item.id, deleteFile), 210);
  };

  const isDownloading = item.status === 'Downloading';
  const isCompleted = item.status === 'Completed';
  const isPaused = item.status === 'Paused';
  const isFailed = item.status === 'Failed';
  const isQueued = item.status === 'Queued';

  useEffect(() => {
    if (prevStatusRef.current !== 'Completed' && item.status === 'Completed') {
      setJustCompleted(true);
      const t = setTimeout(() => setJustCompleted(false), 950);
      prevStatusRef.current = item.status;
      return () => clearTimeout(t);
    }
    prevStatusRef.current = item.status;
  }, [item.status]);

  useEffect(() => {
    if (expanded) {
      setMountDetail(true);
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
      const t = setTimeout(() => setMountDetail(false), 260);
      return () => clearTimeout(t);
    }
  }, [expanded]);

  const canPause = isDownloading || isQueued;
  const canResume = isPaused || isFailed;
  const clamped = Math.max(0, Math.min(1, item.progress));
  const pct = Math.round(clamped * 100);
  const host = extractHost(item.url);

  const washRef = useRef<HTMLDivElement>(null);
  const meniscusRef = useRef<HTMLDivElement>(null);
  const simRef = useRef({
    display: clamped,
    target: clamped,
    lastTickAt: performance.now(),
    velocity: 0,
    active: isDownloading,
  });

  useEffect(() => {
    const s = simRef.current;
    s.target = clamped;
    s.lastTickAt = performance.now();
    s.active = isDownloading;
    s.velocity = isDownloading && item.totalBytes > 0 && item.speed > 0 ? item.speed / item.totalBytes : 0;
    if (clamped < s.display - 0.05) {
      s.display = clamped;
    }
  }, [clamped, item.speed, item.totalBytes, isDownloading]);

  const showWash = !isCompleted && clamped > 0;
  useEffect(() => {
    if (!showWash) return;
    let rafId = 0;
    let prev = performance.now();

    const applyTransforms = (val: number) => {
      if (washRef.current) {
        washRef.current.style.transform = `scaleX(${val.toFixed(6)})`;
      }
      if (meniscusRef.current) {
        meniscusRef.current.style.transform = `translate3d(${(val * 100).toFixed(4)}%, 0, 0)`;
      }
    };

    applyTransforms(simRef.current.display);

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
      prev = now;
      const s = simRef.current;
      const elapsedSinceTick = Math.min(0.55, Math.max(0, (now - s.lastTickAt) / 1000));
      const predicted = s.active ? Math.min(0.998, s.target + s.velocity * elapsedSinceTick) : s.target;
      const alpha = 1 - Math.exp(-dt * 8.5);
      s.display += (predicted - s.display) * alpha;
      applyTransforms(s.display);

      if (!s.active && Math.abs(predicted - s.display) < 0.0002) {
        s.display = predicted;
        applyTransforms(predicted);
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [showWash, isDownloading, clamped]);

  const liquidBackground = isFailed
    ? 'linear-gradient(90deg, rgba(239,68,68,0.06) 0%, rgba(239,68,68,0.18) 100%)'
    : isPaused
      ? 'linear-gradient(90deg, rgba(130,130,145,0.05) 0%, rgba(130,130,145,0.14) 100%)'
      : 'linear-gradient(90deg, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.04) 0%, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.17) 100%)';

  const meniscusColor = isFailed ? 'var(--danger)' : isPaused ? 'var(--ink-3)' : 'var(--accent)';

  const subtitle = isCompleted
    ? `${formatBytes(item.totalBytes)} · ${copy.statusCompleted}`
    : isFailed
      ? item.error || copy.statusFailed
      : `${pct}% · ${formatBytes(item.downloadedBytes)} / ${formatBytes(item.totalBytes)}`;

  const handleCopy = async () => {
    if (!item.url) return;
    try {
      await navigator.clipboard.writeText(item.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="group glass-row relative overflow-hidden"
      style={{
        ...(expanded || selected
          ? {
              boxShadow: 'var(--shadow-card), 0 0 0 1.5px var(--accent-ring)',
              ...(selected ? { background: 'var(--surface-hover)' } : {}),
            }
          : {}),
        ...(deleting
          ? {
              opacity: 0,
              transform: 'scale(0.95) translate3d(0, -6px, 0)',
              maxHeight: 0,
              marginTop: -6,
              marginBottom: -6,
              borderColor: 'transparent',
              pointerEvents: 'none',
              transition: 'opacity 170ms ease, transform 200ms cubic-bezier(0.32, 0, 0.2, 1), max-height 210ms cubic-bezier(0.32, 0, 0.2, 1), margin 210ms ease',
            }
          : { maxHeight: 420 }),
      }}
    >
      {/* 100% GPU 60-120fps Continuous Liquid Progress Wash */}
      {showWash && (
        <>
          <div
            ref={washRef}
            className={`absolute inset-0 origin-left pointer-events-none overflow-hidden ${isDownloading ? 'liquid-shimmer' : ''}`}
            style={{
              background: liquidBackground,
              willChange: 'transform',
            }}
          />
          {pct < 100 && (
            <div
              ref={meniscusRef}
              className="absolute inset-0 pointer-events-none"
              style={{
                willChange: 'transform',
              }}
            >
              <div
                className="w-[2.5px] h-full -ml-[2.5px]"
                style={{
                  background: meniscusColor,
                  boxShadow: isDownloading
                    ? '0 0 14px 2px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.45)'
                    : 'none',
                }}
              />
            </div>
          )}
        </>
      )}

      {/* Main Row */}
      <div
        onClick={(e) => {
          if (selectionMode && onToggleSelect) {
            onToggleSelect(item.id, e.shiftKey);
            return;
          }
          if ((e.ctrlKey || e.metaKey || e.shiftKey) && onToggleSelect) {
            onToggleSelect(item.id, e.shiftKey);
            return;
          }
          onToggleExpand(item.id);
        }}
        onDoubleClick={() => {
          if (!selectionMode && isCompleted) onOpenFile(item.id);
        }}
        className={`relative z-10 px-4 py-3 flex items-center gap-3.5 cursor-pointer rounded-[26px] transition-colors ${
          isCompleted && !selected ? 'hover:bg-[var(--surface-hover)]' : ''
        }`}
      >
        {onToggleSelect && (
          <button
            type="button"
            aria-label={isTr ? 'Seç' : 'Select'}
            aria-pressed={selected}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(item.id, e.shiftKey);
            }}
            className={`shrink-0 flex items-center justify-center rounded-full cursor-pointer transition-[width,margin,opacity,transform,background-color] duration-200 ease-out ${
              selected || selectionMode
                ? 'w-5 h-5 mr-0 opacity-100 scale-100'
                : 'w-0 -mr-3.5 opacity-0 scale-75 group-hover:w-5 group-hover:h-5 group-hover:mr-0 group-hover:opacity-100 group-hover:scale-100'
            }`}
            style={{
              background: selected ? 'var(--accent)' : 'var(--surface-tint)',
              border: selected ? '1px solid transparent' : '1.5px solid var(--border-strong)',
              color: 'var(--on-accent)',
              boxShadow: selected ? '0 2px 8px -2px var(--accent-ring)' : 'none',
            }}
          >
            {selected && <Check size={11.5} strokeWidth={3} />}
          </button>
        )}

        <FileGlyph item={item} />

        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-semibold tracking-tight truncate" style={{ color: 'var(--ink)' }}>
            {item.displayName}
          </div>
          <div
            className="text-[12px] tabular-nums truncate mt-0.5"
            style={{ color: isFailed ? 'var(--danger)' : 'var(--ink-2)' }}
          >
            {subtitle}
            {item.stage && !isCompleted ? ` · ${item.stage}` : ''}
          </div>
        </div>

        {/* Staggered GPU Quick Controls */}
        <div
          className="flex items-center gap-1 opacity-0 translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-[opacity,transform] duration-200 ease-out shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {canPause && (
            <button
              type="button"
              onClick={() => onPause(item.id)}
              title={copy.pause}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer pill-glass-hover transition-transform duration-150 delay-[0ms]"
              style={{ color: 'var(--ink)' }}
            >
              <Pause size={13.5} />
            </button>
          )}
          {canResume && (
            <button
              type="button"
              onClick={() => onResume(item.id)}
              title={copy.resume}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer pill-glass-hover transition-transform duration-150 delay-[25ms]"
              style={{ color: 'var(--accent)' }}
            >
              <Play size={13.5} />
            </button>
          )}
          {isCompleted && (
            <button
              type="button"
              onClick={() => onOpenFile(item.id)}
              title={copy.openFile}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer pill-glass-hover transition-transform duration-150 delay-[25ms]"
              style={{ color: 'var(--ink)' }}
            >
              <ExternalLink size={13.5} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenFolder(item.id)}
            title={copy.openFolder}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer pill-glass-hover transition-transform duration-150 delay-[55ms]"
            style={{ color: 'var(--ink)' }}
          >
            <FolderOpen size={13.5} />
          </button>
          <button
            type="button"
            onClick={(e) => triggerRemove(e.shiftKey)}
            title={isTr ? 'Sil (Shift+Tık: dosyayla sil)' : 'Remove (Shift+Click: delete file)'}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer pill-glass-hover transition-colors duration-150 delay-[80ms] hover:text-[var(--danger)]"
            style={{ color: 'var(--ink-2)' }}
          >
            <Trash2 size={13.5} />
          </button>
        </div>

        {/* Right Telemetry / Status Badge */}
        <div className="shrink-0 text-right min-w-[82px]">
          {isDownloading ? (
            <div>
              <div className="tabular-nums text-[13.5px] font-semibold" style={{ color: 'var(--ink)' }}>
                <NumberOdometer value={formatSpeed(item.speed)} />
              </div>
              <div className="tabular-nums text-[11.5px]" style={{ color: 'var(--ink-2)' }}>
                {formatEta(item.etaSeconds, isTr, item.isTotalEstimated)} {copy.left}
              </div>
            </div>
          ) : isCompleted ? (
            <div className="flex justify-end">
              <span className="relative inline-flex items-center justify-center">
                {justCompleted && (
                  <span className="check-ripple absolute inset-0 rounded-full border-2 border-[#22C55E] pointer-events-none" />
                )}
                <span
                  className="relative w-6 h-6 rounded-full inline-flex items-center justify-center text-white shadow-sm"
                  style={{ background: '#22C55E' }}
                >
                  {justCompleted ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                      <motion.path
                        d="M5 13l4 4L19 7"
                        stroke="#FFFFFF"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>
                  ) : (
                    <Check size={13.5} strokeWidth={2.7} />
                  )}
                </span>
              </span>
            </div>
          ) : isFailed ? (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap"
              style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
            >
              <AlertCircle size={12} />
              <span>{copy.statusFailed}</span>
            </span>
          ) : (
            <span
              className="inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap"
              style={{ background: 'var(--surface-hover)', color: 'var(--ink-2)' }}
            >
              {isPaused ? copy.statusPaused : copy.statusQueued}
            </span>
          )}
        </div>
      </div>

      {/* Lazy-Mounted Zero-Stutter Native CSS Grid Accordion Detail Card */}
      {mountDetail && (
        <div
          className="accordion-grid relative z-10"
          data-open={openVisual}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="accordion-body">
            <div
              className="accordion-card mx-4 mb-3.5 p-3.5 rounded-[24px] space-y-3"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
              }}
            >
              {/* Crisp Oval Metadata Pills */}
              <div className="flex flex-wrap items-center gap-2 text-[11.5px] tabular-nums">
                {host && <MetaPill label={host} />}
                <MetaPill label={`${copy.connections}: ${item.activeConnections}`} />
                <MetaPill label={`${copy.resumable}: ${item.supportsRanges ? copy.yes : copy.no}`} />
                {item.scanResult && <MetaPill label={`${copy.antivirus}: ${item.scanResult}`} accent />}
              </div>

              {/* URL + Save path (Unified Clean App Font) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[12px]">
                <div
                  className="px-3.5 py-2 rounded-full flex items-center justify-between gap-2 min-w-0"
                  style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)' }}
                >
                  <span className="truncate select-text font-medium" style={{ color: 'var(--ink-2)' }}>
                    {item.url}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="shrink-0 flex items-center gap-1 font-semibold cursor-pointer whitespace-nowrap pill-glass-hover px-2 py-0.5"
                    style={{ color: 'var(--accent)' }}
                  >
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copied ? copy.copied : copy.copyUrl}</span>
                  </button>
                </div>

                <div
                  className="px-3.5 py-2 rounded-full truncate select-text font-medium"
                  style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink-2)' }}
                  title={item.savePath || item.directory}
                >
                  {item.savePath || item.directory}
                </div>
              </div>

              {/* Oval Action Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {canPause && (
                    <OvalBtn icon={Pause} label={copy.pause} onClick={() => onPause(item.id)} />
                  )}
                  {canResume && (
                    <OvalBtn icon={Play} label={copy.resume} onClick={() => onResume(item.id)} primary />
                  )}
                  {isCompleted && (
                    <OvalBtn icon={ExternalLink} label={copy.openFile} onClick={() => onOpenFile(item.id)} primary />
                  )}
                  <OvalBtn icon={FolderOpen} label={copy.openFolder} onClick={() => onOpenFolder(item.id)} />
                  {(isCompleted || isFailed) && item.savePath && (
                    <OvalBtn icon={ShieldCheck} label={copy.scanNow} onClick={() => onScan(item.id)} />
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <OvalBtn icon={Trash2} label={copy.delete} onClick={() => triggerRemove(false)} />
                  <OvalBtn icon={Trash2} label={copy.deleteWithFile} onClick={() => triggerRemove(true)} danger />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

function MetaPill({ label, accent }: { label: string; accent?: boolean }) {
  return (
    <span
      className="px-2.5 py-1 rounded-full font-medium whitespace-nowrap"
      style={{
        background: accent ? 'var(--emerald-soft)' : 'var(--surface-tint)',
        color: accent ? 'var(--emerald)' : 'var(--ink-2)',
      }}
    >
      {label}
    </span>
  );
}

function OvalBtn({
  icon: Icon,
  label,
  onClick,
  primary,
  danger,
}: {
  icon: typeof Play;
  label: string;
  onClick: () => void;
  primary?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[12px] font-medium cursor-pointer whitespace-nowrap shrink-0 pill-glass-hover"
      style={
        primary
          ? { background: 'var(--accent)', color: 'var(--on-accent)' }
          : danger
            ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
            : { background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }
      }
    >
      <Icon size={12.5} />
      <span>{label}</span>
    </button>
  );
}
