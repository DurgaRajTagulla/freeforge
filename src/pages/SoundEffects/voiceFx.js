// Non-destructive voice / singing modulation for custom audio clips.
// Every preset is a small Web Audio graph built from standard nodes, so the
// exact same modulation is heard in preview and baked into exports.

export const DEFAULT_VOICE_FX = Object.freeze({
  preset: 'none',
  pitch: 0,
  pitchMode: 'preserve',
  echo: 0,
  reverb: 0,
  clarity: 0,
  warmth: 0,
  boost: 1,
  gate: 0,
});

const CHARACTER_PRESETS = new Set([
  'none', 'robot', 'alien', 'telephone', 'radio', 'megaphone', 'walkie',
  'underwater', 'monster', 'vibrato', 'chorus',
]);

export const VOICE_FX_PRESETS = [
  {
    id: 'none',
    name: 'Natural',
    desc: 'No voice modulation',
    color: '#94a3b8',
    defaults: { preset: 'none', pitch: 0, echo: 0, reverb: 0, clarity: 0, warmth: 0, boost: 1 },
  },
  {
    id: 'studio',
    name: 'Studio clean',
    desc: 'Crisp broadcast polish: less mud, clearer presence, steady level',
    color: '#14b8a6',
    defaults: { preset: 'none', pitch: 0, echo: 0, reverb: 0.03, clarity: 0.7, warmth: 0.15, boost: 1.15 },
  },
  {
    id: 'announcer',
    name: 'Announcer',
    desc: 'Deep, warm movie-trailer / radio host voice',
    color: '#eab308',
    defaults: { preset: 'none', pitch: -1.5, echo: 0.04, reverb: 0.12, clarity: 0.55, warmth: 0.5, boost: 1.25 },
  },
  {
    id: 'chipmunk',
    name: 'Chipmunk',
    desc: 'High, bright cartoon voice',
    color: '#f59e0b',
    defaults: { preset: 'none', pitch: 5, echo: 0.05, reverb: 0.05, clarity: 0.2, warmth: 0, boost: 1 },
  },
  {
    id: 'deep',
    name: 'Deep',
    desc: 'Low, cinematic movie-trailer voice (keeps clip length)',
    color: '#a855f7',
    defaults: { preset: 'none', pitch: -4, echo: 0.1, reverb: 0.1, clarity: 0, warmth: 0.25, boost: 1 },
  },
  {
    id: 'robot',
    name: 'Robot',
    desc: 'Metallic ring-modulated robot voice',
    color: '#38bdf8',
    defaults: { preset: 'robot', pitch: 0, echo: 0.1, reverb: 0.05, clarity: 0.15, warmth: 0, boost: 1 },
  },
  {
    id: 'alien',
    name: 'Alien',
    desc: 'Warbling extraterrestrial voice',
    color: '#22c55e',
    defaults: { preset: 'alien', pitch: 2, echo: 0.2, reverb: 0.1, clarity: 0, warmth: 0, boost: 1 },
  },
  {
    id: 'telephone',
    name: 'Phone call',
    desc: 'Narrow old telephone band',
    color: '#f97316',
    defaults: { preset: 'telephone', pitch: 0, echo: 0, reverb: 0, clarity: 0, warmth: 0, boost: 1 },
  },
  {
    id: 'radio',
    name: 'FM Radio',
    desc: 'Warm broadcast compression with FM-style sheen',
    color: '#fb923c',
    defaults: { preset: 'radio', pitch: 0, echo: 0.05, reverb: 0.05, clarity: 0.25, warmth: 0.1, boost: 1.08 },
  },
  {
    id: 'megaphone',
    name: 'Megaphone',
    desc: 'Loudspeaker grit and midrange boost',
    color: '#eab308',
    defaults: { preset: 'megaphone', pitch: 0, echo: 0.1, reverb: 0.15, clarity: 0, warmth: 0, boost: 1 },
  },
  {
    id: 'walkie',
    name: 'Walkie-talkie',
    desc: 'Tight handheld radio band with crunchy drive',
    color: '#84cc16',
    defaults: { preset: 'walkie', pitch: 0, echo: 0.06, reverb: 0.02, clarity: 0, warmth: 0, boost: 1 },
  },
  {
    id: 'underwater',
    name: 'Underwater',
    desc: 'Muffled, slowly wobbling voice',
    color: '#06b6d4',
    defaults: { preset: 'underwater', pitch: -1, echo: 0, reverb: 0.15, clarity: 0, warmth: 0, boost: 1 },
  },
  {
    id: 'monster',
    name: 'Monster',
    desc: 'Growling low-pitched creature with gritty ring modulation',
    color: '#dc2626',
    defaults: { preset: 'monster', pitch: -5, echo: 0.15, reverb: 0.25, clarity: 0, warmth: 0.5, boost: 1.08 },
  },
  {
    id: 'vibrato',
    name: 'Vibrato',
    desc: 'Smooth singing wobble',
    color: '#f472b6',
    defaults: { preset: 'vibrato', pitch: 0, echo: 0, reverb: 0.15, clarity: 0, warmth: 0, boost: 1 },
  },
  {
    id: 'chorus',
    name: 'Chorus',
    desc: 'Doubled, lush stereo vocals for singing',
    color: '#8b5cf6',
    defaults: { preset: 'chorus', pitch: 0, echo: 0, reverb: 0.2, clarity: 0.15, warmth: 0, boost: 1.05 },
  },
  {
    id: 'echo',
    name: 'Echo',
    desc: 'Slapback repeats and trailing tail',
    color: '#60a5fa',
    defaults: { preset: 'none', pitch: 0, echo: 0.5, reverb: 0, clarity: 0, warmth: 0, boost: 1 },
  },
  {
    id: 'cave',
    name: 'Cave',
    desc: 'Deep echoing cavern with long reverb tail',
    color: '#64748b',
    defaults: { preset: 'none', pitch: -1.5, echo: 0.35, reverb: 0.65, clarity: 0, warmth: 0.15, boost: 1.05 },
  },
  {
    id: 'concert',
    name: 'Concert',
    desc: 'Big stage vocal with lush hall space',
    color: '#ec4899',
    defaults: { preset: 'chorus', pitch: 0, echo: 0.2, reverb: 0.45, clarity: 0.15, warmth: 0, boost: 1.1 },
  },
  {
    id: 'stadium',
    name: 'Stadium',
    desc: 'Huge arena echo and wide chorus',
    color: '#d946ef',
    defaults: { preset: 'chorus', pitch: 0, echo: 0.32, reverb: 0.55, clarity: 0.1, warmth: 0, boost: 1.1 },
  },
];

function roundHalf(value) {
  return Math.round(value * 2) / 2;
}

function roundStep(value, step = 0.05) {
  return Math.round(value / step) * step;
}

export function normalizeVoiceFx(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const preset = CHARACTER_PRESETS.has(input.preset) ? input.preset : 'none';
  const num = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const pitch = roundHalf(Math.min(6, Math.max(-6, num(input.pitch, 0))));
  const echo = Number(roundStep(Math.min(0.7, Math.max(0, num(input.echo, 0)))).toFixed(2));
  const reverb = Number(roundStep(Math.min(0.7, Math.max(0, num(input.reverb, 0)))).toFixed(2));
  const clarity = Number(roundStep(Math.min(1, Math.max(0, num(input.clarity, 0)))).toFixed(2));
  const warmth = Number(roundStep(Math.min(1, Math.max(0, num(input.warmth, 0)))).toFixed(2));
  const boost = Number(roundStep(Math.min(2, Math.max(0.5, num(input.boost, 1)))).toFixed(2));
  const gate = Number(roundStep(Math.min(1, Math.max(0, num(input.gate, 0)))).toFixed(2));
  const pitchMode = input.pitchMode === 'tape' ? 'tape' : 'preserve';
  return { preset, pitch, pitchMode, echo, reverb, clarity, warmth, boost, gate };
}

export function voiceRate(raw) {
  const fx = normalizeVoiceFx(raw);
  if (fx.pitchMode !== 'tape') return 1;
  return 2 ** (fx.pitch / 12);
}

export function voicePitchLatencySamples(rawFx) {
  const fx = normalizeVoiceFx(rawFx);
  if (fx.pitchMode !== 'preserve' || Math.abs(fx.pitch) < 0.001) return 0;
  const ratio = 2 ** (fx.pitch / 12);
  const grain = 1024;
  const hop = 512;
  const tol = Math.ceil(768 + hop * Math.abs(ratio - 1));
  const up = Math.max(0, ratio - 1);
  const grainNeed = Math.ceil((grain - 1) * up);
  const corrNeed = Math.ceil(hop * up) + 192;
  return tol + Math.max(grainNeed, corrNeed) + 8;
}

const VOICE_WORKLET_SOURCE = `
class VoicePitchGateProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const op = (options && options.processorOptions) || {};
    const semis = Math.max(-12, Math.min(12, Number(op.semitones) || 0));
    this.pitchRatio = Math.pow(2, semis / 12);
    this.gate = Math.max(0, Math.min(1, Number(op.gate) || 0));
    this.shift = Math.abs(this.pitchRatio - 1) > 0.0001;
    this.grain = 1024;
    this.hop = 512;
    this.win = 192;
    this.tol = Math.ceil(768 + this.hop * Math.abs(this.pitchRatio - 1));
    const up = Math.max(0, this.pitchRatio - 1);
    const grainNeed = Math.ceil((this.grain - 1) * up);
    const corrNeed = Math.ceil(this.hop * up) + this.win;
    this.delay = this.tol + Math.max(grainNeed, corrNeed) + 8;
    this.ringSize = 8192;
    this.buf0 = new Float32Array(this.ringSize);
    this.buf1 = new Float32Array(this.ringSize);
    this.mid = new Float32Array(this.ringSize);
    this.refBuf = new Float32Array(this.win);
    this.writeIndex = 0;
    this.counter = 0;
    this.grainActive = [false, false];
    this.grainStart = [0, 0];
    this.grainAge = [0, 0];
    this.slot = 0;
    this.lastStart = null;
    this.gateGain = 1;
    this.gateOpenCoeff = Math.exp(-1 / (sampleRate * 0.004));
    this.gateCloseCoeff = Math.exp(-1 / (sampleRate * 0.18));
  }
  findStart(nominal) {
    const rs = this.ringSize;
    const mid = this.mid;
    const refBuf = this.refBuf;
    const win = this.win;
    const ref = Math.round(this.lastStart + this.hop * this.pitchRatio);
    let ir = ref % rs;
    if (ir < 0) ir += rs;
    let refEnergy = 0;
    for (let k = 0; k < win; k++) {
      const v = mid[ir];
      refBuf[k] = v;
      refEnergy += v * v;
      ir += 1;
      if (ir >= rs) ir -= rs;
    }
    if (refEnergy < 1e-9) return nominal;
    const tol = this.tol;
    let bestD = 0;
    let bestScore = -2;
    for (let d = -tol; d <= tol; d += 4) {
      let ia = (nominal + d) % rs;
      if (ia < 0) ia += rs;
      let dot = 0;
      let energy = 0;
      for (let k = 0; k < win; k += 2) {
        const v = mid[ia];
        dot += v * refBuf[k];
        energy += v * v;
        ia += 2;
        if (ia >= rs) ia -= rs;
      }
      const score = dot / Math.sqrt(energy * refEnergy + 1e-12) - 1e-5 * Math.abs(d);
      if (score > bestScore) {
        bestScore = score;
        bestD = d;
      }
    }
    const c0 = Math.max(-tol, bestD - 4);
    const c1 = Math.min(tol, bestD + 4);
    for (let d = c0; d <= c1; d++) {
      let ia = (nominal + d) % rs;
      if (ia < 0) ia += rs;
      let dot = 0;
      let energy = 0;
      for (let k = 0; k < win; k++) {
        const v = mid[ia];
        dot += v * refBuf[k];
        energy += v * v;
        ia += 1;
        if (ia >= rs) ia -= rs;
      }
      const score = dot / Math.sqrt(energy * refEnergy + 1e-12) - 1e-5 * Math.abs(d);
      if (score > bestScore) {
        bestScore = score;
        bestD = d;
      }
    }
    return nominal + bestD;
  }
  spawnGrain() {
    const nominal = this.counter + 1 - this.delay;
    let start = nominal;
    if (this.lastStart !== null) {
      start = this.findStart(nominal);
    }
    this.lastStart = start;
    this.slot = 1 - this.slot;
    const gi = this.slot;
    this.grainActive[gi] = true;
    this.grainStart[gi] = start;
    this.grainAge[gi] = 0;
  }
  process(inputs, outputs) {
    const output = outputs[0];
    if (!output || !output.length) return true;
    const out0 = output[0];
    const out1 = output[1] || output[0];
    const input = inputs[0];
    const in0 = input && input[0] ? input[0] : null;
    const in1 = input && input[1] ? input[1] : in0;
    const frames = out0.length;
    const rs = this.ringSize;
    const grain = this.grain;
    const ratio = this.pitchRatio;
    for (let i = 0; i < frames; i++) {
      let x0 = in0 ? in0[i] : 0;
      let x1 = in1 ? in1[i] : 0;
      if (this.gate > 0.001) {
        const amp = Math.max(Math.abs(x0), Math.abs(x1));
        const threshold = Math.pow(10, (-60 + this.gate * 42) / 20);
        const target = amp > threshold ? 1 : 0;
        const coeff = target > this.gateGain ? this.gateOpenCoeff : this.gateCloseCoeff;
        this.gateGain = target + (this.gateGain - target) * coeff;
      } else {
        this.gateGain = 1;
      }
      x0 *= this.gateGain;
      x1 *= this.gateGain;
      if (!this.shift) {
        out0[i] = x0;
        if (out1 !== out0) out1[i] = x1;
        continue;
      }
      const wi = this.writeIndex;
      this.buf0[wi] = x0;
      this.buf1[wi] = x1;
      this.mid[wi] = (x0 + x1) * 0.5;
      this.writeIndex = wi + 1 >= rs ? 0 : wi + 1;
      if (this.counter % this.hop === 0) this.spawnGrain();
      let y0 = 0;
      let y1 = 0;
      for (let gi = 0; gi < 2; gi++) {
        if (!this.grainActive[gi]) continue;
        const age = this.grainAge[gi];
        if (age >= grain) {
          this.grainActive[gi] = false;
          continue;
        }
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * age) / grain);
        const pos = this.grainStart[gi] + age * ratio;
        const i0 = Math.floor(pos);
        const fr = pos - i0;
        let a = i0 % rs;
        if (a < 0) a += rs;
        const b = a + 1 >= rs ? 0 : a + 1;
        y0 += (this.buf0[a] + (this.buf0[b] - this.buf0[a]) * fr) * w;
        y1 += (this.buf1[a] + (this.buf1[b] - this.buf1[a]) * fr) * w;
        this.grainAge[gi] = age + 1;
      }
      out0[i] = y0;
      if (out1 !== out0) out1[i] = y1;
      this.counter += 1;
    }
    return true;
  }
}
registerProcessor('voice-pitch-gate', VoicePitchGateProcessor);
`;

const pitchWorkletReady = new WeakSet();
const pitchWorkletLoading = new WeakMap();

export function ensurePitchWorklet(ctx) {
  if (!ctx || !ctx.audioWorklet || typeof AudioWorkletNode === 'undefined' || typeof Blob === 'undefined') {
    return Promise.resolve(false);
  }
  if (pitchWorkletReady.has(ctx)) return Promise.resolve(true);
  const pending = pitchWorkletLoading.get(ctx);
  if (pending) return pending;
  let url = '';
  try {
    const blob = new Blob([VOICE_WORKLET_SOURCE], { type: 'application/javascript' });
    url = URL.createObjectURL(blob);
  } catch {
    return Promise.resolve(false);
  }
  const promise = ctx.audioWorklet.addModule(url)
    .then(() => {
      pitchWorkletReady.add(ctx);
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
      return true;
    })
    .catch(() => {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
      return false;
    });
  pitchWorkletLoading.set(ctx, promise);
  return promise;
}

export function isPitchWorkletReady(ctx) {
  return Boolean(ctx && pitchWorkletReady.has(ctx));
}

export function isVoiceFxActive(raw) {
  const fx = normalizeVoiceFx(raw);
  return fx.preset !== 'none' || Math.abs(fx.pitch) > 0.001 || fx.echo > 0.001 || fx.reverb > 0.001
    || fx.clarity > 0.001 || fx.warmth > 0.001 || Math.abs(fx.boost - 1) > 0.001 || fx.gate > 0.001;
}

export function matchVoiceFxPreset(raw) {
  const fx = normalizeVoiceFx(raw);
  for (const preset of VOICE_FX_PRESETS) {
    const d = normalizeVoiceFx(preset.defaults);
    if (
      d.preset === fx.preset
      && Math.abs(d.pitch - fx.pitch) < 0.001
      && d.pitchMode === fx.pitchMode
      && Math.abs(d.echo - fx.echo) < 0.001
      && Math.abs(d.reverb - fx.reverb) < 0.001
      && Math.abs(d.clarity - fx.clarity) < 0.001
      && Math.abs(d.warmth - fx.warmth) < 0.001
      && Math.abs(d.boost - fx.boost) < 0.001
      && Math.abs(d.gate - fx.gate) < 0.001
    ) {
      return preset.id;
    }
  }
  return 'custom';
}

const reverbImpulseCache = new WeakMap();

function getReverbImpulse(ctx) {
  const cached = reverbImpulseCache.get(ctx);
  if (cached) return cached;
  const sr = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sr * 2.2));
  const impulse = ctx.createBuffer(2, length, sr);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    let seed = (ch === 0 ? 0x1234567 : 0x89abcdef) >>> 0;
    let smooth = 0;
    for (let i = 0; i < length; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      smooth = smooth * 0.58 + white * 0.42;
      const t = i / length;
      const attack = t < 0.0015 ? t / 0.0015 : 1;
      const early = t < 0.03 ? 0.35 * Math.sin((t / 0.03) * Math.PI) : 0;
      data[i] = smooth * attack * (1 - t) ** 2.8 + early * (1 - t);
    }
  }
  reverbImpulseCache.set(ctx, impulse);
  return impulse;
}

function makeSaturationCurve(drive) {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const amount = 1 + Math.max(0, drive) * 4;
  const norm = Math.tanh(amount);
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * amount) / norm;
  }
  return curve;
}

/**
 * Wires `input` through the requested voice modulation into `output`.
 * Returns cleanup metadata: `nodes` to disconnect and `sources` (LFOs and
 * carrier oscillators) to stop. `when` is the AudioContext start time.
 */
export function buildVoiceFxChain(ctx, input, output, rawFx, when = 0) {
  const fx = normalizeVoiceFx(rawFx);
  const nodes = [];
  const sources = [];
  const track = (node) => {
    nodes.push(node);
    return node;
  };
  const gain = (value = 1) => {
    const g = ctx.createGain();
    g.gain.value = value;
    return track(g);
  };
  const filter = (type, frequency, q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return track(f);
  };
  const oscillator = (type, frequency, startAt) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = frequency;
    track(o);
    sources.push(o);
    try { o.start(startAt); } catch { /* ignore */ }
    return o;
  };
  const makeDelay = (maxTime, delayTime) => {
    const d = ctx.createDelay(maxTime);
    d.delayTime.value = delayTime;
    return track(d);
  };
  const makeShaper = (drive) => {
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeSaturationCurve(drive);
    shaper.oversample = '2x';
    return track(shaper);
  };
  const makeCompressor = (threshold = -24, ratio = 3, attack = 0.004, release = 0.22) => {
    if (typeof ctx.createDynamicsCompressor !== 'function') return null;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = threshold;
    comp.knee.value = 24;
    comp.ratio.value = ratio;
    comp.attack.value = attack;
    comp.release.value = release;
    return track(comp);
  };
  const makePanner = (pan) => {
    if (typeof ctx.createStereoPanner !== 'function') return null;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    return track(panner);
  };
  const connectThrough = (node, next) => {
    if (!next) return node;
    node.connect(next);
    return next;
  };

  let stageIn = input;
  const wantShift = fx.pitchMode === 'preserve' && Math.abs(fx.pitch) > 0.001 && isPitchWorkletReady(ctx);
  const wantGate = fx.gate > 0.001 && isPitchWorkletReady(ctx);
  if ((wantShift || wantGate) && typeof AudioWorkletNode !== 'undefined') {
    try {
      const shifter = new AudioWorkletNode(ctx, 'voice-pitch-gate', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers',
        processorOptions: {
          semitones: wantShift ? fx.pitch : 0,
          gate: wantGate ? fx.gate : 0,
        },
      });
      track(shifter);
      input.connect(shifter);
      stageIn = shifter;
    } catch { /* worklet unavailable — fall back cleanly */ }
  }

  let stageOut = stageIn;
  const preset = fx.preset;

  if (preset === 'robot') {
    const ring = gain(0);
    const carrier = oscillator('sine', 56, when);
    carrier.connect(ring.gain);
    stageIn.connect(ring);
    const hp = filter('highpass', 160, 0.9);
    const lp = filter('lowpass', 3800, 0.9);
    ring.connect(hp);
    hp.connect(lp);
    const out = gain(0.62);
    lp.connect(out);
    stageOut = out;
  } else if (preset === 'alien') {
    const ring = gain(0);
    const carrier = oscillator('sine', 27, when);
    const wobble = oscillator('sine', 5.5, when);
    const wobbleAmt = gain(8);
    wobble.connect(wobbleAmt);
    wobbleAmt.connect(carrier.frequency);
    carrier.connect(ring.gain);
    stageIn.connect(ring);
    const hp = filter('highpass', 240, 0.9);
    const lp = filter('lowpass', 4300, 0.9);
    ring.connect(hp);
    hp.connect(lp);
    const out = gain(0.62);
    lp.connect(out);
    stageOut = out;
  } else if (preset === 'telephone') {
    const hp = filter('highpass', 330, 0.9);
    const band = filter('peaking', 1800, 1.1);
    band.gain.value = 4;
    const lp = filter('lowpass', 3100, 0.9);
    const shaper = makeShaper(0.22);
    const comp = makeCompressor(-22, 3);
    const out = gain(0.95);
    stageIn.connect(hp);
    hp.connect(band);
    band.connect(lp);
    const tail = connectThrough(lp, shaper);
    connectThrough(tail, comp).connect(out);
    stageOut = out;
  } else if (preset === 'radio') {
    const hp = filter('highpass', 90, 0.8);
    const body = filter('lowshelf', 200, 0.8);
    body.gain.value = 2.5;
    const presence = filter('peaking', 2600, 0.9);
    presence.gain.value = 3.5;
    const lp = filter('lowpass', 7800, 0.8);
    const shaper = makeShaper(0.12);
    const comp = makeCompressor(-20, 4, 0.003, 0.18);
    const out = gain(1.02);
    stageIn.connect(hp);
    hp.connect(body);
    body.connect(presence);
    presence.connect(lp);
    const tail = connectThrough(lp, shaper);
    connectThrough(tail, comp).connect(out);
    stageOut = out;
  } else if (preset === 'walkie') {
    const hp = filter('highpass', 520, 1.1);
    const peak = filter('peaking', 1450, 1.3);
    peak.gain.value = 8;
    const lp = filter('lowpass', 2700, 1.1);
    const shaper = makeShaper(0.75);
    const comp = makeCompressor(-18, 5, 0.002, 0.15);
    const out = gain(0.7);
    stageIn.connect(hp);
    hp.connect(peak);
    peak.connect(lp);
    const tail = connectThrough(lp, shaper);
    connectThrough(tail, comp).connect(out);
    stageOut = out;
  } else if (preset === 'megaphone') {
    const hp = filter('highpass', 420, 0.8);
    const peak = filter('peaking', 1700, 1.1);
    peak.gain.value = 8;
    const shaper = makeShaper(0.55);
    const lp = filter('lowpass', 4300, 0.9);
    const out = gain(0.72);
    stageIn.connect(hp);
    hp.connect(peak);
    peak.connect(shaper);
    shaper.connect(lp);
    lp.connect(out);
    stageOut = out;
  } else if (preset === 'underwater') {
    const lp = filter('lowpass', 480, 4);
    const trem = gain(0.88);
    const lfo = oscillator('sine', 5, when);
    const lfoAmt = gain(0.16);
    lfo.connect(lfoAmt);
    lfoAmt.connect(trem.gain);
    const out = gain(0.9);
    stageIn.connect(lp);
    lp.connect(trem);
    trem.connect(out);
    stageOut = out;
  } else if (preset === 'monster') {
    const ring = gain(0);
    const carrier = oscillator('sine', 21, when);
    carrier.connect(ring.gain);
    stageIn.connect(ring);
    const hp = filter('highpass', 55, 0.8);
    const lp = filter('lowpass', 1900, 0.9);
    const shaper = makeShaper(0.45);
    const comp = makeCompressor(-20, 4);
    const out = gain(0.72);
    ring.connect(hp);
    hp.connect(lp);
    const tail = connectThrough(lp, shaper);
    connectThrough(tail, comp).connect(out);
    stageOut = out;
  } else if (preset === 'vibrato') {
    const delay = makeDelay(0.1, 0.024);
    const lfo = oscillator('sine', 5.4, when);
    const lfoAmt = gain(0.0032);
    lfo.connect(lfoAmt);
    lfoAmt.connect(delay.delayTime);
    const mix = gain(1);
    const dry = gain(0.28);
    const wet = gain(0.86);
    stageIn.connect(dry);
    dry.connect(mix);
    stageIn.connect(delay);
    delay.connect(wet);
    wet.connect(mix);
    stageOut = mix;
  } else if (preset === 'chorus') {
    const mix = gain(1);
    const dry = gain(0.72);
    stageIn.connect(dry);
    dry.connect(mix);
    const voices = [
      { delay: 0.018, rate: 0.55, depth: 0.004, level: 0.46, pan: -0.55 },
      { delay: 0.027, rate: 0.78, depth: 0.005, level: 0.4, pan: 0.55 },
      { delay: 0.036, rate: 0.33, depth: 0.006, level: 0.3, pan: 0 },
    ];
    for (const voice of voices) {
      const delay = makeDelay(0.1, voice.delay);
      const lfo = oscillator('sine', voice.rate, when);
      const lfoAmt = gain(voice.depth);
      lfo.connect(lfoAmt);
      lfoAmt.connect(delay.delayTime);
      const wet = gain(voice.level);
      const panner = makePanner(voice.pan);
      stageIn.connect(delay);
      delay.connect(wet);
      if (panner) { wet.connect(panner); panner.connect(mix); } else { wet.connect(mix); }
    }
    stageOut = mix;
  }

  // Tone shaping: clarity (de-mud + presence + gentle compression) and warmth (body).
  if (fx.clarity > 0.001) {
    const hp = filter('highpass', 70 + fx.clarity * 30, 0.75);
    const mud = filter('peaking', 280, 0.9);
    mud.gain.value = -3.8 * fx.clarity;
    const presence = filter('peaking', 3200, 0.9);
    presence.gain.value = 4.8 * fx.clarity;
    const air = filter('highshelf', 8500, 0.7);
    air.gain.value = 2.2 * fx.clarity;
    stageOut.connect(hp);
    hp.connect(mud);
    mud.connect(presence);
    presence.connect(air);
    stageOut = air;
    const comp = makeCompressor(-24, 1 + fx.clarity * 3.5, 0.004, 0.22);
    if (comp) {
      stageOut.connect(comp);
      stageOut = comp;
    }
  }
  if (fx.warmth > 0.001) {
    const body = filter('lowshelf', 170, 0.8);
    body.gain.value = 3.2 * fx.warmth;
    const lowMid = filter('peaking', 420, 0.85);
    lowMid.gain.value = -1.8 * fx.warmth;
    stageOut.connect(body);
    body.connect(lowMid);
    stageOut = lowMid;
  }

  const hasEcho = fx.echo > 0.001;
  const hasReverb = fx.reverb > 0.001;
  let finalOut = stageOut;

  if (hasEcho || hasReverb) {
    const mix = gain(1);
    stageOut.connect(mix);
    if (hasEcho) {
      const delay = makeDelay(1, 0.26);
      const feedback = gain(Math.min(0.6, 0.12 + fx.echo * 0.58));
      const wet = gain(fx.echo);
      stageOut.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(mix);
    }
    if (hasReverb) {
      const convolver = ctx.createConvolver();
      track(convolver);
      convolver.buffer = getReverbImpulse(ctx);
      const wet = gain(fx.reverb * 0.95);
      stageOut.connect(convolver);
      convolver.connect(wet);
      wet.connect(mix);
    }
    finalOut = mix;
  }

  if (Math.abs(fx.boost - 1) > 0.001) {
    const boost = gain(fx.boost);
    finalOut.connect(boost);
    finalOut = boost;
  }

  finalOut.connect(output);
  return { nodes, sources };
}
