import test from 'node:test';
import assert from 'node:assert/strict';
import { Microphone } from '../src/audio.js';
import { AudioResponse } from '../src/audio-response.js';
import { VisualState, emptyFeatures } from '../src/engine.js';

// Spectrum and waveform come from the same signal. Earlier crunchy fixtures
// added broad noise to their spectra, which missed harmonic distorted notes.
function harmonicInput(distorted, gain = 1) {
  const size = 2048, rate = 48000;
  const wave = Float32Array.from({ length: size }, (_, i) => {
    const phase = 2 * Math.PI * 110 * i / rate;
    return distorted ? Math.tanh(4 * Math.sin(phase)) : Math.sin(phase) + .15 * Math.sin(2 * phase);
  });
  const rms = Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / size);
  const spectrum = new Float32Array(size / 2).fill(-Infinity);
  for (let bin = 1; bin * rate / size <= 10000; bin++) {
    let real = 0, imaginary = 0;
    for (let i = 0; i < size; i++) {
      const sample = wave[i] / rms * (.5 - .5 * Math.cos(2 * Math.PI * i / (size - 1)));
      const phase = 2 * Math.PI * bin * i / size;
      real += sample * Math.cos(phase); imaginary -= sample * Math.sin(phase);
    }
    spectrum[bin] = 20 * Math.log10(Math.max(1e-10, Math.hypot(real, imaginary) / size));
  }
  const microphone = new Microphone();
  let time = 0, volume = 0;
  microphone.context = { state: 'running', sampleRate: rate, get currentTime() { return time; } };
  microphone.samples = new Float32Array(size);
  microphone.spectrum = new Float32Array(size / 2);
  microphone.previous = new Float32Array(size / 2).fill(-Infinity);
  microphone.analyser = {
    fftSize: size,
    getFloatTimeDomainData(samples) { for (let i = 0; i < size; i++) samples[i] = wave[i] / rms * volume; },
    getFloatFrequencyData(bins) { for (let i = 0; i < bins.length; i++) bins[i] = spectrum[i] + 20 * Math.log10(Math.max(1e-10, volume)); },
  };
  return {
    next() {
      time += 1 / 60;
      // A riff at apartment volume, including short palm-muted gaps.
      volume = (time % .48 < .38 ? .0024 * (.8 + .2 * Math.exp(-(time % .48) * 9)) : .0001) * gain;
      return microphone.read(1);
    },
  };
}

test('harmonic distorted riffs reach Heavy at quiet volume without a noise-like spectrum', () => {
  const input = harmonicInput(true), state = new VisualState();
  let flatness = 0;
  for (let i = 0; i < 26 * 60; i++) {
    const features = input.next(); flatness = Math.max(flatness, features.flatness);
    state.update(features, 1 / 60, true);
  }
  assert.ok(flatness < .08, 'this regression must exercise harmonic rather than broadband distortion');
  assert.equal(state.world, 'storm');
  assert.equal(state.heavy, true);
});

test('the same clean rhythmic signal stays out of Heavy even at greater microphone gain', () => {
  const input = harmonicInput(false, 8), state = new VisualState();
  for (let i = 0; i < 26 * 60; i++) state.update(input.next(), 1 / 60, true);
  assert.notEqual(state.world, 'storm');
  assert.notEqual(state.nextWorld, 'storm');
  assert.equal(state.heavy, false);
});

test('brief muted gaps do not repeatedly reset heavy evidence or its established label', () => {
  const response = new AudioResponse(), state = new VisualState();
  let heavyFrames = 0;
  for (let i = 0; i < 24 * 60; i++) {
    const time = i / 60;
    const raw = { ...emptyFeatures(), rms: time % .5 < .38 ? .0024 : .0001, flatness: .7, crest: 1.5, brightness: .45 };
    state.update(response.update(raw, 1 / 60), 1 / 60, true);
    if (i >= 18 * 60 && state.heavy) heavyFrames++;
  }
  assert.equal(state.world, 'storm');
  assert.ok(heavyFrames > 5.5 * 60, 'Heavy should hold through the small spaces between notes');
});
