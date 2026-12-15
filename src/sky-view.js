import { clamp } from './engine.js';
import { PAPER } from './brush.js';
import { HORIZON, presence } from './sky.js';

const { width: W, height: H } = PAPER, TAU = Math.PI * 2, SUN = .7;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (seed, t) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return hash(seed + i) * (1 - u) + hash(seed + i + 1) * u; };
function layer(width = W, height = H) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas;
}
function sprite(...stops) {
  const canvas = layer(128, 128), c = canvas.getContext('2d'), gradient = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  c.fillStyle = gradient; c.fillRect(0, 0, 128, 128);
  return canvas;
}

// The static part: an evening sky with a low sun. Painted once and never changed.
function paintSky() {
  const canvas = layer(), c = canvas.getContext('2d'), horizon = H * HORIZON;
  const sky = c.createLinearGradient(0, 0, 0, horizon + H * .05);
  for (const [at, color] of [[0, '#10162e'], [.3, '#1f2c54'], [.58, '#46557f'], [.8, '#a9788a'], [.93, '#e9a779'], [1, '#f6cf94']]) sky.addColorStop(at, color);
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  const sun = c.createRadialGradient(W * SUN, horizon, 0, W * SUN, horizon, H * .55);
  sun.addColorStop(0, 'rgba(255,226,170,.75)'); sun.addColorStop(.12, 'rgba(255,196,130,.4)'); sun.addColorStop(1, 'rgba(255,170,120,0)');
  c.fillStyle = sun; c.fillRect(0, 0, W, H);
  c.fillStyle = '#ffe9bd'; c.beginPath(); c.arc(W * SUN, horizon - H * .012, H * .028, 0, TAU); c.fill();
  // Faint horizontal streaks so the still sky reads as paint and not a screen gradient.
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = `rgba(255,240,225,${.008 + hash(i) * .022})`;
    c.fillRect(hash(i + 9000) * W, hash(i + 40) * horizon, 8 + hash(i + 500) * 60, 1 + hash(i + 77) * 2);
  }
  return canvas;
}
// The hills in front of the sky. Kept apart so clouds and lightning can sit behind them.
function paintLand() {
  const canvas = layer(), c = canvas.getContext('2d');
  const ridge = (base, height, seed, top, bottom, pines = 0) => {
    const at = x => H * (base - height * (.5 * noise(seed, x / 210) + .3 * noise(seed + 50, x / 70) + .2 * noise(seed + 90, x / 23)));
    c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) c.lineTo(x, at(x));
    c.lineTo(W, H); c.closePath();
    const fill = c.createLinearGradient(0, H * (base - height), 0, H * Math.min(1, base + .25));
    fill.addColorStop(0, top); fill.addColorStop(1, bottom);
    c.fillStyle = fill; c.fill();
    c.fillStyle = top;
    for (let i = 0; i < pines; i++) {
      const x = hash(seed + i * 3.7) * W, tall = H * (.022 + hash(seed + i * 9.1) * .04), foot = at(x) + 3, wide = tall * .34;
      for (let tier = 0; tier < 3; tier++) {
        const y = foot - tall * tier * .28, spread = wide * (1 - tier * .22);
        c.beginPath(); c.moveTo(x - spread, y); c.lineTo(x, y - tall * .5); c.lineTo(x + spread, y); c.closePath(); c.fill();
      }
    }
  };
  ridge(HORIZON + .02, .075, 3, '#5b5580', '#454669');
  const haze = c.createLinearGradient(0, H * (HORIZON - .04), 0, H * (HORIZON + .1));
  haze.addColorStop(0, 'rgba(244,176,134,.2)'); haze.addColorStop(1, 'rgba(244,176,134,0)');
  c.globalCompositeOperation = 'source-atop'; c.fillStyle = haze; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
  ridge(HORIZON + .09, .08, 17, '#363a5e', '#242947');
  ridge(HORIZON + .2, .09, 31, '#141a2c', '#0a0e19', 90);
  return canvas;
}

// Draws the sky scene in paper coordinates: the still backdrop, then whatever the
// playing has added. A keepsake picture, once shown, takes the backdrop's place and
// the weather carries on in front of it.
export class SkyView {
  constructor(scene) {
    this.scene = scene; this.sky = paintSky(); this.land = paintLand();
    this.light = sprite([0, 'rgba(244,222,214,1)'], [.5, 'rgba(240,212,206,.55)'], [1, 'rgba(236,204,200,0)']);
    this.dark = sprite([0, 'rgba(30,35,52,1)'], [.55, 'rgba(34,40,58,.6)'], [1, 'rgba(38,44,62,0)']);
    this.crown = sprite([0, 'rgba(126,134,168,1)'], [.45, 'rgba(112,120,154,.5)'], [1, 'rgba(100,108,140,0)']);
    this.warm = sprite([0, 'rgba(255,214,150,1)'], [.3, 'rgba(255,190,130,.4)'], [1, 'rgba(255,170,120,0)']);
    this.spark = sprite([0, 'rgba(255,250,235,1)'], [.2, 'rgba(255,244,220,.35)'], [1, 'rgba(255,240,210,0)']);
    this.keepsake = null; this.shown = 0; this.before = null; this.beforeShown = 0; this.seconds = 4; this.band = null;
  }
  get arrived() { return this.keepsake ? this.shown * this.shown * (3 - 2 * this.shown) : 0; }
  // A new picture fades in over whatever is there: the built-in sky, or the picture before it.
  showKeepsake(image, seconds = 4) {
    if (this.keepsake) {
      // If the last one was still arriving, carry over how much of the backdrop was covered.
      const covered = 1 - (1 - this.beforeShown) * (1 - this.arrived);
      if (this.arrived >= this.beforeShown) this.before = this.keepsake;
      this.beforeShown = this.before ? covered : 0;
    }
    this.keepsake = image; this.shown = 0; this.seconds = seconds;
  }
  clearKeepsake() { this.keepsake = null; this.shown = 0; this.before = null; this.beforeShown = 0; }
  update(dt) {
    if (!this.keepsake) return;
    this.shown = Math.min(1, this.shown + dt / this.seconds);
    if (this.shown === 1) { this.before = null; this.beforeShown = 0; }
  }

  draw(c, effects = true) {
    const s = this.scene, t = s.time, storm = s.storm, horizon = H * HORIZON;
    const arrived = this.arrived, under = this.before ? this.beforeShown : 0, own = (1 - arrived) * (1 - under);
    c.save(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.drawImage(this.sky, 0, 0);

    // Stars, aurora and the glow at the horizon belong to the built-in sky.
    const clear = clamp(1 - storm * 1.7) * own;
    if (clear > .01) {
      for (const star of s.stars) {
        const alpha = presence(star, .5, 8) * clear * (.62 + .38 * Math.sin(t * 2.2 + star.phase)), r = star.size * star.grow;
        c.globalAlpha = alpha * .4; c.drawImage(this.spark, star.x - r * 3, star.y - r * 3, r * 6, r * 6);
        c.globalAlpha = alpha; c.fillStyle = star.warm > .5 ? '#fff1cf' : '#e2ebff';
        c.beginPath(); c.arc(star.x, star.y, r * .55, 0, TAU); c.fill();
      }
      if (s.aurora > .02) {
        // Three overlapping curtains, each a soft band that hangs from a slowly waving edge.
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = clear * s.aurora * .34;
        for (let i = 0; i < 3; i++) {
          const top = x => H * (.07 + i * .05 + Math.sin(x / W * (4 + i) + t * (.5 - i * .1) + s.sway * .5 + i * 2) * .06 + Math.sin(x / W * 11 + t * .21 + i) * .025), depth = H * (.2 + i * .04);
          const curtain = c.createLinearGradient(0, H * .02, 0, H * (.34 + i * .07));
          curtain.addColorStop(0, 'rgba(111,227,180,0)'); curtain.addColorStop(.3, 'rgba(111,227,180,.55)'); curtain.addColorStop(.62, 'rgba(170,140,235,.3)'); curtain.addColorStop(1, 'rgba(120,150,230,0)');
          c.fillStyle = curtain; c.beginPath(); c.moveTo(0, top(0));
          for (let x = W / 48; x <= W; x += W / 48) c.lineTo(x, top(x));
          for (let x = W; x >= 0; x -= W / 48) c.lineTo(x, top(x) + depth);
          c.closePath(); c.fill();
        }
        c.globalCompositeOperation = 'source-over';
      }
    }
    if (s.glow > .01 && own > .01) {
      const radius = H * (.32 + s.glow * .22);
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = s.glow * .4 * own * clamp(1 - storm);
      c.drawImage(this.warm, W * SUN - radius, horizon - radius, radius * 2, radius * 2);
      c.globalCompositeOperation = 'source-over';
    }
    if (under > 0) { c.globalAlpha = under; c.drawImage(this.before, 0, 0, W, H); }
    if (arrived > 0) { c.globalAlpha = arrived; c.drawImage(this.keepsake, 0, 0, W, H); }

    for (const cloud of s.clouds) {
      const alpha = presence(cloud, .9, Math.min(6, cloud.life * .25)), shade = clamp(cloud.dark * .55 + storm * .65), size = cloud.size * cloud.grow;
      for (const [dx, dy, r] of cloud.lobes) {
        const w = size * r * 2.5, h = size * r * 1.4, x = cloud.x + dx * size - w / 2, y = cloud.y + dy * size - h / 2;
        if (shade < .98) { c.globalAlpha = alpha * (1 - shade) * .58; c.drawImage(this.light, x, y, w, h); }
        // A storm cloud keeps a paler crown above its dark body, so the bank still reads as clouds.
        if (shade > .02) {
          c.globalAlpha = alpha * shade * .3; c.drawImage(this.crown, x, y - h * .14, w, h);
          c.globalAlpha = alpha * shade * .5; c.drawImage(this.dark, x, y + h * .14, w, h);
        }
      }
    }
    if (own > 0) { c.globalAlpha = own; c.drawImage(this.land, 0, 0); }
    // The whole scene dims as the storm builds.
    if (storm > .01) { c.globalAlpha = 1; c.fillStyle = `rgba(10,13,26,${storm * .46})`; c.fillRect(0, 0, W, H); }

    const rain = s.rain;
    if (rain > .01) {
      const count = Math.round(60 + rain * 240), slant = .1 + s.wind * .28, length = H * (.03 + rain * .03);
      c.globalAlpha = rain * .42; c.strokeStyle = '#c9d8ea'; c.lineWidth = 1.4; c.beginPath();
      for (let i = 0; i < count; i++) {
        const y = ((hash(i + 700) + t * (.9 + hash(i + 3) * .7)) % 1) * (H + length) - length;
        const x = hash(i) * (W + slant * H) - slant * H + slant * y;
        c.moveTo(x, y); c.lineTo(x + slant * length, y + length);
      }
      c.stroke();
    }
    if (s.bolts.length) {
      c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round'; c.lineCap = 'round';
      for (const bolt of s.bolts) {
        const alpha = Math.exp(-bolt.age * 8) * (bolt.age > .05 && bolt.age < .1 ? .5 : 1);
        for (const [width, strength, color] of [[10, .2, '#9db8ff'], [2.8, .95, '#f2f6ff']]) {
          c.globalAlpha = alpha * strength; c.lineWidth = width; c.strokeStyle = color;
          for (const [path, scale] of [[bolt.points, 1], [bolt.branch, .6]]) {
            c.lineWidth = width * scale; c.beginPath();
            path.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
            c.stroke();
          }
        }
      }
      c.globalCompositeOperation = 'source-over';
    }
    // A brief, gentle lift of the whole picture with each strike; never a full white flash.
    if (s.flash > .01) { c.globalAlpha = s.flash * .1; c.fillStyle = '#dfe8ff'; c.fillRect(0, 0, W, H); }
    if (effects) {
      // Each new note glows for a moment where it landed, so the player sees it arrive.
      c.globalCompositeOperation = 'lighter';
      for (const glint of s.glints) {
        const p = glint.age / glint.life, r = glint.r * (1.2 + p * 2.2);
        c.globalAlpha = (1 - p) * (1 - p) * .5; c.drawImage(this.spark, glint.x - r, glint.y - r, r * 2, r * 2);
      }
      // The play-along band's lights, drawn over the weather.
      this.band?.draw(c, null);
    }
    c.restore();
  }
}
