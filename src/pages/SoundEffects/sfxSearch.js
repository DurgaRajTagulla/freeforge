// Client-side semantic / similarity search for the built-in sound effects.
// Describes scenes ("running in the rain, suddenly shocked") and maps the
// meaning to real catalog sounds using concepts, synonyms, fuzzy tokens and
// category relevance. No network or model download required.

const normalize = (value) => String(value || '')
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const tokenize = (value) => normalize(value).split(' ').filter(Boolean);

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'so', 'then', 'than', 'too', 'also',
  'i', 'im', 'me', 'my', 'mine', 'myself', 'we', 'us', 'our', 'ours', 'you', 'your', 'yours',
  'he', 'him', 'his', 'she', 'her', 'hers', 'it', 'its', 'they', 'them', 'their', 'theirs',
  'this', 'that', 'these', 'those', 'there', 'here', 'where', 'when', 'while', 'as', 'at',
  'by', 'for', 'from', 'in', 'into', 'of', 'on', 'onto', 'to', 'with', 'within', 'without',
  'about', 'after', 'before', 'during', 'over', 'under', 'up', 'down', 'out', 'off', 'on',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had', 'do', 'does',
  'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
  'not', 'no', 'yes', 'very', 'really', 'just', 'some', 'any', 'all', 'every', 'each', 'much',
  'more', 'most', 'other', 'another', 'one', 'two', 'someone', 'somebody', 'something', 'anything',
  'want', 'wants', 'wanted', 'need', 'needs', 'needed', 'like', 'likes', 'looking', 'look', 'find',
  'give', 'gives', 'make', 'makes', 'making', 'let', 'lets', 'please', 'thanks', 'thank',
  'sound', 'sounds', 'effect', 'effects', 'sfx', 'audio', 'clip', 'clips', 'video', 'scene',
  'background', 'bgm', 'music', 'track', 'style', 'kind', 'type', 'thing', 'things', 'lot',
  'bit', 'little', 'big', 'small', 'people', 'person', 'someone', 'somewhere', 'something',
  'happening', 'happens', 'happen', 'moment', 'part', 'time', 'using', 'use', 'used',
  'story', 'stories', 'tale', 'tales',
]);

function stemWord(word) {
  let t = word;
  if (t.length <= 3) return t;
  if (t.endsWith('ies') && t.length > 4) {
    t = `${t.slice(0, -3)}y`;
  } else if (t.endsWith('ing') && t.length > 5) {
    t = t.slice(0, -3);
  } else if (t.endsWith('ied') && t.length > 4) {
    t = `${t.slice(0, -3)}y`;
  } else if (t.endsWith('ed') && t.length > 4) {
    t = t.slice(0, -2);
  } else if (t.endsWith('es') && t.length > 4) {
    t = /(ses|xes|zes|ches|shes)$/.test(t) ? t.slice(0, -2) : t.slice(0, -1);
  } else if (t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('us') && !t.endsWith('is') && t.length > 3) {
    t = t.slice(0, -1);
  }
  if (t.length > 3 && t[t.length - 1] === t[t.length - 2] && !/[lsz]/.test(t[t.length - 1])) {
    t = t.slice(0, -1);
  }
  return t;
}

function sameStem(a, b) {
  const sa = stemWord(a);
  const sb = stemWord(b);
  if (sa === sb) return true;
  if (sa.length >= 4 && `${sa}e` === sb) return true;
  if (sb.length >= 4 && `${sb}e` === sa) return true;
  return false;
}

function bigrams(word) {
  const set = new Set();
  for (let i = 0; i < word.length - 1; i += 1) set.add(word.slice(i, i + 2));
  return set;
}

function diceSets(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const gram of a) {
    if (b.has(gram)) shared += 1;
  }
  return (2 * shared) / (a.size + b.size);
}

// ---------------------------------------------------------------- concepts

const concept = (id, label, shortLabel, color, triggers, targets, extra = {}) => ({
  id,
  label,
  shortLabel,
  color,
  triggers,
  targets,
  phrases: extra.phrases || [],
  categories: extra.categories || {},
  weight: extra.weight || 1,
});

const CONCEPTS = [
  concept('running', 'Running & footsteps', 'Running', '#f59e0b', [
    'run', 'runs', 'ran', 'running', 'runnin', 'foot', 'feet', 'jog', 'jogs', 'jogging', 'jogged', 'jogger',
    'sprint', 'sprinting', 'sprinted', 'dash', 'dashing', 'dashed', 'race', 'racing', 'raced',
    'chase', 'chased', 'chasing', 'flee', 'fleeing', 'fled', 'escape', 'escaping', 'marathon',
    'runner', 'runners', 'walk', 'walks', 'walking', 'walked', 'hike', 'hiking', 'trek',
    'trekking', 'step', 'steps', 'stepping', 'footstep', 'footsteps', 'stroll', 'strolling',
  ], {
    footstep: 1, footsteps: 1, step: 0.92, wet: 0.45, floor: 0.3,
  }, {
    categories: { footsteps: 0.92 },
    phrases: ['on foot', 'going for a run', 'out for a run', 'going for a walk', 'walk in the park'],
  }),

  concept('rain', 'Rain & wet weather', 'Rain', '#38bdf8', [
    'rain', 'rains', 'rained', 'raining', 'rainy', 'rainin', 'rainstorm', 'rainstorms', 'rainfall',
    'drizzle', 'drizzling', 'downpour', 'monsoon', 'puddle', 'puddles', 'wet', 'soggy', 'damp',
    'muddy', 'stormy', 'weather',
  ], {
    rain: 1, thunder: 0.5, wet: 0.55, water: 0.35, window: 0.25, rooftop: 0.3, outside: 0.25,
    storm: 0.6, pouring: 0.6,
  }, {
    phrases: ['in the rain', 'rain on the roof', 'rain on window', 'rain shower', 'raining outside', 'rain storm'],
  }),

  concept('storm', 'Thunder & storms', 'Thunder', '#6366f1', [
    'storm', 'storms', 'stormy', 'thunderstorm', 'thunder', 'thunders', 'thundering', 'thunderclap',
    'lightning', 'tempest', 'rumble', 'rumbling', 'rumbled', 'cyclone', 'hurricane', 'tornado',
  ], {
    thunder: 1, thunderclap: 1, rain: 0.65, wind: 0.5, storm: 0.6,
  }),

  concept('shock', 'Shock & sudden surprise', 'Shocked', '#eab308', [
    'shock', 'shocks', 'shocked', 'shocking', 'surprise', 'surprises', 'surprised', 'surprising',
    'startle', 'startled', 'startling', 'scare', 'scared', 'scary', 'fright', 'frightened',
    'frightening', 'fear', 'fearful', 'afraid', 'sudden', 'suddenly', 'panic', 'panicked',
    'panicking', 'gasp', 'gasps', 'gasping', 'gasped', 'jumpscare', 'stunned', 'unexpected',
    'alarmed', 'alarming', 'shriek', 'shocked', 'bewildered', 'dismayed',
  ], {
    scream: 1, thunder: 0.82, heartbeat: 0.72, breath: 0.66, ooh: 0.64, explosion: 0.6,
    pain: 0.5, slam: 0.42, shot: 0.38, error: 0.28, glitch: 0.28, spring: 0.2,
  }, {
    phrases: ['out of nowhere', 'all of a sudden', 'jump scare', 'heart attack', 'caught off guard'],
    extra: { weight: 1.05 },
  }),

  concept('water', 'Water, waves & splashes', 'Water', '#0ea5e9', [
    'water', 'waters', 'watery', 'river', 'stream', 'creek', 'lake', 'pond', 'ocean', 'sea',
    'beach', 'wave', 'waves', 'splash', 'splashes', 'splashing', 'splashed', 'drip', 'drips',
    'dripping', 'dripped', 'leak', 'leaking', 'leaked', 'faucet', 'tap', 'fountain', 'bubble',
    'bubbles', 'bubbling', 'plop', 'plops', 'flow', 'flowing', 'tide', 'shore', 'waterfall',
    'bathtub', 'pool', 'swimming', 'swim', 'sink', 'drain', 'washing',
  ], {
    water: 1, splash: 0.96, wave: 0.92, waves: 0.92, ocean: 0.92, beach: 0.9, bubble: 0.9,
    bubbling: 0.9, plop: 0.86, flow: 0.86, shore: 0.85, wet: 0.55, washing: 0.65,
  }, {
    phrases: ['by the sea', 'at the beach', 'water splash', 'water drop'],
  }),

  concept('wind', 'Wind & breezes', 'Wind', '#94a3b8', [
    'wind', 'winds', 'windy', 'breeze', 'breezy', 'gust', 'gusts', 'gusting', 'gusty', 'blow',
    'blowing', 'blew', 'gale', 'whirlwind', 'air', 'breathe', 'breathing',
  ], {
    wind: 1, gusting: 0.9, blowing: 0.9, howling: 0.75,
  }),

  concept('fire', 'Fire & crackling', 'Fire', '#f97316', [
    'fire', 'fires', 'fireplace', 'campfire', 'bonfire', 'flame', 'flames', 'burning', 'burn',
    'burned', 'crackle', 'crackling', 'crackled', 'ember', 'embers', 'cozy', 'hearth', 'camping',
    'barbecue', 'bbq', 'grill', 'warm',
  ], {
    fireplace: 1, fire: 0.95, crackle: 0.9, crackling: 0.9, burning: 0.85, warm: 0.4,
  }, {
    phrases: ['by the fire', 'camp fire', 'open fire'],
  }),

  concept('birds', 'Birds & chirping', 'Birds', '#22c55e', [
    'bird', 'birds', 'chirp', 'chirps', 'chirping', 'chirped', 'tweet', 'tweets', 'tweeting',
    'sparrow', 'robin', 'flock', 'pigeon', 'cuckoo',
  ], {
    bird: 1, chirping: 0.95, chirp: 0.95, morning: 0.65, outside: 0.5,
  }, {
    phrases: ['birds singing', 'birds chirping', 'bird song'],
  }),

  concept('nature', 'Nature & outdoors', 'Nature', '#16a34a', [
    'nature', 'natural', 'outdoors', 'outdoor', 'outside', 'forest', 'woods', 'woodland',
    'jungle', 'park', 'countryside', 'wilderness', 'garden', 'meadow', 'hill', 'hills',
    'mountain', 'mountains', 'picnic', 'wild', 'rural', 'village',
  ], {
    bird: 0.9, chirping: 0.9, wind: 0.85, rain: 0.8, thunder: 0.7, water: 0.7, wave: 0.65,
    fire: 0.7, ocean: 0.65, ambience: 0.65, morning: 0.5,
  }, {
    categories: { nature: 1 },
  }),

  concept('traffic', 'City, traffic & street', 'Traffic', '#64748b', [
    'traffic', 'street', 'streets', 'road', 'roads', 'highway', 'city', 'urban', 'construction',
    'cars', 'vehicle', 'vehicles', 'driving', 'drive', 'taxi', 'bus', 'truck', 'commute',
    'intersection', 'downtown', 'sidewalk', 'crosswalk', 'jam', 'congestion', 'metropolis',
  ], {
    traffic: 1, highway: 0.95, construction: 0.95, street: 0.85, ambience: 0.35, car: 0.7,
    outdoor: 0.2,
  }, {
    phrases: ['city street', 'busy street', 'road trip', 'traffic jam', 'construction site'],
  }),

  concept('car', 'Car doors & driving', 'Car', '#71717a', [
    'car', 'cars', 'vehicle', 'vehicles', 'driving', 'drive', 'garage', 'taxi', 'bus', 'truck',
    'commute', 'parking', 'driver', 'passenger',
  ], {
    car: 1, traffic: 0.75, highway: 0.75, street: 0.6,
  }, {
    phrases: ['car door', 'get in the car', 'get out of the car'],
  }),

  concept('door', 'Doors, gates & knocking', 'Door', '#a855f7', [
    'door', 'doors', 'doorway', 'doorway', 'gate', 'gates', 'entrance', 'enter', 'entering',
    'entered', 'exit', 'exiting', 'leave', 'leaving', 'creak', 'creaks', 'creaking', 'squeak',
    'squeaks', 'squeaking', 'squeaky', 'knock', 'knocks', 'knocking', 'knocked', 'microwave',
    'latch', 'doorbell',
  ], {
    door: 1, gate: 0.9, microwave: 0.85, creak: 0.82, squeak: 0.82, latch: 0.8, knock: 0.72,
    creaking: 0.82, squeaking: 0.82, knocking: 0.72,
  }, {
    phrases: ['front door', 'back door', 'car door', 'door bell', 'knock on the door'],
  }),

  concept('openclose', 'Opening & closing', 'Open / close', '#c084fc', [
    'open', 'opens', 'opening', 'opened', 'close', 'closes', 'closing', 'closed', 'shut', 'shuts',
    'shutting', 'slam', 'slams', 'slamming', 'slammed', 'door', 'doors', 'microwave', 'gate',
    'lid', 'drawer', 'cabinet', 'book', 'box',
  ], {
    open: 1, opening: 1, opened: 1, close: 1, closing: 1, closed: 1, shut: 1, shutting: 1,
    slam: 0.85, slams: 0.85, slamming: 0.85, slammed: 0.85, door: 0.45, doors: 0.45,
    microwave: 0.5, gate: 0.5, book: 0.42, box: 0.42, latch: 0.5, zipper: 0.42, lid: 0.5,
    drawer: 0.5, cabinet: 0.5,
  }, {
    phrases: ['open the door', 'close the door', 'open a book', 'close a book', 'open the box', 'close the box', 'shut the door', 'door slam'],
  }),

  concept('keys', 'Keys & locks', 'Keys', '#eab308', [
    'key', 'keys', 'keychain', 'keyring', 'unlock', 'unlocks', 'unlocking', 'unlocked', 'lock',
    'locks', 'locking', 'locked', 'padlock', 'deadbolt', 'latch',
  ], {
    key: 1, keys: 1, lock: 1, unlock: 0.9, latch: 0.75, door: 0.25,
  }, {
    phrases: ['house key', 'car key', 'key ring', 'turn the key'],
  }),

  concept('bell', 'Bells, gongs & chimes', 'Bell', '#f59e0b', [
    'bell', 'bells', 'gong', 'gongs', 'chime', 'chimes', 'chiming', 'ring', 'rings', 'ringing',
    'rang', 'ding', 'dong', 'church', 'temple', 'schoolbell', 'buzzer', 'alarm',
  ], {
    bell: 1, gong: 1, ring: 0.9, chime: 0.9, ding: 0.78, dong: 0.78,
  }, {
    phrases: ['school bell', 'door bell', 'church bell'],
  }),

  concept('paper', 'Books, paper & office', 'Paper & books', '#fbbf24', [
    'paper', 'papers', 'book', 'books', 'page', 'pages', 'notebook', 'letter', 'letters',
    'envelope', 'newspaper', 'magazine', 'office', 'stationery', 'scissors', 'stapler', 'tape',
    'document', 'documents', 'file', 'files', 'folder', 'study', 'studying', 'school',
    'classroom', 'library', 'exam', 'reading', 'read', 'write', 'writing', 'wrote', 'draw',
    'drawing', 'sketch', 'craft', 'crafts', 'mail', 'desk', 'homework', 'printer', 'printing',
  ], {
    paper: 1, papers: 1, book: 1, books: 1, page: 0.95, scissors: 0.98, stapler: 0.98, tape: 0.98,
    stationery: 0.9, flip: 0.65, rustle: 0.5, letter: 0.65,
  }, {
    phrases: ['turn the page', 'flip a page', 'open a book', 'close a book', 'read a book'],
  }),

  concept('clock', 'Clocks & ticking', 'Clock', '#f59e0b', [
    'clock', 'clocks', 'ticking', 'tick', 'ticks', 'ticked', 'timer', 'countdown', 'deadline',
    'waiting', 'wait', 'waited', 'alarm',
  ], {
    ticking: 1, clock: 1, tick: 0.95, ticker: 0.9,
  }, {
    phrases: ['clock ticking', 'tick tock'],
  }),

  concept('switch', 'Light switches', 'Switch', '#38bdf8', [
    'switch', 'switches', 'switching', 'lamp', 'lamps', 'lights', 'toggle', 'toggling', 'electric',
    'electricity', 'power', 'flicker', 'flickering',
  ], {
    switch: 1, click: 0.75, toggle: 0.9, wall: 0.8, light: 0.5,
  }, {
    phrases: ['light switch', 'turn on the light', 'turn off the light', 'turn on light', 'turn off light', 'turn the lights on', 'turn the lights off', 'turn on the lights', 'turn off the lights'],
  }),

  concept('kitchen', 'Kitchen & cooking', 'Cooking', '#f97316', [
    'kitchen', 'kitchens', 'cook', 'cooks', 'cooking', 'cooked', 'chef', 'bake', 'baking', 'baked',
    'meal', 'meals', 'dinner', 'lunch', 'breakfast', 'supper', 'recipe', 'recipes', 'pot', 'pots',
    'pan', 'pans', 'frying', 'boil', 'boiling', 'chop', 'chops', 'chopping', 'chopped', 'cut',
    'cutting', 'slice', 'slicing', 'sliced', 'knife', 'knives', 'cleaver', 'dish', 'dishes',
    'plate', 'plates', 'fork', 'forks', 'spoon', 'spoons', 'cutlery', 'table', 'restaurant',
    'dine', 'dining', 'catering', 'takeout', 'waiter', 'waitress',
  ], {
    kitchen: 1, knives: 1, knife: 1, pot: 1, dish: 0.93, dishes: 0.93, plate: 0.93, plates: 0.93,
    cutlery: 0.95, fork: 0.9, cleaver: 0.9, chop: 0.9, chopping: 0.9, slice: 0.9, slicing: 0.9,
    appliance: 0.7, table: 0.55,
  }, {
    categories: { food: 0.34 },
    phrases: ['cook dinner', 'cook a meal', 'make dinner', 'prepare food', 'set the table'],
  }),

  concept('eating', 'Eating & food', 'Eating', '#fb923c', [
    'eat', 'eats', 'eating', 'ate', 'eaten', 'food', 'foods', 'hungry', 'hunger', 'snack',
    'snacks', 'bite', 'bites', 'biting', 'bit', 'crunch', 'crunchy', 'crunches', 'munch',
    'munching', 'chew', 'chewed', 'chewing', 'cafeteria', 'meal', 'meals', 'dinner', 'lunch',
    'breakfast', 'supper', 'appetite', 'delicious', 'tasty', 'apple', 'lunchtime', 'dinnertime',
  ], {
    eating: 1, crunch: 1, crunchy: 1, munching: 1, munch: 0.95, bite: 0.95, chewing: 0.9,
    apple: 0.88, food: 0.5,
  }, {
    categories: { food: 0.36 },
    phrases: ['eating food', 'having a snack', 'take a bite', 'bite into'],
  }),

  concept('drinking', 'Drinking & sipping', 'Drinking', '#06b6d4', [
    'drink', 'drinks', 'drinking', 'drank', 'drunk', 'sip', 'sips', 'sipping', 'sipped', 'gulp',
    'gulps', 'gulping', 'swallow', 'swallowing', 'swallowed', 'thirsty', 'thirst', 'beverage',
    'beverages', 'coffee', 'tea', 'juice', 'soda', 'beer', 'cocktail', 'pub',
    'mug', 'cup', 'cups', 'refreshing',
  ], {
    drinking: 1, sip: 0.95, sipping: 0.95, gulping: 0.95, water: 0.75, cup: 0.75, table: 0.4,
  }, {
    phrases: ['drink water', 'glass of water', 'cup of coffee', 'having a drink', 'sip of water'],
  }),

  concept('toilet', 'Toilet & bathroom', 'Toilet', '#22d3ee', [
    'toilet', 'toilets', 'flush', 'flushes', 'flushing', 'flushed', 'bathroom', 'restroom',
    'washroom', 'loo', 'lavatory', 'pee', 'urinal', 'plumbing', 'potty',
  ], {
    toilet: 1, flush: 1, flushing: 1,
  }, {
    phrases: ['flush the toilet', 'go to the bathroom', 'use the restroom'],
  }),

  concept('fabric', 'Cloth, bags & packaging', 'Fabric & bags', '#ec4899', [
    'cloth', 'clothes', 'clothing', 'fabric', 'fabrics', 'launder', 'laundry', 'rustle',
    'rustling', 'rustled', 'belt', 'belts', 'leather', 'velcro', 'zipper', 'zippers', 'zip',
    'zips', 'wardrobe', 'dressing', 'pocket', 'pockets', 'jacket', 'bag', 'bags', 'plastic',
    'wrapper', 'wrappers', 'packaging', 'package', 'crinkle', 'crinkling', 'crinkly',
    'shopping', 'groceries', 'grocery', 'supermarket', 'unpack', 'unwrap', 'unwrapping', 'sack',
    'backpack', 'luggage', 'suitcase', 'briefcase',
  ], {
    cloth: 0.95, clothes: 0.9, fabric: 0.95, rustle: 0.9, plastic: 1, bag: 0.9, crinkle: 1,
    wrapper: 1, zipper: 1, velcro: 1, belt: 0.85, leather: 0.78, packaging: 0.95, moving: 0.35,
    zip: 0.9, pack: 0.4,
  }, {
    phrases: ['plastic bag', 'shopping bag', 'chip bag', 'wrapping paper', 'zip up'],
  }),

  concept('laugh', 'Laughter, cheering & applause', 'Cheers & laughs', '#f472b6', [
    'laugh', 'laughs', 'laughing', 'laughed', 'laughter', 'giggle', 'giggles', 'giggling',
    'giggly', 'funny', 'joke', 'jokes', 'humorous', 'happy', 'happiness', 'joy', 'joyful',
    'cheer', 'cheers', 'cheering', 'cheered', 'applause', 'applaud', 'clap', 'claps', 'clapping',
    'clapped', 'crowd', 'crowded', 'audience', 'party', 'parties', 'celebrate', 'celebration',
    'festival', 'birthday', 'concert', 'fan', 'fans', 'comedy', 'lol', 'haha',
  ], {
    laughter: 1, giggling: 1, laugh: 0.98, applause: 1, cheering: 0.95, crowd: 0.9, cheer: 0.9,
  }, {
    phrases: ['group laugh', 'crowd cheering', 'standing ovation', 'birthday party'],
  }),

  concept('scream', 'Screams & horror mood', 'Scream', '#dc2626', [
    'scream', 'screams', 'screaming', 'screamed', 'shriek', 'shrieks', 'shrieking', 'yell',
    'yells', 'yelling', 'yelled', 'horror', 'scary', 'terrified', 'terror', 'nightmare',
    'nightmares', 'ghost', 'ghosts', 'monster', 'monsters', 'haunted', 'creepy', 'eerie',
    'spooky', 'dark', 'darkness', 'night', 'midnight', 'thriller', 'eerie', 'zombie',
    'zombies', 'undead', 'apocalypse', 'apocalyptic', 'outbreak', 'infected', 'infection',
    'poltergeist', 'demon', 'devil', 'possessed',
  ], {
    scream: 1, heartbeat: 0.72, breath: 0.55, creak: 0.55, wind: 0.5, thunder: 0.45,
    howl: 0.6, ooh: 0.35,
  }, {
    phrases: ['at night', 'middle of the night', 'haunted house', 'scary movie', 'horror movie'],
    weight: 0.85,
  }),

  concept('pain', 'Pain, hits & fights', 'Pain & fight', '#ef4444', [
    'pain', 'pains', 'painful', 'hurt', 'hurts', 'hurting', 'ouch', 'injury', 'injuries',
    'injured', 'wound', 'wounded', 'accident', 'fall', 'falls', 'falling', 'fell', 'trip',
    'trips', 'tripped', 'slip', 'slipped', 'punch', 'punches', 'punching', 'punched', 'slap',
    'slaps', 'slapping', 'kick', 'kicks', 'kicking', 'fight', 'fights', 'fighting', 'fought',
    'beat', 'beating', 'box', 'boxing', 'wrestle', 'wrestling', 'body', 'bruise', 'sore',
    'attack', 'attacks', 'attacked', 'attacking', 'ambush', 'ambushed', 'assault', 'assaulted',
    'raid', 'raided', 'invasion', 'invaded', 'strike', 'struck',
  ], {
    hurt: 1, pain: 0.98, grunt: 0.88, punch: 1, hit: 0.85, thud: 0.85, body: 0.8, slam: 0.6,
    impact: 0.4,
  }, {
    phrases: ['fell down', 'got hurt', 'in pain', 'street fight'],
  }),

  concept('breathing', 'Breathing & panting', 'Breathing', '#38bdf8', [
    'breath', 'breaths', 'breathe', 'breathing', 'breathed', 'pant', 'pants', 'panting',
    'panted', 'gasp', 'gasps', 'gasping', 'gasped', 'inhale', 'inhaling', 'exhale', 'exhaling',
    'sigh', 'sighs', 'sighing', 'sighed', 'tired', 'exhausted', 'winded', 'relieved', 'relief',
    'anxious', 'anxiety', 'nervous', 'stress', 'stressed', 'asthma', 'yoga',
  ], {
    breath: 1, sniff: 0.5, cough: 0.45, heartbeat: 0.55,
  }, {
    phrases: ['out of breath', 'short of breath', 'catch my breath', 'catch breath', 'heavy breathing', 'run out of breath'],
  }),

  concept('heartbeat', 'Heartbeat & tension', 'Heartbeat', '#e11d48', [
    'heart', 'hearts', 'heartbeat', 'heartbeats', 'pulse', 'pulses', 'pulsing', 'nervous',
    'anxiety', 'anxious', 'tension', 'tense', 'suspense', 'suspenseful', 'stressed', 'stress',
    'panic', 'scared', 'fear', 'love', 'romantic', 'romance', 'crush', 'excited', 'excitement',
    'anticipation', 'adrenaline', 'alive', 'pounding',
  ], {
    heartbeat: 1, fast: 0.35, slow: 0.35,
  }, {
    phrases: ['heart racing', 'heart pounding', 'heart beating', 'fast heartbeat', 'slow heartbeat'],
  }),

  concept('sneeze', 'Sneezes, coughs & colds', 'Sneeze & cough', '#14b8a6', [
    'sneeze', 'sneezes', 'sneezing', 'sneezed', 'cough', 'coughs', 'coughing', 'coughed',
    'cold', 'flu', 'allergy', 'allergies', 'sick', 'illness', 'sniff', 'sniffs', 'sniffing',
    'sniffle', 'sniffles', 'nasal', 'spray', 'tissue', 'tissues', 'sick', 'ill',
  ], {
    sneeze: 1, cough: 1, sniff: 0.95, nasal: 0.95, spray: 0.8,
  }, {
    phrases: ['caught a cold', 'runny nose', 'nasal spray'],
  }),

  concept('burp', 'Burps & spits', 'Burp', '#84cc16', [
    'burp', 'burps', 'burping', 'burped', 'belch', 'belching', 'spit', 'spits', 'spitting',
    'spat', 'gross', 'rude', 'disgusting', 'mucus', 'silly', 'prank', 'prankster',
  ], {
    burp: 1, spit: 1, quirky: 0.35,
  }, {
    phrases: ['burp out loud'],
  }),

  concept('sleep', 'Sleep & snoring', 'Sleep', '#818cf8', [
    'sleep', 'sleeps', 'sleeping', 'slept', 'sleepy', 'snore', 'snores', 'snoring', 'snored',
    'dream', 'dreams', 'dreaming', 'nap', 'napping', 'bedtime', 'insomnia', 'bed', 'pillow',
  ], {
    snore: 1, breath: 0.45, slow: 0.25,
  }, {
    phrases: ['fall asleep', 'fast asleep', 'snoring loudly'],
  }),

  concept('dog', 'Dogs & barks', 'Dog', '#a16207', [
    'dog', 'dogs', 'puppy', 'puppies', 'bark', 'barks', 'barking', 'barked', 'woof', 'howl',
    'howls', 'howling', 'howled', 'wolf', 'wolves', 'coyote', 'animal', 'animals', 'pet',
    'pets', 'hound', 'terrier', 'pup',
  ], {
    dog: 1, bark: 1, howling: 0.95, howl: 0.95,
  }, {
    phrases: ['dog barking', 'dog barks', 'wolf howl'],
  }),

  concept('impact', 'Impacts, hits & slams', 'Impact', '#f43f5e', [
    'impact', 'impacts', 'hit', 'hits', 'hitting', 'thud', 'thuds', 'smack', 'smacks', 'bump',
    'bumps', 'bumping', 'drop', 'drops', 'dropping', 'dropped', 'slam', 'slams', 'slamming',
    'slammed', 'crash', 'crashes', 'crashing', 'crashed', 'bang', 'bangs', 'banging', 'clunk',
    'strike', 'strikes', 'striking', 'hammer', 'hammering', 'punch', 'smash', 'bump',
  ], {
    impact: 1, hit: 0.95, slam: 0.95, thud: 0.95, punch: 0.9, knock: 0.72, clang: 0.55,
    strike: 0.85, hammer: 0.8, bang: 0.85, smack: 0.9,
  }, {
    phrases: ['fall down', 'drop something', 'something fell'],
  }),

  concept('explosion', 'Explosions & blasts', 'Explosion', '#ea580c', [
    'explosion', 'explosions', 'explode', 'explodes', 'exploding', 'exploded', 'bomb', 'bombs',
    'bombing', 'blast', 'blasts', 'blasting', 'blasted', 'boom', 'booms', 'dynamite', 'grenade',
    'firecracker', 'firecrackers', 'fireworks', 'cannon', 'detonate', 'detonation', 'explosive',
  ], {
    explosion: 1, blast: 0.95, bang: 0.85, shot: 0.55, thunder: 0.35,
  }, {
    phrases: ['blow up', 'blows up', 'blew up', 'bomb blast'],
  }),

  concept('gun', 'Gunshots & shots', 'Gunshot', '#991b1b', [
    'gun', 'guns', 'gunshot', 'gunshots', 'shot', 'shots', 'shoot', 'shoots', 'shooting',
    'shot', 'bullet', 'bullets', 'rifle', 'pistol', 'revolver', 'sniper', 'firearm', 'weapon',
    'weapons', 'shooter', 'trigger',
  ], {
    shot: 1, gunshot: 1, bang: 0.9, firecracker: 0.9,
  }, {
    phrases: ['gun shot', 'fire a gun', 'shoot a gun'],
  }),

  concept('glass', 'Glass, cups & toasts', 'Glass', '#38bdf8', [
    'glass', 'glasses', 'wine', 'champagne', 'toast', 'toasting', 'toasted', 'cheers', 'bottle',
    'bottles', 'cup', 'cups', 'clink', 'clinks', 'clinking', 'clinked', 'break', 'breaks',
    'breaking', 'broke', 'broken', 'smash', 'smashes', 'smashing', 'smashed', 'shatter',
    'shattering', 'shattered', 'fragile', 'porcelain', 'ceramic',
  ], {
    glass: 1, clink: 1, clinking: 1, tap: 0.7, plate: 0.5, dishes: 0.4,
  }, {
    phrases: ['wine glass', 'glass of wine', 'make a toast', 'raise a glass', 'glass breaking'],
  }),

  concept('metal', 'Metal, chains & mining', 'Metal', '#94a3b8', [
    'metal', 'metals', 'metallic', 'clang', 'clangs', 'clanging', 'clank', 'clanks', 'clanking',
    'hammer', 'hammers', 'anvil', 'iron', 'steel', 'chain', 'chains', 'handcuffs', 'handcuff',
    'prison', 'jail', 'mining', 'mine', 'miner', 'miners', 'pickaxe', 'pickaxes', 'forge',
    'blacksmith', 'workshop', 'factory', 'machinery', 'industrial', 'sword', 'armor',
  ], {
    metal: 1, clang: 1, clank: 0.98, chain: 1, pickaxe: 1, strike: 0.82, clink: 0.65,
    machine: 0.5, tool: 0.5, blade: 0.45,
  }, {
    phrases: ['metal clang', 'chain rattle', 'iron gate'],
  }),

  concept('wood', 'Wood, knocking & creaks', 'Wood', '#b45309', [
    'wood', 'wooden', 'plank', 'planks', 'block', 'blocks', 'timber', 'lumber', 'carpenter',
    'carpentry', 'furniture', 'crate', 'crates', 'box', 'boxes', 'woodwork', 'knock', 'knocks',
    'knocking', 'knocked', 'creak', 'creaks', 'creaking', 'creaked', 'floorboard', 'floorboards',
  ], {
    wood: 1, wooden: 1, knock: 0.95, knocking: 0.95, clack: 0.95, clacking: 0.95, plank: 1,
    creak: 0.9, creaking: 0.9, block: 0.85, box: 0.85, woodwork: 0.9,
  }, {
    phrases: ['knock on wood', 'wooden door', 'wooden floor', 'wooden box', 'knock on the door'],
  }),

  concept('stone', 'Stones & rocks', 'Stone', '#78716c', [
    'stone', 'stones', 'rock', 'rocks', 'rocky', 'pebble', 'pebbles', 'boulder', 'cave',
    'quarry', 'gravel', 'cobblestone', 'mountain', 'mountains', 'cliff', 'brick', 'bricks',
  ], {
    stone: 1, stones: 1, pickaxe: 0.55, clink: 0.55, clack: 0.4,
  }, {
    phrases: ['stone wall', 'rocks falling', 'cave echo'],
  }),

  concept('whoosh', 'Whooshes, swings & action', 'Whoosh', '#22d3ee', [
    'whoosh', 'whooshes', 'swoosh', 'swooshes', 'swish', 'swishes', 'swishing', 'swipe',
    'swipes', 'swing', 'swings', 'swinging', 'swung', 'sword', 'swords', 'blade', 'blades',
    'slash', 'slashes', 'slashing', 'throw', 'throws', 'throwing', 'thrown', 'toss',
    'movement', 'motion', 'move', 'moving', 'fly', 'flying', 'flew', 'zoom', 'whip', 'staff',
    'stick', 'bat', 'magic', 'magical', 'superhero',
  ], {
    whoosh: 1, swish: 1, swishes: 1, air: 0.95, blade: 0.92, knife: 0.75, stick: 0.8,
    cloth: 0.55, burst: 0.65, move: 0.5, movement: 0.5,
  }, {
    phrases: ['sword fight', 'sword swing', 'fly by', 'passing by'],
  }),

  concept('money', 'Money & coins', 'Money', '#eab308', [
    'money', 'cash', 'coin', 'coins', 'bills', 'bill', 'wallet', 'pay', 'pays', 'paying', 'paid',
    'payment', 'payments', 'buy', 'buys', 'buying', 'bought', 'purchase', 'purchases', 'shop',
    'store', 'rich', 'treasure', 'jackpot', 'prize', 'prizes', 'reward', 'rewards', 'salary',
    'bank', 'atm', 'finance', 'expensive', 'gold', 'change', 'tip', 'tipping', 'payday',
  ], {
    coin: 1, coins: 1, money: 1, bills: 1, bill: 0.9, wallet: 1, pouch: 0.9, cash: 0.9,
  }, {
    phrases: ['pay money', 'paper money', 'coin drop', 'gold coins'],
  }),

  concept('casino', 'Cards, dice & casino', 'Cards & dice', '#dc2626', [
    'casino', 'casinos', 'poker', 'card', 'cards', 'deck', 'decks', 'shuffle', 'shuffles',
    'shuffling', 'shuffled', 'deal', 'deals', 'dealing', 'dealt', 'dice', 'die', 'gamble',
    'gambler', 'gambling', 'bet', 'bets', 'betting', 'wager', 'wagers',
    'blackjack', 'roulette', 'bingo', 'boardgame', 'tabletop', 'luck', 'lucky', 'game', 'games',
    'gaming',
  ], {
    casino: 1, card: 1, cards: 1, chips: 0.95, chip: 0.95, dice: 1, die: 0.95, shuffle: 0.9,
    fan: 0.7, throw: 0.5, coin: 0.4,
  }, {
    phrases: ['board game', 'card game', 'roll the dice', 'poker chips', 'casino chips', 'betting chips', 'stack chips', 'video game', 'game night'],
  }),

  concept('bubble', 'Bubbles, pops & toys', 'Bubbles & pops', '#f472b6', [
    'bubble', 'bubbles', 'bubblewrap', 'pop', 'pops', 'popping', 'popped', 'balloon', 'balloons',
    'fidget', 'spinner', 'toy', 'toys', 'playful', 'kids', 'children', 'child', 'baby',
    'playtime', 'bubblewrap',
  ], {
    bubble: 1, pop: 0.95, fidget: 1, spinner: 1, quirky: 0.6, spring: 0.35, boing: 0.35,
    bubbles: 1,
  }, {
    phrases: ['bubble wrap', 'fidget spinner', 'pop it', 'bubble pop'],
  }),

  concept('spring', 'Springs, bounces & cartoon', 'Cartoon boing', '#f59e0b', [
    'spring', 'springs', 'springy', 'boing', 'bounce', 'bounces', 'bouncing', 'bounced',
    'bouncy', 'cartoon', 'comic', 'slapstick', 'silly', 'goofy', 'prank', 'pranks', 'jump',
    'jumps', 'jumping', 'jumped', 'jumpy', 'comical', 'rubber',
  ], {
    spring: 1, boing: 1, bounce: 1, quirky: 0.65, weird: 0.55,
  }, {
    phrases: ['jack in the box', 'boing sound', 'bounce back'],
  }),

  concept('camera', 'Cameras & photos', 'Camera', '#38bdf8', [
    'camera', 'cameras', 'photo', 'photos', 'photograph', 'photographs', 'photography',
    'photographer', 'picture', 'pictures', 'selfie', 'selfies', 'shutter', 'shutters', 'dslr',
    'lens', 'snapshot', 'vlog', 'vlogging', 'vlogger', 'filming', 'photoshoot', 'polaroid',
  ], {
    camera: 1, shutter: 1, dslr: 1, photo: 0.6,
  }, {
    phrases: ['take a photo', 'take a picture', 'camera shutter', 'photo shoot'],
  }),

  concept('phone', 'Phones & calls', 'Phone', '#3b82f6', [
    'phone', 'phones', 'telephone', 'handset', 'landline', 'keypad', 'dial', 'dialing', 'dialed',
    'call', 'calls', 'calling', 'called', 'mobile', 'smartphone', 'cellphone', 'voicemail',
    'receiver', 'hangup',
  ], {
    phone: 1, handset: 1, keypress: 0.7,
  }, {
    phrases: ['phone call', 'answer the phone', 'phone ringing', 'hang up'],
  }),

  concept('computer', 'UI, clicks & computers', 'UI & clicks', '#60a5fa', [
    'computer', 'computers', 'laptop', 'laptops', 'desktop', 'pc', 'ui', 'interface', 'app',
    'apps', 'application', 'button', 'buttons', 'menu', 'menus', 'click', 'clicks', 'clicking',
    'clicked', 'mouse', 'cursor', 'screen', 'screens', 'digital', 'tech', 'technology',
    'software', 'website', 'web', 'online', 'notification', 'notifications', 'alert', 'alerts',
    'error', 'errors', 'glitch', 'glitches', 'loading', 'download', 'downloads', 'upload',
    'uploading', 'scroll', 'scrolling', 'select', 'selecting', 'selection', 'maximize',
    'minimize', 'popup', 'tap', 'tapping', 'tap', 'press', 'pressing', 'device',
  ], {
    ui: 1, interface: 1, click: 1, mouse: 0.95, button: 0.9, error: 0.98, glitch: 0.98,
    scroll: 0.92, select: 0.85, toggle: 0.88, maximize: 0.85, minimize: 0.85, tick: 0.7,
    bong: 0.7, pluck: 0.55, question: 0.5,
  }, {
    phrases: ['mouse click', 'button press', 'computer screen', 'error message'],
  }),

  concept('typing', 'Typing & keyboards', 'Typing', '#818cf8', [
    'type', 'types', 'typing', 'typed', 'typist', 'keyboard', 'keyboards', 'keystroke',
    'keystrokes', 'keypress', 'keypresses', 'keypressed', 'code', 'coding', 'coder', 'programmer',
    'programming', 'developer', 'develop', 'laptop', 'email', 'chat', 'chatting', 'message',
    'messaging', 'texting', 'gamer', 'essay', 'report',
  ], {
    keyboard: 1, typing: 1, keypress: 1, press: 0.85, keystroke: 0.95,
  }, {
    phrases: ['key press', 'key presses', 'mechanical keyboard', 'typing on a keyboard', 'typing on keyboard', 'typing fast'],
  }),

  concept('jingles', 'Jingles, logos & game music', 'Jingles & music', '#8b5cf6', [
    'jingle', 'jingles', 'music', 'tune', 'tunes', 'melody', 'melodies', 'song', 'songs',
    'soundtrack', 'theme', 'intro', 'outro', 'logo', 'sting', 'stings', 'fanfare', 'retro',
    'arcade', '8bit', 'nes', 'sax', 'saxophone', 'steel', 'steeldrum', 'pizza', 'gaming',
    'pixel', 'chiptune', 'victory', 'win', 'winner', 'success', 'reward', 'levelup', 'reveal',
    'startup', 'party', 'parties', 'birthday', 'birthdays', 'celebrate', 'celebration', 'festival',
  ], {
    jingle: 1, music: 1, nes: 1, sax: 1, steel: 1, pizza: 1, hit: 0.35,
  }, {
    categories: { jingles: 1 },
    phrases: ['game music', 'logo intro', 'intro music', 'outro music', '8 bit', 'level up', 'you win'],
  }),

  concept('success', 'Wins & success', 'Success', '#22c55e', [
    'win', 'wins', 'winning', 'won', 'winner', 'winners', 'victory', 'victorious', 'success',
    'successful', 'succeed', 'succeeded', 'achieve', 'achieved', 'achievement', 'complete',
    'completed', 'finish', 'finished', 'pass', 'passed', 'correct', 'reward', 'prize', 'levelup',
    'jackpot', 'amazing', 'awesome', 'perfect', 'congratulations', 'congrats', 'champion',
  ], {
    confirmation: 1, jingle: 0.9, coin: 0.84, maximize: 0.5, spring: 0.35,
  }, {
    phrases: ['level up', 'well done', 'good job', 'you win', 'i won', 'mission complete', 'game over win'],
  }),

  concept('error', 'Errors & failures', 'Error', '#ef4444', [
    'error', 'errors', 'fail', 'fails', 'failing', 'failed', 'failure', 'wrong', 'mistake',
    'mistakes', 'denied', 'deny', 'warning', 'warn', 'bug', 'bugs', 'glitch', 'lose', 'loses',
    'lost', 'defeat', 'gameover', 'fatal', 'invalid', 'blocked', 'forbidden', 'cancel',
    'cancelled', 'declined',
  ], {
    error: 1, glitch: 1, ui: 0.45, minimize: 0.3,
  }, {
    phrases: ['game over', 'access denied', 'not allowed', 'try again', 'error message'],
  }),

  concept('suspense', 'Suspense & tension', 'Suspense', '#7c3aed', [
    'suspense', 'suspenseful', 'tense', 'tension', 'thriller', 'dramatic', 'drama', 'dread',
    'ominous', 'mysterious', 'mystery', 'detective', 'investigation', 'investigate', 'danger',
    'dangerous', 'stalker', 'stalking', 'hiding', 'hide', 'sneaking', 'sneak', 'chase', 'hunted',
  ], {
    heartbeat: 0.95, breath: 0.55, wind: 0.4, creak: 0.65, thunder: 0.5, ticking: 0.65,
    clock: 0.55, door: 0.3,
  }, {
    phrases: ['hide and seek', 'cat and mouse', 'suspense music'],
  }),

  concept('love', 'Romance & heartbeat', 'Romance', '#f472b6', [
    'love', 'loved', 'loving', 'romantic', 'romance', 'date', 'dating', 'valentine', 'valentines',
    'wedding', 'marry', 'marriage', 'kiss', 'kisses', 'crush', 'affection', 'cute', 'sweet',
    'anniversary', 'couple', 'girlfriend', 'boyfriend', 'flirt', 'flirting',
  ], {
    heartbeat: 1, bell: 0.65, breath: 0.5, jingle: 0.25, romantic: 0.4,
  }, {
    phrases: ['in love', 'first date', 'falling in love'],
  }),

  concept('magic', 'Magic & fantasy', 'Magic', '#a855f7', [
    'magic', 'magical', 'fairy', 'fantasy', 'spell', 'spells', 'wizard', 'witch', 'enchant',
    'enchanted', 'sparkle', 'sparkles', 'twinkle', 'twinkling', 'fairy tale', 'fairy tale',
    'mermaid', 'unicorn', 'wish', 'wishes', 'mystic', 'mystical', 'potion',
  ], {
    quirky: 0.75, spring: 0.65, bell: 0.55, jingle: 0.5, bubble: 0.5, boing: 0.5,
  }, {
    categories: { jingles: 0.28 },
    phrases: ['fairy tale', 'magic spell', 'magic wand'],
  }),

  concept('calm', 'Calm & relaxing', 'Calm', '#34d399', [
    'calm', 'peaceful', 'peace', 'relax', 'relaxing', 'relaxed', 'serene', 'serenity', 'tranquil',
    'gentle', 'soft', 'quiet', 'meditation', 'meditate', 'mindfulness', 'spa', 'unwind', 'soothing',
    'soothe', 'chill', 'lofi', 'cozy', 'sleepy', 'bedtime', 'breeze',
  ], {
    bird: 0.95, chirping: 0.95, rain: 0.9, wind: 0.85, water: 0.85, wave: 0.8, ocean: 0.8,
    beach: 0.8, fire: 0.8, fireplace: 0.8, ambience: 0.75, morning: 0.7, flowing: 0.75,
    crackling: 0.8, clock: 0.35,
  }, {
    categories: { nature: 0.72 },
    phrases: ['peaceful morning', 'calm down', 'relaxing music', 'sleep sounds', 'nature sounds'],
  }),

  concept('action', 'Action & battle', 'Action', '#f97316', [
    'action', 'battle', 'battles', 'fight', 'fights', 'war', 'combat', 'soldier', 'army',
    'hero', 'superhero', 'epic', 'adventure', 'sport', 'sports', 'workout', 'gym', 'exercise',
    'training', 'parkour', 'battlefield', 'duel', 'arena', 'intense', 'chase', 'chasing',
    'attack', 'attacks', 'attacked', 'attacking', 'ambush', 'assault', 'raid', 'invasion',
    'zombie', 'zombies',
  ], {
    whoosh: 0.95, punch: 0.9, hit: 0.8, footstep: 0.75, impact: 0.7, swish: 0.8, blade: 0.8,
    slam: 0.65,
  }, {
    categories: { impacts: 0.22, footsteps: 0.22 },
    phrases: ['fight scene', 'action scene', 'sword fight', 'battle scene'],
  }),
];

const PREPARED_CONCEPTS = CONCEPTS.map((c) => ({
  ...c,
  weight: c.weight || 1,
  triggerData: c.triggers
    .map(t => normalize(t))
    .filter(Boolean)
    .map(t => ({ token: t, stem: stemWord(t), grams: bigrams(t) })),
  phraseData: c.phrases.map(p => normalize(p)).filter(Boolean),
  targetData: Object.entries(c.targets).map(([term, weight]) => {
    const norm = normalize(term);
    return { term: norm, weight, stem: stemWord(norm), grams: bigrams(norm) };
  }),
}));

const ALL_TRIGGER_TOKENS = (() => {
  const map = new Map();
  for (const c of PREPARED_CONCEPTS) {
    for (const t of c.triggerData) {
      if (!map.has(t.token)) map.set(t.token, t);
    }
  }
  return Array.from(map.values());
})();

function tokenHasExactTrigger(token) {
  for (const t of ALL_TRIGGER_TOKENS) {
    if (t.token === token || (sameStem(token, t.token) && Math.min(token.length, t.token.length) >= 3)) return true;
  }
  return false;
}

function prepareDoc(fx, index) {
  const name = normalize(fx.name);
  const desc = normalize(fx.desc);
  const id = normalize(fx.id);
  const category = normalize(fx.category);
  const nameTokens = new Set(tokenize(fx.name));
  const descTokens = new Set(tokenize(fx.desc));
  const idTokens = new Set(tokenize(fx.id));
  const catTokens = new Set(tokenize(fx.category));
  const allTokens = new Set([...nameTokens, ...descTokens, ...idTokens, ...catTokens]);
  return {
    fx,
    index,
    nameTokens,
    descTokens,
    idTokens,
    catTokens,
    allTokens,
    nameText: ` ${name} `,
    descText: ` ${desc} `,
    idText: ` ${id} `,
    allText: ` ${name} ${desc} ${id} ${category} `,
  };
}

const indexCache = new WeakMap();

function getIndex(list) {
  let entry = indexCache.get(list);
  if (entry) return entry;
  const docs = list.map(prepareDoc);
  const vocabMap = new Map();
  for (const doc of docs) {
    for (const token of doc.allTokens) {
      if (!vocabMap.has(token)) {
        vocabMap.set(token, { token, stem: stemWord(token), grams: bigrams(token) });
      }
    }
  }
  entry = { docs, vocab: Array.from(vocabMap.values()) };
  indexCache.set(list, entry);
  return entry;
}

function getContentTokens(rawQuery) {
  return tokenize(rawQuery).filter(t => t && !STOPWORDS.has(t) && t.length >= 2);
}

function matchQueryTokenToVocab(qToken, vocab) {
  const qGrams = bigrams(qToken);
  const matches = [];
  for (const v of vocab) {
    let factor = 0;
    if (v.token === qToken) {
      factor = 1;
    } else if (sameStem(qToken, v.token) && Math.min(qToken.length, v.token.length) >= 3) {
      factor = 0.94;
    } else if (qToken.length >= 3 && v.token.length > qToken.length
      && v.token.length - qToken.length <= 4 && v.token.startsWith(qToken)) {
      factor = 0.52;
    } else if (qToken.length >= 4 && v.token.length >= 4
      && qToken[0] === v.token[0]
      && Math.abs(qToken.length - v.token.length) <= 2) {
      const sim = diceSets(qGrams, v.grams);
      if (sim >= 0.72) factor = 0.55 + 0.45 * sim;
    }
    if (factor > 0) matches.push({ token: v.token, factor, lengthDelta: Math.abs(qToken.length - v.token.length) });
  }
  matches.sort((a, b) => b.factor - a.factor || a.lengthDelta - b.lengthDelta);
  return matches.slice(0, 14);
}

function directScoreForDoc(doc, tokenMatches, phrase) {
  let score = 0;
  for (const matches of tokenMatches) {
    let best = 0;
    for (const { token, factor } of matches) {
      let field = 0;
      if (doc.nameTokens.has(token)) field = 13;
      else if (doc.idTokens.has(token)) field = 8.5;
      else if (doc.descTokens.has(token)) field = 7;
      else if (doc.catTokens.has(token)) field = 4;
      if (field * factor > best) best = field * factor;
    }
    score += best;
  }
  if (phrase) {
    if (doc.nameText.includes(phrase)) score += 14;
    if (doc.descText.includes(phrase)) score += 7;
  }
  return score;
}

function matchTermInTokens(tokens, term, stem, grams, termLength) {
  let best = 0;
  for (const token of tokens) {
    let factor = 0;
    if (token === term) {
      factor = 1;
    } else if (sameStem(token, term) && Math.min(token.length, term.length) >= 3) {
      factor = 0.93;
    } else if (termLength >= 4 && token.length >= 4
      && token[0] === term[0]
      && Math.abs(token.length - term.length) <= 2) {
      const sim = diceSets(grams, bigrams(token));
      if (sim >= 0.76) factor = 0.55 + 0.4 * sim;
    }
    if (factor > best) best = factor;
  }
  return best;
}

function conceptScoreForDoc(doc, concept) {
  let best = 0;
  let matches = 0;
  for (const target of concept.targetData) {
    let factor;
    if (target.term.includes(' ')) {
      factor = doc.allText.includes(` ${target.term} `) ? 1 : 0;
    } else {
      const inName = matchTermInTokens(doc.nameTokens, target.term, target.stem, target.grams, target.term.length);
      const inId = matchTermInTokens(doc.idTokens, target.term, target.stem, target.grams, target.term.length) * 0.95;
      const inDesc = matchTermInTokens(doc.descTokens, target.term, target.stem, target.grams, target.term.length) * 0.86;
      factor = Math.max(inName, inId, inDesc);
    }
    const weighted = target.weight * factor;
    if (weighted > 0.12) matches += 1;
    if (weighted > best) best = weighted;
  }
  for (const [categoryId, weight] of Object.entries(concept.categories)) {
    if (doc.fx.category === categoryId) {
      matches += 1;
      if (weight > best) best = weight;
    }
  }
  if (best <= 0) return 0;
  return best + Math.min(0.16, Math.max(0, matches - 1) * 0.05);
}

function activateConcepts(rawQuery, contentTokens) {
  if (!contentTokens.length) return [];
  const padded = ` ${tokenize(rawQuery).join(' ')} `;
  const tokenMeta = contentTokens.map((token, index) => {
    const stem = stemWord(token);
    const grams = bigrams(token);
    return { token, index, stem, grams, hasExact: tokenHasExactTrigger(token) };
  });
  const active = [];
  for (const concept of PREPARED_CONCEPTS) {
    let best = 0;
    let hits = 0;
    let firstPos = Infinity;
    for (const trigger of concept.triggerData) {
      for (const qt of tokenMeta) {
        let strength = 0;
        if (qt.token === trigger.token) {
          strength = 1;
        } else if (sameStem(qt.token, trigger.token) && Math.min(qt.token.length, trigger.token.length) >= 3) {
          strength = 0.94;
        } else if (!qt.hasExact && qt.token.length >= 4 && trigger.token.length >= 4
          && qt.token[0] === trigger.token[0]
          && Math.abs(qt.token.length - trigger.token.length) <= 2) {
          const sim = diceSets(qt.grams, trigger.grams);
          if (sim >= 0.72) strength = 0.55 + 0.4 * sim;
        }
        if (strength > 0.7) {
          hits += 1;
          if (strength > best) best = strength;
          if (qt.index < firstPos) firstPos = qt.index;
        }
      }
    }
    for (const phrase of concept.phraseData) {
      const pos = padded.indexOf(` ${phrase} `);
      if (pos >= 0) {
        const wordPos = padded.slice(0, pos).trim().split(/\s+/).filter(Boolean).length;
        hits += 1;
        best = Math.max(best, 1.08);
        if (wordPos < firstPos) firstPos = wordPos;
      }
    }
    if (best > 0.7) {
      active.push({
        ...concept,
        weight: concept.weight * Math.min(1.14, best + Math.min(0.08, (hits - 1) * 0.04)),
        firstPos: Number.isFinite(firstPos) ? firstPos : 999,
      });
    }
  }
  active.sort((a, b) => a.firstPos - b.firstPos);
  return active;
}

const MIN_SCORE = 2.35;

export function searchSfx(list, rawQuery, { category = 'all' } = {}) {
  const trimmed = String(rawQuery || '').trim();
  const contentTokens = getContentTokens(trimmed);
  if (!contentTokens.length) {
    const results = category === 'all' ? list : list.filter(fx => fx.category === category);
    return { results, mode: 'none', concepts: [], tokens: [] };
  }

  const index = getIndex(list);
  const activeConcepts = activateConcepts(trimmed, contentTokens);
  const tokenMatches = contentTokens.map(token => matchQueryTokenToVocab(token, index.vocab));
  const phrase = contentTokens.length >= 2 ? ` ${contentTokens.join(' ')} ` : '';

  const scored = [];
  for (const doc of index.docs) {
    if (category !== 'all' && doc.fx.category !== category) continue;
    const direct = directScoreForDoc(doc, tokenMatches, phrase);
    const conceptHits = [];
    let conceptTotal = 0;
    for (const concept of activeConcepts) {
      const cs = conceptScoreForDoc(doc, concept);
      const points = cs * concept.weight * 11;
      if (cs > 0 && points >= 2.6) {
        conceptHits.push(concept);
        conceptTotal += points;
      }
    }
    const multiBonus = conceptHits.length > 1 ? conceptHits.length * 1.5 : 0;
    const score = direct + conceptTotal + multiBonus;
    if (score > 0) {
      scored.push({
        fx: doc.fx,
        index: doc.index,
        score,
        direct,
        conceptHits,
        conceptTotal,
      });
    }
  }

  let ordered;
  if (activeConcepts.length > 1 && scored.length > 1) {
    const used = new Set();
    ordered = [];
    const take = (entry) => {
      if (used.has(entry.index)) return;
      used.add(entry.index);
      ordered.push(entry);
    };

    // Multi-concept matches first (e.g. wet footsteps for "running in the rain").
    scored
      .filter(e => e.conceptHits.length >= 2)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .forEach(take);

    // Then balance the top picks from every concept so one idea cannot flood the list.
    const perConcept = activeConcepts.map((concept) => scored
      .filter(e => e.conceptHits.some(c => c.id === concept.id))
      .sort((a, b) => b.score - a.score || a.index - b.index));
    const ROUNDS = 9;
    for (let round = 0; round < ROUNDS; round += 1) {
      let added = 0;
      for (const bucket of perConcept) {
        const next = bucket.find(e => !used.has(e.index));
        if (next) {
          take(next);
          added += 1;
        }
      }
      if (!added) break;
    }

    scored
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .forEach(take);
  } else {
    ordered = scored.sort((a, b) => b.score - a.score || a.index - b.index);
  }

  const filtered = ordered.filter(e => e.score >= MIN_SCORE);
  const results = filtered.map((entry) => ({
    ...entry.fx,
    matchReasons: entry.conceptHits.map(c => c.shortLabel),
    matchScore: Number(entry.score.toFixed(2)),
  }));

  const mode = contentTokens.length >= 3 || (contentTokens.length >= 2 && activeConcepts.length >= 2)
    ? 'scene'
    : 'keyword';
  return {
    results,
    mode,
    concepts: activeConcepts.map(c => ({
      id: c.id,
      label: c.label,
      shortLabel: c.shortLabel,
      color: c.color,
    })),
    tokens: contentTokens,
  };
}

export const SEARCH_EXAMPLES = [
  'I am running in rain and suddenly shocked',
  'creepy door opening at night',
  'winning the jackpot at a casino',
  'cooking dinner in the kitchen',
  'attacked in a street fight',
  'peaceful morning in the forest',
  'explosion and gunshots in a battle',
  'typing fast on a keyboard then clicking send',
];
