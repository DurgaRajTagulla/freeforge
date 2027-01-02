// Synthesized WebAudio sound effects for Strike Zone (no audio files).
const STORAGE_KEY = 'freeforge_strike_ops_muted';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = (() => {
      try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
    })();
  }

  ensure() {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.9;
        this.master.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 1.0);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      } catch {
        this.ctx = null;
        this.master = null;
        return null;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  setMuted(value) {
    this.muted = !!value;
    try { localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0'); } catch { /* ignore */ }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  _out(vol = 1) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return null;
    if (vol === 1) return this.master;
    const g = ctx.createGain();
    g.gain.value = vol;
    g.connect(this.master);
    return g;
  }

  tone(freq, dur, { type = 'sine', vol = 0.2, to = null, delay = 0, attack = 0.004 } = {}) {
    const ctx = this.ctx || this.ensure();
    if (!ctx) return;
    const out = this._out(1);
    if (!out) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(freq, 1), t0);
      if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t0 + Math.min(attack, dur * 0.5));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(out);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch { /* ignore */ }
  }

  noise(dur, { vol = 0.3, delay = 0, type = 'lowpass', freq = 2000, to = null, q = 0.8, attack = 0.002 } = {}) {
    const ctx = this.ctx || this.ensure();
    if (!ctx || !this.noiseBuf) return;
    const out = this._out(1);
    if (!out) return;
    try {
      const t0 = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = ctx.createBiquadFilter();
      filt.type = type;
      filt.frequency.setValueAtTime(freq, t0);
      if (to) filt.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t0 + dur);
      filt.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t0 + Math.min(attack, dur * 0.4));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(out);
      src.start(t0 + Math.random() * 0.01);
      src.stop(t0 + dur + 0.05);
    } catch { /* ignore */ }
  }

  // ---- Weapon sounds ----
  shot(kind = 'rifle') {
    this.ensure();
    // Layered synthetic gunshot: crack (transient) + body + low punch + mechanical tail.
    if (kind === 'rifle') {
      // AK-47: sharp crack, punchy mid body, metallic clack
      this.noise(0.028, { vol: 0.95, type: 'highpass', freq: 3200, to: 1800, attack: 0.001 });
      this.noise(0.12, { vol: 0.62, type: 'bandpass', freq: 2200, to: 520, q: 0.7, attack: 0.001 });
      this.noise(0.22, { vol: 0.55, type: 'lowpass', freq: 4200, to: 220, attack: 0.001 });
      this.tone(92, 0.16, { type: 'triangle', vol: 0.55, to: 38 });
      this.tone(54, 0.22, { type: 'sine', vol: 0.42, to: 28 });
      this.noise(0.05, { vol: 0.18, type: 'bandpass', freq: 900, q: 2.2, delay: 0.045 }); // action
      this.tone(620, 0.018, { type: 'square', vol: 0.06, delay: 0.04, to: 320 });
    } else if (kind === 'smg') {
      // MP-5: tight crack, lighter body, fast action
      this.noise(0.02, { vol: 0.72, type: 'highpass', freq: 3800, to: 2200, attack: 0.001 });
      this.noise(0.075, { vol: 0.46, type: 'bandpass', freq: 2600, to: 700, q: 0.8, attack: 0.001 });
      this.noise(0.12, { vol: 0.36, type: 'lowpass', freq: 5200, to: 420, attack: 0.001 });
      this.tone(140, 0.08, { type: 'triangle', vol: 0.32, to: 60 });
      this.tone(78, 0.1, { type: 'sine', vol: 0.24, to: 40 });
      this.noise(0.03, { vol: 0.12, type: 'bandpass', freq: 1200, q: 2.0, delay: 0.03 });
    } else if (kind === 'shotgun') {
      // M-870: heavy boom + pump rack
      this.noise(0.035, { vol: 1.0, type: 'highpass', freq: 1800, to: 900, attack: 0.001 });
      this.noise(0.28, { vol: 0.85, type: 'lowpass', freq: 2600, to: 140, attack: 0.001 });
      this.noise(0.18, { vol: 0.45, type: 'bandpass', freq: 700, to: 180, q: 0.5, attack: 0.002 });
      this.tone(70, 0.26, { type: 'triangle', vol: 0.7, to: 28 });
      this.tone(42, 0.34, { type: 'sine', vol: 0.58, to: 22 });
      // pump action
      this.noise(0.06, { vol: 0.2, type: 'bandpass', freq: 900, q: 1.6, delay: 0.34 });
      this.tone(180, 0.04, { type: 'square', vol: 0.08, delay: 0.34, to: 120 });
      this.noise(0.05, { vol: 0.22, type: 'bandpass', freq: 1400, q: 1.8, delay: 0.58 });
      this.tone(260, 0.035, { type: 'square', vol: 0.07, delay: 0.58, to: 180 });
    } else if (kind === 'lmg') {
      // M-249: deep mechanical thump, belt-fed clatter
      this.noise(0.03, { vol: 0.9, type: 'highpass', freq: 2600, to: 1400, attack: 0.001 });
      this.noise(0.16, { vol: 0.68, type: 'bandpass', freq: 1800, to: 380, q: 0.7, attack: 0.001 });
      this.noise(0.26, { vol: 0.58, type: 'lowpass', freq: 3200, to: 160, attack: 0.001 });
      this.tone(82, 0.18, { type: 'triangle', vol: 0.58, to: 32 });
      this.tone(48, 0.26, { type: 'sine', vol: 0.46, to: 24 });
      this.noise(0.045, { vol: 0.22, type: 'bandpass', freq: 1100, q: 2.6, delay: 0.05 }); // mechanism
      this.tone(420, 0.015, { type: 'square', vol: 0.07, delay: 0.05, to: 260 });
      this.noise(0.035, { vol: 0.1, type: 'highpass', freq: 5000, delay: 0.07 }); // brass/case
    } else if (kind === 'sniper') {
      // AWM: huge crack, heavy body, bolt action after
      this.noise(0.035, { vol: 1.0, type: 'highpass', freq: 4200, to: 1600, attack: 0.001 });
      this.noise(0.2, { vol: 0.8, type: 'bandpass', freq: 1600, to: 260, q: 0.6, attack: 0.001 });
      this.noise(0.42, { vol: 0.62, type: 'lowpass', freq: 5000, to: 120, attack: 0.001 });
      this.tone(78, 0.3, { type: 'triangle', vol: 0.62, to: 26 });
      this.tone(40, 0.55, { type: 'sine', vol: 0.58, to: 20 });
      this.noise(0.6, { vol: 0.16, type: 'lowpass', freq: 600, to: 90, delay: 0.12 }); // tail
      // bolt cycle
      this.noise(0.05, { vol: 0.16, type: 'bandpass', freq: 1400, q: 2.0, delay: 0.55 });
      this.tone(320, 0.03, { type: 'square', vol: 0.06, delay: 0.55, to: 200 });
      this.noise(0.05, { vol: 0.18, type: 'bandpass', freq: 1700, q: 2.0, delay: 0.72 });
      this.tone(380, 0.03, { type: 'square', vol: 0.06, delay: 0.72, to: 240 });
    } else {
      // Pistol: sharp crack, light punch
      this.noise(0.022, { vol: 0.78, type: 'highpass', freq: 3400, to: 1800, attack: 0.001 });
      this.noise(0.09, { vol: 0.48, type: 'bandpass', freq: 2200, to: 600, q: 0.8, attack: 0.001 });
      this.noise(0.14, { vol: 0.38, type: 'lowpass', freq: 3800, to: 320, attack: 0.001 });
      this.tone(160, 0.09, { type: 'triangle', vol: 0.34, to: 60 });
      this.tone(95, 0.12, { type: 'sine', vol: 0.26, to: 45 });
      this.noise(0.03, { vol: 0.1, type: 'bandpass', freq: 1600, q: 2.0, delay: 0.035 });
    }
  }

  botShot(distance = 10) {
    const v = Math.max(0.08, Math.min(0.5, 1 - distance / 55));
    this.noise(0.14, { vol: 0.32 * v, type: 'lowpass', freq: 2600, to: 300 });
    this.tone(110, 0.12, { type: 'triangle', vol: 0.22 * v, to: 45 });
  }

  dryFire() {
    this.ensure();
    this.tone(1600, 0.02, { type: 'square', vol: 0.1 });
    this.noise(0.025, { vol: 0.12, type: 'highpass', freq: 3000 });
  }

  swap() {
    this.ensure();
    this.noise(0.05, { vol: 0.16, type: 'bandpass', freq: 1800, q: 2 });
    this.tone(420, 0.04, { type: 'square', vol: 0.06 });
  }

  reload(kind = 'rifle') {
    this.ensure();
    const pitch = kind === 'rifle' ? 1 : kind === 'smg' ? 1.18 : kind === 'shotgun' ? 0.78
      : kind === 'lmg' ? 0.86 : kind === 'sniper' ? 0.92 : 1.3;
    this.noise(0.05, { vol: 0.2, type: 'bandpass', freq: 1500 * pitch, q: 2 });
    this.tone(260 * pitch, 0.05, { type: 'square', vol: 0.07 });
    this.noise(0.06, { vol: 0.22, type: 'bandpass', freq: 900 * pitch, q: 1.5, delay: 0.42 });
    this.tone(180 * pitch, 0.06, { type: 'square', vol: 0.09, delay: 0.42 });
    this.noise(0.05, { vol: 0.24, type: 'bandpass', freq: 2100 * pitch, q: 2.5, delay: 0.86 });
    this.tone(520 * pitch, 0.04, { type: 'square', vol: 0.08, delay: 0.86 });
  }

  // ---- Impact / feedback ----
  hit(headshot = false) {
    this.ensure();
    if (headshot) {
      this.tone(1500, 0.06, { type: 'triangle', vol: 0.22, to: 2200 });
      this.tone(2400, 0.09, { type: 'sine', vol: 0.16, delay: 0.03 });
    } else {
      this.noise(0.035, { vol: 0.24, type: 'bandpass', freq: 2600, q: 2 });
      this.tone(880, 0.035, { type: 'square', vol: 0.07 });
    }
  }

  ricochet() {
    if (Math.random() > 0.35) return;
    this.ensure();
    const f = 1700 + Math.random() * 1400;
    this.tone(f, 0.12, { type: 'sine', vol: 0.09, to: f * 0.45 });
  }

  hurt() {
    this.ensure();
    this.noise(0.18, { vol: 0.35, type: 'lowpass', freq: 600, to: 150 });
    this.tone(95, 0.18, { type: 'sine', vol: 0.32, to: 45 });
  }

  kill() {
    this.ensure();
    this.noise(0.25, { vol: 0.3, type: 'lowpass', freq: 900, to: 120 });
    this.tone(520, 0.12, { type: 'triangle', vol: 0.16, to: 780 });
    this.tone(780, 0.16, { type: 'triangle', vol: 0.13, to: 1170, delay: 0.08 });
  }

  // ---- Grenades ----
  throwNade() {
    this.ensure();
    this.noise(0.16, { vol: 0.16, type: 'bandpass', freq: 1500, to: 420, q: 0.9 });
    this.tone(300, 0.08, { type: 'triangle', vol: 0.08, to: 160 });
  }

  bounce(distance = 8) {
    const v = Math.max(0.05, Math.min(0.6, 1 - distance / 30));
    this.noise(0.035, { vol: 0.18 * v, type: 'bandpass', freq: 1900, q: 2.4 });
    this.tone(420, 0.035, { type: 'square', vol: 0.05 * v, to: 260 });
  }

  smokePop(distance = 8) {
    const v = Math.max(0.1, Math.min(0.9, 1 - distance / 45));
    this.ensure();
    this.noise(0.55, { vol: 0.36 * v, type: 'highpass', freq: 2600, to: 4200, attack: 0.02 });
    this.noise(0.7, { vol: 0.3 * v, type: 'lowpass', freq: 900, to: 300, attack: 0.05 });
    this.tone(180, 0.18, { type: 'sine', vol: 0.22 * v, to: 70 });
    this.tone(900, 0.05, { type: 'square', vol: 0.07 * v });
  }

  explosion(distance = 8) {
    const v = Math.max(0.12, Math.min(1, 1 - distance / 65));
    this.ensure();
    this.noise(0.75, { vol: 0.85 * v, type: 'lowpass', freq: 2400, to: 90, attack: 0.004 });
    this.noise(0.16, { vol: 0.5 * v, type: 'bandpass', freq: 900, to: 220, q: 0.6 });
    this.tone(72, 0.55, { type: 'sine', vol: 0.72 * v, to: 24 });
    this.tone(140, 0.28, { type: 'triangle', vol: 0.5 * v, to: 32 });
    this.noise(0.9, { vol: 0.22 * v, type: 'lowpass', freq: 500, to: 80, delay: 0.18 });
  }

  // ---- Shop / meta ----
  buy() {
    this.ensure();
    this.tone(880, 0.06, { type: 'triangle', vol: 0.16 });
    this.tone(1320, 0.09, { type: 'triangle', vol: 0.14, delay: 0.06 });
    this.noise(0.05, { vol: 0.08, type: 'highpass', freq: 4200, delay: 0.05 });
  }

  denied() {
    this.ensure();
    this.tone(190, 0.11, { type: 'square', vol: 0.1, to: 130 });
    this.tone(140, 0.14, { type: 'square', vol: 0.09, delay: 0.1, to: 100 });
  }

  rankUp() {
    this.ensure();
    this.tone(523, 0.14, { type: 'triangle', vol: 0.16 });
    this.tone(659, 0.14, { type: 'triangle', vol: 0.16, delay: 0.11 });
    this.tone(784, 0.16, { type: 'triangle', vol: 0.18, delay: 0.22 });
    this.tone(1046, 0.32, { type: 'triangle', vol: 0.18, delay: 0.33 });
  }

  waveStart() {
    this.ensure();
    this.tone(196, 0.22, { type: 'sawtooth', vol: 0.12, attack: 0.03 });
    this.tone(294, 0.3, { type: 'sawtooth', vol: 0.12, attack: 0.03, delay: 0.18 });
    this.noise(0.3, { vol: 0.06, type: 'lowpass', freq: 500 });
  }

  waveClear() {
    this.ensure();
    this.tone(392, 0.16, { type: 'triangle', vol: 0.16 });
    this.tone(523, 0.16, { type: 'triangle', vol: 0.16, delay: 0.13 });
    this.tone(659, 0.3, { type: 'triangle', vol: 0.16, delay: 0.26 });
  }

  gameOver() {
    this.ensure();
    this.tone(330, 0.4, { type: 'sawtooth', vol: 0.16, to: 165 });
    this.tone(247, 0.5, { type: 'sawtooth', vol: 0.14, to: 110, delay: 0.28 });
    this.tone(165, 0.8, { type: 'sawtooth', vol: 0.14, to: 55, delay: 0.56 });
  }

  uiClick() {
    this.ensure();
    this.tone(620, 0.05, { type: 'triangle', vol: 0.12 });
  }
}
