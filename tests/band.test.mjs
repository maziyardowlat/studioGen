import test from 'node:test';
import assert from 'node:assert/strict';
import { Arrangement, STYLES, DEFAULT_SONGS, PARTS, mergeSongs, bandParts, parseChord, parseProgression, normalizeSong, lineup, pianoVoicing, guitarVoicing, pluck, midiHz } from '../src/band.js';
import { BandScene, BAND_LIMIT } from '../src/band-view.js';

const song = extra => ({ id: 't', name: 'Test', style: 'pop-punk', bpm: 120, chords: 'G D Em C', beatsPerChord: 4, ...extra });
const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ── Chords ────────────────────────────────────────────────────────────────────
test('chord symbols are read with their root, bass and intervals', () => {
  assert.deepEqual(parseChord('G'), { name: 'G', root: 7, bass: 7, intervals: [0, 4, 7], minor: false });
  assert.equal(parseChord('Em').minor, true);
  assert.equal(parseChord('F#m7').root, 6);
  assert.deepEqual(parseChord('F#m7').intervals, [0, 3, 7, 10]);
  assert.equal(parseChord('Bb').root, 10);
  assert.equal(parseChord('E♭').root, 3);
  assert.equal(parseChord('D/F#').bass, 6);
  assert.deepEqual(parseChord('A5').intervals, [0, 7]);
  assert.deepEqual(parseChord('Dsus4').intervals, [0, 5, 7]);
  assert.deepEqual(parseChord('Cmaj9').intervals, [0, 4, 7, 11, 14]);
  for (const bad of ['H', 'g', 'Gxyz', '', 'C/X']) assert.equal(parseChord(bad), null, bad);
});

test('a progression keeps the chords it knows and reports the rest', () => {
  const { chords, unknown } = parseProgression('G D | Em, C  Zz');
  assert.deepEqual(chords.map(chord => chord.name), ['G', 'D', 'Em', 'C']);
  assert.deepEqual(unknown, ['Zz']);
  assert.deepEqual(parseProgression('').chords, []);
});

test('stored songs are bounded and filled in', () => {
  const song = normalizeSong({ bpm: 900, style: 'polka', beatsPerChord: 3, name: '  ' });
  assert.equal(song.bpm, 240); assert.equal(song.style, 'rock'); assert.equal(song.beatsPerChord, 4); assert.equal(song.name, 'Untitled song');
  assert.equal(normalizeSong({ bpm: 'fast' }).bpm, 100);
  assert.equal(normalizeSong({ bpm: 10 }).bpm, 40);
});

test('every example song parses fully and uses a known style', () => {
  for (const example of DEFAULT_SONGS) {
    const { chords, unknown } = parseProgression(example.chords);
    assert.ok(chords.length > 0, example.name); assert.deepEqual(unknown, [], example.name);
    assert.ok(STYLES[example.style], example.name);
    assert.deepEqual(normalizeSong(example), example, example.name);
  }
});

test('built-in songs added later join the saved list, unless the player deleted them', () => {
  const ids = songs => songs.map(song => song.id);
  assert.deepEqual(ids(mergeSongs(null)), ids(DEFAULT_SONGS));
  const saved = [{ ...DEFAULT_SONGS[0], name: 'Renamed', edited: true }, { id: 'mine', name: 'Mine', chords: 'C G' }, { ...DEFAULT_SONGS[1], bpm: 61 }];
  const merged = mergeSongs(saved);
  assert.deepEqual(ids(merged).slice(0, 3), ['example-pop-punk', 'mine', 'example-rock']);
  assert.equal(merged[0].name, 'Renamed', 'a built-in song the player edited keeps their version');
  assert.equal(merged[2].bpm, DEFAULT_SONGS[1].bpm, 'an unedited copy of a built-in song is brought up to date');
  assert.equal(merged[1].edited, undefined);
  assert.ok(ids(merged).includes('preset-veridis-quo'));
  assert.equal(new Set(ids(merged)).size, merged.length, 'nothing is listed twice');
  assert.ok(!ids(mergeSongs(saved, ['preset-veridis-quo'])).includes('preset-veridis-quo'));
  assert.deepEqual(ids(mergeSongs([], ids(DEFAULT_SONGS))), ids(DEFAULT_SONGS), 'never an empty list');
});

test('the Veridis Quo preset gives Dm, G and Am a bar each and splits the last bar', () => {
  const preset = DEFAULT_SONGS.find(song => song.id === 'preset-veridis-quo'), arrangement = new Arrangement(preset, 'guitar');
  const at = beat => arrangement.chordAt(beat).name;
  assert.deepEqual([0, 4, 8, 12, 14, 16].map(at), ['Dm', 'G', 'Am', 'F', 'Am/E', 'Dm']);
  assert.equal(parseChord('Am/E').bass, 4);
});

test('the Tonight, Tonight preset is drums only under the main riff', () => {
  const preset = DEFAULT_SONGS.find(song => song.id === 'preset-tonight-tonight'), arrangement = new Arrangement(preset, 'guitar');
  const events = arrangement.eventsBetween(0, arrangement.barSeconds * 9);
  assert.ok(events.length > 0 && events.every(event => event.part === 'drums'));
  assert.deepEqual([0, 2, 4, 8, 10, 16].map(beat => arrangement.chordAt(beat).name), ['G', 'Gsus4', 'G', 'Em7', 'Cadd9', 'G']);
  assert.equal(arrangement.position(arrangement.countIn + arrangement.beat * 8.5).chord.name, 'Em7', 'the stage still follows the riff');
});

test('a drums-only song leaves just a drummer, or only the count-in when you play drums', () => {
  assert.deepEqual(bandParts('guitar', true), ['drums']);
  assert.deepEqual(bandParts('drums', true), []);
  assert.deepEqual(bandParts('piano'), ['drums', 'guitar']);
  const yours = new Arrangement(song({ drumsOnly: true }), 'drums'), heard = yours.eventsBetween(0, yours.barSeconds * 4);
  assert.deepEqual([...new Set(heard.map(event => event.voice))], ['stick']);
  assert.equal(normalizeSong({ drumsOnly: 'yes' }).drumsOnly, false, 'only a real true counts');
});

test('the Cherry preset is drums only over G, Bm/F#, Em7 and Cmaj9', () => {
  const preset = DEFAULT_SONGS.find(song => song.id === 'preset-cherry'), arrangement = new Arrangement(preset, 'guitar');
  assert.deepEqual([0, 4, 8, 12, 16].map(beat => arrangement.chordAt(beat).name), ['G', 'Bm/F#', 'Em7', 'Cmaj9', 'G']);
  assert.ok(arrangement.eventsBetween(0, arrangement.barSeconds * 6).every(event => event.part === 'drums'));
  assert.equal(parseChord('Bm/F#').bass, 6);
});

test('every style pattern is one bar of sixteen known symbols', () => {
  for (const [name, style] of Object.entries(STYLES)) {
    for (const part of ['kick', 'snare', 'hat', 'piano', 'guitar']) assert.equal(style[part].length, 16, `${name} ${part}`);
    assert.match(style.kick + style.snare + style.hat, /^[Xxoh H.]+$/, name);
    assert.match(style.piano, /^[Cc0-3.]+$/, name);
    assert.match(style.guitar, /^[DUdum0-5.]+$/, name);
  }
});

// ── Voicings ──────────────────────────────────────────────────────────────────
test('piano and guitar voicings stay in playable ranges', () => {
  for (let root = 0; root < 12; root++) for (const quality of ['', 'm', '7', 'maj7', 'm9', '5']) {
    const name = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][root] + quality, chord = parseChord(name);
    const { hands, bass } = pianoVoicing(chord);
    assert.ok(bass >= 32 && bass <= 43, `${name} bass ${bass}`);
    assert.ok(hands.every(note => note >= 54 && note <= 82), `${name} hands ${hands}`);
    assert.ok(hands.length <= 4, `${name} has ${hands.length} notes in the right hand`);
    for (const drive of [true, false]) {
      const strings = guitarVoicing(chord, drive);
      assert.ok(strings[0] >= 40 && strings[0] <= 51, `${name} lowest string ${strings[0]}`);
      assert.equal(strings[0] % 12, chord.root, `${name} is rooted`);
      assert.ok(strings.length <= 6 && strings.length >= 3, `${name} ${strings}`);
    }
  }
  assert.deepEqual(guitarVoicing(parseChord('G'), true), [43, 50, 55]);
});

// ── The arrangement ───────────────────────────────────────────────────────────
test('the count-in is four clicks on the beat, then the music starts on the next bar', () => {
  const arrangement = new Arrangement(song({ bpm: 120 }));
  const count = arrangement.eventsBetween(0, arrangement.countIn);
  assert.deepEqual(count.map(event => event.voice), ['stick', 'stick', 'stick', 'stick']);
  assert.deepEqual(count.map(event => event.time), [0, .5, 1, 1.5]);
  const first = arrangement.eventsBetween(arrangement.countIn, arrangement.countIn + .001);
  assert.ok(first.some(event => event.voice === 'kick'));
  assert.ok(first.some(event => event.voice === 'crash'), 'the first bar opens with a crash');
  assert.ok(first.some(event => event.part === 'piano' && event.chord === 'G'));
});

test('the part you play is left out of the band, and the count-in plays regardless', () => {
  for (const you of PARTS) {
    const arrangement = new Arrangement(song(), you), events = arrangement.eventsBetween(0, arrangement.barSeconds * 9);
    const parts = new Set(events.filter(event => event.voice !== 'stick').map(event => event.part));
    assert.deepEqual([...parts].sort(), lineup(you).sort(), you);
    assert.equal(events.filter(event => event.voice === 'stick').length, 4, you);
  }
});

test('chords change on time and loop', () => {
  const arrangement = new Arrangement(song({ chords: 'G D Em C', beatsPerChord: 2 }), 'guitar');
  const pianoChords = [];
  for (let bar = 0; bar < 4; bar++) for (const event of arrangement.bar(bar)) if (event.part === 'piano' && event.step % 8 === 0) pianoChords.push(event.chord);
  assert.deepEqual(pianoChords, ['G', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C']);
  const at = arrangement.position(arrangement.countIn + arrangement.beat * 2.5);
  assert.deepEqual([at.bar, at.beat, at.chord.name, at.next.name], [0, 2, 'D', 'Em']);
  assert.equal(arrangement.position(.1).countIn, true);
  assert.equal(arrangement.position(.1).next.name, 'G');
});

test('a held note is cut at the chord change', () => {
  // The ballad piano holds its first chord for half a bar; with a chord every two beats it must stop at beat 2.
  const arrangement = new Arrangement(song({ style: 'ballad', beatsPerChord: 2, bpm: 60 }), 'guitar');
  const first = arrangement.bar(0).find(event => event.part === 'piano' && event.step === 0);
  assert.ok(close(first.duration, 2), `held ${first.duration}s`);
  for (let bar = 0; bar < 8; bar++) for (const event of arrangement.bar(bar)) if (event.duration) {
    const beat = (event.time - arrangement.countIn) / arrangement.beat;
    assert.ok(beat + event.duration / arrangement.beat <= arrangement.chordEnd(beat) + 1e-9, `bar ${bar} step ${event.step} rings past its chord`);
  }
});

test('every eighth bar ends in a fill and the next phrase opens with a crash', () => {
  const arrangement = new Arrangement(song(), 'guitar');
  const fill = arrangement.bar(7).filter(event => event.part === 'drums' && event.step >= 12).map(event => event.voice);
  assert.ok(fill.includes('tom-high') && fill.includes('tom-low'), fill.join());
  assert.ok(!fill.includes('hat'));
  assert.ok(!arrangement.bar(6).some(event => event.voice.startsWith('tom')));
  assert.ok(arrangement.bar(8).some(event => event.voice === 'crash' && event.step === 0));
  assert.ok(!arrangement.bar(3).some(event => event.voice === 'crash'));
});

test('events between two times are complete, ordered and never repeated across windows', () => {
  const arrangement = new Arrangement(song({ style: 'funk', bpm: 103 }), 'piano');
  const whole = arrangement.eventsBetween(0, arrangement.barSeconds * 5);
  const pieces = [];
  for (let t = 0; t < arrangement.barSeconds * 5; t += .137) pieces.push(...arrangement.eventsBetween(t, Math.min(t + .137, arrangement.barSeconds * 5)));
  assert.equal(pieces.length, whole.length);
  assert.deepEqual(pieces.map(event => event.time), whole.map(event => event.time));
  for (let i = 1; i < whole.length; i++) assert.ok(whole[i].time >= whole[i - 1].time);
  assert.deepEqual(arrangement.eventsBetween(3, 3), []);
});

test('swing pushes the off-beat late only in a swung style', () => {
  const straight = new Arrangement(song({ style: 'rock', bpm: 60 })), swung = new Arrangement(song({ style: 'shuffle', bpm: 60 }));
  assert.ok(close(straight.stepTime(0, 2) - straight.stepTime(0, 0), .5));
  assert.ok(close(swung.stepTime(0, 2) - swung.stepTime(0, 0), STYLES.shuffle.swing));
  assert.ok(close(swung.stepTime(0, 4) - swung.stepTime(0, 0), 1), 'the beat itself never moves');
});

test('with no chords the band is drums only', () => {
  const events = new Arrangement(song({ chords: '' }), 'guitar').eventsBetween(0, 10);
  assert.ok(events.length > 0);
  assert.ok(events.every(event => event.part === 'drums'));
});

test('a strum lists every string it plays, and an up-strum is marked as one', () => {
  const arrangement = new Arrangement(song({ style: 'rock' }), 'piano');
  const strums = arrangement.bar(0).filter(event => event.part === 'guitar');
  assert.ok(strums.some(event => event.direction === 'up'));
  for (const strum of strums) assert.ok(strum.notes.length >= 1 && strum.velocity > 0 && strum.velocity <= 1.05);
});

// ── The plucked string ────────────────────────────────────────────────────────
test('a plucked string rings at its pitch and dies away', () => {
  const rate = 44100, hz = midiHz(45), data = pluck(hz, rate, 1.5, { sustain: 1 });
  assert.equal(data.length, rate * 1.5);
  assert.ok(data.every(Number.isFinite));
  const energy = (from, to) => { let sum = 0; for (let i = from; i < to; i++) sum += data[i] * data[i]; return sum / (to - from); };
  assert.ok(energy(2000, 6000) > energy(rate, rate + 4000) * 100, 'falls by more than 20 dB within a second');
  // The strongest repeat in a steady stretch is one period of the note.
  const start = 4000, span = 4000;
  let best = 0, lag = 0;
  for (let k = 60; k < 1200; k++) { let sum = 0; for (let i = 0; i < span; i++) sum += data[start + i] * data[start + i + k]; if (sum > best) { best = sum; lag = k; } }
  const measured = rate / lag;
  assert.ok(Math.abs(1200 * Math.log2(measured / hz)) < 15, `rings at ${measured.toFixed(1)} Hz for ${hz.toFixed(1)} Hz`);
});

// ── What the band shows ───────────────────────────────────────────────────────
test('each band hit becomes a short-lived light, and nothing outlives its life', () => {
  const scene = new BandScene(), arrangement = new Arrangement(song({ style: 'rock' }), 'drums');
  scene.trigger({ voice: 'kick', velocity: 1 });
  assert.ok(scene.kick > .9);
  for (const event of arrangement.bar(0)) scene.trigger(event);
  const kinds = new Set(scene.items.map(item => item.kind));
  assert.ok(kinds.has('orb') && kinds.has('string'), [...kinds].join());
  for (let i = 0; i < 60 * 4; i++) scene.update(1 / 60);
  assert.equal(scene.items.length, 0);
  assert.ok(scene.kick < .01);
  assert.equal(scene.active, false);
});

test('a note is placed left to right by pitch, as your own strokes are', () => {
  const scene = new BandScene();
  scene.trigger({ voice: 'note', notes: [48], velocity: .7, duration: 1 });
  scene.trigger({ voice: 'note', notes: [84], velocity: .7, duration: 1 });
  assert.ok(scene.items[0].x < scene.items[1].x);
});

test('the count-in shows its beat and the band scene never grows past its limit', () => {
  const scene = new BandScene();
  scene.trigger({ voice: 'stick', beat: 2, velocity: .7 });
  assert.equal(scene.counting.beat, 3);
  for (let i = 0; i < BAND_LIMIT * 3; i++) scene.trigger({ voice: 'hat', velocity: .7 });
  assert.equal(scene.items.length, BAND_LIMIT);
});

test('in the sky, band lights stay above the hills', () => {
  const scene = new BandScene(); scene.mode = 'sky';
  const arrangement = new Arrangement(song({ style: 'funk' }), 'guitar');
  for (let bar = 0; bar < 8; bar++) for (const event of arrangement.bar(bar)) scene.trigger(event);
  for (const item of scene.items) if (Number.isFinite(item.y)) assert.ok(item.y <= 1024 * .66 + 1e-6, `${item.kind} at ${item.y}`);
});
