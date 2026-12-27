// Per-instrument sound controls (like the knobs on a real instrument/amp).
// Shared by the Music Room UI and the Web Audio engine so every change is
// audible live, during Play Mix, and in the downloaded file.

const STORAGE_KEY = 'freeforge_music_instrument_settings';

const vol = (def = 85) => ({
  key: 'volume', label: 'Volume', min: 0, max: 100, step: 1, default: def, unit: '%',
  hint: 'Overall loudness of this instrument in the mix.',
});

const tone = (def = 75) => ({
  key: 'tone', label: 'Tone', min: 0, max: 100, step: 1, default: def, unit: '%',
  hint: 'Lower for a warm, mellow sound — higher for a bright, cutting edge.',
});

const reverb = (def = 14) => ({
  key: 'reverb', label: 'Reverb', min: 0, max: 100, step: 1, default: def, unit: '%',
  hint: 'Adds hall ambience and space around the notes.',
});

const tune = () => ({
  key: 'tune', label: 'Tuning', min: -50, max: 50, step: 1, default: 0, unit: '¢',
  hint: 'Fine-tune the pitch in cents (50¢ = half a semitone) to match other instruments.',
});

export const INSTRUMENT_CONTROLS = {
  piano: [
    vol(),
    tone(78),
    {
      key: 'sustain', label: 'Sustain', min: 25, max: 100, step: 1, default: 65, unit: '%',
      hint: 'How long notes ring after the hammer strike.',
    },
    reverb(18),
    tune(),
  ],
  guitar: [
    vol(),
    tone(75),
    {
      key: 'sustain', label: 'Sustain', min: 30, max: 100, step: 1, default: 70, unit: '%',
      hint: 'How long the plucked strings keep ringing.',
    },
    {
      key: 'strum', label: 'Strum Spread', min: 0, max: 120, step: 5, default: 35, unit: 'ms',
      hint: 'Gap between strings when you strum a chord — small for a tight snap, large for a slow strum.',
    },
    reverb(14),
    tune(),
  ],
  drums: [
    vol(),
    tone(80),
    {
      key: 'punch', label: 'Punch', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Lower for boomy, roomy drums — higher for tight, short, punchy hits.',
    },
    reverb(8),
    tune(),
  ],
  xylophone: [
    vol(),
    tone(78),
    {
      key: 'decay', label: 'Ring', min: 20, max: 100, step: 1, default: 70, unit: '%',
      hint: 'How long each wooden bar rings after the mallet strike.',
    },
    reverb(12),
    tune(),
  ],
  flute: [
    vol(),
    tone(75),
    {
      key: 'breath', label: 'Air / Breath', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Amount of airy breath noise around the bansuri tone.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'How much the note gently wobbles in pitch.',
    },
    reverb(20),
    tune(),
  ],
  violin: [
    vol(),
    tone(75),
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble from the player’s fingers.',
    },
    {
      key: 'sustain', label: 'Sustain', min: 30, max: 100, step: 1, default: 70, unit: '%',
      hint: 'How long each bow stroke is held.',
    },
    reverb(20),
    tune(),
  ],
  neon: [
    vol(),
    tone(75),
    {
      key: 'echo', label: 'Echo', min: 0, max: 100, step: 1, default: 45, unit: '%',
      hint: 'Spacey delayed repeats trailing behind each laser note.',
    },
    {
      key: 'sweep', label: 'Filter Sweep', min: 0, max: 100, step: 1, default: 60, unit: '%',
      hint: 'How widely the synth filter opens and closes — the classic synthwave “wow”.',
    },
    reverb(14),
    tune(),
  ],
  theremin: [
    vol(),
    tone(75),
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 60, unit: '%',
      hint: 'The eerie wobble of a hand hovering near the antenna.',
    },
    {
      key: 'glide', label: 'Glide', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'How slowly the pitch slides up into each note.',
    },
    reverb(24),
    tune(),
  ],
  sitar: [
    vol(),
    tone(80),
    {
      key: 'buzz', label: 'Jawari Buzz', min: 0, max: 100, step: 1, default: 60, unit: '%',
      hint: 'Shimmering buzzy overtones from the curved bridge.',
    },
    {
      key: 'bend', label: 'Meend Bend', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'How far each pluck glides into pitch — the singing sitar bend.',
    },
    reverb(16),
    tune(),
  ],
  arcade: [
    vol(),
    tone(80),
    {
      key: 'speed', label: 'Arpeggio Speed', min: 0, max: 100, step: 1, default: 60, unit: '%',
      hint: 'How fast the power-up arpeggio fires.',
    },
    reverb(8),
    tune(),
  ],
  tabla: [
    vol(),
    tone(80),
    {
      key: 'ring', label: 'Ring', min: 30, max: 100, step: 1, default: 60, unit: '%',
      hint: 'How long the drum skins resonate after each bol.',
    },
    {
      key: 'bass', label: 'Bayan Bass', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Loudness of the deep left-hand bayan drum.',
    },
    reverb(10),
    tune(),
  ],
  bass: [
    vol(),
    tone(70),
    {
      key: 'sustain', label: 'Sustain', min: 20, max: 100, step: 1, default: 60, unit: '%',
      hint: 'How long each bass note holds before fading.',
    },
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 60, unit: '%',
      hint: 'Filter resonance and bite — higher for a funky, growling bass.',
    },
    reverb(6),
    tune(),
  ],
  sax: [
    vol(),
    tone(72),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Reedy edge and low growl in the sax tone.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Lazy jazz vibrato at the end of each note.',
    },
    reverb(16),
    tune(),
  ],
  trumpet: [
    vol(),
    tone(78),
    {
      key: 'blat', label: 'Brass Blat', min: 0, max: 100, step: 1, default: 60, unit: '%',
      hint: 'How sharply the brass filter snaps open on the attack.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 45, unit: '%',
      hint: 'Gentle pitch shimmer on held notes.',
    },
    reverb(14),
    tune(),
  ],
  harmonium: [
    vol(),
    tone(72),
    {
      key: 'drone', label: 'Sa–Pa Drone', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Loudness of the tanpura-like low drone under the reeds.',
    },
    {
      key: 'bellows', label: 'Bellows Shimmer', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Gentle hand-pumped wobble in the reed tone.',
    },
    reverb(18),
    tune(),
  ],
  ukulele: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  cello: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  harmonica: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  panflute: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  accordion: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  steelpan: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  clarinet: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  harp: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  banjo: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  mandolin: [
    vol(),
    tone(75),
    {
      key: 'growl', label: 'Growl', min: 0, max: 100, step: 1, default: 50, unit: '%',
      hint: 'Instrument-specific character knob.',
    },
    {
      key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Expressive pitch wobble.',
    },
    reverb(14),
    tune(),
  ],
  kalimba: [
    vol(),
    tone(78),
    {
      key: 'ring', label: 'Ring', min: 20, max: 100, step: 1, default: 70, unit: '%',
      hint: 'How long the metal tines ring out.',
    },
    {
      key: 'brightness', label: 'Brightness', min: 0, max: 100, step: 1, default: 60, unit: '%',
      hint: 'Bell-like shimmer in the tine overtones.',
    },
    reverb(18),
    tune(),
  ],
  handpan: [
    vol(),
    tone(72),
    {
      key: 'ring', label: 'Ring', min: 25, max: 100, step: 1, default: 75, unit: '%',
      hint: 'How long the handpan notes resonate.',
    },
    {
      key: 'shimmer', label: 'Shimmer', min: 0, max: 100, step: 1, default: 55, unit: '%',
      hint: 'Metallic overtone shimmer of the steel pan.',
    },
    reverb(20),
    tune(),
  ],
  drumMachine: [
    vol(),
    tone(80),
    {
      key: 'swing', label: 'Swing', min: 0, max: 100, step: 1, default: 0, unit: '%',
      hint: 'Shifts off-beat steps for a groovier feel (applies to playback).',
    },
    reverb(8),
    tune(),
  ],
  marimba: [
    vol(),
    tone(75),
    { key: 'ring', label: 'Ring', min: 20, max: 100, step: 1, default: 65, unit: '%', hint: 'How long the wooden bars resonate.' },
    { key: 'hardness', label: 'Mallet Hardness', min: 0, max: 100, step: 1, default: 55, unit: '%', hint: 'Softer mallet = warmer, harder = brighter attack.' },
    reverb(14),
    tune(),
  ],
  electricGuitar: [
    vol(),
    tone(70),
    { key: 'drive', label: 'Drive', min: 0, max: 100, step: 1, default: 60, unit: '%', hint: 'Distortion amount for crunchy rock tone.' },
    { key: 'sustain', label: 'Sustain', min: 20, max: 100, step: 1, default: 65, unit: '%', hint: 'How long power notes hold.' },
    reverb(12),
    tune(),
  ],
  pipeOrgan: [
    vol(),
    tone(75),
    { key: 'swell', label: 'Swell', min: 0, max: 100, step: 1, default: 60, unit: '%', hint: 'How full the organ pipes swell in.' },
    { key: 'chorus', label: 'Chorus', min: 0, max: 100, step: 1, default: 45, unit: '%', hint: 'Detuned pipe chorus for a big cathedral sound.' },
    reverb(28),
    tune(),
  ],
  ocarina: [
    vol(),
    tone(72),
    { key: 'air', label: 'Air / Breath', min: 0, max: 100, step: 1, default: 45, unit: '%', hint: 'Breathy air in the ocarina tone.' },
    { key: 'vibrato', label: 'Vibrato', min: 0, max: 100, step: 1, default: 40, unit: '%', hint: 'Gentle pitch wobble on held notes.' },
    reverb(22),
    tune(),
  ],
  bongo: [
    vol(),
    tone(80),
    { key: 'slap', label: 'Slap', min: 0, max: 100, step: 1, default: 55, unit: '%', hint: 'How sharp the bongo slap attack is.' },
    { key: 'ring', label: 'Ring', min: 20, max: 100, step: 1, default: 55, unit: '%', hint: 'How much the drum heads ring out.' },
    reverb(10),
    tune(),
  ],
  veena: [vol(), tone(74), {key:'buzz',label:'Buzz',min:0,max:100,step:1,default:55,unit:'%',hint:'Jawari-style buzz on the strings.'},{key:'bend',label:'Bend',min:0,max:100,step:1,default:45,unit:'%',hint:'Pitch glide when notes start.'}, reverb(18), tune()],
  dholak: [vol(), tone(80), {key:'slap',label:'Slap',min:0,max:100,step:1,default:60,unit:'%',hint:'Sharpness of the treble slap.'},{key:'bass',label:'Bass',min:0,max:100,step:1,default:60,unit:'%',hint:'Depth of the bass side.'}, reverb(10), tune()],
  cajon: [vol(), tone(78), {key:'snap',label:'Snap',min:0,max:100,step:1,default:60,unit:'%',hint:'Snare-like snap of the front face.'},{key:'thump',label:'Thump',min:0,max:100,step:1,default:60,unit:'%',hint:'Low-end body thump.'}, reverb(8), tune()],
  shaker: [vol(), tone(82), {key:'tightness',label:'Tightness',min:0,max:100,step:1,default:55,unit:'%',hint:'How tight/short the shake sounds.'},{key:'brightness',label:'Brightness',min:0,max:100,step:1,default:60,unit:'%',hint:'High-frequency sparkle.'}, reverb(8), tune()],
  cowbell: [vol(), tone(80), {key:'ring',label:'Ring',min:10,max:100,step:1,default:55,unit:'%',hint:'How long the cowbell rings.'},{key:'metal',label:'Metal',min:0,max:100,step:1,default:60,unit:'%',hint:'Metallic clang character.'}, reverb(10), tune()],
  synthBass: [vol(), tone(68), {key:'sub',label:'Sub',min:0,max:100,step:1,default:65,unit:'%',hint:'Sub-bass weight.'},{key:'punch',label:'Punch',min:0,max:100,step:1,default:60,unit:'%',hint:'Attack punch of the 808-style bass.'}, reverb(4), tune()],
  glockenspiel: [vol(), tone(85), {key:'ring',label:'Ring',min:20,max:100,step:1,default:75,unit:'%',hint:'How long the metal bars ring.'},{key:'brightness',label:'Brightness',min:0,max:100,step:1,default:70,unit:'%',hint:'Sparkle and bell harmonics.'}, reverb(20), tune()],
  koto: [vol(), tone(72), {key:'pluck',label:'Pluck',min:0,max:100,step:1,default:60,unit:'%',hint:'Sharpness of the pluck attack.'},{key:'bend',label:'Bend',min:0,max:100,step:1,default:35,unit:'%',hint:'Pitch bend on note start.'}, reverb(16), tune()],
  bagpipe: [vol(), tone(70), {key:'drone',label:'Drone',min:0,max:100,step:1,default:60,unit:'%',hint:'Loudness of the constant drone.'},{key:'chiff',label:'Chiff',min:0,max:100,step:1,default:50,unit:'%',hint:'Attack chiff/breath at note start.'}, reverb(14), tune()],
  musicBox: [vol(), tone(82), {key:'ring',label:'Ring',min:20,max:100,step:1,default:70,unit:'%',hint:'How long the music-box tines ring.'},{key:'sparkle',label:'Sparkle',min:0,max:100,step:1,default:65,unit:'%',hint:'High bell sparkle.'}, reverb(22), tune()],
  stringsPad: [vol(), tone(70), {key:'attack',label:'Attack',min:0,max:100,step:1,default:55,unit:'%',hint:'How slowly the strings swell in.'},{key:'width',label:'Width',min:0,max:100,step:1,default:60,unit:'%',hint:'Stereo-like chorus width of the ensemble.'}, reverb(30), tune()],
  pizzicato: [vol(), tone(75), {key:'pluck',label:'Pluck',min:0,max:100,step:1,default:60,unit:'%',hint:'Sharpness of the pizzicato pluck.'},{key:'body',label:'Body',min:0,max:100,step:1,default:55,unit:'%',hint:'Wooden body resonance.'}, reverb(16), tune()],
  frenchHorn: [vol(), tone(68), {key:'warmth',label:'Warmth',min:0,max:100,step:1,default:65,unit:'%',hint:'Warm, mellow horn body.'},{key:'brass',label:'Brass',min:0,max:100,step:1,default:45,unit:'%',hint:'Brassy edge on the attack.'}, reverb(24), tune()],
  timpani: [vol(), tone(72), {key:'boom',label:'Boom',min:0,max:100,step:1,default:65,unit:'%',hint:'Low-end boom of the timpani.'},{key:'ring',label:'Ring',min:10,max:100,step:1,default:55,unit:'%',hint:'How long the drum resonates.'}, reverb(18), tune()],
  choirPad: [vol(), tone(65), {key:'vowel',label:'Vowel',min:0,max:100,step:1,default:55,unit:'%',hint:'Vowel/formant character (ooh to aah).'}, {key:'swell',label:'Swell',min:0,max:100,step:1,default:60,unit:'%',hint:'How slowly the choir swells in.'}, reverb(35), tune()],
  ambientDrone: [vol(), tone(60), {key:'motion',label:'Motion',min:0,max:100,step:1,default:50,unit:'%',hint:'Slow movement/modulation in the drone.'},{key:'depth',label:'Depth',min:0,max:100,step:1,default:60,unit:'%',hint:'Low harmonic depth.'}, reverb(35), tune()],
  doubleBass: [vol(), tone(62), {key:'bow',label:'Bow/Pluck',min:0,max:100,step:1,default:50,unit:'%',hint:'0 = plucked, 100 = bowed sustain.'},{key:'growl',label:'Growl',min:0,max:100,step:1,default:45,unit:'%',hint:'Low-end grit and body.'}, reverb(16), tune()],
  celesta: [vol(), tone(82), {key:'ring',label:'Ring',min:20,max:100,step:1,default:70,unit:'%',hint:'How long the celesta bells ring.'},{key:'sparkle',label:'Sparkle',min:0,max:100,step:1,default:70,unit:'%',hint:'Bright bell sparkle.'}, reverb(24), tune()],
  rhodes: [vol(), tone(72), {key:'bell',label:'Bell',min:0,max:100,step:1,default:55,unit:'%',hint:'Bell-like tine brightness.'},{key:'tremolo',label:'Tremolo',min:0,max:100,step:1,default:25,unit:'%',hint:'Wobble/tremolo depth.'}, reverb(18), tune()],
  trombone: [vol(), tone(66), {key:'slide',label:'Slide',min:0,max:100,step:1,default:35,unit:'%',hint:'Slide/glide into notes.'},{key:'brass',label:'Brass',min:0,max:100,step:1,default:55,unit:'%',hint:'Brassy bite.'}, reverb(16), tune()],
  oboe: [vol(), tone(70), {key:'reed',label:'Reed',min:0,max:100,step:1,default:60,unit:'%',hint:'Nasal reed character.'},{key:'vibrato',label:'Vibrato',min:0,max:100,step:1,default:35,unit:'%',hint:'Vibrato depth.'}, reverb(18), tune()],
  vibraphone: [vol(), tone(80), {key:'ring',label:'Ring',min:20,max:100,step:1,default:75,unit:'%',hint:'How long bars ring.'},{key:'vibrato',label:'Vibrato',min:0,max:100,step:1,default:40,unit:'%',hint:'Vibraphone motor vibrato.'}, reverb(22), tune()],
  conga: [vol(), tone(78), {key:'slap',label:'Slap',min:0,max:100,step:1,default:60,unit:'%',hint:'Slap sharpness.'},{key:'ring',label:'Ring',min:10,max:100,step:1,default:50,unit:'%',hint:'Drum resonance.'}, reverb(10), tune()],
  tambourine: [vol(), tone(82), {key:'jingle',label:'Jingle',min:0,max:100,step:1,default:65,unit:'%',hint:'Amount of jingle sparkle.'},{key:'tightness',label:'Tightness',min:0,max:100,step:1,default:55,unit:'%',hint:'How tight/short the shake is.'}, reverb(8), tune()],
  taiko: [vol(), tone(70), {key:'power',label:'Power',min:0,max:100,step:1,default:70,unit:'%',hint:'Hit power and thump.'},{key:'ring',label:'Ring',min:10,max:100,step:1,default:45,unit:'%',hint:'Drum resonance.'}, reverb(16), tune()],
  grandPiano: [vol(), tone(78), {key:'brightness',label:'Brightness',min:0,max:100,step:1,default:60,unit:'%',hint:'Hammer brightness.'},{key:'body',label:'Body',min:0,max:100,step:1,default:65,unit:'%',hint:'Resonant body.'}, reverb(18), tune()],
  harpsichord: [vol(), tone(80), {key:'pluck',label:'Pluck',min:0,max:100,step:1,default:70,unit:'%',hint:'Pluck sharpness.'},{key:'brightness',label:'Brightness',min:0,max:100,step:1,default:65,unit:'%',hint:'Bright twang.'}, reverb(14), tune()],
  synthLead: [vol(), tone(75), {key:'glide',label:'Glide',min:0,max:100,step:1,default:20,unit:'%',hint:'Pitch glide between notes.'},{key:'bite',label:'Bite',min:0,max:100,step:1,default:60,unit:'%',hint:'Attack bite.'}, reverb(12), tune()],
  viola: [vol(), tone(68), {key:'warmth',label:'Warmth',min:0,max:100,step:1,default:65,unit:'%',hint:'Warm mid body.'},{key:'vibrato',label:'Vibrato',min:0,max:100,step:1,default:35,unit:'%',hint:'Vibrato depth.'}, reverb(22), tune()],
  shamisen: [vol(), tone(74), {key:'snap',label:'Snap',min:0,max:100,step:1,default:60,unit:'%',hint:'Sharp pluck snap.'},{key:'buzz',label:'Buzz',min:0,max:100,step:1,default:45,unit:'%',hint:'String buzz.'}, reverb(14), tune()],
  oud: [vol(), tone(70), {key:'pluck',label:'Pluck',min:0,max:100,step:1,default:55,unit:'%',hint:'Pluck attack.'},{key:'body',label:'Body',min:0,max:100,step:1,default:65,unit:'%',hint:'Bowl resonance.'}, reverb(18), tune()],
  slapBass: [vol(), tone(72), {key:'slap',label:'Slap',min:0,max:100,step:1,default:70,unit:'%',hint:'Slap/pop brightness.'},{key:'thump',label:'Thump',min:0,max:100,step:1,default:60,unit:'%',hint:'Low-end thump.'}, reverb(6), tune()],
  recorder: [vol(), tone(75), {key:'air',label:'Air',min:0,max:100,step:1,default:55,unit:'%',hint:'Breathy air.'},{key:'softness',label:'Softness',min:0,max:100,step:1,default:55,unit:'%',hint:'Soft attack.'}, reverb(14), tune()],
  didgeridoo: [vol(), tone(55), {key:'drone',label:'Drone',min:0,max:100,step:1,default:75,unit:'%',hint:'Drone depth.'},{key:'growl',label:'Growl',min:0,max:100,step:1,default:45,unit:'%',hint:'Growl texture.'}, reverb(16), tune()],
  englishHorn: [vol(), tone(66), {key:'reed',label:'Reed',min:0,max:100,step:1,default:60,unit:'%',hint:'Reed warmth.'},{key:'vibrato',label:'Vibrato',min:0,max:100,step:1,default:35,unit:'%',hint:'Vibrato depth.'}, reverb(20), tune()],
  snareMarch: [vol(), tone(78), {key:'snap',label:'Snap',min:0,max:100,step:1,default:65,unit:'%',hint:'Snare snap.'},{key:'buzz',label:'Buzz',min:0,max:100,step:1,default:55,unit:'%',hint:'Snare wire buzz.'}, reverb(10), tune()],
  tubularBells: [vol(), tone(82), {key:'ring',label:'Ring',min:20,max:100,step:1,default:80,unit:'%',hint:'Bell sustain.'},{key:'brightness',label:'Brightness',min:0,max:100,step:1,default:65,unit:'%',hint:'Metal brightness.'}, reverb(26), tune()],
  padSynth: [vol(), tone(68), {key:'width',label:'Width',min:0,max:100,step:1,default:60,unit:'%',hint:'Stereo width feel.'},{key:'movement',label:'Movement',min:0,max:100,step:1,default:45,unit:'%',hint:'Slow modulation.'}, reverb(30), tune()],
  pluckSynth: [vol(), tone(75), {key:'pluck',label:'Pluck',min:0,max:100,step:1,default:65,unit:'%',hint:'Pluck sharpness.'},{key:'decay',label:'Decay',min:10,max:100,step:1,default:55,unit:'%',hint:'Tail length.'}, reverb(14), tune()],
  aruba: [vol(), tone(78), {key:'punch',label:'Punch',min:0,max:100,step:1,default:65,unit:'%',hint:'Drum punch.'},{key:'snap',label:'Snap',min:0,max:100,step:1,default:60,unit:'%',hint:'Snare/hat snap.'}, reverb(8), tune()],
  nordDrum2: [vol(), tone(80), {key:'punch',label:'Punch',min:0,max:100,step:1,default:68,unit:'%',hint:'Drum punch.'},{key:'snap',label:'Snap',min:0,max:100,step:1,default:62,unit:'%',hint:'Snare/hat snap.'}, reverb(8), tune()],
  kit909: [vol(), tone(78), {key:'punch',label:'Punch',min:0,max:100,step:1,default:65,unit:'%',hint:'Drum punch.'},{key:'snap',label:'Snap',min:0,max:100,step:1,default:60,unit:'%',hint:'Snare/hat snap.'}, reverb(8), tune()],
  brassSection: [vol(), tone(72), {key:'power',label:'Power',min:0,max:100,step:1,default:70,unit:'%',hint:'Section power.'},{key:'bite',label:'Bite',min:0,max:100,step:1,default:55,unit:'%',hint:'Brassy bite.'}, reverb(20), tune()],
  riserSfx: [vol(), tone(70), {key:'intensity',label:'Intensity',min:0,max:100,step:1,default:65,unit:'%',hint:'Effect intensity.'},{key:'length',label:'Length',min:10,max:100,step:1,default:60,unit:'%',hint:'Effect length.'}, reverb(24), tune()],
};

const clampControl = (control, value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return control.default;
  return Math.min(control.max, Math.max(control.min, num));
};

export const INSTRUMENT_DEFAULTS = Object.fromEntries(
  Object.entries(INSTRUMENT_CONTROLS).map(([id, controls]) => [
    id,
    Object.fromEntries(controls.map(c => [c.key, c.default])),
  ])
);

function loadSettings() {
  const base = Object.fromEntries(
    Object.entries(INSTRUMENT_DEFAULTS).map(([id, values]) => [id, { ...values }])
  );
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    for (const [id, controls] of Object.entries(INSTRUMENT_CONTROLS)) {
      const saved = parsed[id];
      if (!saved || typeof saved !== 'object') continue;
      for (const control of controls) {
        if (saved[control.key] === undefined) continue;
        base[id][control.key] = clampControl(control, saved[control.key]);
      }
    }
  } catch {
    // Corrupt storage — fall back to defaults.
  }
  return base;
}

let settings = loadSettings();

function persist() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable or full — keep the in-memory settings.
  }
}

export function getInstrumentSettings(id) {
  return settings[id] || INSTRUMENT_DEFAULTS[id] || {};
}

export function updateInstrumentSetting(id, key, value) {
  const controls = INSTRUMENT_CONTROLS[id];
  if (!controls) return null;
  const control = controls.find(c => c.key === key);
  if (!control) return settings[id] || null;
  settings[id] = {
    ...(settings[id] || INSTRUMENT_DEFAULTS[id]),
    [key]: clampControl(control, value),
  };
  persist();
  return settings[id];
}

export function resetInstrumentSettings(id) {
  if (!INSTRUMENT_DEFAULTS[id]) return null;
  settings[id] = { ...INSTRUMENT_DEFAULTS[id] };
  persist();
  return settings[id];
}

export function formatControlValue(control, value) {
  const num = Math.round(Number(value) || 0);
  if (control.key === 'tune') {
    return `${num > 0 ? '+' : ''}${num}${control.unit || ''}`;
  }
  return `${num}${control.unit || ''}`;
}

export const SOUND_PRESETS = [
  { id: 'default', name: 'Default', apply: (defs) => ({ ...defs }) },
  { id: 'soft', name: 'Soft / Warm', apply: (defs) => ({ ...defs, volume: Math.max(40, (defs.volume||85)-10), tone: Math.max(0,(defs.tone||75)-18), reverb: Math.min(100,(defs.reverb||10)+10) }) },
  { id: 'bright', name: 'Bright / Sharp', apply: (defs) => ({ ...defs, tone: Math.min(100,(defs.tone||75)+18), brightness: Math.min(100,(defs.brightness||60)+20), attack: Math.min(100,(defs.attack||50)+10) }) },
  { id: 'cinematic', name: 'Cinematic', apply: (defs) => ({ ...defs, volume: Math.max(40,(defs.volume||85)-5), tone: Math.max(0,(defs.tone||75)-8), reverb: Math.min(100,(defs.reverb||10)+28), release: Math.min(100,(defs.release||50)+20), sustain: Math.min(100,(defs.sustain||50)+15) }) },
  { id: 'lofi', name: 'Lo-fi', apply: (defs) => ({ ...defs, tone: Math.max(0,(defs.tone||75)-25), brightness: Math.max(0,(defs.brightness||60)-25), reverb: Math.min(100,(defs.reverb||10)+8), volume: Math.max(35,(defs.volume||85)-8) }) },
];

export function applySoundPreset(instrumentId, presetId) {
  const defs = INSTRUMENT_DEFAULTS[instrumentId] || { volume: 85, tone: 75, reverb: 10, tune: 0 };
  const preset = SOUND_PRESETS.find(p => p.id === presetId) || SOUND_PRESETS[0];
  const base = { ...defs };
  const next = preset.apply(base);
  const allowed = new Set((INSTRUMENT_CONTROLS[instrumentId] || []).map(c => c.key));
  const cleaned = {};
  for (const c of (INSTRUMENT_CONTROLS[instrumentId] || [])) {
    const val = Object.prototype.hasOwnProperty.call(next, c.key) ? next[c.key] : (defs[c.key] ?? c.default);
    cleaned[c.key] = clampControl(c, val);
  }
  settings[instrumentId] = cleaned;
  persist();
  return cleaned;
}
