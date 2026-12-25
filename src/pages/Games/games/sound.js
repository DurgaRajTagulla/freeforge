// Shared Web Audio sound engine for all games.
// Sounds are synthesized on the fly so no audio files are needed.

const STORAGE_KEY = 'freeforge_games_muted';

let audioCtx = null;
let muted = (() => {
  try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
})();

export function isMuted() { return muted; }

export function setMuted(value) {
  muted = !!value;
  try { localStorage.setItem(STORAGE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
  return muted;
}

export function toggleMuted() { return setMuted(!muted); }

function getCtx() {
  if (muted || typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) {
    try { audioCtx = new AC(); } catch { return null; }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function tone(freq, duration = 0.15, opts = {}) {
  const { type = 'sine', volume = 0.15, delay = 0, endFreq = null, attack = 0.006 } = opts;
  const ctx = getCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(freq, 1), t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 1), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.0002), t0 + Math.min(attack, duration));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  } catch { /* ignore audio node errors */ }
}

function noise(duration = 0.2, opts = {}) {
  const {
    volume = 0.12,
    delay = 0,
    filterType = 'lowpass',
    filterFreq = 1200,
    endFilterFreq = null,
    q = 1,
  } = opts;
  const ctx = getCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  try {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(filterFreq, 1), t0);
    if (endFilterFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(endFilterFreq, 1), t0 + duration);
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.01);
  } catch { /* ignore audio node errors */ }
}

export const sounds = {
  // ---- Common UI / outcomes ----
  click() { tone(620, 0.045, { type: 'triangle', volume: 0.08 }); },
  select() { tone(480, 0.025, { type: 'triangle', volume: 0.05 }); },
  tick() { tone(900, 0.03, { type: 'square', volume: 0.045 }); },
  start() {
    tone(523.25, 0.11, { type: 'triangle', volume: 0.1 });
    tone(659.25, 0.11, { type: 'triangle', volume: 0.1, delay: 0.08 });
    tone(783.99, 0.2, { type: 'triangle', volume: 0.11, delay: 0.16 });
  },
  correct() {
    tone(659.25, 0.09, { type: 'triangle', volume: 0.11 });
    tone(987.77, 0.16, { type: 'triangle', volume: 0.1, delay: 0.08 });
  },
  wrong() {
    tone(200, 0.2, { type: 'sawtooth', volume: 0.08, endFreq: 120 });
    tone(150, 0.2, { type: 'square', volume: 0.04, endFreq: 100, delay: 0.02 });
  },
  hint() {
    tone(880, 0.3, { type: 'sine', volume: 0.1 });
    tone(1318.51, 0.28, { type: 'sine', volume: 0.05, delay: 0.04 });
  },
  win(delay = 0) {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      tone(f, i === notes.length - 1 ? 0.45 : 0.16, {
        type: 'triangle', volume: 0.12, delay: delay + i * 0.11,
      });
      tone(f * 2, 0.12, { type: 'sine', volume: 0.03, delay: delay + i * 0.11 });
    });
  },
  lose(delay = 0) {
    const notes = [392.0, 329.63, 261.63, 196.0];
    notes.forEach((f, i) => {
      tone(f, i === notes.length - 1 ? 0.45 : 0.2, {
        type: 'triangle', volume: 0.11, delay: delay + i * 0.14,
      });
    });
  },
  draw(delay = 0) {
    tone(440, 0.16, { type: 'triangle', volume: 0.1, delay });
    tone(440, 0.28, { type: 'triangle', volume: 0.09, delay: delay + 0.17 });
  },

  // ---- Snake ----
  snakeEat() {
    tone(660, 0.07, { type: 'triangle', volume: 0.13 });
    tone(990, 0.11, { type: 'triangle', volume: 0.11, delay: 0.055 });
  },
  snakeDie() {
    noise(0.55, { volume: 0.14, filterType: 'lowpass', filterFreq: 900, endFilterFreq: 120 });
    tone(220, 0.45, { type: 'sawtooth', volume: 0.1, endFreq: 55, delay: 0.04 });
  },

  // ---- Whack-a-Mole ----
  whackHit() {
    noise(0.09, { volume: 0.18, filterType: 'bandpass', filterFreq: 900, endFilterFreq: 300, q: 0.8 });
    tone(170, 0.13, { type: 'sine', volume: 0.22, endFreq: 60 });
    tone(320, 0.06, { type: 'triangle', volume: 0.1, endFreq: 140 });
  },
  whackMiss() {
    noise(0.06, { volume: 0.05, filterType: 'highpass', filterFreq: 1200 });
  },
  timesUp() {
    tone(440, 0.13, { type: 'square', volume: 0.07 });
    tone(330, 0.13, { type: 'square', volume: 0.07, delay: 0.14 });
    tone(220, 0.26, { type: 'square', volume: 0.08, delay: 0.28 });
  },

  // ---- Simon Says ----
  simon(index, duration = 0.35) {
    const freqs = [261.63, 329.63, 392.0, 523.25];
    const freq = freqs[index] || 440;
    tone(freq, duration, { type: 'sine', volume: 0.16 });
    tone(freq * 2, duration * 0.8, { type: 'triangle', volume: 0.04 });
  },

  // ---- Tic-Tac-Toe ----
  tttPlace(player) {
    const freq = player === 'X' ? 620 : 440;
    tone(freq, 0.08, { type: 'triangle', volume: 0.13, endFreq: freq * 1.15 });
    tone(freq * 2, 0.04, { type: 'sine', volume: 0.05 });
  },

  // ---- Spin Wheel ----
  spinWheel(duration = 4200) {
    noise(0.6, { volume: 0.09, filterType: 'bandpass', filterFreq: 250, endFilterFreq: 1600, q: 1.2 });
    const ticks = 46;
    for (let i = 1; i < ticks; i++) {
      const p = i / ticks;
      const t = (1 - Math.pow(1 - p, 1 / 2.3)) * (duration - 300) / 1000;
      tone(1180 - p * 380, 0.022, { type: 'square', volume: 0.04 * (1 - p * 0.55), delay: t });
    }
  },

  // ---- Truth or Dare ----
  truth() {
    tone(392.0, 0.32, { type: 'triangle', volume: 0.12 });
    tone(311.13, 0.55, { type: 'triangle', volume: 0.12, delay: 0.14 });
    tone(155.56, 0.5, { type: 'sine', volume: 0.07, delay: 0.14 });
  },
  dare() {
    tone(523.25, 0.1, { type: 'triangle', volume: 0.12 });
    tone(659.25, 0.1, { type: 'triangle', volume: 0.12, delay: 0.08 });
    tone(783.99, 0.28, { type: 'triangle', volume: 0.13, delay: 0.16 });
    tone(1567.98, 0.22, { type: 'sine', volume: 0.04, delay: 0.16 });
  },

  // ---- Coin Toss ----
  coinFlip(duration = 1000) {
    noise(0.85, { volume: 0.06, filterType: 'bandpass', filterFreq: 700, endFilterFreq: 2400, q: 1.5 });
    for (let i = 0; i < 7; i++) {
      const t = (duration / 1000) * (i + 1) / 8;
      tone(1500 + i * 90, 0.025, { type: 'square', volume: 0.035, delay: t });
    }
  },
  coinResult(isHeads) {
    tone(2093, 0.12, { type: 'sine', volume: 0.09 });
    tone(2637.02, 0.1, { type: 'sine', volume: 0.05, delay: 0.015 });
    tone(523.25, 0.12, { type: 'triangle', volume: 0.1, delay: 0.12 });
    if (isHeads) {
      tone(783.99, 0.24, { type: 'triangle', volume: 0.11, delay: 0.2 });
    } else {
      tone(392.0, 0.24, { type: 'triangle', volume: 0.1, delay: 0.2 });
    }
  },

  // ---- Dice Roller ----
  diceRoll() {
    noise(0.8, { volume: 0.08, filterType: 'bandpass', filterFreq: 1200, q: 0.7 });
    const rolls = 11;
    for (let i = 0; i < rolls; i++) {
      const t = (0.72 * i) / rolls;
      noise(0.055, { volume: 0.11, delay: t, filterType: 'bandpass', filterFreq: 700 + (i % 4) * 280, q: 1.4 });
      tone(150 + (i % 3) * 35, 0.05, { type: 'triangle', volume: 0.06, delay: t });
    }
  },
  diceSettle() {
    tone(140, 0.09, { type: 'sine', volume: 0.14, endFreq: 85 });
    noise(0.05, { volume: 0.06, filterType: 'lowpass', filterFreq: 500 });
  },

  // ---- Memory Cards ----
  cardFlip() {
    tone(520, 0.07, { type: 'triangle', volume: 0.09, endFreq: 760 });
  },
  cardMatch() {
    tone(659.25, 0.1, { type: 'triangle', volume: 0.11 });
    tone(987.77, 0.22, { type: 'triangle', volume: 0.1, delay: 0.08 });
  },
  cardMismatch() {
    tone(220, 0.16, { type: 'triangle', volume: 0.08, endFreq: 160 });
  },

  // ---- Minesweeper ----
  mineReveal() {
    tone(440, 0.045, { type: 'triangle', volume: 0.08, endFreq: 520 });
  },
  mineFlag(on) {
    tone(on ? 760 : 560, 0.05, { type: 'square', volume: 0.055 });
  },
  mineExplode() {
    noise(0.7, { volume: 0.28, filterType: 'lowpass', filterFreq: 1400, endFilterFreq: 100 });
    tone(110, 0.6, { type: 'sawtooth', volume: 0.18, endFreq: 35, delay: 0.02 });
    tone(60, 0.65, { type: 'sine', volume: 0.22, endFreq: 30, delay: 0.02 });
  },

  // ---- Hangman ----
  letterCorrect() {
    tone(587.33, 0.08, { type: 'triangle', volume: 0.11 });
    tone(880, 0.13, { type: 'triangle', volume: 0.1, delay: 0.06 });
  },
  letterWrong() {
    tone(196, 0.2, { type: 'sawtooth', volume: 0.075, endFreq: 130 });
  },

  // ---- Word Search ----
  wordFound() {
    tone(659.25, 0.1, { type: 'triangle', volume: 0.11 });
    tone(783.99, 0.1, { type: 'triangle', volume: 0.11, delay: 0.08 });
    tone(1046.5, 0.24, { type: 'triangle', volume: 0.11, delay: 0.16 });
  },

  // ---- Sudoku ----
  sudokuPlace() {
    tone(587.33, 0.08, { type: 'triangle', volume: 0.1, endFreq: 640 });
  },
  sudokuError() {
    tone(180, 0.16, { type: 'sawtooth', volume: 0.075, endFreq: 125 });
  },

  // ---- 2048 ----
  tileSlide() {
    noise(0.11, { volume: 0.05, filterType: 'bandpass', filterFreq: 420, endFilterFreq: 900, q: 1 });
    tone(330, 0.06, { type: 'triangle', volume: 0.04, endFreq: 390 });
  },
  tileMerge() {
    tone(523.25, 0.09, { type: 'triangle', volume: 0.1 });
    tone(783.99, 0.14, { type: 'triangle', volume: 0.09, delay: 0.045 });
  },

  // ---- Block Blast ----
  blockMove() {
    tone(300, 0.03, { type: 'triangle', volume: 0.04, endFreq: 340 });
  },
  blockRotate() {
    tone(420, 0.05, { type: 'triangle', volume: 0.06, endFreq: 560 });
  },
  blockPlace() {
    tone(180, 0.08, { type: 'sine', volume: 0.16, endFreq: 120 });
    tone(440, 0.05, { type: 'triangle', volume: 0.07 });
    noise(0.04, { volume: 0.05, filterType: 'lowpass', filterFreq: 800 });
  },
  blockClear(lines = 1) {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    const count = Math.min(2 + lines, notes.length);
    for (let i = 0; i < count; i++) {
      tone(notes[i], i === count - 1 ? 0.35 : 0.13, {
        type: 'triangle', volume: 0.11, delay: i * 0.065,
      });
    }
    noise(0.26, { volume: 0.05, filterType: 'highpass', filterFreq: 2800, delay: 0.02 });
  },

  // ---- Memory Pop ----
  memoryReveal() {
    tone(659.25, 0.1, { type: 'sine', volume: 0.06, endFreq: 880 });
    tone(987.77, 0.14, { type: 'sine', volume: 0.05, delay: 0.06 });
  },
  memoryHide() {
    tone(660, 0.1, { type: 'triangle', volume: 0.06, endFreq: 420 });
  },
};

export default sounds;
