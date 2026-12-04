import { clamp, smooth } from './engine.js';
import { ToneLearning, toneVector, learnedDrive } from './tone-learning.js';

const percentile = (samples, amount) => {
  if (!samples.length) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * amount)];
};

// Musical controls use the player's dynamic range, rather than a fixed microphone gain.
// Only scalar audio features are retained; there is no recording or network activity here.
export class AudioResponse {
  constructor(toneProfile = null) {
    this.time = 0;
    this.noiseFloor = .00025;
    this.reference = .012;
    this.peak = 0;
    this.envelope = 0;
    this.fluxAverage = .04;
    this.lastAttack = -1;
    this.attacks = [];
    this.sustain = 0;
    this.playingTime = 0;
    this.calibration = null;
    this.calibrated = false;
    this.noiseTime = 0;
    this.toneLearning = new ToneLearning(toneProfile);
    this.textureEnvelope = 0; this.lastSound = -1;
  }

  beginCalibration() {
    this.toneLearning.cancel();
    this.calibration = { phase: 'noise', elapsed: 0, duration: 2, samples: [] };
    this.attacks = [];
    this.playingTime = 0;
  }

  // Start from a measured room level, so steady background sound is not taken for playing.
  adoptNoiseFloor(rms) {
    if (!(rms > 0)) return;
    this.noiseFloor = Math.max(.000015, rms);
    this.reference = Math.max(this.reference, this.noiseFloor * 3);
    this.peak = 0; this.playingTime = 0; this.attacks = []; this.noiseTime = 0;
  }

  status() {
    if (this.calibration) return { phase: this.calibration.phase, seconds: Math.max(1, Math.ceil(this.calibration.duration - this.calibration.elapsed)) };
    return { phase: this.calibrated ? 'ready' : this.playingTime < 4 ? 'learning' : 'adapted' };
  }

  update(raw, dt, sensitivity = 1) {
    dt = clamp(dt, 1 / 240, .15);
    this.time += dt;
    if (this.calibration) {
      const stage = this.calibration;
      stage.elapsed += dt;
      stage.samples.push(raw.rms);
      if (stage.elapsed >= stage.duration) {
        if (stage.phase === 'noise') {
          this.noiseFloor = Math.max(.000015, percentile(stage.samples, .85) * 1.05);
          this.calibration = { phase: 'playing', elapsed: 0, duration: 5, samples: [] };
          this.peak = 0;
        } else {
          this.reference = Math.max(this.noiseFloor * 3, percentile(stage.samples, .9) * 1.18);
          this.calibrated = true;
          this.calibration = null;
          this.playingTime = 4;
        }
      }
    }

    const relativeChange = Math.abs(raw.rms / Math.max(this.envelope, this.noiseFloor, .00001) - 1);
    const steadyNoise = raw.flatness > .45 && raw.crest > 2.7 && relativeChange < .08;
    this.noiseTime = steadyNoise ? this.noiseTime + dt : 0;
    if (!this.calibrated && !this.calibration && !this.toneLearning.capture && this.noiseTime > .8) {
      this.noiseFloor = smooth(this.noiseFloor, raw.rms * .95, dt, .3);
    }
    const floor = this.noiseFloor;
    const gate = clamp((raw.rms - floor * (1 + .2 / sensitivity)) / Math.max(floor * .8, .00002));
    const roomScan = this.calibration?.phase === 'noise';
    const audible = gate > .12 && !roomScan;
    if (audible) {
      this.lastSound = this.time;
      this.playingTime += dt;
      this.peak = Math.max(raw.rms, this.peak * Math.exp(-dt / 10));
      if (!this.calibrated) {
        const target = Math.max(floor * 3, this.peak * 1.3);
        const response = this.playingTime < 3 ? .55 : target > this.reference ? 1.3 : 24;
        this.reference = smooth(this.reference, target, dt, response);
      }
    }
    const signal = Math.sqrt(Math.max(0, raw.rms * raw.rms - floor * floor));
    const range = Math.sqrt(Math.max(.000000001, this.reference * this.reference - floor * floor));
    const level = audible ? clamp(Math.pow(signal / range, .65) * .82 * sensitivity) * gate : 0;

    const rise = raw.rms / Math.max(this.envelope, floor, .00001) - 1;
    const flux = raw.onset;
    const attack = audible && this.time - this.lastAttack > .105 &&
      (rise > .1 || flux > Math.max(.13, this.fluxAverage * 1.7));
    let onset = 0;
    if (attack) {
      this.lastAttack = this.time;
      this.attacks.push(this.time);
      onset = clamp(.3 + Math.max(0, rise) * 2.7 + flux * .55);
    }
    this.attacks = this.attacks.filter(time => this.time - time < 2.5);
    const recentSound = this.time - this.lastSound < .35 && !roomScan;
    const rhythm = recentSound ? clamp(this.attacks.length / 11) : 0;
    this.envelope = smooth(this.envelope, raw.rms, dt, .09);
    this.fluxAverage = smooth(this.fluxAverage, flux, dt, .65);
    this.sustain = smooth(this.sustain, audible ? 1 : 0, dt, .6);

    const compressed = clamp((4.2 - (raw.crest || 4.2)) / 2.7);
    // Low crest factor also describes a clean sustained note. Require spectral
    // texture before compression contributes, rather than treating it as distortion.
    const broadband = clamp(((raw.flatness || 0) - .08) / .52);
    const harmonic = clamp(((raw.harmonicRichness || 0) - .12) / .2) * compressed;
    const texture = audible ? Math.max(broadband * (.65 + compressed * .35), harmonic) : 0;
    this.textureEnvelope = smooth(this.textureEnvelope, texture, dt, texture > this.textureEnvelope ? .1 : .8);
    const vector = toneVector(raw, rhythm);
    const capturing = Boolean(this.toneLearning.capture);
    this.toneLearning.update(vector, dt, audible);
    if (audible && this.toneLearning.profile) this.learnedEnvelope = learnedDrive(this.toneLearning.profile, vector);
    const drive = recentSound ? this.toneLearning.profile
      ? this.learnedEnvelope || 0
      : clamp(this.textureEnvelope * .68 + rhythm * .2 + this.sustain * .12) : 0;
    return {
      ...raw, level, onset, rhythm, drive, texture,
      brightness: audible ? raw.brightness : 0,
      sustain: this.sustain, audible, character: true,
      calibrating: Boolean(this.calibration),
      learning: this.playingTime < 4 || capturing,
    };
  }
}
