import { clamp, smooth } from './engine.js';
import { PAPER, pitchPosition, seeded } from './brush.js';

const { width: W, height: H } = PAPER, TAU = Math.PI * 2;
// Where the sky meets the hills, as a fraction of the paper height.
export const HORIZON = .66;
export const SKY_LIMITS = { clouds: 64, stars: 140, boltGap: .65 };
// How visible an element is: it eases in after it appears and out before it expires.
export const presence = (item, rise = .8, fall = 5) => clamp(item.age / rise) * clamp((item.life - item.age) / fall);

// The living sky. The backdrop never changes; this decides what the playing adds to it.
// Like the brush engine it only works out what exists and where, and leaves drawing to the view.
//  · soft clean notes light stars, louder clean notes add fair-weather clouds
//  · intensity (loudness and grit together) builds a storm: dark clouds, then rain, then lightning
//  · wobble lights an aurora and picks up the wind
// When the playing stops the weather clears and the plain backdrop returns.
export class SkyScene {
  constructor(seed = 11) { this.seed = seed; this.reset(); }
  reset() {
    this.random = seeded(this.seed);
    this.time = 0; this.storm = 0; this.wind = .15; this.aurora = 0; this.sway = 0; this.glow = 0; this.flash = 0;
    this.clouds = []; this.stars = []; this.bolts = []; this.glints = [];
    this.lastBolt = -10; this.gather = 0; this.held = null;
  }
  get rain() { return clamp((this.storm - .42) / .4); }
  get touched() { return this.clouds.length + this.stars.length > 0; }

  addCloud(nx, strength, dark, ambient = false) {
    const random = this.random, size = H * (.07 + strength * .07) * (ambient ? 1.25 : 1);
    const lobes = Array.from({ length: 5 }, (_, i) => [(i - 2) * .55 + (random() - .5) * .3, (random() - .5) * .35 - (i === 2 ? .25 : 0), .55 + random() * .45]);
    const cloud = { x: nx * W, y: H * (.07 + random() * (ambient ? .28 : .4)), size, dark: clamp(dark), lobes, age: 0, life: 22 + random() * 16, depth: .6 + random() * .8, grow: 1 };
    this.clouds.push(cloud);
    return cloud;
  }
  addStar(nx, strength, warm) {
    const random = this.random;
    const star = { x: nx * W, y: H * (.03 + random() * .45), size: 1.4 + strength * 2.4, warm: clamp(warm), phase: random() * TAU, age: 0, life: 40 + random() * 30, grow: 1 };
    this.stars.push(star);
    return star;
  }
  addBolt(nx) {
    const random = this.random, steps = 8 + Math.floor(random() * 4), top = H * (.1 + random() * .1), end = H * (HORIZON - .04 + random() * .1);
    const points = [[nx * W, top]];
    for (let i = 1; i <= steps; i++) points.push([points[i - 1][0] + (random() - .5) * W * .055, top + (end - top) * i / steps]);
    const fork = 2 + Math.floor(random() * (steps - 4)), side = random() < .5 ? -1 : 1, branch = [points[fork]];
    for (let i = 1; i <= 3; i++) branch.push([branch[i - 1][0] + side * W * (.012 + random() * .02), branch[i - 1][1] + H * (.025 + random() * .03)]);
    this.bolts.push({ points, branch, age: 0, life: .45 });
    this.flash = 1; this.lastBolt = this.time;
  }
  // One note or strum arrives. Pitch places it: low notes to the left, high notes to the right.
  strike(tone) {
    const random = this.random, pitched = tone.hz > 0 && tone.clarity > .75;
    const target = pitched ? pitchPosition(tone.hz) : clamp(.15 + tone.brightness * .7);
    const strength = clamp(.35 + tone.attack * .4 + tone.level * .5, .3, 1.25), count = tone.strum ? 3 : 1;
    const calm = tone.grit < .3 && this.storm < .35;
    let item = null;
    for (let i = 0; i < count; i++) {
      // A strum has no single pitch to place it, so it scatters across the sky.
      const nx = clamp(target + (random() - .5) * (count > 1 ? .9 : .1), .03, .97);
      item = calm && tone.level < .55 ? this.addStar(nx, strength, tone.brightness) : this.addCloud(nx, strength, calm ? 0 : tone.grit);
      this.glints.push({ x: item.x, y: item.y, r: H * .03 * strength, age: 0, life: .7 });
    }
    this.held = item;
    if (this.storm > .5 && (tone.grit > .35 || tone.level > .75) && this.time - this.lastBolt >= SKY_LIMITS.boltGap) this.addBolt(clamp(target + (random() - .5) * .5, .05, .95));
  }

  update(tone, dt) {
    dt = clamp(dt, 0, .1); this.time += dt;
    const playing = Boolean(tone.audible);
    // Loudness alone only clouds the sky over; it takes grit as well to bring the storm.
    const intensity = playing ? clamp(tone.level * .35 + tone.grit * .75) : 0;
    this.storm = smooth(this.storm, intensity, dt, intensity > this.storm ? 3.5 : 10);
    const wobble = playing ? tone.wobble : 0;
    this.wind = smooth(this.wind, .15 + this.storm * .7 + wobble * .35, dt, 1.5);
    this.aurora = smooth(this.aurora, this.storm < .5 ? wobble : 0, dt, wobble > this.aurora ? 1 : 3.5);
    this.sway = playing ? tone.sway : smooth(this.sway, 0, dt, .4);
    this.glow = smooth(this.glow, playing ? tone.level : 0, dt, playing && tone.level > this.glow ? .06 : .5);
    this.flash *= Math.exp(-dt / .09);

    if (tone.attack > 0) this.strike(tone);
    // A held note keeps feeding the cloud or star it started.
    else if (playing && this.held) this.held.grow = Math.min(1.35, this.held.grow + dt * .25);
    if (!playing) this.held = null;
    // A storm also thickens by itself, so one long distorted chord still fills the sky.
    this.gather += dt * clamp((this.storm - .3) / .5) * 2.2;
    while (this.gather >= 1) { this.gather -= 1; this.addCloud(this.random(), .5 + this.random() * .4, 1, true); }

    const push = W * (.006 + this.wind * .03) * dt;
    for (const cloud of this.clouds) {
      cloud.age += dt * (playing ? 1 : 2.2);
      cloud.x += push * cloud.depth;
      if (cloud.x - cloud.size * 2 > W) cloud.x = -cloud.size * 2;
    }
    for (const star of this.stars) star.age += dt;
    for (const bolt of this.bolts) bolt.age += dt;
    for (const glint of this.glints) glint.age += dt;
    // The sky only holds as much cloud as the playing is intense: a few for calm playing, a full bank for a storm.
    this.clouds = this.trim(this.clouds, Math.round(8 + this.storm * (SKY_LIMITS.clouds - 8)), 1.2);
    this.stars = this.trim(this.stars, SKY_LIMITS.stars, 2);
    this.bolts = this.bolts.filter(bolt => bolt.age < bolt.life);
    this.glints = this.glints.filter(glint => glint.age < glint.life).slice(-24);
  }
  // Past the limit the oldest are hurried out so they fade and do not vanish in one frame.
  trim(items, limit, seconds) {
    const alive = items.filter(item => item.age < item.life);
    for (let i = 0; i < alive.length - limit; i++) alive[i].life = Math.min(alive[i].life, alive[i].age + seconds);
    return alive.slice(-(limit + 16));
  }
}

// What a session sounded like, in plain words: the basis for a picture painted at the end.
// It only keeps running totals. No audio leaves the frame loop.
export const PROFILE_SECONDS = 20;
export class SessionProfile {
  constructor() { this.reset(); }
  reset() { this.span = 0; this.sounding = 0; this.quiet = Infinity; this.notes = 0; this.level = 0; this.grit = 0; this.wobble = 0; this.position = 0; this.pitched = 0; }
  update(tone, dt) {
    if (tone.attack > 0) { this.notes++; if (tone.hz > 0) { this.position += pitchPosition(tone.hz); this.pitched++; } }
    this.quiet = tone.audible ? 0 : this.quiet + dt;
    // Short rests between phrases are part of the playing; a long silence is not.
    if (this.quiet < 2) this.span += dt;
    if (!tone.audible) return;
    this.sounding += dt; this.level += tone.level * dt; this.grit += tone.grit * dt; this.wobble += tone.wobble * dt;
  }
  // Enough playing to say something about it: a stretch of time and a handful of notes.
  enough(seconds, notes) { return this.span >= seconds && this.notes >= notes; }
  get ready() { return this.enough(PROFILE_SECONDS, 8); }
  describe() {
    const sounding = Math.max(this.sounding, 1e-6), level = this.level / sounding, grit = this.grit / sounding, wobble = this.wobble / sounding;
    const rate = this.notes / Math.max(this.span, 1e-6) * 60, position = this.pitched ? this.position / this.pitched : .5;
    return {
      pace: rate < 70 ? 'slow' : rate < 170 ? 'steady' : 'fast',
      loudness: level < .3 ? 'soft' : level < .6 ? 'moderate' : 'loud',
      tone: grit < .25 ? 'clean' : grit < .55 ? 'crunchy' : 'heavy',
      motion: wobble > .3 ? 'swaying' : 'still',
      register: position < .35 ? 'low' : position < .6 ? 'middle' : 'high',
    };
  }
}
