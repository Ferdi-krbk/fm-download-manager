// FM Download Manager — Main-World Passive Subtitle & Track Discovery Hook
// Runs in page MAIN world at document_start so dynamic player API/JSON/HLS caption tracks
// (JWPlayer, Video.js, Plyr, Artplayer, HLS.js, custom players) are discovered with real language labels.
(() => {
  'use strict';
  if (window.__fmPageHookInstalled) return;
  window.__fmPageHookInstalled = true;

  const MAX_INSPECT_BYTES = 512 * 1024;
  const CAPTION_LANG_RE = /\b(turkish|türkçe|turkce|english|ingilizce|french|français|spanish|español|portuguese|português|german|deutsch|italian|italiano|russian|arabic|japanese|korean|chinese|dutch|polish|swedish|greek|persian|hindi|indonesian|vietnamese|thai|ukrainian|romanian|czech|hungarian|forced|captions|subtitles|subtitle|altyaz[ıi])\b/i;
  const SKIP_EXT_RE = /\.(?:mp4|m4v|mkv|webm|ts|m4s|m4a|mp3|aac|jpg|jpeg|png|webp|gif|svg|woff2?|ttf|css|js)(?:$|[?#])/i;

  function resolveUrl(raw, base) {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('javascript:')) return '';
    try {
      const u = new URL(trimmed, base || location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.href;
    } catch {
      return '';
    }
  }

  function emit(tracks, audioTracks, videoQualities) {
    if ((!tracks || tracks.length === 0) && (!audioTracks || audioTracks.length === 0) && (!videoQualities || videoQualities.length === 0)) return;
    try {
      window.postMessage({
        __fmSubHook: true,
        tracks: tracks || [],
        audioTracks: audioTracks || [],
        videoQualities: videoQualities || [],
      }, '*');
    } catch {}
  }

  function extractFromHls(text, baseUrl) {
    const subs = [];
    const audioTracks = [];
    const videoQualities = [];
    const seenH = new Set();
    const seenAudio = new Set();
    const lines = text.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.startsWith('#EXT-X-STREAM-INF:')) {
        const m = line.match(/RESOLUTION=(\d+)x(\d+)/i);
        if (m) {
          const w = parseInt(m[1], 10);
          const rawH = parseInt(m[2], 10);
          const shortSide = w > 0 && rawH > 0 ? Math.min(w, rawH) : rawH;
          const h = shortSide >= 2100 ? 2160 : shortSide >= 1400 ? 1440 : shortSide >= 1000 ? 1080 : shortSide >= 680 ? 720 : shortSide >= 440 ? 480 : shortSide >= 340 ? 360 : shortSide;
          if (h && !seenH.has(h)) {
            seenH.add(h);
            videoQualities.push({ height: h, label: `${h}p` });
          }
        }
      } else if (line.startsWith('#EXT-X-MEDIA:') && /TYPE=AUDIO/i.test(line)) {
        const groupM = line.match(/GROUP-ID="([^"]+)"/i);
        const nameM = line.match(/NAME="([^"]+)"/i);
        const langM = line.match(/LANGUAGE="([^"]+)"/i);
        const uriM = line.match(/URI="([^"]+)"/i);
        const defM = line.match(/DEFAULT=(YES|NO)/i);
        const groupId = (groupM ? groupM[1] : '').trim();
        const name = (nameM ? nameM[1] : '').trim();
        const lang = (langM ? langM[1] : '').trim();
        const uri = (uriM ? uriM[1] : '').trim();
        const isDef = !!(defM && defM[1].toUpperCase() === 'YES');
        const key = `${groupId}|${name}|${lang}|${uri}`.toLowerCase();
        if (seenAudio.has(key)) continue;
        seenAudio.add(key);

        const isTr = /turk|türk|dublaj/i.test(name) || /^tr/i.test(lang) || /(?:^|[-_./])(tr|tur|turkish|dublaj)(?:[-_./]|$)/i.test(uri);
        const isEn = /eng|ingiliz|orig|orijinal/i.test(name) || /^en/i.test(lang) || /(?:^|[-_./])(en|eng|english|orig|original)(?:[-_./]|$)/i.test(uri);
        const normLang = lang || (isTr ? 'tr' : (isEn ? 'en' : ''));
        const label = isTr
          ? 'Türkçe Dublaj'
          : isEn
            ? 'Orijinal Ses (İngilizce)'
            : (name || lang || `Ses ${audioTracks.length + 1}`);
        // Standard yt-dlp HLS audio format_id is "{GROUP-ID}-{NAME_WITH_UNDERSCORES}"
        const hlsFormatId = groupId && name
          ? `${groupId}-${name.replace(/\s+/g, '_')}`
          : '';
        const trackId = name || normLang || `audio_${audioTracks.length + 1}`;
        audioTracks.push({ trackId, label, lang: normLang, formatId: hlsFormatId || undefined, isDefault: isDef });
      } else if (line.startsWith('#EXT-X-MEDIA:') && /TYPE=SUBTITLES/i.test(line)) {
        const nameM = line.match(/NAME="([^"]+)"/i);
        const langM = line.match(/LANGUAGE="([^"]+)"/i);
        const uriM = line.match(/URI="([^"]+)"/i);
        const uri = resolveUrl(uriM ? uriM[1] : '', baseUrl);
        if (!uri) continue;
        subs.push({
          url: uri,
          lang: (langM ? langM[1] : '').trim(),
          label: (nameM ? nameM[1] : (langM ? langM[1] : '')).trim(),
        });
      }
    }
    videoQualities.sort((a, b) => b.height - a.height);
    return { subs, audioTracks, videoQualities };
  }

  function scanJsonValue(node, baseUrl, out, depth, inCaptionBranch) {
    if (!node || depth > 7 || out.length >= 60) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && i < 80; i++) {
        scanJsonValue(node[i], baseUrl, out, depth + 1, inCaptionBranch);
      }
      return;
    }
    if (typeof node !== 'object') return;

    const kindVal = String(node.kind || node.type || '').toLowerCase();
    const isCaptionObj =
      inCaptionBranch ||
      kindVal === 'captions' ||
      kindVal === 'subtitles' ||
      kindVal === 'subtitle' ||
      kindVal === 'text';

    const rawUrl = node.file || node.src || node.url || node.uri || node.vtt || node.srt || node.href;
    const rawLabel = node.label || node.name || node.title || node.language_name || node.langName || node.language || node.srclang || node.lang || node.code;
    const rawLang = node.srclang || node.lang || node.language || node.code || node.iso || '';

    if (typeof rawUrl === 'string' && rawUrl.length > 4 && !SKIP_EXT_RE.test(rawUrl)) {
      const labelStr = typeof rawLabel === 'string' ? rawLabel.trim() : '';
      const langStr = typeof rawLang === 'string' ? rawLang.trim() : '';
      const hasSubExt = /\.(?:vtt|srt|ass|ttml|dfxp|sub)(?:$|[?#])/i.test(rawUrl);
      const hasSubHint = isCaptionObj || hasSubExt || CAPTION_LANG_RE.test(labelStr) || /sub|caption|vtt|srt|altyaz/i.test(rawUrl);
      if (hasSubHint && (labelStr || langStr || hasSubExt)) {
        const resolved = resolveUrl(rawUrl, baseUrl);
        if (resolved) {
          out.push({ url: resolved, lang: langStr, label: labelStr || langStr });
        }
      }
    }

    for (const key of Object.keys(node)) {
      const child = node[key];
      if (!child || typeof child !== 'object') continue;
      const keyIsCaption = /sub|caption|track|texttrack|altyaz/i.test(key);
      scanJsonValue(child, baseUrl, out, depth + 1, inCaptionBranch || keyIsCaption);
    }
  }

  function inspectText(text, url) {
    if (!text || text.length > MAX_INSPECT_BYTES) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    // 1. HLS manifest with subtitle, audio (dub/original), or quality tracks
    if (trimmed.startsWith('#EXTM3U') && (trimmed.includes('TYPE=SUBTITLES') || trimmed.includes('TYPE=AUDIO') || trimmed.includes('#EXT-X-STREAM-INF'))) {
      const hls = extractFromHls(trimmed, url);
      if (hls.subs.length || hls.audioTracks.length || hls.videoQualities.length) {
        emit(hls.subs, hls.audioTracks, hls.videoQualities);
      }
      return;
    }

    // 2. JSON response containing tracks / subtitles / captions
    if ((trimmed.startsWith('{') || trimmed.startsWith('[')) &&
        /sub|caption|track|vtt|srt|turkish|english|french|spanish|portuguese|altyaz/i.test(trimmed)) {
      try {
        const parsed = JSON.parse(trimmed);
        const found = [];
        scanJsonValue(parsed, url, found, 0, false);
        if (found.length) emit(found);
        return;
      } catch {}
    }

    // 3. Inline JS / PlayerJS string format: "[Turkish]https://...,[English]https://..."
    if (/\[[^\]]{2,30}\]https?:\/\//i.test(trimmed)) {
      const found = [];
      const re = /\[([^\]]{2,30})\](https?:\/\/[^\s,"'<>]+)/gi;
      let m;
      while ((m = re.exec(trimmed)) !== null) {
        const lbl = m[1].trim();
        const u = resolveUrl(m[2], url);
        if (u && !SKIP_EXT_RE.test(u) && (CAPTION_LANG_RE.test(lbl) || /\.(?:vtt|srt|ass)(?:$|[?#])/i.test(u))) {
          found.push({ url: u, lang: '', label: lbl });
        }
      }
      if (found.length) emit(found);
    }
  }

  // Passive fetch hook
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (...args) {
      const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
      const promise = origFetch.apply(this, args);
      if (!SKIP_EXT_RE.test(reqUrl)) {
        promise.then((res) => {
          try {
            if (!res || !res.ok) return;
            const ct = (res.headers?.get('content-type') || '').toLowerCase();
            if (!ct || /(json|text|mpegurl|javascript|xml|plain)/i.test(ct)) {
              const cl = parseInt(res.headers?.get('content-length') || '0', 10);
              if (cl > MAX_INSPECT_BYTES) return;
              res.clone().text().then((txt) => inspectText(txt, res.url || reqUrl)).catch(() => {});
            }
          } catch {}
        }).catch(() => {});
      }
      return promise;
    };
  }

  // Passive XHR hook
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__fmUrl = typeof url === 'string' ? url : '';
    return origOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    try {
      const reqUrl = this.__fmUrl || '';
      if (!SKIP_EXT_RE.test(reqUrl)) {
        this.addEventListener('load', function () {
          try {
            if (this.status < 200 || this.status >= 300) return;
            if (this.responseType && this.responseType !== '' && this.responseType !== 'text') return;
            const txt = typeof this.responseText === 'string' ? this.responseText : '';
            if (txt) inspectText(txt, this.responseURL || reqUrl);
          } catch {}
        });
      }
    } catch {}
    return origSend.apply(this, args);
  };

  // Also inspect live JWPlayer / Video.js instances if present after player initializes
  function pollLivePlayers() {
    const found = [];
    try {
      if (typeof window.jwplayer === 'function') {
        const p = window.jwplayer();
        const cfg = p?.getConfig?.();
        const pl = p?.getPlaylistItem?.();
        const tracks = [...(pl?.tracks || []), ...(cfg?.tracks || [])];
        for (const t of tracks) {
          if (!t) continue;
          const kind = String(t.kind || '').toLowerCase();
          if (kind && kind !== 'captions' && kind !== 'subtitles') continue;
          const u = resolveUrl(t.file || t.src, location.href);
          if (u) found.push({ url: u, lang: t.lang || '', label: t.label || t.lang || '' });
        }
      }
    } catch {}
    try {
      if (window.videojs && typeof window.videojs.getAllPlayers === 'function') {
        for (const p of window.videojs.getAllPlayers()) {
          const tracks = p?.remoteTextTracks?.() || [];
          for (let i = 0; i < tracks.length; i++) {
            const t = tracks[i];
            const u = resolveUrl(t?.src, location.href);
            if (u) found.push({ url: u, lang: t.language || '', label: t.label || t.language || '' });
          }
        }
      }
    } catch {}
    if (found.length) emit(found);
  }

  setTimeout(pollLivePlayers, 1500);
  setTimeout(pollLivePlayers, 4000);
})();
