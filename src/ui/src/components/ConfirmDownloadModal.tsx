import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Captions, Download, Film, FolderOpen, Headphones, Sparkles, X } from 'lucide-react';
import type { CopyDict } from '../lib/i18n';
import type { ConfirmDownloadRequestDto, ConfirmSubtitleTrackDto } from '../lib/types';
import { GlassSelect } from './GlassSelect';

export interface ConfirmDownloadResponse {
  accepted: boolean;
  fileName: string;
  directory: string;
  customFormat?: string;
  audioOnly?: boolean;
  writeSubtitles?: boolean;
  subtitleUrl?: string;
  subtitleLangs?: string;
}

interface Props {
  request: ConfirmDownloadRequestDto | null;
  copy: CopyDict;
  isTr: boolean;
  standalone?: boolean;
  onDragWindow?: () => void;
  onHeightChange?: (height: number) => void;
  onBrowseFolder: (initial: string) => Promise<string | null>;
  onRespond: (res: ConfirmDownloadResponse) => void;
}

interface QualityOption {
  key: string;
  label: string;
  format: string;
  audioOnly?: boolean;
}

export function ConfirmDownloadModal({
  request,
  copy,
  isTr,
  standalone = false,
  onDragWindow,
  onHeightChange,
  onBrowseFolder,
  onRespond,
}: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [fileName, setFileName] = useState('');
  const [dir, setDir] = useState('');
  const [qualityKey, setQualityKey] = useState('best');
  const [selectedAudioId, setSelectedAudioId] = useState<string>('');
  const [downloadSubs, setDownloadSubs] = useState(false);
  const [selectedSubUrl, setSelectedSubUrl] = useState<string>('');
  const [subLangs, setSubLangs] = useState('tr,en');

  const isVideo = request?.kind === 'Video';

  const qualityOptions = useMemo<QualityOption[]>(() => {
    if (!isVideo) return [];
    const opts: QualityOption[] = [
      {
        key: 'best',
        label: isTr ? 'En İyi' : 'Best',
        format: '',
      },
    ];

    const detected = request?.videoQualities ?? [];
    if (detected.length > 0) {
      const seen = new Set<string>();
      for (const q of [...detected].sort((a, b) => b.height - a.height)) {
        const lbl = q.label || (q.height > 0 ? `${q.height}p` : '');
        if (!lbl || seen.has(lbl)) continue;
        seen.add(lbl);
        const safeFmtId = q.formatId ? q.formatId.replace(/'/g, '') : '';
        const vIdSel = safeFmtId
          ? /^[A-Za-z0-9_.-]+$/.test(safeFmtId)
            ? safeFmtId
            : `bv*[format_id='${safeFmtId}']`
          : '';
        const fmt = vIdSel
          ? `${vIdSel}+ba/${vIdSel}/bv*[height<=${q.height}]+ba/b[height<=${q.height}]/best`
          : q.height > 0
            ? `bv*[height<=${q.height}]+ba/b[height<=${q.height}]/best`
            : '';
        opts.push({ key: `q-${lbl}`, label: lbl, format: fmt });
      }
    } else {
      for (const h of [1080, 720, 480]) {
        opts.push({
          key: `h-${h}`,
          label: `${h}p`,
          format: `bv*[height<=${h}]+ba/b[height<=${h}]/best`,
        });
      }
    }

    opts.push({
      key: 'audio-mp3',
      label: isTr ? 'Ses (MP3)' : 'Audio (MP3)',
      format: 'ba/best',
      audioOnly: true,
    });
    return opts;
  }, [isVideo, isTr, request?.videoQualities]);

  useEffect(() => {
    if (!request) return;
    setFileName(request.fileName || '');
    setDir(request.directory || '');
    setQualityKey(request.audioOnly ? 'audio-mp3' : 'best');

    const tracks = request.audioTracks ?? [];
    const defAudio = tracks.find((a) => a.isDefault) ?? tracks[0];
    setSelectedAudioId(defAudio?.formatId || defAudio?.trackId || '');

    const subs = request.subtitles ?? [];
    const hasSubs = subs.length > 0 || request.writeSubtitles === true;
    setDownloadSubs(hasSubs);
    const trSub = subs.find((s) => /^tr/i.test(s.lang || '') || /türk|turk/i.test(s.label || ''));
    setSelectedSubUrl((trSub ?? subs[0])?.url || '');
    setSubLangs(request.subtitleLangs || 'tr,en');
  }, [request]);

  const cancel = () => {
    onRespond({ accepted: false, fileName, directory: dir });
  };

  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, fileName, dir]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!request) return;

    const chosenQuality = qualityOptions.find((q) => q.key === qualityKey);
    const audioOnly = chosenQuality?.audioOnly === true;
    let customFormat = '';

    if (isVideo && audioOnly) {
      customFormat = 'ba/best';
    } else if (isVideo) {
      // Determine height constraint (if user picked a specific resolution)
      const hMatch = chosenQuality?.format?.match(/height<=(\d+)/);
      const maxH = hMatch ? hMatch[1] : null;
      const vSel = maxH ? `bv*[height<=${maxH}]` : 'bv*';
      const bSel = maxH ? `b[height<=${maxH}]` : 'b';

      const hasMultipleAudio = (request.audioTracks?.length ?? 0) > 1;
      const audioTrack = hasMultipleAudio && selectedAudioId
        ? (request.audioTracks ?? []).find((a) => (a.formatId || a.trackId) === selectedAudioId)
        : undefined;

      const escapeYtRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, '.');
      const safeExact = (s: string) => s.replace(/'/g, '');
      const audioCandidates: string[] = [];
      if (audioTrack) {
        // 1. Exact format_id (properly single-quoted for yt-dlp filter parser)
        if (audioTrack.formatId) {
          audioCandidates.push(`ba[format_id='${safeExact(audioTrack.formatId)}']`);
          audioCandidates.push(`ba[format_id~='(?i)${escapeYtRegex(audioTrack.formatId)}']`);
        }
        // 2. Global ISO language code matching (works for any language: en, tr, ja, ko, es, fr, de, ru, ar...)
        const langCode = (audioTrack.lang || '').trim().toLowerCase().split(/[-_]/)[0];
        if (langCode && /^[a-z]{2,3}$/.test(langCode)) {
          audioCandidates.push(`ba[language~='(?i)^${langCode}']`);
          audioCandidates.push(`ba[format_id~='(?i)(?:^|[-_])${langCode}(?:$|[-_])']`);
        }
        // 3. Global trackId / raw HLS NAME matching against format_note & format_id
        const rawName = (audioTrack.trackId || '').trim();
        if (rawName && rawName.length >= 2 && rawName.toLowerCase() !== langCode) {
          const esc = escapeYtRegex(rawName);
          const escUnderscore = escapeYtRegex(rawName.replace(/\s+/g, '_'));
          audioCandidates.push(`ba[format_note~='(?i)${esc}']`);
          audioCandidates.push(`ba[format_id~='(?i)${escUnderscore}']`);
        }
      }

      if (audioCandidates.length > 0) {
        const parts = audioCandidates.map((a) => `${vSel}+${a}`);
        parts.push(`${vSel}+ba`, bSel, 'bv*+ba', 'b', 'best');
        customFormat = Array.from(new Set(parts)).join('/');
      } else if (maxH) {
        customFormat = Array.from(new Set([`${vSel}+ba`, bSel, 'bv*+ba', 'b', 'best'])).join('/');
      }
    }

    onRespond({
      accepted: true,
      fileName: fileName.trim(),
      directory: dir.trim(),
      customFormat: isVideo ? customFormat : undefined,
      audioOnly: isVideo ? audioOnly : undefined,
      writeSubtitles: isVideo && !audioOnly ? downloadSubs : false,
      subtitleUrl: isVideo && !audioOnly && downloadSubs ? selectedSubUrl : undefined,
      subtitleLangs: isVideo && !audioOnly && downloadSubs ? subLangs : undefined,
    });
  };

  const subs = useMemo(() => {
    const raw = request?.subtitles ?? [];
    const seen = new Set<string>();
    const unique: ConfirmSubtitleTrackDto[] = [];
    for (const s of raw) {
      if (!s.url || seen.has(s.url)) continue;
      seen.add(s.url);
      unique.push(s);
    }
    return unique;
  }, [request?.subtitles]);

  const subtitleOptions = useMemo(() => {
    if (subs.length === 0) {
      return [
        { value: 'tr,en', label: isTr ? 'Türkçe + İngilizce (tr, en)' : 'Turkish + English (tr, en)' },
        { value: 'tr', label: isTr ? 'Sadece Türkçe (tr)' : 'Turkish only (tr)' },
        { value: 'en', label: isTr ? 'Sadece İngilizce (en)' : 'English only (en)' },
        { value: 'all', label: isTr ? 'Tüm Diller' : 'All Languages' },
      ];
    }
    const labelCounts = new Map<string, number>();
    return subs.map((s, idx) => {
      let base = (s.label || '').trim();
      const generic = !base || /^(altyaz[ıi]|subtitle|sub|track)$/i.test(base);
      if (generic) {
        const lang = (s.lang || '').toLowerCase();
        const urlLower = (s.url || '').toLowerCase();
        const isForced = /forced|zorunlu/i.test(urlLower) || /forced/i.test(lang);
        if (lang.startsWith('tr') || /[/_.-](tr|tur|turk|turkish)[/_.-]/.test(urlLower))
          base = isTr ? 'Türkçe' : 'Turkish';
        else if (lang.startsWith('en') || /[/_.-](en|eng|english)[/_.-]/.test(urlLower))
          base = isTr ? 'İngilizce' : 'English';
        else if (lang.startsWith('de') || /[/_.-](de|ger|german)[/_.-]/.test(urlLower))
          base = 'Deutsch';
        else if (lang.startsWith('fr') || /[/_.-](fr|fre|french)[/_.-]/.test(urlLower))
          base = 'Français';
        else if (lang.startsWith('es') || /[/_.-](es|spa|spanish)[/_.-]/.test(urlLower))
          base = 'Español';
        else {
          let cleanSeg = '';
          try {
            const rawSeg = decodeURIComponent(new URL(s.url).pathname.split('/').pop() || '');
            const stripped = rawSeg.replace(/\.(vtt|srt|ass|ttml|m3u8)$/i, '').trim();
            // Never display obfuscated CDN hashes / base64 tokens as subtitle names
            const looksLikeHash = stripped.length > 22 || (/^[A-Za-z0-9_-]{14,}$/.test(stripped) && /\d/.test(stripped) && /[A-Z]/.test(stripped));
            if (stripped && !looksLikeHash) cleanSeg = stripped;
          } catch {
            // ignore
          }
          if (cleanSeg) {
            base = cleanSeg;
          } else {
            const extMatch = (s.url || '').match(/\.(vtt|srt|ass|ttml)(?:$|[?#])/i);
            const extTag = extMatch ? ` (${extMatch[1].toUpperCase()})` : '';
            base = subs.length === 1
              ? `${isTr ? 'Site Altyazısı' : 'Site Subtitle'}${extTag}`
              : `${isTr ? 'Altyazı' : 'Subtitle'} ${idx + 1}${extTag}`;
          }
        }
        if (isForced && !/forced/i.test(base)) base += ' (Forced)';
      }
      const n = (labelCounts.get(base) ?? 0) + 1;
      labelCounts.set(base, n);
      return { value: s.url, label: n > 1 ? `${base} #${n}` : base };
    });
  }, [subs, isTr]);

  useEffect(() => {
    if (!standalone || !request || !onHeightChange) return;
    const el = formRef.current;
    if (!el) return;
    const report = () => {
      const h = Math.ceil(el.scrollHeight);
      if (h > 120) onHeightChange(h);
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [standalone, request, onHeightChange, qualityKey, downloadSubs]);

  const audioTracks = request?.audioTracks ?? [];
  const isAudioSelected = qualityKey === 'audio-mp3';

  if (standalone) {
    if (!request) return null;
    return (
      <motion.form
        ref={formRef}
        role="dialog"
        aria-modal="true"
        onSubmit={handleSubmit}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.14 }}
        className="relative w-full overflow-hidden flex flex-col liquid-glass-acrylic"
      >
        <div
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            onDragWindow?.();
          }}
          className="px-6 py-4 flex items-center justify-between gap-3 select-none cursor-grab active:cursor-grabbing"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                border: '1px solid var(--border)',
              }}
            >
              {isVideo ? <Film size={16} /> : <Download size={16} />}
            </div>
            <div className="min-w-0">
              <div
                className="text-[15px] font-semibold tracking-[-0.015em] truncate"
                style={{ color: 'var(--ink)' }}
              >
                {isVideo
                  ? isTr
                    ? 'Video İndirme Seçenekleri'
                    : 'Video Download Options'
                  : isTr
                    ? 'Bu dosyayı FM ile indireyim mi?'
                    : 'Download this file with FM?'}
              </div>
              <div
                className="text-[11.5px] truncate mt-0.5"
                style={{ color: 'var(--ink-3)' }}
              >
                {request.host || request.url}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={cancel}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer pill-glass-hover shrink-0"
            style={{ color: 'var(--ink-3)' }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Video Quality Picker */}
          {isVideo && qualityOptions.length > 0 && (
            <div>
              <label
                className="flex items-center gap-1.5 text-[11.5px] font-medium mb-2"
                style={{ color: 'var(--ink-2)' }}
              >
                <Sparkles size={12.5} style={{ color: 'var(--accent)' }} />
                <span>{isTr ? 'Kalite' : 'Quality'}</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {qualityOptions.map((opt) => {
                  const active = qualityKey === opt.key;
                  return (
                    <motion.button
                      key={opt.key}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => setQualityKey(opt.key)}
                      className="relative h-8 px-3.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap transition-colors duration-150"
                      style={{
                        color: active ? 'var(--on-accent)' : 'var(--ink-2)',
                        background: active ? 'transparent' : 'var(--surface-tint)',
                        border: active ? '1px solid transparent' : '1px solid var(--border)',
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="confirm-quality-pill-standalone"
                          transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                          className="absolute inset-0 rounded-full"
                          style={{
                            background: 'var(--accent)',
                            boxShadow: '0 6px 16px -4px var(--accent-ring)',
                          }}
                        />
                      )}
                      <span className="relative z-10">{opt.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Audio Track / Dubbing Picker */}
          {isVideo && !isAudioSelected && audioTracks.length > 0 && (
            <div>
              <label
                className="flex items-center gap-1.5 text-[11.5px] font-medium mb-1.5"
                style={{ color: 'var(--ink-2)' }}
              >
                <Headphones size={12.5} style={{ color: 'var(--accent)' }} />
                <span>{isTr ? 'Ses / Dublaj' : 'Audio / Dubbing'}</span>
              </label>
              <GlassSelect
                value={selectedAudioId}
                onChange={setSelectedAudioId}
                options={audioTracks.map((a) => ({
                  value: a.formatId || a.trackId,
                  label: a.label,
                }))}
              />
            </div>
          )}

          {/* Subtitle Picker */}
          {isVideo && !isAudioSelected && (
            <div>
              <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                <span
                  className="flex items-center gap-1.5 text-[11.5px] font-medium"
                  style={{ color: 'var(--ink-2)' }}
                >
                  <Captions size={13} style={{ color: 'var(--accent)' }} />
                  <span>{isTr ? 'Altyazı indir (.srt)' : 'Download subtitles (.srt)'}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={downloadSubs}
                  onClick={() => setDownloadSubs((v) => !v)}
                  className="w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer"
                  style={{
                    background: downloadSubs ? 'var(--accent)' : 'var(--surface-tint)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <motion.div
                    className="w-4.5 h-4.5 rounded-full"
                    style={{ background: downloadSubs ? 'var(--on-accent)' : 'var(--ink-3)' }}
                    animate={{ x: downloadSubs ? 16 : 0 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                  />
                </button>
              </label>
              {downloadSubs && (
                <div className="mt-2">
                  <GlassSelect
                    value={subs.length > 0 ? selectedSubUrl : subLangs}
                    onChange={(val) => {
                      if (subs.length > 0) setSelectedSubUrl(val);
                      else setSubLangs(val);
                    }}
                    options={subtitleOptions}
                  />
                </div>
              )}
            </div>
          )}

          {/* File Name */}
          <div>
            <label
              className="block text-[11.5px] font-medium mb-1.5"
              style={{ color: 'var(--ink-2)' }}
            >
              {isTr ? 'Dosya adı' : 'File name'}
            </label>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder={isVideo ? (isTr ? 'Otomatik (video başlığı)' : 'Automatic (video title)') : ''}
              autoFocus
              className="w-full h-9 px-3.5 rounded-full text-[12.5px] font-medium outline-none"
              style={{
                background: 'var(--surface-tint)',
                border: '1px solid var(--border)',
                color: 'var(--ink)',
              }}
            />
          </div>

          {/* Save Directory */}
          <div>
            <label
              className="block text-[11.5px] font-medium mb-1.5"
              style={{ color: 'var(--ink-2)' }}
            >
              {isTr ? 'Kayıt klasörü' : 'Save folder'}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={dir}
                onChange={(e) => setDir(e.target.value)}
                className="flex-1 h-9 px-3.5 rounded-full text-[12.5px] font-medium outline-none"
                style={{
                  background: 'var(--surface-tint)',
                  border: '1px solid var(--border)',
                  color: 'var(--ink)',
                }}
              />
              <button
                type="button"
                onClick={async () => {
                  const chosen = await onBrowseFolder(dir);
                  if (chosen) setDir(chosen);
                }}
                className="h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-medium cursor-pointer pill-glass-hover whitespace-nowrap"
                style={{
                  background: 'var(--surface-tint)',
                  border: '1px solid var(--border)',
                  color: 'var(--ink)',
                }}
              >
                <FolderOpen size={13.5} />
                <span>{copy.browse}</span>
              </button>
            </div>
          </div>
        </div>

        <div
          className="px-6 py-4 flex items-center justify-between gap-2"
          style={{ borderTop: '1px solid var(--border)' }}
        >
          <button
            type="button"
            onClick={cancel}
            className="h-9 px-4 rounded-full text-[12.5px] font-medium cursor-pointer pill-glass-hover whitespace-nowrap"
            style={{ color: 'var(--ink-2)' }}
          >
            {isTr ? 'Tarayıcıda Bırak' : 'Keep in Browser'}
          </button>
          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            className="h-9 px-6 rounded-full text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
            style={{
              background: 'var(--accent)',
              color: 'var(--on-accent)',
              border: '1px solid var(--border)',
            }}
          >
            {isTr ? 'İndir' : 'Download'}
          </motion.button>
        </div>
      </motion.form>
    );
  }

  return (
    <AnimatePresence>
      {request && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={cancel}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 10, 16, 0.46)', backdropFilter: 'blur(8px)' }}
        >
          <motion.form
            role="dialog"
            aria-modal="true"
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            className="w-full max-w-[500px] rounded-[32px] overflow-hidden liquid-glass"
          >
            <div
              className="px-6 py-4 flex items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    border: '1px solid var(--border)',
                  }}
                >
                  {isVideo ? <Film size={16} /> : <Download size={16} />}
                </div>
                <div className="min-w-0">
                  <div
                    className="text-[15px] font-semibold tracking-[-0.015em] truncate"
                    style={{ color: 'var(--ink)' }}
                  >
                    {isVideo
                      ? isTr
                        ? 'Video İndirme Seçenekleri'
                        : 'Video Download Options'
                      : isTr
                        ? 'Bu dosyayı FM ile indireyim mi?'
                        : 'Download this file with FM?'}
                  </div>
                  <div
                    className="text-[11.5px] truncate mt-0.5"
                    style={{ color: 'var(--ink-3)' }}
                  >
                    {request.host || request.url}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={cancel}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer pill-glass-hover shrink-0"
                style={{ color: 'var(--ink-3)' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              {/* Video Quality Picker */}
              {isVideo && qualityOptions.length > 0 && (
                <div>
                  <label
                    className="flex items-center gap-1.5 text-[11.5px] font-medium mb-2"
                    style={{ color: 'var(--ink-2)' }}
                  >
                    <Sparkles size={12.5} style={{ color: 'var(--accent)' }} />
                    <span>{isTr ? 'Kalite' : 'Quality'}</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {qualityOptions.map((opt) => {
                      const active = qualityKey === opt.key;
                      return (
                        <motion.button
                          key={opt.key}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          onClick={() => setQualityKey(opt.key)}
                          className="relative h-8 px-3.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap transition-colors duration-150"
                          style={{
                            color: active ? 'var(--on-accent)' : 'var(--ink-2)',
                            background: active ? 'transparent' : 'var(--surface-tint)',
                            border: active ? '1px solid transparent' : '1px solid var(--border)',
                          }}
                        >
                          {active && (
                            <motion.span
                              layoutId="confirmQualityPill"
                              transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.75 }}
                              className="absolute inset-0 rounded-full pointer-events-none"
                              style={{
                                background: 'var(--accent)',
                                boxShadow: '0 4px 14px -4px var(--accent-ring)',
                              }}
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Multi-Audio Track Picker (if available) */}
              {isVideo && !isAudioSelected && audioTracks.length > 1 && (
                <div>
                  <label
                    className="flex items-center gap-1.5 text-[11.5px] font-medium mb-2"
                    style={{ color: 'var(--ink-2)' }}
                  >
                    <Headphones size={12.5} style={{ color: 'var(--accent)' }} />
                    <span>{isTr ? 'Ses Kanalı' : 'Audio Track'}</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {audioTracks.map((tr) => {
                      const id = tr.formatId || tr.trackId;
                      const active = selectedAudioId === id;
                      return (
                        <motion.button
                          key={id}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          onClick={() => setSelectedAudioId(id)}
                          className="relative h-8 px-3 rounded-full text-[12px] font-medium cursor-pointer whitespace-nowrap transition-colors duration-150"
                          style={{
                            color: active ? 'var(--accent)' : 'var(--ink-2)',
                            background: active ? 'transparent' : 'var(--surface-tint)',
                            border: active ? '1px solid transparent' : '1px solid var(--border)',
                          }}
                        >
                          {active && (
                            <motion.span
                              layoutId="confirmAudioPill"
                              transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.75 }}
                              className="absolute inset-0 rounded-full pointer-events-none"
                              style={{
                                background: 'var(--accent-soft)',
                                border: '1px solid var(--accent-ring)',
                              }}
                            />
                          )}
                          <span className="relative z-10">{tr.label || tr.lang || id}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Subtitles Toggle & Picker */}
              {isVideo && !isAudioSelected && (
                <div
                  className="p-3.5 rounded-[18px] space-y-2.5"
                  style={{ background: 'var(--surface-tint)', border: '1px solid var(--border)' }}
                >
                  <button
                    type="button"
                    onClick={() => setDownloadSubs((v) => !v)}
                    className="w-full flex items-center justify-between gap-3 cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2 text-[12.5px] font-medium" style={{ color: 'var(--ink)' }}>
                      <Captions size={14} style={{ color: downloadSubs ? 'var(--accent)' : 'var(--ink-3)' }} />
                      <span>{isTr ? 'Altyazı İndir (SRT)' : 'Download Subtitles (SRT)'}</span>
                    </span>
                    <span
                      className="w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0"
                      style={{
                        background: downloadSubs ? 'var(--accent)' : 'var(--border-strong)',
                        justifyContent: downloadSubs ? 'flex-end' : 'flex-start',
                      }}
                    >
                      <motion.span
                        layout
                        transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                        className="w-4 h-4 rounded-full bg-white shadow-sm block"
                      />
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {downloadSubs && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className="pt-1"
                      >
                        <GlassSelect
                          size="sm"
                          value={subs.length > 0 ? selectedSubUrl : subLangs}
                          options={subtitleOptions}
                          onChange={(val) => {
                            if (subs.length > 0) setSelectedSubUrl(val);
                            else setSubLangs(val);
                          }}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              <div>
                <label
                  className="block text-[11.5px] font-medium mb-1.5"
                  style={{ color: 'var(--ink-2)' }}
                >
                  {isTr ? 'Dosya Adı' : 'File Name'}
                </label>
                <input
                  type="text"
                  autoFocus={!isVideo}
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder={isVideo ? (isTr ? 'Otomatik (video başlığı)' : 'Automatic (video title)') : ''}
                  className="w-full h-9 px-3.5 rounded-full text-[12.5px] font-medium outline-none focus:ring-2"
                  style={{
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--border)',
                    color: 'var(--ink)',
                    // @ts-expect-error CSS ring var
                    '--tw-ring-color': 'var(--accent-ring)',
                  }}
                />
              </div>

              <div>
                <label
                  className="block text-[11.5px] font-medium mb-1.5"
                  style={{ color: 'var(--ink-2)' }}
                >
                  {copy.saveTo}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={dir}
                    onChange={(e) => setDir(e.target.value)}
                    className="flex-1 h-9 px-3.5 rounded-full text-[12.5px] font-medium outline-none"
                    style={{
                      background: 'var(--surface-tint)',
                      border: '1px solid var(--border)',
                      color: 'var(--ink)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const chosen = await onBrowseFolder(dir);
                      if (chosen) setDir(chosen);
                    }}
                    className="h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-medium cursor-pointer pill-glass-hover whitespace-nowrap"
                    style={{
                      background: 'var(--surface-tint)',
                      border: '1px solid var(--border)',
                      color: 'var(--ink)',
                    }}
                  >
                    <FolderOpen size={13.5} />
                    <span>{copy.browse}</span>
                  </button>
                </div>
              </div>
            </div>

            <div
              className="px-6 py-4 flex items-center justify-between gap-2"
              style={{ borderTop: '1px solid var(--border)' }}
            >
              <button
                type="button"
                onClick={cancel}
                className="h-9 px-4 rounded-full text-[12.5px] font-medium cursor-pointer pill-glass-hover whitespace-nowrap"
                style={{ color: 'var(--ink-2)' }}
              >
                {isTr ? 'Tarayıcıda Bırak' : 'Keep in Browser'}
              </button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                className="h-9 px-6 rounded-full text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--on-accent)',
                  border: '1px solid var(--border)',
                }}
              >
                {isTr ? 'İndir' : 'Download'}
              </motion.button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
