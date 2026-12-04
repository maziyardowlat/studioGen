import { clamp, smooth } from './engine.js';

export const idleTone = () => ({ audible: false, level: 0, attack: 0, strum: false, grit: 0, wobble: 0, sway: 0, brightness: 0, hz: 0, clarity: 0 });

// Turns per-frame audio features and a pitch estimate into what the brush needs:
// when a note starts, which note it is, how gritty the tone is and how much it wobbles.
export class ToneTracker {
  constructor() { this.reset(); }
  reset() {
    this.time = 0; this.level = 0; this.grit = 0; this.brightness = 0; this.wobble = 0;
    this.hz = 0; this.clarity = 0; this.sinceAttack = 1; this.pending = null;
    this.present = false; this.candidate = 0; this.agree = 0; this.textures = [];
    this.fast = null; this.slow = null; this.mean = 0; this.swing = 0; this.energy = 0; this.sign = 0; this.crossings = [];
  }
  // `gate` is the raw microphone level a sound must reach before it may start a stroke.
  // It sits above the measured room noise, so a fan, hum or distant voice leaves the paper alone.
  // `learned` says the player has taught the app their own clean and distorted tones,
  // in which case the drive value already reflects their amp and is used directly.
  update(features, pitch, dt, gate = 0, learned = false) {
    dt = clamp(dt, 1 / 240, .15); this.time += dt;
    const heard = Boolean(features.audible) && !features.calibrating;
    const rms = gate > 0 ? features.rms || 0 : Infinity;
    // A ringing note may fall a little below the starting level before the brush lifts.
    this.present = heard && (rms >= gate || (this.present && rms >= gate * .7));

    if (heard && features.onset > 0) {
      // The analysis window still holds the previous note on the attack frame, so the
      // brush waits a few frames for the new pitch before it starts its stroke.
      this.pending = { strength: features.onset, age: 0, peak: rms };
      this.sinceAttack = 0; this.hz = 0; this.clarity = 0;
      this.fast = null; this.slow = null; this.mean = 0; this.sign = 0;
    } else this.sinceAttack += dt;
    // Room noise can look pitched for a single frame. A real note gives the same
    // answer on consecutive frames, so require agreement before trusting it.
    const clear = heard && pitch.hz > 0 && pitch.clarity > .8;
    this.agree = clear ? this.candidate && Math.abs(Math.log2(pitch.hz / this.candidate)) < .04 ? this.agree + 1 : 1 : 0;
    this.candidate = clear ? pitch.hz : 0;
    if (this.agree >= 2 && this.sinceAttack >= .03) { this.hz = pitch.hz; this.clarity = pitch.clarity; }
    if (!heard) { this.hz = 0; this.clarity = 0; }

    let attack = 0, strum = false;
    if (this.pending) {
      const pending = this.pending;
      pending.age += dt; pending.peak = Math.max(pending.peak, rms);
      if (!heard) this.pending = null;
      else if (pending.peak >= gate) {
        if (this.hz > 0 && pending.age >= .03) { attack = pending.strength; this.pending = null; }
        else if (pending.age >= .09) {
          // Without a clear pitch only a clearly loud hit counts, as a strum.
          if (pending.peak >= gate * 2) { attack = pending.strength; strum = true; }
          this.pending = null;
        }
      } else if (pending.age >= .12) this.pending = null;
      if (attack) this.present = true;
    }
    const audible = this.present;

    const level = audible ? features.level || 0 : 0;
    this.level = smooth(this.level, level, dt, level > this.level ? .03 : .2);
    // Grit without taught tones leans clean. Distortion fills the gaps between a note's
    // harmonics for as long as it rings, whereas a clean pick attack or muted strum only
    // does so for an instant. So judge the quieter part of the last half second, not its
    // peaks, and ignore how busy or sustained the playing is.
    if (audible && this.sinceAttack > .06) {
      const dense = clamp(((features.flatness || 0) - .16) / .34), squashed = clamp((4.2 - (features.crest || 4.2)) / 2.7);
      this.textures.push([this.time, dense * (.5 + .5 * squashed)]);
    }
    this.textures = this.textures.filter(([time]) => this.time - time < .5);
    let steady = 0;
    if (this.textures.length >= 5) { const sorted = this.textures.map(entry => entry[1]).sort((a, b) => a - b); steady = sorted[Math.floor((sorted.length - 1) * .3)]; }
    // A taught drive rests near .12 for the clean example; stretch its useful range to 0–1.
    const grit = !audible ? 0 : learned ? clamp(((features.drive || 0) - .2) / .55) : steady;
    this.grit = smooth(this.grit, grit, dt, grit > this.grit ? .2 : audible ? .5 : 1.4);
    if (audible) this.brightness = smooth(this.brightness, features.brightness || 0, dt, .25);

    // Wobble: chorus, flanger and phaser sweep the tone colour back and forth while a
    // note rings. Follow the spectral centre within each note and look for a repeating
    // swing, ignoring the steady darkening of a decaying note.
    if (audible && this.sinceAttack > .12 && features.centroid > 0) {
      const value = Math.log2(features.centroid);
      if (this.fast === null) { this.fast = value; this.slow = value; this.mean = 0; }
      this.fast = smooth(this.fast, value, dt, .04);
      this.slow = smooth(this.slow, value, dt, .6);
      const deviation = this.fast - this.slow;
      this.mean = smooth(this.mean, deviation, dt, .5);
      this.swing = deviation - this.mean;
      const sign = this.swing > .008 ? 1 : this.swing < -.008 ? -1 : 0;
      if (sign && sign !== this.sign) { if (this.sign) this.crossings.push(this.time); this.sign = sign; }
      this.energy = smooth(this.energy, this.swing * this.swing, dt, .45);
    } else {
      this.swing = 0;
      this.energy = smooth(this.energy, 0, dt, audible ? 1.2 : .5);
    }
    this.crossings = this.crossings.filter(time => this.time - time < 1.6);
    const repeating = clamp((this.crossings.length - 1) / 3);
    const amount = clamp((Math.sqrt(this.energy) - .01) / .045) * repeating;
    this.wobble = smooth(this.wobble, amount, dt, amount > this.wobble ? .35 : .9);

    return {
      audible, level: this.level, attack, strum, grit: this.grit, wobble: this.wobble,
      sway: clamp(this.swing / .1, -1, 1) * Math.sqrt(this.wobble),
      brightness: this.brightness, hz: audible ? this.hz : 0, clarity: audible ? this.clarity : 0,
    };
  }
}
