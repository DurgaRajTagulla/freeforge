import {
  Footprints, Utensils, Leaf, DoorOpen, DoorClosed, MousePointerClick, Droplets, Waves,
  Wind, CloudRain, CloudLightning, Flame, Bird, Camera, Bell, Sparkles, MoveHorizontal,
  Keyboard, Music2, Mic, Users, Zap, Coins, Dices, KeyRound, BookOpen, Coffee, Apple,
  Smartphone, Dog, Hammer, AudioLines,
} from 'lucide-react';
import { SFX_CATEGORIES } from './sfxEngine';

export const MIN_CLIP = 0.05;
export const MAX_ZOOM = 4;
export const SNAP = 0.05;
export const RULER_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 3600];

export const CATEGORY_ICONS = {
  footsteps: Footprints,
  nature: Leaf,
  food: Utensils,
  home: DoorOpen,
  people: Users,
  impacts: Zap,
  ui: MousePointerClick,
  fun: Coins,
  jingles: Music2,
};

// Kept for backwards compatibility with any id-based lookups.
export const EFFECT_ICONS = {};

export function getEffectIcon(fx) {
  if (!fx) return AudioLines;
  const name = String(fx.name || '').toLowerCase();
  const id = String(fx.id || '').toLowerCase();
  const both = `${name} ${id}`;
  if (fx.category === 'footsteps') return Footprints;
  if (fx.category === 'jingles') return Music2;
  if (fx.category === 'nature') {
    if (both.includes('thunder')) return CloudLightning;
    if (both.includes('rain')) return CloudRain;
    if (both.includes('wind')) return Wind;
    if (both.includes('fire')) return Flame;
    if (both.includes('bird')) return Bird;
    if (both.includes('wave') || both.includes('beach')) return Waves;
    if (both.includes('bubble') || both.includes('splash') || both.includes('plop')) return Droplets;
    return Leaf;
  }
  if (fx.category === 'food') {
    if (both.includes('drink') || both.includes('water sip')) return Coffee;
    if (both.includes('apple') || both.includes('eat') || both.includes('crunch')) return Apple;
    return Utensils;
  }
  if (fx.category === 'home') {
    if (both.includes('door') || both.includes('gate')) return both.includes('close') ? DoorClosed : DoorOpen;
    if (both.includes('key') || both.includes('lock')) return KeyRound;
    if (both.includes('paper') || both.includes('book') || both.includes('stationery')) return BookOpen;
    if (both.includes('bell')) return Bell;
    return DoorOpen;
  }
  if (fx.category === 'people') {
    if (both.includes('bark') || both.includes('dog')) return Dog;
    if (both.includes('sneeze') || both.includes('cough') || both.includes('burp')) return Users;
    return Users;
  }
  if (fx.category === 'impacts') {
    if (both.includes('swish') || both.includes('whoosh') || both.includes('air')) return MoveHorizontal;
    if (both.includes('punch') || both.includes('hammer') || both.includes('pickaxe')) return Hammer;
    return Zap;
  }
  if (fx.category === 'ui') {
    if (both.includes('keyboard') || both.includes('key press') || both.includes('typing')) return Keyboard;
    if (both.includes('camera') || both.includes('photo') || both.includes('shutter')) return Camera;
    if (both.includes('phone')) return Smartphone;
    if (both.includes('switch')) return Zap;
    return MousePointerClick;
  }
  if (fx.category === 'fun') {
    if (both.includes('dice') || both.includes('card') || both.includes('chip')) return Dices;
    if (both.includes('coin') || both.includes('money')) return Coins;
    if (both.includes('spring') || both.includes('pop')) return Sparkles;
    return Coins;
  }
  return CATEGORY_ICONS[fx.category] || AudioLines;
}

export const CATEGORY_COLORS = Object.fromEntries(SFX_CATEGORIES.map(c => [c.id, c.color]));

export const CUSTOM_KINDS = {
  audio: { label: 'Music / Audio', color: '#ec4899', icon: Music2 },
  voice: { label: 'Voiceover', color: '#fb7185', icon: Mic },
};

export const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.weba,.webm';

export function looksLikeAudioFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba|aif|aiff)$/i.test(file.name || '');
}

export function cleanAudioName(filename) {
  const base = String(filename || 'Audio')
    .replace(/\.[^.]+$/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (base || 'Audio').slice(0, 48);
}

export function customAssetDef(asset) {
  const kind = CUSTOM_KINDS[asset.kind] || CUSTOM_KINDS.audio;
  return {
    id: asset.id,
    name: asset.name,
    desc: kind.label,
    category: 'custom',
    kind: asset.kind,
    duration: asset.duration,
    color: kind.color,
    icon: kind.icon,
    builtin: false,
  };
}

let clipCounter = 0;
export function nextClipId() {
  clipCounter += 1;
  return `clip-${Date.now().toString(36)}-${clipCounter}`;
}

let assetCounter = 0;
export function nextAssetId() {
  assetCounter += 1;
  return `asset-${Date.now().toString(36)}-${assetCounter}`;
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function formatTime(sec, decimals = 0) {
  const safe = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  const factor = 10 ** decimals;
  const totalUnits = Math.floor(safe * factor + 1e-6);
  const whole = Math.floor(totalUnits / factor);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const base = h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
  if (!decimals) return base;
  const frac = String(totalUnits - whole * factor).padStart(decimals, '0');
  return `${base}.${frac}`;
}

export function rulerLabel(t, step) {
  return step < 1 ? formatTime(t, 1) : formatTime(t);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / (1024 ** i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function rgba(hex, alpha) {
  const raw = String(hex || '#64748b').replace('#', '');
  const full = raw.length === 3 ? raw.split('').map(c => c + c).join('') : raw;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(100, 116, 139, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function computePeaks(buffer, offset, duration, bars = 24) {
  if (!buffer) return [];
  try {
    const data = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const start = Math.max(0, Math.floor(offset * sr));
    const end = Math.min(data.length, Math.floor((offset + duration) * sr));
    const span = Math.max(1, end - start);
    const raw = [];
    let maxPeak = 0.0001;
    for (let b = 0; b < bars; b++) {
      const from = start + Math.floor((span * b) / bars);
      const to = Math.min(end, start + Math.floor((span * (b + 1)) / bars));
      let peak = 0.0001;
      const stride = Math.max(1, Math.floor((to - from) / 60));
      for (let i = from; i < to; i += stride) {
        const v = Math.abs(data[i]);
        if (v > peak) peak = v;
      }
      raw.push(peak);
      if (peak > maxPeak) maxPeak = peak;
    }
    return raw.map(p => clamp(Math.sqrt(p / maxPeak), 0.12, 1));
  } catch {
    return [];
  }
}

const RECORDING_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.4d002a,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickRecordingMime() {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') return '';
  for (const type of RECORDING_TYPES) {
    try {
      if (!window.MediaRecorder.isTypeSupported || window.MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      /* try next type */
    }
  }
  return '';
}

export function pickPeaksFallback(index) {
  return Array.from({ length: 24 }, (_, i) => 0.22 + 0.55 * Math.abs(Math.sin((i + index) * 0.85)));
}
