// Synthesized instrument engine for the Music Room.
// Uses the Web Audio API so every instrument works offline with no audio files.

const MUTE_KEY = 'freeforge_music_muted';
const VOLUME_KEY = 'freeforge_music_volume';

let ctx = null;
let masterGain = null;
let compressor = null;
let noiseBuffer = null;
let streamDest = null;
const guitarBuffers = new Map();

function readMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

function readVolume() {
  try {
    const v = parseFloat(localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.75;
  } catch {
    return 0.75;
  }
}

let muted = readMuted();
let volume = readVolume();

export const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export function getMusicMuted() { return muted; }
export function getMusicVolume() { return volume; }

export function setMusicMuted(value) {
  muted = !!value;
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
  if (ctx && masterGain) {
    masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.015);
  }
  return muted;
}

export function toggleMusicMuted() {
  return setMusicMuted(!muted);
}

export function setMusicVolume(value) {
  volume = Math.min(1, Math.max(0, Number(value) || 0));
  try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch { /* ignore */ }
  if (ctx && masterGain) {
    masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.015);
  }
  return volume;
}

export function ensureAudio() {
  return getCtx();
}

// Audio stream of the final mix (post master + compressor) for file export.
export function getMixStream() {
  const c = getCtx();
  if (!c || !streamDest) return null;
  return streamDest.stream;
}

function getCtx() {
  if (muted || typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = volume;
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 24;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.25;
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
      if (typeof ctx.createMediaStreamDestination === 'function') {
        try {
          streamDest = ctx.createMediaStreamDestination();
          compressor.connect(streamDest);
        } catch {
          streamDest = null;
        }
      }
    } catch {
      ctx = null;
      masterGain = null;
      streamDest = null;
      return null;
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function getNoiseBuffer(c) {
  if (!noiseBuffer) {
    const length = Math.floor(c.sampleRate * 2);
    noiseBuffer = c.createBuffer(1, length, c.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

function makeNoise(c, t, duration, opts = {}) {
  const {
    filterType = 'highpass',
    freq = 1000,
    q = 0.8,
    gain = 0.3,
    attack = 0.002,
  } = opts;
  const src = c.createBufferSource();
  src.buffer = getNoiseBuffer(c);
  src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, t);
  filter.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  src.connect(filter);
  filter.connect(g);
  g.connect(masterGain);
  src.start(t, Math.random() * 1.5);
  src.stop(t + duration + 0.06);
}

// ---------- Piano ----------
export function playPiano(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 2.6 - Math.min(1.0, Math.max(0, (midi - 48) * 0.018));

  const bus = c.createGain();
  bus.gain.value = 0.42 * velocity;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(5200, f * 8 + 1500), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(500, f * 2 + 300), t + dur);
  bus.connect(lp);
  lp.connect(masterGain);

  const partials = [
    [1, 0.55, 'triangle', 1],
    [1.002, 0.22, 'sine', 0.92],
    [2, 0.16, 'sine', 0.55],
    [3, 0.07, 'sine', 0.33],
    [4.01, 0.035, 'sine', 0.24],
  ];
  for (const [ratio, gain, type, dRatio] of partials) {
    const osc = c.createOscillator();
    const g = c.createGain();
    const decay = dur * dRatio;
    osc.type = type;
    osc.frequency.setValueAtTime(f * ratio, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  }
  // Hammer thump
  makeNoise(c, t, 0.035, {
    filterType: 'bandpass',
    freq: Math.min(3500, f * 3 + 1200),
    q: 1.2,
    gain: 0.06 * velocity,
    attack: 0.001,
  });
}

// ---------- Guitar (Karplus-Strong plucked string) ----------
function getGuitarBuffer(c, midi) {
  if (guitarBuffers.has(midi)) return guitarBuffers.get(midi);
  const freq = midiToFreq(midi);
  const sr = c.sampleRate;
  const duration = 2.0;
  const length = Math.floor(sr * duration);
  const buffer = c.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);

  const period = Math.max(2, Math.round(sr / freq));
  const delay = new Float32Array(period);
  // Soft filtered noise excitation (pick attack)
  let prev = 0;
  for (let i = 0; i < period; i++) {
    const white = Math.random() * 2 - 1;
    prev = prev * 0.55 + white * 0.45;
    delay[i] = prev * 0.92;
  }
  // Feedback chosen so the note rings for roughly 2 seconds
  const feedback = Math.exp(-3.1 / (sr * duration));
  let idx = 0;
  for (let i = 0; i < length; i++) {
    const cur = delay[idx];
    const next = delay[(idx + 1) % period];
    data[i] = cur;
    delay[idx] = (cur * 0.5 + next * 0.5) * feedback;
    idx = (idx + 1) % period;
  }
  // Fade out the tail to avoid clicks
  const fade = Math.floor(sr * 0.15);
  for (let i = 0; i < fade; i++) {
    data[length - 1 - i] *= i / fade;
  }
  guitarBuffers.set(midi, buffer);
  return buffer;
}

export function playGuitar(midi, velocity = 1, delay = 0, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const base = when > 0 ? when : c.currentTime;
  const t = Math.max(base + Math.max(0, delay), c.currentTime);
  const f = midiToFreq(midi);
  const src = c.createBufferSource();
  src.buffer = getGuitarBuffer(c, midi);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(6000, f * 8 + 900);
  lp.Q.value = 0.6;
  const g = c.createGain();
  g.gain.value = 0.5 * velocity;
  src.connect(lp);
  lp.connect(g);
  g.connect(masterGain);
  src.start(t);
  makeNoise(c, t, 0.02, {
    filterType: 'bandpass',
    freq: 2200,
    q: 1,
    gain: 0.045 * velocity,
    attack: 0.001,
  });
}

export function playGuitarChord(midis, stagger = 0.035, velocity = 1, when = 0) {
  if (!Array.isArray(midis)) return;
  const c = getCtx();
  if (!c) return;
  const base = when > 0 ? when : c.currentTime;
  midis.forEach((m, i) => {
    playGuitar(m, (i === 0 ? 1 : 0.82) * velocity, i * stagger, base);
  });
}

// ---------- Xylophone ----------
export function playXylophone(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const scale = Math.max(0.55, 1 - (midi - 60) * 0.012);

  const bus = c.createGain();
  bus.gain.value = 0.55 * velocity;
  bus.connect(masterGain);

  const partials = [
    [1, 0.55, 'sine', 0.75 * scale],
    [1, 0.22, 'triangle', 0.5 * scale],
    [3, 0.2, 'sine', 0.18 * scale],
    [6.1, 0.06, 'sine', 0.08 * scale],
  ];
  for (const [ratio, gain, type, decay] of partials) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f * ratio, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + decay + 0.04);
  }
  // Mallet click
  makeNoise(c, t, 0.02, {
    filterType: 'highpass',
    freq: 2500,
    gain: 0.08 * velocity,
    attack: 0.001,
  });
}

// ---------- Flute / Bansuri ----------
export function playFlute(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 1.25;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.28 * velocity, t + 0.07);
  env.gain.setValueAtTime(0.28 * velocity, t + dur * 0.7);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(4500, f * 6 + 600), t);
  env.connect(lp);
  lp.connect(masterGain);

  // Gentle breath vibrato
  const lfo = c.createOscillator();
  lfo.frequency.value = 5.2;
  const lfoGain = c.createGain();
  lfoGain.gain.value = f * 0.005;
  lfo.connect(lfoGain);
  lfo.start(t);
  lfo.stop(t + dur + 0.05);

  const voices = [
    { type: 'sine', ratio: 1, gain: 0.8, detune: 0 },
    { type: 'triangle', ratio: 1, gain: 0.28, detune: 4 },
    { type: 'sine', ratio: 2, gain: 0.12, detune: 0 },
  ];
  for (const v of voices) {
    const osc = c.createOscillator();
    osc.type = v.type;
    osc.frequency.setValueAtTime(f * v.ratio, t);
    if (v.detune) osc.detune.value = v.detune;
    const g = c.createGain();
    g.gain.value = v.gain;
    lfoGain.connect(osc.frequency);
    osc.connect(g);
    g.connect(env);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Airy breath noise
  const nSrc = c.createBufferSource();
  nSrc.buffer = getNoiseBuffer(c);
  nSrc.loop = true;
  const nf = c.createBiquadFilter();
  nf.type = 'bandpass';
  nf.frequency.value = Math.min(5000, f * 2);
  nf.Q.value = 1.4;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.035 * velocity, t + 0.05);
  ng.gain.setValueAtTime(0.03 * velocity, t + dur * 0.65);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  nSrc.connect(nf);
  nf.connect(ng);
  ng.connect(masterGain);
  nSrc.start(t, Math.random() * 1.5);
  nSrc.stop(t + dur + 0.05);
}

// ---------- Violin ----------
export function playViolin(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 1.45;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.4 * velocity, t + 0.12);
  env.gain.setValueAtTime(0.4 * velocity, t + dur * 0.72);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(3400, f * 5 + 800), t);
  lp.Q.value = 0.8;
  env.connect(lp);
  lp.connect(masterGain);

  // Expressive vibrato that blooms after the bow attack
  const lfo = c.createOscillator();
  lfo.frequency.value = 5.6;
  const lfoGain = c.createGain();
  lfoGain.gain.setValueAtTime(0, t);
  lfoGain.gain.linearRampToValueAtTime(f * 0.007, t + 0.3);
  lfo.connect(lfoGain);
  lfo.start(t);
  lfo.stop(t + dur + 0.05);

  const voices = [
    { type: 'sawtooth', ratio: 1, gain: 0.3, detune: -4 },
    { type: 'sawtooth', ratio: 1, gain: 0.3, detune: 4 },
    { type: 'triangle', ratio: 1, gain: 0.16, detune: 0 },
  ];
  for (const v of voices) {
    const osc = c.createOscillator();
    osc.type = v.type;
    osc.frequency.setValueAtTime(f * v.ratio, t);
    osc.detune.value = v.detune;
    const g = c.createGain();
    g.gain.value = v.gain;
    lfoGain.connect(osc.frequency);
    osc.connect(g);
    g.connect(env);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Rosin / bow noise
  const nSrc = c.createBufferSource();
  nSrc.buffer = getNoiseBuffer(c);
  nSrc.loop = true;
  const nf = c.createBiquadFilter();
  nf.type = 'bandpass';
  nf.frequency.value = Math.min(5500, f * 3);
  nf.Q.value = 1.2;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.02 * velocity, t + 0.08);
  ng.gain.setValueAtTime(0.02 * velocity, t + dur * 0.7);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  nSrc.connect(nf);
  nf.connect(ng);
  ng.connect(masterGain);
  nSrc.start(t, Math.random() * 1.5);
  nSrc.stop(t + dur + 0.05);
}

// ---------- Drums ----------
export function playDrum(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;

  switch (pad) {
    case 'kick': {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1.0 * velocity, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.5);
      makeNoise(c, t, 0.02, { filterType: 'highpass', freq: 1200, gain: 0.12 * velocity, attack: 0.001 });
      break;
    }
    case 'snare': {
      makeNoise(c, t, 0.22, { filterType: 'bandpass', freq: 1800, q: 0.8, gain: 0.55 * velocity, attack: 0.001 });
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.24 * velocity, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
      break;
    }
    case 'hihat':
      makeNoise(c, t, 0.06, { filterType: 'highpass', freq: 7500, gain: 0.34 * velocity, attack: 0.001 });
      break;
    case 'openhat':
      makeNoise(c, t, 0.38, { filterType: 'highpass', freq: 6200, gain: 0.3 * velocity, attack: 0.002 });
      break;
    case 'lowtom': {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(72, t + 0.22);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.75 * velocity, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.46);
      makeNoise(c, t, 0.03, { filterType: 'lowpass', freq: 900, gain: 0.08 * velocity, attack: 0.001 });
      break;
    }
    case 'hitom': {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(245, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.18);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.65 * velocity, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
      makeNoise(c, t, 0.025, { filterType: 'lowpass', freq: 1200, gain: 0.07 * velocity, attack: 0.001 });
      break;
    }
    case 'clap': {
      for (let i = 0; i < 4; i++) {
        const offset = i * 0.012;
        makeNoise(c, t + offset, 0.065, {
          filterType: 'bandpass', freq: 1300, q: 1.0, gain: 0.22 * velocity, attack: 0.001,
        });
      }
      makeNoise(c, t + 0.045, 0.2, {
        filterType: 'bandpass', freq: 1200, q: 0.9, gain: 0.18 * velocity, attack: 0.004,
      });
      break;
    }
    case 'crash': {
      makeNoise(c, t, 1.15, { filterType: 'highpass', freq: 4800, gain: 0.32 * velocity, attack: 0.002 });
      makeNoise(c, t, 0.9, { filterType: 'bandpass', freq: 7500, q: 0.5, gain: 0.12 * velocity, attack: 0.002 });
      break;
    }
    default:
      break;
  }
}
