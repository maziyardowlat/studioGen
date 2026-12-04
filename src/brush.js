import { clamp } from './engine.js';

export const PAPER = { width: 1536, height: 1024 };
const TAU = Math.PI * 2;
const wrap = angle => { while (angle > Math.PI) angle -= TAU; while (angle < -Math.PI) angle += TAU; return angle; };
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = state + 0x6D2B79F5 | 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// Low E (82 Hz) sits at the left edge and roughly the 19th fret of the high E string at the right.
export const pitchPosition = hz => hz > 0 ? clamp(Math.log2(hz / 82.41) / 3.6) : .5;

// Each note becomes a moving brush. The engine only decides geometry and returns the
// marks to lay down this frame; the painter turns those marks into pigment.
export class BrushEngine {
  constructor(seed = 7) { this.random = seeded(seed); this.agents = []; this.sparks = []; this.lastHz = 0; this.count = 0; }
  reset() { this.agents = []; this.sparks = []; this.lastHz = 0; }
  flow(x, y) { return Math.sin(x * .0041 + 1.3) * 1.4 + Math.cos(y * .0052 + .4) * 1.4 + Math.sin((x + y) * .0027 + this.count * .13) * .9; }

  spawn(tone, env, marks) {
    const random = this.random, { width: W, height: H } = PAPER;
    const pitched = tone.hz > 0 && tone.clarity > .75;
    const target = pitched ? pitchPosition(tone.hz) : clamp(.15 + tone.brightness * .7);
    const strength = clamp(.35 + tone.attack * .5 + tone.level * .4, .3, 1.25);
    const width = H * .075 * (env.size || 1) * strength;
    const count = tone.strum ? 3 + Math.round(tone.level * 2) : 1;
    let melodic = 0;
    if (pitched && this.lastHz) { const interval = Math.log2(tone.hz / this.lastHz); melodic = interval > .02 ? -1 : interval < -.02 ? 1 : 0; }
    if (pitched) this.lastHz = tone.hz;
    for (const agent of this.agents) agent.released = true;

    // Pitch pulls the stroke left or right; among several candidate spots the emptiest wins,
    // so playing spreads across the paper rather than piling onto one place.
    const pull = env.pull ?? .5, options = [];
    for (let i = 0; i < 10; i++) { const u = random(); options.push([clamp(u + (target - u) * pull + (random() - .5) * .06, .04, .96), .05 + random() * .9]); }
    for (const cell of env.sparse?.(4, random) || []) options.push(cell);
    let origin = options[0], lowest = Infinity;
    for (const option of options) {
      const score = (env.coverage?.(option[0], option[1]) || 0) + random() * .12;
      if (score < lowest) { lowest = score; origin = option; }
    }
    env.mark?.(origin[0], origin[1]);
    const x = origin[0] * W, y = origin[1] * H, tint = clamp(target + (random() - .5) * .12);
    let heading = this.flow(x, y);
    if (melodic) heading += wrap(melodic * Math.PI / 2 - heading) * .45;
    for (let i = 0; i < count; i++) {
      const spread = count > 1 ? i / (count - 1) - .5 : 0, angle = heading + spread * .9;
      const ax = x - Math.sin(heading) * spread * width * 1.6, ay = y + Math.cos(heading) * spread * width * 1.6;
      const size = width * (count > 1 ? .62 : 1);
      this.agents.push({
        id: ++this.count, x: ax, y: ay, angle, width: size, level: Math.max(.08, tone.level),
        speed: H * (.22 + tone.level * .5 + tone.attack * .15) * (count > 1 ? 1.3 : 1),
        age: 0, fade: 1, released: false, travelled: 0, tint, seed: random() * 1000,
        px: ax, py: ay, pa: angle, pw: size * .35,
      });
    }
    if (tone.grit < .85) marks.push({ kind: 'bloom', x, y, r: width * (1.1 + tone.attack * .6), alpha: .2 * (1 - tone.grit), tint, light: tone.brightness });
    const splatter = Math.round(tone.grit * (4 + tone.attack * 14));
    for (let i = 0; i < splatter; i++) {
      const angle = random() * TAU, reach = width * (.6 + random() * random() * 3.2);
      marks.push({ kind: 'dot', x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach, r: 1.5 + random() * random() * width * .13, alpha: .55 + random() * .4, tint, light: tone.brightness });
    }
    const sparks = Math.round(3 + tone.grit * 10 + tone.attack * 4);
    for (let i = 0; i < sparks; i++) {
      const angle = random() * TAU, speed = H * (.05 + random() * .22) * (.5 + tone.grit);
      this.sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life: .25 + random() * .5, tint });
    }
  }

  update(tone, dt, env = {}) {
    const marks = [], random = this.random, { width: W, height: H } = PAPER;
    dt = clamp(dt, 0, .1);
    if (tone.attack > 0) this.spawn(tone, env, marks);
    const frames = Math.sqrt(dt * 60);
    for (const agent of this.agents) {
      agent.age += dt;
      if (!tone.audible || agent.age > 4) agent.released = true;
      if (agent.released) agent.fade *= Math.exp(-dt / .1);
      const held = agent.released ? agent.fade : clamp(tone.level / agent.level, .3, 1.15);
      const width = agent.width * held * (1 + tone.sway * .25);
      // Clean tone follows smooth curves; grit shakes the hand and throws sharp turns.
      agent.angle += wrap(this.flow(agent.x, agent.y) - agent.angle) * dt * 1.2 * (1 - tone.grit * .7);
      agent.angle += (random() - .5) * tone.grit * .55 * frames;
      if (random() < tone.grit * dt * 3.2) agent.angle += (random() < .5 ? -1 : 1) * (Math.PI * .45 + random() * Math.PI * .4);
      const speed = agent.speed * (agent.released ? .6 : clamp(.35 + tone.level / agent.level * .65, .3, 1.2)) * (1 + tone.grit * .5);
      let x = agent.x + Math.cos(agent.angle) * speed * dt, y = agent.y + Math.sin(agent.angle) * speed * dt;
      const margin = width * .3;
      if (x < margin || x > W - margin) { agent.angle = Math.PI - agent.angle; x = clamp(x, margin, W - margin); }
      if (y < margin || y > H - margin) { agent.angle = -agent.angle; y = clamp(y, margin, H - margin); }
      agent.angle = wrap(agent.angle);
      agent.x = x; agent.y = y; agent.travelled += speed * dt;
      const sway = tone.sway * width * 1.3;
      const sx = x - Math.sin(agent.angle) * sway, sy = y + Math.cos(agent.angle) * sway;
      marks.push({
        kind: 'stroke', x0: agent.px, y0: agent.py, a0: agent.pa, w0: agent.pw, x1: sx, y1: sy, a1: agent.angle, w1: width,
        alpha: agent.fade, grit: tone.grit, tint: agent.tint, light: tone.brightness, seed: agent.seed, travelled: agent.travelled,
      });
      agent.px = sx; agent.py = sy; agent.pa = agent.angle; agent.pw = width;
    }
    this.agents = this.agents.filter(agent => agent.fade > .04).slice(-10);
    for (const spark of this.sparks) { spark.age += dt; spark.x += spark.vx * dt; spark.y += spark.vy * dt; spark.vx *= 1 - dt * 2.2; spark.vy = spark.vy * (1 - dt * 2.2) + H * .25 * dt; }
    this.sparks = this.sparks.filter(spark => spark.age < spark.life).slice(-160);
    return marks;
  }
}
