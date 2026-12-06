// Timing and bookkeeping for the experiments that would call an image model. No drawing, no
// network: these only decide when a picture would be asked for and when it would arrive.
import { clamp } from '../src/engine.js';
import { SessionProfile } from '../src/sky.js';
import { bucketOf } from './prompts.js';

// Experiment 2: “repaint as I play” with a stand-in for the model. It follows the same rule as
// Painted sky in the studio: a picture is asked for after a few seconds of playing, the next
// only once the last has landed, and each describes the playing since the request before it.
// `latency` is how long a picture is pretended to take, so the lag can be felt.
export class RepaintPlan {
  constructor({ first = 5, gap = 5, latency = 4 } = {}) { this.first = first; this.gap = gap; this.latency = latency; this.profile = new SessionProfile(); this.reset(); }
  reset() { this.profile.reset(); this.time = 0; this.since = 0; this.pending = null; this.count = 0; this.last = null; }
  get busy() { return Boolean(this.pending); }
  // Returns { asked } when a picture is requested and { arrived } when one lands, else {}.
  update(tone, dt, playing = true) {
    dt = clamp(dt, 0, .1); this.time += dt; this.since += dt;
    const events = {};
    if (playing) this.profile.update(tone, dt);
    if (this.pending && this.time >= this.pending.ready) { events.arrived = this.pending; this.last = this.pending; this.pending = null; }
    if (playing && !this.pending && this.since >= this.gap && this.profile.quiet < 2 && this.profile.enough(this.first, 3)) {
      const words = this.profile.describe();
      this.pending = events.asked = { words, bucket: bucketOf(words), number: ++this.count, asked: this.time, ready: this.time + this.latency };
      this.since = 0; this.profile.reset();
    }
    return events;
  }
}

// Experiment 4: the last few seconds of playing as plain measurements, one bin per second.
// This is the whole of what would be sent: no scene, no style, no words about what to paint.
export class DataWindow {
  constructor(seconds = 12) { this.seconds = seconds; this.reset(); }
  reset() { this.time = 0; this.bins = []; this.bin = this.empty(); this.notes = []; }
  empty() { return { span: 0, sounding: 0, level: 0, grit: 0, wobble: 0, brightness: 0, peak: 0, gritPeak: 0 }; }
  update(tone, dt) {
    dt = clamp(dt, 0, .1); this.time += dt;
    const bin = this.bin;
    bin.span += dt;
    if (tone.audible) {
      bin.sounding += dt; bin.level += tone.level * dt; bin.grit += tone.grit * dt; bin.wobble += tone.wobble * dt; bin.brightness += tone.brightness * dt;
      bin.peak = Math.max(bin.peak, tone.level); bin.gritPeak = Math.max(bin.gritPeak, tone.grit);
    }
    if (tone.attack > 0) this.notes.push({ time: this.time, hz: tone.hz > 0 ? tone.hz : 0, strum: Boolean(tone.strum) });
    if (bin.span >= 1) { this.bins.push(bin); this.bin = this.empty(); }
    this.bins = this.bins.slice(-this.seconds);
    this.notes = this.notes.filter(note => this.time - note.time <= this.seconds);
  }
  get playing() { return this.bins.some(bin => bin.sounding > 0) || this.bin.sounding > 0; }
  summary() {
    const bins = [...this.bins, ...(this.bin.span > .2 ? [this.bin] : [])], total = key => bins.reduce((sum, bin) => sum + bin[key], 0);
    const span = total('span'), sounding = Math.max(total('sounding'), 1e-6), pitched = this.notes.filter(note => note.hz > 0).map(note => note.hz);
    return {
      seconds: span, notes: this.notes.length, notes_per_minute: span > 0 ? this.notes.length / span * 60 : 0,
      strums: this.notes.filter(note => note.strum).length, silence: span > 0 ? 1 - total('sounding') / span : 1,
      loudness: { mean: total('level') / sounding, peak: Math.max(0, ...bins.map(bin => bin.peak)) },
      grit: { mean: total('grit') / sounding, peak: Math.max(0, ...bins.map(bin => bin.gritPeak)) },
      wobble: total('wobble') / sounding, brightness: total('brightness') / sounding,
      pitch_hz: { low: pitched.length ? Math.min(...pitched) : 0, high: pitched.length ? Math.max(...pitched) : 0 },
      series: {
        loudness: bins.map(bin => bin.level / Math.max(bin.span, 1e-6)), grit: bins.map(bin => bin.grit / Math.max(bin.sounding, 1e-6)),
        midi: pitched.map(hz => Math.round(69 + 12 * Math.log2(hz / 440))),
      },
    };
  }
}

// A picture made from the data alone, with no model: the numbers choose one Julia set.
// The same playing always gives the same picture, and different playing a different one.
export function portraitFromData(data) {
  const midi = data.series?.midi || [], mean = midi.length ? midi.reduce((sum, value) => sum + value, 0) / midi.length : 52;
  const spread = midi.length ? Math.max(...midi) - Math.min(...midi) : 0;
  const angle = (mean - 40) / 36 * Math.PI * 2 + (data.notes_per_minute || 0) / 240 + spread * .05;
  return {
    c: [Math.cos(angle) * .7885, Math.sin(angle) * .7885], zoom: 1.35 - clamp(data.loudness?.mean || 0) * .45,
    fold: clamp(((data.grit?.mean || 0) - .15) / .6), turn: (data.wobble || 0) * .6, glow: clamp(data.loudness?.peak || 0) * .6, hue: clamp((mean - 40) / 43),
  };
}

// One number for “how intense is the playing right now”, shared by every experiment.
// It rises over about a second and falls over a few, so a short rest does not empty the picture.
// Loudness, grit and how fast the notes are coming all feed it, so clean playing can reach the
// middle of the range by being loud and busy, and only distortion takes it to the top.
export class Intensity {
  constructor() { this.reset(); }
  reset() { this.value = 0; this.rate = 0; }
  update(tone, dt) {
    dt = clamp(dt, 0, .1);
    // Each note adds to a count that drains away, which settles near the notes per second.
    this.rate *= Math.exp(-dt / 1.5);
    if (tone.attack > 0) this.rate += 1 / 1.5;
    const target = tone.audible ? clamp(tone.level * .4 + tone.grit * .6 + clamp(this.rate / 8) * .3) : 0;
    this.value += (target - this.value) * (1 - Math.exp(-dt / (target > this.value ? 1.2 : 3.5)));
    return this.value;
  }
}
