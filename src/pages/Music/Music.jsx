import { useState, useEffect, useRef, useCallback } from 'react';
import { Music as MusicIcon, Volume2, VolumeX, Play, Square, Circle, Trash2, Repeat, Layers, Download, MoveHorizontal } from 'lucide-react';
import {
  getMusicMuted, setMusicMuted, getMusicVolume, setMusicVolume, ensureAudio, getMixStream,
  playPiano, playGuitar, playGuitarChord, playXylophone, playFlute, playViolin, playDrum,
  playNeonSynth, playTheremin, playSitar, playArcade,
} from './musicAudio';
import './Music.css';

const INSTRUMENTS = [
  {
    id: 'piano', name: 'Piano', emoji: '🎹', type: 'Keys', color: '#60a5fa',
    desc: 'A warm acoustic-style piano with bright harmonics and a soft hammer attack.',
  },
  {
    id: 'guitar', name: 'Guitar', emoji: '🎸', type: 'Strings', color: '#fb923c',
    desc: 'Plucked acoustic strings with a woody ring — tap a string or strum a chord.',
  },
  {
    id: 'drums', name: 'Drums', emoji: '🥁', type: 'Percussion', color: '#f472b6',
    desc: 'A full kit of punchy drums and cymbals — build your own beat!',
  },
  {
    id: 'xylophone', name: 'Xylophone', emoji: '🎵', type: 'Mallet', color: '#facc15',
    desc: 'Colourful wooden bars tuned to a happy pentatonic scale — every tune sounds sweet.',
  },
  {
    id: 'flute', name: 'Flute', emoji: '🪈', type: 'Wind', color: '#34d399',
    desc: 'A breezy bansuri flute with a gentle vibrato. Follow the Sa Re Ga Ma notes!',
  },
  {
    id: 'violin', name: 'Violin', emoji: '🎻', type: 'Bowed', color: '#c084fc',
    desc: 'A singing bowed violin with expressive vibrato and a warm wooden tone.',
  },
  {
    id: 'neon', name: 'Neon Synth', emoji: '🌈', type: 'Synthwave', color: '#22d3ee',
    desc: 'Fire glowing laser beams to trigger a retro-futuristic synth with a filter sweep and echoing tail.',
  },
  {
    id: 'theremin', name: 'Theremin', emoji: '👽', type: 'Cosmic', color: '#e879f9',
    desc: 'Wave your hand over a glowing orb to conjure eerie, singing sci-fi tones with lush vibrato.',
  },
  {
    id: 'sitar', name: 'Sitar', emoji: '🪕', type: 'Shimmer', color: '#f59e0b',
    desc: 'Pluck shimmering Indian strings with a singing meend bend and buzzing jawari overtones.',
  },
  {
    id: 'arcade', name: '8-Bit Arcade', emoji: '👾', type: 'Chiptune', color: '#a3e635',
    desc: 'Blast retro game-console square waves with a power-up arpeggio straight out of the arcade.',
  },
];

const PIANO_WHITE = [
  { key: 'a', label: 'C', midi: 60 },
  { key: 's', label: 'D', midi: 62 },
  { key: 'd', label: 'E', midi: 64 },
  { key: 'f', label: 'F', midi: 65 },
  { key: 'g', label: 'G', midi: 67 },
  { key: 'h', label: 'A', midi: 69 },
  { key: 'j', label: 'B', midi: 71 },
  { key: 'k', label: 'C', midi: 72 },
];

const PIANO_BLACK = [
  { key: 'w', label: 'C♯', midi: 61, boundary: 1 },
  { key: 'e', label: 'D♯', midi: 63, boundary: 2 },
  { key: 't', label: 'F♯', midi: 66, boundary: 4 },
  { key: 'y', label: 'G♯', midi: 68, boundary: 5 },
  { key: 'u', label: 'A♯', midi: 70, boundary: 6 },
];

const XYLO_NOTES = [
  { key: 'a', note: 'C', midi: 60, color: '#ef4444', height: 100 },
  { key: 's', note: 'D', midi: 62, color: '#f97316', height: 94 },
  { key: 'd', note: 'E', midi: 64, color: '#facc15', height: 88 },
  { key: 'f', note: 'G', midi: 67, color: '#22c55e', height: 80 },
  { key: 'g', note: 'A', midi: 69, color: '#14b8a6', height: 74 },
  { key: 'h', note: 'C', midi: 72, color: '#3b82f6', height: 66 },
  { key: 'j', note: 'D', midi: 74, color: '#6366f1', height: 61 },
  { key: 'k', note: 'E', midi: 76, color: '#a855f7', height: 56 },
  { key: 'l', note: 'G', midi: 79, color: '#ec4899', height: 50 },
];

const GUITAR_STRINGS = [
  { name: 'E', key: 'a', midi: 40, thick: 4.5 },
  { name: 'A', key: 's', midi: 45, thick: 4 },
  { name: 'D', key: 'd', midi: 50, thick: 3.5 },
  { name: 'G', key: 'f', midi: 55, thick: 3 },
  { name: 'B', key: 'g', midi: 59, thick: 2.5 },
  { name: 'E', key: 'h', midi: 64, thick: 2 },
];

const GUITAR_CHORDS = [
  { id: 'C', name: 'C', midis: [48, 52, 55, 60, 64] },
  { id: 'G', name: 'G', midis: [43, 47, 50, 55, 59, 67] },
  { id: 'Am', name: 'Am', midis: [45, 52, 57, 60, 64] },
  { id: 'F', name: 'F', midis: [41, 48, 53, 57, 60, 65] },
  { id: 'D', name: 'D', midis: [50, 57, 62, 66] },
  { id: 'Em', name: 'Em', midis: [40, 47, 52, 55, 59, 64] },
];

const DRUM_PADS = [
  { id: 'kick', label: 'Kick', emoji: '🥁', key: 'a', color: '#ef4444' },
  { id: 'snare', label: 'Snare', emoji: '🪘', key: 's', color: '#f97316' },
  { id: 'hihat', label: 'Hi-Hat', emoji: '🎵', key: 'd', color: '#eab308' },
  { id: 'openhat', label: 'Open Hat', emoji: '🎶', key: 'f', color: '#22c55e' },
  { id: 'lowtom', label: 'Low Tom', emoji: '🪵', key: 'g', color: '#14b8a6' },
  { id: 'hitom', label: 'High Tom', emoji: '🔔', key: 'h', color: '#3b82f6' },
  { id: 'clap', label: 'Clap', emoji: '👏', key: 'j', color: '#a855f7' },
  { id: 'crash', label: 'Crash', emoji: '💥', key: 'k', color: '#ec4899' },
];

const FLUTE_NOTES = [
  { key: 'a', note: 'C', sargam: 'Sa', midi: 60 },
  { key: 's', note: 'D', sargam: 'Re', midi: 62 },
  { key: 'd', note: 'E', sargam: 'Ga', midi: 64 },
  { key: 'f', note: 'F', sargam: 'Ma', midi: 65 },
  { key: 'g', note: 'G', sargam: 'Pa', midi: 67 },
  { key: 'h', note: 'A', sargam: 'Dha', midi: 69 },
  { key: 'j', note: 'B', sargam: 'Ni', midi: 71 },
  { key: 'k', note: 'C', sargam: "Sa'", midi: 72 },
];

const VIOLIN_NOTES = [
  { key: 'a', note: 'C', midi: 60 },
  { key: 's', note: 'D', midi: 62 },
  { key: 'd', note: 'E', midi: 64 },
  { key: 'f', note: 'F', midi: 65 },
  { key: 'g', note: 'G', midi: 67 },
  { key: 'h', note: 'A', midi: 69 },
  { key: 'j', note: 'B', midi: 71 },
  { key: 'k', note: 'C', midi: 72 },
];

const NEON_NOTES = [
  { key: 'a', note: 'C', midi: 60, color: '#22d3ee' },
  { key: 's', note: 'D', midi: 62, color: '#38bdf8' },
  { key: 'd', note: 'E', midi: 64, color: '#818cf8' },
  { key: 'f', note: 'F', midi: 65, color: '#c084fc' },
  { key: 'g', note: 'G', midi: 67, color: '#f472b6' },
  { key: 'h', note: 'A', midi: 69, color: '#fb7185' },
  { key: 'j', note: 'B', midi: 71, color: '#fb923c' },
  { key: 'k', note: 'C', midi: 72, color: '#facc15' },
];

const THEREMIN_NOTES = [
  { key: 'a', note: 'C', midi: 60 },
  { key: 's', note: 'D', midi: 62 },
  { key: 'd', note: 'E', midi: 64 },
  { key: 'f', note: 'F', midi: 65 },
  { key: 'g', note: 'G', midi: 67 },
  { key: 'h', note: 'A', midi: 69 },
  { key: 'j', note: 'B', midi: 71 },
  { key: 'k', note: 'C', midi: 72 },
];

const SITAR_NOTES = [
  { key: 'a', note: 'C', sargam: 'Sa', midi: 60 },
  { key: 's', note: 'D', sargam: 'Re', midi: 62 },
  { key: 'd', note: 'E', sargam: 'Ga', midi: 64 },
  { key: 'f', note: 'F♯', sargam: 'Ma#', midi: 66 },
  { key: 'g', note: 'G', sargam: 'Pa', midi: 67 },
  { key: 'h', note: 'A', sargam: 'Dha', midi: 69 },
  { key: 'j', note: 'B', sargam: 'Ni', midi: 71 },
  { key: 'k', note: 'C', sargam: "Sa'", midi: 72 },
];

const ARCADE_NOTES = [
  { key: 'a', note: 'C', midi: 60, color: '#a3e635' },
  { key: 's', note: 'D', midi: 62, color: '#4ade80' },
  { key: 'd', note: 'E', midi: 64, color: '#2dd4bf' },
  { key: 'f', note: 'F', midi: 65, color: '#38bdf8' },
  { key: 'g', note: 'G', midi: 67, color: '#818cf8' },
  { key: 'h', note: 'A', midi: 69, color: '#c084fc' },
  { key: 'j', note: 'B', midi: 71, color: '#f472b6' },
  { key: 'k', note: 'C', midi: 72, color: '#facc15' },
];

const INSTRUMENT_GUIDES = {
  piano: {
    touch: 'Click or tap the piano keys to play notes.',
    steps: [
      'Click or tap the white and black keys to play notes.',
      'Press A S D F G H J K for the white keys (C D E F G A B C).',
      'Press W E T Y U for the black keys (C♯ D♯ F♯ G♯ A♯).',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'W', label: 'C♯' },
      { key: 'S', label: 'D' }, { key: 'E', label: 'D♯' },
      { key: 'D', label: 'E' }, { key: 'F', label: 'F' },
      { key: 'T', label: 'F♯' }, { key: 'G', label: 'G' },
      { key: 'Y', label: 'G♯' }, { key: 'H', label: 'A' },
      { key: 'U', label: 'A♯' }, { key: 'J', label: 'B' },
      { key: 'K', label: 'C' },
    ],
    tip: 'Press two or three keys together to make a chord — press Record to save your melody for the mix.',
  },
  guitar: {
    touch: 'Tap a string to pluck it, or tap a chord button to strum all strings.',
    steps: [
      'Tap any string to pluck one note, or tap a chord button to strum the whole chord.',
      'Press A S D F G H to pluck the six strings from low E to high E.',
      'Press 1–6 to strum the chords: C, G, Am, F, D, Em.',
    ],
    keys: [
      { key: 'A', label: 'E' }, { key: 'S', label: 'A' }, { key: 'D', label: 'D' },
      { key: 'F', label: 'G' }, { key: 'G', label: 'B' }, { key: 'H', label: 'E' },
      { key: '1', label: 'C chord' }, { key: '2', label: 'G chord' }, { key: '3', label: 'Am chord' },
      { key: '4', label: 'F chord' }, { key: '5', label: 'D chord' }, { key: '6', label: 'Em chord' },
    ],
    tip: 'Strum chords 1 → 2 → 3 → 4 for a classic sing-along loop, or pluck strings one by one for a soft tune.',
  },
  drums: {
    touch: 'Tap any pad to hit that drum or cymbal.',
    steps: [
      'Tap any pad to hit that drum, cymbal or clap.',
      'Press A S D F G H J K to hit the eight pads in order.',
      'Each pad has its own sound: Kick, Snare, Hi-Hat, Open Hat, Low Tom, High Tom, Clap, Crash.',
    ],
    keys: [
      { key: 'A', label: 'Kick' }, { key: 'S', label: 'Snare' },
      { key: 'D', label: 'Hi-Hat' }, { key: 'F', label: 'Open Hat' },
      { key: 'G', label: 'Low Tom' }, { key: 'H', label: 'High Tom' },
      { key: 'J', label: 'Clap' }, { key: 'K', label: 'Crash' },
    ],
    tip: 'Try Kick + Hi-Hat together for a steady beat, then add Snare in between. Hit Record to save your groove!',
  },
  xylophone: {
    touch: 'Tap the colorful wooden bars to play notes.',
    steps: [
      'Tap the colorful bars from left to right to play a scale.',
      'Press A S D F G H J K L to play the nine bars.',
      'Shorter bars on the right play higher notes — every bar is tuned to a happy pentatonic scale.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' },
      { key: 'F', label: 'G' }, { key: 'G', label: 'A' }, { key: 'H', label: 'C' },
      { key: 'J', label: 'D' }, { key: 'K', label: 'E' }, { key: 'L', label: 'G' },
    ],
    tip: 'Because the bars are tuned to a pentatonic scale, almost any order sounds sweet — make up a quick tune!',
  },
  flute: {
    touch: 'Tap the air holes on the bansuri to blow a soft note.',
    steps: [
      'Tap an air hole on the bansuri to play a soft, breezy note.',
      "Press A S D F G H J K for Sa Re Ga Ma Pa Dha Ni Sa'.",
      'Hold or repeat notes for a gentle vibrato — try slow, simple melodies first.',
    ],
    keys: [
      { key: 'A', label: 'Sa (C)' }, { key: 'S', label: 'Re (D)' },
      { key: 'D', label: 'Ga (E)' }, { key: 'F', label: 'Ma (F)' },
      { key: 'G', label: 'Pa (G)' }, { key: 'H', label: 'Dha (A)' },
      { key: 'J', label: 'Ni (B)' }, { key: 'K', label: "Sa' (C)" },
    ],
    tip: 'Start with Sa Re Ga, then Ga Re Sa — it sounds peaceful. Layer it with piano or drums for a fuller mix.',
  },
  violin: {
    touch: 'Tap a note on the violin neck to bow it.',
    steps: [
      'Tap a note on the violin neck to bow a singing note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note blooms with a warm vibrato, just like a real violin.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' },
      { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' },
      { key: 'J', label: 'B' }, { key: 'K', label: 'C' },
    ],
    tip: 'Play long, smooth phrases. Try recording a slow melody and adding drums or guitar underneath.',
  },
  neon: {
    touch: 'Tap a glowing laser beam to fire its synth note.',
    steps: [
      'Tap any neon beam rising from the synth deck to fire its note.',
      'Press A S D F G H J K to fire C D E F G A B C from left to right.',
      'Every beam sweeps a resonant filter and trails off in a spacey echo — stack low and high beams for a synthwave riff.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' },
      { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' },
      { key: 'J', label: 'B' }, { key: 'K', label: 'C' },
    ],
    tip: 'Hold down a low beam and tap a few high beams over it — instant synthwave solo. Record it and add drums underneath!',
  },
  theremin: {
    touch: 'Tap a floating orb around the glowing core to sing a note.',
    steps: [
      'Tap any orb orbiting the glowing core to play its note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Every note glides in from slightly below and blooms with wide vibrato — play long, spooky phrases for a sci-fi soundtrack.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' },
      { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' },
      { key: 'J', label: 'B' }, { key: 'K', label: 'C' },
    ],
    tip: 'Record a slow, floating Theremin melody, then layer piano or drums on top — it instantly sounds like a movie scene.',
  },
  sitar: {
    touch: 'Tap a fret on the sitar neck to pluck a shimmering string.',
    steps: [
      'Tap any fret along the sitar neck to pluck its string.',
      "Press A S D F G H J K for Sa Re Ga Ma# Pa Dha Ni Sa' (C D E F♯ G A B C).",
      'Each pluck bends into pitch with a singing meend glide and a buzzing jawari ring — try quick runs and let the last note ring.',
    ],
    keys: [
      { key: 'A', label: 'Sa (C)' }, { key: 'S', label: 'Re (D)' }, { key: 'D', label: 'Ga (E)' },
      { key: 'F', label: 'Ma# (F♯)' }, { key: 'G', label: 'Pa (G)' }, { key: 'H', label: 'Dha (A)' },
      { key: 'J', label: 'Ni (B)' }, { key: 'K', label: "Sa' (C)" },
    ],
    tip: "Play Sa Re Ga, then Ma# Pa Dha Ni Sa' for a rising raga run. Record it and place a drum or arcade beat after it on the timeline.",
  },
  arcade: {
    touch: 'Tap an arcade button to fire a chiptune power-up.',
    steps: [
      'Tap any button on the arcade deck to fire its chiptune note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Every press fires a rapid major arpeggio and holds the octave — pure classic game-console energy.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' },
      { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' },
      { key: 'J', label: 'B' }, { key: 'K', label: 'C' },
    ],
    tip: 'Layer 8-Bit Arcade with Drums for an instant video-game soundtrack — or drop arcade blips between other tracks on the timeline.',
  },
};

const PIANO_KEY_MAP = Object.fromEntries([...PIANO_WHITE, ...PIANO_BLACK].map(k => [k.key, k]));
const XYLO_KEY_MAP = Object.fromEntries(XYLO_NOTES.map(n => [n.key, n]));
const DRUM_KEY_MAP = Object.fromEntries(DRUM_PADS.map(p => [p.key, p]));
const FLUTE_KEY_MAP = Object.fromEntries(FLUTE_NOTES.map(n => [n.key, n]));
const VIOLIN_KEY_MAP = Object.fromEntries(VIOLIN_NOTES.map(n => [n.key, n]));
const NEON_KEY_MAP = Object.fromEntries(NEON_NOTES.map(n => [n.key, n]));
const THEREMIN_KEY_MAP = Object.fromEntries(THEREMIN_NOTES.map(n => [n.key, n]));
const SITAR_KEY_MAP = Object.fromEntries(SITAR_NOTES.map(n => [n.key, n]));
const ARCADE_KEY_MAP = Object.fromEntries(ARCADE_NOTES.map(n => [n.key, n]));
const GUITAR_KEY_MAP = {};
GUITAR_STRINGS.forEach((s, i) => { GUITAR_KEY_MAP[s.key] = { type: 'string', index: i }; });
GUITAR_CHORDS.forEach((ch, i) => { GUITAR_KEY_MAP[String(i + 1)] = { type: 'chord', index: i }; });

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function pressHandlers(trigger) {
  return {
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      trigger();
    },
    onClick: (e) => {
      if (e.detail === 0) trigger();
    },
  };
}

function useFlash(duration = 220) {
  const [active, setActive] = useState(() => new Set());
  const timers = useRef(new Map());
  const flash = useCallback((id) => {
    setActive(prev => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    const existing = timers.current.get(id);
    if (existing) clearTimeout(existing);
    timers.current.set(id, setTimeout(() => {
      timers.current.delete(id);
      setActive(prev => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, duration));
  }, [duration]);
  useEffect(() => () => {
    timers.current.forEach(t => clearTimeout(t));
    timers.current.clear();
  }, []);
  return [active, flash];
}

function useKeyMap(keyMap, trigger) {
  useEffect(() => {
    const handle = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      const item = keyMap[e.key.toLowerCase()];
      if (!item) return;
      e.preventDefault();
      trigger(item);
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [keyMap, trigger]);
}

function Piano({ onPlay }) {
  const [active, flash] = useFlash(220);
  const trigger = useCallback((k) => {
    onPlay('piano', 'note', k.midi);
    flash(k.key);
  }, [onPlay, flash]);
  useKeyMap(PIANO_KEY_MAP, trigger);

  return (
    <div className="piano-wrap">
      <div className="piano-keys" role="group" aria-label="Piano keyboard">
        <div className="piano-whites">
          {PIANO_WHITE.map(k => (
            <button
              key={k.key}
              type="button"
              className={`piano-key white ${active.has(k.key) ? 'active' : ''}`}
              {...pressHandlers(() => trigger(k))}
              aria-label={`${k.label} piano key`}
            >
              <span className="piano-key-label">{k.label}</span>
              <span className="piano-key-hint">{k.key.toUpperCase()}</span>
            </button>
          ))}
        </div>
        {PIANO_BLACK.map(k => (
          <button
            key={k.key}
            type="button"
            className={`piano-key black ${active.has(k.key) ? 'active' : ''}`}
            style={{ left: `${(k.boundary / PIANO_WHITE.length) * 100}%` }}
            {...pressHandlers(() => trigger(k))}
            aria-label={`${k.label} piano key`}
          >
            <span className="piano-key-label">{k.label}</span>
            <span className="piano-key-hint">{k.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Xylophone({ onPlay }) {
  const [active, flash] = useFlash(260);
  const trigger = useCallback((n) => {
    onPlay('xylophone', 'note', n.midi);
    flash(n.key);
  }, [onPlay, flash]);
  useKeyMap(XYLO_KEY_MAP, trigger);

  return (
    <div className="xylo-wrap">
      <div className="xylo-bars" role="group" aria-label="Xylophone bars">
        {XYLO_NOTES.map(n => (
          <button
            key={n.key}
            type="button"
            className={`xylo-bar ${active.has(n.key) ? 'active' : ''}`}
            style={{ height: `${n.height}%`, '--bar-color': n.color }}
            {...pressHandlers(() => trigger(n))}
            aria-label={`${n.note} xylophone bar`}
          >
            <span className="xylo-note">{n.note}</span>
            <span className="xylo-key">{n.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
      <div className="xylo-base" aria-hidden="true" />
    </div>
  );
}

function Guitar({ onPlay }) {
  const [activeStrings, flashString] = useFlash(520);
  const [activeChords, flashChord] = useFlash(460);

  const triggerString = useCallback((index) => {
    onPlay('guitar', 'note', GUITAR_STRINGS[index].midi);
    flashString(index);
  }, [onPlay, flashString]);

  const triggerChord = useCallback((index) => {
    const chord = GUITAR_CHORDS[index];
    onPlay('guitar', 'chord', chord.midis);
    flashChord(chord.id);
    for (let i = 0; i < GUITAR_STRINGS.length; i++) flashString(i);
  }, [onPlay, flashChord, flashString]);

  const handleKey = useCallback((item) => {
    if (item.type === 'string') triggerString(item.index);
    else triggerChord(item.index);
  }, [triggerString, triggerChord]);
  useKeyMap(GUITAR_KEY_MAP, handleKey);

  return (
    <div className="guitar-wrap">
      <div className="guitar-body">
        <div className="guitar-soundhole" aria-hidden="true" />
        <div className="guitar-strings" role="group" aria-label="Guitar strings">
          {GUITAR_STRINGS.map((s, i) => (
            <button
              key={i}
              type="button"
              className={`guitar-string ${activeStrings.has(i) ? 'active' : ''}`}
              {...pressHandlers(() => triggerString(i))}
              aria-label={`${s.name} string`}
            >
              <span className="guitar-string-name">{s.name}</span>
              <span className="guitar-string-line" style={{ height: `${s.thick}px` }} />
              <span className="guitar-string-key">{s.key.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="guitar-chords" role="group" aria-label="Guitar chords">
        {GUITAR_CHORDS.map((chord, i) => (
          <button
            key={chord.id}
            type="button"
            className={`guitar-chord ${activeChords.has(chord.id) ? 'active' : ''}`}
            {...pressHandlers(() => triggerChord(i))}
            aria-label={`${chord.name} chord`}
          >
            <span className="guitar-chord-name">{chord.name}</span>
            <span className="guitar-chord-key">{i + 1}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Drums({ onPlay }) {
  const [active, flash] = useFlash(180);
  const trigger = useCallback((pad) => {
    onPlay('drums', 'drum', pad.id);
    flash(pad.id);
  }, [onPlay, flash]);
  useKeyMap(DRUM_KEY_MAP, trigger);

  return (
    <div className="drum-grid" role="group" aria-label="Drum pads">
      {DRUM_PADS.map(pad => (
        <button
          key={pad.id}
          type="button"
          className={`drum-pad ${active.has(pad.id) ? 'active' : ''}`}
          style={{ '--pad-color': pad.color }}
          {...pressHandlers(() => trigger(pad))}
          aria-label={pad.label}
        >
          <span className="drum-emoji" aria-hidden="true">{pad.emoji}</span>
          <span className="drum-label">{pad.label}</span>
          <span className="drum-key">{pad.key.toUpperCase()}</span>
        </button>
      ))}
    </div>
  );
}

function Flute({ onPlay }) {
  const [active, flash] = useFlash(280);
  const trigger = useCallback((n) => {
    onPlay('flute', 'note', n.midi);
    flash(n.key);
  }, [onPlay, flash]);
  useKeyMap(FLUTE_KEY_MAP, trigger);

  return (
    <div className="flute-wrap">
      <div className="bansuri" role="group" aria-label="Bansuri flute holes">
        {FLUTE_NOTES.map(n => (
          <button
            key={n.key}
            type="button"
            className={`bansuri-key ${active.has(n.key) ? 'active' : ''}`}
            {...pressHandlers(() => trigger(n))}
            aria-label={`${n.sargam}, ${n.note} flute note`}
          >
            <span className="bansuri-hole" aria-hidden="true" />
            <span className="bansuri-sargam">{n.sargam}</span>
            <span className="bansuri-note">{n.note}</span>
            <span className="bansuri-key-hint">{n.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Violin({ onPlay }) {
  const [active, flash] = useFlash(280);
  const trigger = useCallback((n) => {
    onPlay('violin', 'note', n.midi);
    flash(n.key);
  }, [onPlay, flash]);
  useKeyMap(VIOLIN_KEY_MAP, trigger);

  return (
    <div className="violin-wrap">
      <div className="violin-neck" role="group" aria-label="Violin notes">
        {VIOLIN_NOTES.map(n => (
          <button
            key={n.key}
            type="button"
            className={`violin-note ${active.has(n.key) ? 'active' : ''}`}
            {...pressHandlers(() => trigger(n))}
            aria-label={`${n.note} violin note`}
          >
            <span className="violin-string" aria-hidden="true" />
            <span className="violin-note-name">{n.note}</span>
            <span className="violin-key-hint">{n.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function NeonSynth({ onPlay }) {
  const [active, flash] = useFlash(240);
  const [lastNote, setLastNote] = useState('C');
  const trigger = useCallback((n) => {
    onPlay('neon', 'note', n.midi);
    flash(n.key);
    setLastNote(n.note);
  }, [onPlay, flash]);
  useKeyMap(NEON_KEY_MAP, trigger);
  const lit = active.size > 0;

  return (
    <div className="neon-wrap">
      <div className="neon-sky" aria-hidden="true">
        <span className="neon-sun" />
        <span className="neon-grid" />
      </div>
      <div className="neon-readout" aria-hidden="true">
        <div className="neon-brand">
          <span className="neon-brand-dot" />
          NEON SYNTH
          <small>LASER DECK</small>
        </div>
        <div className="neon-readout-right">
          <span className={`neon-wave ${lit ? 'active' : ''}`} aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <i key={i} style={{ animationDelay: `${i * 0.08}s` }} />)}
          </span>
          <strong className={lit ? 'active' : ''}>{lastNote}</strong>
        </div>
      </div>
      <div className="neon-beams" role="group" aria-label="Neon Synth laser beams">
        {NEON_NOTES.map(n => (
          <button
            key={n.key}
            type="button"
            className={`neon-beam ${active.has(n.key) ? 'active' : ''}`}
            style={{ '--beam-color': n.color }}
            {...pressHandlers(() => trigger(n))}
            aria-label={`${n.note} neon synth beam`}
          >
            <span className="neon-beam-line" aria-hidden="true" />
            <span className="neon-beam-cap" aria-hidden="true" />
            <span className="neon-beam-note">{n.note}</span>
            <span className="neon-beam-key">{n.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Theremin({ onPlay }) {
  const [active, flash] = useFlash(340);
  const [lastNote, setLastNote] = useState('C');
  const trigger = useCallback((n) => {
    onPlay('theremin', 'note', n.midi);
    flash(n.key);
    setLastNote(n.note);
  }, [onPlay, flash]);
  useKeyMap(THEREMIN_KEY_MAP, trigger);
  const lit = active.size > 0;

  return (
    <div className="theremin-space">
      <span className="theremin-stars" aria-hidden="true" />
      <div className={`theremin-core ${lit ? 'active' : ''}`} aria-hidden="true">
        <span className="theremin-ring" />
        <span className="theremin-ring ring-two" />
        <strong>{lastNote}</strong>
        <small>THEREMIN</small>
      </div>
      <div className="theremin-orbit" role="group" aria-label="Theremin floating notes">
        {THEREMIN_NOTES.map((n, i) => {
          const angle = ((-90 + i * 45) * Math.PI) / 180;
          const left = 50 + Math.cos(angle) * 38;
          const top = 50 + Math.sin(angle) * 36;
          return (
            <button
              key={n.key}
              type="button"
              className={`theremin-orb ${active.has(n.key) ? 'active' : ''}`}
              style={{ left: `${left}%`, top: `${top}%` }}
              {...pressHandlers(() => trigger(n))}
              aria-label={`${n.note} theremin note`}
            >
              <span className="theremin-orb-note">{n.note}</span>
              <span className="theremin-orb-key">{n.key.toUpperCase()}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Sitar({ onPlay }) {
  const [active, flash] = useFlash(420);
  const [lastSargam, setLastSargam] = useState('Sa');
  const trigger = useCallback((n) => {
    onPlay('sitar', 'note', n.midi);
    flash(n.key);
    setLastSargam(n.sargam);
  }, [onPlay, flash]);
  useKeyMap(SITAR_KEY_MAP, trigger);
  const lit = active.size > 0;

  return (
    <div className="sitar-wrap">
      <div className={`sitar-gourd ${lit ? 'active' : ''}`} aria-hidden="true">
        <span className="sitar-gourd-ring" />
        <span className="sitar-gourd-glow" />
        <strong className="sitar-gourd-text">{lastSargam}</strong>
        <small>JAWARI</small>
      </div>
      <div className="sitar-neck">
        <div className="sitar-strings" aria-hidden="true">
          <span /><span /><span /><span /><span /><span />
        </div>
        <div className="sitar-frets" role="group" aria-label="Sitar frets">
          {SITAR_NOTES.map(n => (
            <button
              key={n.key}
              type="button"
              className={`sitar-fret ${active.has(n.key) ? 'active' : ''}`}
              {...pressHandlers(() => trigger(n))}
              aria-label={`${n.sargam}, ${n.note} sitar fret`}
            >
              <span className="sitar-fret-sargam">{n.sargam}</span>
              <span className="sitar-fret-note">{n.note}</span>
              <span className="sitar-fret-key">{n.key.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Arcade({ onPlay }) {
  const [active, flash] = useFlash(260);
  const [lastNote, setLastNote] = useState('READY');
  const trigger = useCallback((n) => {
    onPlay('arcade', 'note', n.midi);
    flash(n.key);
    setLastNote(n.note);
  }, [onPlay, flash]);
  useKeyMap(ARCADE_KEY_MAP, trigger);
  const lit = active.size > 0;

  return (
    <div className="arcade-wrap">
      <div className="arcade-marquee" aria-hidden="true">
        <span>◄</span> 8-BIT ARCADE <span>►</span>
      </div>
      <div className={`arcade-screen ${lit ? 'active' : ''}`} aria-hidden="true">
        <div className="arcade-screen-top">
          <span>1UP</span>
          <span>HI-SCORE 999999</span>
        </div>
        <div className="arcade-screen-main">
          <strong>{lastNote}</strong>
          <div className="arcade-life">
            {ARCADE_NOTES.map(n => (
              <i key={n.key} className={active.has(n.key) ? 'on' : ''} />
            ))}
          </div>
        </div>
        <div className="arcade-screen-bottom">
          <span className="arcade-coin" /> PRESS A–K TO PLAY
        </div>
      </div>
      <div className="arcade-pads" role="group" aria-label="8-Bit Arcade buttons">
        {ARCADE_NOTES.map(n => (
          <button
            key={n.key}
            type="button"
            className={`arcade-pad ${active.has(n.key) ? 'active' : ''}`}
            style={{ '--pad-color': n.color }}
            {...pressHandlers(() => trigger(n))}
            aria-label={`${n.note} arcade note`}
          >
            <span className="arcade-pad-note">{n.note}</span>
            <span className="arcade-pad-key">{n.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const TRACKS_KEY = 'freeforge_music_tracks';
const MAX_TRACKS = 8;
const MAX_TRACK_EVENTS = 500;
const START_LEAD_SEC = 0.09;
const OFFSET_SNAP_MS = 100;
const MAX_OFFSET_MS = 30000;
const TRACK_TAIL_MS = {
  piano: 1500,
  guitar: 1600,
  xylophone: 900,
  drums: 700,
  flute: 1300,
  violin: 1450,
  neon: 1800,
  theremin: 1900,
  sitar: 1900,
  arcade: 1100,
};

function formatDuration(ms) {
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatTime(ms) {
  const s = ms / 1000;
  return `${Number.isInteger(s) ? s : s.toFixed(1)}s`;
}

function loadTracks() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TRACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(t => t && typeof t.id === 'string' && Array.isArray(t.events) && t.events.length > 0 && typeof t.duration === 'number')
      .slice(0, MAX_TRACKS)
      .map(t => {
        const inst = INSTRUMENTS.find(i => i.id === t.instrument) || INSTRUMENTS[0];
        const events = t.events
          .filter(e => e && typeof e.t === 'number' && typeof e.instrument === 'string')
          .slice(0, MAX_TRACK_EVENTS)
          .map(e => ({
            t: Math.max(0, e.t),
            instrument: e.instrument,
            action: e.action === 'chord' ? 'chord' : e.action === 'drum' ? 'drum' : 'note',
            value: Array.isArray(e.value) ? e.value : e.value,
          }));
        return {
          id: t.id,
          name: typeof t.name === 'string' && t.name.trim() ? t.name : `${inst.name} Track`,
          instrument: inst.id,
          emoji: inst.emoji,
          color: inst.color,
          events,
          duration: Math.max(400, t.duration),
          offset: typeof t.offset === 'number' && Number.isFinite(t.offset) ? Math.max(0, t.offset) : 0,
          volume: typeof t.volume === 'number' ? Math.min(1, Math.max(0, t.volume)) : 0.85,
          muted: !!t.muted,
        };
      })
      .filter(t => t.events.length > 0);
  } catch {
    return [];
  }
}

export default function Music() {
  const [instrument, setInstrument] = useState('piano');
  const [muted, setMutedState] = useState(getMusicMuted);
  const [volume, setVolumeState] = useState(getMusicVolume);
  const [tracks, setTracks] = useState(loadTracks);
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [recNoteCount, setRecNoteCount] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState('');
  const [draggingId, setDraggingId] = useState(null);
  const [dragTimelineMs, setDragTimelineMs] = useState(null);

  const recordingRef = useRef(false);
  const recordStartRef = useRef(0);
  const recordInstrumentRef = useRef('piano');
  const playAlongRef = useRef(false);
  const pendingEventsRef = useRef([]);
  const playbackTimersRef = useRef([]);
  const schedulerRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const downloadTimerRef = useRef(null);
  const downloadingRef = useRef(false);
  const capturingRef = useRef(false);
  const dragRef = useRef(null);
  const stageRef = useRef(null);
  const tracksRef = useRef(tracks);
  const loopRef = useRef(loop);

  useEffect(() => {
    tracksRef.current = tracks;
    if (draggingId !== null) return; // defer saving until the drag ends
    try {
      localStorage.setItem(TRACKS_KEY, JSON.stringify(tracks));
    } catch { /* storage unavailable or full */ }
  }, [tracks, draggingId]);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const clearScheduler = useCallback(() => {
    if (schedulerRef.current !== null) {
      clearInterval(schedulerRef.current);
      schedulerRef.current = null;
    }
    playbackTimersRef.current.forEach(id => clearTimeout(id));
    playbackTimersRef.current = [];
  }, []);

  const perform = useCallback((instrumentId, action, value, options = {}) => {
    const { isPlayback = false, when = 0, velocity = 1 } = options;

    // While exporting the mix, ignore live playing so it doesn't leak into the file.
    if (!isPlayback && capturingRef.current) return;

    if (!isPlayback && recordingRef.current) {
      if (pendingEventsRef.current.length < MAX_TRACK_EVENTS) {
        const evt = {
          t: Math.max(0, performance.now() - recordStartRef.current),
          instrument: instrumentId,
          action,
          value: Array.isArray(value) ? [...value] : value,
        };
        pendingEventsRef.current = [...pendingEventsRef.current, evt];
        setRecNoteCount(pendingEventsRef.current.length);
      }
    }

    const v = Math.max(0, Math.min(1, Number(velocity) || 0));
    if (v <= 0) return;
    switch (instrumentId) {
      case 'piano': playPiano(value, v, when); break;
      case 'xylophone': playXylophone(value, v, when); break;
      case 'flute': playFlute(value, v, when); break;
      case 'violin': playViolin(value, v, when); break;
      case 'guitar':
        if (action === 'chord') playGuitarChord(value, 0.035, v, when);
        else playGuitar(value, v, 0, when);
        break;
      case 'drums': playDrum(value, v, when); break;
      case 'neon': playNeonSynth(value, v, when); break;
      case 'theremin': playTheremin(value, v, when); break;
      case 'sitar': playSitar(value, v, when); break;
      case 'arcade': playArcade(value, v, when); break;
      default: break;
    }
  }, []);

  // Shared lookahead scheduler: plays all tracks from zero in sync, supports
  // live mute/volume changes and optional looping per track.
  const startScheduler = useCallback((ctx, sourceTracks, forceLoop, oneShot = false) => {
    const startAt = ctx.currentTime + START_LEAD_SEC;
    const trackStates = sourceTracks
      .filter(t => t.events.length > 0)
      .map(t => ({
        trackId: t.id,
        events: [...t.events].sort((a, b) => a.t - b.t),
        cycleStart: startAt,
        eventIndex: 0,
        durationSec: Math.max(0.4, t.duration / 1000),
        offsetSec: Math.max(0, (t.offset || 0) / 1000),
      }));
    if (trackStates.length === 0) return false;

    const endAt = startAt + Math.max(...trackStates.map(st => st.offsetSec + st.durationSec));

    const tick = () => {
      const now = ctx.currentTime;
      const until = now + 0.2;
      const looping = oneShot ? false : (forceLoop || loopRef.current);
      const liveMap = new Map(tracksRef.current.map(t => [t.id, t]));

      for (const st of trackStates) {
        let guard = 0;
        while (guard < 500) {
          guard += 1;
          if (st.eventIndex >= st.events.length) {
            if (!looping) break;
            let nextStart = st.cycleStart + st.durationSec;
            while (nextStart < now - 0.05) nextStart += st.durationSec;
            if (nextStart > until) break;
            st.cycleStart = nextStart;
            st.eventIndex = 0;
          }
          const evt = st.events[st.eventIndex];
          const evtTime = st.cycleStart + st.offsetSec + evt.t / 1000;
          if (evtTime > until) break;
          const live = liveMap.get(st.trackId);
          if (live && !live.muted && live.volume > 0.005) {
            const when = Math.max(evtTime, ctx.currentTime + 0.004);
            perform(evt.instrument, evt.action, evt.value, {
              isPlayback: true,
              when,
              velocity: live.volume,
            });
          }
          st.eventIndex += 1;
        }
      }

      if (!looping && now >= endAt) {
        if (schedulerRef.current !== null) {
          clearInterval(schedulerRef.current);
          schedulerRef.current = null;
        }
        playbackTimersRef.current.forEach(id => clearTimeout(id));
        playbackTimersRef.current = [];
        if (recordingRef.current) {
          recordingRef.current = false;
          setRecording(false);
          setRecNoteCount(0);
          pendingEventsRef.current = [];
        }
        setPlaying(false);
      }
    };

    tick();
    schedulerRef.current = setInterval(tick, 40);
    return true;
  }, [perform]);

  const stopPlayback = useCallback(() => {
    clearScheduler();
    setPlaying(false);
  }, [clearScheduler]);

  const startPlayback = useCallback(() => {
    if (recordingRef.current) return;
    if (getMusicMuted()) {
      setMusicMuted(false);
      setMutedState(false);
    }
    const ctx = ensureAudio();
    if (!ctx) return;
    clearScheduler();
    const sourceTracks = tracksRef.current.filter(t => !t.muted && t.volume > 0.005 && t.events.length > 0);
    if (sourceTracks.length === 0) return;
    if (startScheduler(ctx, sourceTracks, false)) setPlaying(true);
  }, [clearScheduler, startScheduler]);

  const downloadMix = useCallback(() => {
    if (recordingRef.current || downloadingRef.current) return;
    const activeTracks = tracksRef.current.filter(t => !t.muted && t.volume > 0.005 && t.events.length > 0);
    if (activeTracks.length === 0) return;

    stopPlayback();
    if (getMusicMuted()) {
      setMusicMuted(false);
      setMutedState(false);
    }
    const ctx = ensureAudio();
    if (!ctx) {
      setDownloadMsg('Audio is not available in this browser.');
      return;
    }
    const stream = getMixStream();
    if (!stream || typeof MediaRecorder === 'undefined') {
      setDownloadMsg('Audio download is not supported in this browser.');
      return;
    }

    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    const mimeType = mimeCandidates.find(m => {
      try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
    });

    let recorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        setDownloadMsg('Audio download is not supported in this browser.');
        return;
      }
    }

    const chunks = [];
    const finish = () => {
      downloadingRef.current = false;
      capturingRef.current = false;
      mediaRecorderRef.current = null;
      setDownloading(false);
    };

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => {
      finish();
      setDownloadMsg('Could not save the mix. Please try again.');
    };
    recorder.onstop = () => {
      finish();
      if (chunks.length === 0) {
        setDownloadMsg('Could not save the mix. Please try again.');
        return;
      }
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
      const type = blob.type || '';
      const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `freeforge-mix.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setDownloadMsg('Mix downloaded! Check your Downloads folder.');
    };

    try {
      recorder.start();
    } catch {
      finish();
      setDownloadMsg('Could not start the export. Please try again.');
      return;
    }

    mediaRecorderRef.current = recorder;
    downloadingRef.current = true;
    capturingRef.current = true;
    setDownloading(true);
    setDownloadMsg('Rendering your mix — keep this tab open for a moment…');

    // Render one full pass of the mix and capture it.
    if (!startScheduler(ctx, activeTracks, false, true)) {
      finish();
      try { recorder.stop(); } catch { /* ignore */ }
      setDownloadMsg('Could not render the mix. Please try again.');
      return;
    }
    const maxDuration = Math.max(...activeTracks.map(t => ((t.offset || 0) + t.duration) / 1000));
    const stopDelayMs = (START_LEAD_SEC + maxDuration + 0.4) * 1000;
    downloadTimerRef.current = setTimeout(() => {
      downloadTimerRef.current = null;
      if (recorder.state !== 'inactive') {
        try { recorder.stop(); } catch { /* ignore */ }
      }
    }, stopDelayMs);
  }, [startScheduler, stopPlayback]);

  const startRecording = useCallback(() => {
    if (tracksRef.current.length >= MAX_TRACKS) return;
    stopPlayback();
    const ctx = ensureAudio();
    recordInstrumentRef.current = instrument;
    pendingEventsRef.current = [];
    setRecNoteCount(0);
    recordStartRef.current = performance.now() + START_LEAD_SEC * 1000;
    recordingRef.current = true;
    setRecording(true);

    // Overdub: loop existing unmuted tracks so the new layer locks in with them.
    const playAlong = ctx
      ? tracksRef.current.filter(t => !t.muted && t.volume > 0.005 && t.events.length > 0)
      : [];
    playAlongRef.current = playAlong.length > 0;
    if (playAlong.length > 0) startScheduler(ctx, playAlong, true);
  }, [instrument, startScheduler, stopPlayback]);

  const stopRecording = useCallback(() => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    setRecording(false);
    clearScheduler();
    setPlaying(false);

    const captured = pendingEventsRef.current;
    const hadPlayAlong = playAlongRef.current;
    pendingEventsRef.current = [];
    playAlongRef.current = false;
    setRecNoteCount(0);
    if (captured.length === 0) return;

    let events = [...captured].sort((a, b) => a.t - b.t);
    // For a standalone first layer, trim leading silence so loops start instantly.
    if (!hadPlayAlong && events.length > 0) {
      const firstT = events[0].t;
      events = events.map(e => ({ ...e, t: Math.max(0, e.t - firstT) }));
    }
    const lastT = events[events.length - 1].t;
    const startInst = recordInstrumentRef.current;
    const inst = INSTRUMENTS.find(i => i.id === startInst) || INSTRUMENTS[0];
    const tail = TRACK_TAIL_MS[startInst] ?? 1400;
    const sameCount = tracksRef.current.filter(t => t.instrument === inst.id).length;
    const track = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: `${inst.name} ${sameCount + 1}`,
      instrument: inst.id,
      emoji: inst.emoji,
      color: inst.color,
      events,
      duration: Math.max(600, lastT + tail),
      offset: 0,
      volume: 0.85,
      muted: false,
    };
    setTracks(prev => [...prev, track].slice(0, MAX_TRACKS));
  }, [clearScheduler]);

  const toggleTrackMute = useCallback((id) => {
    setTracks(prev => prev.map(t => (t.id === id ? { ...t, muted: !t.muted } : t)));
  }, []);

  const handleTrackVolume = useCallback((id, value) => {
    const v = Math.max(0, Math.min(1, Number(value) / 100));
    setTracks(prev => prev.map(t => (t.id === id ? { ...t, volume: v } : t)));
  }, []);

  const removeTrack = useCallback((id) => {
    setTracks(prev => prev.filter(t => t.id !== id));
  }, []);

  const clearAllTracks = useCallback(() => {
    stopPlayback();
    setTracks([]);
  }, [stopPlayback]);

  useEffect(() => () => {
    clearScheduler();
    recordingRef.current = false;
    capturingRef.current = false;
    if (downloadTimerRef.current) {
      clearTimeout(downloadTimerRef.current);
      downloadTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.ondataavailable = null;
      rec.onerror = null;
      try { rec.stop(); } catch { /* ignore */ }
    }
    mediaRecorderRef.current = null;
  }, [clearScheduler]);

  const handleVolume = (e) => {
    setVolumeState(setMusicVolume(Number(e.target.value) / 100));
  };

  const handleMute = () => {
    setMutedState(setMusicMuted(!muted));
  };

  const current = INSTRUMENTS.find(i => i.id === instrument) || INSTRUMENTS[0];
  const currentGuide = INSTRUMENT_GUIDES[current.id] || INSTRUMENT_GUIDES.piano;
  const openInstrument = (id) => {
    setInstrument(id);
    if (stageRef.current) {
      try { stageRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* ignore */ }
    }
  };
  const activeTrackCount = tracks.filter(t => !t.muted && t.volume > 0.005).length;
  const maxTrackEnd = tracks.reduce((m, t) => Math.max(m, (t.offset || 0) + t.duration), 0);
  const timelineMs = Math.max(6000, Math.ceil((maxTrackEnd + 3000) / 1000) * 1000);
  const effectiveTimelineMs = dragTimelineMs ?? timelineMs;
  const dragLocked = recording || downloading;

  const startClipDrag = (e, track) => {
    if (dragLocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    stopPlayback();
    const lane = e.currentTarget.parentElement;
    const laneWidth = lane ? lane.getBoundingClientRect().width : 0;
    if (!laneWidth) return;
    dragRef.current = {
      id: track.id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startOffset: Math.max(0, track.offset || 0),
      laneWidth,
      timelineMs,
    };
    setDragTimelineMs(timelineMs);
    setDraggingId(track.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.focus({ preventScroll: true });
    } catch { /* ignore */ }
  };

  const moveClipDrag = (e) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    const msPerPx = drag.timelineMs / drag.laneWidth;
    const deltaMs = (e.clientX - drag.startX) * msPerPx;
    const snapped = Math.round((drag.startOffset + deltaMs) / OFFSET_SNAP_MS) * OFFSET_SNAP_MS;
    setTracks(prev => prev.map(t => {
      if (t.id !== drag.id) return t;
      const maxOffset = Math.max(0, drag.timelineMs - t.duration);
      const next = Math.max(0, Math.min(maxOffset, snapped));
      if ((t.offset || 0) === next) return t;
      return { ...t, offset: next };
    }));
  };

  const endClipDrag = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (e && drag.pointerId !== undefined && e.pointerId !== undefined && drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragTimelineMs(null);
    setDraggingId(null);
  };

  const handleClipKeyDown = (e, track) => {
    if (dragLocked) return;
    let step = 0;
    if (e.key === 'ArrowLeft') step = -OFFSET_SNAP_MS;
    else if (e.key === 'ArrowRight') step = OFFSET_SNAP_MS;
    else if (e.key === 'Home') {
      e.preventDefault();
      stopPlayback();
      setTracks(prev => prev.map(t => (t.id === track.id && (t.offset || 0) !== 0 ? { ...t, offset: 0 } : t)));
      return;
    } else {
      return;
    }
    e.preventDefault();
    if (e.shiftKey) step *= 5;
    stopPlayback();
    setTracks(prev => prev.map(t => {
      if (t.id !== track.id) return t;
      const next = Math.max(0, Math.min(MAX_OFFSET_MS, (t.offset || 0) + step));
      return next === (t.offset || 0) ? t : { ...t, offset: next };
    }));
  };
  const mixFull = tracks.length >= MAX_TRACKS;
  const noteWord = (n) => (n === 1 ? 'note' : 'notes');
  const trackWord = (n) => (n === 1 ? 'track' : 'tracks');

  let statusTitle = 'Mix Studio';
  let statusText = 'Play some notes, hit Record to save layer 1, then record more layers to build a mix!';
  if (downloading) {
    statusTitle = 'Saving your mix…';
    statusText = downloadMsg || 'Rendering your mix — keep this tab open for a moment…';
  } else if (recording) {
    statusTitle = 'Recording a new layer…';
    statusText = tracks.length > 0
      ? `Your other tracks are looping along — added ${recNoteCount} ${noteWord(recNoteCount)}. Press Stop to save this track.`
      : `${recNoteCount} ${noteWord(recNoteCount)} captured — press Stop to save your first track.`;
  } else if (playing) {
    statusTitle = 'Playing your mix…';
    statusText = `${activeTrackCount} ${trackWord(activeTrackCount)} playing together${loop ? ' on loop' : ''} — press Stop to end the mix.`;
  } else if (tracks.length > 0) {
    statusTitle = 'Mix Studio';
    statusText = `${tracks.length} ${trackWord(tracks.length)} in your mix — drag clips on the timeline to place them, then press Play Mix or Download Mix.`;
  }

  return (
    <div className="music-page">
      <header className="music-header">
        <div className="music-header-badge"><MusicIcon size={15} /> Interactive Music Room</div>
        <h1>Music Room</h1>
        <p>Tap, strum, drum, and fire lasers on 10 virtual instruments — from piano and sitar to a Theremin and an 8-bit arcade! Follow the How to Play guide for each one, then record layers and mix them together. Every sound is synthesized live in your browser.</p>
      </header>

      <div className="music-studio">
        <div className="music-topbar">
          <div className="music-tabs" role="tablist" aria-label="Choose an instrument">
            {INSTRUMENTS.map(inst => (
              <button
                key={inst.id}
                type="button"
                role="tab"
                aria-selected={instrument === inst.id}
                className={`music-tab ${instrument === inst.id ? 'active' : ''}`}
                style={{ '--tab-color': inst.color }}
                onClick={() => setInstrument(inst.id)}
              >
                <span className="music-tab-emoji" aria-hidden="true">{inst.emoji}</span>
                <span className="music-tab-text">
                  <span className="music-tab-name">{inst.name}</span>
                  <span className="music-tab-type">{inst.type}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="music-audio">
            <button
              type="button"
              className="music-mute-btn"
              onClick={handleMute}
              aria-label={muted ? 'Unmute music' : 'Mute music'}
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round(volume * 100)}
              onChange={handleVolume}
              className="music-volume"
              aria-label="Master volume"
            />
            <span className="music-volume-label">{Math.round(volume * 100)}%</span>
          </div>
        </div>

        <div className="music-stage" ref={stageRef} style={{ '--stage-accent': current.color }}>
          <div className="music-stage-header">
            <div>
              <h2 className="music-stage-title">
                <span aria-hidden="true">{current.emoji}</span> {current.name}
              </h2>
              <p className="music-stage-desc">{current.desc}</p>
            </div>
            <span className="music-stage-tag">{current.type}</span>
          </div>

          <div className="music-instrument">
            {instrument === 'piano' && <Piano onPlay={perform} />}
            {instrument === 'guitar' && <Guitar onPlay={perform} />}
            {instrument === 'drums' && <Drums onPlay={perform} />}
            {instrument === 'xylophone' && <Xylophone onPlay={perform} />}
            {instrument === 'flute' && <Flute onPlay={perform} />}
            {instrument === 'violin' && <Violin onPlay={perform} />}
            {instrument === 'neon' && <NeonSynth onPlay={perform} />}
            {instrument === 'theremin' && <Theremin onPlay={perform} />}
            {instrument === 'sitar' && <Sitar onPlay={perform} />}
            {instrument === 'arcade' && <Arcade onPlay={perform} />}
          </div>

          <div className="music-howto" style={{ '--stage-accent': current.color }}>
            <div className="music-howto-head">
              <span className="music-howto-badge" aria-hidden="true">?</span>
              <strong>How to Play</strong>
              <span className="music-howto-for">{current.emoji} {current.name}</span>
            </div>
            <ol className="music-howto-steps">
              {currentGuide.steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
            <div className="music-howto-keys" aria-label={`${current.name} keyboard controls`}>
              {currentGuide.keys.map(k => (
                <span className="music-key-chip" key={k.key}>
                  <kbd>{k.key}</kbd>
                  <span>{k.label}</span>
                </span>
              ))}
            </div>
            <p className="music-howto-tip">
              <span aria-hidden="true">💡</span> {currentGuide.tip}
            </p>
          </div>
        </div>

        <div className="music-mix">
          <div className="music-mix-head">
            <div className="music-mix-title">
              <Layers size={16} />
              <strong>Mix Studio</strong>
              <span className="music-mix-count">{tracks.length} / {MAX_TRACKS} layers</span>
            </div>
            <span className="music-mix-tip">
              <MoveHorizontal size={12} aria-hidden="true" />
              Drag clips left or right to place each track — Play Mix and Download Mix follow your layout.
            </span>
          </div>

          <div className="music-recorder">
            <div className="music-recorder-info">
              <span className={`music-rec-dot ${recording ? 'recording' : playing ? 'playing' : ''}`} aria-hidden="true" />
              <div>
                <strong>{statusTitle}</strong>
                <span>{statusText}</span>
              </div>
            </div>
            <div className="music-recorder-btns">
              <button
                type="button"
                className={`music-rec-btn rec ${recording ? 'active' : ''}`}
                onClick={recording ? stopRecording : startRecording}
                disabled={(!recording && mixFull) || downloading}
                title={!recording && mixFull ? 'Mix is full — delete a track first' : undefined}
              >
                {recording ? <Square size={14} /> : <Circle size={14} fill="currentColor" />}
                {recording ? 'Stop' : 'Record'}
              </button>
              <button
                type="button"
                className="music-rec-btn play"
                onClick={playing ? stopPlayback : startPlayback}
                disabled={recording || downloading || (!playing && activeTrackCount === 0)}
              >
                {playing ? <Square size={14} /> : <Play size={14} />}
                {playing ? 'Stop' : 'Play Mix'}
              </button>
              <button
                type="button"
                className="music-rec-btn download"
                onClick={downloadMix}
                disabled={recording || downloading || activeTrackCount === 0}
                title="Save your final mix as an audio file"
              >
                <Download size={14} /> {downloading ? 'Saving…' : 'Download Mix'}
              </button>
              <button
                type="button"
                className={`music-rec-btn loop ${loop ? 'active' : ''}`}
                onClick={() => setLoop(v => !v)}
                aria-pressed={loop}
                title="Loop the mix continuously"
              >
                <Repeat size={14} /> Loop
              </button>
              <button
                type="button"
                className="music-rec-btn clear"
                onClick={clearAllTracks}
                disabled={recording || downloading || tracks.length === 0}
              >
                <Trash2 size={14} /> Clear All
              </button>
            </div>
          </div>

          {downloadMsg && (
            <div className={`music-download-msg ${downloading ? 'working' : ''}`} role="status">
              {downloadMsg}
            </div>
          )}

          {tracks.length === 0 ? (
            <div className="music-mix-empty">
              <span aria-hidden="true">🎚️</span>
              <p><strong>No tracks yet.</strong> Record a beat or melody, then hit Record again — your existing tracks will loop while you play along, and everything plays together as one mix. Happy with it? Hit Download Mix!</p>
            </div>
          ) : (
            <>
              <div className="music-timeline-ruler" aria-hidden="true">
                {[0, 0.5, 1].map(f => (
                  <span key={f} style={{ left: `${f * 100}%` }}>{formatTime(effectiveTimelineMs * f)}</span>
                ))}
              </div>
              <ul className="music-track-list" aria-label="Mix tracks">
                {tracks.map((track, index) => {
                  const offset = Math.max(0, track.offset || 0);
                  const isDragging = draggingId === track.id;
                  return (
                    <li
                      key={track.id}
                      className={`music-track ${track.muted ? 'muted' : ''} ${playing ? 'playing' : ''} ${isDragging ? 'dragging' : ''}`}
                      style={{ '--track-color': track.color }}
                    >
                      <div className="music-track-top">
                        <span className="music-track-emoji" aria-hidden="true">{track.emoji}</span>
                        <div className="music-track-info">
                          <strong>{track.name}</strong>
                          <span>
                            Track {index + 1} · {track.events.length} {noteWord(track.events.length)} · {formatDuration(track.duration)}
                            {offset > 0 ? ` · starts at ${formatTime(offset)}` : ''}
                          </span>
                        </div>
                        <div className="music-track-controls">
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={Math.round(track.volume * 100)}
                            onChange={(e) => handleTrackVolume(track.id, e.target.value)}
                            className="music-track-volume"
                            aria-label={`${track.name} volume`}
                            style={{ '--track-color': track.color }}
                          />
                          <span className="music-track-vol-label">{Math.round(track.volume * 100)}%</span>
                          <button
                            type="button"
                            className={`music-track-btn ${track.muted ? 'is-muted' : ''}`}
                            onClick={() => toggleTrackMute(track.id)}
                            aria-label={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`}
                            title={track.muted ? 'Unmute track' : 'Mute track'}
                          >
                            {track.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                          </button>
                          <button
                            type="button"
                            className="music-track-btn delete"
                            onClick={() => removeTrack(track.id)}
                            aria-label={`Delete ${track.name}`}
                            title="Delete track"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      <div className="music-timeline-lane">
                        <div
                          className="music-timeline-clip"
                          role="slider"
                          tabIndex={dragLocked ? -1 : 0}
                          aria-label={`${track.name} timeline position`}
                          aria-valuemin={0}
                          aria-valuemax={Math.max(0, Math.round(effectiveTimelineMs - track.duration))}
                          aria-valuenow={Math.round(offset)}
                          aria-valuetext={`Starts at ${formatTime(offset)}`}
                          title="Drag left or right to place this track in the mix (arrow keys also work)"
                          style={{
                            left: `${(offset / effectiveTimelineMs) * 100}%`,
                            width: `${Math.min(100, (track.duration / effectiveTimelineMs) * 100)}%`,
                          }}
                          onPointerDown={(e) => startClipDrag(e, track)}
                          onPointerMove={moveClipDrag}
                          onPointerUp={endClipDrag}
                          onPointerCancel={endClipDrag}
                          onLostPointerCapture={() => { if (dragRef.current) endClipDrag(); }}
                          onKeyDown={(e) => handleClipKeyDown(e, track)}
                        >
                          <span className="music-clip-label">
                            <span aria-hidden="true">{track.emoji}</span> {track.name}
                          </span>
                          <span className="music-clip-grip" aria-hidden="true">⋮⋮</span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>

      <div className="music-benefits">
        <div className="music-benefit">
          <span className="music-benefit-icon" aria-hidden="true">👂</span>
          <div>
            <strong>Ear Training</strong>
            <p>Learn to recognize piano, strings, wind, synth, cosmic, and percussion tones.</p>
          </div>
        </div>
        <div className="music-benefit">
          <span className="music-benefit-icon" aria-hidden="true">👐</span>
          <div>
            <strong>Rhythm & Coordination</strong>
            <p>Tap and use keyboard keys to build timing and motor skills.</p>
          </div>
        </div>
        <div className="music-benefit">
          <span className="music-benefit-icon" aria-hidden="true">🎚️</span>
          <div>
            <strong>Record, Layer & Mix</strong>
            <p>Stack up to 8 tracks — drums, chords, melody — and play them all together.</p>
          </div>
        </div>
      </div>

      <section className="music-guide-section" aria-labelledby="music-guide-heading">
        <div className="music-guide-header">
          <h2 id="music-guide-heading">How to Play Each Instrument</h2>
          <p>Use your mouse, touch screen, or keyboard. Tap any card to jump straight to that instrument!</p>
        </div>
        <div className="music-guide-grid">
          {INSTRUMENTS.map(inst => {
            const guide = INSTRUMENT_GUIDES[inst.id];
            if (!guide) return null;
            const isActive = instrument === inst.id;
            return (
              <button
                key={inst.id}
                type="button"
                className={`music-guide-card ${isActive ? 'active' : ''}`}
                style={{ '--guide-color': inst.color }}
                onClick={() => openInstrument(inst.id)}
                aria-pressed={isActive}
              >
                <span className="music-guide-head">
                  <span className="music-guide-emoji" aria-hidden="true">{inst.emoji}</span>
                  <span className="music-guide-title">
                    <strong>{inst.name}</strong>
                    <small>{inst.type}</small>
                  </span>
                  <span className="music-guide-try">{isActive ? 'Playing' : 'Play'}</span>
                </span>
                <span className="music-guide-touch">{guide.touch}</span>
                <span className="music-guide-steps">
                  {guide.steps.map((step, i) => (
                    <span className="music-guide-step" key={i}>
                      <b aria-hidden="true">{i + 1}</b>
                      <span>{step}</span>
                    </span>
                  ))}
                </span>
                <span className="music-guide-keys" aria-label={`${inst.name} keyboard controls`}>
                  {guide.keys.map(k => (
                    <span className="music-key-chip" key={k.key}>
                      <kbd>{k.key}</kbd>
                      <span>{k.label}</span>
                    </span>
                  ))}
                </span>
                <span className="music-guide-tip">
                  <span aria-hidden="true">💡</span> {guide.tip}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
