// Synthesized instrument engine for the Music Room.
// Uses the Web Audio API so every instrument works offline with no audio files.

import { INSTRUMENT_DEFAULTS, getInstrumentSettings } from './instrumentSettings.js';

const MUTE_KEY = 'freeforge_music_muted';
const VOLUME_KEY = 'freeforge_music_volume';

let ctx = null;
let masterGain = null;
let compressor = null;
let noiseBuffer = null;
let streamDest = null;
const guitarBuffers = new Map();
let playbackBus = null;
let playbackPanner = null;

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

function getOutput() {
  return playbackBus || masterGain;
}

export function setPlaybackBus({ pan = 0 } = {}) {
  const c = getCtx();
  if (!c || !masterGain) { playbackBus = null; playbackPanner = null; return; }
  const p = Math.max(-1, Math.min(1, Number(pan) || 0));
  try {
    if (!playbackPanner) {
      playbackPanner = c.createStereoPanner ? c.createStereoPanner() : null;
      if (playbackPanner) {
        playbackPanner.connect(getOutput());
        playbackBus = playbackPanner;
      } else {
        playbackBus = masterGain;
      }
    }
    if (playbackPanner) playbackPanner.pan.setValueAtTime(p, c.currentTime);
  } catch {
    playbackBus = masterGain;
    playbackPanner = null;
  }
}

export function clearPlaybackBus() {
  playbackBus = null;
  // keep panner node around (connected) is harmless, but reset pan
  try { if (playbackPanner && ctx) playbackPanner.pan.setValueAtTime(0, ctx.currentTime); } catch {}
}

export function setMasterLimiter({ threshold = -14, ratio = 5 } = {}) {
  if (!compressor) return;
  try {
    if (typeof threshold === 'number') compressor.threshold.value = Math.max(-60, Math.min(0, threshold));
    if (typeof ratio === 'number') compressor.ratio.value = Math.max(1, Math.min(20, ratio));
  } catch {}
}

export function getMasterLimiter() {
  if (!compressor) return { threshold: -14, ratio: 5 };
  return { threshold: compressor.threshold.value, ratio: compressor.ratio.value };
}

// ---------- WAV capture (live PCM tap) ----------
let wavNode = null;
let wavSilent = null;
let wavBuffersL = [];
let wavBuffersR = [];
let wavLen = 0;
let wavSampleRate = 44100;
let wavCapturing = false;

export function startWavCapture() {
  const c = getCtx();
  if (!c || !compressor) return false;
  stopWavCapture();
  try {
    wavSampleRate = c.sampleRate || 44100;
    wavBuffersL = []; wavBuffersR = []; wavLen = 0; wavCapturing = true;
    const proc = c.createScriptProcessor(4096, 2, 2);
    const silent = c.createGain();
    silent.gain.value = 0;
    proc.onaudioprocess = (e) => {
      if (!wavCapturing) return;
      const l = e.inputBuffer.getChannelData(0);
      const r = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData(1) : l;
      wavBuffersL.push(new Float32Array(l));
      wavBuffersR.push(new Float32Array(r));
      wavLen += l.length;
    };
    compressor.connect(proc);
    proc.connect(silent);
    silent.connect(c.destination);
    wavNode = proc;
    wavSilent = silent;
  } catch (e) {
    console.error('WAV capture failed', e);
    wavCapturing = false; wavNode = null; wavSilent = null;
    return false;
  }
  return true;
}

export function stopWavCapture() {
  wavCapturing = false;
  try { if (wavNode) wavNode.disconnect(); } catch {}
  try { if (wavSilent) wavSilent.disconnect(); } catch {}
  try { if (compressor && wavNode) compressor.disconnect(wavNode); } catch {}
  wavNode = null;
  wavSilent = null;
}

export function exportWavBlob() {
  const length = wavLen;
  const sr = wavSampleRate;
  const dataLen = length * 2 * 2;
  const buffer = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buffer);
  const writeStr = (off, str) => { for (let i=0;i<str.length;i++) view.setUint8(off+i, str.charCodeAt(i)); };
  writeStr(0,'RIFF'); view.setUint32(4, 36 + dataLen, true); writeStr(8,'WAVE');
  writeStr(12,'fmt '); view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,2,true);
  view.setUint32(24,sr,true); view.setUint32(28,sr*4,true); view.setUint16(32,4,true); view.setUint16(34,16,true);
  writeStr(36,'data'); view.setUint32(40,dataLen,true);
  let offset = 44;
  for (let i=0; i<wavBuffersL.length; i++) {
    const l = wavBuffersL[i], r = wavBuffersR[i] || l;
    for (let j=0; j<l.length; j++) {
      let sl = Math.max(-1, Math.min(1, l[j])); let srr = Math.max(-1, Math.min(1, r[j]));
      view.setInt16(offset, sl < 0 ? sl * 0x8000 : sl * 0x7FFF, true); offset += 2;
      view.setInt16(offset, srr < 0 ? srr * 0x8000 : srr * 0x7FFF, true); offset += 2;
    }
  }
  wavBuffersL = []; wavBuffersR = []; wavLen = 0;
  return new Blob([buffer], { type: 'audio/wav' });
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

// ---------- Per-instrument settings helpers ----------
// Read the live settings for an instrument and derive the multipliers each
// synth needs. Everything is normalised so defaults reproduce the original
// (pre-controls) sound exactly.
function ctl(id) {
  const s = getInstrumentSettings(id);
  const d = INSTRUMENT_DEFAULTS[id] || {};
  const defaultVol = d.volume || 85;
  const defaultTone = d.tone ?? 75;
  return {
    s,
    vol: Math.max(0, (s.volume ?? defaultVol) / defaultVol),
    tone: (0.3 + 1.4 * ((s.tone ?? defaultTone) / 100)) / (0.3 + 1.4 * (defaultTone / 100)),
    cents: (s.tune ?? 0) / 100,
    tuneRate: Math.pow(2, (s.tune ?? 0) / 1200),
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Shared algorithmic reverb (stereo impulse) fed by per-note sends.
let reverbInput = null;
function getReverbSend(c) {
  if (reverbInput) return reverbInput;
  const conv = c.createConvolver();
  const seconds = 1.9;
  const length = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, length, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 2.4);
      data[i] = (Math.random() * 2 - 1) * decay;
    }
  }
  conv.buffer = buf;
  const wet = c.createGain();
  wet.gain.value = 0.9;
  conv.connect(wet);
  wet.connect(getOutput());
  reverbInput = c.createGain();
  reverbInput.gain.value = 1;
  reverbInput.connect(conv);
  return reverbInput;
}

function sendReverb(c, source, pct) {
  const amount = Number(pct) || 0;
  if (amount <= 0.5) return;
  const send = c.createGain();
  send.gain.value = Math.pow(amount / 100, 1.15) * 1.1;
  source.connect(send);
  send.connect(getReverbSend(c));
}

function makeNoise(c, t, duration, opts = {}) {
  const {
    filterType = 'highpass',
    freq = 1000,
    q = 0.8,
    gain = 0.3,
    attack = 0.002,
    dest = masterGain,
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
  g.connect(dest);
  src.start(t, Math.random() * 1.5);
  src.stop(t + duration + 0.06);
}

// ---------- Piano ----------
// Live piano voices: press = note on, release = damper falls (unless the
// sustain pedal is down). Recorded/playback notes use playPiano() which rings
// out naturally like a note held until its decay finishes.
let pianoPedalDown = false;
const pianoHeld = new Map(); // midi -> voice held by a key
const pianoPedalVoices = new Set(); // voices released while the pedal is down

function holdGainAt(g, now) {
  if (typeof g.cancelAndHoldAtTime === 'function') {
    try { g.cancelAndHoldAtTime(now); return; } catch { /* fall through */ }
  }
  const v = Math.max(g.value || 0, 0.0001);
  try { g.cancelScheduledValues(now); } catch { /* ignore */ }
  g.setValueAtTime(v, now);
}

function startPianoVoice(c, midi, velocity, t) {
  const { s, vol, tone, cents } = ctl('piano');
  const f = midiToFreq(midi + cents);
  const sustain = clamp((s.sustain ?? 65) / 65, 0.35, 2);
  const ring = (2.8 - Math.min(1.0, Math.max(0, (midi - 48) * 0.018))) * sustain;

  const bus = c.createGain();
  bus.gain.value = 0.42 * velocity * vol;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(5200, f * 8 + 1500) * tone, t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(300, (f * 2 + 300) * tone), t + ring);
  bus.connect(lp);
  lp.connect(getOutput());
  sendReverb(c, lp, s.reverb);

  const partials = [
    [1, 0.55, 'triangle', 1],
    [1.002, 0.22, 'sine', 0.92],
    [2, 0.16, 'sine', 0.55],
    [3, 0.07, 'sine', 0.33],
    [4.01, 0.035, 'sine', 0.24],
  ];
  const oscs = [];
  for (const [ratio, gain, type, dRatio] of partials) {
    const osc = c.createOscillator();
    const g = c.createGain();
    const decay = ring * dRatio;
    osc.type = type;
    osc.frequency.setValueAtTime(f * ratio, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + decay + 0.05);
    oscs.push(osc);
  }
  // Hammer thump
  makeNoise(c, t, 0.035, {
    filterType: 'bandpass',
    freq: Math.min(3500, f * 3 + 1200),
    q: 1.2,
    gain: 0.06 * velocity,
    attack: 0.001,
  });
  return { c, bus, oscs, start: t, damped: false };
}

function dampPianoVoice(voice, seconds = 0.12) {
  if (!voice || voice.damped) return;
  voice.damped = true;
  const c = voice.c;
  const now = Math.max(c.currentTime, voice.start);
  const rel = Math.max(0.02, seconds);
  const g = voice.bus.gain;
  holdGainAt(g, now);
  try { g.exponentialRampToValueAtTime(0.0001, now + rel); } catch { /* ignore */ }
  for (const o of voice.oscs) {
    try { o.stop(now + rel + 0.04); } catch { /* ignore */ }
  }
}

// One-shot ringing note used for playback/recording (no key release needed).
export function playPiano(midi, velocity = 1, when = 0) {
  velocity = clamp(Number(velocity) || 0, 0, 1);
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  startPianoVoice(c, midi, velocity, t);
}

// Live key press: start a voice and keep it until pianoNoteOff / pedal up.
export function pianoNoteOn(midi, velocity = 1) {
  velocity = clamp(Number(velocity) || 0, 0, 1);
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const existing = pianoHeld.get(midi);
  if (existing) {
    dampPianoVoice(existing, 0.03);
    pianoHeld.delete(midi);
  }
  pianoHeld.set(midi, startPianoVoice(c, midi, velocity, c.currentTime));
}

// Live key release: damp the note, or let it ring if the pedal is down.
export function pianoNoteOff(midi) {
  const voice = pianoHeld.get(midi);
  if (!voice) return;
  pianoHeld.delete(midi);
  if (pianoPedalDown) {
    pianoPedalVoices.add(voice);
  } else {
    dampPianoVoice(voice, 0.1);
  }
}

export function setPianoSustain(on) {
  const next = !!on;
  if (pianoPedalDown === next) return pianoPedalDown;
  pianoPedalDown = next;
  if (!next) {
    pianoPedalVoices.forEach(v => dampPianoVoice(v, 0.28));
    pianoPedalVoices.clear();
  }
  return pianoPedalDown;
}

export function getPianoSustain() { return pianoPedalDown; }

// Panic / stop: damp every live piano voice immediately.
export function releaseAllPiano() {
  pianoHeld.forEach(v => dampPianoVoice(v, 0.05));
  pianoHeld.clear();
  pianoPedalVoices.forEach(v => dampPianoVoice(v, 0.12));
  pianoPedalVoices.clear();
  pianoPedalDown = false;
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
  const { s, vol, tone, tuneRate } = ctl('guitar');
  const base = when > 0 ? when : c.currentTime;
  const t = Math.max(base + Math.max(0, delay), c.currentTime);
  const f = midiToFreq(midi);
  const sustain = clamp((s.sustain ?? 70) / 70, 0.4, 1.8);
  const src = c.createBufferSource();
  src.buffer = getGuitarBuffer(c, midi);
  src.playbackRate.value = tuneRate;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(9000, (f * 8 + 900) * tone);
  lp.Q.value = 0.6;
  const g = c.createGain();
  const peak = 0.5 * velocity * vol;
  const ring = clamp(0.5 + 1.5 * sustain, 0.2, 2.1);
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
  src.connect(lp);
  lp.connect(g);
  g.connect(getOutput());
  sendReverb(c, g, s.reverb);
  src.start(t);
  makeNoise(c, t, 0.02, {
    filterType: 'bandpass',
    freq: 2200,
    q: 1,
    gain: 0.045 * velocity * vol,
    attack: 0.001,
  });
}

export function playGuitarChord(midis, stagger = 0.035, velocity = 1, when = 0) {
  if (!Array.isArray(midis)) return;
  const c = getCtx();
  if (!c) return;
  const { s } = ctl('guitar');
  const spread = clamp(Number(s.strum ?? stagger * 1000), 0, 120) / 1000;
  const base = when > 0 ? when : c.currentTime;
  midis.forEach((m, i) => {
    playGuitar(m, (i === 0 ? 1 : 0.82) * velocity, i * spread, base);
  });
}

// ---------- Xylophone ----------
export function playXylophone(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents } = ctl('xylophone');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const scale = Math.max(0.55, 1 - (midi - 60) * 0.012);
  const decayMul = clamp((s.decay ?? 70) / 70, 0.25, 1.9);

  const bus = c.createGain();
  bus.gain.value = 0.55 * velocity * vol;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(14000, 2600 + 120 * (s.tone ?? 78));
  bus.connect(lp);
  lp.connect(getOutput());
  sendReverb(c, lp, s.reverb);

  const partials = [
    [1, 0.55, 'sine', 0.75 * scale],
    [1, 0.22, 'triangle', 0.5 * scale],
    [3, 0.2, 'sine', 0.18 * scale],
    [6.1, 0.06, 'sine', 0.08 * scale],
  ];
  for (const [ratio, gain, type, decay] of partials) {
    const ring = clamp(decay * decayMul, 0.03, 2.4);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f * ratio, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + ring + 0.04);
  }
  // Mallet click
  makeNoise(c, t, 0.02, {
    filterType: 'highpass',
    freq: 2500 * tone,
    gain: 0.08 * velocity * vol,
    attack: 0.001,
  });
}

// ---------- Flute / Bansuri ----------
export function playFlute(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents } = ctl('flute');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const dur = 1.25;
  const breathAmt = clamp((s.breath ?? 50) / 50, 0, 2.2);
  const vibAmt = clamp((s.vibrato ?? 55) / 55, 0, 2.2);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.28 * velocity * vol, t + 0.07);
  env.gain.setValueAtTime(0.28 * velocity * vol, t + dur * 0.7);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(10000, (f * 6 + 600) * tone), t);
  env.connect(lp);
  lp.connect(getOutput());
  sendReverb(c, lp, s.reverb);

  // Gentle breath vibrato
  const lfo = c.createOscillator();
  lfo.frequency.value = 5.2;
  const lfoGain = c.createGain();
  lfoGain.gain.value = f * 0.005 * vibAmt;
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
  ng.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.035 * velocity * vol * breathAmt), t + 0.05);
  ng.gain.setValueAtTime(Math.max(0.0002, 0.03 * velocity * vol * breathAmt), t + dur * 0.65);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  nSrc.connect(nf);
  nf.connect(ng);
  ng.connect(getOutput());
  nSrc.start(t, Math.random() * 1.5);
  nSrc.stop(t + dur + 0.05);
}

// ---------- Violin ----------
export function playViolin(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents } = ctl('violin');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const sustain = clamp((s.sustain ?? 70) / 70, 0.35, 1.9);
  const dur = 1.45 * sustain;
  const vibAmt = clamp((s.vibrato ?? 55) / 55, 0, 2.2);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.4 * velocity * vol, t + 0.12);
  env.gain.setValueAtTime(0.4 * velocity * vol, t + dur * 0.72);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(9000, (f * 5 + 800) * tone), t);
  lp.Q.value = 0.8;
  env.connect(lp);
  lp.connect(getOutput());
  sendReverb(c, lp, s.reverb);

  // Expressive vibrato that blooms after the bow attack
  const lfo = c.createOscillator();
  lfo.frequency.value = 5.6;
  const lfoGain = c.createGain();
  lfoGain.gain.setValueAtTime(0, t);
  lfoGain.gain.linearRampToValueAtTime(f * 0.007 * vibAmt, t + 0.3);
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
  ng.connect(getOutput());
  nSrc.start(t, Math.random() * 1.5);
  nSrc.stop(t + dur + 0.05);
}

// ---------- Drums ----------
export function playDrum(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, tuneRate } = ctl('drums');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;

  // Shared kit bus so Volume / Tone / Reverb apply to every drum.
  const bus = c.createGain();
  bus.gain.value = vol;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = clamp((500 + 140 * (s.tone ?? 80)) * tone, 700, 16000);
  lp.Q.value = 0.5;
  bus.connect(lp);
  lp.connect(getOutput());
  sendReverb(c, lp, s.reverb);

  const punch = clamp((s.punch ?? 55) / 100, 0, 1);
  const durMul = clamp(1.55 - 0.95 * punch, 0.45, 1.7);
  const p = tuneRate;

  switch (pad) {
    case 'kick': {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150 * p, t);
      osc.frequency.exponentialRampToValueAtTime(45 * p, t + 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1.0 * velocity, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45 * durMul);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.5 * durMul);
      makeNoise(c, t, 0.02, { filterType: 'highpass', freq: 1200 * p, gain: 0.12 * velocity, attack: 0.001, dest: bus });
      break;
    }
    case 'snare': {
      makeNoise(c, t, 0.22 * durMul, { filterType: 'bandpass', freq: 1800 * p, q: 0.8, gain: 0.55 * velocity, attack: 0.001, dest: bus });
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185 * p, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.24 * velocity, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13 * durMul);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.16 * durMul);
      break;
    }
    case 'hihat':
      makeNoise(c, t, 0.06 * Math.max(0.5, durMul), { filterType: 'highpass', freq: 7500 * p, gain: 0.34 * velocity, attack: 0.001, dest: bus });
      break;
    case 'openhat':
      makeNoise(c, t, 0.38 * durMul, { filterType: 'highpass', freq: 6200 * p, gain: 0.3 * velocity, attack: 0.002, dest: bus });
      break;
    case 'lowtom': {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145 * p, t);
      osc.frequency.exponentialRampToValueAtTime(72 * p, t + 0.22);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.75 * velocity, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42 * durMul);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.46 * durMul);
      makeNoise(c, t, 0.03, { filterType: 'lowpass', freq: 900 * p, gain: 0.08 * velocity, attack: 0.001, dest: bus });
      break;
    }
    case 'hitom': {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(245 * p, t);
      osc.frequency.exponentialRampToValueAtTime(120 * p, t + 0.18);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.65 * velocity, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32 * durMul);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.36 * durMul);
      makeNoise(c, t, 0.025, { filterType: 'lowpass', freq: 1200 * p, gain: 0.07 * velocity, attack: 0.001, dest: bus });
      break;
    }
    case 'clap': {
      for (let i = 0; i < 4; i++) {
        const offset = i * 0.012;
        makeNoise(c, t + offset, 0.065, {
          filterType: 'bandpass', freq: 1300 * p, q: 1.0, gain: 0.22 * velocity, attack: 0.001, dest: bus,
        });
      }
      makeNoise(c, t + 0.045, 0.2, {
        filterType: 'bandpass', freq: 1200 * p, q: 0.9, gain: 0.18 * velocity, attack: 0.004, dest: bus,
      });
      break;
    }
    case 'crash': {
      makeNoise(c, t, 1.15 * durMul, { filterType: 'highpass', freq: 4800 * p, gain: 0.32 * velocity, attack: 0.002, dest: bus });
      makeNoise(c, t, 0.9 * durMul, { filterType: 'bandpass', freq: 7500 * p, q: 0.5, gain: 0.12 * velocity, attack: 0.002, dest: bus });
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
  const { s, vol, tone, cents } = ctl('neon');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const dur = 0.95;
  const sweep = clamp((s.sweep ?? 60) / 100, 0, 1);
  const echo = clamp((s.echo ?? 45) / 100, 0, 1);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.36 * velocity * vol, t + 0.008);
  env.gain.setValueAtTime(0.36 * velocity * vol, t + 0.16);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(getOutput());
  sendReverb(c, env, s.reverb);

  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.setValueAtTime(9, t);
  filter.frequency.setValueAtTime(Math.min(11500, (f * (6 + 10 * sweep) + 900) * tone), t);
  filter.frequency.exponentialRampToValueAtTime(Math.max(160, (f * (4 - 2.5 * sweep) + 200) * tone), t + 0.35);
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
  feedback.gain.setValueAtTime(0.08 + 0.55 * echo, t);
  feedback.gain.setValueAtTime(0, t + dur + 1.25);
  const wet = c.createGain();
  wet.gain.value = 0.08 + 0.36 * echo;
  env.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(getOutput());

  makeNoise(c, t, 0.12, {
    filterType: 'highpass',
    freq: 3200 * tone,
    q: 0.7,
    gain: 0.045 * velocity * vol,
    attack: 0.002,
  });
}

// ---------- Theremin (eerie cosmic singing + slow glide) ----------
export function playTheremin(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents } = ctl('theremin');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const dur = 1.55;
  const vibAmt = clamp((s.vibrato ?? 60) / 60, 0, 2.2);
  const glide = clamp((s.glide ?? 55) / 55, 0, 1.8);
  const scoopTime = 0.02 + 0.22 * glide;
  const scoopRatio = 1 - 0.07 * Math.min(1.4, glide);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.32 * velocity * vol, t + 0.16);
  env.gain.setValueAtTime(0.32 * velocity * vol, t + dur * 0.68);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(9000, (f * 6 + 1100) * tone), t);
  lp.Q.value = 1.3;
  env.connect(lp);
  lp.connect(getOutput());
  sendReverb(c, lp, s.reverb);

  // Wide, blooming vibrato — the signature theremin wobble.
  const lfo = c.createOscillator();
  lfo.frequency.value = 6.1;
  const lfoGain = c.createGain();
  lfoGain.gain.setValueAtTime(0, t);
  lfoGain.gain.linearRampToValueAtTime(f * 0.012 * vibAmt, t + 0.38);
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
    osc.frequency.setValueAtTime(f * v.ratio * scoopRatio, t);
    osc.frequency.exponentialRampToValueAtTime(f * v.ratio, t + scoopTime);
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
    freq: Math.min(8000, f * 3 * tone),
    q: 2.4,
    gain: 0.035 * velocity * vol,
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
  const { s, vol, tone, tuneRate } = ctl('sitar');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi);
  const buzz = clamp((s.buzz ?? 60) / 60, 0.15, 2.2);
  const bend = clamp((s.bend ?? 50) / 100, 0, 1);

  const src = c.createBufferSource();
  src.buffer = getSitarBuffer(c, midi);
  // Meend: start slightly sharp and glide into the note.
  src.playbackRate.setValueAtTime((1 + 0.11 * bend) * tuneRate, t);
  src.playbackRate.exponentialRampToValueAtTime(tuneRate, t + 0.04 + 0.18 * bend);

  const drive = c.createGain();
  drive.gain.value = 1.65 * buzz;
  const shaper = c.createWaveShaper();
  shaper.curve = getSitarCurve();
  shaper.oversample = '2x';

  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 150;

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 1.2;
  lp.frequency.setValueAtTime(Math.min(12000, (f * 9 + 1600) * tone), t);
  lp.frequency.exponentialRampToValueAtTime(Math.min(9000, (f * 4.5 + 900) * tone), t + 0.7);

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.42 * velocity * vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.15 * velocity * vol, t + 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.68);

  src.connect(drive);
  drive.connect(shaper);
  shaper.connect(hp);
  hp.connect(lp);
  lp.connect(g);
  g.connect(getOutput());
  sendReverb(c, g, s.reverb);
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
    og.gain.exponentialRampToValueAtTime(gain * velocity * vol * buzz, t + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(og);
    og.connect(getOutput());
    osc.start(t);
    osc.stop(t + decay + 0.04);
  }

  // Buzzing jawari accent at the pluck.
  makeNoise(c, t, 0.04, {
    filterType: 'bandpass',
    freq: Math.min(8000, (f * 4 + 900) * tone),
    q: 4,
    gain: 0.05 * velocity * vol * buzz,
    attack: 0.001,
  });
}

// ---------- 8-Bit Arcade (square-wave power-up arpeggio) ----------
export function playArcade(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents } = ctl('arcade');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const speed = clamp((s.speed ?? 60) / 60, 0.25, 3);

  const stepLen = 0.055 / speed;
  const steps = [1, 1.26, 1.5, 2, 2]; // major arpeggio, then hold the octave
  const holdAt = t + (steps.length - 1) * stepLen;
  const endAt = holdAt + 0.6 * clamp(speed, 0.6, 1.4);
  const stopAt = endAt + 0.04;

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.2 * velocity * vol, t + 0.004);
  env.gain.setValueAtTime(0.2 * velocity * vol, holdAt);
  env.gain.exponentialRampToValueAtTime(0.0001, endAt);

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(15000, 5600 * tone);
  lp.Q.value = 0.7;
  lp.connect(env);
  env.connect(getOutput());
  sendReverb(c, env, s.reverb);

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
  lead.stop(stopAt);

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
  sub.stop(stopAt);

  makeNoise(c, t, 0.035, {
    filterType: 'highpass',
    freq: 6200 * tone,
    q: 0.6,
    gain: 0.05 * velocity * vol,
    attack: 0.001,
  });
}

// ============================================================
// World & stage favourites: Tabla, Bass Guitar, Saxophone,
// Trumpet, Harmonium
// ============================================================

// ---------- Tabla (bayan + dayan hand drums) ----------
function tablaBayan(c, t, velocity, opts = {}) {
  const {
    start = 118, end = 68, dur: baseDur = 0.55, gain = 0.62,
    durMul = 1, gainMul = 1, pitch = 1, dest = masterGain,
  } = opts;
  const dur = baseDur * durMul;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(start * pitch, t);
  osc.frequency.exponentialRampToValueAtTime(end * pitch, t + Math.min(0.24, dur * 0.5));
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * velocity * gainMul), t + 0.009);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(t);
  osc.stop(t + dur + 0.05);

  // Faint second harmonic gives the skin its low growl.
  const osc2 = c.createOscillator();
  const g2 = c.createGain();
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(start * 2 * pitch, t);
  osc2.frequency.exponentialRampToValueAtTime(end * 2 * pitch, t + Math.min(0.22, dur * 0.5));
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * velocity * gainMul * 0.2), t + 0.006);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.6);
  osc2.connect(g2);
  g2.connect(dest);
  osc2.start(t);
  osc2.stop(t + dur * 0.6 + 0.05);

  makeNoise(c, t, Math.min(0.07, dur), {
    filterType: 'lowpass',
    freq: 260 * pitch,
    q: 0.7,
    gain: Math.max(0.0002, gain * velocity * gainMul * 0.24),
    attack: 0.003,
    dest,
  });
}

function tablaDayan(c, t, velocity, opts = {}) {
  const {
    freq = 385, dur: baseDur = 0.24, gain = 0.45, click = 0.16, harmonic = 2,
    durMul = 1, gainMul = 1, pitch = 1, dest = masterGain,
  } = opts;
  const dur = baseDur * durMul;
  const f = freq * pitch;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(f * 1.07, t);
  osc.frequency.exponentialRampToValueAtTime(f, t + 0.016);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * velocity * gainMul), t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(t);
  osc.stop(t + dur + 0.04);

  if (harmonic) {
    const o2 = c.createOscillator();
    const g2 = c.createGain();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(f * harmonic, t);
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * velocity * gainMul * 0.22), t + 0.002);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.55);
    o2.connect(g2);
    g2.connect(dest);
    o2.start(t);
    o2.stop(t + dur * 0.6 + 0.03);
  }

  if (click > 0) {
    makeNoise(c, t, 0.018, {
      filterType: 'bandpass',
      freq: Math.min(12000, f * 3.2),
      q: 1.6,
      gain: Math.max(0.0002, click * velocity * gainMul),
      attack: 0.001,
      dest,
    });
  }
}

export function playTabla(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, tuneRate } = ctl('tabla');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const ring = clamp((s.ring ?? 60) / 60, 0.35, 2);
  const bassAmt = clamp((s.bass ?? 55) / 55, 0, 1.9);

  // Shared tabla bus with tone filter + reverb send.
  const bus = c.createGain();
  bus.gain.value = 1;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = clamp((1500 + 130 * (s.tone ?? 80)) * tone, 800, 16000);
  lp.Q.value = 0.6;
  bus.connect(lp);
  lp.connect(getOutput());
  sendReverb(c, lp, s.reverb);

  const base = { durMul: ring, pitch: tuneRate, dest: lp };
  const bayan = { ...base, gainMul: vol * bassAmt };
  const dayan = { ...base, gainMul: vol };

  switch (pad) {
    case 'dha':
      tablaBayan(c, t, velocity, { start: 126, end: 70, dur: 0.62, gain: 0.6, ...bayan });
      tablaDayan(c, t, velocity, { freq: 365, dur: 0.3, gain: 0.4, click: 0.15, ...dayan });
      break;
    case 'dhin':
      tablaBayan(c, t, velocity, { start: 112, end: 64, dur: 0.72, gain: 0.56, ...bayan });
      tablaDayan(c, t, velocity, { freq: 320, dur: 0.42, gain: 0.34, click: 0.07, ...dayan });
      break;
    case 'na':
      tablaDayan(c, t, velocity, { freq: 470, dur: 0.16, gain: 0.42, click: 0.18, harmonic: 2, ...dayan });
      break;
    case 'tin':
      tablaDayan(c, t, velocity, { freq: 410, dur: 0.38, gain: 0.34, click: 0.08, harmonic: 2.01, ...dayan });
      break;
    case 'ta':
      tablaDayan(c, t, velocity, { freq: 520, dur: 0.14, gain: 0.4, click: 0.2, harmonic: 2.4, ...dayan });
      break;
    case 'ge':
      tablaBayan(c, t, velocity, { start: 108, end: 62, dur: 0.56, gain: 0.64, ...bayan });
      break;
    case 'ke':
      tablaBayan(c, t, velocity, { start: 150, end: 84, dur: 0.2, gain: 0.4, ...bayan });
      makeNoise(c, t, 0.025, {
        filterType: 'bandpass',
        freq: 700 * tuneRate,
        q: 1.2,
        gain: Math.max(0.0002, 0.13 * velocity * dayan.gainMul),
        attack: 0.001,
        dest: lp,
      });
      break;
    case 'tirakita': {
      const strokes = [
        { dt: 0, freq: 520, dur: 0.09, gain: 0.26, click: 0.13, harmonic: 2.4 },
        { dt: 0.055, freq: 470, dur: 0.09, gain: 0.24, click: 0.12, harmonic: 2 },
        { dt: 0.11, freq: 520, dur: 0.09, gain: 0.26, click: 0.13, harmonic: 2.4 },
        { dt: 0.165, freq: 430, dur: 0.2, gain: 0.32, click: 0.12, harmonic: 2 },
      ];
      for (const st of strokes) tablaDayan(c, t + st.dt, velocity, { ...st, ...dayan });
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
  const { s, vol, tone, cents } = ctl('bass');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const sustain = clamp((s.sustain ?? 60) / 60, 0.25, 2.2);
  const dur = 0.92 * sustain;
  const growl = clamp((s.growl ?? 60) / 60, 0.1, 2.2);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.5 * velocity * vol), t + 0.008);
  env.gain.setValueAtTime(Math.max(0.0002, 0.4 * velocity * vol), t + 0.12);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(getOutput());
  sendReverb(c, env, s.reverb);

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.setValueAtTime(clamp(5.5 * growl, 0.7, 13), t);
  lp.frequency.setValueAtTime(Math.min(12000, (f * 14 + 420) * tone * (0.75 + 0.25 * growl)), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(90, f * 3 * tone * (0.8 + 0.2 * growl)), t + 0.28);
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
    freq: 1500 * tone,
    q: 1.1,
    gain: 0.06 * velocity * vol,
    attack: 0.001,
  });

  // Short octave harmonic for extra definition on small speakers.
  const oct = c.createOscillator();
  const og = c.createGain();
  oct.type = 'sine';
  oct.frequency.value = f * 2;
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.1 * velocity * vol), t + 0.012);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.35 * sustain);
  oct.connect(og);
  og.connect(getOutput());
  oct.start(t);
  oct.stop(t + 0.4 * sustain);
}

// ---------- Saxophone (breathy reed with growl and vibrato) ----------
export function playSax(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents } = ctl('sax');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const dur = 1.15;
  const growl = clamp((s.growl ?? 50) / 50, 0, 2.2);
  const vibAmt = clamp((s.vibrato ?? 55) / 55, 0, 2.2);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.34 * velocity * vol), t + 0.045);
  env.gain.setValueAtTime(Math.max(0.0002, 0.3 * velocity * vol), t + dur * 0.6);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(getOutput());
  sendReverb(c, env, s.reverb);

  // Two peaking filters carve the reedy, vocal jazz-sax formants.
  const peak1 = c.createBiquadFilter();
  peak1.type = 'peaking';
  peak1.frequency.value = 1100;
  peak1.Q.value = 1.3;
  peak1.gain.value = 9 * growl;
  const peak2 = c.createBiquadFilter();
  peak2.type = 'peaking';
  peak2.frequency.value = 2500;
  peak2.Q.value = 1.8;
  peak2.gain.value = 6 * growl;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(14000, (f * 8 + 1500) * tone);
  lp.Q.value = 0.7;
  peak1.connect(peak2);
  peak2.connect(lp);
  lp.connect(env);

  // Scoop up into pitch, then bloom with a lazy vibrato.
  const lfo = c.createOscillator();
  lfo.frequency.value = 5.4;
  const lfoDepth = c.createGain();
  lfoDepth.gain.setValueAtTime(0, t);
  lfoDepth.gain.linearRampToValueAtTime(f * 0.009 * vibAmt, t + 0.34);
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
    freq: Math.min(9000, (f * 3.2 + 800) * tone),
    q: 2.6,
    gain: 0.06 * velocity * vol,
    attack: 0.03,
  });

  // Warm sub-octave growl.
  const sub = c.createOscillator();
  const sg = c.createGain();
  sub.type = 'sawtooth';
  sub.frequency.value = f * 0.5;
  sg.gain.setValueAtTime(0.0001, t);
  sg.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.08 * velocity * vol * growl), t + 0.08);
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
  const { s, vol, tone, cents } = ctl('trumpet');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const dur = 0.85;
  const blat = clamp((s.blat ?? 60) / 60, 0.15, 2.2);
  const vibAmt = clamp((s.vibrato ?? 45) / 45, 0, 2.2);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.36 * velocity * vol), t + 0.025);
  env.gain.setValueAtTime(Math.max(0.0002, 0.3 * velocity * vol), t + dur * 0.55);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(getOutput());
  sendReverb(c, env, s.reverb);

  // Brass "blat": filter snaps open fast, then settles into a golden glow.
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  const blatRoot = Math.sqrt(blat);
  lp.Q.setValueAtTime(clamp(3.2 * blatRoot, 0.7, 9), t);
  lp.frequency.setValueAtTime(clamp(600 / blatRoot, 180, 3600), t);
  lp.frequency.exponentialRampToValueAtTime(
    Math.min(13000, (f * 10 + 2200) * tone * (0.7 + 0.3 * blat)),
    t + 0.05 / blatRoot
  );
  lp.frequency.exponentialRampToValueAtTime(Math.min(10000, (f * 5 + 1200) * tone), t + 0.3);
  lp.connect(env);

  const lfo = c.createOscillator();
  lfo.frequency.value = 5.8;
  const lfoDepth = c.createGain();
  lfoDepth.gain.setValueAtTime(0, t);
  lfoDepth.gain.linearRampToValueAtTime(f * 0.007 * vibAmt, t + 0.3);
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
    freq: Math.min(10000, (f * 4 + 900) * tone),
    q: 1.8,
    gain: 0.05 * velocity * vol,
    attack: 0.01,
  });
  makeNoise(c, t, 0.035, {
    filterType: 'highpass',
    freq: Math.min(14000, 5200 * tone),
    gain: 0.025 * velocity * vol,
    attack: 0.002,
  });
}

// ---------- Harmonium (hand-pumped reed organ with Sa–Pa drone) ----------
export function playHarmonium(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents } = ctl('harmonium');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents);
  const dur = 1.5;
  const droneAmt = clamp((s.drone ?? 55) / 55, 0, 1.9);
  const bellows = clamp((s.bellows ?? 50) / 50, 0, 2.2);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.26 * velocity * vol), t + 0.055);
  env.gain.setValueAtTime(Math.max(0.0002, 0.24 * velocity * vol), t + 0.9);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  env.connect(getOutput());
  sendReverb(c, env, s.reverb);

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(11000, (f * 7 + 700) * tone);
  lp.Q.value = 0.9;
  lp.connect(env);

  // Gentle bellows shimmer.
  const lfo = c.createOscillator();
  lfo.frequency.value = 4.6;
  const lfoDepth = c.createGain();
  lfoDepth.gain.value = f * 0.0035 * bellows;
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
    const peak = gain * velocity * vol * droneAmt;
    if (peak < 0.0002) continue;
    const drone = c.createOscillator();
    drone.type = 'sawtooth';
    drone.frequency.value = f * ratio;
    const dlp = c.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = Math.min(4500, f * 3 * tone);
    const dg = c.createGain();
    dg.gain.setValueAtTime(0.0001, t);
    dg.gain.exponentialRampToValueAtTime(peak, t + 0.12);
    dg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    drone.connect(dlp);
    dlp.connect(dg);
    dg.connect(getOutput());
    sendReverb(c, dg, s.reverb);
    drone.start(t);
    drone.stop(t + dur + 0.05);
  }

  // Bellows breath.
  makeNoise(c, t, 0.35, {
    filterType: 'bandpass',
    freq: Math.min(6000, (f * 2 + 400) * tone),
    q: 1.1,
    gain: Math.max(0.0002, 0.025 * velocity * vol * Math.min(1.6, bellows)),
    attack: 0.06,
  });
}

// ---------- World instrument wrappers (reuse existing synths) ----------
export function playUkulele(midi, velocity = 1, when = 0) { return playGuitar(midi, velocity, 0, when); }
export function playCello(midi, velocity = 1, when = 0) { return playViolin(midi, velocity, when); }
export function playHarmonica(midi, velocity = 1, when = 0) { return playFlute(midi, velocity, when); }
export function playPanFlute(midi, velocity = 1, when = 0) { return playFlute(midi, velocity, when); }
export function playAccordion(midi, velocity = 1, when = 0) { return playPiano(midi, velocity, when); }
export function playSteelPan(midi, velocity = 1, when = 0) { return playArcade(midi, velocity, when); }
export function playClarinet(midi, velocity = 1, when = 0) { return playFlute(midi, velocity, when); }
export function playHarp(midi, velocity = 1, when = 0) { return playPiano(midi, velocity, when); }
export function playBanjo(midi, velocity = 1, when = 0) { return playGuitar(midi, velocity, 0, when); }
export function playMandolin(midi, velocity = 1, when = 0) { return playGuitar(midi, velocity, 0, when); }

// Dispatcher used by the Music Room for the world-favourite instruments.
export function playWorld(id, value, velocity, when) {
  switch (id) {
    case 'ukulele': return playUkulele(value, velocity, when);
    case 'cello': return playCello(value, velocity, when);
    case 'harmonica': return playHarmonica(value, velocity, when);
    case 'panflute': return playPanFlute(value, velocity, when);
    case 'accordion': return playAccordion(value, velocity, when);
    case 'steelpan': return playSteelPan(value, velocity, when);
    case 'clarinet': return playClarinet(value, velocity, when);
    case 'harp': return playHarp(value, velocity, when);
    case 'banjo': return playBanjo(value, velocity, when);
    case 'mandolin': return playMandolin(value, velocity, when);
    default: return null;
  }
}

// ---------- Kalimba ----------
export function playKalimba(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('kalimba');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const ring = clamp((s.ring ?? 70) / 70, 0.4, 1.8);
  const brightness = clamp((s.brightness ?? 60) / 60, 0.2, 1.8);
  const dur = 1.2 * ring;

  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = clamp(1800 + tone * 45, 800, 7000);
  filter.Q.value = 0.7;
  filter.connect(getOutput());

  // fundamental + bell-like inharmonic partials
  const partials = [
    { mult: 1, gain: 0.55, type: 'sine' },
    { mult: 2.0, gain: 0.12 * brightness, type: 'sine' },
    { mult: 3.0, gain: 0.08 * brightness, type: 'sine' },
    { mult: 4.2, gain: 0.06 * brightness, type: 'sine' },
    { mult: 5.4, gain: 0.035 * brightness, type: 'sine' },
    { mult: 6.8, gain: 0.02 * brightness, type: 'sine' },
  ];
  partials.forEach(p => {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = p.type;
    osc.frequency.value = f * p.mult;
    const peak = p.gain * velocity * vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.006);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.25), t + Math.min(dur * 0.35, 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (0.7 + (1 / p.mult) * 0.3));
    osc.connect(g); g.connect(filter);
    osc.start(t); osc.stop(t + dur + 0.05);
  });

  // tine pluck noise
  const n = c.createBufferSource();
  n.buffer = getNoiseBuffer(c);
  const nf = c.createBiquadFilter();
  nf.type = 'bandpass'; nf.frequency.value = clamp(f * 3, 900, 6000); nf.Q.value = 2;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.04 * velocity * vol, t + 0.003);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  n.connect(nf); nf.connect(ng); ng.connect(filter);
  n.start(t); n.stop(t + 0.05);

  sendReverb(c, filter, s.reverb ?? 18);
}

// ---------- Handpan ----------
export function playHandpan(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx();
  if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('handpan');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const ring = clamp((s.ring ?? 75) / 75, 0.4, 1.8);
  const shimmer = clamp((s.shimmer ?? 55) / 55, 0.2, 1.8);
  const dur = 1.8 * ring;

  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = clamp(1600 + tone * 40, 700, 6500);
  filter.Q.value = 0.5;
  filter.connect(getOutput());

  // Handpan: fundamental, octave, compound fifth-ish overtone (steel drum character)
  const partials = [
    { mult: 1, gain: 0.52, decay: 1.0 },
    { mult: 2, gain: 0.18 * shimmer, decay: 0.8 },
    { mult: 3, gain: 0.12 * shimmer, decay: 0.7 },
    { mult: 4, gain: 0.05 * shimmer, decay: 0.55 },
  ];
  partials.forEach(p => {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = f * p.mult;
    const peak = p.gain * velocity * vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + 0.012); // soft hand strike
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.3), t + Math.min(dur * 0.3, 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * p.decay);
    osc.connect(g); g.connect(filter);
    osc.start(t); osc.stop(t + dur + 0.05);
  });

  // soft strike thump
  const n = c.createBufferSource();
  n.buffer = getNoiseBuffer(c);
  const nf = c.createBiquadFilter();
  nf.type = 'lowpass'; nf.frequency.value = 900;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.05 * velocity * vol, t + 0.005);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  n.connect(nf); nf.connect(ng); ng.connect(getOutput());
  n.start(t); n.stop(t + 0.08);

  sendReverb(c, filter, s.reverb ?? 20);
}

// ---------- Metronome click ----------
export function playMetronomeClick(accent = false, when = 0) {
  const c = getCtx() || ensureAudio();
  if (!c) return;
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(accent ? 1600 : 1100, t);
  osc.frequency.exponentialRampToValueAtTime(accent ? 900 : 700, t + 0.03);
  const peak = accent ? 0.28 : 0.18;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (accent ? 0.06 : 0.04));
  osc.connect(g); g.connect(getOutput());
  osc.start(t); osc.stop(t + 0.08);
}

// ---------- Marimba ----------
export function playMarimba(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('marimba');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const ring = clamp((s.ring ?? 65) / 65, 0.35, 1.8);
  const hardness = clamp((s.hardness ?? 55) / 55, 0.3, 1.8);
  const dur = 0.9 * ring;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = clamp(1200 + tone * 35 + hardness * 800, 700, 7000);
  filter.connect(getOutput());
  // woody fundamental + 3rd partial (marimba character)
  [{ mult: 1, gain: 0.6, decay: 1 }, { mult: 3.99, gain: 0.18 * hardness, decay: 0.35 }, { mult: 9.2, gain: 0.05 * hardness, decay: 0.18 }].forEach(p => {
    const osc = c.createOscillator(); const g = c.createGain();
    osc.type = 'sine'; osc.frequency.value = f * p.mult;
    const peak = p.gain * velocity * vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * p.decay);
    osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t + dur + 0.05);
  });
  // mallet click
  const n = c.createBufferSource(); n.buffer = getNoiseBuffer(c);
  const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2500 + hardness * 1200; nf.Q.value = 1;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.06 * velocity * vol * hardness, t + 0.002); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
  n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(t); n.stop(t + 0.04);
  sendReverb(c, filter, s.reverb ?? 14);
}

// ---------- Electric Guitar (distortion) ----------
export function playElectricGuitar(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('electricGuitar');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const drive = clamp((s.drive ?? 60) / 100, 0, 1);
  const sustain = clamp((s.sustain ?? 65) / 65, 0.3, 1.8);
  const dur = 1.0 * sustain;
  const out = c.createGain(); out.gain.value = vol;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(1800 + tone * 45 - drive * 400, 800, 7000); lp.Q.value = 0.7;
  // distortion via waveshaper
  const shaper = c.createWaveShaper();
  const k = drive * 80 + 2; const nS = 44100; const curve = new Float32Array(nS);
  for (let i = 0; i < nS; i++) { const x = i * 2 / nS - 1; curve[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
  shaper.curve = curve; shaper.oversample = '2x';
  const pre = c.createGain(); pre.gain.value = 0.4 + drive * 0.7;
  pre.connect(shaper); shaper.connect(lp); lp.connect(out); out.connect(getOutput());
  ['sawtooth','square'].forEach((type, idx) => {
    const osc = c.createOscillator(); const g = c.createGain();
    osc.type = type; osc.frequency.value = f * (idx === 1 ? 1.001 : 1);
    const peak = (idx === 0 ? 0.35 : 0.12) * velocity;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.008);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.55), t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(pre); osc.start(t); osc.stop(t + dur + 0.05);
  });
  sendReverb(c, lp, s.reverb ?? 12);
}

// ---------- Pipe Organ ----------
export function playPipeOrgan(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('pipeOrgan');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const swell = clamp((s.swell ?? 60) / 60, 0.3, 1.5);
  const chorus = clamp((s.chorus ?? 45) / 100, 0, 1);
  const dur = 1.5;
  const filter = c.createBiquadFilter(); filter.type = 'lowpass';
  filter.frequency.value = clamp(1400 + tone * 45, 800, 8000);
  filter.connect(getOutput());
  const ranks = [
    { mult: 0.5, gain: 0.18, det: -3 },
    { mult: 1, gain: 0.30, det: 0 },
    { mult: 2, gain: 0.16, det: 3 },
    { mult: 4, gain: 0.07, det: 5 },
    { mult: 1.5, gain: 0.08, det: -2 },
  ];
  ranks.forEach(p => {
    [0, chorus * 7].forEach((det, i) => {
      const osc = c.createOscillator(); const g = c.createGain();
      osc.type = 'sine'; osc.frequency.value = f * p.mult;
      osc.detune.value = p.det + (i === 0 ? -det : det);
      const peak = p.gain * velocity * vol * (i === 0 ? 1 : 0.55);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, peak * 0.6), t + 0.06);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, peak * swell), t + 0.25);
      g.gain.setValueAtTime(Math.max(0.0002, peak * swell * 0.9), t + dur - 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);
      osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t + dur + 0.2);
    });
  });
  sendReverb(c, filter, s.reverb ?? 28);
}

// ---------- Ocarina ----------
export function playOcarina(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('ocarina');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const air = clamp((s.air ?? 45) / 100, 0, 1);
  const vibAmt = clamp((s.vibrato ?? 40) / 100, 0, 1);
  const dur = 1.0;
  const filter = c.createBiquadFilter(); filter.type = 'lowpass';
  filter.frequency.value = clamp(1600 + tone * 35, 800, 6000); filter.Q.value = 0.8;
  filter.connect(getOutput());
  const osc = c.createOscillator(); const g = c.createGain();
  osc.type = 'sine'; osc.frequency.value = f;
  if (vibAmt > 0.01) {
    const lfo = c.createOscillator(); const lfoG = c.createGain();
    lfo.frequency.value = 5.2; lfoG.gain.value = f * 0.012 * vibAmt;
    lfo.connect(lfoG); lfoG.connect(osc.frequency); lfo.start(t + 0.15); lfo.stop(t + dur + 0.05);
  }
  const peak = 0.45 * velocity * vol;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + 0.06);
  g.gain.setValueAtTime(Math.max(0.0002, peak * 0.9), t + dur - 0.1);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t + dur + 0.15);
  // overtone
  const o2 = c.createOscillator(); const g2 = c.createGain();
  o2.type = 'sine'; o2.frequency.value = f * 2;
  g2.gain.setValueAtTime(0.0001, t); g2.gain.linearRampToValueAtTime(0.05 * velocity * vol, t + 0.06); g2.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o2.connect(g2); g2.connect(filter); o2.start(t); o2.stop(t + dur + 0.05);
  // breath
  const n = c.createBufferSource(); n.buffer = getNoiseBuffer(c);
  const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = f * 2.2; nf.Q.value = 1.2;
  const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(0.03 * air * velocity * vol, t + 0.05); ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(t); n.stop(t + dur + 0.05);
  sendReverb(c, filter, s.reverb ?? 22);
}

// ---------- Bongos ----------
export function playBongo(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0));
  if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, tuneRate } = ctl('bongo');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const slap = clamp((s.slap ?? 55) / 55, 0.3, 1.8);
  const ring = clamp((s.ring ?? 55) / 55, 0.4, 1.8);
  const map = {
    high:   { f: 420 * tuneRate, dur: 0.22 * ring, gain: 0.55 },
    low:    { f: 240 * tuneRate, dur: 0.32 * ring, gain: 0.6 },
    'high-slap': { f: 520 * tuneRate, dur: 0.12 * ring, gain: 0.5, slap: true },
    'low-slap':  { f: 300 * tuneRate, dur: 0.16 * ring, gain: 0.55, slap: true },
    highMute: { f: 450 * tuneRate, dur: 0.05, gain: 0.35, mute: true },
    lowMute:  { f: 260 * tuneRate, dur: 0.06, gain: 0.4, mute: true },
    roll:   { f: 380 * tuneRate, dur: 0.35 * ring, gain: 0.35, roll: true },
    pair:   { f: 320 * tuneRate, dur: 0.25 * ring, gain: 0.5, pair: true },
  };
  const p = map[pad] || map.high;
  const filter = c.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = clamp(1800 + tone * 40, 900, 8000); filter.connect(getOutput());
  const osc = c.createOscillator(); const g = c.createGain();
  osc.type = 'sine'; osc.frequency.setValueAtTime(p.f * (p.slap ? 1.4 : 1.1), t); osc.frequency.exponentialRampToValueAtTime(p.f, t + 0.03);
  const peak = p.gain * velocity * vol;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t + p.dur + 0.05);
  // slap/click
  const n = c.createBufferSource(); n.buffer = getNoiseBuffer(c);
  const nf = c.createBiquadFilter(); nf.type = p.slap ? 'highpass' : 'bandpass'; nf.frequency.value = p.slap ? 1800 : 1200; nf.Q.value = p.slap ? 0.7 : 1.5;
  const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime((p.slap ? 0.18 : 0.07) * slap * velocity * vol, t + 0.002); ng.gain.exponentialRampToValueAtTime(0.0001, t + (p.slap ? 0.04 : 0.02));
  n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(t); n.stop(t + 0.06);
  if (p.pair) {
    // second hit
    const t2 = t + 0.08; const o2 = c.createOscillator(); const g2 = c.createGain();
    o2.type='sine'; o2.frequency.setValueAtTime(480*tuneRate, t2); o2.frequency.exponentialRampToValueAtTime(420*tuneRate, t2+0.03);
    g2.gain.setValueAtTime(0.0001,t2); g2.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak*0.85), t2+0.004); g2.gain.exponentialRampToValueAtTime(0.0001, t2+0.2*ring);
    o2.connect(g2); g2.connect(filter); o2.start(t2); o2.stop(t2+0.25);
  }
  if (p.roll) {
    for (let i=0;i<5;i++){ const tr=t+i*0.055; const o=c.createOscillator(); const gr=c.createGain(); o.type='sine'; o.frequency.value=p.f*(i%2?1.1:0.95); gr.gain.setValueAtTime(0.0001,tr); gr.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak*0.5), tr+0.003); gr.gain.exponentialRampToValueAtTime(0.0001,tr+0.05); o.connect(gr); gr.connect(filter); o.start(tr); o.stop(tr+0.07); }
  }
  sendReverb(c, filter, s.reverb ?? 10);
}

// ---------- Veena ----------
export function playVeena(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('veena');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const buzz = clamp((s.buzz ?? 55) / 55, 0.2, 1.8);
  const bendAmt = clamp((s.bend ?? 45) / 100, 0, 1);
  const dur = 1.6;
  const filter = c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(1400+tone*40,700,7000); filter.Q.value=0.8+buzz*1.2; filter.connect(getOutput());
  const osc = c.createOscillator(); const g = c.createGain();
  osc.type='sawtooth'; osc.frequency.setValueAtTime(f*(1-bendAmt*0.06), t); osc.frequency.exponentialRampToValueAtTime(f, t+0.12);
  const peak=0.28*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.01); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*0.35),t+0.25); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+dur+0.05);
  const o2=c.createOscillator(); const g2=c.createGain(); o2.type='triangle'; o2.frequency.value=f*2; g2.gain.setValueAtTime(0.0001,t); g2.gain.exponentialRampToValueAtTime(0.08*velocity*vol*buzz,t+0.01); g2.gain.exponentialRampToValueAtTime(0.0001,t+dur*0.7); o2.connect(g2); g2.connect(filter); o2.start(t); o2.stop(t+dur);
  sendReverb(c, filter, s.reverb ?? 18);
}

// ---------- Dholak ----------
export function playDholak(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, tuneRate } = ctl('dholak');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const slap = clamp((s.slap ?? 60)/60,0.3,1.8); const bass = clamp((s.bass ?? 60)/60,0.3,1.8);
  const map = { ge:{f:110*tuneRate,dur:0.35*bass,g:0.7,type:'bass'}, ka:{f:260*tuneRate,dur:0.08,g:0.35,type:'mute'}, ta:{f:420*tuneRate,dur:0.12*slap,g:0.5,type:'slap'}, na:{f:520*tuneRate,dur:0.1*slap,g:0.45,type:'slap'}, dhin:{f:180*tuneRate,dur:0.32*bass,g:0.65,type:'both'}, dhun:{f:150*tuneRate,dur:0.28*bass,g:0.6,type:'bass'}, tin:{f:480*tuneRate,dur:0.16*slap,g:0.45,type:'slap'}, tak:{f:700*tuneRate,dur:0.04,g:0.3,type:'mute'} };
  const p = map[pad] || map.ta;
  const filter = c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(1800+tone*40,800,8000); filter.connect(getOutput());
  const osc=c.createOscillator(); const g=c.createGain(); osc.type='sine'; osc.frequency.setValueAtTime(p.f*(p.type==='slap'?1.5:1.1),t); osc.frequency.exponentialRampToValueAtTime(p.f,t+0.03);
  const peak=p.g*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.004); g.gain.exponentialRampToValueAtTime(0.0001,t+p.dur);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+p.dur+0.05);
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type=p.type==='slap'?'highpass':'bandpass'; nf.frequency.value=p.type==='slap'?2000:900; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime((p.type==='slap'?0.16:0.06)*velocity*vol*slap,t+0.002); ng.gain.exponentialRampToValueAtTime(0.0001,t+0.04); n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(t); n.stop(t+0.06);
  sendReverb(c, filter, s.reverb ?? 10);
}

// ---------- Cajon ----------
export function playCajon(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, tuneRate } = ctl('cajon');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const snap = clamp((s.snap ?? 60)/60,0.3,1.8); const thump = clamp((s.thump ?? 60)/60,0.3,1.8);
  const map = { bass:{f:90*tuneRate,dur:0.28*thump,g:0.8,noise:0.03,lp:500}, tone:{f:170*tuneRate,dur:0.18,g:0.6,noise:0.05,lp:1400}, slap:{f:220*tuneRate,dur:0.1,g:0.5,noise:0.16*snap,lp:3500}, touch:{f:260*tuneRate,dur:0.06,g:0.3,noise:0.04,lp:2500}, ghost:{f:150*tuneRate,dur:0.08,g:0.25,noise:0.03,lp:1200}, rim:{f:900*tuneRate,dur:0.04,g:0.25,noise:0.12*snap,lp:6000}, brush:{f:200*tuneRate,dur:0.15,g:0.2,noise:0.1,lp:3000}, roll:{f:180*tuneRate,dur:0.3,g:0.35,noise:0.08,lp:2000,roll:true} };
  const p = map[pad] || map.tone;
  const filter = c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(p.lp+tone*20,400,8000); filter.connect(getOutput());
  const osc=c.createOscillator(); const g=c.createGain(); osc.type='sine'; osc.frequency.setValueAtTime(p.f*1.4,t); osc.frequency.exponentialRampToValueAtTime(p.f,t+0.025);
  const peak=p.g*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.005); g.gain.exponentialRampToValueAtTime(0.0001,t+p.dur);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+p.dur+0.05);
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type='bandpass'; nf.frequency.value=p.lp; nf.Q.value=0.8; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.noise*velocity*vol),t+0.002); ng.gain.exponentialRampToValueAtTime(0.0001,t+0.06); n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(t); n.stop(t+0.08);
  if (p.roll){ for(let i=0;i<4;i++){ const tr=t+i*0.06; const o=c.createOscillator(); const gr=c.createGain(); o.type='sine'; o.frequency.value=p.f; gr.gain.setValueAtTime(0.0001,tr); gr.gain.exponentialRampToValueAtTime(peak*0.35,tr+0.004); gr.gain.exponentialRampToValueAtTime(0.0001,tr+0.05); o.connect(gr); gr.connect(filter); o.start(tr); o.stop(tr+0.07);} }
  sendReverb(c, filter, s.reverb ?? 8);
}

// ---------- Shaker ----------
export function playShaker(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone } = ctl('shaker');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const tight = clamp((s.tightness ?? 55)/55,0.3,1.8); const bright = clamp((s.brightness ?? 60)/60,0.3,1.8);
  const map = { shake:{dur:0.12/tight,g:0.22,hp:5000}, short:{dur:0.05/tight,g:0.2,hp:5500}, long:{dur:0.28/tight,g:0.18,hp:4500}, soft:{dur:0.14/tight,g:0.12,hp:4000}, hard:{dur:0.1/tight,g:0.3,hp:6000}, roll:{dur:0.35/tight,g:0.16,hp:5000,roll:true}, stop:{dur:0.03,g:0.18,hp:5000}, double:{dur:0.08/tight,g:0.2,hp:5200,double:true} };
  const p = map[pad] || map.shake;
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c);
  const hp=c.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=clamp(p.hp*bright + tone*10,2000,10000);
  const bp=c.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=clamp(6000*bright,2500,10000); bp.Q.value=0.6;
  const g=c.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*velocity*vol),t+0.005); g.gain.exponentialRampToValueAtTime(0.0001,t+p.dur);
  n.connect(hp); hp.connect(bp); bp.connect(g); g.connect(getOutput()); n.start(t); n.stop(t+p.dur+0.05);
  if (p.double){ const t2=t+0.09; const n2=c.createBufferSource(); n2.buffer=getNoiseBuffer(c); const g2=c.createGain(); g2.gain.setValueAtTime(0.0001,t2); g2.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*0.8*velocity*vol),t2+0.005); g2.gain.exponentialRampToValueAtTime(0.0001,t2+p.dur); n2.connect(hp); n2.start(t2); n2.stop(t2+p.dur+0.05);} 
  if (p.roll){ for(let i=0;i<6;i++){ const tr=t+i*0.05; const nr=c.createBufferSource(); nr.buffer=getNoiseBuffer(c); const gr=c.createGain(); gr.gain.setValueAtTime(0.0001,tr); gr.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*0.6*velocity*vol),tr+0.004); gr.gain.exponentialRampToValueAtTime(0.0001,tr+0.05); nr.connect(hp); nr.start(tr); nr.stop(tr+0.06);} }
  sendReverb(c, masterGain, s.reverb ?? 8);
}

// ---------- Cowbell ----------
export function playCowbell(pad, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, tuneRate } = ctl('cowbell');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const ring = clamp((s.ring ?? 55)/55,0.3,1.8); const metal = clamp((s.metal ?? 60)/60,0.3,1.8);
  const map = { hit:{f:560*tuneRate,dur:0.35*ring,g:0.45}, low:{f:420*tuneRate,dur:0.4*ring,g:0.48}, high:{f:760*tuneRate,dur:0.3*ring,g:0.4}, mute:{f:560*tuneRate,dur:0.06,g:0.35}, tip:{f:900*tuneRate,dur:0.2*ring,g:0.3}, bell:{f:640*tuneRate,dur:0.45*ring,g:0.42}, double:{f:560*tuneRate,dur:0.25*ring,g:0.4,double:true}, roll:{f:560*tuneRate,dur:0.4*ring,g:0.3,roll:true} };
  const p = map[pad] || map.hit;
  const filter = c.createBiquadFilter(); filter.type='bandpass'; filter.frequency.value=clamp(900+tone*20,500,5000); filter.Q.value=1.2; filter.connect(getOutput());
  [1, 1.48*metal, 2.1*metal].forEach((m,i)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='square'; o.frequency.value=p.f*m; const peak=p.g*velocity*vol*(i===0?1:0.25); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.002); g.gain.exponentialRampToValueAtTime(0.0001,t+p.dur*(i===0?1:0.6)); o.connect(g); g.connect(filter); o.start(t); o.stop(t+p.dur+0.05); });
  if (p.double){ const t2=t+0.12; [1,1.48*metal].forEach((m,i)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='square'; o.frequency.value=p.f*m; const peak=p.g*0.8*velocity*vol*(i===0?1:0.25); g.gain.setValueAtTime(0.0001,t2); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t2+0.002); g.gain.exponentialRampToValueAtTime(0.0001,t2+p.dur); o.connect(g); g.connect(filter); o.start(t2); o.stop(t2+p.dur+0.05); }); }
  if (p.roll){ for(let i=0;i<6;i++){ const tr=t+i*0.06; const o=c.createOscillator(); const g=c.createGain(); o.type='square'; o.frequency.value=p.f; g.gain.setValueAtTime(0.0001,tr); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*0.45*velocity*vol),tr+0.002); g.gain.exponentialRampToValueAtTime(0.0001,tr+0.06); o.connect(g); g.connect(filter); o.start(tr); o.stop(tr+0.08);} }
  sendReverb(c, filter, s.reverb ?? 10);
}

// ---------- 808 Bass ----------
export function playSynthBass(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('synthBass');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const sub = clamp((s.sub ?? 65)/65,0.3,1.6); const punch = clamp((s.punch ?? 60)/60,0.3,1.8);
  const dur = 0.9;
  const filter = c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(200+tone*18,120,2500); filter.connect(getOutput());
  const osc=c.createOscillator(); const g=c.createGain(); osc.type='sine'; osc.frequency.setValueAtTime(f*1.8*punch, t); osc.frequency.exponentialRampToValueAtTime(f, t+0.06);
  const peak=0.65*velocity*vol*sub; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.01); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*0.7),t+0.18); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+dur+0.05);
  const click=c.createOscillator(); const cg=c.createGain(); click.type='square'; click.frequency.value=90; cg.gain.setValueAtTime(0.0001,t); cg.gain.exponentialRampToValueAtTime(0.12*velocity*vol*punch,t+0.002); cg.gain.exponentialRampToValueAtTime(0.0001,t+0.02); click.connect(cg); cg.connect(getOutput()); click.start(t); click.stop(t+0.03);
  sendReverb(c, filter, s.reverb ?? 4);
}

// ---------- Glockenspiel ----------
export function playGlockenspiel(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('glockenspiel');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const ring = clamp((s.ring ?? 75)/75,0.3,1.9); const bright = clamp((s.brightness ?? 70)/70,0.3,1.8);
  const dur=1.6*ring;
  const filter=c.createBiquadFilter(); filter.type='highpass'; filter.frequency.value=300; filter.connect(getOutput());
  const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(4000+tone*50,2000,12000); lp.connect(filter);
  [{m:1,g:0.5,d:1},{m:2.76,g:0.2*bright,d:0.7},{m:5.4,g:0.12*bright,d:0.45},{m:8.93,g:0.06*bright,d:0.28}].forEach(p=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.value=f*p.m; const peak=p.g*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.003); g.gain.exponentialRampToValueAtTime(0.0001,t+dur*p.d); o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05); });
  sendReverb(c, lp, s.reverb ?? 20);
}

// ---------- Koto ----------
export function playKoto(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('koto');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const pluck = clamp((s.pluck ?? 60)/60,0.3,1.8); const bendAmt = clamp((s.bend ?? 35)/100,0,1);
  const dur=1.5;
  const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(1800+tone*40+pluck*400,900,8000); filter.Q.value=0.9; filter.connect(getOutput());
  const osc=c.createOscillator(); const g=c.createGain(); osc.type='triangle'; osc.frequency.setValueAtTime(f*(1+bendAmt*0.03),t); osc.frequency.exponentialRampToValueAtTime(f,t+0.08);
  const peak=0.42*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.006); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*0.28),t+0.22); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+dur+0.05);
  const o2=c.createOscillator(); const g2=c.createGain(); o2.type='sine'; o2.frequency.value=f*2; g2.gain.setValueAtTime(0.0001,t); g2.gain.exponentialRampToValueAtTime(0.08*velocity*vol,t+0.006); g2.gain.exponentialRampToValueAtTime(0.0001,t+dur*0.6); o2.connect(g2); g2.connect(filter); o2.start(t); o2.stop(t+dur);
  sendReverb(c, filter, s.reverb ?? 16);
}

// ---------- Bagpipe ----------
export function playBagpipe(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('bagpipe');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const droneAmt = clamp((s.drone ?? 60)/100,0,1); const chiff = clamp((s.chiff ?? 50)/100,0,1);
  const dur=1.2;
  const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(1800+tone*35,900,7000); filter.Q.value=0.7; filter.connect(getOutput());
  // chanter
  const osc=c.createOscillator(); const g=c.createGain(); osc.type='sawtooth'; osc.frequency.value=f;
  const peak=0.22*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.04+chiff*0.02); g.gain.setValueAtTime(Math.max(0.0002,peak*0.9),t+dur-0.08); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.1);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+dur+0.15);
  // drone
  [f/2, f/4].forEach((df,i)=>{ const d=c.createOscillator(); const dg=c.createGain(); d.type='sawtooth'; d.frequency.value=df; dg.gain.setValueAtTime(0.0001,t); dg.gain.linearRampToValueAtTime(0.06*droneAmt*vol*(i===0?1:0.7),t+0.08); dg.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.1); d.connect(dg); dg.connect(filter); d.start(t); d.stop(t+dur+0.15); });
  // chiff noise
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type='bandpass'; nf.frequency.value=2200; nf.Q.value=1.2; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime(0.06*chiff*velocity*vol,t+0.005); ng.gain.exponentialRampToValueAtTime(0.0001,t+0.06); n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(t); n.stop(t+0.08);
  sendReverb(c, filter, s.reverb ?? 14);
}

// ---------- Music Box ----------
export function playMusicBox(midi, velocity = 1, when = 0) {
  velocity = Math.max(0, Math.min(1, Number(velocity) || 0)); if (velocity <= 0) return;
  const c = getCtx(); if (!c) return;
  const { s, vol, tone, cents, tuneRate } = ctl('musicBox');
  const t = when > 0 ? Math.max(when, c.currentTime) : c.currentTime;
  const f = midiToFreq(midi + cents) * tuneRate;
  const ring = clamp((s.ring ?? 70)/70,0.3,1.9); const sparkle = clamp((s.sparkle ?? 65)/65,0.3,1.8);
  const dur=1.4*ring;
  const filter=c.createBiquadFilter(); filter.type='highpass'; filter.frequency.value=500; filter.connect(getOutput());
  const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(3500+tone*45,2000,10000); lp.connect(filter);
  [{m:1,g:0.45,d:1},{m:2,g:0.14*sparkle,d:0.7},{m:3.2,g:0.1*sparkle,d:0.5},{m:5.8,g:0.06*sparkle,d:0.35}].forEach(p=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.value=f*p.m; const peak=p.g*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.003); g.gain.exponentialRampToValueAtTime(0.0001,t+dur*p.d); o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05); });
  sendReverb(c, lp, s.reverb ?? 22);
}

// ---------- Strings Pad (cinematic) ----------
export function playStringsPad(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('stringsPad'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const attack=clamp((s.attack??55)/100,0.01,1); const width=clamp((s.width??60)/100,0,1);
  const dur=2.2; const atk=0.08+attack*0.7;
  const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(1200+tone*40,600,7000); filter.Q.value=0.5; filter.connect(getOutput());
  const dets=[-8*width,-3*width,0,3*width,8*width];
  dets.forEach((det,i)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.value=f; o.detune.value=det;
    const peak=0.09*velocity*vol*(i===2?1.2:0.8); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+atk); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.3); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.4);
    o.connect(g); g.connect(filter); o.start(t); o.stop(t+dur+0.45);
  });
  sendReverb(c, filter, s.reverb ?? 30);
}

// ---------- Pizzicato Strings ----------
export function playPizzicato(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('pizzicato'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const pluck=clamp((s.pluck??60)/60,0.3,1.8); const body=clamp((s.body??55)/55,0.3,1.8);
  const dur=0.45*body; const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(1800+tone*45+pluck*500,900,8000); filter.Q.value=0.8; filter.connect(getOutput());
  const osc=c.createOscillator(); const g=c.createGain(); osc.type='triangle'; osc.frequency.value=f;
  const peak=0.5*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.005); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+dur+0.05);
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type='bandpass'; nf.frequency.value=2200; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime(0.05*pluck*velocity*vol,t+0.002); ng.gain.exponentialRampToValueAtTime(0.0001,t+0.02); n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(t); n.stop(t+0.04);
  sendReverb(c, filter, s.reverb ?? 16);
}

// ---------- French Horn ----------
export function playFrenchHorn(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('frenchHorn'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const warmth=clamp((s.warmth??65)/65,0.3,1.6); const brass=clamp((s.brass??45)/100,0,1);
  const dur=1.4; const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(900+tone*30+brass*800,500,5000); filter.Q.value=0.7; filter.connect(getOutput());
  [{m:1,g:0.34},{m:2,g:0.14*warmth},{m:3,g:0.08},{m:4,g:0.04*brass}].forEach(p=>{ const o=c.createOscillator(); const g=c.createGain(); o.type=p.m===1?'triangle':'sine'; o.frequency.value=f*p.m;
    const peak=p.g*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak*0.7),t+0.08); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.2); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.2); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.2);
    o.connect(g); g.connect(filter); o.start(t); o.stop(t+dur+0.25);
  });
  sendReverb(c, filter, s.reverb ?? 24);
}

// ---------- Timpani ----------
export function playTimpani(pad, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,tuneRate}=ctl('timpani'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const boom=clamp((s.boom??65)/65,0.3,1.8); const ring=clamp((s.ring??55)/55,0.3,1.8);
  const map={low:{f:80*tuneRate,d:1.4*ring,g:0.8},mid:{f:110*tuneRate,d:1.2*ring,g:0.75},high:{f:150*tuneRate,d:1.0*ring,g:0.7},roll:{f:110*tuneRate,d:1.6*ring,g:0.55,roll:true},soft:{f:95*tuneRate,d:1.1*ring,g:0.45},hard:{f:100*tuneRate,d:1.3*ring,g:0.95},muted:{f:120*tuneRate,d:0.2,g:0.5},swell:{f:90*tuneRate,d:1.8*ring,g:0.7,swell:true}};
  const p=map[pad]||map.mid; const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(500+tone*20+boom*200,300,3000); filter.connect(getOutput());
  const hit=(tt,ff,gg,dd)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.setValueAtTime(ff*1.4,tt); o.frequency.exponentialRampToValueAtTime(ff,tt+0.08); const peak=gg*velocity*vol; g.gain.setValueAtTime(0.0001,tt); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*(p.swell?0.2:1)),tt+(p.swell?0.25:0.008)); if(p.swell) g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),tt+0.35); g.gain.exponentialRampToValueAtTime(0.0001,tt+dd); o.connect(g); g.connect(filter); o.start(tt); o.stop(tt+dd+0.05);
    const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type='lowpass'; nf.frequency.value=800; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,tt); ng.gain.exponentialRampToValueAtTime(0.12*velocity*vol*boom,tt+0.005); ng.gain.exponentialRampToValueAtTime(0.0001,tt+0.08); n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(tt); n.stop(tt+0.1); };
  if(p.roll){ for(let i=0;i<10;i++) hit(t+i*0.1,p.f*(i%2?1.01:0.99),p.g*(0.7+i*0.03),0.35); }
  else hit(t,p.f,p.g,p.d);
  sendReverb(c, filter, s.reverb ?? 18);
}

// ---------- Choir Pad ----------
export function playChoirPad(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('choirPad'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const vowel=clamp((s.vowel??55)/100,0,1); const swell=clamp((s.swell??60)/100,0.01,1);
  const dur=2.4; const atk=0.1+swell*0.7;
  const formant=c.createBiquadFilter(); formant.type='bandpass'; formant.frequency.value=500+vowel*900; formant.Q.value=2.5; const formant2=c.createBiquadFilter(); formant2.type='bandpass'; formant2.frequency.value=1500+vowel*1200; formant2.Q.value=2;
  const mix=c.createGain(); mix.gain.value=0.5; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(1800+tone*35,900,7000);
  formant.connect(mix); formant2.connect(mix); mix.connect(lp); lp.connect(getOutput());
  [-6,-2,0,2,6].forEach((det,i)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.value=f; o.detune.value=det; const peak=0.07*velocity*vol*(i===2?1.2:0.8); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+atk); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.3); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.5); o.connect(g); g.connect(formant); g.connect(formant2); o.start(t); o.stop(t+dur+0.55); });
  sendReverb(c, lp, s.reverb ?? 35);
}

// ---------- Ambient Drone ----------
export function playAmbientDrone(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('ambientDrone'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const motion=clamp((s.motion??50)/100,0,1); const depth=clamp((s.depth??60)/100,0.2,1.6);
  const dur=3.0; const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(800+tone*30,300,4000); filter.Q.value=0.4; filter.connect(getOutput());
  [0.5,1,2].forEach((m,i)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type=i===0?'sine':'triangle'; o.frequency.value=f*m; const lfo=c.createOscillator(); const lg=c.createGain(); lfo.type='sine'; lfo.frequency.value=0.2+motion*0.6+i*0.1; lg.gain.value=f*m*0.003*motion; lfo.connect(lg); lg.connect(o.frequency); const peak=(i===0?0.18*depth: i===1?0.14:0.06)*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.6); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.5); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.8); o.connect(g); g.connect(filter); o.start(t); o.stop(t+dur+0.9); lfo.start(t); lfo.stop(t+dur+0.9); });
  sendReverb(c, filter, s.reverb ?? 35);
}

// ---------- Double Bass ----------
export function playDoubleBass(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('doubleBass'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const bow=clamp((s.bow??50)/100,0,1); const growl=clamp((s.growl??45)/100,0,1);
  const dur= bow>0.5 ? 1.6 : 0.9;
  const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(500+tone*25+growl*300,250,3500); filter.Q.value=0.7; filter.connect(getOutput());
  const osc=c.createOscillator(); const g=c.createGain(); osc.type=bow>0.5?'sawtooth':'triangle'; osc.frequency.value=f;
  const peak=0.45*velocity*vol; const atk=bow>0.5?0.12:0.01; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+atk); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*0.4),t+(bow>0.5?0.8:0.25)); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+dur+0.05);
  const o2=c.createOscillator(); const g2=c.createGain(); o2.type='sine'; o2.frequency.value=f; g2.gain.setValueAtTime(0.0001,t); g2.gain.linearRampToValueAtTime(0.2*velocity*vol,t+atk); g2.gain.exponentialRampToValueAtTime(0.0001,t+dur); o2.connect(g2); g2.connect(getOutput()); o2.start(t); o2.stop(t+dur+0.05);
  sendReverb(c, filter, s.reverb ?? 16);
}

// ---------- Celesta ----------
export function playCelesta(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('celesta'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const ring=clamp((s.ring??70)/70,0.3,1.9); const sparkle=clamp((s.sparkle??70)/70,0.3,1.8);
  const dur=1.5*ring; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(3500+tone*45,2000,10000); lp.connect(getOutput());
  [{m:1,g:0.45,d:1},{m:4,g:0.18*sparkle,d:0.45},{m:5.6,g:0.08*sparkle,d:0.3},{m:8,g:0.04*sparkle,d:0.2}].forEach(p=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.value=f*p.m; const peak=p.g*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.004); g.gain.exponentialRampToValueAtTime(0.0001,t+dur*p.d); o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05); });
  sendReverb(c, lp, s.reverb ?? 24);
}

// ---------- Rhodes Electric Piano ----------
export function playRhodes(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('rhodes');
  const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate;
  const bell=clamp((s.bell??55)/100,0,1); const trem=clamp((s.tremolo??25)/100,0,1);
  const dur=2.2;
  const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(1600+tone*45,700,8000); lp.connect(getOutput());
  const g=c.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,0.38*velocity*vol),t+0.01); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,0.18*velocity*vol),t+0.35); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  const o1=c.createOscillator(); o1.type='sine'; o1.frequency.value=f;
  const o2=c.createOscillator(); o2.type='sine'; o2.frequency.value=f*2.01; const g2=c.createGain(); g2.gain.value=0.12+bell*0.25;
  const tremOsc=c.createOscillator(); const tremGain=c.createGain(); tremOsc.type='sine'; tremOsc.frequency.value=4.5; tremGain.gain.value=trem*0.25; tremOsc.connect(tremGain); tremGain.connect(g.gain);
  o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp);
  o1.start(t); o2.start(t); tremOsc.start(t); o1.stop(t+dur+0.05); o2.stop(t+dur+0.05); tremOsc.stop(t+dur+0.05);
  sendReverb(c, lp, s.reverb ?? 18);
}

// ---------- Trombone ----------
export function playTrombone(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('trombone');
  const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate;
  const slide=clamp((s.slide??35)/100,0,1); const brass=clamp((s.brass??55)/100,0,1);
  const dur=1.1;
  const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(900+tone*30+brass*600,400,5000); filter.Q.value=0.7; filter.connect(getOutput());
  const osc=c.createOscillator(); osc.type='sawtooth'; osc.frequency.setValueAtTime(f*(1-slide*0.08), t); osc.frequency.exponentialRampToValueAtTime(f, t+0.06+slide*0.12);
  const g=c.createGain(); const peak=0.26*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.05); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.12); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.15);
  osc.connect(g); g.connect(filter); osc.start(t); osc.stop(t+dur+0.2);
  sendReverb(c, filter, s.reverb ?? 16);
}

// ---------- Oboe ----------
export function playOboe(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('oboe');
  const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate;
  const reed=clamp((s.reed??60)/100,0,1); const vib=clamp((s.vibrato??35)/100,0,1);
  const dur=1.2;
  const filter=c.createBiquadFilter(); filter.type='bandpass'; filter.frequency.value=clamp(1200+tone*20,700,5000); filter.Q.value=1.2+reed*1.5; filter.connect(getOutput());
  const osc=c.createOscillator(); osc.type='sawtooth'; osc.frequency.value=f;
  const lfo=c.createOscillator(); const lfoG=c.createGain(); lfo.type='sine'; lfo.frequency.value=5.2; lfoG.gain.value=f*0.012*vib; lfo.connect(lfoG); lfoG.connect(osc.frequency);
  const g=c.createGain(); const peak=0.22*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.06); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.1); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.15);
  osc.connect(g); g.connect(filter); osc.start(t); lfo.start(t); osc.stop(t+dur+0.2); lfo.stop(t+dur+0.2);
  sendReverb(c, filter, s.reverb ?? 18);
}

// ---------- Vibraphone ----------
export function playVibraphone(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('vibraphone');
  const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate;
  const ring=clamp((s.ring??75)/75,0.3,2.0); const vib=clamp((s.vibrato??40)/100,0,1);
  const dur=2.0*ring;
  const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(3000+tone*45,1500,10000); lp.connect(getOutput());
  [{m:1,g:0.45,d:1},{m:4,g:0.12,d:0.5},{m:10,g:0.05,d:0.25}].forEach(p=>{
    const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.value=f*p.m;
    if (vib>0.01){ const l=c.createOscillator(); const lg=c.createGain(); l.type='sine'; l.frequency.value=5.5; lg.gain.value=f*p.m*0.008*vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t+dur+0.1); }
    const peak=p.g*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.005); g.gain.exponentialRampToValueAtTime(0.0001,t+dur*p.d);
    o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.1);
  });
  sendReverb(c, lp, s.reverb ?? 22);
}

// ---------- Conga ----------
export function playConga(pad, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,tuneRate}=ctl('conga');
  const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const slap=clamp((s.slap??60)/60,0.3,1.8); const ring=clamp((s.ring??50)/50,0.3,1.8);
  const map={low:{f:170*tuneRate,d:0.35*ring,g:0.7,noise:0.03},open:{f:230*tuneRate,d:0.28*ring,g:0.65,noise:0.04},slap:{f:320*tuneRate,d:0.12,g:0.55,noise:0.18*slap},mute:{f:260*tuneRate,d:0.06,g:0.45,noise:0.02},bass:{f:140*tuneRate,d:0.4*ring,g:0.75,noise:0.03},heel:{f:160*tuneRate,d:0.18,g:0.4,noise:0.02},tip:{f:300*tuneRate,d:0.1,g:0.45,noise:0.08},roll:{f:240*tuneRate,d:0.35*ring,g:0.4,noise:0.05,roll:true}};
  const p=map[pad]||map.open;
  const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp(1500+tone*35,700,7000); filter.connect(getOutput());
  const hit=(tt,ff,gg,dd,nn)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.setValueAtTime(ff*1.4,tt); o.frequency.exponentialRampToValueAtTime(ff,tt+0.03); const peak=gg*velocity*vol; g.gain.setValueAtTime(0.0001,tt); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),tt+0.005); g.gain.exponentialRampToValueAtTime(0.0001,tt+dd); o.connect(g); g.connect(filter); o.start(tt); o.stop(tt+dd+0.05);
    const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type='bandpass'; nf.frequency.value=2200; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,tt); ng.gain.exponentialRampToValueAtTime(Math.max(0.0002,nn*velocity*vol),tt+0.002); ng.gain.exponentialRampToValueAtTime(0.0001,tt+0.04); n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(tt); n.stop(tt+0.06); };
  if(p.roll){ for(let i=0;i<5;i++) hit(t+i*0.07,p.f*(i%2?1.05:0.97),p.g*0.7,p.d*0.25,p.noise*0.5); }
  else hit(t,p.f,p.g,p.d,p.noise);
  sendReverb(c, filter, s.reverb ?? 10);
}

// ---------- Tambourine ----------
export function playTambourine(pad, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone}=ctl('tambourine');
  const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const jingle=clamp((s.jingle??65)/65,0.3,1.8); const tight=clamp((s.tightness??55)/55,0.3,1.8);
  const map={shake:{d:0.18/tight,g:0.22,hp:5000,hit:false},tap:{d:0.05,g:0.25,hp:4500,hit:true},roll:{d:0.4/tight,g:0.16,hp:5500,roll:true},soft:{d:0.12/tight,g:0.12,hp:4000},accent:{d:0.1/tight,g:0.32,hp:6000,hit:true},jingle:{d:0.22/tight,g:0.2,hp:5200},mute:{d:0.03,g:0.18,hp:5000,hit:true},double:{d:0.08,g:0.2,hp:5000,double:true}};
  const p=map[pad]||map.shake;
  const make=(tt,dur,gain)=>{ const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const hp=c.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=clamp(p.hp + tone*10,2000,10000); const bp=c.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=clamp(6500*jingle,3000,11000); bp.Q.value=0.8; const g=c.createGain(); g.gain.setValueAtTime(0.0001,tt); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,gain*velocity*vol),tt+0.004); g.gain.exponentialRampToValueAtTime(0.0001,tt+dur); n.connect(hp); hp.connect(bp); bp.connect(g); g.connect(getOutput()); n.start(tt); n.stop(tt+dur+0.03); };
  make(t,p.d,p.g);
  if(p.hit){ const o=c.createOscillator(); const g=c.createGain(); o.type='triangle'; o.frequency.value=1800; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.05*velocity*vol,t+0.002); g.gain.exponentialRampToValueAtTime(0.0001,t+0.03); o.connect(g); g.connect(getOutput()); o.start(t); o.stop(t+0.04); }
  if(p.roll){ for(let i=1;i<6;i++) make(t+i*0.06,p.d*0.3,p.g*0.55); }
  if(p.double) make(t+0.09,p.d,p.g*0.8);
  sendReverb(c, getOutput(), s.reverb ?? 8);
}

// ---------- Taiko ----------
export function playTaiko(pad, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,tuneRate}=ctl('taiko');
  const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const power=clamp((s.power??70)/70,0.3,1.8); const ring=clamp((s.ring??45)/45,0.3,1.8);
  const map={don:{f:90*tuneRate,d:0.7*ring,g:0.9,noise:0.08,type:'center'},ka:{f:220*tuneRate,d:0.18,g:0.55,noise:0.12,type:'rim'},big:{f:70*tuneRate,d:1.0*ring,g:1.0,noise:0.1,type:'center'},rim:{f:500*tuneRate,d:0.08,g:0.4,noise:0.16,type:'rim'},roll:{f:120*tuneRate,d:0.8*ring,g:0.55,noise:0.06,roll:true},soft:{f:110*tuneRate,d:0.5*ring,g:0.4,noise:0.04,type:'center'},accent:{f:85*tuneRate,d:0.8*ring,g:1.0,noise:0.12,type:'center'},stick:{f:900*tuneRate,d:0.04,g:0.28,noise:0.1,type:'rim'}};
  const p=map[pad]||map.don;
  const filter=c.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=clamp((p.type==='rim'?2500:900)+tone*20,300,7000); filter.connect(getOutput());
  const hit=(tt,ff,gg,dd,nn)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.setValueAtTime(ff*1.5,tt); o.frequency.exponentialRampToValueAtTime(ff,tt+0.05); const peak=gg*velocity*vol*power; g.gain.setValueAtTime(0.0001,tt); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),tt+0.006); g.gain.exponentialRampToValueAtTime(0.0001,tt+dd); o.connect(g); g.connect(filter); o.start(tt); o.stop(tt+dd+0.05);
    const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type=p.type==='rim'?'highpass':'lowpass'; nf.frequency.value=p.type==='rim'?1800:1200; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,tt); ng.gain.exponentialRampToValueAtTime(Math.max(0.0002,nn*velocity*vol),tt+0.003); ng.gain.exponentialRampToValueAtTime(0.0001,tt+0.08); n.connect(nf); nf.connect(ng); ng.connect(filter); n.start(tt); n.stop(tt+0.1); };
  if(p.roll){ for(let i=0;i<8;i++) hit(t+i*0.09,p.f*(i%2?1.02:0.98),p.g*(0.65+i*0.03),0.2,p.noise); }
  else hit(t,p.f,p.g,p.d,p.noise);
  sendReverb(c, filter, s.reverb ?? 16);
}

// ---------- Grand Piano ----------
export function playGrandPiano(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('grandPiano'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const bright=clamp((s.brightness??60)/60,0.3,1.8); const body=clamp((s.body??65)/65,0.3,1.8);
  const dur=2.4; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(1800+tone*45*bright,800,9000); lp.connect(getOutput());
  [{m:1,g:0.34,d:1,t:'triangle'},{m:2,g:0.12*bright,d:0.55,t:'sine'},{m:3,g:0.06*bright,d:0.35,t:'sine'},{m:4,g:0.03*bright,d:0.2,t:'sine'}].forEach(p=>{ const o=c.createOscillator(); const g=c.createGain(); o.type=p.t; o.frequency.value=f*p.m; const peak=p.g*velocity*vol*body; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.008); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*0.25),t+0.35); g.gain.exponentialRampToValueAtTime(0.0001,t+dur*p.d); o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05); });
  sendReverb(c, lp, s.reverb ?? 18);
}

// ---------- Harpsichord ----------
export function playHarpsichord(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('harpsichord'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const pluck=clamp((s.pluck??70)/70,0.3,1.8); const bright=clamp((s.brightness??65)/65,0.3,1.8);
  const dur=1.2; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(2200+tone*50*bright,1000,10000); lp.Q.value=0.8; lp.connect(getOutput());
  const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.value=f; const peak=0.28*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.004); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*0.2),t+0.12*pluck); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05);
  const o2=c.createOscillator(); const g2=c.createGain(); o2.type='square'; o2.frequency.value=f*2; g2.gain.setValueAtTime(0.0001,t); g2.gain.exponentialRampToValueAtTime(0.04*velocity*vol*bright,t+0.003); g2.gain.exponentialRampToValueAtTime(0.0001,t+0.25); o2.connect(g2); g2.connect(lp); o2.start(t); o2.stop(t+0.3);
  sendReverb(c, lp, s.reverb ?? 14);
}

// ---------- Synth Lead ----------
export function playSynthLead(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('synthLead'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const glide=clamp((s.glide??20)/100,0,1); const bite=clamp((s.bite??60)/60,0.3,1.8);
  const dur=0.9; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.setValueAtTime(clamp(1200+tone*40*bite,500,9000),t); lp.frequency.exponentialRampToValueAtTime(clamp(700+tone*20,300,5000),t+dur); lp.Q.value=4; lp.connect(getOutput());
  const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.setValueAtTime(f*(1-glide*0.08),t); o.frequency.exponentialRampToValueAtTime(f,t+0.05+glide*0.15);
  const peak=0.22*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.015); g.gain.setValueAtTime(Math.max(0.0002,peak*0.75),t+dur-0.1); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.08);
  o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.1);
  sendReverb(c, lp, s.reverb ?? 12);
}

// ---------- Viola ----------
export function playViola(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('viola'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const warmth=clamp((s.warmth??65)/65,0.3,1.6); const vib=clamp((s.vibrato??35)/100,0,1);
  const dur=1.5; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(1400+tone*35,700,7000); lp.connect(getOutput());
  const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.value=f;
  const lfo=c.createOscillator(); const lg=c.createGain(); lfo.type='sine'; lfo.frequency.value=5.4; lg.gain.value=f*0.01*vib; lfo.connect(lg); lg.connect(o.frequency);
  const peak=0.2*velocity*vol*warmth; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.08); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.15); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.2);
  o.connect(g); g.connect(lp); o.start(t); lfo.start(t); o.stop(t+dur+0.25); lfo.stop(t+dur+0.25);
  sendReverb(c, lp, s.reverb ?? 22);
}

// ---------- Shamisen ----------
export function playShamisen(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('shamisen'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const snap=clamp((s.snap??60)/60,0.3,1.8); const buzz=clamp((s.buzz??45)/100,0,1);
  const dur=1.1; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(2200+tone*45*snap,900,9000); lp.Q.value=1+buzz*2; lp.connect(getOutput());
  const o=c.createOscillator(); const g=c.createGain(); o.type='square'; o.frequency.value=f; const peak=0.18*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.004); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05);
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime(0.06*snap*velocity*vol,t+0.002); ng.gain.exponentialRampToValueAtTime(0.0001,t+0.03); n.connect(ng); ng.connect(lp); n.start(t); n.stop(t+0.05);
  sendReverb(c, lp, s.reverb ?? 14);
}

// ---------- Oud ----------
export function playOud(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('oud'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const pluck=clamp((s.pluck??55)/55,0.3,1.8); const body=clamp((s.body??65)/65,0.3,1.8);
  const dur=1.5; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(1800+tone*40,800,8000); lp.Q.value=0.8; lp.connect(getOutput());
  const o=c.createOscillator(); const g=c.createGain(); o.type='triangle'; o.frequency.value=f; const peak=0.32*velocity*vol*body; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.006); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*0.28),t+0.25); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05);
  const o2=c.createOscillator(); const g2=c.createGain(); o2.type='sine'; o2.frequency.value=f*2; g2.gain.setValueAtTime(0.0001,t); g2.gain.exponentialRampToValueAtTime(0.08*velocity*vol*pluck,t+0.005); g2.gain.exponentialRampToValueAtTime(0.0001,t+0.5); o2.connect(g2); g2.connect(lp); o2.start(t); o2.stop(t+0.6);
  sendReverb(c, lp, s.reverb ?? 18);
}

// ---------- Slap Bass ----------
export function playSlapBass(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('slapBass'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const slap=clamp((s.slap??70)/70,0.3,1.8); const thump=clamp((s.thump??60)/60,0.3,1.8);
  const dur=0.8; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(900+tone*35*slap,400,6000); lp.Q.value=2; lp.connect(getOutput());
  const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.setValueAtTime(f*1.8,t); o.frequency.exponentialRampToValueAtTime(f,t+0.05);
  const peak=0.34*velocity*vol*thump; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.008); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05);
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type='highpass'; nf.frequency.value=1500; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime(0.12*velocity*vol*slap,t+0.002); ng.gain.exponentialRampToValueAtTime(0.0001,t+0.03); n.connect(nf); nf.connect(ng); ng.connect(getOutput()); n.start(t); n.stop(t+0.04);
  sendReverb(c, lp, s.reverb ?? 6);
}

// ---------- Recorder ----------
export function playRecorder(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('recorder'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const air=clamp((s.air??55)/100,0,1); const soft=clamp((s.softness??55)/100,0,1);
  const dur=1.0; const bp=c.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=f; bp.Q.value=2.5; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(2000+tone*35,900,7000); bp.connect(lp); lp.connect(getOutput());
  const o=c.createOscillator(); o.type='sine'; o.frequency.value=f; const g=c.createGain(); const peak=0.24*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.04+soft*0.06); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.08); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.1);
  o.connect(g); g.connect(bp); o.start(t); o.stop(t+dur+0.15);
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const nf=c.createBiquadFilter(); nf.type='bandpass'; nf.frequency.value=f*2; nf.Q.value=1; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.linearRampToValueAtTime(0.03*air*velocity*vol,t+0.05); ng.gain.exponentialRampToValueAtTime(0.0001,t+dur); n.connect(nf); nf.connect(ng); ng.connect(lp); n.start(t); n.stop(t+dur+0.05);
  sendReverb(c, lp, s.reverb ?? 14);
}

// ---------- Didgeridoo ----------
export function playDidgeridoo(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('didgeridoo'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const drone=clamp((s.drone??75)/75,0.3,1.7); const growl=clamp((s.growl??45)/100,0,1);
  const dur=1.8; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(500+tone*20,200,3000); lp.connect(getOutput());
  const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.value=f/2; const peak=0.24*velocity*vol*drone; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.08); g.gain.setValueAtTime(Math.max(0.0002,peak*0.9),t+dur-0.2); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.2);
  const lfo=c.createOscillator(); const lg=c.createGain(); lfo.type='square'; lfo.frequency.value=6+growl*8; lg.gain.value=20*growl; lfo.connect(lg); lg.connect(o.frequency);
  o.connect(g); g.connect(lp); o.start(t); lfo.start(t); o.stop(t+dur+0.25); lfo.stop(t+dur+0.25);
  sendReverb(c, lp, s.reverb ?? 16);
}

// ---------- English Horn ----------
export function playEnglishHorn(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('englishHorn'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const reed=clamp((s.reed??60)/100,0,1); const vib=clamp((s.vibrato??35)/100,0,1);
  const dur=1.4; const bp=c.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=clamp(900+tone*18,500,4000); bp.Q.value=1.0+reed; bp.connect(getOutput());
  const o=c.createOscillator(); o.type='sawtooth'; o.frequency.value=f; const lfo=c.createOscillator(); const lg=c.createGain(); lfo.type='sine'; lfo.frequency.value=5; lg.gain.value=f*0.01*vib; lfo.connect(lg); lg.connect(o.frequency);
  const g=c.createGain(); const peak=0.2*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.07); g.gain.setValueAtTime(Math.max(0.0002,peak*0.85),t+dur-0.15); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.2);
  o.connect(g); g.connect(bp); o.start(t); lfo.start(t); o.stop(t+dur+0.25); lfo.stop(t+dur+0.25);
  sendReverb(c, bp, s.reverb ?? 20);
}

// ---------- Snare / Marching ----------
export function playSnareMarch(pad, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,tuneRate}=ctl('snareMarch'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const snap=clamp((s.snap??65)/65,0.3,1.8); const buzz=clamp((s.buzz??55)/55,0.3,1.8);
  const map={hit:{f:190*tuneRate,d:0.18,g:0.6,n:0.22*snap,b:buzz},rim:{f:340*tuneRate,d:0.08,g:0.45,n:0.14*snap,b:0.2},roll:{f:200*tuneRate,d:0.6,g:0.4,n:0.12*snap,b:buzz,roll:true},flam:{f:190*tuneRate,d:0.18,g:0.55,n:0.2*snap,b:buzz,flam:true},soft:{f:190*tuneRate,d:0.14,g:0.3,n:0.1*snap,b:buzz*0.6},accent:{f:190*tuneRate,d:0.22,g:0.8,n:0.28*snap,b:buzz},buzz:{f:200*tuneRate,d:0.35,g:0.45,n:0.1*snap,b:buzz*1.4},stick:{f:1200*tuneRate,d:0.03,g:0.2,n:0.06,b:0}};
  const p=map[pad]||map.hit;
  const hit=(tt,gg,dd)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='triangle'; o.frequency.setValueAtTime(p.f*1.5,tt); o.frequency.exponentialRampToValueAtTime(p.f,tt+0.02); g.gain.setValueAtTime(0.0001,tt); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,gg*velocity*vol),tt+0.005); g.gain.exponentialRampToValueAtTime(0.0001,tt+dd); const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(2000+tone*30,800,8000); o.connect(g); g.connect(lp); lp.connect(getOutput()); o.start(tt); o.stop(tt+dd+0.05);
    const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const hp=c.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=1800; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,tt); ng.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.n*velocity*vol),tt+0.002); ng.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.n*0.25*velocity*vol*p.b),tt+0.05); ng.gain.exponentialRampToValueAtTime(0.0001,tt+Math.max(dd,0.18)); n.connect(hp); hp.connect(ng); ng.connect(getOutput()); n.start(tt); n.stop(tt+0.35); };
  if(p.roll){ for(let i=0;i<10;i++) hit(t+i*0.05,p.g*(0.7+(i%2)*0.1),0.08); }
  else if(p.flam){ hit(t-0.02<0?t:t-0.0001, p.g*0.45,0.06); hit(t,p.g,0.18); } // flam: quick grace + main (if scheduled in future both fine)
  else hit(t,p.g,p.d);
  sendReverb(c, getOutput(), s.reverb ?? 10);
}

// ---------- Tubular Bells ----------
export function playTubularBells(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('tubularBells'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const ring=clamp((s.ring??80)/80,0.3,2.0); const bright=clamp((s.brightness??65)/65,0.3,1.8);
  const dur=2.6*ring; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(3500+tone*40,1500,10000); lp.connect(getOutput());
  [{m:1,g:0.45,d:1},{m:2.4,g:0.18*bright,d:0.7},{m:3.8,g:0.1*bright,d:0.5},{m:5.2,g:0.06*bright,d:0.35}].forEach(p=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.value=f*p.m; const peak=p.g*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+dur*p.d); o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.1); });
  sendReverb(c, lp, s.reverb ?? 26);
}

// ---------- Pad Synth ----------
export function playPadSynth(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('padSynth'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const width=clamp((s.width??60)/100,0,1); const movement=clamp((s.movement??45)/100,0,1);
  const dur=2.4; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(1200+tone*35,500,6000); lp.connect(getOutput());
  [-8*width,0,8*width].forEach((det,i)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.value=f; o.detune.value=det; const lfo=c.createOscillator(); const lg=c.createGain(); lfo.type='sine'; lfo.frequency.value=0.3+movement*0.8; lg.gain.value=8*movement; lfo.connect(lg); lg.connect(o.frequency); const peak=0.1*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.25); g.gain.setValueAtTime(Math.max(0.0002,peak*0.8),t+dur-0.4); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.5); o.connect(g); g.connect(lp); o.start(t); lfo.start(t); o.stop(t+dur+0.6); lfo.stop(t+dur+0.6); });
  sendReverb(c, lp, s.reverb ?? 30);
}

// ---------- Pluck Synth ----------
export function playPluckSynth(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('pluckSynth'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const pluck=clamp((s.pluck??65)/65,0.3,1.8); const decay=clamp((s.decay??55)/55,0.3,2.0);
  const dur=0.8*decay; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.setValueAtTime(clamp(2500+tone*50*pluck,1000,10000),t); lp.frequency.exponentialRampToValueAtTime(400,t+dur); lp.connect(getOutput());
  const o=c.createOscillator(); const g=c.createGain(); o.type='square'; o.frequency.value=f; const peak=0.2*velocity*vol; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.004); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.05);
  sendReverb(c, lp, s.reverb ?? 14);
}

// ---------- 808/909 Kit ----------
export function playKit909(pad, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,tuneRate}=ctl('kit909'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const punch=clamp((s.punch??65)/65,0.3,1.8); const snap=clamp((s.snap??60)/60,0.3,1.8);
  const map={kick:{f:55*tuneRate,d:0.45,g:0.9,type:'kick'},snare:{f:180*tuneRate,d:0.2,g:0.6,type:'snare'},clap:{f:400*tuneRate,d:0.18,g:0.5,type:'clap'},ch:{f:7000,d:0.05,g:0.22,type:'hat'},oh:{f:7000,d:0.25,g:0.2,type:'hat'},tom:{f:140*tuneRate,d:0.28,g:0.55,type:'tom'},crash:{f:5000,d:0.7,g:0.25,type:'crash'},rim:{f:900*tuneRate,d:0.04,g:0.35,type:'rim'}};
  const p=map[pad]||map.kick;
  const out=getOutput();
  if(p.type==='kick'){ const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.setValueAtTime(p.f*2.2*punch,t); o.frequency.exponentialRampToValueAtTime(p.f,t+0.05); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*velocity*vol),t+0.008); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d); o.connect(g); g.connect(out); o.start(t); o.stop(t+p.d+0.05); const click=c.createOscillator(); const cg=c.createGain(); click.type='square'; click.frequency.value=60; cg.gain.setValueAtTime(0.0001,t); cg.gain.exponentialRampToValueAtTime(0.1*punch*velocity*vol,t+0.002); cg.gain.exponentialRampToValueAtTime(0.0001,t+0.02); click.connect(cg); cg.connect(out); click.start(t); click.stop(t+0.03); }
  else if(p.type==='snare' || p.type==='clap' || p.type==='rim'){ const o=c.createOscillator(); const g=c.createGain(); o.type='triangle'; o.frequency.setValueAtTime(p.f*1.4,t); o.frequency.exponentialRampToValueAtTime(p.f,t+0.02); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*velocity*vol*0.5),t+0.004); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d*0.5); o.connect(g); g.connect(out); o.start(t); o.stop(t+p.d); const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const hp=c.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=1500; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*velocity*vol*snap),t+0.002); ng.gain.exponentialRampToValueAtTime(0.0001,t+p.d); n.connect(hp); hp.connect(ng); ng.connect(out); n.start(t); n.stop(t+p.d+0.05); }
  else if(p.type==='hat' || p.type==='crash'){ const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c); const hp=c.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=p.type==='crash'?5000:7000; const bp=c.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=p.type==='crash'?8000:9000; bp.Q.value=0.5; const ng=c.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*velocity*vol*snap),t+0.002); ng.gain.exponentialRampToValueAtTime(0.0001,t+p.d); n.connect(hp); hp.connect(bp); bp.connect(ng); ng.connect(out); n.start(t); n.stop(t+p.d+0.05); }
  else { const o=c.createOscillator(); const g=c.createGain(); o.type='sine'; o.frequency.setValueAtTime(p.f*1.5,t); o.frequency.exponentialRampToValueAtTime(p.f,t+0.04); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,p.g*velocity*vol),t+0.006); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d); o.connect(g); g.connect(out); o.start(t); o.stop(t+p.d+0.05); }
  sendReverb(c, out, s.reverb ?? 8);
}

// ---------- Brass Section / Orchestral Hit ----------
export function playBrassSection(midi, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone,cents,tuneRate}=ctl('brassSection'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const f=midiToFreq(midi+cents)*tuneRate; const power=clamp((s.power??70)/70,0.3,1.8); const bite=clamp((s.bite??55)/100,0,1);
  const dur=1.0; const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(1200+tone*35+bite*900,600,7000); lp.Q.value=0.7; lp.connect(getOutput());
  [-7,0,7].forEach((det,i)=>{ const o=c.createOscillator(); const g=c.createGain(); o.type='sawtooth'; o.frequency.value=f; o.detune.value=det; const peak=0.16*velocity*vol*power*(i===1?1.1:0.8); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.03); g.gain.setValueAtTime(Math.max(0.0002,peak*0.75),t+dur-0.15); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.15); o.connect(g); g.connect(lp); o.start(t); o.stop(t+dur+0.2); });
  sendReverb(c, lp, s.reverb ?? 20);
}

// ---------- Reverse Cymbal / Riser SFX ----------
export function playRiserSfx(pad, velocity=1, when=0) {
  velocity=Math.max(0,Math.min(1,Number(velocity)||0)); if(velocity<=0) return;
  const c=getCtx(); if(!c) return;
  const {s,vol,tone}=ctl('riserSfx'); const t=when>0?Math.max(when,c.currentTime):c.currentTime;
  const intensity=clamp((s.intensity??65)/65,0.3,1.8); const len=clamp((s.length??60)/60,0.4,2.0);
  const map={riser:{d:1.6*len,type:'riser'},impact:{d:0.8*len,type:'impact'},reverse:{d:1.2*len,type:'reverse'},whoosh:{d:0.9*len,type:'whoosh'},drop:{d:1.0*len,type:'drop'},swell:{d:1.8*len,type:'swell'},hit:{d:0.5*len,type:'impact'},noise:{d:1.2*len,type:'noise'}};
  const p=map[pad]||map.riser;
  const n=c.createBufferSource(); n.buffer=getNoiseBuffer(c);
  const bp=c.createBiquadFilter(); bp.type='bandpass'; bp.Q.value=1.2;
  const g=c.createGain(); const out=getOutput();
  const peak=0.28*velocity*vol*intensity;
  if(p.type==='riser' || p.type==='swell'){ bp.frequency.setValueAtTime(300,t); bp.frequency.exponentialRampToValueAtTime(clamp(4000+tone*50,1500,12000),t+p.d); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+p.d*0.85); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d+0.1); }
  else if(p.type==='reverse'){ bp.frequency.setValueAtTime(clamp(3000+tone*30,1000,8000),t); bp.frequency.exponentialRampToValueAtTime(600,t+p.d); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+p.d*0.7); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d); }
  else if(p.type==='impact' || p.type==='hit'){ bp.frequency.setValueAtTime(200,t); bp.frequency.exponentialRampToValueAtTime(120,t+0.1); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak*1.2),t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d); const o=c.createOscillator(); const og=c.createGain(); o.type='sine'; o.frequency.setValueAtTime(80,t); o.frequency.exponentialRampToValueAtTime(30,t+0.3); og.gain.setValueAtTime(0.0001,t); og.gain.exponentialRampToValueAtTime(Math.max(0.0002,0.5*velocity*vol),t+0.01); og.gain.exponentialRampToValueAtTime(0.0001,t+0.6); o.connect(og); og.connect(out); o.start(t); o.stop(t+0.7); }
  else if(p.type==='whoosh'){ bp.frequency.setValueAtTime(800,t); bp.frequency.exponentialRampToValueAtTime(4000,t+p.d*0.4); bp.frequency.exponentialRampToValueAtTime(500,t+p.d); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+p.d*0.35); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d); }
  else if(p.type==='drop'){ bp.frequency.setValueAtTime(4000,t); bp.frequency.exponentialRampToValueAtTime(120,t+p.d); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak),t+0.05); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d); }
  else { bp.frequency.value=1500; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(Math.max(0.0002,peak*0.6),t+0.1); g.gain.exponentialRampToValueAtTime(0.0001,t+p.d); }
  n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t+p.d+0.2);
  sendReverb(c, out, s.reverb ?? 24);
}

// ---------- DJ Decks (live audio) ----------
function makeDjDeck() {
  const ctx = getCtx();
  if (!ctx || !masterGain) return null;
  const input = ctx.createGain();
  const low = ctx.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = 320;
  low.gain.value = 0;
  const high = ctx.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = 3200;
  high.gain.value = 0;
  const gain = ctx.createGain();
  gain.gain.value = 0.9;
  input.connect(low);
  low.connect(high);
  high.connect(gain);
  gain.connect(getOutput());

  return { ctx, input, low, high, gain, source: null, buffer: null, startTime: 0, offset: 0, playing: false, rate: 1, volume: 0.9 };
}

const _dj = { A: null, B: null, xf: 0.5, xfGainA: null, xfGainB: null, master: null };

export function getDjDeck(which) {
  if (_dj[which]) return _dj[which];
  const deck = makeDjDeck();
  if (!deck) return null;
  // crossfader gains sit before masterGain connection; restructure
  deck.gain.disconnect();
  const xfGain = deck.ctx.createGain();
  deck.gain.connect(xfGain);
  xfGain.connect(getOutput());

  if (which === 'A') _dj.xfGainA = xfGain; else _dj.xfGainB = xfGain;
  _dj[which] = deck;
  applyDjCrossfader(_dj.xf);
  return deck;
}

export function applyDjCrossfader(value) {
  _dj.xf = Math.min(1, Math.max(0, value));
  const a = Math.cos(_dj.xf * 0.5 * Math.PI);
  const b = Math.cos((1 - _dj.xf) * 0.5 * Math.PI);
  const t = (getCtx()?.currentTime || 0) + 0.02;
  if (_dj.xfGainA) _dj.xfGainA.gain.setTargetAtTime(a, t, 0.02);
  if (_dj.xfGainB) _dj.xfGainB.gain.setTargetAtTime(b, t, 0.02);
  return _dj.xf;
}

export function getDjCrossfader() { return _dj.xf; }

function stopDjSource(deck) {
  if (deck.source) {
    try { deck.source.onended = null; deck.source.stop(); } catch { /* */ }
    try { deck.source.disconnect(); } catch { /* */ }
    deck.source = null;
  }
}

export function loadDjBuffer(which, buffer) {
  const deck = getDjDeck(which);
  if (!deck) return null;
  stopDjSource(deck);
  deck.buffer = buffer;
  deck.offset = 0;
  deck.startTime = 0;
  deck.playing = false;
  return deck;
}

export function playDj(which) {
  const deck = getDjDeck(which);
  if (!deck || !deck.buffer) return false;
  stopDjSource(deck);
  const src = deck.ctx.createBufferSource();
  src.buffer = deck.buffer;
  src.loop = true;
  src.playbackRate.value = deck.rate;
  src.connect(deck.input);
  const offset = Math.max(0, Math.min(deck.offset, deck.buffer.duration - 0.01));
  src.start(0, offset);
  deck.source = src;
  deck.startTime = deck.ctx.currentTime;
  deck.playing = true;
  return true;
}

export function pauseDj(which) {
  const deck = getDjDeck(which);
  if (!deck || !deck.playing) return 0;
  const elapsed = (deck.ctx.currentTime - deck.startTime) * deck.rate;
  deck.offset = (deck.offset + elapsed) % (deck.buffer?.duration || 1);
  stopDjSource(deck);
  deck.playing = false;
  return deck.offset;
}

export function seekDj(which, offsetSec) {
  const deck = getDjDeck(which);
  if (!deck || !deck.buffer) return 0;
  deck.offset = Math.max(0, Math.min(offsetSec, deck.buffer.duration));
  if (deck.playing) playDj(which);
  return deck.offset;
}

export function setDjRate(which, rate) {
  const deck = getDjDeck(which);
  if (!deck) return 1;
  // preserve position when changing rate while playing
  if (deck.playing && deck.source) {
    const elapsed = (deck.ctx.currentTime - deck.startTime) * deck.rate;
    deck.offset = (deck.offset + elapsed) % (deck.buffer?.duration || 1);
    deck.startTime = deck.ctx.currentTime;
    deck.source.playbackRate.value = rate;
  }
  deck.rate = Math.min(1.5, Math.max(0.5, rate));
  if (deck.source) deck.source.playbackRate.value = deck.rate;
  return deck.rate;
}

export function setDjVolume(which, vol) {
  const deck = getDjDeck(which);
  if (!deck) return 0;
  deck.volume = Math.min(1, Math.max(0, vol));
  deck.gain.gain.setTargetAtTime(deck.volume, deck.ctx.currentTime, 0.02);
  return deck.volume;
}

export function setDjEq(which, { bass, treble }) {
  const deck = getDjDeck(which);
  if (!deck) return;
  if (typeof bass === 'number') deck.low.gain.setTargetAtTime(bass, deck.ctx.currentTime, 0.03);
  if (typeof treble === 'number') deck.high.gain.setTargetAtTime(treble, deck.ctx.currentTime, 0.03);
}

export function getDjPosition(which) {
  const deck = getDjDeck(which);
  if (!deck || !deck.buffer) return { offset: 0, duration: 0, playing: false, rate: 1 };
  let offset = deck.offset;
  if (deck.playing) {
    const elapsed = (deck.ctx.currentTime - deck.startTime) * deck.rate;
    offset = (deck.offset + elapsed) % deck.buffer.duration;
  }
  return { offset, duration: deck.buffer.duration, playing: deck.playing, rate: deck.rate, volume: deck.volume };
}

export async function decodeDjFile(file) {
  const ctx = getCtx() || ensureAudio();
  if (!ctx) throw new Error('Audio unavailable');
  const arr = await file.arrayBuffer();
  return await ctx.decodeAudioData(arr.slice(0));
}

export function makeDemoLoop(kind = 'house') {
  const ctx = getCtx() || ensureAudio();
  if (!ctx) return null;
  const sr = ctx.sampleRate;
  const bpm = kind === 'techno' ? 130 : kind === 'hiphop' ? 92 : 124;
  const bars = 2;
  const seconds = (60 / bpm) * 4 * bars;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  const stepSec = 60 / bpm / 4; // 16th
  const steps = Math.floor(seconds / stepSec);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    // kick on quarters
    const beat = (60 / bpm);
    const kickPos = t % beat;
    const kick = kickPos < 0.12 ? Math.exp(-kickPos * 45) * Math.sin(kickPos * 140) * 0.9 : 0;
    // hat on 8ths
    const hatPos = t % (beat / 2);
    const hat = hatPos < 0.03 ? (Math.random() * 2 - 1) * Math.exp(-hatPos * 180) * 0.18 : 0;
    // bass
    const note = kind === 'hiphop' ? 55 : kind === 'techno' ? 52 : 55;
    const bassFreq = note * Math.pow(2, (Math.floor(t / (beat * 2)) % 2 === 0 ? 0 : -5) / 12);
    const bassEnv = (t % (beat)) < 0.18 ? Math.exp(-(t % beat) * 18) : 0;
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * bassEnv * 0.35;
    // stab
    const barPos = t % (beat * 4);
    const stabOn = kind !== 'hiphop' && barPos > beat * 2 && barPos < beat * 2 + 0.12;
    const stab = stabOn ? (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 277.18 * t) + Math.sin(2 * Math.PI * 329.63 * t)) * Math.exp(-(barPos - beat * 2) * 20) * 0.08 : 0;
    const s = kick + hat + bass + stab;
    L[i] = Math.max(-1, Math.min(1, s));
    R[i] = Math.max(-1, Math.min(1, s * 0.98 + (Math.random() * 2 - 1) * 0.002));
  }
  return { buffer: buf, bpm, name: kind === 'techno' ? 'Techno Loop' : kind === 'hiphop' ? 'Hip-Hop Loop' : 'House Loop' };
}
