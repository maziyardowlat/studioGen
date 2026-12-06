// Experiment 3: a still picture that small things pop into as the playing gets more intense.
// This file decides what is asked for, when it arrives and where it sits. It has no drawing
// code (that is sprites.js), so the rules can be tested without a browser.
//
// Two ways the things could reach the page are modelled, because they behave very differently:
//  · pack: a set of sprites painted once beforehand. A note's sprite appears at once.
//  · live: each sprite is painted on request. Requests are served one at a time, as the real
//    image route does, each taking `latency` seconds, so sprites trail behind the playing and
//    a busy passage overflows the queue.
import { clamp } from '../src/engine.js';
import { PAPER, pitchPosition, seeded } from '../src/brush.js';
import { ASSETS, TIERS, tierOf } from './prompts.js';

const { width: W, height: H } = PAPER;
export const POPIN_LIMITS = { shown: 48, queue: 6 };

export class PopIns {
  constructor(seed = 29) { this.seed = seed; this.tiers = TIERS; this.mode = 'pack'; this.latency = 5; this.price = .006; this.reset(); }
  reset() {
    this.random = seeded(this.seed); this.time = 0; this.items = []; this.waiting = []; this.busyUntil = 0;
    this.asked = 0; this.arrived = 0; this.skipped = 0; this.kinds = new Set(); this.log = [];
  }
  configure({ tiers, mode, latency, price } = {}) {
    if (tiers) this.tiers = tiers;
    if (mode) this.mode = mode;
    if (Number.isFinite(latency)) this.latency = latency;
    if (Number.isFinite(price)) this.price = price;
  }
  // What the session has cost so far. A pack is paid for once per kind of sprite, however often
  // each is shown; live painting pays for every single one.
  get cost() { return (this.mode === 'pack' ? this.kinds.size : this.asked) * this.price; }
  get packCost() { return new Set(this.tiers.flat()).size * this.price; }

  ask(tone, intensity) {
    const random = this.random, tier = tierOf(intensity);
    // Mostly the current tier, sometimes a gentler one, so a storm still has birds in it.
    const from = this.tiers[random() < .75 ? tier : Math.floor(random() * (tier + 1))];
    const kind = from[Math.floor(random() * from.length)], [top, bottom] = ASSETS[kind].zone;
    const place = tone.hz > 0 && tone.clarity > .75 ? pitchPosition(tone.hz) : random();
    const strength = clamp(.35 + tone.attack * .4 + tone.level * .5, .3, 1.25);
    const request = {
      kind, x: W * clamp(place * .9 + .05 + (random() - .5) * .12, .03, .97), y: H * (top + random() * (bottom - top)),
      size: H * (.035 + strength * .04), tint: place, seed: random() * 1000, asked: this.time, ready: this.time,
    };
    if (this.mode === 'live') {
      if (this.waiting.length >= POPIN_LIMITS.queue) { this.skipped++; return null; }
      // One at a time: this one starts when the one before it has finished.
      this.busyUntil = Math.max(this.busyUntil, this.time) + this.latency * (.7 + random() * .6);
      request.ready = this.busyUntil;
    }
    this.asked++; this.kinds.add(kind);
    this.waiting.push(request);
    this.log.push({ time: this.time, kind, tier, wait: request.ready - this.time });
    if (this.log.length > 40) this.log.shift();
    return request;
  }
  update(tone, dt, intensity = 0) {
    dt = clamp(dt, 0, .1); this.time += dt;
    if (tone.attack > 0) {
      // Gentle playing brings one thing every few notes; heavy playing brings one with every note.
      const chance = .25 + intensity * .6, count = tone.strum ? 2 + Math.round(intensity * 2) : 1;
      for (let i = 0; i < count; i++) if (this.random() < chance) this.ask(tone, intensity);
    }
    for (const request of this.waiting) if (request.ready <= this.time) {
      this.items.push({ ...request, age: 0, life: 14 + this.random() * 12, late: this.time - request.asked });
      this.arrived++;
    }
    this.waiting = this.waiting.filter(request => request.ready > this.time);
    for (const item of this.items) item.age += dt;
    const alive = this.items.filter(item => item.age < item.life);
    // Past the limit the oldest are hurried out so they fade and do not vanish in one frame.
    for (let i = 0; i < alive.length - POPIN_LIMITS.shown; i++) alive[i].life = Math.min(alive[i].life, alive[i].age + 1.2);
    this.items = alive;
  }
}
