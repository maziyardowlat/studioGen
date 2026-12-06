// Stand-in sprites for experiment 3, drawn with canvas paths. In a real version each of these
// would be a small picture painted by the image model; here they only need to be recognisable
// and to move, so the timing and placement can be judged.
import { clamp } from '../src/engine.js';
import { PAPER } from '../src/brush.js';

const { width: W, height: H } = PAPER, TAU = Math.PI * 2;
const pop = t => { t = clamp(t); const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const pick = (list, seed) => list[Math.floor(seed) % list.length];
const ellipse = (c, x, y, rx, ry, turn = 0) => { c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), turn, 0, TAU); c.fill(); };
function glow(c, radius, color, alpha) {
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, `rgba(${color},${alpha})`); gradient.addColorStop(1, `rgba(${color},0)`);
  c.globalCompositeOperation = 'lighter'; c.fillStyle = gradient; c.fillRect(-radius, -radius, radius * 2, radius * 2); c.globalCompositeOperation = 'source-over';
}
function wings(c, s, flap, color, width) {
  // A bird seen from far off: two curved wings that beat about a small body.
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
  const lift = Math.sin(flap) * s * .45;
  c.beginPath(); c.moveTo(-s, -lift); c.quadraticCurveTo(-s * .45, -lift * .2 - s * .28, 0, 0); c.quadraticCurveTo(s * .45, -lift * .2 - s * .28, s, -lift); c.stroke();
}

// Where a thing has drifted to since it appeared, and how it is turned.
function motion(item, wind) {
  const age = item.age, way = item.seed % 2 < 1 ? 1 : -1, blow = wind * W * .01 * age;
  switch (item.kind) {
    case 'petal': return [age * W * .012 + blow * 2, age * H * .016, age * 1.4 * way];
    case 'butterfly': return [Math.sin(age * 1.3 + item.seed) * H * .04 + blow, Math.cos(age * 1.7 + item.seed) * H * .026 - age * H * .004, Math.sin(age * 1.3 + item.seed) * .3];
    case 'bird': case 'crow': return [way * age * W * (item.kind === 'crow' ? .03 : .04), Math.sin(age * 1.6 + item.seed) * H * .01, 0];
    case 'cloud': return [age * W * .006 + blow, 0, 0];
    case 'lantern': return [Math.sin(age * .8 + item.seed) * H * .008 + blow, -age * H * .011, Math.sin(age * .8 + item.seed) * .08];
    case 'star': return [-age * W * .012, age * H * .014, 0];
    case 'snowflake': return [Math.sin(age * .9 + item.seed) * H * .012 + blow * 2, age * H * .018, age * .5 * way];
    case 'flower': return [0, 0, Math.sin(age * 1.5 + item.seed) * .09 + wind * .15];
    default: return [0, 0, 0];
  }
}
const SHAPES = {
  flower(c, s, item) {
    const color = pick(['#f6a5c0', '#ffd866', '#fdfbf0', '#c9a5f2', '#ff8f70'], item.seed);
    c.strokeStyle = '#5c9a55'; c.lineWidth = s * .09; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, s * 1.5); c.quadraticCurveTo(s * .25, s * .7, 0, 0); c.stroke();
    c.fillStyle = color;
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; ellipse(c, Math.cos(a) * s * .42, Math.sin(a) * s * .42, s * .34, s * .2, a); }
    c.fillStyle = '#f2b441'; ellipse(c, 0, 0, s * .2, s * .2);
  },
  petal(c, s, item) { c.fillStyle = pick(['#ffd3e0', '#ffe9f0', '#fbe6b8'], item.seed); ellipse(c, 0, 0, s * .42, s * .2); },
  butterfly(c, s, item) {
    const fold = Math.abs(Math.sin(item.age * 12 + item.seed)) * .85 + .15;
    c.fillStyle = pick(['#f7b267', '#8fd3f4', '#fff3b0', '#e4a7f5'], item.seed);
    for (const side of [-1, 1]) { ellipse(c, side * s * .38 * fold, -s * .2, s * .4 * fold, s * .36, side * .5); ellipse(c, side * s * .28 * fold, s * .26, s * .28 * fold, s * .26, side * -.4); }
    c.fillStyle = '#3a2f2a'; ellipse(c, 0, 0, s * .06, s * .42);
  },
  bird(c, s, item) { wings(c, s * .9, item.age * 9 + item.seed, '#f4f1e6', s * .13); },
  crow(c, s, item) {
    wings(c, s * 1.05, item.age * 6 + item.seed, '#14141a', s * .17);
    c.fillStyle = '#14141a'; ellipse(c, 0, s * .03, s * .26, s * .11);
  },
  cloud(c, s) {
    c.fillStyle = 'rgba(214,222,236,.85)'; ellipse(c, 0, s * .22, s * 1.5, s * .34);
    c.fillStyle = 'rgba(255,255,255,.92)';
    for (const [x, y, r] of [[-.85, .05, .55], [-.25, -.25, .75], [.45, -.12, .65], [1, .1, .45]]) ellipse(c, x * s, y * s, r * s, r * s * .85);
  },
  lantern(c, s, item) {
    glow(c, s * 2.4, '255,170,80', .5 + Math.sin(item.age * 5 + item.seed) * .08);
    c.fillStyle = '#ffb347'; c.beginPath(); c.roundRect(-s * .42, -s * .6, s * .84, s * 1.2, s * .3); c.fill();
    c.fillStyle = '#ffe9a8'; ellipse(c, 0, 0, s * .22, s * .4);
    c.fillStyle = '#5a2e1c'; c.fillRect(-s * .28, -s * .7, s * .56, s * .12); c.fillRect(-s * .22, s * .58, s * .44, s * .1);
  },
  star(c, s, item) {
    const tail = c.createLinearGradient(0, 0, s * 3.2, -s * 3.6);
    tail.addColorStop(0, 'rgba(255,244,200,.8)'); tail.addColorStop(1, 'rgba(255,244,200,0)');
    c.strokeStyle = tail; c.lineWidth = s * .16; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(s * 3.2, -s * 3.6); c.stroke();
    glow(c, s * 1.5, '255,236,170', .35);
    const twinkle = 1 + Math.sin(item.age * 8 + item.seed) * .15;
    c.fillStyle = '#fffbe6'; c.beginPath();
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, r = (i % 2 ? .2 : .75) * s * twinkle; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.fill();
  },
  snowflake(c, s) {
    c.strokeStyle = '#f4f8ff'; c.lineWidth = s * .09; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU, x = Math.cos(a), y = Math.sin(a);
      c.moveTo(0, 0); c.lineTo(x * s, y * s);
      for (const side of [-1, 1]) { const b = a + side * .9; c.moveTo(x * s * .6, y * s * .6); c.lineTo(x * s * .6 + Math.cos(b) * s * .3, y * s * .6 + Math.sin(b) * s * .3); }
    }
    c.stroke();
  },
  flame(c, s, item) {
    const flicker = 1 + Math.sin(item.age * 17 + item.seed) * .1, lean = Math.sin(item.age * 6 + item.seed) * s * .14;
    glow(c, s * 2.2, '255,120,50', .3);
    for (const [scale, color] of [[1, '#f0512d'], [.7, '#ff9a3c'], [.4, '#ffe38a']]) {
      const w = s * .62 * scale, h = s * 1.5 * scale * flicker;
      c.fillStyle = color; c.beginPath(); c.moveTo(0, s * .6);
      c.bezierCurveTo(-w * 1.5, s * .5, -w * .9, -h * .35, lean, -h);
      c.bezierCurveTo(w * .9, -h * .35, w * 1.5, s * .5, 0, s * .6); c.fill();
    }
  },
};
export const SPRITE_KINDS = Object.keys(SHAPES);

// `painted` may return a real picture for an item (one painted by the image model); without one
// the drawn stand-in is used. A painted sprite is square and drawn a little larger than its
// stand-in, because the model leaves a margin around the thing.
export function drawPopIns(c, scene, wind = 0, painted = null) {
  c.save();
  for (const item of scene.items) {
    const [dx, dy, turn] = motion(item, wind), size = item.size * pop(item.age / .45), picture = painted?.(item);
    c.save();
    c.globalAlpha = clamp(item.age / .08) * clamp((item.life - item.age) / 2.5);
    c.translate(item.x + dx, item.y + dy); c.rotate(turn);
    if (picture) c.drawImage(picture, -size * 1.4, -size * 1.4, size * 2.8, size * 2.8);
    else SHAPES[item.kind](c, size, item);
    c.restore();
    if (item.age < .5) {
      // A ring where it landed, so the arrival is noticed even if the player is not looking there.
      const p = item.age / .5;
      c.globalAlpha = (1 - p) * .7; c.strokeStyle = '#fff6d8'; c.lineWidth = 3 * (1 - p) + .5;
      c.beginPath(); c.arc(item.x, item.y, item.size * (.6 + p * 1.8), 0, TAU); c.stroke();
    }
  }
  // Things still being “painted” show as a dashed ring that fills as their wait runs down.
  c.lineCap = 'butt';
  for (const request of scene.waiting) {
    const total = Math.max(.01, request.ready - request.asked), done = clamp((scene.time - request.asked) / total), r = request.size * .8;
    c.globalAlpha = .4 + Math.sin(scene.time * 5 + request.seed) * .12; c.strokeStyle = '#ffffff'; c.lineWidth = 1.5; c.setLineDash([5, 7]);
    c.beginPath(); c.arc(request.x, request.y, r, 0, TAU); c.stroke(); c.setLineDash([]);
    c.globalAlpha = .85; c.lineWidth = 3; c.beginPath(); c.arc(request.x, request.y, r, -Math.PI / 2, -Math.PI / 2 + done * TAU); c.stroke();
  }
  c.restore();
}
