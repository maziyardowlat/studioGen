import { drawStation } from './station.js';
import { clamp } from './engine.js';
import { prepareArtwork } from './artwork.js';

const colors = { forest: '#f7df9b', storm: '#ffac65', cosmos: '#9ae3df', city: '#f3a6d2' };
const random = value => { const number = Math.sin(value * 127.1 + 31.7) * 43758.5453; return number - Math.floor(number); };
function glowSprite(color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  const gradient = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, color);
  gradient.addColorStop(.22, color + 'c0');
  gradient.addColorStop(1, color + '00');
  c.fillStyle = gradient; c.fillRect(0, 0, 256, 256);
  return canvas;
}

export class Renderer {
  constructor(canvas, artwork, portraitArtwork = null) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d', { alpha: false });
    this.artwork = artwork;
    this.portraitArtwork = portraitArtwork;
    this.time = 0; this.motionTime = 0; this.frames = 0; this.fps = 0; this.fpsTime = 0;
    this.effectsStrength = 1.4;
    this.lastImpact = -1; this.previousOnset = 0; this.impactCount = 0;
    this.lastLightning = -1; this.lightningAge = 10;
    this.bursts = [];
    this.glows = Object.fromEntries(Object.entries(colors).map(([world, color]) => [world, glowSprite(color)]));
    this.smoke = glowSprite('#102932');
    this.magenta = glowSprite('#d68ee3');
    this.particles = Array.from({ length: 180 }, (_, i) => ({ x: random(i), y: random(i + 300), size: 1 + i % 4 * .55, speed: .25 + i % 9 / 10 }));
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas); this.resize();
  }
  resize() {
    const rect = this.canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
  }
  preparePortrait() {
    if (!this.portraitArtwork) {
      this.portraitArtwork = {};
      for (const world of Object.keys(this.artwork)) this.portraitArtwork[world] = prepareArtwork(world, 900, 1600);
    }
  }
  render(state, dt, recordCanvas = null) {
    this.currentState = state;
    this.time += dt;
    this.motionTime += dt * (.15 + state.level * 1.3 + state.drive * .9) * state.presence;
    this.fpsTime += dt; this.frames++;
    if (this.fpsTime >= 1) { this.fps = Math.round(this.frames / this.fpsTime); this.fpsTime = 0; this.frames = 0; }
    this.updateAccents(state, dt);
    this.draw(this.context, this.canvas.width, this.canvas.height, state, this.artwork);
    if (recordCanvas) this.draw(recordCanvas.getContext('2d', { alpha: false }), recordCanvas.width, recordCanvas.height, state, recordCanvas.height > recordCanvas.width ? this.portraitArtwork : this.artwork);
  }
  updateAccents(state, dt) {
    this.lightningAge += dt;
    const impact = state.onset > .26 && state.onset > this.previousOnset + .1 && this.time - this.lastImpact > .11;
    if (impact) {
      this.lastImpact = this.time;
      const count = Math.round((8 + state.level * 12) * Math.min(this.effectsStrength, 1.7));
      this.impactCount++;
      for (let i = 0; i < count; i++) {
        const seed = this.impactCount * 73 + i;
        this.bursts.push({ x: .14 + random(seed) * .72, y: .32 + random(seed + 100) * .62, vx: (random(seed + 200) - .5) * .06, vy: -.015 - random(seed + 300) * .07, age: 0, life: .6 + random(seed + 400) * 1.1, size: 1.1 + random(seed + 500) * 2.2 });
      }
      if (state.drive > .4 && this.time - this.lastLightning > .65) { this.lightningAge = 0; this.lastLightning = this.time; }
    }
    this.previousOnset = state.onset;
    for (const particle of this.bursts) { particle.age += dt; particle.x += particle.vx * dt; particle.y += particle.vy * dt; }
    this.bursts = this.bursts.filter(particle => particle.age < particle.life).slice(-140);
  }
  draw(c, w, h, s, art) {
    c.save(); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    this.drawWorld(c, w, h, s, s.world, art[s.world]);
    if (s.nextWorld) { c.globalAlpha = s.transition * s.transition * (3 - 2 * s.transition); this.drawWorld(c, w, h, s, s.nextWorld, art[s.nextWorld]); }
    c.globalAlpha = 1;
    const vignette = c.createRadialGradient(w * .55, h * .45, h * .12, w * .5, h * .5, Math.max(w, h) * .7);
    vignette.addColorStop(0, '#061c1800'); vignette.addColorStop(1, '#05151188');
    c.fillStyle = vignette; c.fillRect(0, 0, w, h);
    c.fillStyle = `rgba(4,10,12,${clamp(1 - s.presence, 0, s.world === 'station' ? .15 : .985) * .97})`; c.fillRect(0, 0, w, h); c.restore();
  }
  drawWorld(c, w, h, s, world, art) {
    const alpha = c.globalAlpha, t = this.motionTime, energy = clamp(s.level * this.effectsStrength, 0, 1.5), life = s.presence;
    if (world === 'station') {
      drawStation(c, w, h, art.base, s, this.time, energy, this.glows.forest, this.glows.cosmos);
      return;
    }
    const scale = Math.max(w / art.base.width, h / art.base.height) * (1.04 + energy * .035 + s.onset * .006);
    const dw = art.base.width * scale, dh = art.base.height * scale;
    const drift = Math.sin(t * .12) * w * .009 * life;
    const px = drift + (art.reframed ? (.5 - art.focalX) * dw : 0), py = Math.cos(t * .09) * h * .006 * life;
    const imageX = (w - dw) / 2 + px, imageY = (h - dh) / 2 + py;
    c.drawImage(art.base, imageX, imageY, dw, dh);
    if (energy > .12) this.refract(c, art.base, imageX, imageY, dw, dh, world, s, alpha, energy);
    this.atmosphere(c, w, h, s, world, alpha, energy);
    c.save(); c.globalCompositeOperation = 'screen';
    c.globalAlpha = alpha * (.07 + energy * .15 + s.onset * .12) * life;
    c.drawImage(this.glows[world], w * .1, h * -.12, w * .95, h * 1.4);
    if (world === 'forest') this.sunbeams(c, w, h, s, alpha, energy);
    if (world === 'cosmos') this.aurora(c, w, h, s, alpha, energy);
    const count = Math.min(this.particles.length, 40 + Math.round(energy * 95));
    for (let i = 0; i < count; i++) {
      const p = this.particles[i];
      const x = ((p.x + Math.sin(t * .24 + p.y * 10) * .025 + p.speed * t * .003) % 1 + 1) % 1 * w;
      if (world === 'city') {
        const y = ((p.y + t * .16 * p.speed) % 1) * h;
        c.globalAlpha = alpha * (.13 + energy * .25) * life;
        c.strokeStyle = i % 3 ? '#b6d6dc' : '#e9a6c4'; c.lineWidth = Math.max(.7, w / 1300);
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - w * (.003 + s.drive * .008), y + h * (.026 + energy * .018)); c.stroke();
      } else {
        const y = ((p.y - t * .014 * p.speed) % 1 + 1) % 1 * h;
        const pulse = .55 + Math.sin(t + i) * .4, size = p.size * Math.max(.7, w / 1200);
        c.globalAlpha = alpha * (.22 + energy * .45) * pulse * life;
        c.fillStyle = colors[world]; c.beginPath(); c.arc(x, y, size, 0, Math.PI * 2); c.fill();
        if (i % 5 === 0) { c.globalAlpha *= .35; c.drawImage(this.glows[world], x - size * 7, y - size * 7, size * 14, size * 14); }
      }
    }
    this.noteAccents(c, w, h, world, alpha, life, energy);
    if (world === 'storm') this.lightning(c, w, h, alpha, life);
    c.restore(); c.globalAlpha = alpha;
    c.drawImage(art.front, imageX + drift * .4, imageY + py * .5, dw, dh);
    if (world === 'forest') this.birds(c, w, h, life, alpha);
  }
  refract(c, image, x, y, dw, dh, world, s, alpha, energy) {
    c.save(); c.globalAlpha = alpha * Math.min(.32, energy * .18);
    const start = world === 'storm' ? .06 : .58, end = world === 'storm' ? .58 : .99, rows = 10;
    const strip = image.height * (end - start) / rows;
    for (let i = 0; i < rows; i++) {
      const sourceY = image.height * start + i * strip;
      const shift = Math.sin(this.motionTime * 1.4 + i * .6) * (1 + energy * 4 + s.bass * 2) * this.effectsStrength;
      c.drawImage(image, 0, sourceY, image.width, strip, x + shift, y + sourceY / image.height * dh, dw, strip / image.height * dh + 1);
    }
    c.restore();
  }
  atmosphere(c, w, h, s, world, alpha, energy) {
    c.save(); c.globalCompositeOperation = world === 'storm' ? 'source-over' : 'screen';
    for (let i = 0; i < 3; i++) {
      const x = w * (.12 + i * .37 + Math.sin(this.motionTime * .15 + i * 2) * .08);
      const y = h * (world === 'storm' ? .27 + i * .09 : .55 + Math.cos(this.motionTime * .2 + i) * .14);
      c.globalAlpha = alpha * (.05 + energy * .1) * s.presence;
      c.drawImage(world === 'storm' ? this.smoke : i === 1 && world === 'cosmos' ? this.magenta : this.glows[world], x - w * .3, y - h * .25, w * .6, h * .65);
    }
    if (world === 'city') {
      c.globalAlpha = alpha * (.09 + s.onset * .16 + energy * .1) * s.presence;
      c.drawImage(this.magenta, w * -.15, h * .64, w * .65, h * .5);
      c.drawImage(this.glows.city, w * .57, h * .57, w * .6, h * .6);
    }
    c.restore();
  }
  noteAccents(c, w, h, world, alpha, life, energy) {
    for (const p of this.bursts) {
      const fade = Math.sin(Math.PI * p.age / p.life), x = p.x * w, y = p.y * h;
      c.globalAlpha = alpha * fade * .8 * life;
      if (world === 'city') {
        const radius = (3 + p.age * 35) * Math.max(.7, w / 1200);
        c.strokeStyle = p.size > 2 ? '#f3b2d4' : '#b9ddd9'; c.lineWidth = .9;
        c.beginPath(); c.ellipse(x, h * (.76 + p.y * .2), radius, radius * .22, 0, 0, Math.PI * 2); c.stroke();
      } else {
        const size = p.size * (1 + energy * .3) * Math.max(.7, w / 1200);
        c.fillStyle = colors[world]; c.beginPath(); c.arc(x, y, size, 0, Math.PI * 2); c.fill();
        c.globalAlpha *= .6; c.drawImage(this.glows[world], x - size * 6, y - size * 6, size * 12, size * 12);
        if (world === 'storm') { c.strokeStyle = '#fac193'; c.lineWidth = .9; c.beginPath(); c.moveTo(x, y); c.lineTo(x - p.vx * w * .1, y - p.vy * h * .1); c.stroke(); }
      }
    }
  }
  lightning(c, w, h, alpha, life) {
    if (this.lightningAge > .4) return;
    const fade = Math.exp(-this.lightningAge * 11);
    c.globalAlpha = alpha * fade * .07 * life; c.fillStyle = '#d8e4ef'; c.fillRect(0, 0, w, h);
    c.globalAlpha = alpha * fade * .85 * life;
    c.strokeStyle = '#e1eaf4'; c.lineWidth = Math.max(1.3, w / 1000);
    const x = w * (.4 + random(this.impactCount) * .35);
    c.beginPath(); c.moveTo(x, h * .02); c.lineTo(x - w * .036, h * .21); c.lineTo(x + w * .015, h * .19); c.lineTo(x - w * .052, h * .4); c.lineTo(x - w * .03, h * .38); c.lineTo(x - w * .07, h * .61); c.stroke();
  }
  sunbeams(c, w, h, s, alpha, energy) {
    c.save(); c.globalAlpha = alpha * (.016 + energy * .035 + s.onset * .027) * s.presence; c.fillStyle = '#ffefbc';
    for (let i = 0; i < 7; i++) {
      const drift = Math.sin(this.motionTime * .25 + i * .35) * .04;
      c.beginPath(); c.moveTo(w * .49, h * -.1); c.lineTo(w * (i * .15 + drift), h); c.lineTo(w * (i * .15 + drift + .045), h); c.closePath(); c.fill();
    }
    c.restore();
  }
  birds(c, w, h, life, alpha) {
    const t = this.motionTime; c.save(); c.globalAlpha = alpha * .5 * life; c.strokeStyle = '#244e49'; c.lineWidth = .9;
    for (let i = 0; i < 4; i++) {
      const x = ((.2 + i * .05 + t * .009) % 1) * w, y = h * (.27 + Math.sin(t * .13 + i) * .018 + i * .02), flap = Math.sin(t * 2.6 + i) * h * .004;
      c.beginPath(); c.moveTo(x - 4, y - flap); c.quadraticCurveTo(x - 1, y - 2, x, y); c.quadraticCurveTo(x + 1, y - 2, x + 4, y - flap); c.stroke();
    }
    c.restore();
  }
  aurora(c, w, h, s, alpha, energy) {
    c.save(); c.globalAlpha = alpha * (.055 + energy * .13 + s.onset * .06) * s.presence;
    const gradient = c.createLinearGradient(0, 0, 0, h * .65);
    gradient.addColorStop(0, '#75dfb5'); gradient.addColorStop(.45, '#c6a7e9'); gradient.addColorStop(1, '#83c9df00'); c.strokeStyle = gradient;
    for (let i = 0; i < 12; i++) {
      c.lineWidth = h * (.008 + s.brightness * .008); c.beginPath();
      for (let x = 0; x <= w; x += w / 35) {
        const y = h * (.2 + Math.sin(x / w * 5 + this.motionTime * .3) * .13 + i * .014 + Math.sin(x / w * 11 + this.motionTime * .13) * .045);
        if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    c.restore();
  }
}
