// Weather that sits in front of a style picture, one kind per style: snow for the winter style,
// petals for the anime one, and so on. Intensity sets how much of it there is and how fast it
// moves; each note sends a small burst from where its pitch lands; wobble is the wind.
import { clamp, smooth } from '../src/engine.js';
import { PAPER, pitchPosition, seeded } from '../src/brush.js';

const { width: W, height: H } = PAPER, TAU = Math.PI * 2;
// fall and drift are fractions of the paper per second; a negative fall rises.
export const AMBIENCE = {
  petals: { rate: [3, 26], fall: .07, drift: .05, size: [5, 11], colors: ['255,214,226', '255,236,240', '250,226,170'], spin: 2.2 },
  snow: { rate: [8, 150], fall: .09, drift: .02, size: [1.6, 5], colors: ['255,255,255', '226,236,250'], spin: 0 },
  rain: { rate: [0, 260], fall: 1.1, drift: .18, size: [12, 30], colors: ['200,216,236'], spin: 0 },
  motes: { rate: [2, 14], fall: -.015, drift: .012, size: [2, 6], colors: ['255,236,170', '255,210,160', '210,230,255'], spin: 0 },
  embers: { rate: [2, 90], fall: -.14, drift: .05, size: [2, 5.5], colors: ['255,150,60', '255,206,110', '255,96,48'], spin: 0 },
};
export const AMBIENCE_LIMIT = 900;

export class Ambience {
  constructor(kind = 'petals', seed = 31) { this.seed = seed; this.kind = kind; this.reset(); }
  reset() { this.random = seeded(this.seed); this.items = []; this.time = 0; this.wind = 0; this.owed = 0; this.amount = 0; }
  setKind(kind) { if (kind !== this.kind && AMBIENCE[kind]) { this.kind = kind; this.items = []; } }
  spawn(x, y, burst = false) {
    const random = this.random, kind = AMBIENCE[this.kind], rise = kind.fall < 0;
    this.items.push({
      x: x ?? random() * W * 1.2 - W * .1, y: y ?? (rise ? H * (1.02 + random() * .05) : -H * (.02 + random() * .05)),
      vx: (random() - .5) * kind.drift * (burst ? 4 : 1), vy: kind.fall * (.6 + random() * .8) * (burst ? .5 + random() : 1),
      size: kind.size[0] + random() * (kind.size[1] - kind.size[0]), color: kind.colors[Math.floor(random() * kind.colors.length)],
      phase: random() * TAU, age: 0, life: burst ? 1.5 + random() * 2 : 30,
    });
  }
  update(tone, dt, intensity = 0) {
    dt = clamp(dt, 0, .1); this.time += dt;
    const kind = AMBIENCE[this.kind];
    this.wind = smooth(this.wind, tone.audible ? tone.sway * .5 + tone.wobble * .4 + intensity * .25 : .05, dt, .6);
    // The amount follows intensity over a second or two, and thins out again when playing stops.
    this.amount = smooth(this.amount, tone.audible ? .12 + intensity * .88 : 0, dt, tone.audible ? 1.2 : 2.5);
    this.owed += dt * (kind.rate[0] + (kind.rate[1] - kind.rate[0]) * this.amount * this.amount);
    while (this.owed >= 1) { this.owed -= 1; this.spawn(); }
    if (tone.attack > 0) {
      const at = tone.hz > 0 ? pitchPosition(tone.hz) : this.random(), count = Math.round(3 + tone.attack * 6 + intensity * 8);
      for (let i = 0; i < count; i++) this.spawn(W * clamp(at + (this.random() - .5) * .08), H * (.25 + this.random() * .45), true);
    }
    const speed = 1 + intensity * 1.6;
    for (const item of this.items) {
      item.age += dt;
      item.x += (item.vx + this.wind * (kind.drift * 3 + .04)) * W * dt * speed + Math.sin(this.time * 1.3 + item.phase) * kind.drift * W * dt * .6;
      item.y += item.vy * H * dt * speed;
    }
    this.items = this.items.filter(item => item.age < item.life && item.y > -H * .1 && item.y < H * 1.1 && item.x > -W * .15 && item.x < W * 1.15).slice(-AMBIENCE_LIMIT);
  }
  draw(c) {
    // Embers and motes flicker. They are drawn as plain colour: added light would bleach them white on a bright picture.
    const kind = AMBIENCE[this.kind], glowing = this.kind === 'embers' || this.kind === 'motes';
    c.save();
    if (this.kind === 'rain') {
      c.lineCap = 'round'; c.lineWidth = 1.5; c.strokeStyle = `rgba(${kind.colors[0]},.5)`; c.beginPath();
      const slant = this.wind * .5 + .12;
      for (const item of this.items) { c.moveTo(item.x, item.y); c.lineTo(item.x + slant * item.size, item.y + item.size); }
      c.stroke();
    } else for (const item of this.items) {
      const fade = clamp(item.age / .25) * clamp((item.life - item.age) / .8);
      c.globalAlpha = fade * (glowing ? .62 + Math.sin(this.time * 6 + item.phase) * .3 : .85); c.fillStyle = `rgb(${item.color})`;
      c.beginPath();
      if (kind.spin) c.ellipse(item.x, item.y, item.size, item.size * .45, item.phase + item.age * kind.spin, 0, TAU);
      else c.arc(item.x, item.y, item.size, 0, TAU);
      c.fill();
    }
    c.restore();
  }
}
