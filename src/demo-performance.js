import { clamp } from './engine.js';
import { idleTone } from './tone-tracker.js';

const E2 = 82.41, semitone = n => E2 * 2 ** (n / 12);
// Three short sections so the brush shows each tone character without a guitar:
// clean picking, a wobbling chorus-like passage, then a heavy riff.
const SECTIONS = [
  { until: 12, gap: .5, hold: .42, level: .45, grit: .04, wobble: 0, brightness: .4, notes: [17, 20, 24, 27, 29, 27, 24, 20, 22, 24, 29, 32] },
  { until: 23, gap: .95, hold: .9, level: .5, grit: .08, wobble: .8, brightness: .55, notes: [24, 31, 27, 34, 29, 36, 32, 27] },
  { until: 37, gap: .21, hold: .17, level: .88, grit: .92, wobble: 0, brightness: .5, notes: [0, 0, 3, 0, 0, 5, 0, 0, 6, 5, 3, 0, 0, 12, 0, 10], strumEvery: 8 },
  { until: 41, gap: 4, hold: 3.4, level: .6, grit: .1, wobble: .35, brightness: .45, notes: [19] },
];
export const DEMO_SECONDS = 42;

export class DemoPerformance {
  constructor() { this.time = 0; this.note = -1; this.section = -1; }
  get done() { return this.time >= DEMO_SECONDS; }
  update(dt) {
    this.time += dt;
    const index = SECTIONS.findIndex(section => this.time < section.until);
    if (index < 0) return idleTone();
    const section = SECTIONS[index], start = index ? SECTIONS[index - 1].until : 0;
    const local = this.time - start, note = Math.floor(local / section.gap), within = local - note * section.gap;
    const fresh = note !== this.note || index !== this.section;
    this.note = note; this.section = index;
    if (within > section.hold) return { ...idleTone(), grit: section.grit, brightness: section.brightness };
    const strum = Boolean(section.strumEvery) && note % section.strumEvery === section.strumEvery - 1;
    const decay = Math.exp(-within / Math.max(.25, section.hold * 1.4));
    const accent = note % 4 === 0 ? 1 : .8;
    return {
      audible: true, level: clamp(section.level * accent * (.55 + .45 * decay)),
      attack: fresh ? clamp(.45 + section.level * .5 * accent) : 0, strum: fresh && strum,
      grit: section.grit, wobble: section.wobble,
      sway: section.wobble ? Math.sin(this.time * Math.PI * 2 * 3.1) * Math.sqrt(section.wobble) : 0,
      brightness: section.brightness,
      hz: strum ? 0 : semitone(section.notes[note % section.notes.length]), clarity: strum ? 0 : .95,
    };
  }
}
