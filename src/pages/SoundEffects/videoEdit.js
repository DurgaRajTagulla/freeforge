import { activeCaptionAt } from './captions';

export const MIN_VIDEO_CLIP = 0.1;

function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }

export const ASPECT_PRESETS = [
  { id: 'original', label: 'Original', hint: 'Keep the source ratio', w: 0, h: 0 },
  { id: '16:9', label: '16:9', hint: 'YouTube / landscape', w: 1280, h: 720 },
  { id: '9:16', label: '9:16', hint: 'Shorts / Reels / TikTok', w: 720, h: 1280 },
  { id: '1:1', label: '1:1', hint: 'Square feed post', w: 720, h: 720 },
  { id: '4:5', label: '4:5', hint: 'Instagram portrait', w: 720, h: 900 },
];

export function aspectPreset(id) {
  return ASPECT_PRESETS.find(p => p.id === id) || ASPECT_PRESETS[0];
}

export const TIMELINE_LIMITS = [
  { id: 'none', label: 'No limit', hint: 'Allow the full length', seconds: 0 },
  { id: '15', label: '15s', hint: 'Stories / quick teaser', seconds: 15 },
  { id: '30', label: '30s', hint: 'Short posts / teaser', seconds: 30 },
  { id: '60', label: '60s', hint: 'YouTube Shorts / Instagram Reels', seconds: 60 },
  { id: '90', label: '90s', hint: 'Reels / TikTok', seconds: 90 },
  { id: '180', label: '3 min', hint: 'Longer Shorts / Reels', seconds: 180 },
  { id: 'custom', label: 'Custom', hint: 'Your own limit in seconds', seconds: 0 },
];

export function timelineLimitPreset(id) {
  return TIMELINE_LIMITS.find(p => p.id === id) || TIMELINE_LIMITS[0];
}

export function computeOutputDims(aspect, baseAsset) {
  const preset = aspectPreset(aspect);
  if (preset.w && preset.h) return { w: preset.w, h: preset.h };
  const srcW = Math.max(2, Math.round(baseAsset?.width || 1280));
  const srcH = Math.max(2, Math.round(baseAsset?.height || 720));
  const scale = Math.min(1, 1920 / Math.max(srcW, srcH));
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  return { w: even(srcW * scale), h: even(srcH * scale) };
}

export function totalVideoDuration(clips) {
  return (clips || []).reduce((sum, c) => sum + (Number.isFinite(c.duration) ? c.duration : 0), 0);
}

export function videoClipStarts(clips) {
  const starts = [];
  let acc = 0;
  for (const c of clips || []) {
    starts.push(acc);
    acc += c.duration || 0;
  }
  return starts;
}

export function locateVideoClip(clips, t) {
  const list = clips || [];
  if (!list.length) return null;
  let start = 0;
  const time = Math.max(0, t);
  for (let i = 0; i < list.length; i++) {
    const clip = list[i];
    const end = start + clip.duration;
    if (time < end - 1e-6 || i === list.length - 1) {
      const local = Math.min(clip.duration, Math.max(0, time - start));
      return { index: i, clip, start, local };
    }
    start = end;
  }
  return null;
}

export function clipSourceTime(clip, local) {
  const speed = Math.min(4, Math.max(0.25, Number(clip?.speed || 1)));
  const maxLocal = Math.max(0, clip.duration - 0.02);
  const safeLocal = Math.min(maxLocal, Math.max(0, local));
  const maxSource = Number.isFinite(clip.assetDuration) ? clip.assetDuration : Infinity;
  return Math.min(maxSource, clip.in + safeLocal * speed);
}

/* Returns where new clips should land when inserted at timeline time t. */
export function insertionAtTime(clips, t) {
  const list = clips || [];
  const total = totalVideoDuration(list);
  if (!list.length || t >= total - 1e-4) {
    return { index: list.length, splitIndex: -1, splitLocal: 0 };
  }
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const clip = list[i];
    const local = t - start;
    if (local <= MIN_VIDEO_CLIP) return { index: i, splitIndex: -1, splitLocal: 0 };
    if (local < clip.duration - MIN_VIDEO_CLIP) {
      return { index: i + 1, splitIndex: i, splitLocal: local };
    }
    start += clip.duration;
  }
  return { index: list.length, splitIndex: -1, splitLocal: 0 };
}

export const VIDEO_FILTER_PRESETS = [
  { id: 'none', label: 'Normal', filter: { brightness: 100, contrast: 100, saturate: 100, sepia: 0, grayscale: 0, hue: 0 } },
  { id: 'vivid', label: 'Vivid', filter: { brightness: 104, contrast: 112, saturate: 140, sepia: 0, grayscale: 0, hue: 0 } },
  { id: 'warm', label: 'Warm', filter: { brightness: 103, contrast: 103, saturate: 115, sepia: 18, grayscale: 0, hue: -6 } },
  { id: 'cool', label: 'Cool', filter: { brightness: 102, contrast: 106, saturate: 95, sepia: 0, grayscale: 0, hue: 12 } },
  { id: 'bw', label: 'B&W', filter: { brightness: 104, contrast: 118, saturate: 0, sepia: 0, grayscale: 100, hue: 0 } },
  { id: 'sepia', label: 'Sepia', filter: { brightness: 102, contrast: 102, saturate: 85, sepia: 55, grayscale: 0, hue: 0 } },
  { id: 'fade', label: 'Fade', filter: { brightness: 108, contrast: 90, saturate: 82, sepia: 8, grayscale: 0, hue: 0 } },
  { id: 'dramatic', label: 'Drama', filter: { brightness: 96, contrast: 135, saturate: 110, sepia: 0, grayscale: 0, hue: 0 } },
];

export function normalizeVideoAdjustments(adj = {}) {
  return {
    brightness: clamp(Number(adj.brightness ?? 100), 50, 150),
    contrast: clamp(Number(adj.contrast ?? 100), 50, 160),
    saturate: clamp(Number(adj.saturate ?? 100), 0, 200),
    sepia: clamp(Number(adj.sepia ?? 0), 0, 100),
    grayscale: clamp(Number(adj.grayscale ?? 0), 0, 100),
    hue: clamp(Number(adj.hue ?? 0), -45, 45),
    blur: clamp(Number(adj.blur ?? 0), 0, 10),
    vignette: clamp(Number(adj.vignette ?? 0), 0, 100),
    fadeIn: clamp(Number(adj.fadeIn ?? 0), 0, 5),
    fadeOut: clamp(Number(adj.fadeOut ?? 0), 0, 5),
  };
}

export function videoFilterCss(adj = {}) {
  const a = normalizeVideoAdjustments(adj);
  const blur = a.blur > 0 ? ` blur(${a.blur}px)` : '';
  return `brightness(${a.brightness}%) contrast(${a.contrast}%) saturate(${a.saturate}%) sepia(${a.sepia}%) grayscale(${a.grayscale}%) hue-rotate(${a.hue}deg)${blur}`;
}

export function normalizeTextOverlay(overlay = {}) {
  const text = String(overlay.text || '').slice(0, 120);
  return {
    text,
    enabled: Boolean(overlay.enabled && text.trim()),
    size: clamp(Number(overlay.size ?? 42), 18, 96),
    color: typeof overlay.color === 'string' && overlay.color ? overlay.color : '#ffffff',
    bg: typeof overlay.bg === 'string' ? overlay.bg : 'rgba(0,0,0,0.35)',
    x: clamp(Number(overlay.x ?? 50), 0, 100),
    y: clamp(Number(overlay.y ?? 82), 0, 100),
  };
}

export function normalizeChromaKey(v = {}) {
  return {
    enabled: Boolean(v.enabled),
    color: typeof v.color === 'string' && v.color ? v.color : '#00ff00',
    similarity: clamp(Number(v.similarity ?? 28), 1, 80),
    softness: clamp(Number(v.softness ?? 14), 0, 60),
    spill: clamp(Number(v.spill ?? 0.4), 0, 1),
  };
}

export function normalizeVfxOverlay(item = {}) {
  const type = item.type === 'sticker' ? 'sticker' : item.type === 'image' ? 'image' : 'text';
  const text = String(item.text || (type === 'sticker' ? '✨' : type === 'image' ? 'Image' : 'New text')).slice(0, 120);
  return {
    id: String(item.id || ''),
    type,
    text,
    src: typeof item.src === 'string' ? item.src : '',
    name: typeof item.name === 'string' ? item.name : '',
    enabled: item.enabled !== false,
    x: clamp(Number(item.x ?? 50), 0, 100),
    y: clamp(Number(item.y ?? (type === 'sticker' ? 25 : type === 'image' ? 50 : 80)), 0, 100),
    size: clamp(Number(item.size ?? (type === 'sticker' ? 56 : type === 'image' ? 30 : 42)), 8, 160),
    color: typeof item.color === 'string' && item.color ? item.color : '#ffffff',
    bg: typeof item.bg === 'string' ? item.bg : (type === 'sticker' ? 'transparent' : type === 'image' ? 'transparent' : 'rgba(0,0,0,0.35)'),
    opacity: clamp(Number(item.opacity ?? 1), 0.1, 1),
    rotate: clamp(Number(item.rotate ?? 0), -180, 180),
  };
}

function hexToRgb(hex) {
  const h = String(hex || '').replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n) || full.length !== 6) return { r: 0, g: 255, b: 0 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function applyChromaKey(c2d, w, h, key) {
  const k = normalizeChromaKey(key);
  if (!k.enabled) return;
  try {
    const img = c2d.getImageData(0, 0, w, h);
    const d = img.data;
    const target = hexToRgb(k.color);
    const sim = k.similarity;
    const soft = k.softness;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i+1], b = d[i+2];
      const dist = Math.sqrt((r-target.r)*(r-target.r) + (g-target.g)*(g-target.g) + (b-target.b)*(b-target.b)) / 4.41; // 0..100
      let alpha = 1;
      if (dist <= sim) alpha = 0;
      else if (dist <= sim + soft) alpha = (dist - sim) / Math.max(1, soft);
      if (alpha < 1) {
        d[i+3] = Math.round(d[i+3] * alpha);
        // simple spill suppression
        if (k.color.toLowerCase().includes('00ff') || target.g > target.r + 20) {
          d[i+1] = Math.min(d[i+1], Math.max(d[i], d[i+2]) + 10 + (1-k.spill)*40);
        }
      }
    }
    c2d.putImageData(img, 0, 0);
  } catch { /* ignore */ }
}

function drawOverlayItem(c2d, canvasW, canvasH, item, opts = {}) {
  const o = normalizeVfxOverlay(item);
  if (!o.enabled) return;
  if (o.type === 'image') {
    const cache = opts.imageCache || new Map();
    const img = cache.get(o.src);
    if (!img || !img.complete || !img.naturalWidth) return;
    const base = Math.max(canvasW, canvasH) * (o.size / 100);
    const scale = base / Math.max(img.naturalWidth, img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    c2d.save();
    c2d.globalAlpha = o.opacity;
    c2d.translate((o.x / 100) * canvasW, (o.y / 100) * canvasH);
    c2d.rotate((o.rotate * Math.PI) / 180);
    c2d.drawImage(img, -w / 2, -h / 2, w, h);
    c2d.restore();
    return;
  }
  if (!o.text.trim()) return;
  const fontSize = Math.round((o.size / 720) * Math.max(canvasW, canvasH) * 0.35);
  c2d.save();
  c2d.globalAlpha = o.opacity;
  c2d.translate((o.x / 100) * canvasW, (o.y / 100) * canvasH);
  c2d.rotate((o.rotate * Math.PI) / 180);
  c2d.font = `700 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
  c2d.textAlign = 'center';
  c2d.textBaseline = 'middle';
  const metrics = c2d.measureText(o.text);
  const padX = fontSize * 0.45;
  const padY = fontSize * 0.35;
  const boxW = metrics.width + padX * 2;
  const boxH = fontSize + padY * 2;
  if (o.bg && o.bg !== 'transparent') {
    c2d.fillStyle = o.bg;
    c2d.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
  }
  c2d.fillStyle = o.color;
  c2d.fillText(o.text, 0, 0);
  c2d.restore();
}

function wrapCaptionLines(c2d, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (current && c2d.measureText(test).width > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 4);
}

function drawCaptions(c2d, canvasW, canvasH, captions, time) {
  const cap = activeCaptionAt(captions, time);
  if (!cap) return;
  const text = cap.text.trim();
  if (!text) return;
  const fontSize = Math.max(18, Math.round(Math.min(canvasW, canvasH) * 0.055));
  const lineHeight = Math.round(fontSize * 1.28);
  const maxWidth = canvasW * 0.84;
  c2d.save();
  c2d.font = `700 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
  c2d.textAlign = 'center';
  c2d.textBaseline = 'middle';
  const lines = wrapCaptionLines(c2d, text, maxWidth);
  const blockH = lines.length * lineHeight;
  const centerX = canvasW / 2;
  const bottomY = canvasH * 0.9;
  const topY = bottomY - blockH;
  let widest = 0;
  for (const line of lines) widest = Math.max(widest, c2d.measureText(line).width);
  const padX = fontSize * 0.55;
  const padY = fontSize * 0.34;
  const boxW = Math.min(canvasW * 0.94, widest + padX * 2);
  const boxH = blockH + padY * 2;
  const boxX = centerX - boxW / 2;
  const boxY = topY - padY;
  c2d.fillStyle = 'rgba(0, 0, 0, 0.66)';
  c2d.beginPath();
  const r = Math.min(12, fontSize * 0.28);
  if (typeof c2d.roundRect === 'function') {
    c2d.roundRect(boxX, boxY, boxW, boxH, r);
  } else {
    c2d.rect(boxX, boxY, boxW, boxH);
  }
  c2d.fill();
  c2d.fillStyle = '#ffffff';
  c2d.shadowColor = 'rgba(0, 0, 0, 0.75)';
  c2d.shadowBlur = 4;
  lines.forEach((line, i) => {
    c2d.fillText(line, centerX, topY + lineHeight * (i + 0.5), maxWidth);
  });
  c2d.restore();
}

function drawParticles(c2d, w, h, t, kind) {
  if (!kind || kind === 'none') return;
  const count = kind === 'confetti' ? 36 : kind === 'snow' ? 50 : 28;
  c2d.save();
  for (let i = 0; i < count; i++) {
    const seed = i * 9973;
    const x = ((seed % 1000) / 1000 * w + (t * (kind === 'snow' ? 18 : 35) * ((i % 3) + 1))) % w;
    const y = ((Math.floor(seed / 1000) % 1000) / 1000 * h + (t * (kind === 'snow' ? 35 : 70) * (0.5 + (i % 5) / 5))) % h;
    if (kind === 'snow') {
      c2d.fillStyle = 'rgba(255,255,255,0.75)';
      c2d.beginPath(); c2d.arc(x, y, 2 + (i % 3), 0, Math.PI * 2); c2d.fill();
    } else if (kind === 'confetti') {
      const colors = ['#f87171','#fbbf24','#34d399','#60a5fa','#c084fc','#f472b6'];
      c2d.fillStyle = colors[i % colors.length];
      c2d.fillRect(x, y, 6, 10);
    } else {
      c2d.fillStyle = 'rgba(255,245,180,0.8)';
      c2d.beginPath(); c2d.arc(x, y, 1.5 + (i % 2), 0, Math.PI * 2); c2d.fill();
      c2d.strokeStyle = 'rgba(255,255,255,0.6)';
      c2d.beginPath(); c2d.moveTo(x-4,y); c2d.lineTo(x+4,y); c2d.moveTo(x,y-4); c2d.lineTo(x,y+4); c2d.stroke();
    }
  }
  c2d.restore();
}

/* Draws the active video into a canvas using cover-fit + per-clip framing.
   Returns false (leaving the canvas untouched) when the source has no frame yet. */
export function drawVideoFrame(c2d, canvasW, canvasH, el, clip, opts = {}) {
  if (!c2d || !el) return false;
  if (el.readyState < 2 || !el.videoWidth || !el.videoHeight) return false;
  const srcW = el.videoWidth;
  const srcH = el.videoHeight;
  const zoom = Math.min(4, Math.max(1, clip?.zoom || 1));
  const scale = Math.max(canvasW / srcW, canvasH / srcH) * zoom;
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const panX = Math.min(1, Math.max(-1, clip?.offsetX || 0));
  const panY = Math.min(1, Math.max(-1, clip?.offsetY || 0));
  const maxX = Math.max(0, (drawW - canvasW) / 2);
  const maxY = Math.max(0, (drawH - canvasH) / 2);
  const dx = (canvasW - drawW) / 2 - panX * maxX;
  const dy = (canvasH - drawH) / 2 - panY * maxY;
  const rotate = ((Number(clip?.rotate || 0) % 360) + 360) % 360;
  const flipX = clip?.flipX ? -1 : 1;
  const flipY = clip?.flipY ? -1 : 1;
  try {
    const drawFrame = (target) => {
      target.save();
      target.filter = opts.filter || 'none';
      if (rotate || flipX === -1 || flipY === -1) {
        target.translate(canvasW / 2, canvasH / 2);
        target.rotate((rotate * Math.PI) / 180);
        target.scale(flipX, flipY);
        target.translate(-canvasW / 2, -canvasH / 2);
      }
      target.drawImage(el, dx, dy, drawW, drawH);
      target.restore();
    };

    const chroma = opts.chromaKey?.enabled ? normalizeChromaKey(opts.chromaKey) : null;
    if (chroma && chroma.enabled) {
      // draw background first
      const bg = opts.chromaBg || {};
      if (bg.type === 'image' && bg.imageEl && bg.imageEl.complete && bg.imageEl.naturalWidth) {
        const img = bg.imageEl;
        const scale = Math.max(canvasW / img.naturalWidth, canvasH / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        c2d.drawImage(img, (canvasW - w) / 2, (canvasH - h) / 2, w, h);
      } else if (bg.type === 'color') {
        c2d.fillStyle = bg.color || '#000000';
        c2d.fillRect(0, 0, canvasW, canvasH);
      } else {
        c2d.clearRect(0, 0, canvasW, canvasH);
      }
      // key on temp canvas then composite
      const tmp = opts._tmpCanvas && opts._tmpCanvas.width === canvasW && opts._tmpCanvas.height === canvasH
        ? opts._tmpCanvas
        : (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(canvasW, canvasH) : Object.assign(document.createElement('canvas'), { width: canvasW, height: canvasH }));
      if (tmp.width !== canvasW) tmp.width = canvasW;
      if (tmp.height !== canvasH) tmp.height = canvasH;
      const t2 = tmp.getContext('2d', { willReadFrequently: true });
      if (t2) {
        t2.clearRect(0, 0, canvasW, canvasH);
        drawFrame(t2);
        applyChromaKey(t2, canvasW, canvasH, chroma);
        c2d.drawImage(tmp, 0, 0, canvasW, canvasH);
      } else {
        drawFrame(c2d);
        applyChromaKey(c2d, canvasW, canvasH, chroma);
      }
    } else {
      c2d.save();
      c2d.filter = opts.filter || 'none';
      if (rotate || flipX === -1 || flipY === -1) {
        c2d.translate(canvasW / 2, canvasH / 2);
        c2d.rotate((rotate * Math.PI) / 180);
        c2d.scale(flipX, flipY);
        c2d.translate(-canvasW / 2, -canvasH / 2);
      }
      c2d.drawImage(el, dx, dy, drawW, drawH);
      c2d.restore();
    }

    const overlay = normalizeTextOverlay(opts.textOverlay);
    if (overlay.enabled) {
      drawOverlayItem(c2d, canvasW, canvasH, { ...overlay, type: 'text', id: '__legacy__', opacity: 1, rotate: 0 }, { imageCache: opts.imageCache });
    }

    const vfxOverlays = Array.isArray(opts.vfxOverlays) ? opts.vfxOverlays : [];
    vfxOverlays.forEach((item) => drawOverlayItem(c2d, canvasW, canvasH, item, { imageCache: opts.imageCache }));

    if (Array.isArray(opts.captions) && opts.captions.length) {
      drawCaptions(c2d, canvasW, canvasH, opts.captions, Number(opts.time || 0));
    }

    drawParticles(c2d, canvasW, canvasH, Number(opts.time || 0), opts.particleEffect || 'none');

    const vignette = Math.max(0, Math.min(100, Number(opts.vignette || 0)));
    if (vignette > 0) {
      const g = c2d.createRadialGradient(canvasW/2, canvasH/2, Math.min(canvasW,canvasH)*0.2, canvasW/2, canvasH/2, Math.max(canvasW,canvasH)*0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${(vignette/100)*0.85})`);
      c2d.save();
      c2d.fillStyle = g;
      c2d.fillRect(0,0,canvasW,canvasH);
      c2d.restore();
    }

    const fadeAlpha = Math.max(0, Math.min(1, Number(opts.fadeAlpha || 0)));
    if (fadeAlpha > 0.001) {
      c2d.save();
      c2d.fillStyle = `rgba(0,0,0,${fadeAlpha})`;
      c2d.fillRect(0, 0, canvasW, canvasH);
      c2d.restore();
    }
    return true;
  } catch {
    return false;
  }
}

export function clearCanvas(c2d, canvasW, canvasH) {
  if (!c2d) return;
  c2d.fillStyle = '#000';
  c2d.fillRect(0, 0, canvasW, canvasH);
}

/* Reads metadata (and a small poster frame) from a local video object URL. */
export function loadVideoInfo(url) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.playsInline = true;
    let settled = false;
    let meta = null;
    const cleanup = () => {
      try { v.pause(); } catch { /* ignore */ }
      v.removeAttribute('src');
      try { v.load(); } catch { /* ignore */ }
    };
    const finish = (value) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(value);
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Could not load this video. Try MP4 (H.264), WebM or MOV.'));
    };
    const timer = window.setTimeout(() => {
      if (meta) finish({ ...meta, thumb: '' });
      else fail();
    }, 12000);
    v.addEventListener('error', fail);
    v.addEventListener('loadedmetadata', () => {
      const duration = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      const width = v.videoWidth || 0;
      const height = v.videoHeight || 0;
      if (!duration || !width || !height) {
        fail();
        return;
      }
      meta = { duration, width, height, thumb: '' };
      const makeThumb = () => {
        try {
          const tw = 160;
          const th = Math.max(2, Math.round((tw * height) / width));
          const canvas = document.createElement('canvas');
          canvas.width = tw;
          canvas.height = th;
          const c2d = canvas.getContext('2d');
          if (c2d && v.readyState >= 2) {
            c2d.drawImage(v, 0, 0, tw, th);
            const thumb = canvas.toDataURL('image/jpeg', 0.72);
            if (thumb) meta = { ...meta, thumb };
          }
        } catch { /* thumbnail is optional */ }
        finish(meta);
      };
      const seekAt = Math.min(0.1, Math.max(0, duration / 2));
      let thumbDone = false;
      const onThumbReady = () => {
        if (thumbDone) return;
        thumbDone = true;
        window.clearTimeout(thumbTimer);
        makeThumb();
      };
      const thumbTimer = window.setTimeout(onThumbReady, 1500);
      v.addEventListener('seeked', onThumbReady, { once: true });
      v.addEventListener('loadeddata', () => {
        try { v.currentTime = seekAt; } catch { onThumbReady(); }
      }, { once: true });
    }, { once: true });
    v.src = url;
    try { v.load(); } catch { /* ignore */ }
  });
}

let videoAssetCounter = 0;
export function nextVideoAssetId() {
  videoAssetCounter += 1;
  return `vasset-${Date.now().toString(36)}-${videoAssetCounter}`;
}

let videoClipCounter = 0;
export function nextVideoClipId() {
  videoClipCounter += 1;
  return `vclip-${Date.now().toString(36)}-${videoClipCounter}`;
}
