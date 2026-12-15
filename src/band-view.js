import { clamp } from './engine.js';
import { PAPER, pitchPosition } from './brush.js';
import { midiHz } from './band.js';

const { width: W, height: H } = PAPER, TAU = Math.PI * 2;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const BAND_LIMIT = 240;
// Where the band's marks go in the living sky: above the hills.
const SKY_GROUND = .66;

// What the band adds to the picture. Unlike your own playing it leaves nothing behind on the
// paper: each hit is a brief light drawn over the painting or the sky, so the band keeps time
// with you without covering a mural or using up the canvas.
//   kick     a pulse rising from the bottom edge (sky: the sun swells at the horizon)
//   snare    a splash of droplets (sky: sparks thrown up from the hills)
//   hi-hat   fine specks near the top (sky: stars twinkling)
//   crash    a ring bursting outward (sky: a shooting star)
//   toms     smaller rings low on the page, high tom left of the low one
//   piano    a glowing orb per note, placed by pitch like your own strokes, held while it rings
//   guitar   a line of light per string, swept in strum order
export class BandScene {
  constructor() { this.reset(); this.mode = 'paint'; }
  reset() { this.items = []; this.kick = 0; this.time = 0; this.count = 0; this.counting = null; }
  get active() { return this.items.length > 0 || this.kick > .01; }
  trigger(event) {
    const n = ++this.count, v = clamp(event.velocity ?? .8), sky = this.mode === 'sky';
    const add = item => { this.items.push({ age: 0, v, seed: n, ...item }); };
    switch (event.voice) {
      case 'stick': this.counting = { beat: event.beat + 1, age: 0 }; break;
      case 'kick': this.kick = Math.max(this.kick, v); add({ kind: 'pulse', life: .5 }); break;
      case 'snare': add({ kind: 'splash', life: sky ? .9 : .7, x: W * (.25 + hash(n) * .5), y: sky ? H * SKY_GROUND : H * (.3 + hash(n + 1) * .35) }); break;
      case 'hat': case 'hat-open': add({ kind: 'speck', life: event.voice === 'hat' ? .3 : .6, x: W * hash(n + 2), y: H * (sky ? .04 + hash(n + 3) * .3 : .03 + hash(n + 3) * .18) }); break;
      case 'crash': add(sky ? { kind: 'meteor', life: 1.3, x: W * (.15 + hash(n) * .4), y: H * (.08 + hash(n + 1) * .15) } : { kind: 'ring', life: 1.4, x: W / 2, y: H * .45, size: H * .7 }); break;
      case 'tom-high': case 'tom-low': add({ kind: 'ring', life: .55, x: W * (event.voice === 'tom-high' ? .4 : .6), y: H * (sky ? SKY_GROUND - .06 : .78), size: H * .2 }); break;
      case 'chord': case 'note':
        for (const note of event.notes) {
          const place = pitchPosition(midiHz(note));
          add({ kind: 'orb', part: 'piano', life: (event.duration || .5) + .6, hold: event.duration || .5, x: W * (.06 + place * .88), y: sky ? H * (SKY_GROUND - .04 - place * .3) : H * (.88 - place * .62), drift: sky ? H * .08 : H * .02, tint: place });
        }
        break;
      case 'strum': case 'mute': case 'pluck':
        event.notes.forEach((note, i) => {
          const place = pitchPosition(midiHz(note)), order = event.direction === 'up' ? event.notes.length - 1 - i : i;
          add({ kind: 'string', part: 'guitar', life: event.voice === 'mute' ? .3 : Math.min(1.4, (event.duration || .4) + .35), delay: order * .025, x: W * (.06 + place * .88), tint: place, muted: event.voice === 'mute' });
        });
        break;
    }
    if (this.items.length > BAND_LIMIT) this.items.splice(0, this.items.length - BAND_LIMIT);
  }
  update(dt) {
    this.time += dt;
    this.kick *= Math.exp(-dt * 7);
    if (this.counting && (this.counting.age += dt) > .55) this.counting = null;
    for (const item of this.items) item.age += dt;
    this.items = this.items.filter(item => item.age < item.life + (item.delay || 0));
  }

  draw(c, palette) {
    if (!this.active && !this.counting) return;
    const sky = this.mode === 'sky';
    const color = (tint, light) => palette ? palette(tint, light) : sky ? '255,232,200' : '240,240,232';
    c.save(); c.globalCompositeOperation = 'lighter';
    if (this.kick > .01) {
      if (sky) {
        const r = H * (.25 + this.kick * .18), g = c.createRadialGradient(W * .7, H * SKY_GROUND, 0, W * .7, H * SKY_GROUND, r);
        g.addColorStop(0, `rgba(255,205,150,${this.kick * .45})`); g.addColorStop(1, 'rgba(255,170,120,0)');
        c.fillStyle = g; c.fillRect(W * .7 - r, H * SKY_GROUND - r, r * 2, r * 2);
      } else {
        const g = c.createLinearGradient(0, H, 0, H * (1 - .28 - this.kick * .2));
        g.addColorStop(0, `rgba(${color(.15, .6)},${this.kick * .55})`); g.addColorStop(1, `rgba(${color(.15, .6)},0)`);
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }
    }
    for (const item of this.items) {
      const age = item.age - (item.delay || 0);
      if (age < 0) continue;
      const p = clamp(age / item.life), fade = (1 - p) * (1 - p);
      if (item.kind === 'splash') {
        for (let i = 0; i < 9; i++) {
          const angle = sky ? -Math.PI / 2 + (hash(item.seed * 7 + i) - .5) * 1.6 : hash(item.seed * 7 + i) * TAU;
          const reach = H * (.05 + hash(item.seed * 11 + i) * .14) * item.v * (.4 + p);
          const x = item.x + Math.cos(angle) * reach, y = item.y + Math.sin(angle) * reach + (sky ? p * p * H * .05 : 0);
          c.globalAlpha = fade * .9; c.fillStyle = `rgb(${color(.75, .8)})`;
          c.beginPath(); c.arc(x, y, (sky ? 3.5 : 5 + hash(item.seed + i) * 9) * (1 - p * .5), 0, TAU); c.fill();
        }
      } else if (item.kind === 'speck') {
        c.globalAlpha = fade * item.v * .9; c.fillStyle = `rgb(${color(.95, .9)})`;
        c.beginPath(); c.arc(item.x, item.y, 2.5 + item.v * 3, 0, TAU); c.fill();
      } else if (item.kind === 'ring') {
        c.globalAlpha = fade * .7 * item.v; c.strokeStyle = `rgb(${color(.5, .8)})`; c.lineWidth = 3 + (1 - p) * 9;
        c.beginPath(); c.arc(item.x, item.y, item.size * (.15 + p * .85), 0, TAU); c.stroke();
      } else if (item.kind === 'meteor') {
        const x = item.x + p * W * .3, y = item.y + p * H * .12, g = c.createLinearGradient(x - W * .08, y - H * .032, x, y);
        g.addColorStop(0, 'rgba(255,250,235,0)'); g.addColorStop(1, `rgba(255,250,235,${fade * .9})`);
        c.globalAlpha = 1; c.strokeStyle = g; c.lineWidth = 2.4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x - W * .08, y - H * .032); c.lineTo(x, y); c.stroke();
      } else if (item.kind === 'orb') {
        // Held while the chord rings, then fading; in the sky the orbs float up like lanterns.
        const ring = age < item.hold ? 1 : clamp(1 - (age - item.hold) / (item.life - item.hold)), rise = p * item.drift;
        const r = 30 + item.v * 45, g = c.createRadialGradient(item.x, item.y - rise, 0, item.x, item.y - rise, r);
        const tone = sky ? '255,214,150' : color(item.tint, .75);
        g.addColorStop(0, `rgba(${tone},${.75 * ring * item.v})`); g.addColorStop(.4, `rgba(${tone},${.25 * ring * item.v})`); g.addColorStop(1, `rgba(${tone},0)`);
        c.globalAlpha = 1; c.fillStyle = g; c.fillRect(item.x - r, item.y - rise - r, r * 2, r * 2);
      } else if (item.kind === 'string') {
        // A string of light that shivers as it rings: long and bright when strummed, short when muted.
        const top = sky ? H * .1 : H * .08, bottom = sky ? H * SKY_GROUND : H * .92, span = (bottom - top) * (item.muted ? .25 : 1), from = item.muted ? bottom - span : top;
        const wave = Math.sin(age * 55 + item.seed) * 5 * (1 - p);
        c.globalAlpha = fade * item.v * (item.muted ? .65 : .55); c.strokeStyle = sky ? 'rgb(150,220,210)' : `rgb(${color(item.tint, .85)})`; c.lineWidth = 2.5 + item.v * 3;
        c.beginPath(); c.moveTo(item.x, from);
        c.quadraticCurveTo(item.x + wave, from + span / 2, item.x, from + span); c.stroke();
      }
    }
    if (this.counting) {
      // The count-in: the beat number, large in the middle of the stage.
      const fade = 1 - this.counting.age / .55;
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = fade * .85; c.fillStyle = '#f0f0e8';
      c.font = `${Math.round(H * .22)}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(this.counting.beat), W / 2, H * .45);
    }
    c.restore();
  }
}
