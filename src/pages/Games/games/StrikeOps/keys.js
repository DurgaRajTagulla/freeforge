// Key binding model + persistence for Strike Zone.
export const KEYS_STORAGE = 'freeforge_strike_ops_keys';

export const DEFAULT_KEYS = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  jump: 'Space',
  crouch: 'KeyC',
  fire: 'KeyF',
  ads: 'KeyV',
  reload: 'KeyR',
  swap: 'KeyQ',
  weapon1: 'Digit1',
  weapon2: 'Digit2',
  weapon3: 'Digit3',
  weapon4: 'Digit4',
  weapon5: 'Digit5',
  weapon6: 'Digit6',
  frag: 'KeyG',
  smoke: 'KeyX',
};

export const KEY_GROUPS = [
  {
    title: 'Movement',
    actions: [
      { id: 'forward', label: 'Move Forward' },
      { id: 'back', label: 'Move Backward' },
      { id: 'left', label: 'Strafe Left' },
      { id: 'right', label: 'Strafe Right' },
      { id: 'sprint', label: 'Sprint' },
      { id: 'jump', label: 'Jump' },
      { id: 'crouch', label: 'Crouch' },
    ],
  },
  {
    title: 'Combat & Weapons',
    actions: [
      { id: 'fire', label: 'Fire (keyboard)' },
      { id: 'ads', label: 'Aim Down Sights (keyboard)' },
      { id: 'reload', label: 'Reload' },
      { id: 'swap', label: 'Cycle Weapon' },
      { id: 'weapon1', label: 'Slot 1 — AK-47' },
      { id: 'weapon2', label: 'Slot 2 — MP-5' },
      { id: 'weapon3', label: 'Slot 3 — M-870' },
      { id: 'weapon4', label: 'Slot 4 — P-9' },
      { id: 'weapon5', label: 'Slot 5 — M-249 SAW' },
      { id: 'weapon6', label: 'Slot 6 — AWM' },
      { id: 'frag', label: 'Throw Frag Grenade' },
      { id: 'smoke', label: 'Throw Smoke Grenade' },
    ],
  },
];

const CODE_LABELS = {
  ShiftLeft: 'L Shift', ShiftRight: 'R Shift',
  ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl',
  AltLeft: 'L Alt', AltRight: 'R Alt',
  MetaLeft: 'L Meta', MetaRight: 'R Meta',
  Space: 'Space', Enter: 'Enter', Tab: 'Tab',
  Backspace: 'Backspace', CapsLock: 'Caps Lock',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Minus: '-', Equal: '=', Backquote: '`',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadEnter: 'Num Enter',
  NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
};

export function keyLabel(code) {
  if (!code) return '—';
  if (CODE_LABELS[code]) return CODE_LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

export function loadKeys() {
  try {
    const raw = localStorage.getItem(KEYS_STORAGE);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        const out = { ...DEFAULT_KEYS };
        for (const k of Object.keys(DEFAULT_KEYS)) {
          if (typeof saved[k] === 'string') out[k] = saved[k];
        }
        return out;
      }
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_KEYS };
}

export function saveKeys(binds) {
  try { localStorage.setItem(KEYS_STORAGE, JSON.stringify(binds)); } catch { /* ignore */ }
}

// Assign `code` to `action`. If another action already uses that key, the two
// actions swap keys so every key stays unique. Empty code clears the binding.
export function assignKey(binds, action, code) {
  const next = { ...binds };
  const prev = next[action] || '';
  if (!code) {
    next[action] = '';
    return next;
  }
  const other = Object.keys(next).find((a) => a !== action && next[a] === code);
  next[action] = code;
  if (other) next[other] = prev;
  return next;
}
