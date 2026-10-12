import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioResponse } from '../src/audio-response.js';
import { emptyFeatures } from '../src/engine.js';
const room = { ...emptyFeatures(), rms: .0007, flatness: .8, crest: 3.5 };
const guitar = { ...emptyFeatures(), rms: .0024, flatness: .35, crest: 1.5, brightness: .45 };
const advance = (response, signal, seconds) => {
  let features;
  for (let i = 0; i < seconds * 60; i++) features = response.update(signal, 1 / 60);
  return features;
};

test('room calibration learns background separately from ordinary playing volume', () => {
  const response = new AudioResponse(); response.beginCalibration();
  advance(response, room, 2.2); assert.equal(response.status().phase, 'playing');
  advance(response, guitar, 5.2); assert.equal(response.status().phase, 'ready');
  assert.ok(response.noiseFloor < guitar.rms / 2);
  assert.equal(advance(response, room, 2).level, 0, 'learned room noise must not animate the scene');
  assert.ok(advance(response, guitar, 1).level > .5, 'ordinary playing must still have a useful response');
});
test('steady broadband room noise is not mistaken for a heavy performance', () => {
  const response = new AudioResponse();
  const features = advance(response, { ...room, rms: .0015 }, 12);
  assert.ok(features.level < .02); assert.equal(features.drive, 0);
});
test('a sustained crunchy tone is not absorbed into the background-noise estimate', () => {
  const response = new AudioResponse();
  const features = advance(response, { ...guitar, flatness: .7 }, 30);
  assert.ok(features.level > .5); assert.ok(features.drive > .6);
  assert.ok(response.noiseFloor < guitar.rms / 3);
});
