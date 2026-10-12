import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioResponse } from '../src/audio-response.js';
import { VisualState, emptyFeatures } from '../src/engine.js';

// Fault fixtures for the live response path. A smooth waveform can have a low
// crest factor without distortion; room sound can also fill its spectral gaps.
const clean = { ...emptyFeatures(), rms: .0024, flatness: .12, crest: 1.5, brightness: .45 };
const crunchy = { ...clean, flatness: .7 };
function play(response, state, signal, seconds, sensitivity = 1) {
  let peak = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const raw = typeof signal === 'function' ? signal(i / 60) : signal;
    const features = response.update(raw, 1 / 60, sensitivity);
    peak = Math.max(peak, features.onset);
    state.update(features, 1 / 60, true);
  }
  return peak;
}

test('a quiet clean sustained note with room texture never selects the heavy world', () => {
  const response = new AudioResponse(), state = new VisualState();
  play(response, state, clean, 20);
  assert.ok(state.level > .5, 'clean notes should keep their visual response');
  assert.equal(state.world, 'forest');
  assert.equal(state.nextWorld, null);
  assert.ok(state.drive < .61, 'a low crest factor alone must not label clean sustain Heavy');
});

test('starting the microphone on a crunchy note leaves time to settle before switching worlds', () => {
  const response = new AudioResponse(), state = new VisualState();
  const peak = play(response, state, crunchy, 5);
  assert.ok(peak > .3, 'note effects should respond during startup');
  assert.ok(state.level > .5, 'startup must not mute the visual envelope');
  assert.equal(state.world, 'forest');
  assert.equal(state.nextWorld, null, 'the opening notes must not immediately launch a heavy crossfade');
  play(response, state, crunchy, 12);
  assert.equal(state.world, 'storm', 'sustained crunchy playing should still switch after settling');
});

test('raising sensitivity cannot turn a clean rhythmic phrase into the heavy world', () => {
  const phrase = time => ({ ...clean, flatness: .04, crest: 2.6, onset: time % .35 < 1 / 60 ? .7 : 0 });
  for (const sensitivity of [1, 3]) {
    const response = new AudioResponse(), state = new VisualState();
    play(response, state, phrase, 24, sensitivity);
    assert.notEqual(state.world, 'storm', `clean playing at ${sensitivity}× sensitivity`);
    assert.notEqual(state.nextWorld, 'storm');
  }
});

test('a brief crunchy flourish cannot switch a settled gentle performance to heavy', () => {
  const response = new AudioResponse(), state = new VisualState();
  play(response, state, { ...clean, flatness: .005, crest: 3.4 }, 12);
  play(response, state, crunchy, 3.5);
  play(response, state, { ...clean, flatness: .005, crest: 3.4 }, 12);
  assert.equal(state.world, 'forest');
  assert.equal(state.nextWorld, null);
});
