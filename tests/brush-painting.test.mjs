import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch, noteName } from '../src/pitch.js';
import { ToneTracker, idleTone } from '../src/tone-tracker.js';
import { BrushEngine, PAPER, pitchPosition } from '../src/brush.js';
import { DemoPerformance, DEMO_SECONDS } from '../src/demo-performance.js';

const guitar = (hz, rate, length = 2048) => Float32Array.from({ length }, (_, i) => {
  const t = i / rate;
  return .1 * (Math.sin(2 * Math.PI * hz * t) + .5 * Math.sin(4 * Math.PI * hz * t + .3) + .3 * Math.sin(6 * Math.PI * hz * t + 1));
});
const playing = { audible: true, level: .5, onset: 0, drive: .15, brightness: .4, centroid: 1200 };
const note = { ...idleTone(), audible: true, level: .5, attack: .7, hz: 220, clarity: .95 };
const held = { ...note, attack: 0 };
const strokes = marks => marks.filter(mark => mark.kind === 'stroke');

test('pitch detection names the open strings at both common sample rates', () => {
  for (const rate of [44100, 48000]) for (const [hz, name] of [[82.41, 'E2'], [110, 'A2'], [146.83, 'D3'], [196, 'G3'], [246.94, 'B3'], [329.63, 'E4']]) {
    const pitch = detectPitch(guitar(hz, rate), rate);
    assert.ok(Math.abs(pitch.hz / hz - 1) < .01, `${name} at ${rate} Hz read as ${pitch.hz}`);
    assert.ok(pitch.clarity > .9);
    assert.equal(noteName(pitch.hz), name);
  }
});

test('silence and missing input give no pitch', () => {
  assert.deepEqual(detectPitch(new Float32Array(2048), 48000), { hz: 0, clarity: 0 });
  assert.deepEqual(detectPitch(null, 48000), { hz: 0, clarity: 0 });
  assert.equal(noteName(0), '—');
});

test('a new note waits for its pitch, then starts exactly one stroke', () => {
  const tracker = new ToneTracker();
  const first = tracker.update({ ...playing, onset: .6 }, { hz: 110, clarity: .95 }, 1 / 60);
  assert.equal(first.attack, 0, 'the attack frame still holds the previous note');
  const attacks = [];
  for (let i = 0; i < 30; i++) { const tone = tracker.update(playing, { hz: 220, clarity: .95 }, 1 / 60); if (tone.attack) attacks.push(tone); }
  assert.equal(attacks.length, 1);
  assert.ok(Math.abs(attacks[0].hz - 220) < 1);
  assert.equal(attacks[0].strum, false);
});

test('an attack with no clear pitch becomes a strum without a long delay', () => {
  const tracker = new ToneTracker();
  tracker.update({ ...playing, onset: .6 }, { hz: 0, clarity: 0 }, 1 / 60);
  let frames = 1, tone;
  do { tone = tracker.update(playing, { hz: 0, clarity: .2 }, 1 / 60); frames++; } while (!tone.attack && frames < 60);
  assert.ok(tone.strum);
  assert.ok(frames / 60 <= .1, `strum took ${frames} frames`);
});

test('wobble follows a repeating tone sweep but not a steady or decaying note', () => {
  const run = centroid => {
    const tracker = new ToneTracker();
    let tone = tracker.update({ ...playing, onset: .6 }, { hz: 220, clarity: .95 }, 1 / 60);
    for (let i = 1; i < 240; i++) tone = tracker.update({ ...playing, centroid: centroid(i / 60) }, { hz: 220, clarity: .95 }, 1 / 60);
    return tone;
  };
  assert.ok(run(() => 1200).wobble < .05);
  assert.ok(run(t => 1200 * 2 ** (-.25 * t)).wobble < .05, 'a darkening sustain is not modulation');
  const chorus = run(t => 1200 * (1 + .06 * Math.sin(2 * Math.PI * 3 * t)));
  assert.ok(chorus.wobble > .4, `chorus read as ${chorus.wobble}`);
});

test('the brush rests during room tuning', () => {
  const tracker = new ToneTracker();
  let attacks = 0;
  tracker.update({ ...playing, onset: .6, calibrating: true }, { hz: 220, clarity: .95 }, 1 / 60);
  for (let i = 0; i < 30; i++) attacks += tracker.update({ ...playing, calibrating: true }, { hz: 220, clarity: .95 }, 1 / 60).attack;
  assert.equal(attacks, 0);
});

test('louder notes make wider strokes', () => {
  const widest = level => {
    const brush = new BrushEngine(3);
    brush.update({ ...note, level, attack: level }, 1 / 60, { pull: 1 });
    let width = 0;
    for (let i = 0; i < 20; i++) for (const mark of strokes(brush.update({ ...held, level }, 1 / 60, { pull: 1 }))) width = Math.max(width, mark.w1);
    return width;
  };
  assert.ok(widest(.9) > widest(.2) * 1.4);
});

test('low notes land left of high notes', () => {
  const origin = hz => {
    const brush = new BrushEngine(5);
    brush.update({ ...note, hz }, 1 / 60, { pull: 1 });
    return brush.agents[0].x / PAPER.width;
  };
  assert.ok(origin(82.41) < .2);
  assert.ok(origin(659.25) > .7);
  assert.ok(pitchPosition(110) < pitchPosition(220));
});

test('a strum fans out several brushes and silence lifts them all', () => {
  const brush = new BrushEngine(9);
  brush.update({ ...note, hz: 0, clarity: 0, strum: true }, 1 / 60, {});
  assert.ok(brush.agents.length >= 3);
  for (let i = 0; i < 60; i++) brush.update(idleTone(), 1 / 60, {});
  assert.equal(brush.agents.length, 0);
});

test('new strokes start on the emptier side of the paper', () => {
  const brush = new BrushEngine(11);
  let right = 0;
  for (let i = 0; i < 40; i++) {
    brush.update(note, 1 / 60, { pull: 0, coverage: x => x < .5 ? 1 : 0 });
    if (brush.agents.at(-1).x > PAPER.width / 2) right++;
  }
  assert.ok(right >= 38, `${right} of 40 strokes started on the empty half`);
});

test('distortion adds splatter and clean tone does not', () => {
  const dots = grit => new BrushEngine(13).update({ ...note, grit }, 1 / 60, {}).filter(mark => mark.kind === 'dot').length;
  assert.equal(dots(0), 0);
  assert.ok(dots(.9) >= 8);
});

test('the demo stays on the paper, shows each tone character and ends on time', () => {
  const demo = new DemoPerformance(), brush = new BrushEngine();
  let clean = 0, heavy = 0, wobbling = 0, frames = 0;
  while (!demo.done) {
    const tone = demo.update(1 / 60); frames++;
    if (tone.attack) { if (tone.grit > .6) heavy++; else if (tone.wobble > .4) wobbling++; else clean++; }
    for (const mark of strokes(brush.update(tone, 1 / 60, { pull: .85 }))) {
      assert.ok(Number.isFinite(mark.x1) && Number.isFinite(mark.y1) && Number.isFinite(mark.w1));
      assert.ok(mark.x1 > -PAPER.width * .2 && mark.x1 < PAPER.width * 1.2 && mark.y1 > -PAPER.height * .2 && mark.y1 < PAPER.height * 1.2);
    }
  }
  assert.ok(clean > 10 && heavy > 20 && wobbling > 5, JSON.stringify({ clean, heavy, wobbling }));
  assert.ok(Math.abs(frames / 60 - DEMO_SECONDS) < .1);
});

// ── Room noise ────────────────────────────────────────────────────────────────
// A quiet room measured about −57 dB on the MacBook microphone and was painting
// "heavy" strokes before any guitar was played. These cover that fault.
const { AudioResponse } = await import('../src/audio-response.js');
const { emptyFeatures } = await import('../src/engine.js');
function lcg(seed) { let state = seed; return () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296; }
const roomFrame = random => ({ ...emptyFeatures(), rms: .0014 * (.75 + random() * .5), crest: 3.4, flatness: .32, harmonicRichness: .3, brightness: .3, centroid: 700 + random() * 500, onset: random() * .35 });
const roomPitch = random => random() < .3 ? { hz: 75 + random() * 300, clarity: .9 } : { hz: 0, clarity: .3 };
function measuredRoom(random) {
  const response = new AudioResponse(), samples = [];
  for (let i = 0; i < 90; i++) { const raw = roomFrame(random); samples.push(raw.rms); response.update(raw, 1 / 60); }
  samples.sort((a, b) => a - b);
  response.adoptNoiseFloor(samples[Math.floor((samples.length - 1) * .2)] * 1.5);
  return response;
}

test('room noise does not paint once the room has been measured', () => {
  const random = lcg(42), response = measuredRoom(random), tracker = new ToneTracker(), brush = new BrushEngine();
  let attacks = 0, audibleFrames = 0, marks = 0;
  for (let i = 0; i < 60 * 20; i++) {
    const tone = tracker.update(response.update(roomFrame(random), 1 / 60), roomPitch(random), 1 / 60, response.noiseFloor * 2);
    attacks += tone.attack > 0 ? 1 : 0; audibleFrames += tone.audible ? 1 : 0;
    marks += brush.update(tone, 1 / 60, {}).length;
    assert.equal(tone.grit < .05, true, 'room noise must not read as distortion');
  }
  assert.deepEqual({ attacks, audibleFrames, marks }, { attacks: 0, audibleFrames: 0, marks: 0 });
});

test('a guitar note above the measured room still paints', () => {
  const random = lcg(7), response = measuredRoom(random), tracker = new ToneTracker();
  const guitarFrame = onset => ({ ...emptyFeatures(), rms: .02, crest: 3.3, flatness: .03, harmonicRichness: .1, brightness: .35, centroid: 900, onset });
  let attack = null;
  for (let i = 0; i < 30 && !attack; i++) {
    const tone = tracker.update(response.update(guitarFrame(i === 0 ? .5 : 0), 1 / 60), { hz: 196, clarity: .95 }, 1 / 60, response.noiseFloor * 2);
    if (tone.attack) attack = tone;
  }
  assert.ok(attack, 'the note should start a stroke');
  assert.equal(attack.strum, false);
  assert.ok(Math.abs(attack.hz - 196) < 1);
});

test('a sound just over the gate with no pitch is ignored, a loud hit becomes a strum', () => {
  const hit = rms => {
    const tracker = new ToneTracker();
    let result = null;
    for (let i = 0; i < 20; i++) {
      const tone = tracker.update({ ...playing, rms, onset: i === 0 ? .6 : 0 }, { hz: 0, clarity: .2 }, 1 / 60, .004);
      if (tone.attack) result = tone;
    }
    return result;
  };
  assert.equal(hit(.005), null);
  assert.equal(hit(.012)?.strum, true);
});

test('a pitch seen on a single frame is not trusted', () => {
  const tracker = new ToneTracker();
  tracker.update({ ...playing, onset: .6 }, { hz: 0, clarity: 0 }, 1 / 60);
  const estimates = [110, 0, 247, 0, 82, 0];
  let named = 0;
  for (let i = 0; i < 4; i++) for (const hz of estimates) named += tracker.update(playing, { hz, clarity: hz ? .9 : 0 }, 1 / 60).hz > 0 ? 1 : 0;
  assert.equal(named, 0);
});

test('a slow attack that starts below the gate still paints once it rises', () => {
  const tracker = new ToneTracker();
  let attacks = 0;
  const levels = [.002, .003, .006, .012, .02, .02, .02, .02, .02, .02];
  levels.forEach((rms, i) => { attacks += tracker.update({ ...playing, rms, onset: i === 0 ? .5 : 0 }, { hz: 220, clarity: .95 }, 1 / 60, .004).attack > 0 ? 1 : 0; });
  assert.equal(attacks, 1);
});

// ── Clean playing read as heavy ───────────────────────────────────────────────
// Busy clean rhythm playing (bright tone, percussive attacks) was labelled Heavy
// because the drive estimate counts strum density and sustain as distortion.
function settledGrit(frame, learned = false) {
  const tracker = new ToneTracker();
  let tone;
  for (let i = 0; i < 60 * 4; i++) tone = tracker.update(frame(i), { hz: 196, clarity: .95 }, 1 / 60, 0, learned);
  return tone.grit;
}
const strummed = (i, sustain, hit) => i % 12 === 0 ? { ...sustain, ...hit, onset: .6 } : i % 12 < 3 ? { ...sustain, ...hit } : sustain;

test('busy, bright clean playing reads as clean', () => {
  const sustain = { audible: true, level: .6, onset: 0, rms: .02, flatness: .14, crest: 3.2, harmonicRichness: .4, brightness: .6, centroid: 1500, drive: .62, rhythm: .9 };
  const grit = settledGrit(i => strummed(i, sustain, { flatness: .5, crest: 4.5 }));
  assert.ok(grit < .3, `clean rhythm playing read as grit ${grit}`);
});

test('a sustained distorted tone reads as heavy', () => {
  const sustain = { audible: true, level: .7, onset: 0, rms: .03, flatness: .44, crest: 2, harmonicRichness: .45, brightness: .55, centroid: 1700, drive: .7 };
  const grit = settledGrit(i => strummed(i, sustain, { flatness: .55 }));
  assert.ok(grit > .6, `distorted playing read as grit ${grit}`);
});

test('taught tones decide grit when the player has provided them', () => {
  const frame = drive => () => ({ audible: true, level: .6, onset: 0, rms: .02, flatness: .14, crest: 3.2, drive });
  assert.ok(settledGrit(frame(.88), true) > .9);
  assert.ok(settledGrit(frame(.12), true) < .05);
});
