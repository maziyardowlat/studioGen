import { clamp } from './engine.js';

const weights = [.7, .9, 1.6, .45, .35];
const distance = (a, b) => a.reduce((sum, value, i) => sum + weights[i] * (value - b[i]) ** 2, 0);
export const toneVector = (raw, rhythm) => [
  clamp(raw.flatness || 0), clamp((4.2 - (raw.crest || 4.2)) / 2.7),
  clamp(raw.harmonicRichness || 0), clamp(raw.brightness || 0), clamp(rhythm),
];
export function validToneProfile(profile) {
  const vector = value => Array.isArray(value) && value.length === weights.length && value.every(x => Number.isFinite(x) && x >= 0 && x <= 1);
  return profile?.version === 1 && vector(profile.gentle) && vector(profile.heavy) && distance(profile.gentle, profile.heavy) >= .015;
}
export function learnedDrive(profile, vector) {
  const separation = distance(profile.gentle, profile.heavy);
  const projection = vector.reduce((sum, value, i) => sum + weights[i] * (value - profile.gentle[i]) * (profile.heavy[i] - profile.gentle[i]), 0) / separation;
  return .12 + .76 * clamp(projection);
}

// Five seconds of scalar descriptors per example; no audio samples are retained.
export class ToneLearning {
  constructor(profile = null) {
    this.profile = validToneProfile(profile) ? profile : null;
    this.capture = null; this.gentle = null; this.result = null;
  }
  begin(kind) {
    if (kind !== 'gentle' && kind !== 'heavy' || kind === 'heavy' && !this.gentle) return false;
    if (kind === 'gentle') this.gentle = null;
    this.result = null;
    this.capture = { kind, elapsed: 0, audibleTime: 0, samples: [] };
    return true;
  }
  cancel() { this.capture = null; this.gentle = null; this.result = null; }
  update(vector, dt, audible) {
    if (!this.capture) return;
    const capture = this.capture;
    capture.elapsed += dt;
    if (audible) { capture.audibleTime += dt; capture.samples.push(vector); }
    if (capture.elapsed < 5) return;
    this.capture = null;
    if (capture.audibleTime < 1.5) {
      this.result = { kind: capture.kind, error: 'Too little playing reached the microphone. Try again at your usual volume.' };
      return;
    }
    const center = weights.map((_, dimension) => {
      const values = capture.samples.map(sample => sample[dimension]).sort((a, b) => a - b);
      return values[Math.floor(values.length / 2)];
    });
    if (capture.kind === 'gentle') { this.gentle = center; this.result = { kind: 'gentle' }; return; }
    const profile = { version: 1, gentle: this.gentle, heavy: center };
    if (!validToneProfile(profile)) {
      this.result = { kind: 'heavy', error: 'These examples sound too similar. Try a clearer difference between your gentle phrase and distorted riff.' };
      return;
    }
    this.profile = profile; this.gentle = null; this.result = { kind: 'heavy' };
  }
}
