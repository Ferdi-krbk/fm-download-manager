import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { Download, SearchX } from 'lucide-react';
import { bridge, isWebViewHost, type WindowTransitionPhase } from './lib/bridge';
import { groupDownloads } from './lib/format';
import { getCopy, resolveLang } from './lib/i18n';
import type {
  AppStateDto,
  CategoryFilter,
  FilterView,
  SettingsDto,
  ToastMessage,
} from './lib/types';
import { TopHeader } from './components/TopHeader';
import { LiquidDownloadRow } from './components/LiquidDownloadRow';
import { LiquidMultipartRow } from './components/LiquidMultipartRow';
import { FloatingDock } from './components/FloatingDock';
import { AddDownloadModal } from './components/AddDownloadModal';
import { SettingsModal } from './components/SettingsModal';
import { ToastHost } from './components/ToastHost';
import { DragDropOverlay } from './components/DragDropOverlay';

function applyAccentCssVars(hex: string, isDark: boolean) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#FF2E93';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);

  const root = document.documentElement;
  root.style.setProperty('--accent', clean);
  root.style.setProperty('--accent-r', String(r));
  root.style.setProperty('--accent-g', String(g));
  root.style.setProperty('--accent-b', String(b));
  root.style.setProperty(
    '--accent-hover',
    `rgb(${Math.max(0, Math.round(r * 0.9))}, ${Math.max(0, Math.round(g * 0.85))}, ${Math.max(0, Math.round(b * 0.92))})`
  );
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.18 : 0.12})`);
  root.style.setProperty('--accent-ring', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.36 : 0.28})`);

  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  root.style.setProperty('--on-accent', lum > 0.44 ? '#111116' : '#FFFFFF');
}

export function App() {
  const [state, setState] = useState<AppStateDto | null>(null);
  const [filter, setFilter] = useState<FilterView>('all');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewPatch, setPreviewPatch] = useState<Partial<SettingsDto> | null>(null);
  const [dragging, setDragging] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [windowPhase, setWindowPhase] = useState<WindowTransitionPhase>('enter');

  const searchRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const mainRef = useRef<HTMLElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const [winRange, setWinRange] = useState({ start: 0, end: 24 });

  const ROW_STRIDE = 78;
  const OVERSCAN = 6;

  const computeRange = useCallback((el: HTMLElement | null) => {
    const scrollTop = el?.scrollTop ?? 0;
    const viewportH = el?.clientHeight || 640;
    const first = Math.max(0, Math.floor(scrollTop / ROW_STRIDE) - OVERSCAN);
    const visibleCount = Math.ceil(viewportH / ROW_STRIDE) + OVERSCAN * 2;
    return { start: first, end: first + visibleCount };
  }, []);

  const handleMainScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const next = computeRange(mainRef.current);
      setWinRange((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next
      );
    });
  }, [computeRange]);

  const hasState = Boolean(state);
  useEffect(() => {
    if (!hasState) return;
    const el = mainRef.current;
    if (!el) return;
    const update = () => {
      const next = computeRange(el);
      setWinRange((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next
      );
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [computeRange, hasState]);

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
    const viewportH = mainRef.current?.clientHeight || 640;
    setWinRange({ start: 0, end: Math.ceil(viewportH / ROW_STRIDE) + OVERSCAN * 2 });
  }, [filter, category, search]);

  useEffect(() => {
    bridge.invoke<AppStateDto>('app:getState').then((initial) => {
      if (initial) setState(initial);
    });
    const unsubState = bridge.onState((next) => setState(next));
    const unsubToast = bridge.onToast((toast) => {
      setToasts((prev) => [...prev.slice(-3), toast]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((x) => x.id !== toast.id));
      }, 3200);
    });
    const unsubTransition = bridge.onWindowTransition((phase) => {
      setWindowPhase(phase);
    });
    return () => {
      unsubState();
      unsubToast();
      unsubTransition();
    };
  }, []);

  const effectiveSettings: SettingsDto | null = useMemo(() => {
    if (!state) return null;
    return previewPatch ? { ...state.settings, ...previewPatch } : state.settings;
  }, [state, previewPatch]);

  const theme = effectiveSettings?.appTheme ?? 'light';
  const accent = effectiveSettings?.accentColor ?? '#FF2E93';
  const animLevel = effectiveSettings?.animationLevel ?? 'full';
  const lang = resolveLang(effectiveSettings?.language ?? 'auto');
  const isTr = lang === 'tr';
  const copy = getCopy(lang);
  const isDark = theme === 'dark';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.motion = animLevel;
    document.documentElement.classList.toggle('is-desktop', isWebViewHost());
    applyAccentCssVars(accent, isDark);
  }, [theme, accent, animLevel, isDark]);

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedId((cur) => (cur === id ? null : id));
  }, []);
  const handlePause = useCallback((id: string) => bridge.invoke('download:pause', { ids: [id] }), []);
  const handleResume = useCallback((id: string) => bridge.invoke('download:resume', { ids: [id] }), []);
  const handleOpenFile = useCallback((id: string) => bridge.invoke('download:openFile', { id }), []);
  const handleOpenFolder = useCallback((id: string) => bridge.invoke('download:openFolder', { id }), []);
  const handleScan = useCallback((id: string) => bridge.invoke('download:scan', { id }), []);
  const handleRemove = useCallback((id: string, deleteFile: boolean) => {
    bridge.invoke('download:remove', { ids: [id], deleteFile });
    setExpandedId((cur) => (cur === id ? null : cur));
  }, []);

  useEffect(() => {
    if (!state || !expandedId) return;
    if (!state.items.some((x) => x.id === expandedId)) setExpandedId(null);
  }, [state, expandedId]);

  const filteredItems = useMemo(() => {
    if (!state) return [];
    const q = search.trim().toLowerCase();
    return state.items.filter((item) => {
      if (category !== 'all') {
        const cat = (item.category || '').toLowerCase();
        if (category === 'video' && cat !== 'videos') return false;
        if (category === 'audio' && cat !== 'music') return false;
        if (category === 'torrents' && cat !== 'torrents') return false;
        if (category === 'files' && (cat === 'videos' || cat === 'music' || cat === 'torrents')) return false;
      } else {
        if (filter === 'active' && item.status !== 'Downloading' && item.status !== 'Queued') return false;
        if (filter === 'paused' && item.status !== 'Paused' && item.status !== 'Failed') return false;
        if (filter === 'completed' && item.status !== 'Completed') return false;
      }
      if (q) {
        const matchName = item.displayName.toLowerCase().includes(q);
        const matchUrl = item.url.toLowerCase().includes(q);
        if (!matchName && !matchUrl) return false;
      }
      return true;
    });
  }, [state, filter, category, search]);

  const entries = useMemo(() => groupDownloads(filteredItems), [filteredItems]);

  const isWindowed = entries.length > 28;
  const clampedStart = isWindowed
    ? Math.min(winRange.start, Math.max(0, entries.length - 1))
    : 0;
  const clampedEnd = isWindowed
    ? Math.min(entries.length, Math.max(winRange.end, clampedStart + 18))
    : entries.length;
  const visibleEntries = useMemo(
    () => (isWindowed ? entries.slice(clampedStart, clampedEnd) : entries),
    [isWindowed, entries, clampedStart, clampedEnd]
  );

  let expandedAboveBonus = 0;
  if (isWindowed && expandedId && clampedStart > 0) {
    for (let i = 0; i < clampedStart; i++) {
      const e = entries[i];
      if (e.kind === 'single') {
        if (e.item.id === expandedId) {
          expandedAboveBonus = 156;
          break;
        }
      } else if (e.batch.items.some((x) => x.id === expandedId)) {
        expandedAboveBonus = 156;
        break;
      }
    }
  }
  const topSpacerPx = isWindowed ? clampedStart * ROW_STRIDE + expandedAboveBonus : 0;
  const bottomSpacerPx = isWindowed ? Math.max(0, (entries.length - clampedEnd) * ROW_STRIDE) : 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => {
          searchRef.current?.focus();
          searchRef.current?.select();
        }, 40);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setAddOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !inInput && !addOpen && !settingsOpen) {
        e.preventDefault();
        bridge.invoke('download:paste');
      } else if (e.key === 'Escape') {
        if (settingsOpen) {
          setPreviewPatch(null);
          setSettingsOpen(false);
        } else if (addOpen) {
          setAddOpen(false);
        } else if (expandedId) {
          setExpandedId(null);
        } else if (searchOpen || search) {
          setSearch('');
          setSearchOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addOpen, settingsOpen, expandedId, searchOpen, search]);

  if (!state || !effectiveSettings) return null;

  const shellAnimate =
    windowPhase === 'exit-tray'
      ? { opacity: 0, scale: 0.88, y: 40 }
      : windowPhase === 'exit-min'
        ? { opacity: 0, scale: 0.90, y: 32 }
        : { opacity: 1, scale: 1, y: 0 };

  const shellTransition =
    windowPhase === 'enter'
      ? { type: 'spring' as const, stiffness: 420, damping: 28 }
      : { duration: windowPhase === 'exit-tray' ? 0.17 : 0.15, ease: [0.32, 0, 0.67, 0] as const };

  return (
    <MotionConfig reducedMotion={animLevel === 'off' ? 'always' : 'user'}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={shellAnimate}
        transition={shellTransition}
        className="w-screen h-screen flex flex-col overflow-hidden relative app-canvas"
        style={{ color: 'var(--ink)', transformOrigin: 'center bottom' }}
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepthRef.current++;
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          e.preventDefault();
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepthRef.current = 0;
          setDragging(false);
          const text = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain');
          if (text) {
            const urls = text
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter((s) => s && !s.startsWith('#'));
            if (urls.length > 0) {
              bridge.invoke('download:addBatch', { urls, directory: state.defaultDirectory });
            }
          }
        }}
      >
        <TopHeader
          copy={copy}
          isTr={isTr}
          isWebView={isWebViewHost()}
          accentColor={accent}
          search={search}
          searchOpen={searchOpen}
          searchRef={searchRef}
          totalSpeed={state.totalSpeed}
          activeCount={state.activeCount}
          pausedCount={state.pausedCount}
          speedHistory={state.speedHistory}
          speedLimitKbps={state.settings.speedLimitKbps}
          onSetSearchOpen={setSearchOpen}
          onSearchChange={setSearch}
          onChangeSpeedLimit={(kbps) => {
            setState((prev) =>
              prev ? { ...prev, settings: { ...prev.settings, speedLimitKbps: kbps } } : prev
            );
            bridge.invoke('settings:speedLimit', { kbps });
          }}
          onPauseAll={() => bridge.invoke('download:pauseAll')}
          onResumeAll={() => bridge.invoke('download:resumeAll')}
          onDragWindow={() => bridge.invoke('window:drag')}
          onMinimize={() => bridge.invoke('window:minimize')}
          onMaximize={() => bridge.invoke('window:maximize')}
          onClose={() => bridge.invoke('window:close')}
        />

        {/* Spacious Centered Windowed Virtual Liquid Stream */}
        <main
          ref={mainRef}
          onScroll={handleMainScroll}
          className="flex-1 overflow-y-auto px-6 pt-2 pb-32"
          style={{ transform: 'translateZ(0)', willChange: 'scroll-position' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setExpandedId(null);
          }}
        >
          <div className="max-w-[820px] mx-auto">
            {entries.length === 0 ? (
              <div
                key={`empty-${filter}-${category}-${search}`}
                className="tab-enter py-20 flex flex-col items-center justify-center text-center px-6"
              >
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center mb-4"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {state.items.length === 0 ? <Download size={26} /> : <SearchX size={26} />}
                </div>
                <div className="text-[17px] font-semibold" style={{ color: 'var(--ink)' }}>
                  {state.items.length === 0 ? copy.emptyTitle : copy.noMatchesTitle}
                </div>
                <p className="text-[13px] mt-1.5 max-w-[340px]" style={{ color: 'var(--ink-2)' }}>
                  {state.items.length === 0 ? copy.emptySubtitle : copy.noMatchesSubtitle}
                </p>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    if (state.items.length === 0) setAddOpen(true);
                    else {
                      setSearch('');
                      setSearchOpen(false);
                      setFilter('all');
                      setCategory('all');
                    }
                  }}
                  className="mt-5 h-9 px-5 rounded-full text-[12.5px] font-semibold cursor-pointer"
                  style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                >
                  {state.items.length === 0 ? copy.addUrl : copy.clearFilters}
                </motion.button>
              </div>
            ) : (
              <div key={`${filter}-${category}`} className="tab-enter">
                {topSpacerPx > 0 && <div style={{ height: topSpacerPx }} aria-hidden="true" />}
                <div className="space-y-2.5">
                  {visibleEntries.map((entry, idx) =>
                    entry.kind === 'single' ? (
                      <LiquidDownloadRow
                        key={entry.item.id}
                        item={entry.item}
                        index={clampedStart + idx}
                        expanded={expandedId === entry.item.id}
                        isTr={isTr}
                        copy={copy}
                        onToggleExpand={handleToggleExpand}
                        onPause={handlePause}
                        onResume={handleResume}
                        onOpenFile={handleOpenFile}
                        onOpenFolder={handleOpenFolder}
                        onScan={handleScan}
                        onRemove={handleRemove}
                      />
                    ) : (
                      <LiquidMultipartRow
                        key={entry.batch.key}
                        batch={entry.batch}
                        expandedId={expandedId}
                        isTr={isTr}
                        copy={copy}
                        onToggleExpand={handleToggleExpand}
                        onPause={handlePause}
                        onResume={handleResume}
                        onOpenFile={handleOpenFile}
                        onOpenFolder={handleOpenFolder}
                        onScan={handleScan}
                        onRemove={handleRemove}
                      />
                    )
                  )}
                </div>
                {bottomSpacerPx > 0 && <div style={{ height: bottomSpacerPx }} aria-hidden="true" />}
              </div>
            )}
          </div>
        </main>

        <div aria-hidden="true" className="dock-fade-scrim" />
        <FloatingDock
          copy={copy}
          isTr={isTr}
          filter={filter}
          category={category}
          activeCount={state.activeCount + state.queuedCount}
          theme={theme}
          accentColor={accent}
          onSelectFilter={(f) => {
            setFilter(f);
            setExpandedId(null);
          }}
          onSelectCategory={(c) => {
            setCategory(c);
            setExpandedId(null);
          }}
          onToggleTheme={() => {
            const nextTheme = isDark ? 'light' : 'dark';
            setState((prev) =>
              prev ? { ...prev, settings: { ...prev.settings, appTheme: nextTheme } } : prev
            );
            bridge.invoke('settings:update', {
              settings: { appTheme: nextTheme },
            });
          }}
          onSelectAccent={(hex) => {
            setState((prev) =>
              prev ? { ...prev, settings: { ...prev.settings, accentColor: hex } } : prev
            );
            bridge.invoke('settings:update', {
              settings: { accentColor: hex },
            });
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAdd={() => setAddOpen(true)}
          onPasteUrl={() => bridge.invoke('download:paste')}
        />

        <AddDownloadModal
          open={addOpen}
          copy={copy}
          defaultDirectory={state.defaultDirectory}
          onBrowseFolder={() => bridge.invoke<string | null>('dialog:browseFolder', { initial: state.defaultDirectory })}
          onClose={() => setAddOpen(false)}
          onSubmit={(urls, directory) => bridge.invoke('download:addBatch', { urls, directory })}
        />

        <SettingsModal
          open={settingsOpen}
          copy={copy}
          isTr={isTr}
          settings={effectiveSettings}
          onBrowseFolder={() => bridge.invoke<string | null>('dialog:browseFolder', { initial: effectiveSettings.downloadDirectory })}
          onDetectAv={() => bridge.invoke('av:detect')}
          onLivePreview={(patch) => setPreviewPatch((prev) => ({ ...(prev ?? {}), ...patch }))}
          onSave={(next) => {
            setPreviewPatch(null);
            setSettingsOpen(false);
            setState((prev) =>
              prev ? { ...prev, settings: { ...prev.settings, ...next } } : prev
            );
            bridge.invoke('settings:update', { settings: next });
          }}
          onClose={() => {
            setPreviewPatch(null);
            setSettingsOpen(false);
          }}
        />

        <DragDropOverlay active={dragging} copy={copy} />
        <ToastHost toasts={toasts} />
      </motion.div>
    </MotionConfig>
  );
}

export default App;
