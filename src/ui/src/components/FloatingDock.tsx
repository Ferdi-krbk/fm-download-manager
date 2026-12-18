import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  ClipboardPaste,
  Film,
  Folder,
  LayoutGrid,
  Magnet,
  Moon,
  MoreHorizontal,
  Music,
  Palette,
  Plus,
  Settings,
  Sun,
} from 'lucide-react';
import { ACCENT_PRESETS } from '../lib/types';
import type { CategoryFilter, FilterView, ThemeMode } from '../lib/types';
import type { CopyDict } from '../lib/i18n';

interface Props {
  copy: CopyDict;
  isTr: boolean;
  filter: FilterView;
  category: CategoryFilter;
  activeCount: number;
  theme: ThemeMode;
  accentColor: string;
  onSelectFilter: (f: FilterView) => void;
  onSelectCategory: (c: CategoryFilter) => void;
  onToggleTheme: (origin?: { x: number; y: number }) => void;
  onSelectAccent: (hex: string) => void;
  onOpenSettings: () => void;
  onOpenAdd: () => void;
  onPasteUrl: () => void;
}

export function FloatingDock({
  copy,
  isTr,
  filter,
  category,
  activeCount,
  theme,
  accentColor,
  onSelectFilter,
  onSelectCategory,
  onToggleTheme,
  onSelectAccent,
  onOpenSettings,
  onOpenAdd,
  onPasteUrl,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [customHex, setCustomHex] = useState(accentColor);
  const dockRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  const handleBarMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = barRef.current;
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
    setCustomHex(accentColor);
  }, [accentColor]);

  useEffect(() => {
    if (!moreOpen && !colorOpen) return;
    const onDown = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
        setColorOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [moreOpen, colorOpen]);

  const activeKey =
    category !== 'all'
      ? `cat-${category}`
      : `flt-${filter}`;

  const dockTabs: {
    key: string;
    label: string;
    icon: typeof LayoutGrid;
    dot?: boolean;
    onClick: () => void;
  }[] = [
    {
      key: 'flt-all',
      label: isTr ? 'Tümü' : 'All',
      icon: LayoutGrid,
      onClick: () => {
        onSelectCategory('all');
        onSelectFilter('all');
      },
    },
    {
      key: 'flt-active',
      label: copy.active,
      icon: LayoutGrid,
      dot: activeCount > 0,
      onClick: () => {
        onSelectCategory('all');
        onSelectFilter('active');
      },
    },
    {
      key: 'flt-completed',
      label: copy.completed,
      icon: CheckCircle2,
      onClick: () => {
        onSelectCategory('all');
        onSelectFilter('completed');
      },
    },
    {
      key: 'cat-video',
      label: copy.video,
      icon: Film,
      onClick: () => onSelectCategory(category === 'video' ? 'all' : 'video'),
    },
  ];

  const moreCats: { id: CategoryFilter; label: string; icon: typeof Music }[] = [
    { id: 'audio', label: copy.audio, icon: Music },
    { id: 'torrents', label: copy.torrents, icon: Magnet },
    { id: 'files', label: copy.files, icon: Folder },
  ];

  const isMoreActive = category === 'audio' || category === 'torrents' || category === 'files';

  return (
    <div ref={dockRef} className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40">
      {/* Color Picker Popover */}
      <AnimatePresence>
        {colorOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="absolute bottom-16 right-28 z-50 w-[256px] p-4 rounded-[24px] liquid-glass"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[12px] font-semibold" style={{ color: 'var(--ink)' }}>
                {copy.accentColor}
              </span>
              <label
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer"
                style={{ background: 'var(--surface-tint)', color: 'var(--ink-2)' }}
              >
                <span className="w-3.5 h-3.5 rounded-full" style={{ background: accentColor }} />
                <span>{isTr ? 'Renk Seç' : 'Picker'}</span>
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#FF2E93'}
                  onChange={(e) => onSelectAccent(e.target.value.toUpperCase())}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2 mb-3">
              {ACCENT_PRESETS.map((p, idx) => {
                const selected = accentColor.toUpperCase() === p.hex.toUpperCase();
                return (
                  <motion.button
                    key={p.key}
                    type="button"
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 480, damping: 24, delay: idx * 0.025 }}
                    whileHover={{ scale: 1.18, y: -1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => onSelectAccent(p.hex)}
                    title={isTr ? p.labelTr : p.labelEn}
                    className="w-7 h-7 rounded-full cursor-pointer"
                    style={{
                      background: p.hex,
                      boxShadow: selected ? `0 0 0 2.5px var(--bg-elevated), 0 0 0 4.5px ${p.hex}` : 'inset 0 1px 1px rgba(255,255,255,0.35)',
                    }}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={customHex}
                onChange={(e) => setCustomHex(e.target.value)}
                maxLength={9}
                className="flex-1 h-8 px-3 rounded-full text-[12px] font-medium tabular-nums outline-none"
                style={{
                  background: 'var(--surface-tint)',
                  border: '1px solid var(--border)',
                  color: 'var(--ink)',
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (/^#?[0-9a-fA-F]{6}$/.test(customHex.trim())) {
                    const hex = customHex.trim().startsWith('#')
                      ? customHex.trim().toUpperCase()
                      : `#${customHex.trim().toUpperCase()}`;
                    onSelectAccent(hex);
                    setColorOpen(false);
                  }
                }}
                className="h-8 px-3 rounded-full text-[11.5px] font-semibold cursor-pointer whitespace-nowrap"
                style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                {copy.apply}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* More Library Categories Popover */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="absolute bottom-16 left-52 p-2 rounded-[20px] liquid-glass flex flex-col gap-1 min-w-[148px]"
          >
            {moreCats.map((cat) => {
              const Icon = cat.icon;
              const selected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(selected ? 'all' : cat.id);
                    setMoreOpen(false);
                  }}
                  className="h-8 px-3 rounded-full flex items-center gap-2 text-[12.5px] font-medium cursor-pointer whitespace-nowrap transition-colors"
                  style={{
                    background: selected ? 'var(--accent-soft)' : 'transparent',
                    color: selected ? 'var(--accent)' : 'var(--ink)',
                  }}
                >
                  <Icon size={14} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Liquid Glass Dock Pill with rAF Specular Spotlight */}
      <motion.div
        ref={barRef}
        onMouseMove={handleBarMove}
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        className="h-[52px] px-2.5 rounded-full dock-glass glass-glint flex items-center gap-1 whitespace-nowrap"
      >
        {dockTabs.map((tab) => {
          const isCurrent = activeKey === tab.key;
          const Icon = tab.icon;
          return (
            <motion.button
              key={tab.key}
              type="button"
              whileHover={{ y: -3, scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 460, damping: 24 }}
              onClick={tab.onClick}
              className="relative h-9 px-3.5 rounded-full flex items-center gap-2 text-[12.5px] font-medium cursor-pointer whitespace-nowrap shrink-0"
              style={{
                color: isCurrent ? 'var(--ink)' : 'var(--ink-2)',
              }}
            >
              {isCurrent && (
                <motion.span
                  layoutId="dockActivePill"
                  transition={{ type: 'spring', stiffness: 440, damping: 32, mass: 0.8 }}
                  className="absolute inset-0 rounded-full pointer-events-none"
                  style={{
                    background: 'var(--accent-soft)',
                    boxShadow: 'inset 0 0 0 1px var(--accent-ring), inset 0 1px 0 rgba(255,255,255,0.22)',
                  }}
                />
              )}
              <span className="relative z-10 flex items-center gap-1.5">
                {tab.dot ? (
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--accent)' }} />
                ) : (
                  <Icon size={14} strokeWidth={2} style={{ color: isCurrent ? 'var(--accent)' : undefined }} />
                )}
                <span>{tab.label}</span>
              </span>
            </motion.button>
          );
        })}

        {/* More Library Categories */}
        <motion.button
          type="button"
          whileHover={{ y: -5, scale: 1.12 }}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
          onClick={() => {
            setColorOpen(false);
            setMoreOpen((v) => !v);
          }}
          title={copy.library}
          className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0 pill-glass-hover"
          style={{
            background: isMoreActive ? 'var(--accent-soft)' : 'transparent',
            color: isMoreActive ? 'var(--accent)' : 'var(--ink-2)',
          }}
        >
          <MoreHorizontal size={15} />
        </motion.button>

        <div className="w-px h-5 mx-1 shrink-0" style={{ background: 'var(--border)' }} />

        {/* Theme Toggle */}
        <motion.button
          type="button"
          whileHover={{ y: -5, scale: 1.12 }}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
          onClick={(e) => onToggleTheme({ x: e.clientX, y: e.clientY })}
          title={theme === 'light' ? copy.themeDark : copy.themeLight}
          className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0 pill-glass-hover"
          style={{ color: 'var(--ink-2)' }}
        >
          <motion.div
            key={theme}
            initial={{ rotate: -60, opacity: 0, scale: 0.7 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </motion.div>
        </motion.button>

        {/* Accent Color Orb */}
        <motion.button
          type="button"
          whileHover={{ y: -5, scale: 1.12 }}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
          onClick={() => {
            setMoreOpen(false);
            setColorOpen((v) => !v);
          }}
          title={copy.accentColor}
          className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0 pill-glass-hover"
          style={{ color: 'var(--accent)' }}
        >
          <Palette size={15.5} />
        </motion.button>

        {/* Settings (spins smoothly on hover) */}
        <motion.button
          type="button"
          whileHover={{ y: -5, scale: 1.12, rotate: 45 }}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
          onClick={onOpenSettings}
          title={copy.settingsTitle}
          className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0 pill-glass-hover"
          style={{ color: 'var(--ink-2)' }}
        >
          <Settings size={15} />
        </motion.button>

        <div className="w-px h-5 mx-1 shrink-0" style={{ background: 'var(--border)' }} />

        {/* Add URL Circle (rotates 90deg on hover) */}
        <motion.button
          type="button"
          whileHover={{ y: -5, scale: 1.12, rotate: 90 }}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
          onClick={onOpenAdd}
          title={`${copy.addUrl} (Ctrl+N)`}
          className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0 pill-glass-hover"
          style={{
            background: 'var(--surface-tint)',
            color: 'var(--ink)',
          }}
        >
          <Plus size={15.5} strokeWidth={2.2} />
        </motion.button>

        {/* Primary Glossy Oval CTA with Specular Hover Sheen */}
        <motion.button
          type="button"
          whileHover={{ y: -2, scale: 1.05 }}
          whileTap={{ scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
          onClick={onPasteUrl}
          title={`${copy.pasteUrl} (Ctrl+V)`}
          className="group/cta relative overflow-hidden ml-1.5 h-9 px-4 rounded-full flex items-center gap-1.5 text-[12.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          style={{
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            boxShadow: '0 6px 18px -4px var(--accent-ring), inset 0 1px 1px rgba(255,255,255,0.38)',
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -left-10 w-10 skew-x-[-20deg] bg-white/35 opacity-0 group-hover/cta:opacity-100 group-hover/cta:translate-x-[170px] transition-all duration-500 ease-out"
          />
          <ClipboardPaste size={13.5} strokeWidth={2.2} className="relative z-10" />
          <span className="relative z-10">{copy.pasteUrl}</span>
        </motion.button>
      </motion.div>
    </div>
  );
}
