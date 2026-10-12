import test from 'node:test';
import assert from 'node:assert/strict';
import { Microphone } from '../src/audio.js';
import { VisualState } from '../src/engine.js';

// Synthetic input fixtures exercise the actual microphone-to-world path at modest signal levels.
// These contain no real microphone capture and never request permission or access a server.
function inputFixture(kind, volume = 1) {
  const microphone = new Microphone();
  let time = 0;
  microphone.context = { state: 'running', sampleRate: 48000, get currentTime() { return time; } };
  microphone.samples = new Float32Array(2048);
  microphone.spectrum = new Float32Array(1024);
  microphone.previous = new Float32Array(1024).fill(-Infinity);
  const shape = Array.from({ length: 2048 }, (_, i) => kind === 'crunchy'
    ? Math.tanh(Math.sin(i * .074) * 4)
    : Math.sin(i * .074) * Math.pow(.5 + .5 * Math.cos(i * .006), 4));
  const shapeRms = Math.sqrt(shape.reduce((sum, sample) => sum + sample * sample, 0) / shape.length);
  microphone.analyser = {
    fftSize: 2048,
    getFloatTimeDomainData(samples) {
      const beat = Math.pow(Math.max(0, Math.sin(time * (kind === 'crunchy' ? 24 : 17))), 6);
      const rms = (kind === 'crunchy' ? .0022 + beat * .0005 : .0016 + beat * .0008) * volume;
      for (let i = 0; i < samples.length; i++) samples[i] = shape[i] / shapeRms * rms;
    },
    getFloatFrequencyData(spectrum) {
      for (let i = 0; i < spectrum.length; i++) {
        const hz = i * 48000 / 2048, fundamental = 110;
        const distance = Math.abs(hz / fundamental - Math.round(hz / fundamental));
        const harmonic = Math.exp(-Math.pow(distance / .08, 2)) * .0007 * Math.exp(-hz / 1500);
        const broad = kind === 'crunchy' && hz > 100 ? .00012 * Math.exp(-hz / 3000) : .0000001;
        spectrum[i] = 20 * Math.log10((harmonic + broad) * volume);
      }
    },
  };
  return { microphone, next() { time += 1 / 60; return microphone.read(1); } };
}

test('a quiet crunchy passage can leave a gentle world without increasing microphone volume', () => {
  const gentle = inputFixture('gentle'), crunchy = inputFixture('crunchy'), state = new VisualState();
  for (let i = 0; i < 20 * 60; i++) state.update(gentle.next(), 1 / 60, true);
  assert.notEqual(state.world, 'storm', 'gentle fingerpicking should not be classified as heavy');
  for (let i = 0; i < 18 * 60; i++) state.update(crunchy.next(), 1 / 60, true);
  assert.equal(state.world, 'storm', 'a crunchy passage around −53 dBFS should still drive a heavy scene');
});

test('visual response adapts to the same playing at quiet and ordinary microphone gains', () => {
  const quiet = inputFixture('crunchy', 1), louder = inputFixture('crunchy', 8);
  let quietLevel = 0, loudLevel = 0;
  for (let i = 0; i < 12 * 60; i++) {
    const a = quiet.next(), b = louder.next();
    if (i >= 10 * 60) { quietLevel += a.level / 120; loudLevel += b.level / 120; }
  }
  assert.ok(quietLevel > .35, 'quiet playing must produce a useful visual response');
  assert.ok(Math.abs(quietLevel - loudLevel) < .2, 'the same performance should not depend strongly on raw mic gain');
});

test('low-volume plucks still produce visible immediate note accents', () => {
  const input = inputFixture('gentle');
  let peak = 0;
  for (let i = 0; i < 8 * 60; i++) peak = Math.max(peak, input.next().onset);
  assert.ok(peak > .3, 'quiet notes need visible accents even when their RMS is below the old noise cutoff');
});
