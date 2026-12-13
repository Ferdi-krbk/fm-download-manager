import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Download, FolderOpen, Palette, ShieldCheck, Sliders, X } from 'lucide-react';
import { ACCENT_PRESETS } from '../lib/types';
import type { AnimationLevel, AntivirusStatusDto, SettingsDto } from '../lib/types';
import type { CopyDict } from '../lib/i18n';

interface Props {
  open: boolean;
  copy: CopyDict;
  isTr: boolean;
  settings: SettingsDto;
  onBrowseFolder: () => Promise<string | null>;
  onDetectAv: () => Promise<AntivirusStatusDto>;
  onLivePreview: (patch: Partial<SettingsDto>) => void;
  onSave: (next: SettingsDto) => void;
  onClose: () => void;
}

type TabKey = 'general' | 'downloads' | 'appearance' | 'security' | 'scheduler';

export function SettingsModal({
  open,
  copy,
  isTr,
  settings,
  onBrowseFolder,
  onDetectAv,
  onLivePreview,
  onSave,
  onClose,
}: Props) {
  const [tab, setTab] = useState<TabKey>('appearance');
  const [draft, setDraft] = useState<SettingsDto>(settings);
  const [customHex, setCustomHex] = useState(settings.accentColor);
  const [avStatus, setAvStatus] = useState<AntivirusStatusDto | null>(null);
  const [avLoading, setAvLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setCustomHex(settings.accentColor);
      refreshAv();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const refreshAv = async () => {
    setAvLoading(true);
    try {
      const info = await onDetectAv();
      setAvStatus(info);
    } finally {
      setAvLoading(false);
    }
  };

  const update = <K extends keyof SettingsDto>(key: K, val: SettingsDto[K], preview = false) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
    if (preview) onLivePreview({ [key]: val } as Partial<SettingsDto>);
  };

  const tabs: { id: TabKey; label: string; icon: typeof Sliders }[] = [
    { id: 'general', label: copy.tabGeneral, icon: Sliders },
    { id: 'downloads', label: copy.tabDownloads, icon: Download },
    { id: 'appearance', label: copy.tabAppearance, icon: Palette },
    { id: 'security', label: copy.tabSecurity, icon: ShieldCheck },
    { id: 'scheduler', label: copy.tabScheduler, icon: Clock },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 10, 16, 0.36)', backdropFilter: 'blur(8px)' }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            className="w-full max-w-[600px] h-[530px] rounded-[28px] flex flex-col overflow-hidden liquid-glass"
          >
            {/* Header + Oval Segmented Tabs */}
            <div className="px-6 pt-5 pb-3.5 shrink-0 space-y-3.5" style={{ borderBottom: '1px solid var(--border)' }}>
              <div className="flex items-center justify-between">
                <span className="text-[15.5px] font-semibold" style={{ color: 'var(--ink)' }}>
                  {copy.settingsTitle}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                  style={{ color: 'var(--ink-3)' }}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-full" style={{ background: 'var(--surface-tint)' }}>
                {tabs.map((t) => {
                  const active = tab === t.id;
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className="relative flex-1 h-8 px-2.5 rounded-full flex items-center justify-center gap-1.5 text-[12px] font-medium cursor-pointer whitespace-nowrap"
                      style={{ color: active ? 'var(--ink)' : 'var(--ink-2)' }}
                    >
                      {active && (
                        <motion.div
                          layoutId="settings-tab-pill"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute inset-0 rounded-full"
                          style={{ background: 'var(--bg-elevated)', boxShadow: 'var(--shadow-card)' }}
                        />
                      )}
                      <Icon size={13.5} className="relative z-10" style={{ color: active ? 'var(--accent)' : undefined }} />
                      <span className="relative z-10 truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {tab === 'general' && (
                <div className="space-y-4">
                  <FieldLabel label={copy.language}>
                    <select
                      value={draft.language}
                      onChange={(e) => update('language', e.target.value as SettingsDto['language'], true)}
                      className="w-full h-9 px-3.5 rounded-full text-[12.5px] outline-none"
                      style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                    >
                      <option value="auto">{copy.followWindows}</option>
                      <option value="en">English</option>
                      <option value="tr">Türkçe</option>
                    </select>
                  </FieldLabel>

                  <div className="space-y-2.5 pt-2">
                    <ToggleRow label={copy.startWithWindows} checked={draft.startWithWindows} onChange={(v) => update('startWithWindows', v)} />
                    <ToggleRow label={copy.clipboardWatcher} checked={draft.clipboardWatcherEnabled} onChange={(v) => update('clipboardWatcherEnabled', v)} />
                    <ToggleRow label={copy.notifications} checked={draft.notificationsEnabled} onChange={(v) => update('notificationsEnabled', v)} />
                    <ToggleRow label={copy.autoCategorize} checked={draft.autoCategorizeSubfolders} onChange={(v) => update('autoCategorizeSubfolders', v)} />
                  </div>
                </div>
              )}

              {tab === 'downloads' && (
                <div className="space-y-4">
                  <FieldLabel label={copy.saveTo}>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draft.downloadDirectory}
                        onChange={(e) => update('downloadDirectory', e.target.value)}
                        className="flex-1 h-9 px-3.5 rounded-full font-mono text-[12px] outline-none"
                        style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const p = await onBrowseFolder();
                          if (p) update('downloadDirectory', p);
                        }}
                        className="h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-medium cursor-pointer whitespace-nowrap"
                        style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                      >
                        <FolderOpen size={13.5} />
                        <span>{copy.browse}</span>
                      </button>
                    </div>
                  </FieldLabel>

                  <div className="grid grid-cols-2 gap-3">
                    <FieldLabel label={copy.connectionsPerDl}>
                      <NumberInput value={draft.connectionsPerDownload} min={1} max={32} onChange={(v) => update('connectionsPerDownload', v)} />
                    </FieldLabel>
                    <FieldLabel label={copy.maxConcurrent}>
                      <NumberInput value={draft.maxConcurrentDownloads} min={1} max={10} onChange={(v) => update('maxConcurrentDownloads', v)} />
                    </FieldLabel>
                    <FieldLabel label={copy.globalSpeedLimit}>
                      <NumberInput value={draft.speedLimitKbps} min={0} max={1000000} onChange={(v) => update('speedLimitKbps', v)} />
                    </FieldLabel>
                    <FieldLabel label={copy.minCaptureSize}>
                      <NumberInput value={draft.minCaptureSizeMb} min={0} max={10000} onChange={(v) => update('minCaptureSizeMb', v)} />
                    </FieldLabel>
                    <FieldLabel label={copy.videoFormat}>
                      <select
                        value={draft.preferredVideoFormat}
                        onChange={(e) => update('preferredVideoFormat', e.target.value)}
                        className="w-full h-9 px-3.5 rounded-full text-[12.5px] outline-none"
                        style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                      >
                        <option value="mp4">mp4</option>
                        <option value="mkv">mkv</option>
                        <option value="webm">webm</option>
                      </select>
                    </FieldLabel>
                    <FieldLabel label={copy.videoResolution}>
                      <select
                        value={draft.maxVideoResolution}
                        onChange={(e) => update('maxVideoResolution', Number(e.target.value))}
                        className="w-full h-9 px-3.5 rounded-full text-[12.5px] outline-none"
                        style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                      >
                        <option value={0}>{copy.bestAvailable}</option>
                        <option value={2160}>2160p (4K)</option>
                        <option value={1440}>1440p (2K)</option>
                        <option value={1080}>1080p (FHD)</option>
                        <option value={720}>720p (HD)</option>
                        <option value={480}>480p (SD)</option>
                      </select>
                    </FieldLabel>
                  </div>

                  <FieldLabel label={copy.capturedExts}>
                    <textarea
                      rows={2}
                      value={draft.capturedExtensions}
                      onChange={(e) => update('capturedExtensions', e.target.value)}
                      className="w-full p-3 rounded-[16px] font-mono text-[11.5px] outline-none resize-none"
                      style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                    />
                  </FieldLabel>
                </div>
              )}

              {tab === 'appearance' && (
                <div className="space-y-5">
                  <FieldLabel label={copy.theme}>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(['light', 'dark'] as const).map((mode) => {
                        const active = draft.appTheme === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => update('appTheme', mode, true)}
                            className="h-10 rounded-full text-[12.5px] font-medium cursor-pointer transition-all"
                            style={{
                              background: active ? 'var(--accent-soft)' : 'var(--surface-tint)',
                              border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                              color: active ? 'var(--accent)' : 'var(--ink)',
                            }}
                          >
                            {mode === 'light' ? copy.themeLight : copy.themeDark}
                          </button>
                        );
                      })}
                    </div>
                  </FieldLabel>

                  <FieldLabel label={copy.accentColor}>
                    <div className="p-4 rounded-[20px] space-y-3" style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)' }}>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {ACCENT_PRESETS.map((p) => {
                          const active = draft.accentColor.toUpperCase() === p.hex.toUpperCase();
                          return (
                            <motion.button
                              key={p.key}
                              type="button"
                              whileHover={{ scale: 1.14 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={() => {
                                setCustomHex(p.hex);
                                update('accentColor', p.hex, true);
                              }}
                              title={isTr ? p.labelTr : p.labelEn}
                              className="w-7 h-7 rounded-full cursor-pointer"
                              style={{
                                background: p.hex,
                                boxShadow: active ? `0 0 0 2.5px var(--bg-elevated), 0 0 0 4.5px ${p.hex}` : 'inset 0 1px 1px rgba(255,255,255,0.35)',
                              }}
                            />
                          );
                        })}

                        {/* Native Rainbow Color Wheel Picker */}
                        <label
                          className="h-7 px-3 rounded-full inline-flex items-center gap-1.5 text-[11.5px] font-medium cursor-pointer"
                          style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                        >
                          <span className="w-3.5 h-3.5 rounded-full" style={{ background: draft.accentColor }} />
                          <span>{isTr ? 'Renk Seç' : 'Custom'}</span>
                          <input
                            type="color"
                            value={/^#[0-9a-fA-F]{6}$/.test(draft.accentColor) ? draft.accentColor : '#FF2E93'}
                            onChange={(e) => {
                              const hex = e.target.value.toUpperCase();
                              setCustomHex(hex);
                              update('accentColor', hex, true);
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11.5px]" style={{ color: 'var(--ink-2)' }}>{copy.customHex}:</span>
                        <input
                          type="text"
                          value={customHex}
                          onChange={(e) => setCustomHex(e.target.value)}
                          maxLength={9}
                          className="flex-1 h-8 px-3 rounded-full font-mono text-[12px] outline-none"
                          style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (/^#?[0-9a-fA-F]{6}$/.test(customHex.trim())) {
                              const hex = customHex.trim().startsWith('#') ? customHex.trim().toUpperCase() : `#${customHex.trim().toUpperCase()}`;
                              setCustomHex(hex);
                              update('accentColor', hex, true);
                            }
                          }}
                          className="h-8 px-3.5 rounded-full text-[12px] font-medium cursor-pointer"
                          style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                        >
                          {copy.apply}
                        </button>
                      </div>
                    </div>
                  </FieldLabel>

                  <FieldLabel label={copy.animations}>
                    <div className="grid grid-cols-3 gap-2">
                      {(['full', 'reduced', 'off'] as AnimationLevel[]).map((lvl) => {
                        const active = draft.animationLevel === lvl;
                        const label = lvl === 'full' ? copy.animFull : lvl === 'reduced' ? copy.animReduced : copy.animOff;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => update('animationLevel', lvl, true)}
                            className="h-9 rounded-full text-[12px] font-medium cursor-pointer"
                            style={{
                              background: active ? 'var(--accent-soft)' : 'var(--surface-tint)',
                              border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                              color: active ? 'var(--accent)' : 'var(--ink)',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </FieldLabel>
                </div>
              )}

              {tab === 'security' && (
                <div className="space-y-4">
                  <ToggleRow
                    label={copy.autoVirusScan}
                    checked={draft.virusScanEnabled}
                    onChange={(v) => update('virusScanEnabled', v)}
                  />
                  <div
                    className="p-4 rounded-[18px] flex items-start justify-between gap-3"
                    style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)' }}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-[13px] font-medium" style={{ color: 'var(--ink)' }}>
                        {avLoading
                          ? copy.detecting
                          : avStatus?.products?.length
                            ? avStatus.products.join(', ')
                            : avStatus?.routeName || 'Windows'}
                      </div>
                      {avStatus?.routeName && (
                        <div className="text-[11.5px]" style={{ color: 'var(--ink-2)' }}>
                          Route: {avStatus.routeName}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={avLoading}
                      onClick={refreshAv}
                      className="h-8 px-3.5 rounded-full text-[11.5px] font-medium shrink-0 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                    >
                      {copy.detectAgain}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'scheduler' && (
                <div className="space-y-4">
                  <ToggleRow label={copy.schedulerEnable} checked={draft.schedulerEnabled} onChange={(v) => update('schedulerEnabled', v)} />
                  <div className="grid grid-cols-2 gap-3">
                    <FieldLabel label={copy.schedulerStart}>
                      <input
                        type="text"
                        value={draft.schedulerStartTime}
                        onChange={(e) => update('schedulerStartTime', e.target.value)}
                        className="w-full h-9 px-3.5 rounded-full font-mono text-[12.5px] outline-none"
                        style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                      />
                    </FieldLabel>
                    <FieldLabel label={copy.schedulerStop}>
                      <input
                        type="text"
                        value={draft.schedulerStopTime}
                        onChange={(e) => update('schedulerStopTime', e.target.value)}
                        className="w-full h-9 px-3.5 rounded-full font-mono text-[12.5px] outline-none"
                        style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                      />
                    </FieldLabel>
                  </div>
                  <ToggleRow label={copy.schedulerAutoResume} checked={draft.schedulerAutoResume} onChange={(v) => update('schedulerAutoResume', v)} />
                  <ToggleRow label={copy.schedulerAutoPause} checked={draft.schedulerAutoPause} onChange={(v) => update('schedulerAutoPause', v)} />
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 flex items-center justify-end gap-2 shrink-0" style={{ borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-full text-[12.5px] font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
                style={{ color: 'var(--ink-2)' }}
              >
                {copy.close}
              </button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => onSave(draft)}
                className="h-9 px-5 rounded-full text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
                style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                {copy.save}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function FieldLabel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11.5px] font-medium" style={{ color: 'var(--ink-2)' }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function NumberInput({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))}
      className="w-full h-9 px-3.5 rounded-full font-mono text-[12.5px] outline-none"
      style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)', color: 'var(--ink)' }}
    />
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-3 py-1.5 text-left cursor-pointer"
    >
      <span className="text-[12.5px]" style={{ color: 'var(--ink)' }}>
        {label}
      </span>
      <div
        className="w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center"
        style={{
          background: checked ? 'var(--accent)' : 'var(--border-strong)',
          justifyContent: checked ? 'flex-end' : 'flex-start',
        }}
      >
        <motion.div
          layout
          transition={{ type: 'spring', stiffness: 520, damping: 32 }}
          className="w-5 h-5 rounded-full bg-white shadow-sm"
        />
      </div>
    </button>
  );
}
