// Non-destructive voice / singing modulation for custom audio clips.
// Every preset is a small Web Audio graph built from standard nodes, so the
// exact same modulation is heard in preview and baked into exports.

export const DEFAULT_VOICE_FX = Object.freeze({
  preset: 'none',
  pitch: 0,
  echo: 0,
  reverb: 0,
});

const CHARACTER_PRESETS = new Set([
  'none', 'robot', 'alien', 'telephone', 'megaphone', 'underwater', 'vibrato', 'chorus',
]);

export const VOICE_FX_PRESETS = [
  {
    id: 'none',
    name: 'Natural',
    desc: 'No voice modulation',
    color: '#94a3b8',
    defaults: { preset: 'none', pitch: 0, echo: 0, reverb: 0 },
  },
  {
    id: 'chipmunk',
    name: 'Chipmunk',
    desc: 'High, bright cartoon voice',
    color: '#f59e0b',
    defaults: { preset: 'none', pitch: 5, echo: 0.05, reverb: 0.05 },
  },
  {
    id: 'deep',
    name: 'Deep',
    desc: 'Low, slowed movie-trailer voice',
    color: '#a855f7',
    defaults: { preset: 'none', pitch: -4, echo: 0.1, reverb: 0.1 },
  },
  {
    id: 'robot',
    name: 'Robot',
    desc: 'Metallic ring-modulated robot voice',
    color: '#38bdf8',
    defaults: { preset: 'robot', pitch: 0, echo: 0.1, reverb: 0.05 },
  },
  {
    id: 'alien',
    name: 'Alien',
    desc: 'Warbling extraterrestrial voice',
    color: '#22c55e',
    defaults: { preset: 'alien', pitch: 2, echo: 0.2, reverb: 0.1 },
  },
  {
    id: 'telephone',
    name: 'Phone call',
    desc: 'Narrow old telephone band',
    color: '#f97316',
    defaults: { preset: 'telephone', pitch: 0, echo: 0, reverb: 0 },
  },
  {
    id: 'megaphone',
    name: 'Megaphone',
    desc: 'Loudspeaker grit and midrange boost',
    color: '#eab308',
    defaults: { preset: 'megaphone', pitch: 0, echo: 0.1, reverb: 0.15 },
  },
  {
    id: 'underwater',
    name: 'Underwater',
    desc: 'Muffled, slowly wobbling voice',
    color: '#06b6d4',
    defaults: { preset: 'underwater', pitch: -1, echo: 0, reverb: 0.15 },
  },
  {
    id: 'vibrato',
    name: 'Vibrato',
    desc: 'Smooth singing wobble',
    color: '#f472b6',
    defaults: { preset: 'vibrato', pitch: 0, echo: 0, reverb: 0.15 },
  },
  {
    id: 'chorus',
    name: 'Chorus',
    desc: 'Doubled, lush vocals for singing',
    color: '#8b5cf6',
    defaults: { preset: 'chorus', pitch: 0, echo: 0, reverb: 0.2 },
  },
  {
    id: 'echo',
    name: 'Echo',
    desc: 'Slapback repeats and trailing tail',
    color: '#60a5fa',
    defaults: { preset: 'none', pitch: 0, echo: 0.5, reverb: 0 },
  },
  {
    id: 'concert',
    name: 'Concert',
    desc: 'Big stage vocal with hall space',
    color: '#ec4899',
    defaults: { preset: 'chorus', pitch: 0, echo: 0.2, reverb: 0.45 },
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
  const pitchRaw = Number(input.pitch);
  const echoRaw = Number(input.echo);
  const reverbRaw = Number(input.reverb);
  const pitch = roundHalf(Math.min(6, Math.max(-6, Number.isFinite(pitchRaw) ? pitchRaw : 0)));
  const echo = Number(roundStep(Math.min(0.7, Math.max(0, Number.isFinite(echoRaw) ? echoRaw : 0))).toFixed(2));
  const reverb = Number(roundStep(Math.min(0.7, Math.max(0, Number.isFinite(reverbRaw) ? reverbRaw : 0))).toFixed(2));
  return { preset, pitch, echo, reverb };
}

export function voiceRate(raw) {
  const fx = raw && typeof raw === 'object' ? raw : DEFAULT_VOICE_FX;
  const pitch = Number(fx.pitch);
  const safe = Number.isFinite(pitch) ? Math.min(6, Math.max(-6, pitch)) : 0;
  return 2 ** (safe / 12);
}

export function isVoiceFxActive(raw) {
  const fx = normalizeVoiceFx(raw);
  return fx.preset !== 'none' || Math.abs(fx.pitch) > 0.001 || fx.echo > 0.001 || fx.reverb > 0.001;
}

export function matchVoiceFxPreset(raw) {
  const fx = normalizeVoiceFx(raw);
  for (const preset of VOICE_FX_PRESETS) {
    const d = preset.defaults;
    if (
      d.preset === fx.preset
      && Math.abs(d.pitch - fx.pitch) < 0.001
      && Math.abs(d.echo - fx.echo) < 0.001
      && Math.abs(d.reverb - fx.reverb) < 0.001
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
  const length = Math.max(1, Math.floor(sr * 1.7));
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
      data[i] = smooth * attack * (1 - t) ** 2.6;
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

  let stageOut = input;
  const preset = fx.preset;

  if (preset === 'robot') {
    const ring = gain(0);
    const carrier = oscillator('sine', 56, when);
    carrier.connect(ring.gain);
    input.connect(ring);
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
    input.connect(ring);
    const hp = filter('highpass', 240, 0.9);
    const lp = filter('lowpass', 4300, 0.9);
    ring.connect(hp);
    hp.connect(lp);
    const out = gain(0.62);
    lp.connect(out);
    stageOut = out;
  } else if (preset === 'telephone') {
    const hp = filter('highpass', 330, 0.8);
    const lp = filter('lowpass', 3100, 0.8);
    const shaper = makeShaper(0.18);
    const out = gain(0.9);
    input.connect(hp);
    hp.connect(lp);
    lp.connect(shaper);
    shaper.connect(out);
    stageOut = out;
  } else if (preset === 'megaphone') {
    const hp = filter('highpass', 420, 0.8);
    const peak = filter('peaking', 1700, 1.1);
    peak.gain.value = 8;
    const shaper = makeShaper(0.55);
    const lp = filter('lowpass', 4300, 0.9);
    const out = gain(0.72);
    input.connect(hp);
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
    input.connect(lp);
    lp.connect(trem);
    trem.connect(out);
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
    input.connect(dry);
    dry.connect(mix);
    input.connect(delay);
    delay.connect(wet);
    wet.connect(mix);
    stageOut = mix;
  } else if (preset === 'chorus') {
    const mix = gain(0.9);
    const dry = gain(0.78);
    input.connect(dry);
    dry.connect(mix);
    const voices = [
      { delay: 0.018, rate: 0.55, depth: 0.004, level: 0.5 },
      { delay: 0.027, rate: 0.78, depth: 0.005, level: 0.42 },
    ];
    for (const voice of voices) {
      const delay = makeDelay(0.1, voice.delay);
      const lfo = oscillator('sine', voice.rate, when);
      const lfoAmt = gain(voice.depth);
      lfo.connect(lfoAmt);
      lfoAmt.connect(delay.delayTime);
      const wet = gain(voice.level);
      input.connect(delay);
      delay.connect(wet);
      wet.connect(mix);
    }
    stageOut = mix;
  }

  const hasEcho = fx.echo > 0.001;
  const hasReverb = fx.reverb > 0.001;

  if (!hasEcho && !hasReverb) {
    stageOut.connect(output);
  } else {
    const mix = gain(1);
    stageOut.connect(mix);
    if (hasEcho) {
      const delay = makeDelay(1, 0.24);
      const feedback = gain(Math.min(0.58, 0.1 + fx.echo * 0.55));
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
      const wet = gain(fx.reverb * 0.9);
      stageOut.connect(convolver);
      convolver.connect(wet);
      wet.connect(mix);
    }
    mix.connect(output);
  }

  return { nodes, sources };
}
