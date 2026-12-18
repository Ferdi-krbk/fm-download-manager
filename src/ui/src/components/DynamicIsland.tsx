import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronUp, Gauge, Pause, Play } from 'lucide-react';
import type { CopyDict } from '../lib/i18n';
import { formatSpeed } from '../lib/format';
import { NumberOdometer } from './NumberOdometer';
import { TextDecode } from './TextDecode';

interface Props {
  copy: CopyDict;
  isTr: boolean;
  accentColor: string;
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

function parseHexRgb(hex: string): [number, number, number] {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#FF2E93';
  return [
    parseInt(clean.slice(1, 3), 16),
    parseInt(clean.slice(3, 5), 16),
    parseInt(clean.slice(5, 7), 16),
  ];
}

interface WaveCanvasProps {
  accentColor: string;
  totalSpeed: number;
  speedHistory: number[];
}

function LiveWaveCanvas({ accentColor, totalSpeed, speedHistory }: WaveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latestSpeedRef = useRef(totalSpeed);
  const historyRef = useRef(speedHistory);
  const accentRgbRef = useRef<[number, number, number]>(parseHexRgb(accentColor));
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    latestSpeedRef.current = totalSpeed;
  }, [totalSpeed]);

  useEffect(() => {
    historyRef.current = speedHistory;
  }, [speedHistory]);

  useEffect(() => {
    accentRgbRef.current = parseHexRgb(accentColor);
    wakeRef.current?.();
  }, [accentColor, totalSpeed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const SAMPLE_COUNT = 72;
    const raw = historyRef.current.length > 1 ? historyRef.current : [latestSpeedRef.current, latestSpeedRef.current];
    const samples: number[] = [];
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const t = (i / (SAMPLE_COUNT - 1)) * (raw.length - 1);
      const i0 = Math.floor(t);
      const i1 = Math.min(raw.length - 1, i0 + 1);
      const frac = t - i0;
      samples.push(raw[i0] + (raw[i1] - raw[i0]) * frac);
    }

    let currentSmoothed = latestSpeedRef.current;
    let displayMax = Math.max(...samples, latestSpeedRef.current, 512 * 1024);
    let scrollPx = 0;
    let prevTime = performance.now();
    let rafId = 0;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth || 304;
      const cssH = canvas.clientHeight || 64;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const speedAlpha = 1 - Math.exp(-dt * 4.2);
      currentSmoothed += (latestSpeedRef.current - currentSmoothed) * speedAlpha;

      const stepPx = cssW / (SAMPLE_COUNT - 2);
      scrollPx += 36 * dt;
      while (scrollPx >= stepPx) {
        scrollPx -= stepPx;
        samples.shift();
        samples.push(currentSmoothed);
      }

      const peak = Math.max(...samples, currentSmoothed, 512 * 1024);
      const maxAlpha = 1 - Math.exp(-dt * 3.0);
      displayMax += (peak - displayMax) * maxAlpha;

      const [r, g, b] = accentRgbRef.current;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const padTop = 9;
      const padBottom = 6;
      const plotH = cssH - padTop - padBottom;
      const pts: { x: number; y: number }[] = [];

      for (let i = 0; i < samples.length; i++) {
        const x = i * stepPx - scrollPx;
        const norm = Math.max(0, Math.min(1, samples[i] / Math.max(1, displayMax)));
        const y = padTop + plotH * (1 - norm);
        pts.push({ x, y });
      }
      const headNorm = Math.max(0, Math.min(1, currentSmoothed / Math.max(1, displayMax)));
      const tipX = cssW - 4;
      const tipY = padTop + plotH * (1 - headNorm);
      pts.push({ x: tipX, y: tipY });

      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, cssH);
        ctx.lineTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const xc = (pts[i].x + pts[i + 1].x) / 2;
          const yc = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.lineTo(last.x, cssH);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, padTop, 0, cssH);
        grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.34)`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.01)`);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const xc = (pts[i].x + pts[i + 1].x) / 2;
          const yc = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
        }
        ctx.lineTo(last.x, last.y);
        ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        if (latestSpeedRef.current > 0 || currentSmoothed > 1024) {
          const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
          ctx.beginPath();
          ctx.arc(last.x, last.y, 6 + pulse * 2.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(0.24 - pulse * 0.08).toFixed(3)})`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(last.x, last.y, 3, 0, Math.PI * 2);
          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          ctx.fill();
        }
      }

      ctx.restore();
      const settledIdle =
        latestSpeedRef.current <= 0 &&
        currentSmoothed < 1024 &&
        samples.every((s) => s < 1024);
      if (!settledIdle) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const scheduleFrame = () => {
      if (!rafId) {
        prevTime = performance.now();
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    wakeRef.current = scheduleFrame;
    scheduleFrame();
    return () => {
      wakeRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return <canvas ref={canvasRef} className="w-full h-[64px] block" />;
}

export function DynamicIsland({
  copy,
  isTr,
  accentColor,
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
  const [mountPanel, setMountPanel] = useState(false);
  const [panelVisual, setPanelVisual] = useState(false);
  const [sliderDragging, setSliderDragging] = useState(false);

  useEffect(() => {
    if (expanded) {
      setMountPanel(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setPanelVisual(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    } else {
      setPanelVisual(false);
      const t = setTimeout(() => setMountPanel(false), 210);
      return () => clearTimeout(t);
    }
  }, [expanded]);
  const limitMb = Math.round(speedLimitKbps / 1024);
  const [displayMb, setDisplayMb] = useState(limitMb);

  const hostRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const dragStateRef = useRef({
    dragging: false,
    ratio: Math.max(0, Math.min(1, limitMb / 50)),
    lastCommittedMb: limitMb,
  });

  const applyVisualRatio = (ratio: number, dragging: boolean) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    dragStateRef.current.ratio = clamped;
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${clamped.toFixed(5)})`;
    }
    if (thumbRef.current) {
      const trackWidth = trackRef.current?.clientWidth || 324;
      const maxTravel = Math.max(0, trackWidth - 24);
      const sx = dragging ? 1.18 : 1;
      const sy = dragging ? 0.93 : 1;
      thumbRef.current.style.transform = `translate3d(${(clamped * maxTravel).toFixed(2)}px, -50%, 0) scale(${sx}, ${sy})`;
    }
  };

  useLayoutEffect(() => {
    if (!dragStateRef.current.dragging) {
      dragStateRef.current.lastCommittedMb = limitMb;
      setDisplayMb(limitMb);
      if (mountPanel) {
        applyVisualRatio(limitMb / 50, false);
      }
    }
  }, [limitMb, mountPanel, expanded]);

  const updateSliderFromClientX = (clientX: number, dragging: boolean) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
    applyVisualRatio(ratio, dragging);
    const nextMb = Math.round(ratio * 50);
    if (nextMb !== displayMb) setDisplayMb(nextMb);
    if (nextMb !== dragStateRef.current.lastCommittedMb) {
      dragStateRef.current.lastCommittedMb = nextMb;
      onChangeSpeedLimit(nextMb * 1024);
    }
  };

  const updateGlint = (el: HTMLElement | null, e: React.MouseEvent<HTMLElement>) => {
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

  const statusContent = activeCount > 0 ? (
    <>
      <div className="flex items-center gap-[2.5px] h-4" aria-hidden="true">
        {EQ_HEIGHTS.map((ratio, idx) => (
          <span
            key={idx}
            className="eq-bar w-[2.5px] rounded-full"
            style={{
              height: `${Math.round(ratio * 14)}px`,
              background: 'var(--accent)',
              animationDelay: `${idx * 85}ms`,
            }}
          />
        ))}
      </div>
      <span
        className="tabular-nums text-[13px] font-semibold tracking-[-0.015em]"
        style={{ color: 'var(--island-ink)' }}
      >
        <NumberOdometer value={formatSpeed(totalSpeed)} />
      </span>
      <span
        className="text-[12px] font-medium"
        style={{ color: 'var(--island-ink-muted)' }}
      >
        <NumberOdometer value={String(activeCount)} /> {copy.active.toLowerCase()}
      </span>
    </>
  ) : (
    <>
      <span
        className="w-2 h-2 rounded-full shrink-0 soft-pulse"
        style={{
          background: limitMb > 0 ? 'var(--accent)' : '#10B981',
          boxShadow: limitMb > 0 ? '0 0 8px var(--accent-ring)' : '0 0 8px rgba(16,185,129,0.55)',
        }}
      />
      <span
        className="text-[13px] font-semibold tracking-[-0.015em]"
        style={{ color: 'var(--island-ink)' }}
      >
        <TextDecode text={isTr ? 'Hazır' : 'Ready'} durationMs={240} />
      </span>
      {limitMb > 0 && (
        <span
          className="tabular-nums text-[12px] font-medium"
          style={{ color: 'var(--island-ink-muted)' }}
        >
          · {limitMb} MB/s
        </span>
      )}
    </>
  );

  return (
    <div ref={hostRef} className="relative h-[40px] flex justify-center items-start z-50" data-no-drag="true">
      {/* Collapsed Compact Pill (pure GPU CSS transition) */}
      <button
        ref={pillRef}
        type="button"
        onMouseMove={(e) => updateGlint(pillRef.current, e)}
        onClick={() => setExpanded(true)}
        className={`glass-glint h-[40px] px-4 rounded-full flex items-center gap-3.5 whitespace-nowrap cursor-pointer ${
          expanded ? 'pointer-events-none' : 'hover:scale-[1.035] active:scale-[0.96]'
        }`}
        style={{
          willChange: 'transform, opacity',
          transition: 'transform 220ms cubic-bezier(0.34, 1.38, 0.64, 1), opacity 160ms ease',
          opacity: expanded ? 0 : 1,
          transform: expanded ? 'scale(0.90)' : 'scale(1)',
          color: 'var(--island-ink)',
          background: 'var(--island-bg)',
          backdropFilter: 'blur(28px) saturate(210%)',
          WebkitBackdropFilter: 'blur(28px) saturate(210%)',
          border: '1px solid var(--island-border)',
          boxShadow: 'var(--island-shadow)',
        }}
      >
        <div className="flex items-center gap-2.5">{statusContent}</div>
        <span
          className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
          style={{
            background: limitMb > 0 ? 'var(--accent-soft)' : 'var(--island-surface)',
            color: limitMb > 0 ? 'var(--accent)' : 'var(--island-ink-muted)',
          }}
        >
          <Gauge size={13} />
        </span>
      </button>

      {/* Expanded Fixed-Geometry Glass Popover (double-rAF GPU open + close transition) */}
      {mountPanel && (
        <div key="island-expanded" className="absolute top-0 left-1/2 -translate-x-1/2 w-[356px] pointer-events-none">
          <div
            ref={panelRef}
            data-open={panelVisual}
            onMouseMove={(e) => updateGlint(panelRef.current, e)}
            className="glass-glint island-popover pointer-events-auto w-full rounded-[28px] overflow-hidden cursor-default"
            style={{
              transformOrigin: 'top center',
              willChange: 'transform, opacity',
              color: 'var(--island-ink)',
              background: 'var(--island-bg)',
              backdropFilter: 'blur(30px) saturate(215%)',
              WebkitBackdropFilter: 'blur(30px) saturate(215%)',
              border: '1px solid var(--island-border)',
              boxShadow: 'var(--shadow-glass)',
            }}
          >
            {/* Header Row */}
            <div className="h-[44px] px-4 pt-1 flex items-center justify-between gap-3.5 whitespace-nowrap">
              <div className="flex items-center gap-2.5">{statusContent}</div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={() => setExpanded(false)}
                className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer pill-glass-hover"
                style={{ background: 'var(--island-surface)', color: 'var(--island-ink-muted)' }}
              >
                <ChevronUp size={14} />
              </motion.button>
            </div>

            <div className="px-4 pb-4 pt-2">
              {/* 60-120fps Continuous Flowing Liquid Wave */}
              <div
                className="rounded-[22px] px-2 py-1.5 overflow-hidden"
                style={{
                  background: 'var(--island-surface)',
                  border: '1px solid var(--border)',
                  boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.05)',
                }}
              >
                <LiveWaveCanvas accentColor={accentColor} totalSpeed={totalSpeed} speedHistory={speedHistory} />
              </div>

              {/* Sub-Pixel 120fps Continuous Pointer-Capture Liquid Glass Speed Limit Slider */}
              <div className="mt-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className="text-[12.5px] font-semibold tracking-[-0.015em]"
                    style={{ color: 'var(--island-ink)' }}
                  >
                    {copy.speedLimit}
                  </span>
                  <motion.span
                    key={displayMb}
                    initial={{ scale: 1.12, opacity: 0.75 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    className="tabular-nums px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold"
                    style={{
                      background: displayMb > 0 ? 'var(--accent-soft)' : 'var(--island-surface)',
                      color: displayMb > 0 ? 'var(--accent)' : 'var(--island-ink-muted)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {displayMb > 0 ? `${displayMb} MB/s` : copy.unlimited}
                  </motion.span>
                </div>

                <div
                  ref={trackRef}
                  role="slider"
                  tabIndex={0}
                  aria-label={copy.speedLimit}
                  aria-valuemin={0}
                  aria-valuemax={50}
                  aria-valuenow={displayMb}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragStateRef.current.dragging = true;
                    setSliderDragging(true);
                    updateSliderFromClientX(e.clientX, true);
                  }}
                  onPointerMove={(e) => {
                    if (!dragStateRef.current.dragging) return;
                    updateSliderFromClientX(e.clientX, true);
                  }}
                  onPointerUp={(e) => {
                    if (!dragStateRef.current.dragging) return;
                    dragStateRef.current.dragging = false;
                    setSliderDragging(false);
                    updateSliderFromClientX(e.clientX, false);
                  }}
                  onPointerCancel={() => {
                    if (!dragStateRef.current.dragging) return;
                    dragStateRef.current.dragging = false;
                    setSliderDragging(false);
                    applyVisualRatio(dragStateRef.current.ratio, false);
                  }}
                  onKeyDown={(e) => {
                    let next = displayMb;
                    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(50, displayMb + 1);
                    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0, displayMb - 1);
                    else if (e.key === 'Home') next = 0;
                    else if (e.key === 'End') next = 50;
                    else return;
                    e.preventDefault();
                    setDisplayMb(next);
                    dragStateRef.current.lastCommittedMb = next;
                    applyVisualRatio(next / 50, false);
                    onChangeSpeedLimit(next * 1024);
                  }}
                  className="relative h-8 flex items-center select-none cursor-pointer touch-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-full group/slider"
                >
                  {/* Recessed Frosted Glass Track (GPU blooms vertically during drag) */}
                  <div
                    className="w-full h-[9px] rounded-full overflow-hidden relative transition-transform duration-150 ease-out"
                    style={{
                      transform: sliderDragging ? 'scaleY(1.22)' : 'scaleY(1)',
                      background: 'var(--island-surface)',
                      border: '1px solid var(--border)',
                      boxShadow: 'inset 0 1px 2px rgba(17, 17, 28, 0.10)',
                    }}
                  >
                    {/* 100% GPU scaleX Liquid Fill (zero width/left reflow) */}
                    <div
                      ref={fillRef}
                      className="w-full h-full origin-left rounded-full relative overflow-hidden"
                      style={{
                        willChange: 'transform',
                        background:
                          'linear-gradient(90deg, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.72) 0%, var(--accent) 100%)',
                        boxShadow: '0 0 10px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.35)',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-[45%] bg-white/35 rounded-full"
                      />
                    </div>
                  </div>

                  {/* Sculpted Glossy White Crystal Pill Thumb (100% GPU translate3d + iOS stretch) */}
                  <div
                    ref={thumbRef}
                    className="pointer-events-none absolute top-1/2 left-0 w-[24px] h-[16px] rounded-full"
                    style={{
                      willChange: 'transform',
                      transition: sliderDragging ? 'none' : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                      background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F4FA 100%)',
                      border: '1px solid rgba(17, 24, 48, 0.14)',
                      boxShadow: sliderDragging
                        ? '0 5px 16px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.36), 0 3px 10px -1px rgba(12, 16, 36, 0.28), inset 0 1.5px 1.5px rgba(255, 255, 255, 0.98)'
                        : '0 3px 10px -1px rgba(12, 16, 36, 0.28), inset 0 1.5px 1.5px rgba(255, 255, 255, 0.98)',
                    }}
                  />
                </div>
              </div>

              {/* Unified Liquid Glass Action Buttons */}
              {(activeCount > 0 || pausedCount > 0) && (
                <div className="flex items-center gap-2 mt-3.5 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
                  {activeCount > 0 && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={onPauseAll}
                      className="flex-1 h-9 rounded-full flex items-center justify-center gap-1.5 text-[12.5px] font-semibold cursor-pointer whitespace-nowrap pill-glass-hover"
                      style={{
                        background: 'var(--surface)',
                        color: 'var(--island-ink)',
                        border: '1px solid var(--border)',
                        boxShadow: 'var(--shadow-card)',
                      }}
                    >
                      <Pause size={13} />
                      <span>{copy.pauseAll}</span>
                    </motion.button>
                  )}
                  {pausedCount > 0 && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={onResumeAll}
                      className="group/cta relative overflow-hidden flex-1 h-9 rounded-full flex items-center justify-center gap-1.5 text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
                      style={{
                        background: 'var(--accent)',
                        color: 'var(--on-accent)',
                        boxShadow: '0 6px 18px -4px var(--accent-ring), inset 0 1px 1px rgba(255,255,255,0.42)',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 -left-10 w-10 skew-x-[-20deg] bg-white/35 opacity-0 group-hover/cta:opacity-100 group-hover/cta:translate-x-[170px] transition-all duration-500 ease-out"
                      />
                      <Play size={13} className="relative z-10" />
                      <span className="relative z-10">{copy.resumeAll}</span>
                    </motion.button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
