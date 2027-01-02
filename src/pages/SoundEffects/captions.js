// Timed caption helpers shared by the VFX caption editor, SRT import/export,
// and the canvas renderer. Everything is local to the browser.

export function normalizeCaption(raw = {}) {
  const startRaw = Number(raw.start);
  const endRaw = Number(raw.end);
  const start = Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
  const end = Number.isFinite(endRaw) ? Math.max(start + 0.1, endRaw) : start + 2.5;
  return {
    id: String(raw.id || ''),
    start: Number(start.toFixed(3)),
    end: Number(end.toFixed(3)),
    text: String(raw.text || '').slice(0, 240),
    enabled: raw.enabled !== false,
  };
}

export function parseCaptionTime(value) {
  const text = String(value || '').trim().replace(',', '.');
  if (!text) return NaN;
  const parts = text.split(':').map(p => Number.parseFloat(p));
  if (parts.some(n => !Number.isFinite(n))) return NaN;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return NaN;
}

export function formatCaptionTime(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60) % 60;
  const hour = Math.floor(totalSec / 3600);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(hour)}:${pad(min)}:${pad(sec)},${pad(ms, 3)}`;
}

// Accepts SRT and WebVTT text and returns normalized caption items sorted by start.
export function parseSubtitleFile(source) {
  let text = String(source || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  text = text.replace(/^WEBVTT[^\n]*\n+/, '');
  const blocks = text.split(/\n{2,}/);
  const out = [];
  let seq = 0;
  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    let timingIndex = lines.findIndex(l => l.includes('-->'));
    if (timingIndex < 0) continue;
    const [left, right] = lines[timingIndex].split('-->');
    const start = parseCaptionTime(left);
    const endToken = right.trim().split(/\s+/)[0];
    const end = parseCaptionTime(endToken);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const bodyLines = lines.slice(timingIndex + 1);
    const captionText = bodyLines
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\{\\[^}]+\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!captionText) continue;
    seq += 1;
    out.push(normalizeCaption({
      id: `cap-import-${Date.now().toString(36)}-${seq}`,
      start,
      end,
      text: captionText,
      enabled: true,
    }));
  }
  out.sort((a, b) => a.start - b.start || a.end - b.end);
  return out;
}

export function buildSrt(list) {
  const items = (Array.isArray(list) ? list : [])
    .map(normalizeCaption)
    .filter(c => c.enabled && c.text.trim())
    .sort((a, b) => a.start - b.start || a.end - b.end);
  return items
    .map((c, i) => `${i + 1}\n${formatCaptionTime(c.start)} --> ${formatCaptionTime(c.end)}\n${c.text.trim()}\n`)
    .join('\n');
}

export function activeCaptionAt(list, time) {
  if (!Array.isArray(list)) return null;
  const t = Number(time) || 0;
  for (const raw of list) {
    const c = normalizeCaption(raw);
    if (c.enabled && c.text.trim() && t >= c.start && t <= c.end) return c;
  }
  return null;
}
