import { useState, useEffect, useRef, useCallback, Fragment } from 'react';
import { Music as MusicIcon, Volume2, VolumeX, Play, Square, Circle, Trash2, Repeat, Layers, Download, MoveHorizontal, SlidersHorizontal, RotateCcw } from 'lucide-react';
import {
  getMusicMuted, setMusicMuted, getMusicVolume, setMusicVolume, ensureAudio, getMixStream,
  playPiano, playGuitar, playGuitarChord, playXylophone, playFlute, playViolin, playDrum,
  playNeonSynth, playTheremin, playSitar, playArcade,
  playTabla, playBass, playSax, playTrumpet, playHarmonium, playWorld,
  playKalimba, playHandpan, playMetronomeClick,
  playMarimba, playElectricGuitar, playPipeOrgan, playOcarina, playBongo,
  playVeena, playDholak, playCajon, playShaker, playCowbell, playSynthBass, playGlockenspiel, playKoto, playBagpipe, playMusicBox,
  playStringsPad, playPizzicato, playFrenchHorn, playTimpani, playChoirPad, playAmbientDrone, playDoubleBass, playCelesta,
  getDjDeck, loadDjBuffer, playDj, pauseDj, seekDj, setDjRate, setDjVolume, setDjEq,
  getDjPosition, decodeDjFile, makeDemoLoop, applyDjCrossfader, getDjCrossfader,
} from './musicAudio';
import {
  INSTRUMENT_CONTROLS, getInstrumentSettings, updateInstrumentSetting, resetInstrumentSettings,
  formatControlValue,
} from './instrumentSettings';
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
  {
    id: 'tabla', name: 'Tabla', emoji: '🪘', type: 'Percussion', color: '#fb7185',
    desc: 'Play authentic tabla bols on the twin hand drums — deep bayan bass, ringing dayan taps and rapid rolls.',
  },
  {
    id: 'bass', name: 'Bass Guitar', emoji: '🎸', type: 'Low End', color: '#ef4444',
    desc: 'A fat fingerstyle bass with a growling filter sweep — lay down the low-end groove for your mix.',
  },
  {
    id: 'sax', name: 'Saxophone', emoji: '🎷', type: 'Jazz', color: '#fbbf24',
    desc: 'A smoky jazz saxophone with breathy reed growl, pitch scoop and lazy vibrato.',
  },
  {
    id: 'trumpet', name: 'Trumpet', emoji: '🎺', type: 'Brass', color: '#fde047',
    desc: 'A bright brass trumpet that snaps open with a golden blat — perfect for fanfares and soulful calls.',
  },
  {
    id: 'harmonium', name: 'Harmonium', emoji: '🪗', type: 'Reed Organ', color: '#a78bfa',
    desc: 'A warm hand-pumped reed organ with bellows shimmer and a tanpura-like Sa drone — pure bhajan warmth.',
  },
  {
    id: 'ukulele', name: 'Ukulele', emoji: '🎸', type: 'Strings', color: '#facc15',
    desc: 'A bright four-string ukulele with quick plucks and sweet tremolo.',
  },
  {
    id: 'cello', name: 'Cello', emoji: '🎻', type: 'Bowed', color: '#60a5fa',
    desc: 'A singing cello with rich bowed tones and expressive vibrato.',
  },
  {
    id: 'harmonica', name: 'Harmonica', emoji: '🎶', type: 'Wind', color: '#f472b6',
    desc: 'A bluesy harmonica with reeds, bends and a wailing tone.',
  },
  {
    id: 'panflute', name: 'Pan Flute', emoji: '🪈', type: 'Wind', color: '#34d399',
    desc: 'A bamboo pan flute with airy tones and pentatonic melodies.',
  },
  {
    id: 'accordion', name: 'Accordion', emoji: '🪗', type: 'Reed', color: '#a78bfa',
    desc: 'A squeezable accordion with reeds and a pumping bellows.',
  },
  {
    id: 'steelpan', name: 'Steel Pan', emoji: '🛢️', type: 'Percussion', color: '#f87171',
    desc: 'A tropical steel pan with bright metallic tones and fast attack.',
  },
  {
    id: 'clarinet', name: 'Clarinet', emoji: '🎵', type: 'Woodwind', color: '#38bdf8',
    desc: 'A smooth clarinet with a reedy, singing tone.',
  },
  {
    id: 'harp', name: 'Harp', emoji: '🎼', type: 'Strings', color: '#f59e0b',
    desc: 'A cascading harp with sparkling plucked strings.',
  },
  {
    id: 'banjo', name: 'Banjo', emoji: '🎸', type: 'Strings', color: '#fb923c',
    desc: 'A five-string banjo with bright, twangy plucks.',
  },
  {
    id: 'mandolin', name: 'Mandolin', emoji: '🎸', type: 'Strings', color: '#f87171',
    desc: 'A small pear-shaped mandolin with crisp, fast notes.',
  },
  {
    id: 'marimba', name: 'Marimba', emoji: '🪵', type: 'Mallet', color: '#f59e0b',
    desc: 'A warm wooden marimba with deep resonant bars and mallet click.',
  },
  {
    id: 'electricGuitar', name: 'Electric Guitar', emoji: '🎸', type: 'Strings', color: '#ef4444',
    desc: 'A crunchy electric guitar with drive and sustain — rock power chords and leads.',
  },
  {
    id: 'pipeOrgan', name: 'Pipe Organ', emoji: '⛪', type: 'Keys', color: '#c4b5fd',
    desc: 'A grand pipe organ with swelling cathedral pipes and chorus.',
  },
  {
    id: 'ocarina', name: 'Ocarina', emoji: '🥔', type: 'Wind', color: '#6ee7b7',
    desc: 'A sweet, airy ocarina with gentle vibrato — like a Zelda melody.',
  },
  {
    id: 'bongo', name: 'Bongos', emoji: '🪘', type: 'Percussion', color: '#fca5a5',
    desc: 'A pair of lively bongos with open tones, slaps, and rolls.',
  },
  { id:'stringsPad', name:'Strings Pad', emoji:'🎻', type:'Cinematic', color:'#c084fc', desc:'Lush sustained string ensemble for cinematic swells and emotional beds.' },
  { id:'pizzicato', name:'Pizzicato', emoji:'🎻', type:'Cinematic', color:'#e879f9', desc:'Short plucked strings for tension, mystery, and rhythmic pulses.' },
  { id:'frenchHorn', name:'French Horn', emoji:'📯', type:'Brass', color:'#fbbf24', desc:'Warm cinematic French horn for heroic and emotional themes.' },
  { id:'timpani', name:'Timpani', emoji:'🥁', type:'Orchestral', color:'#f87171', desc:'Powerful timpani drums for booms, rolls, and dramatic impact.' },
  { id:'choirPad', name:'Choir Pad', emoji:'🎙️', type:'Cinematic', color:'#93c5fd', desc:'Ethereal choir voices for epic and emotional atmospheres.' },
  { id:'ambientDrone', name:'Ambient Drone', emoji:'🌌', type:'Cinematic', color:'#67e8f9', desc:'Deep evolving drone for tension, space, and ambient backgrounds.' },
  { id:'doubleBass', name:'Double Bass', emoji:'🎻', type:'Strings', color:'#a78bfa', desc:'Deep orchestral double bass — bowed or plucked low foundation.' },
  { id:'celesta', name:'Celesta', emoji:'🔔', type:'Keys', color:'#fde68a', desc:'Magical bell-like celesta for dreamy, whimsical film moments.' },
  { id:'veena', name:'Veena', emoji:'🪕', type:'Strings', color:'#f59e0b', desc:'A classical Indian veena with buzzing strings and graceful bends.' },
  { id:'dholak', name:'Dholak', emoji:'🥁', type:'Percussion', color:'#fb7185', desc:'A two-headed folk drum with punchy bass and sharp treble slaps.' },
  { id:'cajon', name:'Cajon', emoji:'🪵', type:'Percussion', color:'#d97706', desc:'A box drum with deep thumps, snappy slaps, and warm tones.' },
  { id:'shaker', name:'Shaker', emoji:'🫙', type:'Percussion', color:'#fde68a', desc:'A crisp shaker for grooves — short, long, soft, and rolling shakes.' },
  { id:'cowbell', name:'Cowbell', emoji:'🛎️', type:'Percussion', color:'#fbbf24', desc:'A bright metallic cowbell — classic groove accent.' },
  { id:'synthBass', name:'808 Bass', emoji:'🔊', type:'Synth', color:'#818cf8', desc:'A deep 808-style sub bass with punchy attack.' },
  { id:'glockenspiel', name:'Glockenspiel', emoji:'✨', type:'Mallet', color:'#bae6fd', desc:'A sparkling metal glockenspiel with bright bell tones.' },
  { id:'koto', name:'Koto', emoji:'🎋', type:'Strings', color:'#f9a8d4', desc:'A Japanese koto with delicate plucked strings and bends.' },
  { id:'bagpipe', name:'Bagpipe', emoji:'🎶', type:'Wind', color:'#86efac', desc:'A bold bagpipe with a steady drone and piercing chanter.' },
  { id:'musicBox', name:'Music Box', emoji:'🎁', type:'Bell', color:'#f0abfc', desc:'A twinkling music box with delicate bell-like tines.' },
  {
    id: 'kalimba', name: 'Kalimba', emoji: '🎶', type: 'Thumb Piano', color: '#a3e635',
    desc: 'A warm thumb piano with bell-like metal tines — soothing, plucky melodies.',
  },
  {
    id: 'handpan', name: 'Handpan', emoji: '🥏', type: 'Steel Drum', color: '#67e8f9',
    desc: 'A meditative handpan with soft steel resonance and shimmering overtones.',
  },
  {
    id: 'drummachine', name: 'Drum Machine', emoji: '🎛️', type: 'Sequencer', color: '#fb7185',
    desc: 'A 16-step drum sequencer — program beats, set BPM, and loop your groove.',
  },
  {
    id: 'dj', name: 'DJ Decks', emoji: '🎧', type: 'DJ', color: '#a78bfa',
    desc: 'Two live decks with crossfader, tempo, EQ and scratching — load your own tracks or demo loops and mix like a DJ.',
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

const BONGO_PADS = [
  { id: 'high', label: 'High', hint: 'Open', key: 'a', color: '#fda4af' },
  { id: 'low', label: 'Low', hint: 'Open', key: 's', color: '#fb7185' },
  { id: 'high-slap', label: 'Hi Slap', hint: 'Slap', key: 'd', color: '#fdba74' },
  { id: 'low-slap', label: 'Lo Slap', hint: 'Slap', key: 'f', color: '#fb923c' },
  { id: 'highMute', label: 'Hi Mute', hint: 'Mute', key: 'g', color: '#fcd34d' },
  { id: 'lowMute', label: 'Lo Mute', hint: 'Mute', key: 'h', color: '#fde68a' },
  { id: 'roll', label: 'Roll', hint: 'Roll', key: 'j', color: '#c4b5fd' },
  { id: 'pair', label: 'Pair', hint: 'Both', key: 'k', color: '#93c5fd' },
];
const BONGO_KEY_MAP = Object.fromEntries(BONGO_PADS.map(p => [p.key, p]));

const DHOLAK_PADS = [
  { id: 'ge', label: 'Ge', hint: 'Bass', key: 'a', color: '#f87171' },
  { id: 'ka', label: 'Ka', hint: 'Mute', key: 's', color: '#fb923c' },
  { id: 'ta', label: 'Ta', hint: 'Slap', key: 'd', color: '#fbbf24' },
  { id: 'na', label: 'Na', hint: 'Sharp', key: 'f', color: '#a3e635' },
  { id: 'dhin', label: 'Dhin', hint: 'Both', key: 'g', color: '#34d399' },
  { id: 'dhun', label: 'Dhun', hint: 'Bass', key: 'h', color: '#38bdf8' },
  { id: 'tin', label: 'Tin', hint: 'Ring', key: 'j', color: '#a78bfa' },
  { id: 'tak', label: 'Tak', hint: 'Snap', key: 'k', color: '#f472b6' },
];
const DHOLAK_KEY_MAP = Object.fromEntries(DHOLAK_PADS.map(p => [p.key, p]));
const CAJON_PADS = [
  { id: 'bass', label: 'Bass', hint: 'Thump', key: 'a', color: '#f87171' },
  { id: 'tone', label: 'Tone', hint: 'Edge', key: 's', color: '#fb923c' },
  { id: 'slap', label: 'Slap', hint: 'Snap', key: 'd', color: '#fbbf24' },
  { id: 'touch', label: 'Touch', hint: 'Light', key: 'f', color: '#a3e635' },
  { id: 'ghost', label: 'Ghost', hint: 'Soft', key: 'g', color: '#34d399' },
  { id: 'rim', label: 'Rim', hint: 'Click', key: 'h', color: '#38bdf8' },
  { id: 'brush', label: 'Brush', hint: 'Sweep', key: 'j', color: '#a78bfa' },
  { id: 'roll', label: 'Roll', hint: 'Roll', key: 'k', color: '#f472b6' },
];
const CAJON_KEY_MAP = Object.fromEntries(CAJON_PADS.map(p => [p.key, p]));
const SHAKER_PADS = [
  { id: 'shake', label: 'Shake', hint: 'Main', key: 'a', color: '#fde68a' },
  { id: 'short', label: 'Short', hint: 'Quick', key: 's', color: '#fcd34d' },
  { id: 'long', label: 'Long', hint: 'Sustain', key: 'd', color: '#fbbf24' },
  { id: 'soft', label: 'Soft', hint: 'Light', key: 'f', color: '#a3e635' },
  { id: 'hard', label: 'Hard', hint: 'Accent', key: 'g', color: '#4ade80' },
  { id: 'roll', label: 'Roll', hint: 'Roll', key: 'h', color: '#38bdf8' },
  { id: 'stop', label: 'Stop', hint: 'Choke', key: 'j', color: '#a78bfa' },
  { id: 'double', label: 'Double', hint: 'Two', key: 'k', color: '#f472b6' },
];
const SHAKER_KEY_MAP = Object.fromEntries(SHAKER_PADS.map(p => [p.key, p]));
const COWBELL_PADS = [
  { id: 'hit', label: 'Hit', hint: 'Main', key: 'a', color: '#fbbf24' },
  { id: 'low', label: 'Low', hint: 'Deep', key: 's', color: '#fb923c' },
  { id: 'high', label: 'High', hint: 'Bright', key: 'd', color: '#fde047' },
  { id: 'mute', label: 'Mute', hint: 'Choke', key: 'f', color: '#a3e635' },
  { id: 'tip', label: 'Tip', hint: 'Edge', key: 'g', color: '#38bdf8' },
  { id: 'bell', label: 'Bell', hint: 'Ring', key: 'h', color: '#a78bfa' },
  { id: 'double', label: 'Double', hint: 'Two', key: 'j', color: '#f472b6' },
  { id: 'roll', label: 'Roll', hint: 'Roll', key: 'k', color: '#fb7185' },
];
const COWBELL_KEY_MAP = Object.fromEntries(COWBELL_PADS.map(p => [p.key, p]));
const TIMPANI_PADS = [
  { id:'low', label:'Low', hint:'Boom', key:'a', color:'#f87171' },
  { id:'mid', label:'Mid', hint:'Hit', key:'s', color:'#fb7185' },
  { id:'high', label:'High', hint:'Tight', key:'d', color:'#fbbf24' },
  { id:'soft', label:'Soft', hint:'Gentle', key:'f', color:'#a3e635' },
  { id:'hard', label:'Hard', hint:'Impact', key:'g', color:'#f97316' },
  { id:'roll', label:'Roll', hint:'Roll', key:'h', color:'#c4b5fd' },
  { id:'muted', label:'Muted', hint:'Damp', key:'j', color:'#94a3b8' },
  { id:'swell', label:'Swell', hint:'Crescendo', key:'k', color:'#38bdf8' },
];
const TIMPANI_KEY_MAP = Object.fromEntries(TIMPANI_PADS.map(p => [p.key, p]));

const TABLA_PADS = [
  { id: 'dha', label: 'Dha', hint: 'Both', key: 'a', color: '#fb7185', drums: 'both' },
  { id: 'dhin', label: 'Dhin', hint: 'Open', key: 's', color: '#f472b6', drums: 'both' },
  { id: 'na', label: 'Na', hint: 'Rim', key: 'd', color: '#fb923c', drums: 'dayan' },
  { id: 'tin', label: 'Tin', hint: 'Ring', key: 'f', color: '#facc15', drums: 'dayan' },
  { id: 'ta', label: 'Ta', hint: 'Sharp', key: 'g', color: '#a3e635', drums: 'dayan' },
  { id: 'ge', label: 'Ge', hint: 'Bass', key: 'h', color: '#34d399', drums: 'bayan' },
  { id: 'ke', label: 'Ke', hint: 'Muted', key: 'j', color: '#38bdf8', drums: 'bayan' },
  { id: 'tirakita', label: 'Tirakita', hint: 'Roll', key: 'k', color: '#c084fc', drums: 'roll' },
];

const BASS_NOTES = [
  { key: 'a', note: 'A', octave: '1', midi: 33 },
  { key: 's', note: 'C', octave: '2', midi: 36 },
  { key: 'd', note: 'D', octave: '2', midi: 38 },
  { key: 'f', note: 'E', octave: '2', midi: 40 },
  { key: 'g', note: 'G', octave: '2', midi: 43 },
  { key: 'h', note: 'A', octave: '2', midi: 45 },
  { key: 'j', note: 'C', octave: '3', midi: 48 },
  { key: 'k', note: 'D', octave: '3', midi: 50 },
];

const SAX_NOTES = [
  { key: 'a', note: 'C', midi: 60 },
  { key: 's', note: 'D', midi: 62 },
  { key: 'd', note: 'E', midi: 64 },
  { key: 'f', note: 'F', midi: 65 },
  { key: 'g', note: 'G', midi: 67 },
  { key: 'h', note: 'A', midi: 69 },
  { key: 'j', note: 'B', midi: 71 },
  { key: 'k', note: 'C', midi: 72 },
];

const TRUMPET_NOTES = [
  { key: 'a', note: 'C', midi: 60 },
  { key: 's', note: 'D', midi: 62 },
  { key: 'd', note: 'E', midi: 64 },
  { key: 'f', note: 'F', midi: 65 },
  { key: 'g', note: 'G', midi: 67 },
  { key: 'h', note: 'A', midi: 69 },
  { key: 'j', note: 'B', midi: 71 },
  { key: 'k', note: 'C', midi: 72 },
];

const HARMONIUM_NOTES = [
  { key: 'a', note: 'C', sargam: 'Sa', midi: 60 },
  { key: 's', note: 'D', sargam: 'Re', midi: 62 },
  { key: 'd', note: 'E', sargam: 'Ga', midi: 64 },
  { key: 'f', note: 'F', sargam: 'Ma', midi: 65 },
  { key: 'g', note: 'G', sargam: 'Pa', midi: 67 },
  { key: 'h', note: 'A', sargam: 'Dha', midi: 69 },
  { key: 'j', note: 'B', sargam: 'Ni', midi: 71 },
  { key: 'k', note: 'C', sargam: "Sa'", midi: 72 },
];

const WORLD_NOTES = SAX_NOTES;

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
  tabla: {
    touch: 'Tap a bol pad to play a tabla stroke on the twin hand drums.',
    steps: [
      'Tap the eight bol pads to play the bayan (bass drum) and dayan (treble drum).',
      'Press A S D F G H J K to play Dha, Dhin, Na, Tin, Ta, Ge, Ke, Tirakita.',
      'Dha and Dhin hit both drums, Na/Tin/Ta are bright dayan strokes, Ge/Ke are deep bayan bass sounds, and Tirakita is a quick roll.',
    ],
    keys: [
      { key: 'A', label: 'Dha' }, { key: 'S', label: 'Dhin' }, { key: 'D', label: 'Na' },
      { key: 'F', label: 'Tin' }, { key: 'G', label: 'Ta' }, { key: 'H', label: 'Ge' },
      { key: 'J', label: 'Ke' }, { key: 'K', label: 'Tirakita' },
    ],
    tip: 'Start with a classic Dha Ge Na Tin loop, then throw in Tirakita as a flashy fill. Record it and layer a harmonium melody on top!',
  },
  bass: {
    touch: 'Tap a fret on the bass neck to thump out a low groove.',
    steps: [
      'Tap any fret along the bass neck to play a deep, growling bass note.',
      'Press A S D F G H J K to play A C D E G A C D across two octaves.',
      'Each note has a fat fingerstyle pluck and a short filter sweep — sit low and steady to anchor the whole mix.',
    ],
    keys: [
      { key: 'A', label: 'A1' }, { key: 'S', label: 'C2' }, { key: 'D', label: 'D2' }, { key: 'F', label: 'E2' },
      { key: 'G', label: 'G2' }, { key: 'H', label: 'A2' }, { key: 'J', label: 'C3' }, { key: 'K', label: 'D3' },
    ],
    tip: 'Play a simple pulse on A1 and E2, record it, then add drums and saxophone on top — instant band!',
  },
  sax: {
    touch: 'Tap a pearl key on the golden saxophone to blow a smoky note.',
    steps: [
      'Tap any pearl key to play a jazzy saxophone note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Every note scoops up into pitch with a breathy growl and lazy vibrato — try slow, expressive phrases.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' },
      { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' },
      { key: 'J', label: 'B' }, { key: 'K', label: 'C' },
    ],
    tip: 'Record a smooth sax melody over a bass line or drums — the growl and vibrato make it feel like a live jazz solo.',
  },
  trumpet: {
    touch: 'Tap a golden note plate on the trumpet to blast a bright call.',
    steps: [
      'Tap any of the eight note plates on the trumpet to play a brassy hit.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note snaps open with a bright brass "blat" and settles into a golden tone — perfect for fanfares.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' },
      { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' },
      { key: 'J', label: 'B' }, { key: 'K', label: 'C' },
    ],
    tip: 'Play short staccato notes for a fanfare like C C G G A A G, record it, then add drums underneath!',
  },
  harmonium: {
    touch: 'Tap a wooden harmonium key to pump out a warm devotional note.',
    steps: [
      'Tap any key on the harmonium to play a warm, reedy note with a built-in Sa drone.',
      "Press A S D F G H J K for Sa Re Ga Ma Pa Dha Ni Sa' (C D E F G A B C).",
      'Each note swells in with a gentle bellows shimmer and a tanpura-like drone underneath — hold long notes for bhajan bliss.',
    ],
    keys: [
      { key: 'A', label: 'Sa (C)' }, { key: 'S', label: 'Re (D)' }, { key: 'D', label: 'Ga (E)' },
      { key: 'F', label: 'Ma (F)' }, { key: 'G', label: 'Pa (G)' }, { key: 'H', label: 'Dha (A)' },
      { key: 'J', label: 'Ni (B)' }, { key: 'K', label: "Sa' (C)" },
    ],
    tip: 'Record a slow Sa Re Ga melody and layer Tabla on top for a classic bhajan or ghazal vibe.',
  },
  ukulele: {
    touch: 'Tap any of the eight note pads to play a note on the Ukulele.',
    steps: [
      'Tap any of the eight note pads on the Ukulele to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Ukulele melody and layer other instruments for a full mix.',
  },
  cello: {
    touch: 'Tap any of the eight note pads to play a note on the Cello.',
    steps: [
      'Tap any of the eight note pads on the Cello to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Cello melody and layer other instruments for a full mix.',
  },
  harmonica: {
    touch: 'Tap any of the eight note pads to play a note on the Harmonica.',
    steps: [
      'Tap any of the eight note pads on the Harmonica to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Harmonica melody and layer other instruments for a full mix.',
  },
  panflute: {
    touch: 'Tap any of the eight note pads to play a note on the Pan Flute.',
    steps: [
      'Tap any of the eight note pads on the Pan Flute to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Pan Flute melody and layer other instruments for a full mix.',
  },
  accordion: {
    touch: 'Tap any of the eight note pads to play a note on the Accordion.',
    steps: [
      'Tap any of the eight note pads on the Accordion to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Accordion melody and layer other instruments for a full mix.',
  },
  steelpan: {
    touch: 'Tap any of the eight note pads to play a note on the Steel Pan.',
    steps: [
      'Tap any of the eight note pads on the Steel Pan to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Steel Pan melody and layer other instruments for a full mix.',
  },
  clarinet: {
    touch: 'Tap any of the eight note pads to play a note on the Clarinet.',
    steps: [
      'Tap any of the eight note pads on the Clarinet to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Clarinet melody and layer other instruments for a full mix.',
  },
  harp: {
    touch: 'Tap any of the eight note pads to play a note on the Harp.',
    steps: [
      'Tap any of the eight note pads on the Harp to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Harp melody and layer other instruments for a full mix.',
  },
  banjo: {
    touch: 'Tap any of the eight note pads to play a note on the Banjo.',
    steps: [
      'Tap any of the eight note pads on the Banjo to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Banjo melody and layer other instruments for a full mix.',
  },
  mandolin: {
    touch: 'Tap any of the eight note pads to play a note on the Mandolin.',
    steps: [
      'Tap any of the eight note pads on the Mandolin to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Each note has its own timbre — record a melody and layer other instruments for a full mix.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a Mandolin melody and layer other instruments for a full mix.',
  },
  marimba: {
    touch: 'Tap a wooden bar to strike a warm marimba note.',
    steps: [
      'Tap any bar on the marimba to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Use harder mallet feel for bright attack, softer for warm tones.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Play rolling patterns and layer with drums for a catchy groove.',
  },
  electricGuitar: {
    touch: 'Tap a note to rip a crunchy electric guitar tone.',
    steps: [
      'Tap any pad to play a distorted electric guitar note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Turn up Drive for heavier rock crunch; lower it for cleaner leads.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Record a power-chord riff, then layer a drum beat for a rock track.',
  },
  pipeOrgan: {
    touch: 'Tap a key to swell a grand pipe organ note.',
    steps: [
      'Tap any key to play a rich pipe organ note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Hold notes and layer chords for a big cathedral sound.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Try slow chords (C-E-G, F-A-C) with high reverb for an epic feel.',
  },
  ocarina: {
    touch: 'Tap a note to play a sweet, airy ocarina melody.',
    steps: [
      'Tap any pad to play a gentle ocarina note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Play slowly with vibrato for an expressive, song-like melody.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Play a simple folk melody and add reverb for a magical vibe.',
  },
  bongo: {
    touch: 'Tap a bongo pad to play high/low tones, slaps, and rolls.',
    steps: [
      'Tap the pads to play bongo hits (high, low, slap, mute, roll).',
      'Press A S D F G H J K for different bongo articulations.',
      'Mix open tones and slaps to build a lively rhythm.',
    ],
    keys: [
      { key: 'A', label: 'High' }, { key: 'S', label: 'Low' }, { key: 'D', label: 'Hi Slap' }, { key: 'F', label: 'Lo Slap' },
      { key: 'G', label: 'Hi Mute' }, { key: 'H', label: 'Lo Mute' }, { key: 'J', label: 'Roll' }, { key: 'K', label: 'Pair' }
    ],
    tip: 'Alternate high/low (A S A S) and throw in a slap (D) for a classic bongo groove.',
  },
  stringsPad: { touch:'Tap to swell a lush cinematic string pad.', steps:['Tap pads to play sustained string notes.','Press A S D F G H J K to play C D E F G A B C.','Use slow Attack for emotional swells; layer chords for a full score.'], keys:[{key:'A',label:'C'},{key:'S',label:'D'},{key:'D',label:'E'},{key:'F',label:'F'},{key:'G',label:'G'},{key:'H',label:'A'},{key:'J',label:'B'},{key:'K',label:'C'}], tip:'Record slow chord changes (C-G-A-F) for an instant movie backdrop.' },
  pizzicato: { touch:'Tap for short plucked string notes.', steps:['Tap pads to pluck pizzicato notes.','Press A S D F G H J K to play C D E F G A B C.','Use short repeating patterns for tension or playful scenes.'], keys:[{key:'A',label:'C'},{key:'S',label:'D'},{key:'D',label:'E'},{key:'F',label:'F'},{key:'G',label:'G'},{key:'H',label:'A'},{key:'J',label:'B'},{key:'K',label:'C'}], tip:'Alternate notes quickly for a suspense/mystery pulse.' },
  frenchHorn: { touch:'Tap to play a warm cinematic French horn note.', steps:['Tap pads to play horn notes.','Press A S D F G H J K to play C D E F G A B C.','Use long notes for heroic or emotional themes.'], keys:[{key:'A',label:'C'},{key:'S',label:'D'},{key:'D',label:'E'},{key:'F',label:'F'},{key:'G',label:'G'},{key:'H',label:'A'},{key:'J',label:'B'},{key:'K',label:'C'}], tip:'Pair with Strings Pad for a classic film-score sound.' },
  timpani: { touch:'Tap pads for timpani hits, rolls, and swells.', steps:['Tap pads for low/mid/high hits, rolls, and swells.','Press A S D F G H J K for different timpani articulations.','Use rolls/swell to build dramatic tension.'], keys:[{key:'A',label:'Low'},{key:'S',label:'Mid'},{key:'D',label:'High'},{key:'F',label:'Soft'},{key:'G',label:'Hard'},{key:'H',label:'Roll'},{key:'J',label:'Muted'},{key:'K',label:'Swell'}], tip:'A timpani roll into a hard hit is perfect for dramatic reveals.' },
  choirPad: { touch:'Tap to swell an ethereal choir pad.', steps:['Tap pads to play choir notes.','Press A S D F G H J K to play C D E F G A B C.','Slow attack + high reverb = instant epic atmosphere.'], keys:[{key:'A',label:'C'},{key:'S',label:'D'},{key:'D',label:'E'},{key:'F',label:'F'},{key:'G',label:'G'},{key:'H',label:'A'},{key:'J',label:'B'},{key:'K',label:'C'}], tip:'Layer with Strings Pad for emotional movie scenes.' },
  ambientDrone: { touch:'Tap to start a deep evolving ambient drone.', steps:['Tap pads to trigger drone notes.','Press A S D F G H J K to play C D E F G A B C.','Let drones overlap for a dark/spacey background.'], keys:[{key:'A',label:'C'},{key:'S',label:'D'},{key:'D',label:'E'},{key:'F',label:'F'},{key:'G',label:'G'},{key:'H',label:'A'},{key:'J',label:'B'},{key:'K',label:'C'}], tip:'Use low notes with high reverb for tension or sci-fi ambience.' },
  doubleBass: { touch:'Tap to play deep double bass notes.', steps:['Tap pads to play bass notes.','Press A S D F G H J K to play C D E F G A B C.','Use Bow/Pluck control for bowed sustain or plucked pulse.'], keys:[{key:'A',label:'C'},{key:'S',label:'D'},{key:'D',label:'E'},{key:'F',label:'F'},{key:'G',label:'G'},{key:'H',label:'A'},{key:'J',label:'B'},{key:'K',label:'C'}], tip:'Plucked double bass adds suspense; bowed adds drama.' },
  celesta: { touch:'Tap to play magical celesta bell notes.', steps:['Tap pads to play celesta notes.','Press A S D F G H J K to play C D E F G A B C.','Great for magical, dreamy, or fantasy moments.'], keys:[{key:'A',label:'C'},{key:'S',label:'D'},{key:'D',label:'E'},{key:'F',label:'F'},{key:'G',label:'G'},{key:'H',label:'A'},{key:'J',label:'B'},{key:'K',label:'C'}], tip:'Play simple arpeggios over a pad for a fairy-tale feel.' },
  veena: {
    touch: 'Tap a note to play a graceful veena string.',
    steps: [
      'Tap any pad to pluck a veena note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Use bend and buzz controls for expressive Indian classical phrasing.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Try slow gamaka-like phrases and record with tabla for a classical vibe.',
  },
  dholak: {
    touch: 'Tap pads for bass, slap, and snap sounds on the dholak.',
    steps: ['Tap pads to play dholak bols (Ge, Ka, Ta, Na, Dhin...).', 'Press A S D F G H J K for different hits.', 'Mix bass (Ge) and slaps (Ta/Na) for folk rhythms.'],
    keys: [{ key: 'A', label: 'Ge' }, { key: 'S', label: 'Ka' }, { key: 'D', label: 'Ta' }, { key: 'F', label: 'Na' }, { key: 'G', label: 'Dhin' }, { key: 'H', label: 'Dhun' }, { key: 'J', label: 'Tin' }, { key: 'K', label: 'Tak' }],
    tip: 'Try Ge Ta Na Tin for a simple folk groove.',
  },
  cajon: {
    touch: 'Tap pads for bass thumps, tones, and snappy slaps.',
    steps: ['Tap pads to play cajon hits (bass, tone, slap, ghost...).', 'Press A S D F G H J K for different articulations.', 'Combine bass and slap for acoustic grooves.'],
    keys: [{ key: 'A', label: 'Bass' }, { key: 'S', label: 'Tone' }, { key: 'D', label: 'Slap' }, { key: 'F', label: 'Touch' }, { key: 'G', label: 'Ghost' }, { key: 'H', label: 'Rim' }, { key: 'J', label: 'Brush' }, { key: 'K', label: 'Roll' }],
    tip: 'Bass on 1 & 3, slap on 2 & 4 — instant acoustic beat.',
  },
  shaker: {
    touch: 'Tap pads for short, long, soft, and rolling shakes.',
    steps: ['Tap pads to trigger shaker sounds.', 'Press A S D F G H J K for different shake styles.', 'Use rolls and doubles to add groove.'],
    keys: [{ key: 'A', label: 'Shake' }, { key: 'S', label: 'Short' }, { key: 'D', label: 'Long' }, { key: 'F', label: 'Soft' }, { key: 'G', label: 'Hard' }, { key: 'H', label: 'Roll' }, { key: 'J', label: 'Stop' }, { key: 'K', label: 'Double' }],
    tip: 'Layer a steady shake over drums for instant energy.',
  },
  cowbell: {
    touch: 'Tap pads for bright cowbell hits and rolls.',
    steps: ['Tap pads to play cowbell hits.', 'Press A S D F G H J K for different cowbell sounds.', 'Use mute/tip for rhythmic accents.'],
    keys: [{ key: 'A', label: 'Hit' }, { key: 'S', label: 'Low' }, { key: 'D', label: 'High' }, { key: 'F', label: 'Mute' }, { key: 'G', label: 'Tip' }, { key: 'H', label: 'Bell' }, { key: 'J', label: 'Double' }, { key: 'K', label: 'Roll' }],
    tip: 'A simple cowbell pattern can drive a whole groove.',
  },
  synthBass: {
    touch: 'Tap pads to play deep 808-style bass notes.',
    steps: ['Tap pads to play bass notes.', 'Press A S D F G H J K to play C D E F G A B C (low).', 'Turn up Sub for chest-rattling low end.'],
    keys: [{ key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }],
    tip: 'Record a simple bass line under your drum machine beat.',
  },
  glockenspiel: {
    touch: 'Tap bars to play bright, sparkling bell notes.',
    steps: ['Tap bars to play glockenspiel notes.', 'Press A S D F G H J K to play C D E F G A B C.', 'Let notes ring for a magical shimmer.'],
    keys: [{ key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }],
    tip: 'Great for bright melodies over soft chords.',
  },
  koto: {
    touch: 'Tap strings to pluck delicate koto notes.',
    steps: ['Tap to pluck koto notes.', 'Press A S D F G H J K to play C D E F G A B C.', 'Use bend for expressive phrasing.'],
    keys: [{ key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }],
    tip: 'Slow pentatonic-style melodies sound beautiful on koto.',
  },
  bagpipe: {
    touch: 'Tap to play bagpipe chanter notes over a drone.',
    steps: ['Tap pads to play chanter notes.', 'Press A S D F G H J K to play C D E F G A B C.', 'The drone hums underneath for that classic bagpipe sound.'],
    keys: [{ key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }],
    tip: 'Hold a steady melody and let the drone do the magic.',
  },
  musicBox: {
    touch: 'Tap to play twinkling music-box notes.',
    steps: ['Tap pads to play music-box notes.', 'Press A S D F G H J K to play C D E F G A B C.', 'Slow melodies sound especially magical.'],
    keys: [{ key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }],
    tip: 'Try a simple lullaby melody and add reverb.',
  },
  kalimba: {
    touch: 'Tap a metal tine to pluck a warm, bell-like kalimba note.',
    steps: [
      'Tap any tine on the kalimba to pluck a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Let notes ring into each other for a soothing, flowing melody.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Try slow repeating patterns (C E G E) and record a second layer on top for a dreamy loop.',
  },
  handpan: {
    touch: 'Tap a tone field to play a soft, resonant handpan note.',
    steps: [
      'Tap any tone field on the handpan to play a note.',
      'Press A S D F G H J K to play C D E F G A B C.',
      'Notes have a long, meditative ring — play slowly and let them overlap.',
    ],
    keys: [
      { key: 'A', label: 'C' }, { key: 'S', label: 'D' }, { key: 'D', label: 'E' }, { key: 'F', label: 'F' }, { key: 'G', label: 'G' }, { key: 'H', label: 'A' }, { key: 'J', label: 'B' }, { key: 'K', label: 'C' }
    ],
    tip: 'Use gentle, spaced notes with reverb up for a calming meditation groove.',
  },
  drummachine: {
    touch: 'Tap steps in the grid to program a beat, then press Play.',
    steps: [
      'Tap cells in the 16-step grid to turn drum hits on/off (Kick, Snare, Hi-Hat, Clap).',
      'Press Play to loop the pattern. Adjust BPM and Swing to change the feel.',
      'Use Presets for a quick starting beat, then tweak the steps to make it yours.',
    ],
    keys: [
      { key: 'Space', label: 'Play/Stop (when focused)' }, { key: 'Tap', label: 'Toggle steps' }
    ],
    tip: 'Start with a Kick on 1/5/9/13 and Snare on 5/13, then add Hi-Hats — classic groove!',
  },
  dj: {
    touch: 'Load a track or demo loop on each deck, then mix with the crossfader.',
    steps: [
      'Load an audio file (MP3/WAV etc.) or tap “Demo Loop” on Deck A and Deck B.',
      'Press Play on each deck. Drag the platter to scratch/seek, use Tempo to speed up or slow down.',
      'Move the crossfader to blend between decks, tweak Bass/Treble EQ, and use REC to record your live DJ mix.',
    ],
    keys: [
      { key: 'Space', label: 'Play/Pause (selected deck)' }, { key: 'Mouse/Touch', label: 'Scratch platter' },
    ],
    tip: 'Load one of your Music Room mixes on Deck A and a demo loop on Deck B, then crossfade for an instant DJ mashup.',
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
const TABLA_KEY_MAP = Object.fromEntries(TABLA_PADS.map(p => [p.key, p]));
const BASS_KEY_MAP = Object.fromEntries(BASS_NOTES.map(n => [n.key, n]));
const SAX_KEY_MAP = Object.fromEntries(SAX_NOTES.map(n => [n.key, n]));
const TRUMPET_KEY_MAP = Object.fromEntries(TRUMPET_NOTES.map(n => [n.key, n]));
const HARMONIUM_KEY_MAP = Object.fromEntries(HARMONIUM_NOTES.map(n => [n.key, n]));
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

function Tabla({ onPlay }) {
  const [active, flash] = useFlash(240);
  const [lastBol, setLastBol] = useState('Dha');
  const trigger = useCallback((p) => {
    onPlay('tabla', 'drum', p.id);
    flash(p.id);
    setLastBol(p.label);
  }, [onPlay, flash]);
  useKeyMap(TABLA_KEY_MAP, trigger);
  const activePads = TABLA_PADS.filter(p => active.has(p.id));
  const dayanActive = activePads.some(p => p.drums === 'dayan' || p.drums === 'both' || p.drums === 'roll');
  const bayanActive = activePads.some(p => p.drums === 'bayan' || p.drums === 'both');
  const lit = activePads.length > 0;

  return (
    <div className="tabla-wrap">
      <div className="tabla-scene">
        <div className="tabla-drums" aria-hidden="true">
          <div className={`tabla-drum bayan ${bayanActive ? 'active' : ''}`}>
            <span className="tabla-drum-head">
              <span className="tabla-syahi" />
            </span>
            <span className="tabla-drum-base" />
            <span className="tabla-drum-label">BAYAN</span>
          </div>
          <div className={`tabla-drum dayan ${dayanActive ? 'active' : ''}`}>
            <span className="tabla-drum-head">
              <span className="tabla-syahi" />
            </span>
            <span className="tabla-drum-base" />
            <span className="tabla-drum-label">DAYAN</span>
          </div>
        </div>
        <div className={`tabla-readout ${lit ? 'active' : ''}`} aria-hidden="true">
          <small>NOW PLAYING</small>
          <strong>{lastBol}</strong>
          <span>तबला · TABLA</span>
        </div>
      </div>
      <div className="tabla-pads" role="group" aria-label="Tabla bols">
        {TABLA_PADS.map(p => (
          <button
            key={p.id}
            type="button"
            className={`tabla-pad ${active.has(p.id) ? 'active' : ''}`}
            style={{ '--pad-color': p.color }}
            {...pressHandlers(() => trigger(p))}
            aria-label={`${p.label} tabla bol`}
          >
            <span className="tabla-pad-label">{p.label}</span>
            <span className="tabla-pad-hint">{p.hint}</span>
            <span className="tabla-pad-key">{p.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function BassGuitar({ onPlay }) {
  const [active, flash] = useFlash(280);
  const [lastNote, setLastNote] = useState('A1');
  const trigger = useCallback((n) => {
    onPlay('bass', 'note', n.midi);
    flash(n.key);
    setLastNote(`${n.note}${n.octave}`);
  }, [onPlay, flash]);
  useKeyMap(BASS_KEY_MAP, trigger);
  const lit = active.size > 0;

  return (
    <div className="bass-wrap">
      <div className={`bass-body ${lit ? 'active' : ''}`} aria-hidden="true">
        <div className="bass-strings">
          <span /><span /><span /><span />
        </div>
        <div className="bass-pickups">
          <span /><span /><span />
        </div>
        <div className="bass-bridge" />
        <div className="bass-readout">
          <small>BASS GUITAR</small>
          <strong>{lastNote}</strong>
          <span>LOW END</span>
        </div>
      </div>
      <div className="bass-neck">
        <div className="bass-neck-strings" aria-hidden="true">
          <span /><span /><span /><span />
        </div>
        <div className="bass-frets" role="group" aria-label="Bass guitar frets">
          {BASS_NOTES.map(n => (
            <button
              key={n.key}
              type="button"
              className={`bass-fret ${active.has(n.key) ? 'active' : ''}`}
              {...pressHandlers(() => trigger(n))}
              aria-label={`${n.note}${n.octave} bass note`}
            >
              <span className="bass-fret-note">{n.note}<small>{n.octave}</small></span>
              <span className="bass-fret-key">{n.key.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Saxophone({ onPlay }) {
  const [active, flash] = useFlash(300);
  const [lastNote, setLastNote] = useState('C');
  const trigger = useCallback((n) => {
    onPlay('sax', 'note', n.midi);
    flash(n.key);
    setLastNote(n.note);
  }, [onPlay, flash]);
  useKeyMap(SAX_KEY_MAP, trigger);
  const lit = active.size > 0;

  return (
    <div className="sax-wrap">
      <div className={`sax-stage ${lit ? 'active' : ''}`} aria-hidden="true">
        <div className="sax-body">
          <span className="sax-mouthpiece" />
          <span className="sax-neck" />
          <span className="sax-shine" />
          <div className="sax-rod">
            <span /><span /><span /><span />
          </div>
          <div className="sax-bell">
            <span className="sax-bell-glow" />
          </div>
        </div>
        <div className="sax-readout">
          <small>SAXOPHONE</small>
          <strong>{lastNote}</strong>
          <span>JAZZ · SOUL</span>
        </div>
      </div>
      <div className="sax-keys" role="group" aria-label="Saxophone notes">
        {SAX_NOTES.map(n => (
          <button
            key={n.key}
            type="button"
            className={`sax-key ${active.has(n.key) ? 'active' : ''}`}
            {...pressHandlers(() => trigger(n))}
            aria-label={`${n.note} saxophone note`}
          >
            <span className="sax-key-note">{n.note}</span>
            <span className="sax-key-hint">{n.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Trumpet({ onPlay }) {
  const [active, flash] = useFlash(280);
  const [lastNote, setLastNote] = useState('C');
  const trigger = useCallback((n) => {
    onPlay('trumpet', 'note', n.midi);
    flash(n.key);
    setLastNote(n.note);
  }, [onPlay, flash]);
  useKeyMap(TRUMPET_KEY_MAP, trigger);
  const lit = active.size > 0;

  return (
    <div className="trumpet-wrap">
      <div className={`trumpet-stage ${lit ? 'active' : ''}`} aria-hidden="true">
        <div className="trumpet-bell">
          <span className="trumpet-bell-glow" />
        </div>
        <div className="trumpet-tube" />
        <div className="trumpet-loops">
          <span className="trumpet-loop" />
          <span className="trumpet-loop second" />
        </div>
        <div className="trumpet-valves">
          <span /><span /><span />
        </div>
        <div className="trumpet-readout">
          <small>TRUMPET</small>
          <strong>{lastNote}</strong>
          <span>BRASS · FANFARE</span>
        </div>
      </div>
      <div className="trumpet-notes" role="group" aria-label="Trumpet notes">
        {TRUMPET_NOTES.map(n => (
          <button
            key={n.key}
            type="button"
            className={`trumpet-note ${active.has(n.key) ? 'active' : ''}`}
            {...pressHandlers(() => trigger(n))}
            aria-label={`${n.note} trumpet note`}
          >
            <span className="trumpet-note-name">{n.note}</span>
            <span className="trumpet-note-key">{n.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Harmonium({ onPlay }) {
  const [active, flash] = useFlash(320);
  const [lastSargam, setLastSargam] = useState('Sa');
  const trigger = useCallback((n) => {
    onPlay('harmonium', 'note', n.midi);
    flash(n.key);
    setLastSargam(n.sargam);
  }, [onPlay, flash]);
  useKeyMap(HARMONIUM_KEY_MAP, trigger);
  const lit = active.size > 0;

  return (
    <div className="harmonium-wrap">
      <div className={`harmonium-top ${lit ? 'active' : ''}`} aria-hidden="true">
        <div className="harmonium-bellows">
          <span /><span /><span /><span /><span />
        </div>
        <div className="harmonium-brand">
          <small>HARMONIUM</small>
          <strong>{lastSargam}</strong>
          <span>सा रे गा मा पा</span>
        </div>
        <div className="harmonium-knobs">
          <span className="knob on" /><span className="knob" /><span className="knob on" />
        </div>
      </div>
      <div className="harmonium-case">
        <div className="harmonium-keys" role="group" aria-label="Harmonium keys">
          {HARMONIUM_NOTES.map(n => (
            <button
              key={n.key}
              type="button"
              className={`harmonium-key ${active.has(n.key) ? 'active' : ''}`}
              {...pressHandlers(() => trigger(n))}
              aria-label={`${n.sargam}, ${n.note} harmonium key`}
            >
              <span className="harmonium-key-sargam">{n.sargam}</span>
              <span className="harmonium-key-note">{n.note}</span>
              <span className="harmonium-key-hint">{n.key.toUpperCase()}</span>
            </button>
          ))}
        </div>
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
function Bongos({ onPlay }) {
  const [active, flash] = useFlash(200);
  const [last, setLast] = useState('High');
  const trigger = useCallback((p) => {
    onPlay('bongo', 'drum', p.id);
    flash(p.id);
    setLast(p.label);
  }, [onPlay, flash]);
  useKeyMap(BONGO_KEY_MAP, trigger);
  const isActive = active.size > 0;
  return (
    <div className="bongo-wrap">
      <div className={`bongo-stage ${isActive ? 'active' : ''}`}>
        <div className="bongo-visual" aria-hidden="true">
          <div className={`bongo-drum high ${[...active].some(id => id.startsWith('high') || id==='pair' || id==='roll') ? 'hit' : ''}`}>
            <div className="bongo-rim" /><div className="bongo-skin"><span>HIGH</span></div>
          </div>
          <div className={`bongo-drum low ${[...active].some(id => id.startsWith('low') || id==='pair' || id==='roll') ? 'hit' : ''}`}>
            <div className="bongo-rim" /><div className="bongo-skin"><span>LOW</span></div>
          </div>
        </div>
        <div className={`world-readout ${isActive ? 'active' : ''}`} style={{'--world-accent':'#fb7185'}}>
          <small>NOW PLAYING</small>
          <strong>{last}</strong>
          <span>BONGOS</span>
        </div>
      </div>
      <div className="bongo-pads">
        {BONGO_PADS.map(p => (
          <button
            key={p.id}
            type="button"
            className={`bongo-pad ${active.has(p.id) ? 'active' : ''}`}
            style={{ '--pad-color': p.color }}
            {...pressHandlers(() => trigger(p))}
            aria-label={`${p.label} bongo`}
          >
            <span className="bongo-pad-label">{p.label}</span>
            <span className="bongo-pad-hint">{p.hint}</span>
            <kbd className="bongo-pad-key">{p.key.toUpperCase()}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}

function PadInstrument({ id, pads, keyMap, onPlay, label }) {
  const [active, flash] = useFlash(200);
  const [last, setLast] = useState(pads[0]?.label || '');
  const trigger = useCallback((p) => {
    onPlay(id, 'drum', p.id);
    flash(p.id);
    setLast(p.label);
  }, [onPlay, flash, id]);
  useKeyMap(keyMap, trigger);
  const isActive = active.size > 0;
  const def = INSTRUMENTS.find(i => i.id === id);
  const accent = def?.color || '#60a5fa';
  return (
    <div className="padinst-wrap" style={{ '--pad-accent': accent }}>
      <div className={`padinst-stage ${isActive ? 'active' : ''}`}>
        <div className="padinst-visual" aria-hidden="true">
          <div className="padinst-visual-art">
            <InstrumentVisual id={id} type={def?.type} name={def?.name} color={accent} />
          </div>
          <div className="padinst-meta">
            <span className="padinst-name">{def?.name || label}</span>
            <span className="padinst-type">{def?.type || 'Percussion'}</span>
          </div>
        </div>
        <div className={`world-readout ${isActive ? 'active' : ''}`} style={{'--world-accent': accent}}>
          <small>NOW PLAYING</small>
          <strong>{last}</strong>
          <span>{(def?.name || id).toUpperCase()}</span>
        </div>
      </div>
      <div className="padinst-pads">
        {pads.map(p => (
          <button key={p.id} type="button" className={`padinst-pad ${active.has(p.id) ? 'active' : ''}`}
            style={{ '--pad-color': p.color }} {...pressHandlers(() => trigger(p))} aria-label={`${p.label} ${def?.name || id}`}>
            <span className="padinst-pad-label">{p.label}</span>
            <span className="padinst-pad-hint">{p.hint}</span>
            <kbd className="padinst-pad-key">{p.key.toUpperCase()}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}

const DM_TRACKS = [
  { id: 'kick', label: 'Kick', color: '#ef4444' },
  { id: 'snare', label: 'Snare', color: '#f97316' },
  { id: 'hihat', label: 'Hi-Hat', color: '#eab308' },
  { id: 'clap', label: 'Clap', color: '#a855f7' },
];
const DM_STEPS = 16;
const DM_PRESETS = {
  'Basic Rock': {
    kick:  [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
    snare: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
    hihat: [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
    clap:  [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
  },
  'Hip-Hop': {
    kick:  [1,0,0,0,0,0,1,0,0,0,1,0,0,0,0,0],
    snare: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
    hihat: [1,0,1,0,1,0,1,0,1,0,1,0,1,1,1,0],
    clap:  [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,1],
  },
  'House': {
    kick:  [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
    snare: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
    hihat: [0,0,1,0,0,0,1,0,0,0,1,0,0,0,1,0],
    clap:  [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
  },
  'Trap': {
    kick:  [1,0,0,0,0,0,0,1,0,0,1,0,0,0,0,0],
    snare: [0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],
    hihat: [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    clap:  [0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],
  },
};
const emptyPattern = () => Object.fromEntries(DM_TRACKS.map(t => [t.id, Array(DM_STEPS).fill(0)]));

function DrumMachine({ onPlay }) {
  const [pattern, setPattern] = useState(() => DM_PRESETS['Basic Rock']);
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(-1);
  const [bpm, setBpm] = useState(110);
  const [swing, setSwing] = useState(0);
  const timerRef = useRef(null);
  const stateRef = useRef({ step: 0, nextTime: 0, bpm: 110, swing: 0, pattern, playing: false });

  useEffect(() => { stateRef.current.bpm = bpm; }, [bpm]);
  useEffect(() => { stateRef.current.swing = swing; }, [swing]);
  useEffect(() => { stateRef.current.pattern = pattern; }, [pattern]);

  const stop = useCallback(() => {
    stateRef.current.playing = false;
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    setPlaying(false);
    setStep(-1);
  }, []);

  const start = useCallback(() => {
    const ctx = ensureAudio();
    if (!ctx) return;
    stop();
    const s = stateRef.current;
    s.playing = true;
    s.step = 0;
    s.nextTime = ctx.currentTime + 0.06;
    const tick = () => {
      if (!s.playing) return;
      const c = ensureAudio();
      if (!c) return;
      const secondsPer16th = 60 / Math.max(60, Math.min(200, s.bpm)) / 4;
      while (s.nextTime < c.currentTime + 0.12) {
        const cur = s.step;
        const isOff = cur % 2 === 1;
        const swingOffset = isOff ? (secondsPer16th * (s.swing / 100) * 0.5) : 0;
        const when = s.nextTime + swingOffset;
        DM_TRACKS.forEach(track => {
          if (s.pattern[track.id]?.[cur]) {
            onPlay('drummachine', 'drum', track.id, { when, velocity: track.id === 'hihat' ? 0.7 : 0.95 });
          }
        });
        const fireAt = Math.max(0, (when - c.currentTime) * 1000);
        const stepToShow = cur;
        setTimeout(() => { if (stateRef.current.playing) setStep(stepToShow); }, fireAt);
        s.nextTime += secondsPer16th;
        s.step = (s.step + 1) % DM_STEPS;
      }
    };
    tick();
    timerRef.current = setInterval(tick, 25);
    setPlaying(true);
  }, [stop, onPlay]);

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  const toggle = () => { if (stateRef.current.playing) stop(); else start(); };
  const toggleCell = (trackId, idx) => {
    setPattern(prev => ({
      ...prev,
      [trackId]: prev[trackId].map((v, i) => i === idx ? (v ? 0 : 1) : v),
    }));
  };
  const clear = () => setPattern(emptyPattern());
  const loadPreset = (name) => { setPattern(DM_PRESETS[name] ? JSON.parse(JSON.stringify(DM_PRESETS[name])) : emptyPattern()); };

  return (
    <div className="dm-wrap">
      <div className="dm-top">
        <div className="dm-transport">
          <button type="button" className={`dm-play ${playing ? 'active' : ''}`} onClick={toggle}>
            {playing ? '■ Stop' : '▶ Play'}
          </button>
          <button type="button" className="dm-btn" onClick={clear}>Clear</button>
        </div>
        <div className="dm-controls">
          <label className="dm-ctrl"><span>BPM <b>{bpm}</b></span><input type="range" min="60" max="200" step="1" value={bpm} onChange={e => setBpm(Number(e.target.value))} /></label>
          <label className="dm-ctrl"><span>Swing <b>{swing}%</b></span><input type="range" min="0" max="100" step="1" value={swing} onChange={e => setSwing(Number(e.target.value))} /></label>
        </div>
        <div className="dm-presets">
          <span className="dm-presets-label">Presets</span>
          {Object.keys(DM_PRESETS).map(name => (
            <button key={name} type="button" className="dm-preset" onClick={() => loadPreset(name)}>{name}</button>
          ))}
        </div>
      </div>

      <div className="dm-grid" role="grid" aria-label="Drum machine 16 step sequencer">
        <div className="dm-corner" aria-hidden="true">STEP</div>
        {Array.from({ length: DM_STEPS }).map((_, i) => (
          <div key={i} className={`dm-step-num ${step === i ? 'current' : ''} ${i % 4 === 0 ? 'bar' : ''}`} aria-hidden="true">{i + 1}</div>
        ))}
        {DM_TRACKS.map(track => (
          <Fragment key={track.id}>
            <div className="dm-track-label" style={{ '--track-color': track.color }}>
              <span className="dm-track-dot" aria-hidden="true" />
              {track.label}
            </div>
            {Array.from({ length: DM_STEPS }).map((_, i) => {
              const on = !!pattern[track.id]?.[i];
              const current = step === i;
              return (
                <button
                  key={i}
                  type="button"
                  className={`dm-cell ${on ? 'on' : ''} ${current ? 'current' : ''} ${i % 4 === 0 ? 'bar' : ''}`}
                  style={{ '--track-color': track.color }}
                  onClick={() => toggleCell(track.id, i)}
                  aria-label={`${track.label} step ${i + 1} ${on ? 'on' : 'off'}`}
                  aria-pressed={on}
                />
              );
            })}
          </Fragment>
        ))}
      </div>
      <p className="dm-hint">Tip: turn on Record in Mix Studio, then press Play here to capture your beat as a layer.</p>
    </div>
  );
}

function DjDecks() {
  const [decks, setDecks] = useState({
    A: { name: 'No track loaded', playing: false, offset: 0, duration: 0, rate: 1, volume: 0.9, bass: 0, treble: 0 },
    B: { name: 'No track loaded', playing: false, offset: 0, duration: 0, rate: 1, volume: 0.9, bass: 0, treble: 0 },
  });
  const [xf, setXf] = useState(getDjCrossfader());
  const [recording, setRecording] = useState(false);
  const [recMsg, setRecMsg] = useState('');
  const recRef = useRef(null);
  const chunksRef = useRef([]);
  const rafRef = useRef(null);
  const dragRef = useRef(null);
  const fileARef = useRef(null);
  const fileBRef = useRef(null);

  const sync = useCallback(() => {
    setDecks(prev => {
      const next = { ...prev };
      ['A','B'].forEach(which => {
        const pos = getDjPosition(which);
        next[which] = { ...next[which], playing: pos.playing, offset: pos.offset, duration: pos.duration, rate: pos.rate, volume: pos.volume };
      });
      return next;
    });
  }, []);

  useEffect(() => {
    const tick = () => { sync(); rafRef.current = requestAnimationFrame(tick); };
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [sync]);

  const loadFile = async (which, file) => {
    if (!file) return;
    try {
      ensureAudio();
      const buffer = await decodeDjFile(file);
      loadDjBuffer(which, buffer);
      setDecks(prev => ({ ...prev, [which]: { ...prev[which], name: file.name.replace(/\.[^.]+$/, ''), offset: 0, duration: buffer.duration, playing: false } }));
      setRecMsg('');
    } catch (e) {
      setRecMsg('Could not load that audio file.');
    }
  };

  const loadDemo = (which, kind) => {
    ensureAudio();
    const demo = makeDemoLoop(kind);
    if (!demo) { setRecMsg('Audio is not available in this browser.'); return; }
    loadDjBuffer(which, demo.buffer);
    setDecks(prev => ({ ...prev, [which]: { ...prev[which], name: `${demo.name} (${demo.bpm} BPM)`, offset: 0, duration: demo.buffer.duration, playing: false } }));
    setRecMsg('');
  };

  const togglePlay = (which) => {
    ensureAudio();
    const pos = getDjPosition(which);
    if (!pos.duration) { setRecMsg('Load a track or demo loop first.'); return; }
    if (pos.playing) pauseDj(which); else playDj(which);
    sync();
  };

  const cue = (which) => { seekDj(which, 0); sync(); };
  const onRate = (which, val) => { const r = setDjRate(which, Number(val)); setDecks(p => ({ ...p, [which]: { ...p[which], rate: r } })); };
  const onVol = (which, val) => { const v = setDjVolume(which, Number(val)); setDecks(p => ({ ...p, [which]: { ...p[which], volume: v } })); };
  const onEq = (which, key, val) => { const v = Number(val); setDecks(p => ({ ...p, [which]: { ...p[which], [key]: v } })); setDjEq(which, { [key]: v }); };
  const onXf = (val) => { setXf(applyDjCrossfader(Number(val))); };

  const onPlatterDown = (which, e) => {
    const pos = getDjPosition(which);
    if (!pos.duration) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { which, x: e.clientX, offset: pos.offset, wasPlaying: pos.playing, moved: false, pausedForScratch: false };
  };
  const onPlatterMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 4) return;
    if (!d.moved) {
      d.moved = true;
      if (d.wasPlaying) { pauseDj(d.which); d.pausedForScratch = true; }
    }
    const pos = getDjPosition(d.which);
    const dur = pos.duration || 1;
    const delta = (dx / 220) * dur * 0.25;
    const next = ((d.offset + delta) % dur + dur) % dur;
    seekDj(d.which, next);
    setDecks(p => ({ ...p, [d.which]: { ...p[d.which], offset: next } }));
  };
  const onPlatterUp = () => {
    const d = dragRef.current;
    if (!d) return;
    if (!d.moved) {
      // tap toggles play/pause
      if (d.wasPlaying) pauseDj(d.which); else playDj(d.which);
    } else if (d.pausedForScratch) {
      playDj(d.which);
    }
    dragRef.current = null;
    sync();
  };

  const toggleRecord = async () => {
    if (recording) {
      try { recRef.current?.stop(); } catch { /* */ }
      return;
    }
    ensureAudio();
    const stream = getMixStream();
    if (!stream || typeof MediaRecorder === 'undefined') { setRecMsg('Recording is not supported in this browser.'); return; }
    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    const mimeType = mimeCandidates.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
    let rec;
    try { rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream); }
    catch { setRecMsg('Recording is not supported in this browser.'); return; }
    chunksRef.current = [];
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data); };
    rec.onerror = () => { setRecording(false); setRecMsg('Could not record the DJ mix.'); };
    rec.onstop = () => {
      setRecording(false);
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || mimeType || 'audio/webm' });
      if (!blob.size) { setRecMsg('No audio was captured.'); return; }
      const ext = (blob.type || '').includes('mp4') ? 'm4a' : (blob.type || '').includes('ogg') ? 'ogg' : 'webm';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `freeforge-dj-mix.${ext}`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setRecMsg('DJ mix downloaded!');
    };
    rec.start();
    recRef.current = rec;
    setRecording(true);
    setRecMsg('Recording your DJ mix… press REC again to stop and download.');
  };

  useEffect(() => () => { try { recRef.current?.state === 'recording' && recRef.current.stop(); } catch {} }, []);

  const fmt = (s) => {
    if (!Number.isFinite(s) || s < 0) return '0:00';
    const m = Math.floor(s / 60); const ss = Math.floor(s % 60);
    return `${m}:${String(ss).padStart(2,'0')}`;
  };

  const renderDeck = (which) => {
    const d = decks[which];
    const progress = d.duration ? Math.min(100, (d.offset / d.duration) * 100) : 0;
    const rot = (d.offset * 40) % 360;
    return (
      <div className={`dj-deck ${d.playing ? 'playing' : ''}`} style={{ '--deck-accent': which === 'A' ? '#38bdf8' : '#f472b6' }}>
        <div className="dj-deck-top">
          <span className="dj-deck-label">DECK {which}</span>
          <span className="dj-deck-name" title={d.name}>{d.name}</span>
        </div>
        <div className="dj-platter-wrap">
          <div
            className={`dj-platter ${d.playing ? 'spinning' : ''}`}
            style={{ transform: `rotate(${rot}deg)` }}
            onPointerDown={(e) => onPlatterDown(which, e)}
            onPointerMove={onPlatterMove}
            onPointerUp={onPlatterUp}
            onPointerCancel={onPlatterUp}
            onPointerLeave={(e) => { if (dragRef.current?.which === which) onPlatterUp(); }}
            role="slider"
            aria-label={`Deck ${which} platter / seek`}
            aria-valuemin={0}
            aria-valuemax={Math.floor(d.duration || 0)}
            aria-valuenow={Math.floor(d.offset || 0)}
            tabIndex={0}
          >
            <div className="dj-platter-grooves" />
            <div className="dj-platter-label">
              <span className="dj-platter-emoji">{which === 'A' ? '🎵' : '🎶'}</span>
              <span className="dj-platter-bpm">{d.rate.toFixed(2)}x</span>
            </div>
          </div>
        </div>
        <div className="dj-progress">
          <div className="dj-progress-bar"><div className="dj-progress-fill" style={{ width: `${progress}%` }} /></div>
          <div className="dj-time">{fmt(d.offset)} / {fmt(d.duration)}</div>
        </div>
        <div className="dj-transport">
          <button type="button" className={`dj-btn ${d.playing ? 'active' : ''}`} onClick={() => togglePlay(which)}>{d.playing ? '⏸ Pause' : '▶ Play'}</button>
          <button type="button" className="dj-btn" onClick={() => cue(which)}>⏮ Cue</button>
          <button type="button" className="dj-btn" onClick={() => (which === 'A' ? fileARef : fileBRef).current?.click()}>📁 Load</button>
          <input ref={which === 'A' ? fileARef : fileBRef} type="file" accept="audio/*" style={{ display: 'none' }} onChange={(e) => { loadFile(which, e.target.files?.[0]); e.target.value=''; }} />
        </div>
        <div className="dj-demos">
          <span className="dj-demos-label">Demo:</span>
          {['house','techno','hiphop'].map(k => (
            <button key={k} type="button" className="dj-demo-btn" onClick={() => loadDemo(which, k)}>{k === 'hiphop' ? 'Hip-Hop' : k[0].toUpperCase()+k.slice(1)}</button>
          ))}
        </div>
        <div className="dj-knobs">
          <label className="dj-knob"><span>Tempo <b>{d.rate.toFixed(2)}x</b></span><input type="range" min="0.5" max="1.5" step="0.01" value={d.rate} onChange={(e)=>onRate(which,e.target.value)} /></label>
          <label className="dj-knob"><span>Volume <b>{Math.round(d.volume*100)}%</b></span><input type="range" min="0" max="1" step="0.01" value={d.volume} onChange={(e)=>onVol(which,e.target.value)} /></label>
          <label className="dj-knob"><span>Bass <b>{d.bass > 0 ? '+' : ''}{d.bass} dB</b></span><input type="range" min="-12" max="12" step="1" value={d.bass} onChange={(e)=>onEq(which,'bass',e.target.value)} /></label>
          <label className="dj-knob"><span>Treble <b>{d.treble > 0 ? '+' : ''}{d.treble} dB</b></span><input type="range" min="-12" max="12" step="1" value={d.treble} onChange={(e)=>onEq(which,'treble',e.target.value)} /></label>
        </div>
      </div>
    );
  };

  return (
    <div className="dj-wrap">
      <div className="dj-decks">
        {renderDeck('A')}
        <div className="dj-mixer">
          <div className="dj-mixer-title">MIXER</div>
          <div className="dj-crossfader">
            <div className="dj-xf-labels"><span>A</span><span>CROSSFADER</span><span>B</span></div>
            <input type="range" min="0" max="1" step="0.01" value={xf} onChange={(e)=>onXf(e.target.value)} aria-label="Crossfader" />
            <div className="dj-xf-markers"><span /><span /><span /></div>
          </div>
          <button type="button" className={`dj-rec-btn ${recording ? 'recording' : ''}`} onClick={toggleRecord}>
            <span className="dj-rec-dot" aria-hidden="true" />
            {recording ? 'Stop & Download' : 'REC Mix'}
          </button>
          <p className="dj-rec-hint">Records the live master output (both decks + crossfader).</p>
        </div>
        {renderDeck('B')}
      </div>
      {recMsg && <div className={`dj-msg ${recording ? 'live' : ''}`} role="status">{recMsg}</div>}
      <p className="dj-tip" aria-hidden="true">💡 Tip: load a demo loop on each deck, press Play on both, then move the crossfader and drag the platters to scratch.</p>
    </div>
  );
}

function InstrumentVisual({ id, type, name, color }) {
  const c = color || '#60a5fa';
  const common = { width: '100%', height: '100%', viewBox: '0 0 220 120', xmlns: 'http://www.w3.org/2000/svg', role: 'img', 'aria-label': name };
  const t = (type || '').toLowerCase();
  const idl = (id || '').toLowerCase();
  if (idl.includes('guitar') || idl==='ukulele' || idl==='banjo' || idl==='mandolin' || idl==='sitar' || idl==='veena' || idl==='koto' || idl==='harp') {
    return (
      <svg {...common}>
        <defs><linearGradient id={`g-${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={c} stopOpacity="0.9"/><stop offset="100%" stopColor="#1e293b" stopOpacity="0.9"/></linearGradient></defs>
        <ellipse cx="150" cy="68" rx="48" ry="40" fill={`url(#g-${id})`} stroke={c} strokeWidth="2.5"/>
        <ellipse cx="150" cy="68" rx="16" ry="14" fill="#0f172a" stroke="rgba(255,255,255,0.25)" strokeWidth="2"/>
        <rect x="18" y="54" width="95" height="18" rx="5" fill="#5b3a1e" stroke="#8b5a2b" strokeWidth="1.5"/>
        <line x1="22" y1="58" x2="135" y2="58" stroke="#fde68a" strokeWidth="1" opacity="0.8"/>
        <line x1="22" y1="63" x2="135" y2="63" stroke="#fde68a" strokeWidth="1" opacity="0.8"/>
        <line x1="22" y1="68" x2="135" y2="68" stroke="#fde68a" strokeWidth="1" opacity="0.7"/>
        <line x1="22" y1="73" x2="135" y2="73" stroke="#fde68a" strokeWidth="1" opacity="0.6"/>
        <rect x="6" y="50" width="20" height="26" rx="4" fill="#2b1a10" stroke="#8b5a2b" strokeWidth="1.5"/>
        <circle cx="10" cy="56" r="2" fill="#e2e8f0"/><circle cx="10" cy="70" r="2" fill="#e2e8f0"/><circle cx="22" cy="56" r="2" fill="#e2e8f0"/><circle cx="22" cy="70" r="2" fill="#e2e8f0"/>
      </svg>
    );
  }
  if (t.includes('key') || idl.includes('piano') || idl.includes('organ') || idl.includes('celesta') || idl.includes('accordion') || idl.includes('harmonium') || idl.includes('musicbox')) {
    return (
      <svg {...common}>
        <rect x="15" y="20" width="190" height="82" rx="8" fill="#111827" stroke={c} strokeWidth="2"/>
        {[0,1,2,3,4,5,6,7,8,9,10,11,12].map(i=><rect key={i} x={20+i*14} y={28} width="12" height="68" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.8"/>)}
        {[0,1,3,4,5,7,8,10,11].map((i,idx)=><rect key={idx} x={28+i*14} y={28} width="9" height="40" rx="1.5" fill="#1e293b" stroke="#0f172a" strokeWidth="0.8"/>)}
      </svg>
    );
  }
  if (t.includes('wind') || t.includes('brass') || idl.includes('flute') || idl.includes('sax') || idl.includes('trumpet') || idl.includes('horn') || idl.includes('clarinet') || idl.includes('harmonica') || idl.includes('ocarina') || idl.includes('bagpipe') || idl.includes('panflute')) {
    return (
      <svg {...common}>
        <defs><linearGradient id={`w-${id}`} x1="0" x2="1" y1="0" y2="0"><stop offset="0%" stopColor="#94a3b8"/><stop offset="50%" stopColor={c}/><stop offset="100%" stopColor="#b45309"/></linearGradient></defs>
        <path d="M20 70 C50 70 70 55 110 50 C150 45 175 55 195 65" fill="none" stroke={`url(#w-${id})`} strokeWidth="16" strokeLinecap="round"/>
        <path d="M20 70 C50 70 70 55 110 50 C150 45 175 55 195 65" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="4" strokeLinecap="round"/>
        {[80,100,120,140,160].map((x,i)=><circle key={i} cx={x} cy={52-i*0.8} r="5" fill="#0f172a" stroke="#fde68a" strokeWidth="1.5"/>)}
        <ellipse cx="198" cy="67" rx="10" ry="8" fill="#fbbf24" stroke="#b45309" strokeWidth="2"/>
      </svg>
    );
  }
  if (t.includes('percussion') || t.includes('drum') || t.includes('mallet') || t.includes('bell') || idl.includes('bongo') || idl.includes('dholak') || idl.includes('cajon') || idl.includes('tabla')) {
    return (
      <svg {...common}>
        <ellipse cx="110" cy="85" rx="70" ry="18" fill="#0f172a" opacity="0.4"/>
        <path d="M55 40 L65 95 L155 95 L165 40 Z" fill={c} fillOpacity="0.25" stroke={c} strokeWidth="2"/>
        <ellipse cx="110" cy="40" rx="55" ry="16" fill="#f5ead8" stroke="#c4a97a" strokeWidth="3"/>
        <ellipse cx="110" cy="40" rx="42" ry="10" fill="none" stroke="#d6c4a8" strokeWidth="1"/>
        <line x1="60" y1="50" x2="68" y2="92" stroke="#c4a97a" strokeWidth="1.5"/><line x1="160" y1="50" x2="152" y2="92" stroke="#c4a97a" strokeWidth="1.5"/>
        <line x1="85" y1="55" x2="88" y2="94" stroke="#c4a97a" strokeWidth="1"/><line x1="135" y1="55" x2="132" y2="94" stroke="#c4a97a" strokeWidth="1"/>
      </svg>
    );
  }
  if (t.includes('synth') || t.includes('electronic') || idl.includes('neon') || idl.includes('arcade') || idl.includes('theremin') || idl.includes('drone')) {
    return (
      <svg {...common}>
        <rect x="25" y="25" width="170" height="70" rx="10" fill="#0f172a" stroke={c} strokeWidth="2"/>
        <polyline points="40,75 60,45 80,65 100,35 120,60 140,40 160,70 180,50" fill="none" stroke={c} strokeWidth="2.5"/>
        <circle cx="60" cy="45" r="3" fill={c}/><circle cx="100" cy="35" r="3" fill={c}/><circle cx="140" cy="40" r="3" fill={c}/>
        <rect x="40" y="82" width="20" height="6" rx="2" fill={c} opacity="0.5"/><rect x="70" y="82" width="20" height="6" rx="2" fill={c} opacity="0.35"/><rect x="100" y="82" width="20" height="6" rx="2" fill={c} opacity="0.5"/><rect x="130" y="82" width="20" height="6" rx="2" fill={c} opacity="0.35"/><rect x="160" y="82" width="20" height="6" rx="2" fill={c} opacity="0.5"/>
      </svg>
    );
  }
  // cinematic / vocal / default - wave/orb
  return (
    <svg {...common}>
      <defs><radialGradient id={`d-${id}`} cx="50%" cy="40%" r="60%"><stop offset="0%" stopColor={c} stopOpacity="0.9"/><stop offset="100%" stopColor="#0f172a" stopOpacity="0.9"/></radialGradient></defs>
      <circle cx="110" cy="62" r="42" fill={`url(#d-${id})`} stroke={c} strokeWidth="2"/>
      <path d="M75 62 Q92 45 110 62 Q128 79 145 62" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2.5"/>
      <path d="M75 72 Q92 55 110 72 Q128 89 145 72" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2"/>
      <circle cx="110" cy="62" r="54" fill="none" stroke={c} strokeOpacity="0.25" strokeWidth="1.5"/>
    </svg>
  );
}

function WorldInstrument({ id, notes, onPlay }) {
  const [active, flash] = useFlash(240);
  const [lastNote, setLastNote] = useState(notes[0]?.note || 'C');
  const def = INSTRUMENTS.find(i => i.id === id);
  const accent = def?.color || '#60a5fa';
  const trigger = useCallback((n) => {
    onPlay(id, 'note', n.midi);
    flash(n.key);
    setLastNote(n.note);
  }, [onPlay, flash, id]);
  useKeyMap(SAX_KEY_MAP, trigger);
  const isActive = active.size > 0;
  return (
    <div className={`world-wrap ${id}-wrap`} style={{ '--world-accent': accent }}>
      <div className={`world-stage ${id}-stage ${isActive ? 'active' : ''}`} aria-hidden="true">
        <div className="world-stage-glow" />
        <div className="world-stage-left">
          <div className="world-stage-visual">
            <InstrumentVisual id={id} type={def?.type} name={def?.name} color={accent} />
          </div>
        </div>
        <div className="world-stage-center">
          <span className="world-stage-name">{def?.name || id}</span>
          <span className="world-stage-type">{def?.type || 'Instrument'}</span>
          <div className="world-stage-bars">
            {[0,1,2,3,4,5,6].map(i => (
              <span key={i} className={`world-bar ${isActive ? 'on' : ''}`} style={{ animationDelay: `${i * 0.06}s`, height: `${10 + (i % 4) * 6}px` }} />
            ))}
          </div>
        </div>
        <div className={`world-readout ${isActive ? 'active' : ''}`}>
          <small>NOW PLAYING</small>
          <strong>{lastNote}</strong>
          <span>{def?.name?.toUpperCase() || id.toUpperCase()}</span>
        </div>
      </div>
      <div className={`world-keys ${id}-keys`} role="group" aria-label={`${def?.name || id} notes`}>
        {notes.map((n, idx) => (
          <button
            key={n.key}
            type="button"
            className={`world-key ${active.has(n.key) ? 'active' : ''}`}
            style={{ '--note-color': n.color || accent, '--note-index': idx }}
            {...pressHandlers(() => trigger(n))}
            aria-label={`${n.note} ${def?.name || id} note`}
            aria-pressed={active.has(n.key)}
          >
            <span className="world-key-note">{n.note}</span>
            <span className="world-key-key">{n.key.toUpperCase()}</span>
          </button>
        ))}
      </div>
      <p className="world-hint" aria-hidden="true">Tap a pad or use keys A–K</p>
    </div>
  );
}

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
  tabla: 900,
  bass: 1100,
  sax: 1600,
  trumpet: 1100,
  harmonium: 1900,
  ukulele: 1500,
  cello: 1500,
  harmonica: 1500,
  panflute: 1500,
  accordion: 1500,
  steelpan: 1500,
  clarinet: 1500,
  harp: 1500,
  banjo: 1500,
  mandolin: 1500,
  marimba: 1200,
  electricGuitar: 1400,
  pipeOrgan: 1800,
  ocarina: 1300,
  bongo: 500,
  veena: 1700,
  dholak: 500,
  cajon: 450,
  shaker: 400,
  cowbell: 600,
  synthBass: 1200,
  glockenspiel: 1800,
  koto: 1600,
  bagpipe: 1400,
  musicBox: 1600,
  stringsPad: 2600,
  pizzicato: 700,
  frenchHorn: 1700,
  timpani: 1800,
  choirPad: 2800,
  ambientDrone: 3500,
  doubleBass: 1700,
  celesta: 1700,
  kalimba: 1400,
  handpan: 2000,
  drummachine: 700,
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

const INSTRUMENT_CATEGORIES = [
  { id: 'keys', label: 'Piano & Keys', ids: ['piano','accordion','pipeOrgan','celesta','harmonium','musicBox'] },
  { id: 'strings', label: 'Guitar & Strings', ids: ['guitar','bass','electricGuitar','ukulele','banjo','mandolin','harp','violin','cello','doubleBass','sitar','veena','koto'] },
  { id: 'wind', label: 'Wind & Brass', ids: ['flute','panflute','clarinet','sax','trumpet','frenchHorn','harmonica','ocarina','bagpipe'] },
  { id: 'percussion', label: 'Percussion', ids: ['drums','tabla','bongo','dholak','cajon','shaker','cowbell','timpani'] },
  { id: 'mallet', label: 'Mallet & Bells', ids: ['xylophone','marimba','glockenspiel','steelpan','kalimba','handpan'] },
  { id: 'synth', label: 'Synth & Electronic', ids: ['neon','theremin','synthBass','arcade'] },
  { id: 'cinematic', label: 'Cinematic', ids: ['stringsPad','pizzicato','choirPad','ambientDrone'] },
  { id: 'studio', label: 'Studio', ids: ['drummachine','dj'] },
];

export default function Music() {
  const [instrument, setInstrument] = useState('piano');
  const [instSettings, setInstSettings] = useState(() => getInstrumentSettings('piano'));
  const [showSoundControls, setShowSoundControls] = useState(false);
  const [showHowto, setShowHowto] = useState(false);
  const [collapsedCats, setCollapsedCats] = useState({});
  const [metroOn, setMetroOn] = useState(false);
  const [metroBpm, setMetroBpm] = useState(100);
  const [metroBeats, setMetroBeats] = useState(4);
  const [metroBeat, setMetroBeat] = useState(-1);
  const metroRef = useRef({ on: false, bpm: 100, beats: 4, nextTime: 0, beat: 0, timer: null });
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
      case 'tabla': playTabla(value, v, when); break;
      case 'bass': playBass(value, v, when); break;
      case 'sax': playSax(value, v, when); break;
      case 'trumpet': playTrumpet(value, v, when); break;
      case 'harmonium': playHarmonium(value, v, when); break;
      case 'ukulele': playWorld('ukulele', value, v, when); break;
      case 'cello': playWorld('cello', value, v, when); break;
      case 'harmonica': playWorld('harmonica', value, v, when); break;
      case 'panflute': playWorld('panflute', value, v, when); break;
      case 'accordion': playWorld('accordion', value, v, when); break;
      case 'steelpan': playWorld('steelpan', value, v, when); break;
      case 'clarinet': playWorld('clarinet', value, v, when); break;
      case 'harp': playWorld('harp', value, v, when); break;
      case 'banjo': playWorld('banjo', value, v, when); break;
      case 'mandolin': playWorld('mandolin', value, v, when); break;
      case 'marimba': playMarimba(value, v, when); break;
      case 'electricGuitar': playElectricGuitar(value, v, when); break;
      case 'pipeOrgan': playPipeOrgan(value, v, when); break;
      case 'ocarina': playOcarina(value, v, when); break;
      case 'bongo': playBongo(value, v, when); break;
      case 'veena': playVeena(value, v, when); break;
      case 'dholak': playDholak(value, v, when); break;
      case 'cajon': playCajon(value, v, when); break;
      case 'shaker': playShaker(value, v, when); break;
      case 'cowbell': playCowbell(value, v, when); break;
      case 'synthBass': playSynthBass(value, v, when); break;
      case 'glockenspiel': playGlockenspiel(value, v, when); break;
      case 'koto': playKoto(value, v, when); break;
      case 'bagpipe': playBagpipe(value, v, when); break;
      case 'musicBox': playMusicBox(value, v, when); break;
      case 'stringsPad': playStringsPad(value, v, when); break;
      case 'pizzicato': playPizzicato(value, v, when); break;
      case 'frenchHorn': playFrenchHorn(value, v, when); break;
      case 'timpani': playTimpani(value, v, when); break;
      case 'choirPad': playChoirPad(value, v, when); break;
      case 'ambientDrone': playAmbientDrone(value, v, when); break;
      case 'doubleBass': playDoubleBass(value, v, when); break;
      case 'celesta': playCelesta(value, v, when); break;
      case 'kalimba': playKalimba(value, v, when); break;
      case 'handpan': playHandpan(value, v, when); break;
      case 'drummachine': playDrum(value, v, when); break;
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

  useEffect(() => {
    if (!showSoundControls && !showHowto) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setShowSoundControls(false);
        setShowHowto(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSoundControls, showHowto]);

  useEffect(() => { metroRef.current.bpm = metroBpm; }, [metroBpm]);
  useEffect(() => { metroRef.current.beats = metroBeats; }, [metroBeats]);

  const stopMetronome = useCallback(() => {
    metroRef.current.on = false;
    if (metroRef.current.timer) { clearInterval(metroRef.current.timer); metroRef.current.timer = null; }
    setMetroOn(false);
    setMetroBeat(-1);
  }, []);

  const startMetronome = useCallback(() => {
    const ctx = ensureAudio();
    if (!ctx) return;
    stopMetronome();
    const m = metroRef.current;
    m.on = true;
    m.beat = 0;
    m.nextTime = ctx.currentTime + 0.05;
    const tick = () => {
      if (!m.on) return;
      const c = ensureAudio();
      if (!c) return;
      const secondsPerBeat = 60 / Math.max(40, Math.min(220, m.bpm));
      while (m.nextTime < c.currentTime + 0.12) {
        const accent = m.beat === 0;
        playMetronomeClick(accent, m.nextTime);
        const beatNow = m.beat;
        const fireAt = Math.max(0, (m.nextTime - c.currentTime) * 1000);
        setTimeout(() => { if (metroRef.current.on) setMetroBeat(beatNow); }, fireAt);
        m.nextTime += secondsPerBeat;
        m.beat = (m.beat + 1) % Math.max(1, m.beats);
      }
    };
    tick();
    m.timer = setInterval(tick, 25);
    setMetroOn(true);
  }, [stopMetronome]);

  const toggleMetronome = useCallback(() => {
    if (metroRef.current.on) stopMetronome(); else startMetronome();
  }, [startMetronome, stopMetronome]);

  useEffect(() => () => {
    if (metroRef.current.timer) clearInterval(metroRef.current.timer);
  }, []);

  const handleVolume = (e) => {
    setVolumeState(setMusicVolume(Number(e.target.value) / 100));
  };

  const handleMute = () => {
    setMutedState(setMusicMuted(!muted));
  };

  const current = INSTRUMENTS.find(i => i.id === instrument) || INSTRUMENTS[0];
  const currentGuide = INSTRUMENT_GUIDES[current.id] || INSTRUMENT_GUIDES.piano;
  const currentControls = INSTRUMENT_CONTROLS[current.id] || [];
  const selectInstrument = (id) => {
    setInstrument(id);
    setInstSettings(getInstrumentSettings(id));
  };
  const handleControlChange = (key, value) => {
    const next = updateInstrumentSetting(instrument, key, Number(value));
    if (next) setInstSettings(next);
  };
  const handleResetSettings = () => {
    const next = resetInstrumentSettings(instrument);
    if (next) setInstSettings(next);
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
      </header>

      <div className="music-studio">
        <div className="music-topbar">
          <div className="music-audio">
            <div className="music-metro" aria-label="Metronome">
              <button
                type="button"
                className={`music-metro-btn ${metroOn ? 'on' : ''}`}
                onClick={toggleMetronome}
                aria-pressed={metroOn}
                title={metroOn ? 'Stop metronome' : 'Start metronome'}
              >
                <span className="music-metro-dot" aria-hidden="true" />
                {metroOn ? 'Metro On' : 'Metronome'}
              </button>
              <label className="music-metro-bpm">
                <span>BPM</span>
                <input
                  type="range" min="40" max="220" step="1" value={metroBpm}
                  onChange={(e) => setMetroBpm(Number(e.target.value))}
                  aria-label="Metronome BPM"
                />
                <b>{metroBpm}</b>
              </label>
              <div className="music-metro-beats" aria-label="Beat indicator">
                {Array.from({ length: metroBeats }).map((_, i) => (
                  <span key={i} className={`music-metro-beat ${metroOn && metroBeat === i ? 'active' : ''} ${i === 0 ? 'accent' : ''}`} />
                ))}
              </div>
            </div>

            <div className="music-audio-row">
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

          <div className="music-tabs-groups" aria-label="Choose an instrument">
            {INSTRUMENT_CATEGORIES.map(cat => {
              const items = cat.ids.map(id => INSTRUMENTS.find(i => i.id === id)).filter(Boolean);
              if (items.length === 0) return null;
              const isCollapsed = !!collapsedCats[cat.id];
              const hasActive = items.some(i => i.id === instrument);
              return (
                <div className={`music-tab-group ${isCollapsed ? 'collapsed' : ''} ${hasActive ? 'has-active' : ''}`} key={cat.id}>
                  <button
                    type="button"
                    className="music-tab-group-label"
                    onClick={() => setCollapsedCats(prev => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                    aria-expanded={!isCollapsed}
                    aria-controls={`music-group-${cat.id}`}
                  >
                    <span className="music-tab-group-name">{cat.label}</span>
                    <span className="music-tab-group-meta">{items.length}</span>
                    <span className="music-tab-group-chevron" aria-hidden="true">{isCollapsed ? '▸' : '▾'}</span>
                  </button>
                  {!isCollapsed && (
                  <div className="music-tabs" role="tablist" aria-label={cat.label} id={`music-group-${cat.id}`}>
                    {items.map(inst => (
                      <button
                        key={inst.id}
                        type="button"
                        role="tab"
                        aria-selected={instrument === inst.id}
                        className={`music-tab ${instrument === inst.id ? 'active' : ''}`}
                        style={{ '--tab-color': inst.color }}
                        onClick={() => selectInstrument(inst.id)}
                      >
                        <span className="music-tab-emoji" aria-hidden="true">{inst.emoji}</span>
                        <span className="music-tab-text">
                          <span className="music-tab-name">{inst.name}</span>
                          <span className="music-tab-type">{inst.type}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                  )}
                </div>
              );
            })}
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
            {instrument === 'tabla' && <Tabla onPlay={perform} />}
            {instrument === 'bass' && <BassGuitar onPlay={perform} />}
            {instrument === 'sax' && <Saxophone onPlay={perform} />}
            {instrument === 'trumpet' && <Trumpet onPlay={perform} />}
            {instrument === 'harmonium' && <Harmonium onPlay={perform} />}
            {instrument === 'ukulele' && <WorldInstrument id="ukulele" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'cello' && <WorldInstrument id="cello" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'harmonica' && <WorldInstrument id="harmonica" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'panflute' && <WorldInstrument id="panflute" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'accordion' && <WorldInstrument id="accordion" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'steelpan' && <WorldInstrument id="steelpan" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'clarinet' && <WorldInstrument id="clarinet" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'harp' && <WorldInstrument id="harp" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'banjo' && <WorldInstrument id="banjo" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'mandolin' && <WorldInstrument id="mandolin" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'marimba' && <WorldInstrument id="marimba" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'electricGuitar' && <WorldInstrument id="electricGuitar" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'pipeOrgan' && <WorldInstrument id="pipeOrgan" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'ocarina' && <WorldInstrument id="ocarina" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'bongo' && <Bongos onPlay={perform} />}
            {instrument === 'veena' && <WorldInstrument id="veena" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'dholak' && <PadInstrument id="dholak" pads={DHOLAK_PADS} keyMap={DHOLAK_KEY_MAP} onPlay={perform} />}
            {instrument === 'cajon' && <PadInstrument id="cajon" pads={CAJON_PADS} keyMap={CAJON_KEY_MAP} onPlay={perform} />}
            {instrument === 'shaker' && <PadInstrument id="shaker" pads={SHAKER_PADS} keyMap={SHAKER_KEY_MAP} onPlay={perform} />}
            {instrument === 'cowbell' && <PadInstrument id="cowbell" pads={COWBELL_PADS} keyMap={COWBELL_KEY_MAP} onPlay={perform} />}
            {instrument === 'synthBass' && <WorldInstrument id="synthBass" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'glockenspiel' && <WorldInstrument id="glockenspiel" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'koto' && <WorldInstrument id="koto" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'bagpipe' && <WorldInstrument id="bagpipe" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'musicBox' && <WorldInstrument id="musicBox" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'stringsPad' && <WorldInstrument id="stringsPad" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'pizzicato' && <WorldInstrument id="pizzicato" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'frenchHorn' && <WorldInstrument id="frenchHorn" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'timpani' && <PadInstrument id="timpani" pads={TIMPANI_PADS} keyMap={TIMPANI_KEY_MAP} onPlay={perform} />}
            {instrument === 'choirPad' && <WorldInstrument id="choirPad" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'ambientDrone' && <WorldInstrument id="ambientDrone" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'doubleBass' && <WorldInstrument id="doubleBass" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'celesta' && <WorldInstrument id="celesta" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'kalimba' && <WorldInstrument id="kalimba" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'handpan' && <WorldInstrument id="handpan" notes={WORLD_NOTES} onPlay={perform} />}
            {instrument === 'drummachine' && <DrumMachine onPlay={perform} />}
            {instrument === 'dj' && <DjDecks />}
          </div>

          {instrument !== 'dj' && instrument !== 'drummachine' && (
          <button
            type="button"
            className="music-sound-toggle"
            onClick={() => setShowSoundControls(v => !v)}
            aria-expanded={showSoundControls}
            aria-controls="music-sound-panel"
            aria-haspopup="dialog"
          >
            <SlidersHorizontal size={14} /> Sound Controls
          </button>
          )}

          <button
            type="button"
            className="howto-toggle"
            onClick={() => setShowHowto(v => !v)}
            aria-expanded={showHowto}
            aria-controls="howto-panel"
            aria-haspopup="dialog"
          >
            <span aria-hidden="true">?</span> How to Play
          </button>

          {showSoundControls && (
          <div className="music-sound-overlay" onClick={() => setShowSoundControls(false)} role="presentation">
            <div
              className="music-sound-popup"
              onClick={e => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={`Sound Controls for ${current.name}`}
            >
          <div className="music-sound" style={{ '--stage-accent': current.color }}>
            <div className="music-sound-head">
              <span className="music-sound-badge" aria-hidden="true"><SlidersHorizontal size={13} /></span>
              <strong>Sound Controls</strong>
              <span className="music-sound-for">Shape your {current.name}</span>
              <button
                type="button"
                className="music-sound-reset"
                onClick={handleResetSettings}
                title={`Reset ${current.name} to the default sound`}
              >
                <RotateCcw size={12} /> Reset
              </button>
            </div>
            <div className="music-sound-grid">
              {currentControls.map(control => {
                const raw = instSettings[control.key] ?? control.default;
                const inputId = `music-sound-${current.id}-${control.key}`;
                return (
                  <div className="music-sound-control" key={control.key}>
                    <div className="music-sound-top">
                      <label htmlFor={inputId}>{control.label}</label>
                      <span className="music-sound-value">{formatControlValue(control, raw)}</span>
                    </div>
                    <input
                      id={inputId}
                      type="range"
                      min={control.min}
                      max={control.max}
                      step={control.step}
                      value={raw}
                      onChange={e => handleControlChange(control.key, e.target.value)}
                      style={{ '--fill': `${((Number(raw) - control.min) / (control.max - control.min)) * 100}%` }}
                      aria-label={`${current.name} ${control.label}`}
                      aria-valuetext={formatControlValue(control, raw)}
                    />
                    <p className="music-sound-hint">{control.hint}</p>
                  </div>
                );
              })}
            </div>
            <p className="music-sound-note">
              <span aria-hidden="true">🎚️</span> Changes apply instantly to live playing, Play Mix and Download Mix — and your settings are saved on this device for every instrument.
            </p>
          </div>
            </div>
          </div>
          )}

          {showHowto && (
          <div className="howto-overlay" onClick={() => setShowHowto(false)} role="presentation">
            <div
              className="howto-popup"
              onClick={e => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={`How to Play for ${current.name}`}
            >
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
          </div>
          )}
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
            <p>Learn to recognize piano, strings, wind, brass, reed, percussion, synth, and cosmic tones.</p>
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

    </div>
  );
}
