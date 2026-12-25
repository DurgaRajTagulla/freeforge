import { useState, useEffect, useRef, useCallback } from 'react';
import { Music as MusicIcon, Volume2, VolumeX, Play, Square, Circle, Trash2 } from 'lucide-react';
import {
  getMusicMuted, setMusicMuted, getMusicVolume, setMusicVolume, ensureAudio,
  playPiano, playGuitar, playGuitarChord, playXylophone, playFlute, playViolin, playDrum,
} from './musicAudio';
import './Music.css';

const INSTRUMENTS = [
  {
    id: 'piano', name: 'Piano', emoji: '🎹', type: 'Keys', color: '#60a5fa',
    desc: 'A warm acoustic-style piano with bright harmonics and a soft hammer attack.',
    hint: 'White keys: A S D F G H J K · Black keys: W E T Y U',
  },
  {
    id: 'guitar', name: 'Guitar', emoji: '🎸', type: 'Strings', color: '#fb923c',
    desc: 'Plucked acoustic strings with a woody ring — tap a string or strum a chord.',
    hint: 'Pluck strings with A S D F G H · Strum chords with 1–6',
  },
  {
    id: 'drums', name: 'Drums', emoji: '🥁', type: 'Percussion', color: '#f472b6',
    desc: 'A full kit of punchy drums and cymbals — build your own beat!',
    hint: 'Hit pads with A S D F G H J K',
  },
  {
    id: 'xylophone', name: 'Xylophone', emoji: '🎵', type: 'Mallet', color: '#facc15',
    desc: 'Colourful wooden bars tuned to a happy pentatonic scale — every tune sounds sweet.',
    hint: 'Tap the bars or use A S D F G H J K L',
  },
  {
    id: 'flute', name: 'Flute', emoji: '🪈', type: 'Wind', color: '#34d399',
    desc: 'A breezy bansuri flute with a gentle vibrato. Follow the Sa Re Ga Ma notes!',
    hint: 'Play notes with A S D F G H J K',
  },
  {
    id: 'violin', name: 'Violin', emoji: '🎻', type: 'Bowed', color: '#c084fc',
    desc: 'A singing bowed violin with expressive vibrato and a warm wooden tone.',
    hint: 'Play notes with A S D F G H J K',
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

const PIANO_KEY_MAP = Object.fromEntries([...PIANO_WHITE, ...PIANO_BLACK].map(k => [k.key, k]));
const XYLO_KEY_MAP = Object.fromEntries(XYLO_NOTES.map(n => [n.key, n]));
const DRUM_KEY_MAP = Object.fromEntries(DRUM_PADS.map(p => [p.key, p]));
const FLUTE_KEY_MAP = Object.fromEntries(FLUTE_NOTES.map(n => [n.key, n]));
const VIOLIN_KEY_MAP = Object.fromEntries(VIOLIN_NOTES.map(n => [n.key, n]));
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

export default function Music() {
  const [instrument, setInstrument] = useState('piano');
  const [muted, setMutedState] = useState(getMusicMuted);
  const [volume, setVolumeState] = useState(getMusicVolume);
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [events, setEvents] = useState([]);

  const recordingRef = useRef(false);
  const recordStartRef = useRef(0);
  const eventsRef = useRef([]);
  const playbackTimersRef = useRef([]);

  const perform = useCallback((instrumentId, action, value, isPlayback = false) => {
    switch (instrumentId) {
      case 'piano': playPiano(value); break;
      case 'xylophone': playXylophone(value); break;
      case 'flute': playFlute(value); break;
      case 'violin': playViolin(value); break;
      case 'guitar':
        if (action === 'chord') playGuitarChord(value);
        else playGuitar(value);
        break;
      case 'drums': playDrum(value); break;
      default: break;
    }
    if (!isPlayback && recordingRef.current) {
      const evt = {
        t: Date.now() - recordStartRef.current,
        instrument: instrumentId,
        action,
        value: Array.isArray(value) ? [...value] : value,
      };
      eventsRef.current = [...eventsRef.current, evt];
      setEvents(eventsRef.current);
    }
  }, []);

  const clearPlaybackTimers = useCallback(() => {
    playbackTimersRef.current.forEach(id => clearTimeout(id));
    playbackTimersRef.current = [];
  }, []);

  const stopPlayback = useCallback(() => {
    clearPlaybackTimers();
    setPlaying(false);
  }, [clearPlaybackTimers]);

  const stopRecording = useCallback(() => {
    recordingRef.current = false;
    setRecording(false);
  }, []);

  const startRecording = useCallback(() => {
    stopPlayback();
    ensureAudio();
    eventsRef.current = [];
    setEvents([]);
    recordStartRef.current = Date.now();
    recordingRef.current = true;
    setRecording(true);
  }, [stopPlayback]);

  const playRecorded = useCallback(() => {
    if (recordingRef.current || eventsRef.current.length === 0) return;
    stopPlayback();
    const list = eventsRef.current;
    const first = list[0].t;
    const timers = [];
    list.forEach(evt => {
      timers.push(setTimeout(() => {
        perform(evt.instrument, evt.action, evt.value, true);
      }, Math.max(0, evt.t - first)));
    });
    const total = Math.max(0, list[list.length - 1].t - first) + 1600;
    timers.push(setTimeout(() => {
      playbackTimersRef.current = [];
      setPlaying(false);
    }, total));
    playbackTimersRef.current = timers;
    setPlaying(true);
  }, [perform, stopPlayback]);

  const clearRecording = useCallback(() => {
    stopPlayback();
    eventsRef.current = [];
    setEvents([]);
  }, [stopPlayback]);

  useEffect(() => () => {
    clearPlaybackTimers();
    recordingRef.current = false;
  }, [clearPlaybackTimers]);

  const handleVolume = (e) => {
    setVolumeState(setMusicVolume(Number(e.target.value) / 100));
  };

  const handleMute = () => {
    setMutedState(setMusicMuted(!muted));
  };

  const current = INSTRUMENTS.find(i => i.id === instrument) || INSTRUMENTS[0];

  return (
    <div className="music-page">
      <header className="music-header">
        <div className="music-header-badge"><MusicIcon size={15} /> Interactive Music Room</div>
        <h1>Music Room</h1>
        <p>Tap, strum, and drum on 6 virtual instruments. Every note is synthesized live in your browser — no downloads needed!</p>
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

        <div className="music-stage" style={{ '--stage-accent': current.color }}>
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
          </div>

          <div className="music-key-hint">
            <span aria-hidden="true">⌨️</span> {current.hint}
          </div>
        </div>

        <div className="music-recorder">
          <div className="music-recorder-info">
            <span className={`music-rec-dot ${recording ? 'recording' : ''}`} aria-hidden="true" />
            <div>
              <strong>
                {recording ? 'Recording…' : playing ? 'Playing your tune…' : 'Recorder'}
              </strong>
              <span>
                {recording
                  ? `${events.length} note${events.length === 1 ? '' : 's'} captured — press Stop when done`
                  : events.length === 0
                    ? 'Play some notes, record them, and replay your tune!'
                    : `${events.length} note${events.length === 1 ? '' : 's'} saved — press Play to hear it`}
              </span>
            </div>
          </div>
          <div className="music-recorder-btns">
            <button
              type="button"
              className={`music-rec-btn rec ${recording ? 'active' : ''}`}
              onClick={recording ? stopRecording : startRecording}
            >
              {recording ? <Square size={14} /> : <Circle size={14} fill="currentColor" />}
              {recording ? 'Stop' : 'Record'}
            </button>
            <button
              type="button"
              className="music-rec-btn play"
              onClick={playing ? stopPlayback : playRecorded}
              disabled={recording || events.length === 0}
            >
              {playing ? <Square size={14} /> : <Play size={14} />}
              {playing ? 'Stop' : 'Play'}
            </button>
            <button
              type="button"
              className="music-rec-btn clear"
              onClick={clearRecording}
              disabled={recording || events.length === 0}
            >
              <Trash2 size={14} /> Clear
            </button>
          </div>
        </div>
      </div>

      <div className="music-benefits">
        <div className="music-benefit">
          <span className="music-benefit-icon" aria-hidden="true">👂</span>
          <div>
            <strong>Ear Training</strong>
            <p>Learn to recognize piano, string, wind, and percussion tones.</p>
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
          <span className="music-benefit-icon" aria-hidden="true">🎙️</span>
          <div>
            <strong>Record & Replay</strong>
            <p>Capture your tune and play it back to hear what you made.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
