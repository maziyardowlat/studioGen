// Experiment 1: playing grows fractals and geometry instead of brush strokes.
// Each form keeps its own state in update() and draws it in paper coordinates in draw().
// Shared rules, so the forms can be compared:
//  · pitch places or tints a thing (low notes left or centre, high notes right or outside)
//  · loudness and intensity set its size and how many levels deep it goes
//  · grit breaks the order: jagged, asymmetric, inverted
//  · wobble makes it sway or turn
import { clamp, smooth } from '../src/engine.js';
import { PAPER, pitchPosition, seeded } from '../src/brush.js';
import { paletteColor } from '../src/painter.js';

const { width: W, height: H } = PAPER, TAU = Math.PI * 2;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const pop = t => { t = clamp(t); const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const strengthOf = tone => clamp(.35 + tone.attack * .4 + tone.level * .5, .3, 1.25);
const placeOf = tone => tone.hz > 0 && tone.clarity > .75 ? pitchPosition(tone.hz) : clamp(.15 + tone.brightness * .7);
// Fades a thing in after it appears and out before it expires.
const presence = (item, rise = .4, fall = 3) => clamp(item.age / rise) * clamp((item.life - item.age) / fall);

// ── Fibonacci bloom ───────────────────────────────────────────────────────────
// Seeds on a sunflower spiral: seed n sits at n × the golden angle, √n from the centre. Each
// note adds a Fibonacci number of seeds, more for a louder note. Grit pushes the angle off
// golden, which is the one thing that makes the even packing fall into visible arms.
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export const FIBONACCI = [1, 2, 3, 5, 8, 13, 21, 34];
export const BLOOM_FULL = 610;
export class Bloom {
  constructor(seed = 5) { this.seed = seed; this.reset(); }
  reset() { this.random = seeded(this.seed); this.blooms = []; this.time = 0; this.quiet = 9; this.feed = 0; this.sway = 0; this.count = 0; }
  current(tone, fresh) {
    let bloom = this.blooms.at(-1);
    if (!bloom || bloom.n >= BLOOM_FULL || (fresh && this.quiet > 1.6)) {
      const random = this.random;
      bloom = { x: W * (.12 + placeOf(tone) * .76), y: H * (.22 + random() * .56), spacing: H * (.0095 + random() * .004), turn: random() * TAU, spin: (random() < .5 ? -1 : 1) * (.02 + random() * .03), n: 0, seeds: [], age: 0, life: Infinity };
      this.blooms.push(bloom);
      // Only a few blooms are kept; the oldest are hurried out so they fade and do not vanish.
      this.blooms.slice(0, -4).forEach(old => { old.life = Math.min(old.life, old.age + 3); });
    }
    return bloom;
  }
  add(bloom, tone, count, light) {
    const tint = clamp(placeOf(tone) + (this.random() - .5) * .1);
    for (let i = 0; i < count && bloom.n < BLOOM_FULL; i++) {
      const n = ++bloom.n;
      bloom.seeds.push({ n, angle: n * (GOLDEN_ANGLE + tone.grit * .045), wander: (this.random() - .5) * tone.grit * 1.6, size: H * (.0042 + strengthOf(tone) * .0052), tint, light, grit: tone.grit, born: this.time + i * .025 });
      this.count++;
    }
  }
  update(tone, dt, intensity = 0) {
    dt = clamp(dt, 0, .1); this.time += dt;
    this.quiet = tone.audible ? 0 : this.quiet + dt;
    this.sway = smooth(this.sway, tone.audible ? tone.sway : 0, dt, .3);
    if (tone.attack > 0) {
      const steps = clamp(Math.round(1 + strengthOf(tone) * 3 + intensity * 3), 1, FIBONACCI.length - 1);
      this.add(this.current(tone, true), tone, FIBONACCI[steps] * (tone.strum ? 2 : 1), tone.brightness);
    } else if (tone.audible && this.blooms.length) {
      // A held note keeps the spiral growing, a few seeds a second.
      this.feed += dt * (5 + intensity * 26);
      const whole = Math.floor(this.feed); this.feed -= whole;
      if (whole) this.add(this.current(tone, false), tone, whole, tone.brightness);
    }
    for (const bloom of this.blooms) { bloom.age += dt; bloom.turn += bloom.spin * dt * (1 + intensity * 4); }
    this.blooms = this.blooms.filter(bloom => bloom.age < bloom.life);
  }
  draw(c, palette, effects = true) {
    for (const bloom of this.blooms) {
      const fade = Number.isFinite(bloom.life) ? clamp((bloom.life - bloom.age) / 3) : 1, turn = bloom.turn + this.sway * .18;
      for (const seed of bloom.seeds) {
        const age = this.time - seed.born;
        if (age <= 0) continue;
        const radius = bloom.spacing * Math.sqrt(seed.n) * (1 + seed.wander * .05), angle = seed.angle + turn;
        const x = bloom.x + Math.cos(angle) * radius, y = bloom.y + Math.sin(angle) * radius;
        const size = seed.size * (.75 + .5 * Math.sqrt(seed.n / BLOOM_FULL)) * pop(age / .35);
        c.globalAlpha = fade * (.55 + .45 * clamp(age / .2));
        c.fillStyle = `rgb(${paletteColor(palette, seed.tint, seed.light + clamp(1 - age) * .35)})`;
        c.beginPath();
        if (seed.grit > .4) {
          // A gritty seed is a shard pointing away from the centre.
          const point = angle + seed.wander, wide = size * .7;
          c.moveTo(x + Math.cos(point) * size * 2.1, y + Math.sin(point) * size * 2.1);
          c.lineTo(x + Math.cos(point + 2.4) * wide, y + Math.sin(point + 2.4) * wide);
          c.lineTo(x + Math.cos(point - 2.4) * wide, y + Math.sin(point - 2.4) * wide);
        } else c.arc(x, y, size, 0, TAU);
        c.fill();
        if (effects && age < .5) {
          c.globalCompositeOperation = 'lighter'; c.globalAlpha = fade * (1 - age / .5) * .45;
          c.beginPath(); c.arc(x, y, size * 2.6, 0, TAU); c.fill();
          c.globalCompositeOperation = 'source-over';
        }
      }
    }
    c.globalAlpha = 1;
  }
  get label() { const bloom = this.blooms.at(-1); return bloom ? `${bloom.n} of ${BLOOM_FULL} seeds` : ''; }
}

// ── Golden spiral ─────────────────────────────────────────────────────────────
// Every note adds the next Fibonacci square (1, 1, 2, 3, 5, 8 …) and its quarter arc, and the
// view pulls back to keep the whole figure in frame. The sequence is the piece.
export const SPIRAL_LIMIT = 64;
export class GoldenSpiral {
  constructor() { this.reset(); }
  reset() {
    this.squares = []; this.box = null; this.time = 0; this.turn = 0; this.view = null; this.glow = 0;
    this.a = 0; this.b = 1;
  }
  get value() { return this.squares.length ? this.squares.at(-1).side : 0; }
  add(tone) {
    const k = this.squares.length;
    if (k >= SPIRAL_LIMIT) { const view = this.view; this.reset(); this.view = view; return this.add(tone); }
    const box = this.box;
    let square;
    if (!box) { square = { x: 0, y: 0, side: 1, direction: 3 }; this.box = [0, 0, 1, 1]; }
    else {
      const [x0, y0, x1, y1] = box, wide = x1 - x0, tall = y1 - y0, direction = (k - 1) % 4;
      // Squares go on to the right, top, left and bottom in turn, each as long as the side it joins.
      if (direction === 0) { square = { x: x1, y: y0, side: tall }; box[2] += tall; }
      else if (direction === 1) { square = { x: x0, y: y1, side: wide }; box[3] += wide; }
      else if (direction === 2) { square = { x: x0 - tall, y: y0, side: tall }; box[0] -= tall; }
      else { square = { x: x0, y: y0 - wide, side: wide }; box[1] -= wide; }
      square.direction = direction;
    }
    Object.assign(square, { k, born: this.time, tint: placeOf(tone), light: tone.brightness, grit: tone.grit, weight: strengthOf(tone) });
    this.squares.push(square);
    return square;
  }
  update(tone, dt, intensity = 0) {
    dt = clamp(dt, 0, .1); this.time += dt;
    if (tone.attack > 0) { for (let i = 0; i < (tone.strum ? 3 : 1); i++) this.add(tone); this.glow = 1; }
    this.glow = smooth(this.glow, 0, dt, .5);
    this.turn += dt * (.015 + intensity * .22 + Math.abs(tone.sway || 0) * .1);
    if (!this.box) return;
    const [x0, y0, x1, y1] = this.box, target = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, scale: Math.log(H * .78 / Math.hypot(x1 - x0, y1 - y0)) };
    if (!this.view) this.view = { ...target, scale: target.scale + 1 };
    // The view moves in step with the figure's own size, so it keeps pace however large it gets.
    for (const key of ['x', 'y', 'scale']) this.view[key] = smooth(this.view[key], target[key], dt, .45);
  }
  draw(c, palette) {
    if (!this.view) return;
    const scale = Math.exp(this.view.scale), recent = this.squares.slice(-15);
    c.save();
    c.translate(W / 2, H / 2); c.rotate(this.turn); c.scale(scale, -scale); c.translate(-this.view.x, -this.view.y);
    c.lineJoin = 'round'; c.lineCap = 'round';
    for (const square of recent) {
      const { x, y, side, direction } = square, age = this.time - square.born, shown = clamp(age / .4), color = paletteColor(palette, square.tint, square.light);
      c.globalAlpha = shown * (.1 + square.weight * .16); c.fillStyle = `rgb(${color})`; c.fillRect(x, y, side, side);
      c.globalAlpha = shown * .5; c.strokeStyle = `rgb(${color})`; c.lineWidth = 1.2 / scale; c.strokeRect(x, y, side, side);
      if (square.grit > .3) {
        // Grit hatches the square, closer together the heavier the tone.
        const lines = Math.round(4 + square.grit * 10);
        c.globalAlpha = shown * square.grit * .45; c.beginPath();
        for (let i = 1; i < lines; i++) { const f = i / lines * 2; c.moveTo(x + Math.min(1, f) * side, y + Math.max(0, f - 1) * side); c.lineTo(x + Math.max(0, f - 1) * side, y + Math.min(1, f) * side); }
        c.stroke();
      }
      // The quarter arc sweeps in from where the last one ended.
      const cx = x + (direction === 2 || direction === 3 ? side : 0), cy = y + (direction === 0 || direction === 3 ? side : 0);
      const from = (direction - 1) * Math.PI / 2, to = from + Math.PI / 2 * shown;
      c.globalAlpha = 1; c.strokeStyle = `rgb(${paletteColor(palette, square.tint, .85)})`; c.lineWidth = (2 + square.weight * 4.5) / scale;
      c.beginPath();
      if (square.grit > .3) {
        for (let i = 0; i <= 14; i++) { const angle = from + (to - from) * i / 14, r = side * (1 + (hash(square.k * 31 + i) - .5) * square.grit * .16); c.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r); }
      } else c.arc(cx, cy, side, from, to);
      c.stroke();
    }
    c.restore();
    // The numbers are drawn upright, in paper space, on squares large enough to hold them.
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const cos = Math.cos(this.turn), sin = Math.sin(this.turn);
    for (const square of recent) {
      const size = square.side * scale;
      if (size < 46) continue;
      const dx = (square.x + square.side / 2 - this.view.x) * scale, dy = -(square.y + square.side / 2 - this.view.y) * scale;
      const text = String(square.side);
      c.font = `${Math.min(size * .9 / Math.max(2, text.length * .62), size * .34)}px Georgia, serif`;
      c.globalAlpha = clamp((this.time - square.born) / .4) * .5; c.fillStyle = `rgb(${paletteColor(palette, square.tint, .9)})`;
      c.fillText(text, W / 2 + dx * cos - dy * sin, H / 2 + dx * sin + dy * cos);
    }
    c.globalAlpha = 1;
  }
  get label() { return this.squares.length ? `F(${this.squares.length}) = ${this.value.toLocaleString('en')}` : ''; }
}

// ── Branching trees ───────────────────────────────────────────────────────────
// Each note plants a tree that splits in two again and again. Intensity sets how many times.
// Clean playing gives even, blossoming trees; grit makes them lopsided, bare and bright.
export const TREE_LIMITS = { trees: 12, depth: 9 };
export class Grove {
  constructor(seed = 13) { this.seed = seed; this.reset(); }
  reset() { this.random = seeded(this.seed); this.trees = []; this.time = 0; this.wind = 0; this.held = null; }
  update(tone, dt, intensity = 0) {
    dt = clamp(dt, 0, .1); this.time += dt;
    this.wind = smooth(this.wind, tone.audible ? tone.sway * .5 + tone.wobble * .3 : 0, dt, .4);
    if (tone.attack > 0) {
      const random = this.random, strength = strengthOf(tone), place = placeOf(tone);
      for (let i = 0; i < (tone.strum ? 3 : 1); i++) {
        const tree = {
          x: W * clamp(place * .86 + .07 + (random() - .5) * (tone.strum ? .5 : .08), .04, .96), y: H * (.97 + random() * .03),
          length: H * (.1 + strength * .12) * (.8 + random() * .4), depth: clamp(Math.round(3 + intensity * 4.5 + strength * 1.5), 3, TREE_LIMITS.depth), grown: 0,
          spread: .3 + tone.brightness * .32, shrink: .68 + random() * .08, lean: (random() - .5) * .18, jag: tone.grit,
          tint: place, light: tone.brightness, seed: random() * 1000, age: 0, life: 20 + random() * 12,
        };
        this.trees.push(tree); this.held = tree;
      }
      this.trees.slice(0, -TREE_LIMITS.trees).forEach(old => { old.life = Math.min(old.life, old.age + 2); });
    } else if (tone.audible && this.held) {
      // A held note keeps its tree growing: longer, and one more split every second or so.
      this.held.length *= 1 + dt * .05;
      this.held.depth = Math.min(TREE_LIMITS.depth, this.held.depth + dt * (.5 + intensity));
    }
    if (!tone.audible) this.held = null;
    for (const tree of this.trees) { tree.age += dt; tree.grown = Math.min(tree.depth, tree.grown + dt * 5); }
    this.trees = this.trees.filter(tree => tree.age < tree.life);
  }
  // The segments of one tree, grouped by level so each level is one stroke.
  segments(tree) {
    const levels = [], tips = [], last = Math.floor(tree.grown), wind = this.wind, time = this.time;
    const grow = (x, y, angle, length, level, path) => {
      const part = level < last ? 1 : tree.grown - last;
      if (level > last || part <= 0) return;
      const bend = angle + wind * (level + 1) * .05 + Math.sin(time * 1.1 + tree.seed + level * 1.7) * .012 * (level + 1);
      const x1 = x + Math.sin(bend) * length * part, y1 = y - Math.cos(bend) * length * part;
      (levels[level] ||= []).push(x, y, x1, y1);
      if (level >= Math.ceil(tree.depth) - 1) { tips.push(x1, y1); return; }
      // Grit skews each split by its own amount, so no two branches match.
      const skew = (hash(tree.seed + path) - .5) * tree.jag * 1.5, cut = 1 - hash(tree.seed + path * 3.1) * tree.jag * .4;
      grow(x1, y1, bend - tree.spread + skew, length * tree.shrink * cut, level + 1, path * 2);
      grow(x1, y1, bend + tree.spread + skew, length * tree.shrink * (2 - cut - tree.jag * .1), level + 1, path * 2 + 1);
    };
    grow(tree.x, tree.y, tree.lean, tree.length, 0, 1);
    return { levels, tips };
  }
  draw(c, palette, effects = true) {
    c.lineCap = 'round';
    for (const tree of this.trees) {
      const alpha = presence(tree, .2, 4), { levels, tips } = this.segments(tree), harsh = tree.jag > .45;
      if (harsh) c.globalCompositeOperation = 'lighter';
      levels.forEach((lines, level) => {
        c.globalAlpha = alpha * (harsh ? .9 : .85);
        c.strokeStyle = `rgb(${paletteColor(palette, clamp(tree.tint * .6 + level * .05), harsh ? .9 : tree.light * .6 + level * .04)})`;
        c.lineWidth = Math.max(1, tree.length * .085 * tree.shrink ** (level * 1.6));
        c.beginPath();
        for (let i = 0; i < lines.length; i += 4) { c.moveTo(lines[i], lines[i + 1]); c.lineTo(lines[i + 2], lines[i + 3]); }
        c.stroke();
      });
      c.globalCompositeOperation = 'source-over';
      if (!harsh && tree.grown >= tree.depth - 1) {
        // A clean tree comes into blossom once it is fully grown.
        const open = clamp(tree.grown - (tree.depth - 1));
        c.globalAlpha = alpha * open * .8; c.fillStyle = `rgb(${paletteColor(palette, clamp(tree.tint * .5 + .5), .85)})`;
        c.beginPath();
        for (let i = 0; i < tips.length; i += 2) { c.moveTo(tips[i] + 4, tips[i + 1]); c.arc(tips[i], tips[i + 1], 2.2 + hash(tree.seed + i) * 2.6, 0, TAU); }
        c.fill();
      }
    }
    c.globalAlpha = 1;
  }
  get label() { const tree = this.trees.at(-1); return tree ? `Newest tree: ${2 ** Math.max(0, Math.floor(tree.grown) - 1)} tips after ${Math.max(0, Math.floor(tree.grown) - 1)} splits` : ''; }
}

// ── Mandala ───────────────────────────────────────────────────────────────────
// Each note adds a ring of polygons around the centre: low notes near the middle, high notes
// outside. The pitch picks the polygon, loudness how many times it repeats around the ring,
// intensity how many copies nest inside each one. Grit turns polygons into uneven stars.
export const MANDALA_LIMIT = 36;
export const sidesFor = hz => hz > 0 ? 3 + ((Math.round(69 + 12 * Math.log2(hz / 440)) % 6) + 6) % 6 : 4;
export class Mandala {
  constructor(seed = 17) { this.seed = seed; this.reset(); }
  reset() { this.random = seeded(this.seed); this.rings = []; this.time = 0; this.sway = 0; this.pulse = 0; this.held = null; }
  update(tone, dt, intensity = 0) {
    dt = clamp(dt, 0, .1); this.time += dt;
    this.sway = smooth(this.sway, tone.audible ? tone.sway : 0, dt, .25);
    this.pulse = smooth(this.pulse, tone.audible ? tone.level : 0, dt, tone.level > this.pulse ? .05 : .5);
    if (tone.attack > 0) {
      const random = this.random, strength = strengthOf(tone), place = placeOf(tone);
      for (let i = 0; i < (tone.strum ? 3 : 1); i++) {
        const at = tone.strum ? random() : place;
        const ring = {
          radius: H * (.09 + at * .37), sides: tone.strum ? 3 + Math.floor(random() * 6) : sidesFor(tone.hz), fold: [6, 8, 12, 16][clamp(Math.round(strength * 2.2 + intensity * 1.2 - .6), 0, 3)],
          size: H * (.022 + strength * .04) * (.7 + at * .6), nest: clamp(Math.round(1 + intensity * 3 + strength), 1, 5), turn: random() * TAU,
          speed: (this.rings.length % 2 ? -1 : 1) * (.05 + random() * .12), grit: tone.grit, tint: at, light: tone.brightness, seed: random() * 1000, age: 0, life: 11 + random() * 8, grow: 1,
        };
        this.rings.push(ring); this.held = ring;
      }
      this.rings.slice(0, -MANDALA_LIMIT).forEach(old => { old.life = Math.min(old.life, old.age + 1.5); });
    } else if (tone.audible && this.held) this.held.grow = Math.min(1.5, this.held.grow + dt * .3);
    if (!tone.audible) this.held = null;
    for (const ring of this.rings) { ring.age += dt * (tone.audible ? 1 : 1.8); ring.turn += ring.speed * dt * (1 + intensity * 3); }
    this.rings = this.rings.filter(ring => ring.age < ring.life);
  }
  draw(c, palette) {
    const cx = W / 2, cy = H / 2, breathe = 1 + this.pulse * .05;
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round';
    // Light adds up where rings overlap, so a crowded mandala is drawn a little fainter.
    const crowd = clamp(12 / Math.max(1, this.rings.length), .4, 1);
    for (const ring of this.rings) {
      const alpha = presence(ring, .25, 3.5) * crowd, radius = ring.radius * breathe, color = paletteColor(palette, ring.tint, ring.light + .15);
      c.strokeStyle = `rgb(${color})`;
      c.globalAlpha = alpha * .12; c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, radius, 0, TAU); c.stroke();
      // Copies on a small ring are kept small enough to sit side by side, or the centre whites out.
      const points = ring.grit > .35 ? ring.sides * 2 : ring.sides, size = Math.min(ring.size, radius * Math.sin(Math.PI / ring.fold) * 1.7) * ring.grow * pop(ring.age / .4);
      for (let j = 0; j < ring.fold; j++) {
        // Grit knocks each copy off its place on the ring.
        const off = ring.grit > .35 ? (hash(ring.seed + j) - .5) * ring.grit : 0;
        const around = ring.turn + j / ring.fold * TAU + this.sway * .25 * (ring.speed > 0 ? 1 : -1) + off * .4;
        const x = cx + Math.cos(around) * radius * (1 + off * .25), y = cy + Math.sin(around) * radius * (1 + off * .25);
        for (let level = 0; level < ring.nest; level++) {
          const r = size * .72 ** level, spin = around + level * Math.PI / ring.sides + this.time * ring.speed * 2;
          c.globalAlpha = alpha * (.75 - level * .1); c.lineWidth = Math.max(.8, 2.2 - level * .35);
          c.beginPath();
          for (let p = 0; p <= points; p++) {
            const angle = spin + p / points * TAU, reach = ring.grit > .35 && p % 2 ? r * (.42 + hash(ring.seed + p * 7 + level) * .3) : r;
            c.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
          }
          c.stroke();
        }
      }
    }
    c.restore();
  }
  get label() { const ring = this.rings.at(-1); return ring ? `${ring.sides}-sided · ×${ring.fold} around · ${ring.nest} nested` : ''; }
}

// ── Koch snowflakes ───────────────────────────────────────────────────────────
// Each note is a snowflake built by replacing every edge with a bump, again and again. Louder
// and more intense playing adds levels. Clean bumps point outward, the classic flake; grit
// turns them inward until the flake becomes a jagged, hollow star.
export const KOCH_LIMITS = { flakes: 40, depth: 4 };
export function kochPoints(depth, bump = 1) {
  let points = [0, 1, 2].map(i => [Math.cos(-Math.PI / 2 + i * TAU / 3), Math.sin(-Math.PI / 2 + i * TAU / 3)]);
  for (let level = 0; level < depth; level++) {
    const next = [];
    for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length], dx = (bx - ax) / 3, dy = (by - ay) / 3;
      // The corners run clockwise on screen, so (dy, −dx) points away from the centre.
      const height = Math.sqrt(3) / 2 * bump;
      next.push([ax, ay], [ax + dx, ay + dy], [ax + dx * 1.5 + dy * height, ay + dy * 1.5 - dx * height], [ax + dx * 2, ay + dy * 2]);
    }
    points = next;
  }
  return points;
}
export class Snowfall {
  constructor(seed = 23) { this.seed = seed; this.reset(); }
  reset() { this.random = seeded(this.seed); this.flakes = []; this.time = 0; this.wind = 0; this.held = null; }
  shape(flake) { flake.points = kochPoints(Math.floor(flake.depth), 1 - flake.grit * 1.7); flake.shaped = Math.floor(flake.depth); }
  update(tone, dt, intensity = 0) {
    dt = clamp(dt, 0, .1); this.time += dt;
    this.wind = smooth(this.wind, tone.audible ? tone.sway * .6 + tone.wobble * .4 : 0, dt, .5);
    if (tone.attack > 0) {
      const random = this.random, strength = strengthOf(tone), place = placeOf(tone);
      for (let i = 0; i < (tone.strum ? 4 : 1); i++) {
        const flake = {
          x: W * clamp(place * .9 + .05 + (random() - .5) * (tone.strum ? .7 : .1), .03, .97), y: H * (.08 + random() * .6), radius: H * (.03 + strength * .07) * (tone.strum ? .6 : 1),
          depth: clamp(Math.round(.6 + intensity * 2.6 + strength * 1.3), 1, KOCH_LIMITS.depth), grit: tone.grit, tint: place, light: tone.brightness,
          turn: random() * TAU, spin: (random() - .5) * .5, fall: H * (.012 + random() * .02), age: 0, life: 14 + random() * 8,
        };
        this.shape(flake); this.flakes.push(flake); this.held = flake;
      }
      this.flakes.slice(0, -KOCH_LIMITS.flakes).forEach(old => { old.life = Math.min(old.life, old.age + 1.5); });
    } else if (tone.audible && this.held) {
      // A held note grows its flake and, given time, adds another level of detail.
      this.held.radius *= 1 + dt * .12;
      this.held.depth = Math.min(KOCH_LIMITS.depth, this.held.depth + dt * (.4 + intensity * .8));
      if (Math.floor(this.held.depth) !== this.held.shaped) this.shape(this.held);
    }
    if (!tone.audible) this.held = null;
    for (const flake of this.flakes) {
      flake.age += dt; flake.turn += flake.spin * dt * (1 + intensity * 2);
      flake.y += flake.fall * dt * (1 + intensity * 2); flake.x += this.wind * W * .03 * dt;
    }
    this.flakes = this.flakes.filter(flake => flake.age < flake.life);
  }
  draw(c, palette) {
    c.save(); c.lineJoin = 'round';
    for (const flake of this.flakes) {
      const alpha = presence(flake, .2, 4), size = flake.radius * pop(flake.age / .45), cos = Math.cos(flake.turn) * size, sin = Math.sin(flake.turn) * size;
      const color = paletteColor(palette, flake.tint, flake.light + .25);
      c.beginPath();
      for (const [px, py] of flake.points) c.lineTo(flake.x + px * cos - py * sin, flake.y + px * sin + py * cos);
      c.closePath();
      c.globalAlpha = alpha * .3; c.fillStyle = `rgb(${color})`; c.fill();
      c.globalAlpha = alpha; c.strokeStyle = `rgb(${color})`; c.lineWidth = flake.grit > .4 ? 2.4 : 1.8; c.stroke();
    }
    c.restore();
  }
  get label() { const flake = this.flakes.at(-1); return flake ? `${3 * 4 ** flake.shaped} edges · level ${flake.shaped}` : ''; }
}

// ── Julia set ─────────────────────────────────────────────────────────────────
// A true fractal, drawn on the graphics card. The picture is the set for one number c, and c
// travels round a circle as the notes go by, so the shape keeps morphing. Intensity zooms in,
// and grit folds the picture like a kaleidoscope and cracks it into shards with hard bands of
// colour, in place of the smooth curls. The numbers live here; the drawing is in julia-view.js.
export const JULIA_RADIUS = .7885;
export class JuliaState {
  constructor() { this.reset(); }
  reset() { this.time = 0; this.angle = 2.2; this.target = 2.2; this.zoom = 1.3; this.fold = 0; this.turn = 0; this.glow = 0; this.hue = 0; this.lastHz = 0; this.notes = 0; }
  update(tone, dt, intensity = 0) {
    dt = clamp(dt, 0, .1); this.time += dt;
    if (tone.attack > 0) {
      // A rising interval steps one way round the circle and a falling one the other.
      const interval = tone.hz > 0 && this.lastHz ? clamp(Math.log2(tone.hz / this.lastHz), -1, 1) : .25;
      if (tone.hz > 0) this.lastHz = tone.hz;
      this.target += (Math.abs(interval) < .02 ? .12 : interval * .9) * (tone.strum ? 2 : 1);
      this.hue = placeOf(tone); this.glow = 1; this.notes++;
    }
    this.target += dt * (.02 + intensity * .12) * (tone.audible ? 1 : .25);
    this.angle = smooth(this.angle, this.target, dt, .35);
    this.zoom = smooth(this.zoom, 1.35 - intensity * .45, dt, 1.2);
    this.fold = smooth(this.fold, tone.audible ? clamp((tone.grit - .15) / .6) : 0, dt, tone.grit > this.fold ? .3 : 1.2);
    this.turn = smooth(this.turn, tone.audible ? tone.sway * .2 : 0, dt, .2);
    this.glow = smooth(this.glow, tone.audible ? tone.level * .5 : 0, dt, .25);
  }
  get c() { return [Math.cos(this.angle) * JULIA_RADIUS, Math.sin(this.angle) * JULIA_RADIUS]; }
  get label() { const [re, im] = this.c; return `c = ${re.toFixed(3)} ${im < 0 ? '−' : '+'} ${Math.abs(im).toFixed(3)}i`; }
}
// How many steps a point survives, for tests and for anything that wants the set without a GPU.
export function juliaEscape(x, y, cre, cim, limit = 80) {
  for (let i = 0; i < limit; i++) {
    const next = x * x - y * y + cre; y = 2 * x * y + cim; x = next;
    if (x * x + y * y > 16) return i;
  }
  return limit;
}

export const FORMS = {
  bloom: { label: 'Fibonacci bloom', make: () => new Bloom(), hint: 'Seeds on the golden angle. Louder notes add 3, 5, 8, 13, 21 seeds.' },
  spiral: { label: 'Golden spiral', make: () => new GoldenSpiral(), hint: 'Each note is the next Fibonacci number: 1, 1, 2, 3, 5, 8 …' },
  trees: { label: 'Branching trees', make: () => new Grove(), hint: 'Each note plants a tree. Intensity sets how many times it splits.' },
  mandala: { label: 'Mandala geometry', make: () => new Mandala(), hint: 'Rings of polygons. Pitch picks the shape and the ring.' },
  koch: { label: 'Koch snowflakes', make: () => new Snowfall(), hint: 'Every edge gains a bump, again and again. Grit turns the bumps inward.' },
  julia: { label: 'Julia set', make: () => new JuliaState(), hint: 'One true fractal that morphs with each note and zooms with intensity.' },
};
