import { useState, type RefObject } from 'react';
import { motion } from 'framer-motion';
import { Minus, Search, Square, X } from 'lucide-react';
import type { CopyDict } from '../lib/i18n';
import { DynamicIsland } from './DynamicIsland';

interface Props {
  copy: CopyDict;
  isTr: boolean;
  isWebView: boolean;
  search: string;
  searchOpen: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  totalSpeed: number;
  activeCount: number;
  pausedCount: number;
  speedHistory: number[];
  speedLimitKbps: number;
  onSetSearchOpen: (v: boolean) => void;
  onSearchChange: (v: string) => void;
  onChangeSpeedLimit: (kbps: number) => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onDragWindow: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  onClose: () => void;
}

export function TopHeader({
  copy,
  isTr,
  isWebView,
  search,
  searchOpen,
  searchRef,
  totalSpeed,
  activeCount,
  pausedCount,
  speedHistory,
  speedLimitKbps,
  onSetSearchOpen,
  onSearchChange,
  onChangeSpeedLimit,
  onPauseAll,
  onResumeAll,
  onDragWindow,
  onMinimize,
  onMaximize,
  onClose,
}: Props) {
  const [focused, setFocused] = useState(false);

  const handleBarMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, a, [data-no-drag="true"]')) return;
    onDragWindow();
  };

  const expandedSearch = searchOpen || focused || search.length > 0;

  return (
    <header
      onMouseDown={handleBarMouseDown}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest('button, input, [data-no-drag="true"]')) onMaximize();
      }}
      className="h-[68px] shrink-0 px-6 flex items-center justify-between gap-4 select-none relative z-30"
    >
      {/* Left: Crisp Rounded Brand Squircle */}
      <div className="flex items-center gap-2.5 min-w-[140px]">
        <motion.div
          whileHover={{ scale: 1.06, rotate: -2 }}
          transition={{ type: 'spring', stiffness: 450, damping: 24 }}
          className="w-9 h-9 rounded-[12px] flex items-center justify-center font-bold text-[15px] tracking-tight relative overflow-hidden"
          style={{
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            boxShadow: '0 8px 18px -4px var(--accent-ring), inset 0 1px 1px rgba(255,255,255,0.45)',
          }}
        >
          <span className="relative z-10">fm.</span>
        </motion.div>
      </div>

      {/* Center: Dynamic Island */}
      <DynamicIsland
        copy={copy}
        isTr={isTr}
        totalSpeed={totalSpeed}
        activeCount={activeCount}
        pausedCount={pausedCount}
        speedHistory={speedHistory}
        speedLimitKbps={speedLimitKbps}
        onChangeSpeedLimit={onChangeSpeedLimit}
        onPauseAll={onPauseAll}
        onResumeAll={onResumeAll}
      />

      {/* Right: Morphing Oval Search + Subtle Window Controls */}
      <div className="flex items-center justify-end gap-2 min-w-[140px]" data-no-drag="true">
        <motion.div
          layout
          transition={{ type: 'spring', stiffness: 450, damping: 34 }}
          className="h-9 rounded-full flex items-center overflow-hidden liquid-glass"
          style={{
            width: expandedSearch ? 210 : 36,
            paddingLeft: expandedSearch ? 12 : 0,
            paddingRight: expandedSearch ? 8 : 0,
            justifyContent: expandedSearch ? 'flex-start' : 'center',
            boxShadow: focused ? '0 0 0 2px var(--accent-ring), var(--shadow-card)' : 'var(--shadow-card)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              onSetSearchOpen(true);
              setTimeout(() => searchRef.current?.focus(), 40);
            }}
            title={copy.searchPlaceholder}
            className="w-9 h-9 shrink-0 flex items-center justify-center cursor-pointer"
            style={{ color: expandedSearch ? 'var(--accent)' : 'var(--ink-2)', marginLeft: expandedSearch ? -6 : 0 }}
          >
            <Search size={15} strokeWidth={2} />
          </button>

          {expandedSearch && (
            <>
              <input
                ref={searchRef}
                type="text"
                value={search}
                onFocus={() => setFocused(true)}
                onBlur={() => {
                  setFocused(false);
                  if (!search) onSetSearchOpen(false);
                }}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={copy.searchPlaceholder}
                className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-[var(--ink-3)]"
                style={{ color: 'var(--ink)' }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 cursor-pointer hover:bg-[var(--surface-hover)]"
                  style={{ color: 'var(--ink-3)' }}
                >
                  <X size={12} />
                </button>
              )}
            </>
          )}
        </motion.div>

        {isWebView && (
          <div className="flex items-center gap-1 ml-1">
            <button
              type="button"
              onClick={onMinimize}
              className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
              style={{ color: 'var(--ink-2)' }}
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              onClick={onMaximize}
              className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
              style={{ color: 'var(--ink-2)' }}
            >
              <Square size={10.5} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors hover:bg-[#EF4444] hover:text-white"
              style={{ color: 'var(--ink-2)' }}
            >
              <X size={13.5} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
