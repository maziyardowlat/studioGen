import { clamp } from './engine.js';
import { PAPER } from './brush.js';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const palette = (name, ...colors) => ({ name, hex: colors, colors: colors.map(rgb) });
export const PALETTES = {
  meadow: palette('Meadow', '#1f5a4c', '#3f8f6a', '#a9c98a', '#dfe9af', '#f7df9b'),
  dusk: palette('Dusk', '#43308a', '#7550cc', '#b56fdc', '#f0a35e', '#ffd98a'),
  ember: palette('Ember', '#59606b', '#96301f', '#e2541f', '#ffa63d', '#e6edf5'),
  ocean: palette('Ocean', '#17427a', '#1f78a8', '#44b8c8', '#a8e6df', '#f2f7ee'),
};
const COLUMNS = 48, ROWS = 32;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (seed, t) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return hash(seed + i) * (1 - u) + hash(seed + i + 1) * u; };
function layer(width = PAPER.width, height = PAPER.height) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas;
}
export function paletteColor(set, tint, light = 0) {
  const position = clamp(tint) * (set.colors.length - 1), i = Math.min(set.colors.length - 2, Math.floor(position)), f = position - i;
  const lift = clamp(light - .45, 0, .5) * .5;
  return set.colors[i].map((value, channel) => { const mixed = value + (set.colors[i + 1][channel] - value) * f; return Math.round(mixed + (255 - mixed) * lift); }).join(',');
}
// Fit an uploaded picture to the paper, cropping evenly where the proportions differ.
export function fitToPaper(source, width, height) {
  const canvas = layer(), scale = Math.max(PAPER.width / width, PAPER.height / height);
  canvas.getContext('2d').drawImage(source, (PAPER.width - width * scale) / 2, (PAPER.height - height * scale) / 2, width * scale, height * scale);
  return canvas;
}

// Owns the paper. Strokes accumulate on one ink layer: with a mural loaded the ink is
// the window through which the mural shows; without one the ink is the painting itself.
export class Painter {
  constructor(canvas) {
    this.canvas = canvas; this.context = canvas.getContext('2d', { alpha: false });
    this.ink = layer(); this.inkContext = this.ink.getContext('2d');
    this.comp = layer(); this.compContext = this.comp.getContext('2d');
    this.probe = layer(COLUMNS, ROWS); this.probeContext = this.probe.getContext('2d', { willReadFrequently: true });
    this.paper = this.makePaper();
    this.grid = new Float32Array(COLUMNS * ROWS); this.progress = 0; this.probeTime = 0; this.marked = false;
    this.image = null; this.ghost = null; this.pending = undefined; this.fade = 1; this.scene = null;
    this.palette = PALETTES.meadow; this.finishing = 0; this.complete = false; this.engine = null; this.band = null;
    this.frames = 0; this.fps = 0; this.fpsTime = 0;
    // The recorder was written for the earlier renderer; these keep its interface satisfied.
    this.currentState = {}; this.portraitArtwork = null;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas); this.resize();
  }
  preparePortrait() {}
  resize() {
    const rect = this.canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
  }
  makePaper() {
    const canvas = layer(), c = canvas.getContext('2d'), { width: W, height: H } = PAPER;
    const gradient = c.createRadialGradient(W * .5, H * .45, H * .1, W * .5, H * .5, W * .75);
    gradient.addColorStop(0, '#151a18'); gradient.addColorStop(1, '#0a0d0c');
    c.fillStyle = gradient; c.fillRect(0, 0, W, H);
    // A faint weave so untouched paper reads as a surface and not a blank screen.
    for (let i = 0; i < 5200; i++) {
      c.fillStyle = `rgba(255,255,240,${.012 + hash(i) * .025})`;
      c.fillRect(hash(i + 9000) * W, hash(i + 18000) * H, 1 + hash(i + 500) * 22, 1);
    }
    return canvas;
  }
  get blank() { return !this.marked; }
  setMural(image, immediate = false) {
    if (immediate || (this.blank && !this.image)) { this.pending = undefined; this.swap(image); this.fade = immediate ? 1 : 0; }
    else this.pending = image;
  }
  swap(image) {
    this.image = image; this.ghost = null;
    if (image) { this.ghost = layer(64, 43); this.ghost.getContext('2d').drawImage(image, 0, 0, 64, 43); }
    this.clear();
  }
  clear() {
    this.inkContext.clearRect(0, 0, PAPER.width, PAPER.height);
    this.grid.fill(0); this.progress = 0; this.finishing = 0; this.complete = false; this.marked = false;
  }
  // Coverage helpers the brush uses to find empty paper.
  coverage(nx, ny) { return this.grid[Math.min(ROWS - 1, Math.floor(ny * ROWS)) * COLUMNS + Math.min(COLUMNS - 1, Math.floor(nx * COLUMNS))]; }
  mark(nx, ny) {
    const column = Math.min(COLUMNS - 1, Math.floor(nx * COLUMNS)), row = Math.min(ROWS - 1, Math.floor(ny * ROWS));
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = column + dx, y = row + dy;
      if (x >= 0 && y >= 0 && x < COLUMNS && y < ROWS) this.grid[y * COLUMNS + x] = Math.min(1, this.grid[y * COLUMNS + x] + .35);
    }
  }
  sparse(count, random) {
    const cells = [];
    for (let i = 0; i < 60; i++) { const index = Math.floor(random() * this.grid.length); cells.push([index, this.grid[index]]); }
    cells.sort((a, b) => a[1] - b[1]);
    return cells.slice(0, count).map(([index]) => [((index % COLUMNS) + .5) / COLUMNS, (Math.floor(index / COLUMNS) + .5) / ROWS]);
  }
  measure() {
    const c = this.probeContext;
    c.globalCompositeOperation = 'copy'; c.drawImage(this.ink, 0, 0, COLUMNS, ROWS);
    const data = c.getImageData(0, 0, COLUMNS, ROWS).data;
    let total = 0;
    for (let i = 0; i < this.grid.length; i++) { const value = Math.min(1, data[i * 4 + 3] / 215); this.grid[i] = value; total += value; }
    this.progress = total / this.grid.length;
    if (this.image && !this.complete && !this.finishing && this.progress >= .9) this.finishing = 1.5;
  }

  apply(marks) {
    if (!marks.length || this.pending !== undefined) return;
    const c = this.inkContext, reveal = Boolean(this.image);
    this.marked = true;
    c.lineCap = 'round';
    for (const mark of marks) {
      const color = reveal ? '255,255,255' : paletteColor(this.palette, mark.tint, mark.light);
      if (mark.kind === 'dot') {
        c.globalAlpha = mark.alpha; c.fillStyle = `rgb(${color})`;
        c.beginPath(); c.arc(mark.x, mark.y, mark.r, 0, Math.PI * 2); c.fill();
      } else if (mark.kind === 'bloom') this.dab(c, mark.x, mark.y, mark.r, mark.alpha * (reveal ? 1.5 : 1), color);
      else this.stroke(c, mark, color, reveal);
    }
    c.globalAlpha = 1;
  }
  dab(c, x, y, radius, alpha, color) {
    const gradient = c.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(${color},${alpha})`); gradient.addColorStop(.55, `rgba(${color},${alpha * .62})`); gradient.addColorStop(1, `rgba(${color},0)`);
    c.globalAlpha = 1; c.fillStyle = gradient; c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  stroke(c, mark, color, reveal) {
    const dx = mark.x1 - mark.x0, dy = mark.y1 - mark.y0, length = Math.hypot(dx, dy), width = (mark.w0 + mark.w1) / 2;
    if (width < .6) return;
    const soft = 1 - mark.grit;
    if (soft > .05) {
      // Clean tone: overlapping soft dabs that build up like a wash.
      const steps = Math.max(1, Math.ceil(length / (width * .2))), alpha = mark.alpha * soft * (reveal ? .3 : .24);
      for (let i = 1; i <= steps; i++) {
        const f = i / steps, w = mark.w0 + (mark.w1 - mark.w0) * f;
        this.dab(c, mark.x0 + dx * f, mark.y0 + dy * f, w * .62, alpha, color);
      }
    }
    if (mark.grit > .05 && length > .01) {
      // Gritty tone: separate bristles that run dry and leave gaps.
      const bristles = clamp(Math.round(4 + width / 8), 4, 16), dropout = .2 + mark.grit * .22;
      const n0x = -Math.sin(mark.a0), n0y = Math.cos(mark.a0), n1x = -Math.sin(mark.a1), n1y = Math.cos(mark.a1);
      c.strokeStyle = `rgb(${color})`;
      for (let b = 0; b < bristles; b++) {
        const load = noise(mark.seed + b * 17.3, mark.travelled * .022 + b * .31);
        if (load < dropout) continue;
        const across = (b + .5) / bristles - .5, o0 = across * mark.w0, o1 = across * mark.w1;
        c.globalAlpha = mark.alpha * mark.grit * clamp(.35 + load * .75);
        c.lineWidth = Math.max(.8, width / bristles * (.55 + load * .7));
        c.beginPath(); c.moveTo(mark.x0 + n0x * o0, mark.y0 + n0y * o0); c.lineTo(mark.x1 + n1x * o1, mark.y1 + n1y * o1); c.stroke();
      }
    }
  }

  update(dt) {
    if (this.pending !== undefined) {
      this.fade = Math.max(0, this.fade - dt / .7);
      if (this.fade === 0) { this.swap(this.pending); this.pending = undefined; }
    } else this.fade = Math.min(1, this.fade + dt / .9);
    if (this.finishing > 0) {
      const c = this.inkContext;
      c.globalAlpha = .07; c.fillStyle = '#fff'; c.fillRect(0, 0, PAPER.width, PAPER.height); c.globalAlpha = 1;
      this.finishing -= dt;
      if (this.finishing <= 0) { c.fillRect(0, 0, PAPER.width, PAPER.height); this.finishing = 0; this.complete = true; this.progress = 1; this.grid.fill(1); }
    }
    this.probeTime += dt;
    if (this.probeTime > .35 && !this.complete) { this.probeTime = 0; this.measure(); }
  }
  render(engine, dt, recordCanvas = null) {
    this.engine = engine;
    this.fpsTime += dt; this.frames++;
    if (this.fpsTime >= 1) { this.fps = Math.round(this.frames / this.fpsTime); this.fpsTime = 0; this.frames = 0; }
    this.update(dt);
    if (this.image) {
      const c = this.compContext;
      c.globalCompositeOperation = 'copy'; c.drawImage(this.ink, 0, 0);
      c.globalCompositeOperation = 'source-in'; c.drawImage(this.image, 0, 0);
      c.globalCompositeOperation = 'source-over';
    }
    this.draw(this.context, this.canvas.width, this.canvas.height);
    if (recordCanvas) this.draw(recordCanvas.getContext('2d', { alpha: false }), recordCanvas.width, recordCanvas.height);
  }
  draw(c, w, h, effects = true) {
    const { width: W, height: H } = PAPER, scale = Math.max(w / W, h / H);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#0a0d0c'; c.fillRect(0, 0, w, h);
    c.setTransform(scale, 0, 0, scale, (w - W * scale) / 2, (h - H * scale) / 2);
    c.drawImage(this.paper, 0, 0);
    // A scene (the living sky) takes the paper's place and draws itself; the ink waits underneath.
    if (this.scene) { this.scene.draw(c, effects); c.restore(); return; }
    if (this.image) {
      // A dim, blurred hint of the mural so the paper feels like it is hiding something.
      c.globalAlpha = this.fade * .09; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      c.drawImage(this.ghost, 0, 0, W, H);
      c.globalAlpha = this.fade; c.drawImage(this.comp, 0, 0);
    } else { c.globalAlpha = this.fade; c.drawImage(this.ink, 0, 0); }
    if (effects && this.engine) {
      c.globalCompositeOperation = 'lighter';
      for (const agent of this.engine.agents) {
        const radius = Math.max(12, agent.pw * 1.5), color = paletteColor(this.palette, agent.tint, .7);
        const glow = c.createRadialGradient(agent.px, agent.py, 0, agent.px, agent.py, radius);
        glow.addColorStop(0, `rgba(${color},${.5 * agent.fade})`); glow.addColorStop(.3, `rgba(${color},${.16 * agent.fade})`); glow.addColorStop(1, `rgba(${color},0)`);
        c.globalAlpha = 1; c.fillStyle = glow; c.fillRect(agent.px - radius, agent.py - radius, radius * 2, radius * 2);
      }
      for (const spark of this.engine.sparks) {
        c.globalAlpha = (1 - spark.age / spark.life) * .85; c.fillStyle = `rgb(${paletteColor(this.palette, spark.tint, .9)})`;
        c.beginPath(); c.arc(spark.x, spark.y, 2.2, 0, Math.PI * 2); c.fill();
      }
    }
    // The play-along band's lights sit over the painting and never touch the ink.
    if (effects && this.band) this.band.draw(c, (tint, light) => paletteColor(this.palette, tint, light));
    c.restore();
  }
  // The finished picture at full paper resolution, without the live brush glow.
  snapshot() {
    const canvas = layer();
    this.draw(canvas.getContext('2d', { alpha: false }), PAPER.width, PAPER.height, false);
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  }
}
