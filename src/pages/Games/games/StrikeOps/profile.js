// Persistent profile / career progression + chosen loadout for Strike Zone.
export const MAP_KEY = 'freeforge_strike_ops_map';
export const WEAPON_KEY = 'freeforge_strike_ops_start_weapon';
export const CAREER_KEY = 'freeforge_strike_ops_career';

export const START_MONEY = 100;
export const KILL_MONEY = 20;
export const HEADSHOT_BONUS = 10;
export const MAX_NADES = 4;

// Shop prices (in dollars). Weapons with price 0 are owned from the start.
export const SHOP_PRICES = {
  ammo: 30,
  medkit: 40,
  frag: 35,
  smoke: 30,
};

export const RANKS = [
  { name: 'Recruit', xp: 0 },
  { name: 'Private', xp: 150 },
  { name: 'Corporal', xp: 400 },
  { name: 'Sergeant', xp: 800 },
  { name: 'Lieutenant', xp: 1400 },
  { name: 'Captain', xp: 2200 },
  { name: 'Commander', xp: 3200 },
  { name: 'Legend', xp: 4500 },
];

export const XP_PER_KILL = 10;
export const XP_PER_WAVE = 40;
export const XP_PER_HEADSHOT = 5;

export function emptyCareer() {
  return {
    runs: 0,
    kills: 0,
    headshots: 0,
    wavesCleared: 0,
    earned: 0,
    xp: 0,
  };
}

export function readCareer() {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      if (c && typeof c === 'object') return { ...emptyCareer(), ...c };
    }
  } catch { /* ignore */ }
  return emptyCareer();
}

export function saveCareer(career) {
  try { localStorage.setItem(CAREER_KEY, JSON.stringify(career)); } catch { /* ignore */ }
}

export function rankInfo(xp) {
  const total = Math.max(0, xp || 0);
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (total >= RANKS[i].xp) idx = i;
  }
  const cur = RANKS[idx];
  const next = RANKS[idx + 1] || null;
  const span = next ? next.xp - cur.xp : 1;
  const into = next ? total - cur.xp : 1;
  return {
    level: idx + 1,
    name: cur.name,
    xp: total,
    nextName: next ? next.name : null,
    nextXp: next ? next.xp : total,
    progress: next ? Math.max(0, Math.min(1, into / span)) : 1,
    isMax: !next,
  };
}

// Called at the end of a run. Returns { career, xpGained, earned, rank }.
export function recordRun({ kills = 0, headshots = 0, wavesCleared = 0, earned = 0 } = {}) {
  const prev = readCareer();
  const xpGained = kills * XP_PER_KILL + wavesCleared * XP_PER_WAVE + headshots * XP_PER_HEADSHOT;
  const career = {
    runs: (prev.runs || 0) + 1,
    kills: (prev.kills || 0) + kills,
    headshots: (prev.headshots || 0) + headshots,
    wavesCleared: (prev.wavesCleared || 0) + wavesCleared,
    earned: (prev.earned || 0) + earned,
    xp: (prev.xp || 0) + xpGained,
  };
  saveCareer(career);
  return { career, xpGained, earned, rank: rankInfo(career.xp) };
}

export function readMap(defaultId = 'dust') {
  try {
    const v = localStorage.getItem(MAP_KEY);
    if (v) return v;
  } catch { /* ignore */ }
  return defaultId;
}

export function saveMap(id) {
  try { localStorage.setItem(MAP_KEY, id); } catch { /* ignore */ }
}

export function readStartWeapon() {
  try {
    const v = localStorage.getItem(WEAPON_KEY);
    if (v === 'rifle' || v === 'smg' || v === 'pistol') return v;
  } catch { /* ignore */ }
  return 'rifle';
}

export function saveStartWeapon(id) {
  try { localStorage.setItem(WEAPON_KEY, id); } catch { /* ignore */ }
}
