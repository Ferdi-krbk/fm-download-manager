// FM Download Manager — IDM-Style Modern Floating Video Download Bar
// Isolated Shadow DOM, Glassmorphic UI, Auto Video Tracking, 100% Non-Intrusive.
(() => {
  'use strict';
  const api = typeof browser !== 'undefined' ? browser : chrome;

  // Prevent multiple injections in the same frame
  if (window.__fmFloatingBarLoaded) return;
  window.__fmFloatingBarLoaded = true;

  // Never show floating video download bar on Office / Word Online / Docs / Productivity web apps
  const EXCLUDED_HOSTS = /(^|\.)(office\.com|office\.live\.com|officeapps\.live\.com|office365\.com|sharepoint\.com|onedrive\.live\.com|live\.com|microsoft365\.com|docs\.google\.com|sheets\.google\.com|slides\.google\.com|drive\.google\.com|mail\.google\.com|outlook\.live\.com|outlook\.office\.com|notion\.so|figma\.com|canva\.com)$/i;
  if (EXCLUDED_HOSTS.test(location.hostname)) return;

  // If running inside a subframe, exit immediately for tracking, auth, or non-embed YouTube frames
  const isTopWindow = window.self === window.top;
  if (!isTopWindow) {
    if (/(studio\.youtube\.com|accounts\.google\.com|googleads|doubleclick)/i.test(location.hostname)) return;
    if (/(youtube\.com|youtu\.be)/i.test(location.hostname) && !location.pathname.startsWith('/embed/')) return;
  }

  // Minimum dimensions to be considered a real video (ignores avatars, ads, stickers)
  const MIN_WIDTH = 220;
  const MIN_HEIGHT = 130;

  // Active tracking state
  let currentVideo = null;
  let lastActiveVideo = null;
  let lastReportedUrl = null;
  let hideTimer = null;
  let updatePositionRaf = null;
  const hookedSubtitles = new Map(); // url -> { url, lang, label }
  const hookedAudioTracks = new Map(); // key -> { trackId, label, lang, isDefault }
  const hookedQualities = new Map(); // height -> { height, label }

  window.addEventListener('message', (ev) => {
    try {
      const d = ev?.data;
      if (!d || d.__fmSubHook !== true) return;
      let added = false;
      if (Array.isArray(d.tracks)) {
        for (const tr of d.tracks) {
          if (!tr || typeof tr.url !== 'string' || !/^https?:/i.test(tr.url)) continue;
          const prev = hookedSubtitles.get(tr.url);
          const label = (tr.label || '').trim();
          const lang = (tr.lang || '').trim();
          if (!prev || (!prev.label && label)) {
            hookedSubtitles.set(tr.url, { url: tr.url, lang, label });
            added = true;
          }
        }
      }
      if (Array.isArray(d.audioTracks)) {
        for (const a of d.audioTracks) {
          if (!a || !a.label) continue;
          const key = `${a.trackId || ''}|${a.label}`.toLowerCase();
          if (!hookedAudioTracks.has(key)) {
            hookedAudioTracks.set(key, {
              trackId: a.trackId || a.lang || a.label,
              label: a.label,
              lang: a.lang || '',
              formatId: a.formatId || undefined,
              isDefault: !!a.isDefault,
            });
          }
        }
      }
      if (Array.isArray(d.videoQualities)) {
        for (const q of d.videoQualities) {
          if (!q || !q.height) continue;
          if (!hookedQualities.has(q.height)) {
            hookedQualities.set(q.height, { height: q.height, label: q.label || `${q.height}p` });
          }
        }
      }
      if (added) {
        try {
          api.runtime.sendMessage({
            type: 'pageSubtitles',
            subtitles: Array.from(hookedSubtitles.values()),
          }, () => { if (api.runtime.lastError) {} });
        } catch {}
      }
    } catch {}
  });

  // Host element & shadow root for 100% CSS isolation
  let hostEl = null;
  let shadowRoot = null;
  let barContainer = null;
  let dropdownMenu = null;
  let mainBtn = null;
  let statusText = null;
  let mainMenuEl = null;
  let subsPanelEl = null;
  let subsListEl = null;
  // Bilingual dictionary & dynamic theme support
  let currentLang = 'tr';
  let currentAccent = '#7C5CFF';
  let currentThemeMode = 'dark';

  const I18N = {
    tr: {
      mainBtnTitle: 'FM Download Manager ile İndir',
      downloadVideo: 'Videoyu İndir',
      downloadOptions: 'İndirme Seçenekleri',
      close: 'Kapat',
      optVideoText: 'Video',
      optVideoSub: 'MP4',
      optAudioText: 'Ses',
      optAudioSub: 'MP3',
      optSubsText: 'Altyazı',
      optSubsSub: 'SRT ›',
      subsBack: '‹ Geri',
      subsTitle: 'Altyazı Dili Seçin',
      searchingSubs: 'Altyazılar aranıyor...',
      noSubsFound: 'Harici altyazı akışı bulunamadı.',
      subsHint: '(Oynatıcıda altyazıyı açıp tekrar deneyin)',
      noSubsAlert: 'Altyazı Yok!',
      fetchingSubs: 'Altyazı Alınıyor! 🚀',
      sentToApp: 'Gönderildi! 🚀'
    },
    en: {
      mainBtnTitle: 'Download with FM Download Manager',
      downloadVideo: 'Download Video',
      downloadOptions: 'Download Options',
      close: 'Close',
      optVideoText: 'Video',
      optVideoSub: 'MP4',
      optAudioText: 'Audio',
      optAudioSub: 'MP3',
      optSubsText: 'Subtitles',
      optSubsSub: 'SRT ›',
      subsBack: '‹ Back',
      subsTitle: 'Select Subtitle Language',
      searchingSubs: 'Searching subtitles...',
      noSubsFound: 'No external subtitle streams found.',
      subsHint: '(Turn on captions in player and retry)',
      noSubsAlert: 'No Subtitles!',
      fetchingSubs: 'Fetching Subtitles! 🚀',
      sentToApp: 'Sent to FM! 🚀'
    }
  };

  function t(k) {
    const d = I18N[currentLang] || I18N.tr;
    return d[k] || I18N.tr[k] || k;
  }

  function hexToRgba(hex, alpha) {
    hex = (hex || '#7C5CFF').replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(ch => ch + ch).join('');
    const num = parseInt(hex, 16) || 0x7C5CFF;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function lightenHex(hex, amt = 25) {
    hex = (hex || '#7C5CFF').replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(ch => ch + ch).join('');
    const num = parseInt(hex, 16) || 0x7C5CFF;
    const r = Math.min(255, ((num >> 16) & 255) + amt);
    const g = Math.min(255, ((num >> 8) & 255) + amt);
    const b = Math.min(255, (num & 255) + amt);
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  }

  function applyTheme(accentHex, lang, themeMode) {
    if (accentHex) currentAccent = accentHex;
    if (lang) currentLang = lang;
    if (themeMode) currentThemeMode = themeMode;
    if (shadowRoot && shadowRoot.host) {
      shadowRoot.host.style.setProperty('--fm-accent', currentAccent);
      shadowRoot.host.style.setProperty('--fm-accent-glow', hexToRgba(currentAccent, 0.45));
      shadowRoot.host.style.setProperty('--fm-accent-dim', hexToRgba(currentAccent, 0.15));
      shadowRoot.host.style.setProperty('--fm-accent-hover', lightenHex(currentAccent, 25));
      shadowRoot.host.classList.toggle('fm-light', currentThemeMode === 'light');
    }
    updateBarTexts();
  }

  function updateBarTexts() {
    if (!mainBtn) return;
    mainBtn.title = t('mainBtnTitle');
    if (statusText && !mainBtn.classList.contains('fm-success')) {
      statusText.textContent = t('downloadVideo');
    }
    const arrow = shadowRoot?.getElementById('fm-arrow-btn');
    if (arrow) arrow.title = t('downloadOptions');
    const action = shadowRoot?.getElementById('fm-btn-action');
    if (action) { action.title = t('mainBtnTitle'); action.setAttribute('aria-label', t('downloadOptions')); }
    const closeB = shadowRoot?.getElementById('fm-close-btn');
    if (closeB) { closeB.title = t('close'); closeB.setAttribute('aria-label', t('close')); }

    const vItem = shadowRoot?.getElementById('fm-opt-video');
    if (vItem) {
      const spans = vItem.querySelectorAll('span');
      if (spans[1]) spans[1].textContent = t('optVideoText');
      if (spans[2]) spans[2].textContent = t('optVideoSub');
    }
    const aItem = shadowRoot?.getElementById('fm-opt-audio');
    if (aItem) {
      const spans = aItem.querySelectorAll('span');
      if (spans[1]) spans[1].textContent = t('optAudioText');
      if (spans[2]) spans[2].textContent = t('optAudioSub');
    }
    const sItem = shadowRoot?.getElementById('fm-opt-subs');
    if (sItem) {
      const spans = sItem.querySelectorAll('span');
      if (spans[1]) spans[1].textContent = t('optSubsText');
      if (spans[2]) spans[2].textContent = t('optSubsSub');
    }
    const sbBack = shadowRoot?.getElementById('fm-subs-back');
    if (sbBack) sbBack.textContent = t('subsBack');
    const sbTitle = shadowRoot?.querySelector('.fm-subs-title');
    if (sbTitle) sbTitle.textContent = t('subsTitle');
  }

  // Load and listen to theme / language from storage
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['accentColor', 'language', 'themeMode'], (res) => {
        if (res) {
          if (res.accentColor) currentAccent = res.accentColor;
          if (res.language) currentLang = res.language;
          if (res.themeMode) currentThemeMode = res.themeMode;
          applyTheme(currentAccent, currentLang, currentThemeMode);
        }
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local') {
          let ch = false;
          if (changes.accentColor) { currentAccent = changes.accentColor.newValue; ch = true; }
          if (changes.language) { currentLang = changes.language.newValue; ch = true; }
          if (changes.themeMode) { currentThemeMode = changes.themeMode.newValue; ch = true; }
          if (ch) applyTheme(currentAccent, currentLang, currentThemeMode);
        }
      });
    }
  } catch {}


  try {
    api.runtime?.sendMessage?.({ type: 'getAppConfig' }, (res) => {
      if (api.runtime?.lastError) return;
      if (res) applyTheme(res.accentColor, res.language, res.themeMode);
    });
  } catch {}

  // Dismissal tracking state (per-view in-memory, resets on new video/navigation/reload)
  let isDismissedForPage = false;
  let lastTrackedUrl = location.href;

  function isPageDismissed() {
    return isDismissedForPage;
  }

  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith('fm_bar_dismissed_')) sessionStorage.removeItem(k);
    }
  } catch {}

  // Use the bundled static font files, not fonts installed on the website visitor's PC.
  if (typeof FontFace === 'function' && document.fonts && api.runtime?.getURL) {
    const weights = [['Regular', '400'], ['Medium', '500'], ['SemiBold', '600']];
    Promise.all(weights.map(async ([name, weight]) => {
      const response = await fetch(api.runtime.getURL('fonts/Inter-' + name + '.ttf'));
      if (!response.ok) return;
      const face = new FontFace('FM Inter', await response.arrayBuffer(), { weight, style: 'normal', display: 'swap' });
      document.fonts.add(await face.load());
    })).catch(() => {});
  }

  const barStyles = `
:host{--fm-accent:#7c5cff;--fm-panel:rgba(28,30,44,.84);--fm-text:#f6f6fb;--fm-muted:#a9a9be;--fm-line:rgba(255,255,255,.16);--fm-hover:rgba(255,255,255,.12);--fm-accent-dim:rgba(124,92,255,.18);--fm-accent-glow:rgba(124,92,255,.42)}
:host(.fm-light){--fm-panel:rgba(255,255,255,.86);--fm-text:#111118;--fm-muted:#5c5c6c;--fm-line:rgba(17,17,28,.12);--fm-hover:rgba(17,17,28,.07)}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;font-family:"Segoe UI Variable","Segoe UI",-apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;font-weight:500;letter-spacing:-0.01em}
.fm-wrap{position:absolute;display:flex;flex-direction:column;align-items:flex-end;pointer-events:none;opacity:0;transform:translateX(-100%);transition:opacity .16s ease}
.fm-wrap.fm-visible{opacity:1;pointer-events:auto}
.fm-bar{position:relative;overflow:hidden;width:28px;height:28px;border:1px solid rgba(255,255,255,.78);border-radius:999px;background:radial-gradient(120% 120% at 30% 20%,rgba(255,255,255,.88) 0%,color-mix(in srgb,var(--fm-accent) 28%,transparent) 52%,color-mix(in srgb,var(--fm-accent) 76%,transparent) 100%),rgba(18,22,36,.78);box-shadow:0 6px 16px -4px var(--fm-accent-glow),inset 0 2px 3px rgba(255,255,255,.92),inset 0 -3px 6px color-mix(in srgb,var(--fm-accent) 36%,transparent);display:flex;align-items:center;justify-content:center;transition:transform .2s cubic-bezier(.22,1,.36,1),box-shadow .2s ease}
.fm-bar::before{content:'';position:absolute;top:1.5px;left:3.5px;right:3.5px;height:44%;border-radius:999px;background:linear-gradient(180deg,rgba(255,255,255,.74) 0%,rgba(255,255,255,.04) 100%);pointer-events:none}
.fm-bar:hover{transform:scale(1.09) translateY(-1px);box-shadow:0 10px 22px -4px var(--fm-accent-glow),inset 0 2px 3px rgba(255,255,255,.96)}
.fm-btn-action{position:relative;z-index:1;width:26px;height:26px;border:0;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer;border-radius:999px;color:#fff;padding:0;transition:transform .16s ease}
.fm-btn-action:hover{background:rgba(255,255,255,.14)}
.fm-btn-action:active{transform:scale(.92)}
.fm-logo-badge{display:flex;align-items:center;justify-content:center;position:relative;z-index:1;width:14px;height:14px;pointer-events:none}
.fm-title{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden;white-space:nowrap}
.fm-arrow-btn{display:none}
.fm-menu{display:none;margin-top:6px;width:172px;max-width:calc(100vw - 24px);max-height:min(320px,calc(100vh - 76px));overflow-y:auto;border:1px solid var(--fm-line);border-radius:22px;background:var(--fm-panel);backdrop-filter:blur(24px) saturate(185%);-webkit-backdrop-filter:blur(24px) saturate(185%);color:var(--fm-text);padding:5px;box-shadow:0 16px 36px -10px rgba(0,0,0,.45),inset 0 1px 1px rgba(255,255,255,.24)}
.fm-wrap.fm-open .fm-menu{display:flex;flex-direction:column;animation:fm-menu-in .26s cubic-bezier(.22,1,.36,1)}@keyframes fm-menu-in{from{opacity:.25;transform:translateY(10px) scale(.96)}to{opacity:1;transform:translateY(0) scale(1)}}
.fm-menu-heading{display:flex;align-items:center;justify-content:space-between;color:var(--fm-muted);font-size:10px;font-weight:600;padding:4px 8px}
.fm-item{display:flex;align-items:center;gap:7px;width:100%;border:0;background:transparent;color:var(--fm-text);padding:5.5px 9px;text-align:left;font-size:11px;font-weight:500;line-height:1.35;border-radius:999px;cursor:pointer;transition:background-color .16s ease,transform .16s cubic-bezier(.22,1,.36,1)}
.fm-item:hover,.fm-sub-item:hover{background:var(--fm-hover);transform:translateX(2px)}
.fm-item-icon{display:flex;align-items:center;flex-shrink:0;color:var(--fm-muted)}
.fm-item-icon svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.fm-item-sub{font-size:10px;font-weight:500;color:var(--fm-muted);margin-left:auto}
.fm-close-btn{width:18px;height:18px;background:transparent;border:0;border-radius:999px;color:var(--fm-muted);font-size:11px;cursor:pointer;display:grid;place-items:center;transition:background-color .15s ease}
.fm-close-btn:hover{background:var(--fm-hover)}
.fm-subs-panel{display:none;flex-direction:column}
.fm-subs-header{display:flex;align-items:center;gap:7px;padding:5px 7px;border-bottom:1px solid var(--fm-line)}
.fm-subs-back{font-size:10px;font-weight:600;color:var(--fm-muted);border:0;background:none;cursor:pointer;padding:3px 7px;border-radius:999px}
.fm-subs-back:hover{background:var(--fm-hover)}
.fm-subs-title{font-size:10px;font-weight:600;color:var(--fm-text)}
.fm-subs-list{display:flex;flex-direction:column;max-height:200px;overflow-y:auto;padding-top:4px}
.fm-sub-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5.5px 9px;color:var(--fm-text);font-size:10.5px;font-weight:500;border:0;background:transparent;text-align:left;cursor:pointer;border-radius:999px;transition:background-color .16s ease,transform .16s ease}
.fm-sub-code{font-size:10px;color:var(--fm-muted)}
.fm-no-subs{padding:8px 9px;font-size:10px;color:var(--fm-muted)}
.fm-no-subs-hint{font-size:10px;margin-top:5px}
.fm-bar.fm-success,.fm-success{border-color:rgba(255,255,255,.85);background:radial-gradient(120% 120% at 30% 20%,rgba(255,255,255,.88) 0%,rgba(34,197,94,.42) 45%,#16a34a 100%);box-shadow:0 10px 24px -4px rgba(34,197,94,.5),inset 0 2px 3px rgba(255,255,255,.92)}
button:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.fm-wrap,.fm-bar,.fm-item,.fm-sub-item{transition:none}.fm-wrap.fm-open .fm-menu{animation:none}}

  `;
  // Subtitle track detection across network sniff, DOM <track>, and page script JSON
  function resolveSubtitleMetadata(url, rawCode, rawLabel) {
    const u = (url || '').toLowerCase();
    let code = (rawCode || '').toLowerCase().trim();
    let label = (rawLabel || '').trim();
    const isForced = /forced|zorunlu/i.test(u) || /forced|zorunlu/i.test(label);
    const isAuto = /[?&]kind=asr\b/i.test(u) || /otomatik|auto/i.test(label);

    const langMap = {
      tr: 'Türkçe',
      en: 'English',
      pt: 'Português',
      es: 'Español',
      fr: 'Français',
      de: 'Deutsch',
      it: 'Italiano',
      ru: 'Русский',
      ar: 'العربية',
      ja: '日本語',
      ko: '한국어',
      zh: '中文',
      nl: 'Nederlands',
      pl: 'Polski',
      uk: 'Українська',
      az: 'Azərbaycan'
    };

    if (code.includes('-')) code = code.split('-')[0];
    if (code.includes('_')) code = code.split('_')[0];

    // Check explicit query parameters first (e.g. YouTube /api/timedtext?...&lang=tr or &tlang=tr)
    if (!code || code === 'und' || !langMap[code]) {
      const qMatch = (url || '').match(/[?&](?:tlang|lang|hl)=([a-zA-Z0-9_-]+)/i);
      if (qMatch && qMatch[1]) {
        const qLang = qMatch[1].toLowerCase().split(/[-_]/)[0];
        if (langMap[qLang] || qLang.length === 2) {
          code = qLang;
        }
      }
    }

    if (!code || code === 'und' || !langMap[code]) {
      const m = u.match(/(?:^|[-_./])(tr|tur|turkish|turkce|en|eng|english|pt|por|portuguese|es|spa|spanish|fr|fre|french|de|ger|german|it|ita|italian|ru|rus|russian|ar|ara|arabic)(?:[-_./?]|$)/i);
      if (m) {
        const k = m[1].toLowerCase();
        if (k.startsWith('tr') || k.startsWith('tur')) code = 'tr';
        else if (k.startsWith('en') || k.startsWith('eng')) code = 'en';
        else if (k.startsWith('pt') || k.startsWith('por')) code = 'pt';
        else if (k.startsWith('es') || k.startsWith('spa')) code = 'es';
        else if (k.startsWith('fr')) code = 'fr';
        else if (k.startsWith('de') || k.startsWith('ger')) code = 'de';
        else if (k.startsWith('it')) code = 'it';
        else if (k.startsWith('ru')) code = 'ru';
        else if (k.startsWith('ar')) code = 'ar';
      } else if (u.includes('altyazi') || /türkçe|turkish/i.test(label)) {
        code = 'tr';
      } else if (/english|ingilizce/i.test(label)) {
        code = 'en';
      } else if (!code) {
        code = 'und';
      }
    }

    const baseName = langMap[code] || (label && !label.toLowerCase().includes('altyazı') ? label : 'Altyazı');
    let finalLabel = baseName;
    if (isForced && !finalLabel.toLowerCase().includes('zorunlu')) finalLabel = `${baseName} (Zorunlu)`;
    else if (isAuto && !finalLabel.toLowerCase().includes('otomatik')) finalLabel = `${baseName} (Otomatik)`;
    return { code, label: finalLabel, isForced, isAuto };
  }

  function normalizeResolutionTier(width, height, qualityLabel) {
    if (qualityLabel) {
      const m = String(qualityLabel).match(/\b(4320|2160|1440|1080|720|480|360|240|144)p/i);
      if (m) return parseInt(m[1], 10);
    }
    const w = width || 0;
    const h = height || 0;
    const longSide = Math.max(w, h);
    const shortSide = w > 0 && h > 0 ? Math.min(w, h) : h;
    if (longSide >= 7600 || shortSide >= 4320) return 4320;
    if (longSide >= 3800 || shortSide >= 2160) return 2160;
    if (longSide >= 2500 || shortSide >= 1440) return 1440;
    if (longSide >= 1900 || shortSide >= 1080) return 1080;
    if (longSide >= 1260 || shortSide >= 720) return 720;
    if (longSide >= 840 || shortSide >= 480) return 480;
    if (longSide >= 630 || shortSide >= 360) return 360;
    return shortSide > 0 ? shortSide : h;
  }

  function formatQualityLabel(h) {
    if (h >= 4320) return `${h}p 8K Ultra HD`;
    if (h >= 2160) return `${h}p 4K Ultra HD`;
    if (h >= 1440) return `${h}p 2K QHD`;
    if (h >= 1080) return `${h}p Full HD`;
    if (h >= 720) return `${h}p HD`;
    if (h >= 480) return `${h}p SD`;
    if (h >= 360) return `${h}p Düşük`;
    return `${h}p`;
  }

  function extractYouTubeMetadata() {
    if (!/(youtube\.com|youtu\.be)/i.test(location.hostname)) return null;
    try {
      let currentVideoId = null;
      try {
        const u = new URL(location.href);
        currentVideoId = u.searchParams.get('v');
        if (!currentVideoId && u.pathname.startsWith('/shorts/')) {
          currentVideoId = u.pathname.split('/shorts/')[1]?.split('/')[0] || null;
        }
      } catch {}

      const scripts = document.querySelectorAll('script');
      for (const s of scripts) {
        const text = s.textContent || '';
        if (!text.includes('ytInitialPlayerResponse')) continue;
        const idx = text.indexOf('ytInitialPlayerResponse');
        const start = text.indexOf('{', idx);
        if (start === -1) continue;

        let depth = 0, inString = false, escape = false, end = -1;
        for (let i = start; i < text.length; i++) {
          const ch = text[i];
          if (escape) { escape = false; continue; }
          if (ch === '\\') { escape = true; continue; }
          if (ch === '"') { inString = !inString; continue; }
          if (!inString) {
            if (ch === '{') depth++;
            else if (ch === '}') {
              depth--;
              if (depth === 0) { end = i + 1; break; }
            }
          }
        }
        if (end === -1) continue;

        const obj = JSON.parse(text.substring(start, end));
        if (!obj) continue;

        if (currentVideoId && obj.videoDetails?.videoId && obj.videoDetails.videoId !== currentVideoId) {
          continue;
        }

        const videoQualities = [];
        const seenHeights = new Set();
        const audioTracks = [];
        const seenAudios = new Set();
        const formats = [
          ...(obj.streamingData?.adaptiveFormats || []),
          ...(obj.streamingData?.formats || [])
        ];
        formats.forEach(f => {
          const isVideo = (f.mimeType && f.mimeType.startsWith('video/')) || (f.height && f.height > 0);
          if (isVideo) {
            const tier = normalizeResolutionTier(f.width || 0, f.height || 0, f.qualityLabel);
            if (tier > 0 && !seenHeights.has(tier)) {
              seenHeights.add(tier);
              videoQualities.push({
                height: tier,
                label: formatQualityLabel(tier),
                bitrate: f.bitrate ? Math.round(f.bitrate / 1000) : undefined
              });
            }
          }

          if (f.audioTrack && f.audioTrack.displayName) {
            const idParts = (f.audioTrack.id || '').split('.');
            const langCode = (idParts[0] || '').toLowerCase();
            const disp = f.audioTrack.displayName;
            const isDef = !!f.audioTrack.audioIsDefault || /original|orijinal/i.test(disp);
            const isTr = langCode === 'tr' || /türkçe|turkish/i.test(disp);
            const normTrackId = isDef ? 'original' : (isTr ? 'tr' : (langCode || f.audioTrack.id || disp));
            if (!seenAudios.has(normTrackId)) {
              seenAudios.add(normTrackId);
              audioTracks.push({
                trackId: normTrackId,
                lang: langCode,
                label: disp,
                isDefault: isDef
              });
            }
          }
        });
        videoQualities.sort((a, b) => b.height - a.height);

        const subtitles = [];
        const seenSubs = new Set();
        const caps = obj.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
        caps.forEach(c => {
          const code = (c.languageCode || '').toLowerCase();
          const rawLabel = c.name?.simpleText || (c.name?.runs && c.name.runs[0]?.text) || code;
          const isAuto = (c.vssId && c.vssId.startsWith('a.')) || /otomatik|auto/i.test(rawLabel);
          const label = isAuto && !rawLabel.toLowerCase().includes('otomatik') ? `${rawLabel} (Otomatik)` : rawLabel;
          let u = c.baseUrl;
          if (u && !/[?&]fmt=/i.test(u)) {
            u += (u.includes('?') ? '&' : '?') + 'fmt=vtt';
          }
          if (u && !seenSubs.has(code + '_' + label)) {
            seenSubs.add(code + '_' + label);
            subtitles.push({
              url: u,
              code: code,
              lang: code,
              label: label,
              isForced: false,
              isAuto: isAuto
            });
          }
        });

        return { videoQualities, audioTracks, subtitles };
      }
    } catch (e) {}
    return null;
  }

  function isLikelySubtitleM3u8(urlLower, code, label) {
    if (!urlLower.includes('.m3u8')) return true;
    return /(sub|subs|subtitle|subtitles|caption|captions|vtt|webvtt|altyazi|text)/i.test(urlLower) ||
           !!(code && code !== 'und') ||
           !!(label && label.length > 0);
  }

  async function detectSubtitleTracks() {
    const rawList = [];

    function addTrack(url, code, label) {
      if (!url) return;
      const u = url.toLowerCase();
      // Exclude video/audio HLS playlists and media segments while allowing explicit subtitle playlists
      if (/sublist_(aud|vid|\d+)|master\.m3u8|index-f\d+/i.test(u)) return;
      if (u.includes('.m3u8') && !isLikelySubtitleM3u8(u, code, label)) return;
      if (/\/hls\//i.test(u) && !/\.(vtt|srt|sub|ass|m3u8)(\?|#|$)/i.test(u)) return;

      const meta = resolveSubtitleMetadata(url, code, label);
      rawList.push({ url, code: meta.code, lang: meta.code, label: meta.label, isForced: meta.isForced, isAuto: meta.isAuto });
    }

    // 1. YouTube in-page full metadata extraction
    const isYouTube = /(youtube\.com|youtu\.be)/i.test(location.hostname);
    if (isYouTube) {
      const ytMeta = extractYouTubeMetadata();
      if (ytMeta && ytMeta.subtitles && ytMeta.subtitles.length > 0) {
        ytMeta.subtitles.forEach(s => addTrack(s.url, s.code, s.label));
      }
    }

    // 1.5. Dynamically intercepted player API / JSON / HLS caption tracks (page_hook.js)
    if (hookedSubtitles.size > 0) {
      hookedSubtitles.forEach((s) => {
        if (s.url) addTrack(s.url, s.lang, s.label);
      });
    }

    // 2. Sniffed network subtitles from background.js
    try {
      const bgData = await new Promise((res) => {
        api.runtime.sendMessage({ type: 'getBestMedia' }, (r) => res(api.runtime.lastError ? null : r));
      });
      if (bgData?.subtitles) {
        bgData.subtitles.forEach(s => {
          if (s.url) addTrack(s.url, s.lang || s.code, s.label);
        });
      }
    } catch {}

    // 3. DOM <track> elements on document and inside video tags
    try {
      const videoEls = document.querySelectorAll('video');
      videoEls.forEach(v => {
        if (v.textTracks) {
          for (let i = 0; i < v.textTracks.length; i++) {
            const tt = v.textTracks[i];
            const code = tt.language || '';
            const label = tt.label || '';
            const trackTag = Array.from(v.querySelectorAll('track')).find(t => (t.srclang === code || t.label === label));
            const u = trackTag?.src || trackTag?.getAttribute('src');
            if (u) addTrack(u, code, label);
          }
        }
      });
      const tracks = document.querySelectorAll('track');
      tracks.forEach(t => {
        const src = t.src || t.getAttribute('src');
        const code = t.getAttribute('srclang') || t.getAttribute('lang') || '';
        const label = t.getAttribute('label') || '';
        if (src) addTrack(src, code, label);
      });
    } catch {}

    // 4. Script tags & player configurations (supports both extension-based URLs and obfuscated/hash caption tracks with labels)
    try {
      const scripts = document.querySelectorAll('script');
      const trackObjRe = /\{[^{}]{0,400}?(?:["']?(?:file|src|url)["']?\s*:\s*["']([^"']+)["'][^{}]{0,300}?["']?(?:label|name|title|lang|language)["']?\s*:\s*["']([^"']+)["']|["']?(?:label|name|title|lang|language)["']?\s*:\s*["']([^"']+)["'][^{}]{0,300}?["']?(?:file|src|url)["']?\s*:\s*["']([^"']+)["'])[^{}]{0,250}?\}/gi;
      const captionHintRe = /(?:captions|subtitles|subtitle|altyaz|vtt|srt|ass|ttml|turkish|english|french|spanish|portuguese|german|italian|russian|arabic|türkçe|ingilizce)/i;

      for (const s of scripts) {
        const rawText = s.textContent || '';
        if (!rawText) continue;
        const text = rawText.replace(/\\\//g, '/');

        // 4a. Structured player track objects (JWPlayer, Video.js, Plyr, PlayerJS, etc.)
        let tm;
        trackObjRe.lastIndex = 0;
        while ((tm = trackObjRe.exec(text)) !== null) {
          const rawU = (tm[1] || tm[4] || '').trim();
          const rawLabel = (tm[2] || tm[3] || '').trim();
          if (!rawU || !rawLabel) continue;
          if (!captionHintRe.test(tm[0])) continue;
          if (/\.(?:mp4|m3u8|mpd|ts|jpg|jpeg|png|webp|gif|js|css)(?:$|[?#])/i.test(rawU)) continue;
          let u = rawU;
          if (u.startsWith('/') || u.startsWith('.')) {
            try { u = new URL(u, location.href).href; } catch {}
          }
          if (!/^https?:/i.test(u)) continue;
          addTrack(u, '', rawLabel);
        }

        // 4b. Generic player subtitle URLs with explicit extensions
        const subUrlMatches = text.match(/https?:\/\/[^\s"'<>]+\.(?:vtt|srt|ass|sub)(?:\?[^\s"'<>]*)?/gi) ||
                              text.match(/(?:\/|\.\.\/)[^\s"'<>]+\.(?:vtt|srt|ass|sub)(?:\?[^\s"'<>]*)?/gi);
        if (subUrlMatches) {
          subUrlMatches.forEach(rawU => {
            let u = rawU;
            if (u.startsWith('/') || u.startsWith('.')) {
              try { u = new URL(u, location.href).href; } catch {}
            }
            addTrack(u, '', '');
          });
        }
      }
    } catch {}

    // Deduplicate by URL (preferring entries that carry a real language label over generic "Altyazı")
    const byKey = new Map();
    const isGenericSubLabel = (lbl) => !lbl || /^(altyaz[ıi]|subtitle|sub|track)$/i.test(lbl.trim());
    rawList.forEach(item => {
      let norm = item.url;
      try {
        const parsed = new URL(item.url);
        const qLang = parsed.searchParams.get('tlang') || parsed.searchParams.get('lang') || '';
        const qKind = parsed.searchParams.get('kind') || (item.isAuto ? 'asr' : '') || (item.isForced ? 'forced' : '');
        norm = `${parsed.origin}${parsed.pathname}|${qLang}|${qKind}`;
      } catch {
        norm = item.url;
      }
      const existing = byKey.get(norm);
      if (!existing) {
        byKey.set(norm, item);
      } else if (isGenericSubLabel(existing.label) && !isGenericSubLabel(item.label)) {
        byKey.set(norm, item);
      }
    });
    const list = Array.from(byKey.values());


    if (list && list.length > 0) {
      try {
        api.runtime.sendMessage({ type: 'pageSubtitles', subtitles: list }, () => {
          if (api.runtime.lastError) {}
        });
      } catch {}
    }

    return list;
  }

  // 1. Create the Isolated Shadow DOM Host with Pure DOM Elements
  // (100% immune to YouTube Trusted Types CSP require-trusted-types-for 'script')
  function ensureHost() {
    if (hostEl && hostEl.isConnected && barContainer) return;

    if (!hostEl) {
      hostEl = document.createElement('div');
      hostEl.id = 'fm-floating-bar-host';
      hostEl.style.cssText = 'all: initial; position: fixed; top: 0; left: 0; width: 100%; height: 100%; z-index: 2147483647; pointer-events: none; overflow: hidden;';

      shadowRoot = hostEl.attachShadow({ mode: 'open' });

      // Add CSS styles via textContent (100% immune to Trusted Types CSP)
      const styleEl = document.createElement('style');
      styleEl.textContent = barStyles;
      shadowRoot.appendChild(styleEl);

      // Build DOM nodes directly via standard DOM APIs
      barContainer = document.createElement('div');
      barContainer.className = 'fm-wrap';
      barContainer.id = 'fm-wrap';

      mainBtn = document.createElement('div');
      mainBtn.className = 'fm-bar';
      mainBtn.id = 'fm-main-btn';
      mainBtn.title = t('mainBtnTitle');

      const btnAction = document.createElement('button');
      btnAction.type = 'button';
      btnAction.setAttribute('aria-label', t('downloadOptions'));
      btnAction.setAttribute('aria-expanded', 'false');
      btnAction.setAttribute('aria-controls', 'fm-menu');
      btnAction.title = t('mainBtnTitle');
      btnAction.className = 'fm-btn-action';
      btnAction.id = 'fm-btn-action';

      const logoBadge = document.createElement('div');
      logoBadge.className = 'fm-logo-badge';
      const svgLogo = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svgLogo.setAttribute('width', '14');
      svgLogo.setAttribute('height', '14');
      svgLogo.setAttribute('viewBox', '0 0 24 24');
      svgLogo.setAttribute('fill', 'none');
      const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p1.setAttribute('d', 'M12 4.2V14.6M12 14.6L7.6 10.2M12 14.6L16.4 10.2');
      p1.setAttribute('stroke', '#FFFFFF');
      p1.setAttribute('stroke-width', '2.5');
      p1.setAttribute('stroke-linecap', 'round');
      p1.setAttribute('stroke-linejoin', 'round');
      const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p2.setAttribute('d', 'M6.8 18.6H17.2');
      p2.setAttribute('stroke', '#FFFFFF');
      p2.setAttribute('stroke-width', '2.5');
      p2.setAttribute('stroke-linecap', 'round');
      svgLogo.appendChild(p1);
      svgLogo.appendChild(p2);
      logoBadge.appendChild(svgLogo);

      statusText = document.createElement('span');
      statusText.className = 'fm-title';
      statusText.id = 'fm-title';
      statusText.textContent = t('downloadVideo');
      statusText.setAttribute('role', 'status');
      statusText.setAttribute('aria-live', 'polite');

      btnAction.appendChild(logoBadge);
      btnAction.appendChild(statusText);

      const arrowBtn = document.createElement('div');
      arrowBtn.className = 'fm-arrow-btn';
      arrowBtn.id = 'fm-arrow-btn';
      arrowBtn.title = t('downloadOptions');

      const svgArrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svgArrow.setAttribute('class', 'fm-arrow');
      svgArrow.setAttribute('viewBox', '0 0 24 24');
      svgArrow.setAttribute('fill', 'none');
      svgArrow.setAttribute('stroke', 'currentColor');
      svgArrow.setAttribute('stroke-width', '2.5');
      svgArrow.setAttribute('stroke-linecap', 'round');
      svgArrow.setAttribute('stroke-linejoin', 'round');
      const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      polyline.setAttribute('points', '6 9 12 15 18 9');
      svgArrow.appendChild(polyline);
      arrowBtn.appendChild(svgArrow);

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'fm-close-btn';
      closeBtn.id = 'fm-close-btn';
      closeBtn.title = t('close');
      closeBtn.textContent = '×';
      closeBtn.setAttribute('aria-label', t('close'));

      mainBtn.appendChild(btnAction);
      barContainer.appendChild(mainBtn);

      dropdownMenu = document.createElement('div');
      dropdownMenu.className = 'fm-menu';
      dropdownMenu.id = 'fm-menu';

      mainMenuEl = document.createElement('div');
      mainMenuEl.id = 'fm-main-menu';

      function createMenuItem(id, icon, text, sub) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'fm-item';
        item.id = id;
        const ic = document.createElement('span');
        ic.className = 'fm-item-icon';
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 18 18');
        svg.setAttribute('aria-hidden', 'true');
        const shape = document.createElementNS(svg.namespaceURI || 'http://www.w3.org/2000/svg', 'path');
        shape.setAttribute('d', id === 'fm-opt-video' ? 'M2 4h10v11H2zM12 7l4-3v11l-4-3' : id === 'fm-opt-audio' ? 'M2 7v4M5 4v10M9 1v16M13 4v10M16 7v4' : 'M2 3h14v12H2zM4 8h3M10 8h4M4 11h5M12 11h2');
        svg.appendChild(shape);
        ic.appendChild(svg);
        const tx = document.createElement('span');
        tx.textContent = text;
        const sb = document.createElement('span');
        sb.className = 'fm-item-sub';
        sb.textContent = sub;
        item.appendChild(ic);
        item.appendChild(tx);
        item.appendChild(sb);
        return item;
      }

      const optVideo = createMenuItem('fm-opt-video', '🎬', t('optVideoText'), t('optVideoSub'));
      const optAudio = createMenuItem('fm-opt-audio', '🎵', t('optAudioText'), t('optAudioSub'));
      const optSubs = createMenuItem('fm-opt-subs', '💬', t('optSubsText'), t('optSubsSub'));

      const menuHeading = document.createElement('div');
      menuHeading.className = 'fm-menu-heading';
      const menuLabel = document.createElement('span');
      menuLabel.textContent = t('downloadOptions');
      menuHeading.appendChild(menuLabel);
      menuHeading.appendChild(closeBtn);
      mainMenuEl.appendChild(menuHeading);
      mainMenuEl.appendChild(optVideo);
      mainMenuEl.appendChild(optAudio);
      mainMenuEl.appendChild(optSubs);
      dropdownMenu.appendChild(mainMenuEl);

      subsPanelEl = document.createElement('div');
      subsPanelEl.className = 'fm-subs-panel';
      subsPanelEl.id = 'fm-subs-panel';
      subsPanelEl.style.display = 'none';

      const subsHeader = document.createElement('div');
      subsHeader.className = 'fm-subs-header';

      const subsBack = document.createElement('span');
      subsBack.className = 'fm-subs-back';
      subsBack.id = 'fm-subs-back';
      subsBack.textContent = t('subsBack');

      const subsTitle = document.createElement('span');
      subsTitle.className = 'fm-subs-title';
      subsTitle.textContent = t('subsTitle');

      subsHeader.appendChild(subsBack);
      subsHeader.appendChild(subsTitle);
      subsPanelEl.appendChild(subsHeader);

      subsListEl = document.createElement('div');
      subsListEl.className = 'fm-subs-list';
      subsListEl.id = 'fm-subs-list';
      subsPanelEl.appendChild(subsListEl);

      dropdownMenu.appendChild(subsPanelEl);
      applyTheme(currentAccent, currentLang, currentThemeMode);
      barContainer.appendChild(dropdownMenu);
      shadowRoot.appendChild(barContainer);

      // The compact brand mark opens choices rather than starting a download.
      function toggleOptions(e) {
        e.stopPropagation();
        barContainer.classList.toggle('fm-open');
        btnAction.setAttribute('aria-expanded', String(barContainer.classList.contains('fm-open')));
        mainMenuEl.style.display = 'block';
        subsPanelEl.style.display = 'none';
        updatePosition();
      }
      btnAction.addEventListener('click', toggleOptions);
      arrowBtn.addEventListener('click', toggleOptions);

      // 3. Main pill body click
      mainBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.target === closeBtn || closeBtn.contains(e.target)) return;
        if (e.target === arrowBtn || arrowBtn.contains(e.target)) return;
        toggleOptions(e);
      });
      barContainer.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        barContainer.classList.remove('fm-open');
        btnAction.setAttribute('aria-expanded', 'false');
        btnAction.focus();
      });
      barContainer.addEventListener('focusin', () => clearTimeout(hideTimer));
      barContainer.addEventListener('focusout', (e) => {
        if (!barContainer.contains(e.relatedTarget)) scheduleHide();
      });

      optVideo.addEventListener('click', (e) => {
        e.stopPropagation();
        barContainer.classList.remove('fm-open');
        btnAction.setAttribute('aria-expanded', 'false');
        triggerDownload('video');
      });

      optAudio.addEventListener('click', (e) => {
        e.stopPropagation();
        barContainer.classList.remove('fm-open');
        btnAction.setAttribute('aria-expanded', 'false');
        triggerDownload('audio');
      });

      optSubs.addEventListener('click', (e) => {
        e.stopPropagation();
        renderSubtitleChoices();
        mainMenuEl.style.display = 'none';
        subsPanelEl.style.display = 'flex';
      });

      subsBack.addEventListener('click', (e) => {
        e.stopPropagation();
        subsPanelEl.style.display = 'none';
        mainMenuEl.style.display = 'block';
      });

      // Event: Close / Dismiss (In-memory for current video/view only)
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        clearTimeout(hideTimer);
        isDismissedForPage = true;
        hideBar();
      });

      // Keep visible while hovering over the bar itself
      barContainer.addEventListener('mouseenter', () => {
        clearTimeout(hideTimer);
      });
      barContainer.addEventListener('mouseleave', () => {
        scheduleHide(1500);
      });
    }

    const targetParent = document.fullscreenElement || document.webkitFullscreenElement || document.body || document.documentElement;
    if (targetParent && hostEl.parentElement !== targetParent) {
      targetParent.appendChild(hostEl);
    }
  }

  async function renderSubtitleChoices() {
    if (!subsListEl) return;
    subsListEl.textContent = '';
    const loadingDiv = document.createElement('div');
    loadingDiv.style.cssText = 'padding:10px;font-size:11px;color:#94a3b8;text-align:center;';
    loadingDiv.textContent = t('searchingSubs');
    subsListEl.appendChild(loadingDiv);

    const choices = await detectSubtitleTracks();
    subsListEl.textContent = '';
    if (!choices || choices.length === 0) {
      const noSubDiv = document.createElement('div');
      noSubDiv.style.cssText = 'padding:14px 8px;font-size:11px;color:#f87171;text-align:center;line-height:1.4;';
      noSubDiv.textContent = t('noSubsFound');
      const hint = document.createElement('div');
      hint.style.cssText = 'font-size:9.5px;color:#94a3b8;margin-top:4px;';
      hint.textContent = t('subsHint');
      noSubDiv.appendChild(hint);
      subsListEl.appendChild(noSubDiv);
      return;
    }

    // Sort: Non-forced Turkish first, then forced Turkish, then English, then other non-forced, then other forced
    choices.sort((a, b) => {
      const aTr = a.code === 'tr';
      const bTr = b.code === 'tr';
      if (aTr !== bTr) return aTr ? -1 : 1;
      if (aTr && bTr) {
        if (a.isForced !== b.isForced) return a.isForced ? 1 : -1;
      }
      const aEn = a.code === 'en';
      const bEn = b.code === 'en';
      if (aEn !== bEn) return aEn ? -1 : 1;
      return (a.label || '').localeCompare(b.label || '');
    });

    choices.forEach(c => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'fm-sub-item';
      const lbl = document.createElement('span');
      lbl.textContent = c.label;
      const code = document.createElement('span');
      code.className = 'fm-sub-code';
      code.textContent = c.code;
      row.appendChild(lbl);
      row.appendChild(code);
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        barContainer.classList.remove('fm-open');
        mainMenuEl.style.display = 'block';
        subsPanelEl.style.display = 'none';
        triggerDownload('subtitles', c.code, c.url, choices);
      });
      subsListEl.appendChild(row);
    });
  }

  function findRealVideoOnPage() {
    if (currentVideo && currentVideo.isConnected && isRealDownloadableVideo(currentVideo)) {
      return currentVideo;
    }
    if (lastActiveVideo && lastActiveVideo.isConnected && isRealDownloadableVideo(lastActiveVideo)) {
      return lastActiveVideo;
    }
    const vids = Array.from(document.querySelectorAll('video')).filter(v => isRealDownloadableVideo(v));
    return vids.find(v => !v.paused && v.currentTime > 0) || vids[0] || null;
  }

  let lastReportTime = 0;
  async function reportActiveMediaToBackground() {
    try {
      const media = await resolveTargetMedia();
      if (media && media.url && !/^https?:\/\/[^/]+\/?$/i.test(media.url)) {
        if (/(persist_identity|googleads|doubleclick)/i.test(media.url)) return;
        const now = Date.now();
        if (media.url === lastReportedUrl && (now - lastReportTime < 1500)) return;
        lastReportedUrl = media.url;
        lastReportTime = now;
        api.runtime.sendMessage({ type: 'reportActiveMedia', media }, () => {
          if (api.runtime.lastError) {}
        });
      }
    } catch {}
  }

  // 2. Resolve Active Video / Stream URL
  async function resolveTargetMedia() {
    const isYouTube = /(youtube\.com|youtu\.be)/i.test(location.hostname);
    const isTwitter = /(twitter\.com|x\.com)/i.test(location.hostname);
    const isTikTok = /tiktok\.com/i.test(location.hostname);

    if (isYouTube) {
      const isTop = window.self === window.top;
      let ytUrl = location.href;
      if (!isTop) {
        const m = location.href.match(/(?:embed|v)\/([a-zA-Z0-9_-]{11})/i) || location.search.match(/[?&]v=([a-zA-Z0-9_-]{11})/i);
        if (m) ytUrl = `https://www.youtube.com/watch?v=${m[1]}`;
        else return null;
      } else {
        const m = location.href.match(/(?:v=|\/shorts\/)([a-zA-Z0-9_-]{11})/i);
        if (m) ytUrl = `https://www.youtube.com/watch?v=${m[1]}`;
        else {
          const v = findRealVideoOnPage();
          if (!v) return null;
        }
      }
      const ytTitleEl = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1 yt-formatted-string, h1.title');
      let cleanTitle = (ytTitleEl ? ytTitleEl.textContent : '') || document.title || 'YouTube Video';
      cleanTitle = cleanTitle.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/i, '').trim();
      cleanTitle = cleanTitle.replace(/^(?:youtube\s*(?:video\s*player|frame)?|iframe)\s*[-–|•]?\s*/i, '').trim();
      if (!cleanTitle || cleanTitle.toLowerCase() === 'youtube') cleanTitle = 'YouTube Video';
      const ytMeta = extractYouTubeMetadata();
      return {
        url: ytUrl,
        name: cleanTitle,
        kind: 'video',
        referer: ytUrl,
        videoQualities: ytMeta?.videoQualities || [],
        audioTracks: ytMeta?.audioTracks || [],
        subtitles: ytMeta?.subtitles || []
      };
    }

    const videoToUse = findRealVideoOnPage();

    if (isTwitter) {
      if (location.pathname.includes('/status/')) {
        return { url: location.href.split('?')[0], name: document.title, kind: 'video', referer: location.href };
      }
      const a = videoToUse?.closest('article')?.querySelector('a[href*="/status/"]') || document.querySelector('article a[href*="/status/"]');
      if (a && a.href) {
        return { url: a.href.split('?')[0], name: document.title, kind: 'video', referer: location.href };
      }
    }

    if (isTikTok) {
      if (location.pathname.includes('/video/')) {
        return { url: location.href.split('?')[0], name: document.title, kind: 'video', referer: location.href };
      }
      const a = videoToUse?.closest('[data-e2e*="feed-item"], article, div')?.querySelector('a[href*="/video/"]') || document.querySelector('a[href*="/video/"]');
      if (a && a.href) {
        return { url: a.href.split('?')[0], name: document.title, kind: 'video', referer: location.href };
      }
    }

    // 1. Query background.js first for sniffed direct media stream (picks HIGHEST quality 4K/1080p and subtitles!)
    try {
      const bgData = await new Promise((res) => {
        api.runtime.sendMessage({ type: 'getBestMedia' }, (r) => res(api.runtime.lastError ? null : r));
      });
      if (bgData?.best?.url) {
        const isEmbedFrame = window.self !== window.top;
        return {
          url: bgData.best.url,
          name: bgData.best.name || document.title || 'video',
          kind: bgData.best.kind || 'video',
          referer: isEmbedFrame ? location.href : (bgData.best.initiator || location.href),
          subtitles: bgData.subtitles || [],
          videoQualities: bgData.best.videoQualities || [],
          audioTracks: bgData.best.audioTracks || []
        };
      }
    } catch {}

    // 2. Direct HTML5 video / HLS stream fallback
    if (videoToUse) {
      let src = videoToUse.currentSrc || videoToUse.src;
      if (!src) {
        const source = videoToUse.querySelector('source');
        if (source) src = source.src || source.getAttribute('src');
      }

      if (src && /^https?:/i.test(src) && !src.startsWith('blob:')) {
        return {
          url: src,
          name: document.title || 'video',
          kind: /\.m3u8(\?|$)/i.test(src) ? 'hls' : 'video',
          referer: location.href,
          subtitles: await detectSubtitleTracks()
        };
      }
    }

    return null;
  }

  // 3. Dispatch Download to Desktop App
  async function triggerDownload(format, subLang, subUrl, allSubs) {
    const isYouTube = /(youtube\.com|youtu\.be)/i.test(location.hostname);
    const subsList = allSubs || [];
    const chosenSubUrl = subUrl || (subsList.find(s => s.code === subLang || s.lang === subLang)?.url) || '';

    // Safety: prevent downloading video when user asked for subtitles only and none exist
    if (format === 'subtitles' && !chosenSubUrl && !isYouTube) {
      mainBtn.classList.remove('fm-success');
      statusText.textContent = t('noSubsAlert');
      setTimeout(() => {
        statusText.textContent = t('downloadVideo');
      }, 2000);
      return;
    }

    const detectedSubs = await detectSubtitleTracks();
    const media = await resolveTargetMedia();
    if (!media || !media.url) return;

    // Show visual feedback
    mainBtn.classList.add('fm-success');
    statusText.textContent = format === 'subtitles' ? 'Altyazı Alınıyor! ✓' : 'Gönderildi! ✓';

    // Prefer richly-labeled tracks (page_hook / DOM) before raw network-sniffed entries
    const mergedSubs = [...detectedSubs, ...subsList, ...(media.subtitles || [])];
    const finalSubList = [];
    const seenSubKeys = new Set();
    mergedSubs.forEach(s => {
      const k = s.url || (s.code + '_' + s.label);
      if (!seenSubKeys.has(k)) {
        seenSubKeys.add(k);
        finalSubList.push(s);
      }
    });

    function selectBestSub(list, targetLang) {
      if (!list || !list.length) return '';
      const req = targetLang || 'tr';

      // 1. Non-forced requested language
      const nonForcedMatch = list.find(s => (s.code === req || s.lang === req) && !s.isForced && !/forced|zorunlu/i.test(s.url || ''));
      if (nonForcedMatch?.url) return nonForcedMatch.url;

      // 2. Non-forced Turkish
      const nonForcedTr = list.find(s => (s.code === 'tr' || s.lang === 'tr') && !s.isForced && !/forced|zorunlu/i.test(s.url || ''));
      if (nonForcedTr?.url) return nonForcedTr.url;

      // 3. Forced requested language
      const forcedMatch = list.find(s => s.code === req || s.lang === req);
      if (forcedMatch?.url) return forcedMatch.url;

      // 4. Forced Turkish
      const forcedTr = list.find(s => s.code === 'tr' || s.lang === 'tr');
      if (forcedTr?.url) return forcedTr.url;

      // If requested was Turkish, NEVER fall back to Portuguese/French/Spanish
      if (req === 'tr') return '';

      return list[0]?.url || '';
    }

    const finalSubUrl = chosenSubUrl || selectBestSub(finalSubList, subLang);

    try {
      api.runtime.sendMessage({
        type: 'download',
        url: media.url,
        filename: media.name || '',
        referer: media.referer || location.href,
        kind: 'video',
        format: format,
        subtitlesOnly: format === 'subtitles',
        subtitleLangs: subLang || 'tr,en',
        writeSubtitles: format === 'video',
        subtitleUrl: finalSubUrl,
        subtitles: finalSubList,
        videoQualities: (media.videoQualities && media.videoQualities.length > 0)
          ? media.videoQualities
          : Array.from(hookedQualities.values()).sort((a, b) => b.height - a.height),
        audioTracks: (media.audioTracks && media.audioTracks.length > 0)
          ? media.audioTracks
          : Array.from(hookedAudioTracks.values()),
      }, (res) => {
        // Reset after 1.8 seconds
        setTimeout(() => {
          mainBtn.classList.remove('fm-success');
          statusText.textContent = t('downloadVideo');
          scheduleHide(1000);
        }, 1800);
      });
    } catch (err) {
      setTimeout(() => {
        mainBtn.classList.remove('fm-success');
        statusText.textContent = t('downloadVideo');
      }, 1800);
    }
  }

  const IS_SOCIAL_SITE = /(^|\.)(youtube\.com|youtu\.be|twitter\.com|x\.com|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|twitch\.tv|reddit\.com|vimeo\.com|dailymotion\.com|kick\.com|bilibili\.com)$/i.test(location.hostname);

  function isStreamingEmbedIframe(f) {
    if (!f || f.tagName !== 'IFRAME') return false;
    const src = (f.src || f.getAttribute('src') || f.getAttribute('data-src') || '').toLowerCase();
    if (!src || src === 'about:blank' || src.startsWith('javascript:')) return false;
    return /(vidmoly|rapidvid|rapidrame|streamtape|dood|filemoon|vidspeed|supervideo|upstream|mixdrop|streamwish|voe\.sx|sibnet|ok\.ru\/videoembed|vk\.com\/video_ext|player\.vimeo\.com|dailymotion\.com\/embed|youtube\.com\/embed|youtube-nocookie\.com\/embed|twitch\.tv\/\?channel|rumble\.com\/embed)/i.test(src);
  }

  function isRealDownloadableVideo(el) {
    if (!el || !el.isConnected) return false;
    if (el.tagName === 'IFRAME') return isStreamingEmbedIframe(el);
    if (el.tagName !== 'VIDEO') return false;

    // 1. Ignore decorative / hidden / presentation elements
    if (el.getAttribute('aria-hidden') === 'true' || el.getAttribute('role') === 'presentation') return false;

    // 2. Ignore YouTube homepage thumbnail hover previews (only show on actual watch/shorts player)
    if (/(youtube\.com|youtu\.be)/i.test(location.hostname)) {
      if (!location.pathname.startsWith('/watch') && !location.pathname.startsWith('/shorts/') && !location.pathname.startsWith('/embed/')) {
        return false;
      }
      if (el.closest && el.closest('ytd-video-preview, #video-preview, ytd-inline-preview-player, ytd-thumbnail-overlay-loading-preview-renderer')) {
        return false;
      }
    }

    // 3. Check video source URL for UI animation / splash / loader keywords or data: URIs
    const src = (el.currentSrc || el.src || el.querySelector('source')?.src || '').toLowerCase();
    if (src.startsWith('data:') || src.startsWith('chrome-extension:') || src.startsWith('moz-extension:')) return false;
    if (/(splash|loader|loading|spinner|intro[-_]?anim|hero[-_]?bg|bg[-_]?video|background[-_]?video|lottie|onboarding|welcome[-_]?anim|empty[-_]?state)/i.test(src)) {
      return false;
    }

    const insideKnownPlayer = !!(el.closest && el.closest('.html5-video-player, #movie_player, ytd-player, .jwplayer, .video-js, .plyr, .flowplayer, .artplayer, .dplayer'));

    // 4. Ignore empty <video> tags that have no media source and aren't in a known player
    if (!src && !insideKnownPlayer && el.readyState === 0) return false;

    // 5. Ignore short (< 6 sec) control-less splash/UI animations
    if (!el.controls && !insideKnownPlayer && el.duration > 0 && el.duration < 6) {
      return false;
    }

    // 6. On non-social websites, ignore muted looping background/UI animations without controls
    if (!IS_SOCIAL_SITE && !insideKnownPlayer && !el.controls) {
      const isMuted = el.muted || el.defaultMuted || el.hasAttribute('muted');
      const isLoop = el.loop || el.hasAttribute('loop');
      if (isMuted && isLoop) return false;
    }

    return true;
  }

  // Find player container for YouTube, VideoJS, JWPlayer, etc.
  function getPlayerContainer(v) {
    if (!v || !v.closest) return v ? (v.parentElement || v) : null;
    return v.closest([
      '.html5-video-player',
      '#movie_player',
      'ytd-player',
      '#player',
      '.jwplayer',
      '.video-js',
      '.plyr',
      '[class*="player"]',
      '[id*="player"]',
      '[data-player]'
    ].join(',')) || v;
  }

  // 4. Smooth Positioning Logic
  function updatePosition() {
    if (!currentVideo || !currentVideo.isConnected || !hostEl || !barContainer) {
      hideBar();
      return false;
    }

    const vRect = currentVideo.getBoundingClientRect();
    const player = getPlayerContainer(currentVideo);
    const pRect = (player && player !== currentVideo && player.isConnected) ? player.getBoundingClientRect() : null;
    const rect = (pRect && pRect.width >= MIN_WIDTH && pRect.height >= MIN_HEIGHT) ? pRect : vRect;

    if (rect.width < MIN_WIDTH || rect.height < MIN_HEIGHT) {
      hideBar();
      return false;
    }

    // Require enough of the video to actually be inside the viewport and anchor strictly to its corner
    const visibleTop = Math.max(0, rect.top);
    const visibleBottom = Math.min(window.innerHeight, rect.bottom);
    const visibleH = visibleBottom - visibleTop;
    const visibleLeft = Math.max(0, rect.left);
    const visibleRight = Math.min(window.innerWidth, rect.right);
    const visibleW = visibleRight - visibleLeft;

    const topPos = rect.top + 12;
    const leftPos = rect.right - 12;

    if (
      visibleH < Math.min(90, rect.height * 0.35) ||
      visibleW < Math.min(120, rect.width * 0.4) ||
      topPos < 6 ||
      topPos > window.innerHeight - 44 ||
      leftPos < 44 ||
      leftPos > window.innerWidth + 6
    ) {
      hideBar();
      return false;
    }

    barContainer.style.top = `${topPos}px`;
    barContainer.style.left = `${leftPos}px`;
    return true;
  }

  function showBarFor(video) {
    if (!video || isDismissedForPage || isPageDismissed()) return;
    if (!isRealDownloadableVideo(video)) return;

    const vRect = video.getBoundingClientRect();
    const player = getPlayerContainer(video);
    const pRect = (player && player !== video && player.isConnected) ? player.getBoundingClientRect() : null;
    const activeRect = (pRect && pRect.width >= MIN_WIDTH && pRect.height >= MIN_HEIGHT) ? pRect : vRect;

    if (activeRect.width < MIN_WIDTH || activeRect.height < MIN_HEIGHT) return;

    ensureHost();
    if (!hostEl || !barContainer) return;

    currentVideo = video;
    lastActiveVideo = video;
    clearTimeout(hideTimer);
    reportActiveMediaToBackground();

    // Attach to fullscreen element if playing fullscreen
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    const targetParent = fsEl || document.body || document.documentElement;
    if (targetParent && hostEl.parentElement !== targetParent) {
      targetParent.appendChild(hostEl);
    }

    if (updatePosition()) {
      barContainer.classList.add('fm-visible');
    }
  }

  function hideBar() {
    if (barContainer) {
      barContainer.classList.remove('fm-visible');
      barContainer.classList.remove('fm-open');
    }
    shadowRoot?.getElementById('fm-btn-action')?.setAttribute('aria-expanded', 'false');
    currentVideo = null;
  }

  function scheduleHide(ms = 1800) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideBar, ms);
  }

  // 5. Video Element & Player Listeners
  function attachVideoEvents(v) {
    if (v.__fmWatched) return;
    v.__fmWatched = true;

    const onHover = () => {
      if (isDismissedForPage || isPageDismissed()) return;
      showBarFor(v);
    };

    v.addEventListener('mouseenter', onHover, { passive: true });
    v.addEventListener('mousemove', onHover, { passive: true });

    // IDM-style auto show on video start or load
    v.addEventListener('play', () => {
      if (isDismissedForPage || isPageDismissed()) return;
      lastActiveVideo = v;
      showBarFor(v);
      scheduleHide(4500);
      reportActiveMediaToBackground();
    }, { passive: true });

    v.addEventListener('playing', () => {
      if (isDismissedForPage || isPageDismissed()) return;
      showBarFor(v);
      scheduleHide(4500);
    }, { passive: true });

    v.addEventListener('loadedmetadata', () => {
      if (isDismissedForPage || isPageDismissed()) return;
      showBarFor(v);
      scheduleHide(4000);
      detectSubtitleTracks().catch?.(() => {});
    }, { passive: true });

    const player = getPlayerContainer(v);
    if (player && player !== v && !player.__fmWatched) {
      player.__fmWatched = true;
      player.addEventListener('mouseenter', () => {
        if (isDismissedForPage || isPageDismissed()) return;
        const activeV = (v && v.isConnected && v.getBoundingClientRect().width >= MIN_WIDTH) ? v : (player.querySelector('video') || document.querySelector('video'));
        if (activeV) showBarFor(activeV);
      }, { passive: true });
      player.addEventListener('mousemove', () => {
        if (isDismissedForPage || isPageDismissed()) return;
        const activeV = (v && v.isConnected && v.getBoundingClientRect().width >= MIN_WIDTH) ? v : (player.querySelector('video') || document.querySelector('video'));
        if (activeV) showBarFor(activeV);
      }, { passive: true });
    }
  }

  function scanAllVideos() {
    if (isDismissedForPage || isPageDismissed()) return;
    const videos = document.querySelectorAll('video');
    videos.forEach(attachVideoEvents);
  }

  // 6. Global Observers and Lifecycle
  scanAllVideos();

  // Initial trigger for video already present / playing on page load
  setTimeout(() => {
    if (isDismissedForPage || isPageDismissed()) return;
    scanAllVideos();
    detectSubtitleTracks().catch?.(() => {});
    const activeVideo = Array.from(document.querySelectorAll('video')).find(v => {
      if (!isRealDownloadableVideo(v)) return false;
      const r = v.getBoundingClientRect();
      return r.width >= MIN_WIDTH && r.height >= MIN_HEIGHT;
    });
    if (activeVideo) {
      showBarFor(activeVideo);
      scheduleHide(4500);
    }
    reportActiveMediaToBackground();
  }, 400);

  setTimeout(() => {
    detectSubtitleTracks().catch?.(() => {});
    reportActiveMediaToBackground();
  }, 2000);

  window.addEventListener('yt-navigate-finish', () => setTimeout(reportActiveMediaToBackground, 400), { passive: true });
  window.addEventListener('popstate', () => setTimeout(reportActiveMediaToBackground, 400), { passive: true });

  // Fail-safe global capture mousemove: detect cursor over any video or player element even with complex overlays
  let lastMouseMoveTime = 0;
  window.addEventListener('mousemove', (e) => {
    if (isDismissedForPage || isPageDismissed()) return;
    const now = Date.now();
    if (now - lastMouseMoveTime < 40) return; // 40ms responsive throttle
    lastMouseMoveTime = now;

    // Don't auto-hide or re-target while dropdown menu is open
    if (barContainer && barContainer.classList.contains('fm-open')) return;

    // If mouse is hovering over the bar itself, keep it alive
    if (barContainer && barContainer.classList.contains('fm-visible')) {
      const bRect = barContainer.getBoundingClientRect();
      if (bRect.width > 0 &&
          e.clientX >= (bRect.left - 8) && e.clientX <= (bRect.right + 8) &&
          e.clientY >= (bRect.top - 8) && e.clientY <= (bRect.bottom + 8)) {
        clearTimeout(hideTimer);
        return;
      }
    }

    const videos = document.querySelectorAll('video');
    let matchedVideo = null;
    for (let i = 0; i < videos.length; i++) {
      const v = videos[i];
      if (!isRealDownloadableVideo(v)) continue;
      const vRect = v.getBoundingClientRect();
      const player = getPlayerContainer(v);
      const pRect = (player && player !== v && player.isConnected) ? player.getBoundingClientRect() : null;

      const inV = vRect.width >= MIN_WIDTH && vRect.height >= MIN_HEIGHT &&
                  e.clientX >= vRect.left && e.clientX <= vRect.right &&
                  e.clientY >= vRect.top && e.clientY <= vRect.bottom;

      const inP = pRect && pRect.width >= MIN_WIDTH && pRect.height >= MIN_HEIGHT &&
                  e.clientX >= pRect.left && e.clientX <= pRect.right &&
                  e.clientY >= pRect.top && e.clientY <= pRect.bottom;

      if (inV || inP) {
        matchedVideo = v;
        break;
      }
    }

    if (matchedVideo) {
      showBarFor(matchedVideo);
      return;
    }

    // Check iframes ONLY for known foreign movie / video streaming embeds
    const iframes = document.querySelectorAll('iframe');
    for (let i = 0; i < iframes.length; i++) {
      const f = iframes[i];
      if (!isStreamingEmbedIframe(f)) continue;
      const fRect = f.getBoundingClientRect();
      if (fRect.width >= MIN_WIDTH && fRect.height >= MIN_HEIGHT) {
        if (e.clientX >= fRect.left && e.clientX <= fRect.right &&
            e.clientY >= fRect.top && e.clientY <= fRect.bottom) {
          showBarFor(f);
          return;
        }
      }
    }

    // If mouse moved outside all videos and bar, schedule hide smoothly
    if (barContainer && barContainer.classList.contains('fm-visible')) {
      scheduleHide(700);
    }
  }, { capture: true, passive: true });

  // YouTube SPA Navigation Listener
  window.addEventListener('yt-navigate-finish', () => {
    isDismissedForPage = false;
    lastTrackedUrl = location.href;
    setTimeout(() => {
      scanAllVideos();
      const v = document.querySelector('video');
      if (v) {
        showBarFor(v);
        scheduleHide(4500);
      }
    }, 600);
  });

  // MutationObserver for SPA / dynamic videos (YouTube, TikTok, stream players)
  const observer = new MutationObserver(() => {
    if (location.href !== lastTrackedUrl) {
      lastTrackedUrl = location.href;
      isDismissedForPage = false;
      setTimeout(reportActiveMediaToBackground, 400);
    }
    if (currentVideo && !currentVideo.isConnected) {
      hideBar();
    }
    scanAllVideos();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  // Update position on scroll / resize
  window.addEventListener('scroll', () => {
    if (currentVideo) {
      cancelAnimationFrame(updatePositionRaf);
      updatePositionRaf = requestAnimationFrame(updatePosition);
    } else if (barContainer && barContainer.classList.contains('fm-visible')) {
      hideBar();
    }
  }, { capture: true, passive: true });

  window.addEventListener('resize', () => {
    if (currentVideo) updatePosition();
  }, { passive: true });

  document.addEventListener('fullscreenchange', () => {
    setTimeout(updatePosition, 100);
  });

  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type === 'detectSubtitles') {
      detectSubtitleTracks().then((subs) => {
        sendResponse({ subtitles: subs || [], ok: true });
      }).catch(() => {
        sendResponse({ subtitles: [], ok: false });
      });
      return true;
    }
    if (msg?.type === 'getActiveMedia') {
      const isTop = window.self === window.top;
      const isYouTube = /(youtube\.com|youtu\.be)/i.test(location.hostname);

      if (!isTop && isYouTube) {
        return false;
      }
      const hasRealVideo = !!findRealVideoOnPage();
      if (!isTop && !hasRealVideo) {
        return false;
      }

      resolveTargetMedia().then((media) => {
        sendResponse(media || {});
      }).catch(() => {
        sendResponse({});
      });
      return true;
    }
  });
})();
