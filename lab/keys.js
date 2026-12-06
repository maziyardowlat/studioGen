// Notes from the computer keyboard, so the experiments can be tried without a guitar.
// The home row and the row above it are a minor pentatonic scale from low E; Space is a strum.
// Loudness, grit and wobble are set by hand, since a key has no tone of its own.
import { clamp } from '../src/engine.js';
import { idleTone } from '../src/tone-tracker.js';

const E2 = 82.41, TAU = Math.PI * 2;
const STEPS = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];
export const KEY_NOTES = Object.fromEntries([...'asdfghjkl;'].map((key, i) => [key, STEPS[i]]).concat([...'qwertyuiop'].map((key, i) => [key, STEPS[i] + 12])));
export const keyHz = key => E2 * 2 ** (KEY_NOTES[key] / 12);

export class KeyboardPlayer {
  constructor() { this.level = .5; this.grit = 0; this.wobble = 0; this.reset(); }
  reset() { this.down = new Set(); this.pending = null; this.hz = 0; this.since = 9; this.released = 9; this.time = 0; this.sounding = false; }
  // Returns true when the key is one of the playable ones, so the page can stop it scrolling.
  press(key) {
    const strum = key === ' ';
    if (!strum && !Object.hasOwn(KEY_NOTES, key)) return false;
    if (!this.down.has(key)) { this.down.add(key); this.pending = { hz: strum ? 0 : keyHz(key), strum }; }
    return true;
  }
  release(key) { this.down.delete(key); }
  get active() { return this.sounding; }
  update(dt) {
    this.time += dt;
    let attack = 0, strum = false;
    if (this.pending) { this.hz = this.pending.hz; strum = this.pending.strum; attack = clamp(.45 + this.level * .5); this.since = 0; this.released = 0; this.pending = null; this.sounding = true; }
    else this.since += dt;
    this.released = this.down.size ? 0 : this.released + dt;
    // A note rings while its key is held, for up to six seconds, and dies away just after release.
    if (!this.sounding || this.released >= .25 || this.since >= 6) { this.sounding = false; return idleTone(); }
    const ring = .55 + .45 * Math.exp(-this.since / 1.2), tail = 1 - this.released / .25;
    return {
      audible: true, level: clamp(this.level * ring * tail), attack, strum, grit: this.grit, wobble: this.wobble,
      sway: Math.sin(this.time * TAU * 3.1) * Math.sqrt(this.wobble), brightness: clamp(.3 + this.hz / 900),
      hz: this.hz, clarity: this.hz ? .95 : 0,
    };
  }
}
