// A still picture behind an experiment, with a crossfade when it is replaced.
// The pictures are the stand-ins in lab/assets (see lab/README.md for where each came from).
import { PAPER } from '../src/brush.js';
import { fitToPaper } from '../src/painter.js';

const { width: W, height: H } = PAPER;
export class Backdrop {
  constructor() { this.cache = new Map(); this.current = null; this.before = null; this.shown = 1; this.seconds = 2.5; this.name = ''; }
  // Loads lab/assets/<name>.jpg once and fits it to the paper. A data URL is used as it is.
  load(name) {
    const open = async () => {
      const response = await fetch(name.startsWith('data:') ? name : `/lab/assets/${name}.jpg`);
      if (!response.ok) throw new Error('missing');
      const bitmap = await createImageBitmap(await response.blob());
      const image = fitToPaper(bitmap, bitmap.width, bitmap.height); bitmap.close?.();
      return image;
    };
    // A painted picture is shown once and replaced by the next, so it is not kept.
    if (name.startsWith('data:')) return open();
    if (!this.cache.has(name)) this.cache.set(name, open());
    return this.cache.get(name);
  }
  // Shows a named picture, fading over whatever is there. Returns false if it could not be opened.
  async show(name, seconds = 2.5) {
    this.name = name;
    let image = null;
    try { image = name ? await this.load(name) : null; } catch { this.cache.delete(name); return false; }
    // A newer choice made while this one was loading wins.
    if (this.name !== name || image === this.current) return true;
    // Mid-fade, whichever picture covers more of the paper is the one to fade from.
    if (this.shown >= .5) this.before = this.current;
    this.current = image; this.shown = seconds > 0 ? 0 : 1; this.seconds = seconds;
    return true;
  }
  update(dt) {
    if (this.shown < 1) this.shown = Math.min(1, this.shown + dt / Math.max(.01, this.seconds));
    if (this.shown === 1) this.before = null;
  }
  // `dim` darkens the picture, so bright things in front of it stay readable.
  draw(c, dim = 0) {
    const arrived = this.shown * this.shown * (3 - 2 * this.shown);
    c.save(); c.globalCompositeOperation = 'source-over';
    if (this.before && arrived < 1) { c.globalAlpha = 1; c.drawImage(this.before, 0, 0, W, H); }
    if (this.current) { c.globalAlpha = arrived; c.drawImage(this.current, 0, 0, W, H); }
    if (dim > 0) { c.globalAlpha = 1; c.fillStyle = `rgba(8,10,16,${dim})`; c.fillRect(0, 0, W, H); }
    c.restore();
  }
}
