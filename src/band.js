// The play-along band: a song is a tempo, a style and a list of chords, and the arrangement
// turns it into timed hits for drums, piano and guitar. Nothing here makes sound or draws;
// band-audio.js plays these events and band-view.js shows them.

export const PARTS = ['drums', 'piano', 'guitar'];
export const BEATS_PER_BAR = 4, STEPS_PER_BAR = 16;
export const TEMPO = { min: 40, max: 240 };
export const CHORD_LENGTHS = [2, 4, 8];
export const midiHz = midi => 440 * 2 ** ((midi - 69) / 12);

const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
// Chord suffixes and the intervals above the root they stand for.
const QUALITIES = {
  '': [0, 4, 7], maj: [0, 4, 7], M: [0, 4, 7], m: [0, 3, 7], min: [0, 3, 7], '-': [0, 3, 7],
  5: [0, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], M7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10], min7: [0, 3, 7, 10], dim: [0, 3, 6], dim7: [0, 3, 6, 9], aug: [0, 4, 8], '+': [0, 4, 8],
  sus2: [0, 2, 7], sus4: [0, 5, 7], sus: [0, 5, 7], add9: [0, 4, 7, 14], 9: [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], M9: [0, 4, 7, 11, 14],
};
const pitchClass = (letter, accidental) => (LETTERS[letter] + (accidental === '#' || accidental === '♯' ? 1 : accidental === 'b' || accidental === '♭' ? -1 : 0) + 12) % 12;

// One chord symbol such as G, Em, F#m7, Bb or D/F#. Returns null for anything else.
export function parseChord(token) {
  const match = /^([A-G])([#♯b♭]?)([A-Za-z0-9+\-]*?)(?:\/([A-G])([#♯b♭]?))?$/.exec(String(token).trim());
  if (!match || !(match[3] in QUALITIES)) return null;
  const root = pitchClass(match[1], match[2]);
  return { name: match[0], root, bass: match[4] ? pitchClass(match[4], match[5]) : root, intervals: QUALITIES[match[3]], minor: QUALITIES[match[3]][1] === 3 };
}
// A progression typed as chord symbols separated by spaces, commas or bar lines.
export function parseProgression(text) {
  const chords = [], unknown = [];
  for (const token of String(text || '').split(/[\s,|]+/).filter(Boolean)) {
    const chord = parseChord(token);
    if (chord) chords.push(chord); else unknown.push(token);
  }
  return { chords, unknown };
}
export const noteLabel = pc => NAMES[((pc % 12) + 12) % 12];

// Each style is a one-bar groove on a grid of sixteen steps.
//  drums:  X accent · x normal · o ghost · . rest (h is a closed hat, H an open one)
//  piano:  C chord with a bass note · c chord alone · 0–3 one chord tone, lowest first
//  guitar: D/U strum down or up · d/u a lighter strum · m palm-muted chug · 0–5 one string, lowest first
export const STYLES = {
  'pop-punk': {
    name: 'Pop-punk', drive: true, swing: 0,
    kick: 'X.....x.X.x.....', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.',
    piano: 'C.......c.......', guitar: 'm.m.m.m.D.m.m.m.',
  },
  rock: {
    name: 'Rock', drive: true, swing: 0,
    kick: 'X.....x.X.......', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.',
    piano: 'C...c...c...c...', guitar: 'D.....D.D...D.u.',
  },
  ballad: {
    name: 'Ballad', drive: false, swing: 0,
    kick: 'X.........x.....', snare: '........X.......', hat: 'x.x.x.x.x.x.x.x.',
    piano: 'C.......2...1...', guitar: '0.2.3.4.5.4.3.2.',
  },
  funk: {
    name: 'Funk', drive: false, swing: 0,
    kick: 'X..x......x..x..', snare: '....X..o....X..o', hat: 'xxxxxxxHxxxxxxxH',
    piano: 'c..c..c...c.....', guitar: '..d...u...d.u.d.',
  },
  shuffle: {
    name: 'Shuffle', drive: false, swing: .62,
    kick: 'X.......X.......', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.',
    piano: 'C.c.c.c.C.c.c.c.', guitar: 'D...d.u.D...d.u.',
  },
};
// Who plays when you take a part: the band is everyone else.
export const lineup = you => PARTS.filter(part => part !== you);
// A drums-only song leaves the band as just a drummer, or nobody but the count-in if you are it.
export const bandParts = (you, drumsOnly = false) => drumsOnly ? (you === 'drums' ? [] : ['drums']) : lineup(you);

export const DEFAULT_SONGS = [
  { id: 'example-pop-punk', name: 'Pop-punk in G', style: 'pop-punk', bpm: 98, chords: 'G D Em C', beatsPerChord: 2, drumsOnly: false },
  { id: 'example-rock', name: 'Rock in A', style: 'rock', bpm: 120, chords: 'A D E D', beatsPerChord: 4, drumsOnly: false },
  { id: 'example-ballad', name: 'Ballad in C', style: 'ballad', bpm: 70, chords: 'C Am F G', beatsPerChord: 4, drumsOnly: false },
  { id: 'example-funk', name: 'Funk in E minor', style: 'funk', bpm: 100, chords: 'Em7 A7', beatsPerChord: 8, drumsOnly: false },
  { id: 'example-blues', name: '12-bar blues in A', style: 'shuffle', bpm: 96, chords: 'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7', beatsPerChord: 4, drumsOnly: false },
  // Its chords and tempo only: Dm, G and Am a bar each, then F and Am/E sharing a bar. How long
  // each chord lasts is a guess, as the published chord chart does not say.
  { id: 'preset-veridis-quo', name: 'Veridis Quo (Daft Punk)', style: 'ballad', bpm: 107, chords: 'Dm Dm G G Am Am F Am/E', beatsPerChord: 2, drumsOnly: false },
  // Drums under the main riff, played by you. The riff's chords (in G, so the usual shapes fit
  // standard tuning; the record is tuned down to F♯) keep the stage's chord display in step.
  // Half a bar per chord is a guess.
  { id: 'preset-tonight-tonight', name: 'Tonight, Tonight · main riff (Smashing Pumpkins)', style: 'rock', bpm: 150, beatsPerChord: 2, drumsOnly: true,
    chords: 'G Gsus4 G Gsus4 Em7 Cadd9 Em7 Cadd9' },
  // Drums under your guitar, in G as the no-capo chord charts give it (the capo-7 shapes C, C/B,
  // Am7, Fmaj7 land in the same key). Its chords and tempo only; a bar per chord is a guess.
  { id: 'preset-cherry', name: 'Cherry (Harry Styles)', style: 'ballad', bpm: 96, chords: 'G Bm/F# Em7 Cmaj9', beatsPerChord: 4, drumsOnly: true },
];
// The songs to list: the ones saved in this browser, plus any built-in song added since,
// unless the player deleted it. A saved built-in song the player never edited is replaced by
// the current version, so a corrected preset reaches browsers that saved the old one.
// With nothing saved, the built-in songs.
export function mergeSongs(saved, removed = []) {
  const builtIn = new Map(DEFAULT_SONGS.map(song => [song.id, song]));
  const songs = (Array.isArray(saved) ? saved : []).map(song => normalizeSong(builtIn.has(song?.id) && song.edited !== true ? builtIn.get(song.id) : song)).filter(song => song.id);
  const known = new Set(songs.map(song => song.id)), gone = new Set(Array.isArray(removed) ? removed : []);
  for (const song of DEFAULT_SONGS) if (!known.has(song.id) && !gone.has(song.id)) songs.push(normalizeSong(song));
  return songs.length ? songs : DEFAULT_SONGS.map(normalizeSong);
}

// Fills in and bounds whatever a stored or typed song holds.
export function normalizeSong(song = {}) {
  const bpm = Math.round(Number(song.bpm));
  return {
    id: String(song.id || ''), name: String(song.name || '').trim().slice(0, 60) || 'Untitled song',
    style: STYLES[song.style] ? song.style : 'rock',
    bpm: Number.isFinite(bpm) ? Math.min(TEMPO.max, Math.max(TEMPO.min, bpm)) : 100,
    chords: String(song.chords || '').trim().slice(0, 400),
    beatsPerChord: CHORD_LENGTHS.includes(Number(song.beatsPerChord)) ? Number(song.beatsPerChord) : 4,
    // The chords still drive the bar and chord shown on the stage when the band is drums only.
    drumsOnly: song.drumsOnly === true,
    // Set on a built-in song once the player has changed it, so later versions of it leave theirs alone.
    ...(song.edited === true ? { edited: true } : {}),
  };
}

const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const LEVEL = { X: 1, x: .78, h: .78, H: .85, o: .32 };
const PHRASE = 8;

// Piano and guitar voicings for one chord. Piano keeps its right hand around middle C and
// its left hand an octave or two down; guitar keeps its lowest note on the bottom two strings.
export function pianoVoicing(chord) {
  let base = 60 + chord.root; if (base > 66) base -= 12;
  const tones = chord.intervals.length > 4 ? chord.intervals.filter(i => i !== 7) : chord.intervals;
  let bass = 36 + chord.bass; if (bass > 43) bass -= 12;
  return { hands: tones.map(i => base + i), bass };
}
export function guitarVoicing(chord, drive) {
  // E2 up to D♯3: the root is always on the low E or A string.
  const root = 40 + (chord.root + 8) % 12;
  if (drive) return [root, root + 7, root + 12];
  // Root, fifth and octave, then the chord's colour tones stacked above, up to six strings.
  const colour = chord.intervals.filter(i => i !== 0 && i !== 7).map(i => root + 12 + (i % 12));
  const notes = [root, root + 7, root + 12, ...colour, root + 19, root + 24];
  return [...new Set(notes)].sort((a, b) => a - b).slice(0, 6);
}

// A song laid out in time. Time 0 is the start of a one-bar count-in; the music starts after it.
// Every event has a time in seconds, a part, a voice and a velocity.
export class Arrangement {
  constructor(song, you = 'guitar') {
    this.song = normalizeSong(song); this.you = PARTS.includes(you) ? you : 'guitar';
    this.style = STYLES[this.song.style];
    this.chords = parseProgression(this.song.chords).chords;
    this.beat = 60 / this.song.bpm; this.barSeconds = this.beat * BEATS_PER_BAR;
    this.playing = new Set(bandParts(this.you, this.song.drumsOnly));
  }
  get countIn() { return this.barSeconds; }
  // A swung style lands each off-beat eighth late: at `swing` of the beat instead of half way.
  stepTime(bar, step) {
    const swing = this.style.swing || .5, within = [0, swing / 2, swing, swing + (1 - swing) / 2][step % 4];
    return (bar + 1) * this.barSeconds + (Math.floor(step / 4) + within) * this.beat;
  }
  chordIndexAt(musicBeat) {
    if (!this.chords.length || musicBeat < 0) return -1;
    return Math.floor(musicBeat / this.song.beatsPerChord) % this.chords.length;
  }
  chordAt(musicBeat) { const index = this.chordIndexAt(musicBeat); return index < 0 ? null : this.chords[index]; }
  // Where the song is at `time` seconds after the count-in began.
  position(time) {
    // `next` is the chord that follows, so the player can see the change coming.
    if (time < this.countIn) return { countIn: true, bar: -1, beat: Math.max(0, Math.floor(time / this.beat)), chord: null, next: this.chordAt(0) };
    const musicBeat = (time - this.countIn) / this.beat;
    return { countIn: false, bar: Math.floor(musicBeat / BEATS_PER_BAR), beat: Math.floor(musicBeat % BEATS_PER_BAR), chord: this.chordAt(musicBeat), next: this.chordAt(this.chordEnd(musicBeat)) };
  }
  // The beat on which the chord sounding at `beat` gives way to the next one.
  chordEnd(beat) { return (Math.floor(beat / this.song.beatsPerChord) + 1) * this.song.beatsPerChord; }

  bar(index) {
    const events = [];
    if (index < 0) {
      // The count-in is four stick clicks, played whoever is on drums.
      for (let beat = 0; beat < BEATS_PER_BAR; beat++) events.push({ time: beat * this.beat, part: 'drums', voice: 'stick', velocity: beat ? .7 : 1, beat });
      return events;
    }
    const style = this.style, fill = index % PHRASE === PHRASE - 1, phraseStart = index % PHRASE === 0;
    const human = step => .92 + hash(index * 31 + step) * .1;
    if (this.playing.has('drums')) {
      for (let step = 0; step < STEPS_PER_BAR; step++) {
        const time = this.stepTime(index, step);
        // The last beat of every eighth bar is a fill into the next phrase, which opens with a crash.
        if (fill && step >= 12) {
          const voice = ['tom-high', 'tom-high', 'tom-low', 'snare'][step - 12];
          events.push({ time, part: 'drums', voice, velocity: (.7 + (step - 12) * .1) * human(step), step });
          if (step === 12 && style.kick[step] !== '.') events.push({ time, part: 'drums', voice: 'kick', velocity: .9, step });
          continue;
        }
        if (step === 0 && phraseStart) events.push({ time, part: 'drums', voice: 'crash', velocity: .9 * human(step), step });
        else if (style.hat[step] !== '.') events.push({ time, part: 'drums', voice: style.hat[step] === 'H' ? 'hat-open' : 'hat', velocity: LEVEL[style.hat[step]] * (step % 4 ? .7 : 1) * human(step), step });
        if (style.kick[step] !== '.') events.push({ time, part: 'drums', voice: 'kick', velocity: LEVEL[style.kick[step]] * human(step), step });
        if (style.snare[step] !== '.') events.push({ time, part: 'drums', voice: 'snare', velocity: LEVEL[style.snare[step]] * human(step), step });
      }
    }
    if (!this.chords.length) return events.sort((a, b) => a.time - b.time);
    for (const part of ['piano', 'guitar']) {
      if (!this.playing.has(part)) continue;
      const pattern = style[part];
      for (let step = 0; step < STEPS_PER_BAR; step++) {
        const symbol = pattern[step];
        if (symbol === '.') continue;
        const beat = index * BEATS_PER_BAR + step / 4, chord = this.chordAt(beat);
        // A note lasts until the pattern's next hit, the end of its chord or the end of the bar.
        let next = step + 1; while (next < STEPS_PER_BAR && pattern[next] === '.') next++;
        const until = Math.min(index * BEATS_PER_BAR + next / 4, this.chordEnd(beat));
        const time = this.stepTime(index, step), duration = Math.max(.08, (until - beat) * this.beat);
        const event = part === 'piano' ? this.pianoHit(symbol, chord, step) : this.guitarHit(symbol, chord, step);
        if (event) events.push({ time, part, duration, chord: chord.name, step, ...event, velocity: event.velocity * human(step + 40) });
      }
    }
    return events.sort((a, b) => a.time - b.time);
  }
  pianoHit(symbol, chord, step) {
    const { hands, bass } = pianoVoicing(chord), accent = step % 4 === 0 ? 1 : .82;
    if (symbol === 'C') return { voice: 'chord', notes: [bass, ...hands], velocity: .8 * accent };
    if (symbol === 'c') return { voice: 'chord', notes: hands, velocity: .7 * accent };
    const tone = hands[Number(symbol) % hands.length];
    return Number.isFinite(tone) ? { voice: 'note', notes: [tone + 12], velocity: .6 * accent } : null;
  }
  guitarHit(symbol, chord, step) {
    const notes = guitarVoicing(chord, this.style.drive), accent = step % 4 === 0 ? 1 : .85;
    if (symbol === 'm') return { voice: 'mute', notes: notes.slice(0, 2), velocity: .7 * accent };
    if ('DUdu'.includes(symbol)) {
      const up = symbol.toLowerCase() === 'u', light = symbol === 'd' || symbol === 'u';
      // Up-strums and light strums catch only the higher strings.
      return { voice: 'strum', notes: up || light ? notes.slice(-4) : notes, direction: up ? 'up' : 'down', velocity: (light ? .55 : .85) * accent };
    }
    const string = notes[Number(symbol) % notes.length];
    return Number.isFinite(string) ? { voice: 'pluck', notes: [string], velocity: .65 * accent } : null;
  }
  // All events that start in [from, to), across bar lines.
  eventsBetween(from, to) {
    if (!(to > from)) return [];
    const first = Math.floor(from / this.barSeconds) - 1, last = Math.floor(to / this.barSeconds) - 1;
    const events = [];
    for (let bar = Math.max(-1, first); bar <= last; bar++) for (const event of this.bar(bar)) if (event.time >= from && event.time < to) events.push(event);
    return events;
  }
  // Every note the guitar may need, so its sounds can be prepared before the first bar.
  guitarNotes() {
    const notes = new Set();
    for (const chord of this.chords) for (const note of guitarVoicing(chord, this.style.drive)) notes.add(note);
    return [...notes];
  }
}

// A plucked string (Karplus–Strong): a burst of noise circulating in a delay line one period long,
// softened a little on each pass. `brightness` (0–1) is how sharp the pick is; `sustain` is the
// time in seconds for the string to fall by 60 dB.
export function pluck(hz, sampleRate, seconds, { brightness = .6, sustain = 2, seed = 1 } = {}) {
  const length = Math.max(1, Math.round(seconds * sampleRate)), out = new Float32Array(length);
  // Averaging two neighbouring samples delays by half a sample, so the line is that much shorter.
  const period = Math.max(2, sampleRate / hz - .5);
  const loss = .001 ** (1 / Math.max(.05, sustain * hz)), smoothing = .15 + (1 - Math.min(1, Math.max(0, brightness))) * .8;
  let state = (seed * 9301 + 49297) % 233280, filtered = 0;
  const random = () => { state = (state * 9301 + 49297) % 233280; return state / 233280 * 2 - 1; };
  // Reads the string a fractional number of samples back.
  const tap = delay => { const at = Math.floor(delay), f = delay - at; return (at >= 0 ? out[at] : 0) * (1 - f) + (at + 1 >= 0 ? out[at + 1] : 0) * f; };
  for (let n = 0; n < length; n++) {
    if (n < period + 1) {
      // The excitation: a noise burst, low-passed more for a softer pick.
      filtered += (random() - filtered) * (1 - smoothing * .9);
      out[n] = filtered;
    } else out[n] = loss * .5 * (tap(n - period) + tap(n - period - 1));
  }
  return out;
}
