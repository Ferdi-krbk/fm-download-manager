import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronUp, Gauge, Pause, Play } from 'lucide-react';
import type { CopyDict } from '../lib/i18n';
import { formatSpeed } from '../lib/format';

interface Props {
  copy: CopyDict;
  isTr: boolean;
  totalSpeed: number;
  activeCount: number;
  pausedCount: number;
  speedHistory: number[];
  speedLimitKbps: number;
  onChangeSpeedLimit: (kbps: number) => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
}

const EQ_HEIGHTS = [0.45, 0.85, 0.55, 1, 0.7, 0.95, 0.5, 0.8, 0.4];

export function DynamicIsland({
  copy,
  isTr,
  totalSpeed,
  activeCount,
  pausedCount,
  speedHistory,
  speedLimitKbps,
  onChangeSpeedLimit,
  onPauseAll,
  onResumeAll,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const capsuleRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const limitMb = Math.round(speedLimitKbps / 1024);

  const handlePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = capsuleRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      el.style.setProperty('--gx', `${x.toFixed(1)}px`);
      el.style.setProperty('--gy', `${y.toFixed(1)}px`);
    });
  };

  useEffect(() => {
    if (!expanded) return;
    const onDown = (e: MouseEvent) => {
      if (hostRef.current && !hostRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded]);

  const spark = useMemo(() => {
    const samples = speedHistory.length > 1 ? speedHistory : [0, 0];
    const w = 324;
    const h = 58;
    const max = Math.max(...samples, 512 * 1024);
    const step = w / (samples.length - 1);
    const pts = samples.map((v, i) => ({
      x: i * step,
      y: Math.max(4, Math.min(h - 4, h - (v / max) * (h - 8) - 4)),
    }));
    let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const cx = (p0.x + p1.x) / 2;
      line += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return { line, area: `${line} L ${w} ${h} L 0 ${h} Z`, tip: pts[pts.length - 1] };
  }, [speedHistory]);

  return (
    <div ref={hostRef} className="relative h-[40px] flex justify-center items-start z-50" data-no-drag="true">
      {/* Single-Body Morphing Dynamic Island (100% GPU expanded body transition) */}
      <motion.div
        ref={capsuleRef}
        onMouseMove={handlePointerMove}
        whileHover={expanded ? undefined : { scale: 1.035, y: -0.5 }}
        whileTap={expanded ? undefined : { scale: 0.96 }}
        animate={{
          width: expanded ? 356 : 'auto',
          borderRadius: expanded ? 28 : 999,
        }}
        transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.85 }}
        onClick={() => {
          if (!expanded) setExpanded(true);
        }}
        className={`glass-glint overflow-hidden text-white ${expanded ? 'cursor-default' : 'cursor-pointer'}`}
        style={{
          background: 'linear-gradient(155deg, rgba(28, 30, 44, 0.82) 0%, rgba(16, 17, 26, 0.86) 100%)',
          backdropFilter: 'blur(26px) saturate(190%)',
          WebkitBackdropFilter: 'blur(26px) saturate(190%)',
          border: activeCount > 0 ? '1px solid rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.36)' : '1px solid rgba(255,255,255,0.18)',
          boxShadow: expanded
            ? '0 26px 56px -12px rgba(0,0,0,0.58), inset 0 1px 1px rgba(255,255,255,0.22)'
            : activeCount > 0
              ? '0 10px 28px -6px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.35), var(--shadow-island)'
              : 'var(--shadow-island)',
        }}
      >
        {/* Top Row */}
        <div
          className={`h-[40px] flex items-center justify-between gap-3.5 whitespace-nowrap ${expanded ? 'px-4 pt-1' : 'px-4'}`}
        >
          <div className="flex items-center gap-3">
            {activeCount > 0 ? (
              <>
                <div className="flex items-center gap-[2.5px] h-4" aria-hidden="true">
                  {EQ_HEIGHTS.map((ratio, idx) => (
                    <span
                      key={idx}
                      className="eq-bar w-[2.5px] rounded-full"
                      style={{
                        height: `${Math.round(ratio * 15)}px`,
                        background: 'var(--accent)',
                        animationDelay: `${idx * 85}ms`,
                      }}
                    />
                  ))}
                </div>
                <span className="tabular-nums text-[13.5px] font-semibold tracking-tight text-white">
                  {formatSpeed(totalSpeed)}
                </span>
                <span className="text-[12px] text-white/60 font-medium">
                  {activeCount} {copy.active.toLowerCase()}
                </span>
              </>
            ) : (
              <>
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: limitMb > 0 ? 'var(--accent)' : '#10B981' }}
                />
                <span className="text-[12.5px] font-medium text-white/90">
                  {isTr ? 'Hazır' : 'Ready'}
                </span>
                {limitMb > 0 && (
                  <span className="tabular-nums text-[11.5px] text-white/60">
                    · {limitMb} MB/s
                  </span>
                )}
              </>
            )}
          </div>

          {expanded ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.88 }}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(false);
              }}
              className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer bg-white/10 hover:bg-white/20 text-white/80"
            >
              <ChevronUp size={14} />
            </motion.button>
          ) : (
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
              style={{
                background: limitMb > 0 ? 'var(--accent-soft)' : 'rgba(255,255,255,0.09)',
                color: limitMb > 0 ? 'var(--accent)' : 'rgba(255,255,255,0.75)',
              }}
            >
              <Gauge size={13} />
            </span>
          )}
        </div>

        {/* Expanded Body inside the same morphing capsule */}
        <AnimatePresence mode="popLayout">
          {expanded && (
            <motion.div
              key="island-body"
              initial={{ opacity: 0, y: -8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 440, damping: 30 }}
              className="px-4 pb-4 pt-2"
            >
              {/* Live Bezier Wave */}
              <div className="rounded-[20px] px-2.5 py-2" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <svg width="324" height="58" viewBox="0 0 324 58" className="w-full overflow-visible">
                  <defs>
                    <linearGradient id="islandSpark" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.36" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={spark.area} fill="url(#islandSpark)" />
                  <path d={spark.line} fill="none" stroke="var(--accent)" strokeWidth="2.1" strokeLinecap="round" />
                  {totalSpeed > 0 && (
                    <>
                      <circle cx={spark.tip.x} cy={spark.tip.y} r="6.5" fill="var(--accent)" fillOpacity="0.3" />
                      <circle cx={spark.tip.x} cy={spark.tip.y} r="3" fill="var(--accent)" />
                    </>
                  )}
                </svg>
              </div>

              {/* Speed Limit Slider */}
              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-white/65">{copy.speedLimit}</span>
                  <span className="tabular-nums font-semibold" style={{ color: 'var(--accent)' }}>
                    {limitMb > 0 ? `${limitMb} MB/s` : copy.unlimited}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  value={limitMb}
                  onChange={(e) => onChangeSpeedLimit(Number(e.target.value) * 1024)}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>

              {/* Batch Controls */}
              {(activeCount > 0 || pausedCount > 0) && (
                <div className="flex items-center gap-2 mt-3 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                  {activeCount > 0 && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={onPauseAll}
                      className="flex-1 h-8 rounded-full flex items-center justify-center gap-1.5 text-[12px] font-medium cursor-pointer whitespace-nowrap"
                      style={{ background: 'rgba(255,255,255,0.11)', color: '#FFFFFF' }}
                    >
                      <Pause size={12.5} />
                      <span>{copy.pauseAll}</span>
                    </motion.button>
                  )}
                  {pausedCount > 0 && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={onResumeAll}
                      className="flex-1 h-8 rounded-full flex items-center justify-center gap-1.5 text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                      style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                    >
                      <Play size={12.5} />
                      <span>{copy.resumeAll}</span>
                    </motion.button>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
