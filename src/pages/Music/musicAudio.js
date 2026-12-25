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

// ============================================================
// Wild instruments: Neon Synth, Theremin, Sitar, 8-Bit Arcade
// ============================================================

// ---------- Neon Synth (synthwave laser lead + echo) ----------
export function playNeonSynth(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 0.95;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.36 * velocity, t + 0.008);
  env.gain.setValueAtTime(0.36 * velocity, t + 0.16);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(masterGain);

  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.setValueAtTime(9, t);
  filter.frequency.setValueAtTime(Math.min(9000, f * 12 + 2200), t);
  filter.frequency.exponentialRampToValueAtTime(Math.max(320, f * 2.2 + 260), t + 0.35);
  filter.connect(env);

  const voices = [
    { type: 'sawtooth', ratio: 1, gain: 0.42, detune: -8 },
    { type: 'sawtooth', ratio: 1, gain: 0.42, detune: 8 },
    { type: 'square', ratio: 1, gain: 0.16, detune: 0 },
    { type: 'triangle', ratio: 0.5, gain: 0.35, detune: 0 },
  ];
  for (const v of voices) {
    const osc = c.createOscillator();
    osc.type = v.type;
    osc.detune.value = v.detune;
    osc.frequency.setValueAtTime(f * v.ratio * 0.94, t);
    osc.frequency.exponentialRampToValueAtTime(f * v.ratio, t + 0.07);
    const g = c.createGain();
    g.gain.value = v.gain;
    osc.connect(g);
    g.connect(filter);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Spacey ping-pong style echo that fades out and closes itself.
  const delay = c.createDelay(0.5);
  delay.delayTime.value = 0.17;
  const feedback = c.createGain();
  feedback.gain.setValueAtTime(0.3, t);
  feedback.gain.setValueAtTime(0, t + dur + 1.25);
  const wet = c.createGain();
  wet.gain.value = 0.22;
  env.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(masterGain);

  makeNoise(c, t, 0.12, {
    filterType: 'highpass',
    freq: 3200,
    q: 0.7,
    gain: 0.045 * velocity,
    attack: 0.002,
  });
}

// ---------- Theremin (eerie cosmic singing + slow glide) ----------
export function playTheremin(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 1.55;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.32 * velocity, t + 0.16);
  env.gain.setValueAtTime(0.32 * velocity, t + dur * 0.68);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(5200, f * 6 + 1100), t);
  lp.Q.value = 1.3;
  env.connect(lp);
  lp.connect(masterGain);

  // Wide, blooming vibrato — the signature theremin wobble.
  const lfo = c.createOscillator();
  lfo.frequency.value = 6.1;
  const lfoGain = c.createGain();
  lfoGain.gain.setValueAtTime(0, t);
  lfoGain.gain.linearRampToValueAtTime(f * 0.012, t + 0.38);
  lfo.connect(lfoGain);
  lfo.start(t);
  lfo.stop(t + dur + 0.05);

  const voices = [
    { type: 'sine', ratio: 1, gain: 0.68 },
    { type: 'triangle', ratio: 1, gain: 0.2 },
    { type: 'sine', ratio: 2, gain: 0.15 },
    { type: 'triangle', ratio: 0.5, gain: 0.22 },
    { type: 'sine', ratio: 3, gain: 0.035 },
  ];
  for (const v of voices) {
    const osc = c.createOscillator();
    osc.type = v.type;
    // Scoop up into the note like a hand approaching the antenna.
    osc.frequency.setValueAtTime(f * v.ratio * 0.93, t);
    osc.frequency.exponentialRampToValueAtTime(f * v.ratio, t + 0.24);
    lfoGain.connect(osc.frequency);
    const g = c.createGain();
    g.gain.value = v.gain;
    osc.connect(g);
    g.connect(env);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Airy cosmic breeze.
  makeNoise(c, t, 0.55, {
    filterType: 'bandpass',
    freq: Math.min(4400, f * 3),
    q: 2.4,
    gain: 0.035 * velocity,
    attack: 0.14,
  });
}

// ---------- Sitar (buzzing jawari pluck + singing meend) ----------
const sitarBuffers = new Map();
let sitarCurve = null;

function getSitarCurve() {
  if (sitarCurve) return sitarCurve;
  sitarCurve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i / 1023) * 2 - 1;
    sitarCurve[i] = Math.tanh(3.4 * x) * 0.82;
  }
  return sitarCurve;
}

function getSitarBuffer(c, midi) {
  if (sitarBuffers.has(midi)) return sitarBuffers.get(midi);
  const freq = midiToFreq(midi);
  const sr = c.sampleRate;
  const duration = 2.1;
  const length = Math.floor(sr * duration);
  const buffer = c.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  const period = Math.max(2, Math.round(sr / freq));
  const delay = new Float32Array(period);
  // Bright, lively excitation for the shimmering jawari buzz.
  let prev = 0;
  for (let i = 0; i < period; i++) {
    const white = Math.random() * 2 - 1;
    prev = prev * 0.2 + white * 0.8;
    delay[i] = prev * 0.95;
  }
  const feedback = Math.exp(-4.2 / (sr * duration));
  let idx = 0;
  for (let i = 0; i < length; i++) {
    const cur = delay[idx];
    const next = delay[(idx + 1) % period];
    data[i] = cur;
    delay[idx] = (cur * 0.58 + next * 0.42) * feedback;
    idx = (idx + 1) % period;
  }
  const fade = Math.floor(sr * 0.2);
  for (let i = 0; i < fade; i++) {
    data[length - 1 - i] *= i / fade;
  }
  sitarBuffers.set(midi, buffer);
  return buffer;
}

export function playSitar(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);

  const src = c.createBufferSource();
  src.buffer = getSitarBuffer(c, midi);
  // Meend: start slightly sharp and glide into the note.
  src.playbackRate.setValueAtTime(1.055, t);
  src.playbackRate.exponentialRampToValueAtTime(1, t + 0.13);

  const drive = c.createGain();
  drive.gain.value = 1.65;
  const shaper = c.createWaveShaper();
  shaper.curve = getSitarCurve();
  shaper.oversample = '2x';

  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 150;

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 1.2;
  lp.frequency.setValueAtTime(Math.min(6800, f * 9 + 1600), t);
  lp.frequency.exponentialRampToValueAtTime(Math.min(4400, f * 4.5 + 900), t + 0.7);

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.42 * velocity, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.15 * velocity, t + 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.68);

  src.connect(drive);
  drive.connect(shaper);
  shaper.connect(hp);
  hp.connect(lp);
  lp.connect(g);
  g.connect(masterGain);
  src.start(t);
  src.stop(t + 1.74);

  // Sympathetic string shimmer.
  const shimmer = [
    [2, 0.08, 0.32],
    [3.01, 0.05, 0.2],
    [4, 0.028, 0.14],
  ];
  for (const [ratio, gain, decay] of shimmer) {
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f * ratio, t);
    const og = c.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(gain * velocity, t + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(og);
    og.connect(masterGain);
    osc.start(t);
    osc.stop(t + decay + 0.04);
  }

  // Buzzing jawari accent at the pluck.
  makeNoise(c, t, 0.04, {
    filterType: 'bandpass',
    freq: Math.min(4200, f * 4 + 900),
    q: 4,
    gain: 0.05 * velocity,
    attack: 0.001,
  });
}

// ---------- 8-Bit Arcade (square-wave power-up arpeggio) ----------
export function playArcade(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);

  const stepLen = 0.055;
  const steps = [1, 1.26, 1.5, 2, 2]; // major arpeggio, then hold the octave
  const holdAt = t + (steps.length - 1) * stepLen;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.2 * velocity, t + 0.004);
  env.gain.setValueAtTime(0.2 * velocity, holdAt);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 0.82);

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 5600;
  lp.Q.value = 0.7;
  lp.connect(env);
  env.connect(masterGain);

  const lead = c.createOscillator();
  lead.type = 'square';
  steps.forEach((ratio, i) => {
    lead.frequency.setValueAtTime(f * ratio, t + i * stepLen);
  });
  // Tiny pitch bend up on the final note for that "level-up" sparkle.
  lead.frequency.setValueAtTime(f * 2, holdAt);
  lead.frequency.exponentialRampToValueAtTime(f * 2.02, holdAt + 0.05);
  const leadGain = c.createGain();
  leadGain.gain.value = 0.8;
  lead.connect(leadGain);
  leadGain.connect(lp);
  lead.start(t);
  lead.stop(t + 0.86);

  const sub = c.createOscillator();
  sub.type = 'triangle';
  steps.forEach((ratio, i) => {
    sub.frequency.setValueAtTime(f * 0.5 * ratio, t + i * stepLen);
  });
  const subGain = c.createGain();
  subGain.gain.value = 0.42;
  sub.connect(subGain);
  subGain.connect(lp);
  sub.start(t);
  sub.stop(t + 0.86);

  makeNoise(c, t, 0.035, {
    filterType: 'highpass',
    freq: 6200,
    q: 0.6,
    gain: 0.05 * velocity,
    attack: 0.001,
  });
}

// ============================================================
// World & stage favourites: Tabla, Bass Guitar, Saxophone,
// Trumpet, Harmonium
// ============================================================

// ---------- Tabla (bayan + dayan hand drums) ----------
function tablaBayan(c, t, velocity, opts = {}) {
  const { start = 118, end = 68, dur = 0.55, gain = 0.62 } = opts;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(start, t);
  osc.frequency.exponentialRampToValueAtTime(end, t + Math.min(0.24, dur * 0.5));
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * velocity, t + 0.009);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(t);
  osc.stop(t + dur + 0.05);

  // Faint second harmonic gives the skin its low growl.
  const osc2 = c.createOscillator();
  const g2 = c.createGain();
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(start * 2, t);
  osc2.frequency.exponentialRampToValueAtTime(end * 2, t + Math.min(0.22, dur * 0.5));
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(gain * velocity * 0.2, t + 0.006);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.6);
  osc2.connect(g2);
  g2.connect(masterGain);
  osc2.start(t);
  osc2.stop(t + dur * 0.6 + 0.05);

  makeNoise(c, t, Math.min(0.07, dur), {
    filterType: 'lowpass',
    freq: 260,
    q: 0.7,
    gain: gain * velocity * 0.24,
    attack: 0.003,
  });
}

function tablaDayan(c, t, velocity, opts = {}) {
  const { freq = 385, dur = 0.24, gain = 0.45, click = 0.16, harmonic = 2 } = opts;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq * 1.07, t);
  osc.frequency.exponentialRampToValueAtTime(freq, t + 0.016);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * velocity, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(t);
  osc.stop(t + dur + 0.04);

  if (harmonic) {
    const o2 = c.createOscillator();
    const g2 = c.createGain();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * harmonic, t);
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(gain * velocity * 0.22, t + 0.002);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.55);
    o2.connect(g2);
    g2.connect(masterGain);
    o2.start(t);
    o2.stop(t + dur * 0.6 + 0.03);
  }

  if (click > 0) {
    makeNoise(c, t, 0.018, {
      filterType: 'bandpass',
      freq: freq * 3.2,
      q: 1.6,
      gain: click * velocity,
      attack: 0.001,
    });
  }
}

export function playTabla(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;

  switch (pad) {
    case 'dha':
      tablaBayan(c, t, velocity, { start: 126, end: 70, dur: 0.62, gain: 0.6 });
      tablaDayan(c, t, velocity, { freq: 365, dur: 0.3, gain: 0.4, click: 0.15 });
      break;
    case 'dhin':
      tablaBayan(c, t, velocity, { start: 112, end: 64, dur: 0.72, gain: 0.56 });
      tablaDayan(c, t, velocity, { freq: 320, dur: 0.42, gain: 0.34, click: 0.07 });
      break;
    case 'na':
      tablaDayan(c, t, velocity, { freq: 470, dur: 0.16, gain: 0.42, click: 0.18, harmonic: 2 });
      break;
    case 'tin':
      tablaDayan(c, t, velocity, { freq: 410, dur: 0.38, gain: 0.34, click: 0.08, harmonic: 2.01 });
      break;
    case 'ta':
      tablaDayan(c, t, velocity, { freq: 520, dur: 0.14, gain: 0.4, click: 0.2, harmonic: 2.4 });
      break;
    case 'ge':
      tablaBayan(c, t, velocity, { start: 108, end: 62, dur: 0.56, gain: 0.64 });
      break;
    case 'ke':
      tablaBayan(c, t, velocity, { start: 150, end: 84, dur: 0.2, gain: 0.4 });
      makeNoise(c, t, 0.025, {
        filterType: 'bandpass',
        freq: 700,
        q: 1.2,
        gain: 0.13 * velocity,
        attack: 0.001,
      });
      break;
    case 'tirakita': {
      const strokes = [
        { dt: 0, freq: 520, dur: 0.09, gain: 0.26, click: 0.13, harmonic: 2.4 },
        { dt: 0.055, freq: 470, dur: 0.09, gain: 0.24, click: 0.12, harmonic: 2 },
        { dt: 0.11, freq: 520, dur: 0.09, gain: 0.26, click: 0.13, harmonic: 2.4 },
        { dt: 0.165, freq: 430, dur: 0.2, gain: 0.32, click: 0.12, harmonic: 2 },
      ];
      for (const s of strokes) tablaDayan(c, t + s.dt, velocity, s);
      break;
    }
    default:
      break;
  }
}

// ---------- Bass Guitar (fat fingerstyle synth bass) ----------
export function playBass(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 0.92;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.5 * velocity, t + 0.008);
  env.gain.setValueAtTime(0.4 * velocity, t + 0.12);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(masterGain);

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.setValueAtTime(5.5, t);
  lp.frequency.setValueAtTime(Math.min(2600, f * 14 + 420), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(140, f * 3), t + 0.28);
  lp.connect(env);

  const voices = [
    { type: 'sawtooth', ratio: 1, gain: 0.44, detune: 0 },
    { type: 'triangle', ratio: 1, gain: 0.5, detune: -4 },
    { type: 'square', ratio: 0.5, gain: 0.26, detune: 0 },
    { type: 'sawtooth', ratio: 1, gain: 0.24, detune: 7 },
  ];
  for (const v of voices) {
    const osc = c.createOscillator();
    osc.type = v.type;
    osc.detune.value = v.detune;
    osc.frequency.setValueAtTime(f * v.ratio * 1.03, t);
    osc.frequency.exponentialRampToValueAtTime(f * v.ratio, t + 0.035);
    const g = c.createGain();
    g.gain.value = v.gain;
    osc.connect(g);
    g.connect(lp);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Finger pluck thump.
  makeNoise(c, t, 0.022, {
    filterType: 'bandpass',
    freq: 1500,
    q: 1.1,
    gain: 0.06 * velocity,
    attack: 0.001,
  });

  // Short octave harmonic for extra definition on small speakers.
  const oct = c.createOscillator();
  const og = c.createGain();
  oct.type = 'sine';
  oct.frequency.value = f * 2;
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.1 * velocity, t + 0.012);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  oct.connect(og);
  og.connect(masterGain);
  oct.start(t);
  oct.stop(t + 0.4);
}

// ---------- Saxophone (breathy reed with growl and vibrato) ----------
export function playSax(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 1.15;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.34 * velocity, t + 0.045);
  env.gain.setValueAtTime(0.3 * velocity, t + dur * 0.6);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(masterGain);

  // Two peaking filters carve the reedy, vocal jazz-sax formants.
  const peak1 = c.createBiquadFilter();
  peak1.type = 'peaking';
  peak1.frequency.value = 1100;
  peak1.Q.value = 1.3;
  peak1.gain.value = 9;
  const peak2 = c.createBiquadFilter();
  peak2.type = 'peaking';
  peak2.frequency.value = 2500;
  peak2.Q.value = 1.8;
  peak2.gain.value = 6;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(6500, f * 8 + 1500);
  lp.Q.value = 0.7;
  peak1.connect(peak2);
  peak2.connect(lp);
  lp.connect(env);

  // Scoop up into pitch, then bloom with a lazy vibrato.
  const lfo = c.createOscillator();
  lfo.frequency.value = 5.4;
  const lfoDepth = c.createGain();
  lfoDepth.gain.setValueAtTime(0, t);
  lfoDepth.gain.linearRampToValueAtTime(f * 0.009, t + 0.34);
  lfo.connect(lfoDepth);
  lfo.start(t);
  lfo.stop(t + dur + 0.05);

  const voices = [
    { type: 'sawtooth', ratio: 1, gain: 0.55, detune: 0 },
    { type: 'square', ratio: 1, gain: 0.18, detune: 5 },
    { type: 'triangle', ratio: 1, gain: 0.2, detune: -4 },
  ];
  for (const v of voices) {
    const osc = c.createOscillator();
    osc.type = v.type;
    osc.detune.value = v.detune;
    osc.frequency.setValueAtTime(f * v.ratio * 0.94, t);
    osc.frequency.exponentialRampToValueAtTime(f * v.ratio, t + 0.09);
    lfoDepth.connect(osc.frequency);
    const g = c.createGain();
    g.gain.value = v.gain;
    osc.connect(g);
    g.connect(peak1);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Breath / reed air.
  makeNoise(c, t, 0.45, {
    filterType: 'bandpass',
    freq: Math.min(3800, f * 3.2 + 800),
    q: 2.6,
    gain: 0.06 * velocity,
    attack: 0.03,
  });

  // Warm sub-octave growl.
  const sub = c.createOscillator();
  const sg = c.createGain();
  sub.type = 'sawtooth';
  sub.frequency.value = f * 0.5;
  sg.gain.setValueAtTime(0.0001, t);
  sg.gain.exponentialRampToValueAtTime(0.08 * velocity, t + 0.08);
  sg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.8);
  sub.connect(sg);
  sg.connect(env);
  sub.start(t);
  sub.stop(t + dur + 0.05);
}

// ---------- Trumpet (bright brassy blat) ----------
export function playTrumpet(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 0.85;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.36 * velocity, t + 0.025);
  env.gain.setValueAtTime(0.3 * velocity, t + dur * 0.55);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(masterGain);

  // Brass "blat": filter snaps open fast, then settles into a golden glow.
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.setValueAtTime(3.2, t);
  lp.frequency.setValueAtTime(600, t);
  lp.frequency.exponentialRampToValueAtTime(Math.min(7000, f * 10 + 2200), t + 0.05);
  lp.frequency.exponentialRampToValueAtTime(Math.min(4200, f * 5 + 1200), t + 0.3);
  lp.connect(env);

  const lfo = c.createOscillator();
  lfo.frequency.value = 5.8;
  const lfoDepth = c.createGain();
  lfoDepth.gain.setValueAtTime(0, t);
  lfoDepth.gain.linearRampToValueAtTime(f * 0.007, t + 0.3);
  lfo.connect(lfoDepth);
  lfo.start(t);
  lfo.stop(t + dur + 0.05);

  const voices = [
    { type: 'sawtooth', ratio: 1, gain: 0.5, detune: -4 },
    { type: 'square', ratio: 1, gain: 0.22, detune: 4 },
    { type: 'triangle', ratio: 1, gain: 0.26, detune: 0 },
    { type: 'sine', ratio: 2, gain: 0.08, detune: 0 },
  ];
  for (const v of voices) {
    const osc = c.createOscillator();
    osc.type = v.type;
    osc.detune.value = v.detune;
    osc.frequency.setValueAtTime(f * v.ratio * 0.965, t);
    osc.frequency.exponentialRampToValueAtTime(f * v.ratio, t + 0.045);
    lfoDepth.connect(osc.frequency);
    const g = c.createGain();
    g.gain.value = v.gain;
    osc.connect(g);
    g.connect(lp);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Air through the bell and a sparkle at the attack.
  makeNoise(c, t, 0.1, {
    filterType: 'bandpass',
    freq: Math.min(4200, f * 4 + 900),
    q: 1.8,
    gain: 0.05 * velocity,
    attack: 0.01,
  });
  makeNoise(c, t, 0.035, {
    filterType: 'highpass',
    freq: 5200,
    gain: 0.025 * velocity,
    attack: 0.002,
  });
}

// ---------- Harmonium (hand-pumped reed organ with Sa–Pa drone) ----------
export function playHarmonium(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const dur = 1.5;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.26 * velocity, t + 0.055);
  env.gain.setValueAtTime(0.24 * velocity, t + 0.9);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(masterGain);

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(3200, f * 7 + 700);
  lp.Q.value = 0.9;
  lp.connect(env);

  // Gentle bellows shimmer.
  const lfo = c.createOscillator();
  lfo.frequency.value = 4.6;
  const lfoDepth = c.createGain();
  lfoDepth.gain.value = f * 0.0035;
  lfo.connect(lfoDepth);
  lfo.start(t);
  lfo.stop(t + dur + 0.05);

  const voices = [
    { type: 'sawtooth', ratio: 1, gain: 0.42, detune: -6 },
    { type: 'square', ratio: 1, gain: 0.16, detune: 6 },
    { type: 'triangle', ratio: 1, gain: 0.32, detune: 0 },
    { type: 'sawtooth', ratio: 2, gain: 0.1, detune: 3 },
    { type: 'triangle', ratio: 0.5, gain: 0.22, detune: 0 },
  ];
  for (const v of voices) {
    const osc = c.createOscillator();
    osc.type = v.type;
    osc.detune.value = v.detune;
    osc.frequency.setValueAtTime(f * v.ratio, t);
    lfoDepth.connect(osc.frequency);
    const g = c.createGain();
    g.gain.value = v.gain;
    osc.connect(g);
    g.connect(lp);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Tanpura-like Sa–Pa drone underneath for that unmistakable warmth.
  for (const [ratio, gain] of [[0.5, 0.16], [0.75, 0.0875]]) {
    const drone = c.createOscillator();
    drone.type = 'sawtooth';
    drone.frequency.value = f * ratio;
    const dlp = c.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = Math.min(1500, f * 3);
    const dg = c.createGain();
    dg.gain.setValueAtTime(0.0001, t);
    dg.gain.exponentialRampToValueAtTime(gain * velocity, t + 0.12);
    dg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    drone.connect(dlp);
    dlp.connect(dg);
    dg.connect(masterGain);
    drone.start(t);
    drone.stop(t + dur + 0.05);
  }

  // Bellows breath.
  makeNoise(c, t, 0.35, {
    filterType: 'bandpass',
    freq: Math.min(1800, f * 2 + 400),
    q: 1.1,
    gain: 0.025 * velocity,
    attack: 0.06,
  });
}
