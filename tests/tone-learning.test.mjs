import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioResponse } from '../src/audio-response.js';
import { ToneLearning, toneVector, validToneProfile } from '../src/tone-learning.js';
import { VisualState, emptyFeatures } from '../src/engine.js';

const gentle = { ...emptyFeatures(), rms: .002, crest: 3.3, flatness: .025, harmonicRichness: .1, brightness: .3 };
// This amp example has enough overlapping characteristics to miss the default
// Heavy cutoff. User references must work without raising microphone sensitivity.
const heavy = { ...gentle, crest: 2.1, flatness: .07, harmonicRichness: .15, brightness: .65 };
const advance = (response, raw, seconds, state) => {
  let features;
  for (let i = 0; i < seconds * 60; i++) {
    features = response.update(raw, 1 / 60);
    state?.update(features, 1 / 60, true);
  }
  return features;
};
function learnedResponse() {
  const response = new AudioResponse();
  response.toneLearning.begin('gentle'); advance(response, gentle, 5.2);
  response.toneLearning.begin('heavy'); advance(response, heavy, 5.2);
  return response;
}

test('learned amp references distinguish quiet heavy playing from a gentle phrase', () => {
  const response = learnedResponse(), state = new VisualState();
  assert.ok(validToneProfile(response.toneLearning.profile));
  advance(response, gentle, 12, state);
  assert.equal(state.world, 'forest'); assert.equal(state.heavy, false);
  advance(response, heavy, 18, state);
  assert.equal(state.world, 'storm'); assert.equal(state.character, 'Heavy');
  advance(response, gentle, 16, state);
  assert.equal(state.world, 'forest'); assert.equal(state.heavy, false);
});

test('saved references survive restoration and do not encode a fixed amp volume', () => {
  const profile = JSON.parse(JSON.stringify(learnedResponse().toneLearning.profile));
  const quiet = new AudioResponse(profile), louder = new AudioResponse(profile);
  const a = advance(quiet, heavy, 8), b = advance(louder, { ...heavy, rms: heavy.rms * 8 }, 8);
  assert.ok(a.drive > .8); assert.ok(b.drive > .8);
  assert.ok(Math.abs(a.drive - b.drive) < .05);
});

test('silent or indistinguishable examples cannot overwrite working tone references', () => {
  const previous = learnedResponse().toneLearning.profile;
  const learner = new ToneLearning(previous);
  learner.begin('gentle');
  for (let i = 0; i < 320; i++) learner.update(toneVector(gentle, 0), 1 / 60, false);
  assert.match(learner.result.error, /Too little/); assert.equal(learner.profile, previous);
  learner.begin('gentle');
  for (let i = 0; i < 320; i++) learner.update(toneVector(gentle, 0), 1 / 60, true);
  learner.begin('heavy');
  for (let i = 0; i < 320; i++) learner.update(toneVector(gentle, 0), 1 / 60, true);
  assert.match(learner.result.error, /too similar/); assert.equal(learner.profile, previous);
});

test('cancelling setup discards incomplete examples and retains the prior profile', () => {
  const profile = learnedResponse().toneLearning.profile, learner = new ToneLearning(profile);
  learner.begin('gentle');
  for (let i = 0; i < 320; i++) learner.update(toneVector(gentle, 0), 1 / 60, true);
  learner.begin('heavy'); learner.update(toneVector(heavy, 0), .1, true); learner.cancel();
  assert.equal(learner.capture, null); assert.equal(learner.profile, profile);
  assert.equal(learner.begin('heavy'), false, 'a restart needs a fresh gentle example');
});

test('invalid stored tone profiles safely fall back to default detection', () => {
  for (const profile of [null, { version: 0 }, { version: 1, gentle: [0], heavy: [1] },
    { version: 1, gentle: [0,0,0,0,0], heavy: [0,0,0,0,0] },
    { version: 1, gentle: [0,0,0,0,0], heavy: [NaN,1,1,1,1] }]) {
    assert.equal(new ToneLearning(profile).profile, null);
  }
});

test('small fluctuations between notes cannot chatter between Driving and Gentle', () => {
  const state = new VisualState();
  for (let i = 0; i < 3 * 60; i++) state.update({ ...emptyFeatures(), level: .6, drive: .52, character: true }, 1 / 60, true);
  assert.equal(state.character, 'Driving');
  for (let i = 0; i < 6 * 60; i++) {
    state.update({ ...emptyFeatures(), level: .6, drive: i % 30 < 15 ? .32 : .48, character: true }, 1 / 60, true);
    assert.equal(state.character, 'Driving');
  }
});
