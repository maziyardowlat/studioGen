// The lab page: four experiments driven by the same playing. It reuses the studio's microphone,
// tone tracking, demo and paper, and adds nothing to them. Nothing here is painted by a model
// unless the server was started with LAB_PAID=on and “Paint real pictures” is switched on.
import { clamp, smooth } from '../src/engine.js';
import { Microphone, microphoneError } from '../src/audio.js';
import { detectPitch, noteName } from '../src/pitch.js';
import { ToneTracker, idleTone } from '../src/tone-tracker.js';
import { ToneLearning, validToneProfile } from '../src/tone-learning.js';
import { Painter, PALETTES } from '../src/painter.js';
import { DemoPerformance, DEMO_SECONDS } from '../src/demo-performance.js';
import { FORMS } from './fractals.js';
import { JuliaView } from './julia-view.js';
import { Backdrop } from './backdrop.js';
import { Ambience } from './ambience.js';
import { PopIns } from './popins.js';
import { drawPopIns } from './sprites.js';
import { RepaintPlan, DataWindow, Intensity, portraitFromData } from './session.js';
import { KeyboardPlayer } from './keys.js';
import { STYLES, SCENES, DATA_VARIANTS, stylePrompt, assetPrompt, dataPrompt, cleanData } from './prompts.js';

const $ = id => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...children.filter(Boolean));
  return node;
}
const dollars = amount => `US$${amount.toFixed(amount < .1 ? 3 : 2)}`;
const choice = (label, id, options, value, onchange) => {
  const select = el('select', { id, onchange: event => onchange(event.target.value) }, ...options.map(([key, text]) => el('option', { value: key, text })));
  select.value = value;
  return el('label', { class: 'lab-choice', for: id }, el('span', { text: label }), select);
};
const box = (title, ...children) => el('div', { class: 'lab-box' }, el('h4', { text: title }), ...children);
const stat = (value, label) => el('div', {}, el('b', { text: String(value) }), el('span', { text: label }));

const mic = new Microphone(), tracker = new ToneTracker(), keys = new KeyboardPlayer(), measure = new Intensity();
// Tones taught in the studio are kept in this browser; use them here too so grit reads the same.
try {
  const taught = JSON.parse(localStorage.getItem('formant-tone-profile-v1'));
  if (validToneProfile(taught)) { mic.toneProfile = taught; mic.response.toneLearning = new ToneLearning(taught); }
} catch { /* Default grit detection stays in place. */ }
const painter = new Painter($('paint-canvas'));
const julia = new JuliaView();
let source = 'idle', starting = false, demo = null, ambient = null, intensity = 0, wind = 0;
let config = { paid: false, prices: { style: .005, data: .005, asset: .006 }, model: '', lookup: 'itunes' };
const palettes = { ...PALETTES };
let paletteName = 'dusk';
const palette = () => palettes[paletteName] || PALETTES.dusk;

function showError(message) { $('input-error').textContent = message; $('input-error').hidden = false; }
function clearError() { $('input-error').hidden = true; }

// ── Audio sources ─────────────────────────────────────────────────────────────
async function toggleMic() {
  if (starting) return;
  if (source === 'mic') { source = 'idle'; updateControls(); await mic.stop(); return; }
  starting = true; clearError(); updateControls();
  try {
    if (await mic.start()) {
      source = 'mic'; demo = null; tracker.reset(); ambient = { elapsed: 0, samples: [] };
      mic.stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (source !== 'mic') return;
        source = 'idle'; mic.stop(); showError('Your microphone disconnected. Reconnect it and start the microphone again.'); updateControls();
      }, { once: true });
    }
  } catch (error) { showError(microphoneError(error)); }
  finally { starting = false; updateControls(); }
}
async function toggleDemo() {
  if (starting) return;
  if (source === 'demo') { source = 'idle'; demo = null; }
  else { await mic.stop(); source = 'demo'; demo = new DemoPerformance(); clearError(); }
  updateControls();
}

// ── Real pictures ─────────────────────────────────────────────────────────────
// Off every time the page loads. Two things must both be true before anything is sent: the
// server was started with LAB_PAID=on, and the switch in the side panel is on. While it is on,
// the experiments send their requests to the image model instead of showing stand-ins. The
// server stops at a spending limit for each run; a failure of any kind switches this off again.
const real = { on: false, waiting: 0, count: 0, chain: Promise.resolve() };
// After this many pictures in a row painting pauses until it is switched on again, so a page
// left open with the demo looping cannot keep spending.
const REAL_RUN = 40;
// On a shared copy the server only paints for an invite code: the same code, and the same
// allowance, as Painted sky in the studio. It is kept in this browser under the same name, so a
// code typed there also works here. On a private localhost no code is asked for.
const INVITE_HEADER = 'X-Formant-Invite', INVITE_KEY = 'formant.invite';
const invite = { code: '', unlocked: false, checking: false, left: null };
try { invite.code = localStorage.getItem(INVITE_KEY) || ''; } catch { /* Storage is off: the code is asked for each visit. */ }
const canPaint = () => Boolean(config.paid) && (!config.invite || invite.unlocked);
function forgetInvite() {
  invite.code = ''; invite.unlocked = false; invite.left = null;
  try { localStorage.removeItem(INVITE_KEY); } catch { /* Nothing was stored. */ }
  setReal(false); showAccount();
}
async function checkInvite(code, quiet = false) {
  code = code.trim();
  if (!code) { showError('Type the invite code you were given.'); return; }
  invite.checking = true; showAccount();
  try {
    const response = await fetch('/api/artwork/invite', { method: 'POST', headers: { [INVITE_HEADER]: code } });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) forgetInvite();
    if (!response.ok) throw new Error(result.error || 'The invite code could not be checked. Try again shortly.');
    invite.code = code; invite.unlocked = true; invite.left = Number.isFinite(result.remaining) ? result.remaining : null;
    try { localStorage.setItem(INVITE_KEY, code); } catch { /* It still works for this visit. */ }
    $('invite-code').value = ''; clearError();
    // The code is the gate, so a valid one switches real pictures on. The box can turn them off.
    invite.checking = false; setReal(true);
  } catch (error) { if (!quiet) showError(error.message); }
  invite.checking = false; showAccount(); renderDetail();
}
function sendReal(body) {
  const run = async () => {
    if (!real.on) throw new Error('Real pictures were switched off before this one was sent.');
    if (real.count >= REAL_RUN) throw new Error(`That was ${REAL_RUN} real pictures in a row, so painting has paused in case this page was left open. Switch it on again to carry on.`);
    const response = await fetch('/api/lab/paint', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(invite.code ? { [INVITE_HEADER]: invite.code } : {}) }, body: JSON.stringify({ ...body, paid: true }) });
    const result = await response.json().catch(() => ({}));
    if (Number.isFinite(result.spent)) config = { ...config, spent: result.spent, pictures: result.pictures, budget: result.budget };
    if (Number.isFinite(result.allowance?.remaining)) invite.left = result.allowance.remaining;
    if (response.ok && typeof result.dataURL === 'string') real.count++;
    if (!response.ok || typeof result.dataURL !== 'string') throw Object.assign(new Error(result.error || 'The picture could not be painted. Nothing was retried.'), { wrongCode: response.status === 401 && Boolean(config.invite) });
    return result.dataURL;
  };
  // The server paints one picture at a time, so requests go out one after another, in order.
  real.waiting++; showAccount();
  const job = real.chain.then(run, run);
  real.chain = job.catch(() => {});
  return job.finally(() => { real.waiting--; showAccount(); });
}
function setReal(on) {
  on = Boolean(on) && canPaint();
  if (on === real.on) { showAccount(); return; }
  real.on = on; real.count = 0;
  // Anything still waiting on a pretend clock, or on a real answer, is dropped with the old setting.
  styles.plan.latency = on ? Infinity : styles.latency; styles.plan.pending = null;
  popins.pop.configure({ latency: on ? Infinity : popins.latency }); popins.pop.reset(); popins.packing = null;
  if (!on) { styles.real = false; raw.real = false; styles.backdrop.show(`${styles.style}-${styles.plan.last?.bucket || 'calm'}`, 1.5); }
  showAccount(); renderDetail();
}
function realFailed(error) {
  // A picture that was dropped because the switch went off is not a failure to report.
  if (!real.on) return;
  setReal(false);
  // The server no longer knows this code: it is forgotten, and the box to type one comes back.
  if (error.wrongCode) forgetInvite();
  showError(`${error.message} Real pictures were switched off.`);
}
// How to get real pictures from where things stand now, for the notes under the experiments.
const howToPaint = () => !config.paid ? (config.invite ? 'Real pictures are not switched on for this copy yet.' : 'To see what a model returns, add LAB_PAID=on to .env, restart npm run dev, then switch on “Paint real pictures” in the side panel.')
  : config.invite && !invite.unlocked ? 'To see what a model returns, unlock real pictures with your invite code in the side panel, then switch on “Paint real pictures”.'
    : 'To see what a model returns, switch on “Paint real pictures” in the side panel.';
function showAccount() {
  const locked = Boolean(config.paid && config.invite && !invite.unlocked);
  const used = config.invite ? (invite.left !== null ? `your invite code has about ${dollars(invite.left)} left` : 'each picture is charged to your invite code')
    : `${dollars(config.spent || 0)} of the ${dollars(config.budget || 0)} limit used since the server started`;
  $('real-switch').disabled = !canPaint(); $('real-switch').checked = real.on;
  $('invite-form').hidden = !locked; $('invite-remove').hidden = !(config.invite && invite.unlocked);
  $('invite-code').disabled = $('invite-unlock').disabled = invite.checking; $('invite-unlock').textContent = invite.checking ? 'Checking…' : 'Unlock';
  $('real-status').textContent = !config.paid ? (config.invite ? 'Real pictures are not switched on for this copy yet. Everything else here is free.' : 'Not available. Add LAB_PAID=on to .env and restart npm run dev to allow it.')
    : locked ? 'Each real picture costs a little to make, so here it needs an invite code: the same one as Painted sky in the studio. Everything else in the lab is free and needs no code.'
      : real.on ? `On · ${config.model} at low quality · ${used}${real.waiting ? ' · painting now…' : ''}`
        : `Off. Every picture is a stand-in. ${used[0].toUpperCase() + used.slice(1)}.`;
  $('paid-status').textContent = real.on ? `Real pictures are ON (${config.model}) · each one is a paid request` : 'Stand-in pictures only · nothing here is painted by a model';
}
const standing = () => real.on ? 'Lab ready · real pictures ON' : 'Lab ready · stand-in pictures only';
// A sprite comes back as a 1024 × 1024 picture; it is drawn small, so it is kept small.
const toSprite = async dataURL => createImageBitmap(await (await fetch(dataURL)).blob(), { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'high' });
// A button that sends one request now. Shown only while real pictures are switched on.
function realButton(experiment, label, action) {
  if (!real.on) return null;
  const button = el('button', { class: 'add', type: 'button', text: experiment.painting ? 'Painting…' : label, onclick: () => action() });
  button.disabled = Boolean(experiment.painting);
  return button;
}

// ── Experiment 1: fractals and geometry ───────────────────────────────────────
const fractals = {
  id: 'fractals', number: '01', name: 'Fractals & geometry', tagline: 'Notes grow spirals, trees and sets', hint: 'Play a note. Grow a pattern.',
  card: 'radial-gradient(circle at 70% 30%,#7550cc,#43308a 45%,#141a2c)',
  form: 'bloom', scene: FORMS.bloom.make(), behind: '', backdrop: new Backdrop(),
  describe: 'Instead of brush strokes, each note adds to a mathematical figure. Six to compare. Pitch places or tints, loudness and intensity set the size and how many levels deep it goes, grit breaks the order, wobble makes it sway. All of it is drawn in the browser: nothing is sent anywhere, so it costs nothing and has no delay.',
  setForm(id) { this.form = id; this.scene = FORMS[id].make(); remember(); renderDetail(); updateControls(); },
  reset() { this.scene.reset(); },
  update(tone, dt, level) { this.scene.update(tone, dt, level); this.backdrop.update(dt); },
  draw(c, effects) {
    if (this.form === 'julia') { if (!julia.draw(c, this.scene, palette())) this.blocked = true; return; }
    if (this.behind) this.backdrop.draw(c, .55);
    this.scene.draw(c, palette(), effects);
  },
  touched() { const s = this.scene; return this.form === 'julia' ? s.notes > 0 : Boolean(s.count || s.squares?.length || s.trees?.length || s.rings?.length || s.flakes?.length); },
  note() { return this.blocked && this.form === 'julia' ? 'This browser has no WebGL, so the Julia set cannot be drawn' : this.scene.label; },
  controls() {
    return [
      choice('Form', 'form-choice', Object.entries(FORMS).map(([id, form]) => [id, form.label]), this.form, id => this.setForm(id)),
      choice('Behind it', 'behind-choice', [['', 'Dark paper'], ...Object.entries(STYLES).map(([id, style]) => [`${id}-calm`, `${style.label} picture`])], this.behind, name => { this.behind = name; this.backdrop.show(name, 1.2); }),
      el('div', { class: 'swatches' }, ...Object.keys(palettes).map(name => {
        const button = el('button', { class: 'swatch', type: 'button', title: palettes[name].name, 'aria-label': `${palettes[name].name} colours`, 'aria-pressed': String(name === paletteName), onclick: () => { paletteName = name; renderDetail(); } },
          ...palettes[name].hex.slice(1, 4).map(color => el('i', { style: `background:${color}` })));
        return button;
      })),
    ];
  },
  panel() {
    return el('div', { class: 'lab-columns' },
      box('THIS FORM', el('p', {}, el('b', { text: FORMS[this.form].label + '. ' }), FORMS[this.form].hint), el('p', { text: this.form === 'julia' ? 'A rising interval moves the shape one way and a falling one the other, so a melody is a path through shapes. Try the Grit slider: it mirrors the picture and cracks the smooth curls into shards.' : this.form === 'spiral' ? 'The view pulls back as the numbers grow, so it never runs out of room. It starts again after 64 squares.' : this.form === 'bloom' ? 'A full bloom is 610 seeds. A new one starts after a pause, where the next note’s pitch puts it. Grit shifts the angle off golden, and the even packing falls into arms.' : this.form === 'koch' ? 'Level 1 has 12 edges, level 4 has 768. Hold a note and its flake gains a level.' : this.form === 'trees' ? 'Hold a note and its tree keeps splitting, up to nine times. Clean trees blossom; gritty ones stay bare and bright.' : 'Low notes sit near the centre and high notes at the rim. The ring count repeats 6, 8, 12 or 16 times as you play louder.' })),
      box('WHAT DRIVES IT', el('p', {}, el('b', { text: 'Pitch ' }), 'places or tints each new piece.'), el('p', {}, el('b', { text: 'Intensity ' }), 'sets how many levels deep it goes.'), el('p', {}, el('b', { text: 'Grit ' }), 'breaks the symmetry.'), el('p', {}, el('b', { text: 'Wobble ' }), 'makes it sway or turn.')));
  },
};

// ── Experiment 2: a style instead of the sky ──────────────────────────────────
const styles = {
  id: 'styles', number: '02', name: 'Style prompts', tagline: 'Anime, sad winter… picked from a list', hint: 'Play a note. Repaint the scene.',
  card: 'url(/lab/assets/anime-calm.jpg)',
  style: 'anime', latency: 4, weather: true, backdrop: new Backdrop(), plan: new RepaintPlan({ latency: 4 }), air: new Ambience('petals'),
  words: { tone: 'clean', loudness: 'moderate', pace: 'steady', motion: 'still', register: 'middle' }, history: [], lookup: null, looking: false, query: '',
  describe: 'The same “repaint as I play” as Painted sky, but the place and the look come from a list instead of always being the evening sky. Five words still describe the playing; the style supplies the rest of the prompt. Here each “painted” picture is a stand-in found online, one for calm, one for building and one for intense playing, and it lands after a pretend wait so the lag can be felt.',
  setStyle(id, quiet = false) {
    this.style = id; this.air.setKind(STYLES[id].ambience); this.plan.reset(); this.history = []; this.real = false;
    this.words = { ...this.words, tone: 'clean' };
    this.backdrop.show(`${id}-calm`, quiet ? 0 : 1.5); remember(); renderDetail();
  },
  reset() { this.plan.reset(); this.air.reset(); this.history = []; this.words = { ...this.words, tone: 'clean' }; this.backdrop.show(`${this.style}-calm`, 1); renderDetail(); },
  update(tone, dt, level, playing) {
    const events = this.plan.update(tone, dt, playing);
    if (events.asked) {
      this.words = events.asked.words; this.history.unshift(events.asked); this.history.length = Math.min(this.history.length, 8);
      if (real.on) this.paint(events.asked);
      renderDetail();
    }
    if (events.arrived) {
      // The picture itself is large; once it is on the paper only the fact of it is kept.
      const image = events.arrived.image; events.arrived.image = Boolean(image);
      this.backdrop.show(image || `${this.style}-${events.arrived.bucket}`, 2.5); this.real = Boolean(image); renderDetail();
    }
    this.air.update(tone, dt, level); this.backdrop.update(dt);
  },
  // With real pictures on, a request the plan asks for goes to the image model. The plan waits
  // for it however long it takes, and asks for the next only after this one has landed.
  async paint(ticket) {
    ticket.real = true; ticket.sent = performance.now();
    try {
      const image = await sendReal({ kind: 'style', style: this.style, profile: ticket.words });
      // Cleared, restyled or switched off while it was being painted: the picture is not shown.
      if (this.plan.pending !== ticket) return;
      ticket.image = image; ticket.took = (performance.now() - ticket.sent) / 1000; ticket.ready = this.plan.time;
      // The gap before the next request starts now, so each picture is seen for a few seconds.
      this.plan.since = 0;
    } catch (error) { if (this.plan.pending === ticket) this.plan.pending = null; realFailed(error); }
  },
  realNote() { return `On. While you play, each repaint is one real picture, about ${dollars(config.prices.style)}. The first is asked for after five seconds of playing, or press “Paint this now”.`; },
  // One picture from the words on screen, without waiting for the plan.
  async paintNow() {
    this.painting = true; renderDetail();
    try {
      const style = this.style, image = await sendReal({ kind: 'style', style, profile: this.words });
      if (real.on && style === this.style) { await this.backdrop.show(image, 2.5); this.real = true; clearError(); }
    } catch (error) { realFailed(error); }
    this.painting = false; renderDetail();
  },
  draw(c) { this.backdrop.draw(c, intensity * .12); if (this.weather) this.air.draw(c); },
  touched() { return this.plan.count > 0; },
  note() {
    const plan = this.plan;
    if (plan.pending?.real) return `Picture ${plan.count} is being painted by ${config.model} · ${((performance.now() - plan.pending.sent) / 1000).toFixed(0)}s so far`;
    if (this.real) return `Painted by ${config.model}${plan.last?.took ? ` in ${plan.last.took.toFixed(0)}s` : ''}`;
    if (real.on) return `${STYLES[this.style].label} · real pictures on · the first is asked for after 5s of playing`;
    if (plan.busy) return `Picture ${plan.count} being “painted” · ${Math.max(0, plan.pending.ready - plan.time).toFixed(0)}s`;
    return plan.count ? `Stand-in picture ${plan.count} · ${plan.last?.bucket || 'calm'} · about ${dollars(plan.count * config.prices.style)} if real` : `${STYLES[this.style].label} · stand-in picture · first repaint after 5s of playing`;
  },
  async match(query) {
    query = query.trim(); this.query = query;
    if (query.length < 2) { showError('Type an artist or a song first.'); return; }
    this.looking = true; renderDetail();
    try {
      const response = await fetch('/api/lab/artist?q=' + encodeURIComponent(query));
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'The music lookup failed.');
      this.lookup = result; clearError();
      if (result.artwork) coverPalette(result.artwork).then(found => { if (found) { palettes.cover = found; renderDetail(); } });
      if (result.suggestion?.style) this.setStyle(result.suggestion.style);
    } catch (error) { showError(error.message); }
    this.looking = false; renderDetail();
  },
  controls() {
    const input = el('input', { id: 'artist-query', type: 'text', maxlength: '80', autocomplete: 'off', spellcheck: 'false', placeholder: 'e.g. Chezile, or Beanie', 'aria-label': 'Artist or song', value: this.query });
    const go = el('button', { type: 'submit', text: this.looking ? 'Looking…' : 'Match a style' });
    input.disabled = go.disabled = this.looking;
    return [
      choice('Style', 'style-choice', Object.entries(STYLES).map(([id, style]) => [id, style.label]), this.style, id => this.setStyle(id)),
      el('form', { class: 'lab-choice', onsubmit: event => { event.preventDefault(); this.match(input.value); } }, el('label', { for: 'artist-query', text: 'or' }), input, go),
      real.on ? null : choice('Pretend wait', 'latency-choice', [['0', 'None'], ['4', '4 seconds'], ['10', '10 seconds'], ['25', '25 seconds']], String(this.latency), value => { this.latency = Number(value); this.plan.latency = this.latency; }),
      el('label', { class: 'check' }, (() => { const tick = el('input', { type: 'checkbox', onchange: event => { this.weather = event.target.checked; } }); tick.checked = this.weather; return tick; })(), `Live ${STYLES[this.style].ambience} in front`),
      realButton(this, `Paint this now · about ${dollars(config.prices.style)}`, () => this.paintNow()),
    ];
  },
  panel() {
    const found = this.lookup, style = STYLES[this.style];
    return el('div', { class: 'lab-columns' },
      box(real.on ? 'WHAT IS SENT' : 'WHAT WOULD BE SENT', el('div', { class: 'chips' }, el('span', {}, el('b', { text: 'style ' }), style.label), ...Object.entries(this.words).map(([key, word]) => el('span', {}, el('b', { text: key + ' ' }), word))),
        el('pre', { class: 'sent', text: stylePrompt(this.style, this.words) }),
        el('p', { class: 'lab-note', text: real.on ? `Real pictures are on: while you play, each repaint is one request at about ${dollars(config.prices.style)}, and the next is asked for only after the last has landed. Only the style’s name and the five words leave the browser.` : 'Only the style’s name and the five words would leave the browser. The server builds this text from fixed phrases, as it does for Painted sky.' })),
      el('div', { class: 'lab-box' }, el('h4', { text: 'FROM AN ARTIST OR SONG' }),
        found ? el('div', { class: 'lookup-result' }, found.artwork ? el('img', { src: found.artwork, alt: '' }) : null,
          el('div', {}, el('b', { text: found.track ? `${found.name} — “${found.track}”` : found.name }), el('br'), `${found.genres.join(', ') || 'no genres listed'} · via ${found.source}`, el('br'),
            found.suggestion?.style ? `→ ${STYLES[found.suggestion.style].label}, matched on “${found.suggestion.because}”` : '→ no style matched these genres, so the style was left alone'))
          : el('p', { text: `Type an artist or a song and the genre picks the style. The lookup is ${config.lookup === 'spotify' ? 'Spotify, then iTunes for anything it leaves blank' : 'the iTunes Search API, which needs no key'}. Only what you type is sent.` }),
        found?.artwork && palettes.cover ? el('p', { text: 'The cover’s colours were added as a palette in the Fractals experiment.' }) : null,
        el('h4', { text: 'PICTURES ASKED FOR', style: 'margin-top:14px' }),
        this.history.length ? el('ul', { class: 'log' }, ...this.history.map(item => el('li', {}, el('b', { text: `#${item.number} ` }), `${item.words.tone}, ${item.words.loudness}, ${item.words.pace}, ${item.words.motion}, ${item.words.register} → ${item.image ? `painted in ${item.took.toFixed(0)}s` : item.real ? 'sent to the model' : item.bucket + ' stand-in'}`)))
          : el('p', { text: 'None yet. The first is asked for after about five seconds of playing.' })));
  },
};

// ── Experiment 3: a still picture that things pop into ────────────────────────
const popins = {
  id: 'popins', number: '03', name: 'Scene + pop-ins', tagline: 'A still picture, small things arriving', hint: 'Play a note. Fill the scene.',
  card: 'url(/lab/assets/anime-meadow.jpg)',
  place: 'castle', backdrop: new Backdrop(), pop: new PopIns(), lastKind: null, shownLog: 0, latency: 5, sprites: new Map(), packing: null, sending: false,
  describe: 'The backdrop is one still picture that never changes. Playing brings small things into it: petals and butterflies for gentle playing, birds and clouds as it builds, lanterns and falling stars when it is loud, flames and crows when it is heavy. The sprites here are simple drawn stand-ins. Switch between a prepared pack and painting each one live to feel the difference: live requests are served one at a time, so they trail behind the playing.',
  setPlace(id) { this.place = id; this.pop.configure({ tiers: SCENES[id].tiers }); this.pop.reset(); this.lastKind = null; this.backdrop.show(SCENES[id].image, 1.2); remember(); renderDetail(); },
  reset() { this.pop.reset(); this.lastKind = null; renderDetail(); },
  update(tone, dt, level) {
    this.pop.update(tone, dt, level); this.backdrop.update(dt);
    if (real.on && this.pop.mode === 'live') this.feed();
    const latest = this.pop.log.at(-1);
    if (latest && latest.kind !== this.lastKind) { this.lastKind = latest.kind; renderDetail(); }
  },
  realNote() {
    const missing = this.missing().length;
    return this.pop.mode === 'live' ? `On. Every pop-in is its own real picture, one at a time, about ${dollars(config.prices.asset)} each. Play and they arrive as they are painted.`
      : missing ? `On. Press “Paint this pack” to have this scene’s ${missing} sprites painted, about ${dollars(missing * config.prices.asset)}, then play.` : 'On. This scene’s sprites have been painted. Play and they pop in.';
  },
  // Real pictures, prepared pack: the sprites this scene uses, painted once and kept for the page.
  key(kind) { return `${SCENES[this.place].style}:${kind}`; },
  missing() { return [...new Set(this.pop.tiers.flat())].filter(kind => !this.sprites.has(this.key(kind))); },
  async paintPack() {
    const style = SCENES[this.place].style, kinds = this.missing();
    this.packing = { done: 0, total: kinds.length }; this.painting = true; renderDetail();
    try {
      for (const kind of kinds) {
        const sprite = await toSprite(await sendReal({ kind: 'asset', style, asset: kind }));
        this.sprites.set(`${style}:${kind}`, sprite);
        if (!this.packing) break;
        this.packing.done++; renderDetail();
      }
      clearError();
    } catch (error) { realFailed(error); }
    this.packing = null; this.painting = false; renderDetail();
  },
  // Real pictures, painted live: every pop-in is its own request, sent one at a time. It appears
  // when its picture comes back, however long after its note that is.
  feed() {
    if (this.sending) return;
    const pop = this.pop, next = pop.waiting.find(request => !request.sent);
    if (!next) return;
    next.sent = true; this.sending = true;
    sendReal({ kind: 'asset', style: SCENES[this.place].style, asset: next.kind }).then(toSprite)
      .then(sprite => { next.image = sprite; next.ready = pop.time; })
      .catch(error => { pop.waiting = pop.waiting.filter(request => request !== next); realFailed(error); })
      .finally(() => { this.sending = false; });
  },
  draw(c) { this.backdrop.draw(c, intensity * .1); drawPopIns(c, this.pop, wind, real.on ? item => item.image || this.sprites.get(this.key(item.kind)) : null); },
  touched() { return this.pop.asked > 0; },
  note() {
    const pop = this.pop, pack = new Set(pop.tiers.flat()).size;
    if (real.on && pop.mode === 'live') return `${pop.arrived} painted and arrived · ${pop.waiting.length} waiting on ${config.model} · ${pop.skipped} skipped`;
    if (real.on) return this.packing ? `Painting the pack · ${this.packing.done} of ${this.packing.total}` : this.missing().length ? `${pack - this.missing().length} of ${pack} sprites are real · the rest are drawn stand-ins` : `All ${pack} sprites in this pack were painted by ${config.model}`;
    return pop.mode === 'live' ? `${pop.arrived} arrived · ${pop.waiting.length} being “painted” · ${pop.skipped} skipped` : pop.asked ? `${pop.arrived} popped in from a pack of ${pack}` : `${SCENES[this.place].label} · stand-in backdrop`;
  },
  controls() {
    const pop = this.pop, missing = this.missing().length;
    return [
      choice('Scene', 'scene-choice', Object.entries(SCENES).map(([id, scene]) => [id, scene.label]), this.place, id => this.setPlace(id)),
      choice('Sprites come from', 'source-choice', [['pack', 'A prepared pack · instant'], ['live', 'Painted live · one at a time']], pop.mode, mode => { pop.configure({ mode }); pop.reset(); renderDetail(); }),
      pop.mode === 'live' && !real.on ? choice('Each takes about', 'sprite-latency', [['2', '2 seconds'], ['5', '5 seconds'], ['10', '10 seconds'], ['20', '20 seconds']], String(this.latency), value => { this.latency = Number(value); pop.configure({ latency: this.latency }); }) : null,
      pop.mode === 'pack' && (missing || this.packing) ? realButton(this, `Paint this pack · ${missing} sprites · about ${dollars(missing * config.prices.asset)}`, () => this.paintPack()) : null,
    ];
  },
  panel() {
    const pop = this.pop, scene = SCENES[this.place], kind = this.lastKind;
    this.statsNode = el('div', { class: 'stats' });
    this.costNode = el('p', {});
    this.tick();
    return el('div', { class: 'lab-columns' },
      box('WHAT WOULD BE SENT FOR ONE SPRITE', kind ? el('div', { class: 'chips' }, el('span', {}, el('b', { text: 'thing ' }), kind), el('span', {}, el('b', { text: 'look ' }), STYLES[scene.style].label)) : null,
        el('pre', { class: 'sent', text: kind ? assetPrompt(scene.style, kind) : 'Play a few notes and the prompt for the latest sprite shows here.' }),
        el('p', { class: 'lab-note', text: 'Each sprite would be a square picture with a transparent background. The image guide lists transparent backgrounds as a preview feature for this model, so that needs checking with one real request.' })),
      box(pop.mode === 'live' ? 'PAINTED LIVE' : 'FROM A PREPARED PACK', this.statsNode, this.costNode,
        el('p', { class: 'lab-note', text: 'By intensity: ' + scene.tiers.map((tier, i) => `${['gentle', 'building', 'loud', 'heavy'][i]} → ${tier.join(', ')}`).join(' · ') })));
  },
  tick() {
    const pop = this.pop;
    if (!this.statsNode) return;
    this.statsNode.replaceChildren(stat(pop.asked, 'ASKED FOR'), stat(pop.arrived, 'ARRIVED'), ...(pop.mode === 'live' ? [stat(pop.waiting.length, 'WAITING'), stat(pop.skipped, 'SKIPPED')] : [stat(pop.kinds.size, 'KINDS USED')]));
    const late = pop.items.length ? pop.items.reduce((sum, item) => sum + item.late, 0) / pop.items.length : 0;
    const pack = new Set(pop.tiers.flat()).size;
    this.costNode.textContent = real.on && pop.mode === 'live'
      ? `Real pictures are on: every pop-in is its own request at about ${dollars(config.prices.asset)}, sent one at a time. Sprites on screen arrived ${late.toFixed(1)}s after their note on average.`
      : real.on ? `Real pictures are on: ${pack - this.missing().length} of this scene’s ${pack} sprites have been painted. “Paint this pack” sends one request for each that is missing, about ${dollars(config.prices.asset)} each; after that every pop-in is free and lands on the note.`
      : pop.mode === 'live'
      ? `About ${dollars(pop.cost)} so far if each were real, and it keeps growing. Sprites on screen arrived ${late.toFixed(1)}s after their note on average.`
      : `A pack for this scene is ${new Set(pop.tiers.flat()).size} sprites, about ${dollars(pop.packCost)} once. After that every pop-in is free and lands on the note.`;
  },
};

// ── Experiment 4: no prompt, only data ────────────────────────────────────────
const raw = {
  id: 'raw', number: '04', name: 'Data, no prompt', tagline: 'Send the numbers and see what comes back', hint: 'Play a note. Send the numbers.',
  card: 'linear-gradient(135deg,#17427a,#1f78a8 40%,#0a0e19)',
  variant: 'numbers', auto: true, window: new DataWindow(12), backdrop: new Backdrop(), captured: null, target: null, shown: null, since: 0, captures: 0,
  describe: 'No scene and no style: the prompt is nothing but measurements of the last twelve seconds of playing. What an image model makes of that can only be seen by sending it, which this lab does not do unless paid pictures are switched on. Until then the stage shows a local stand-in, a Julia set chosen by the same numbers, so that different playing still gives a different picture.',
  reset() { this.window.reset(); this.captured = null; this.target = null; this.shown = null; this.since = 0; this.captures = 0; this.real = false; this.backdrop.show('', 0); renderDetail(); },
  capture() {
    this.captured = cleanData(this.window.summary()); this.target = portraitFromData(this.captured); this.shown ||= { ...this.target, c: [...this.target.c] };
    this.since = 0; this.captures++;
    // With real pictures on, each capture is sent unless one is still being painted, and the
    // last painted picture stays up until the next one lands.
    if (real.on) { if (!this.painting) this.send(); }
    else { this.real = false; this.backdrop.show('', .8); }
    renderDetail();
  },
  realNote() { return `On. Each capture of numbers is sent as it is taken, about ${dollars(config.prices.data)} each. Play for a few seconds, or press “Capture now”.`; },
  async send() {
    const data = this.captured || cleanData(this.window.summary()), number = this.captures, sent = performance.now();
    this.painting = true; renderDetail();
    try {
      const image = await sendReal({ kind: 'data', data, variant: this.variant });
      // Switched off while it was being painted: the picture is not shown.
      if (real.on) { await this.backdrop.show(image, 2.5); this.real = true; this.painted = { number, took: (performance.now() - sent) / 1000 }; clearError(); }
    } catch (error) { realFailed(error); }
    this.painting = false; renderDetail();
  },
  update(tone, dt, level, playing) {
    this.window.update(tone, dt); this.since += dt; this.backdrop.update(dt);
    if (this.auto && playing && this.since >= 6 && this.window.notes.length >= 3) this.capture();
    if (this.target) {
      // The portrait eases to the newest capture, so one picture turns into the next.
      for (const key of ['zoom', 'fold', 'turn', 'glow', 'hue']) this.shown[key] = smooth(this.shown[key], this.target[key], dt, .8);
      for (const i of [0, 1]) this.shown.c[i] = smooth(this.shown.c[i], this.target.c[i], dt, .8);
    }
  },
  draw(c) { if (this.shown) julia.draw(c, this.shown, palette()); if (this.real) this.backdrop.draw(c); },
  touched() { return Boolean(this.captured); },
  note() { return this.painting ? `Capture ${this.captures} is with ${config.model} · numbers only` : this.real ? `Painted by ${config.model} from the numbers of capture ${this.painted?.number} alone, in ${this.painted?.took.toFixed(0)}s` : this.captured ? `Capture ${this.captures} · local stand-in, not what a model would return` : 'Play for a few seconds and the first capture is taken'; },
  controls() {
    return [
      choice('Layout', 'variant-choice', Object.entries(DATA_VARIANTS).map(([id, variant]) => [id, variant.label]), this.variant, id => { this.variant = id; remember(); renderDetail(); }),
      el('label', { class: 'check' }, (() => { const tick = el('input', { type: 'checkbox', onchange: event => { this.auto = event.target.checked; } }); tick.checked = this.auto; return tick; })(), 'Capture every 6 seconds'),
      el('button', { type: 'button', text: 'Capture now', onclick: () => this.capture() }),
      realButton(this, `Send the last capture now · about ${dollars(config.prices.data)}`, () => this.send()),
    ];
  },
  panel() {
    this.liveNode = el('pre', { class: 'sent' }); this.sizeNode = el('p', { class: 'lab-note' });
    this.tick();
    return el('div', { class: 'lab-columns' },
      box('THE WHOLE PROMPT, LIVE', this.liveNode, this.sizeNode),
      box('LAST CAPTURE', el('pre', { class: 'sent', text: this.captured ? dataPrompt(this.captured, this.variant) : 'Nothing captured yet.' }),
        el('p', { class: 'lab-note', text: real.on ? `Real pictures are on: each capture is sent as it is taken, at about ${dollars(config.prices.data)}, unless the one before is still being painted.` : `${howToPaint()}${config.paid ? ' Each capture is then one low-quality picture.' : ''}` })));
  },
  tick() {
    if (!this.liveNode) return;
    const text = dataPrompt(this.window.summary(), this.variant);
    this.liveNode.textContent = text;
    this.sizeNode.textContent = `${text.length} characters. Numbers only: the server rebuilds this from the values it is given, so no free text can ride along.`;
  },
};

const experiments = [fractals, styles, popins, raw];
let active = fractals;
function remember() {
  try { localStorage.setItem('formant-lab', JSON.stringify({ experiment: active.id, form: fractals.form, style: styles.style, place: popins.place, variant: raw.variant })); } catch { /* Not remembered. */ }
}
function selectExperiment(id) {
  active = experiments.find(item => item.id === id) || fractals;
  remember(); renderGrid(); renderDetail(); updateControls();
}
function renderGrid() {
  $('experiment-grid').replaceChildren(...experiments.map(item => {
    const card = el('button', { class: 'mode-card experiment', 'aria-pressed': String(item === active), onclick: () => selectExperiment(item.id) },
      el('span', { class: 'number', text: item.number }), el('div', {}, el('h3', { text: item.name }), el('p', { text: item.tagline })));
    card.style.backgroundImage = item.card;
    return card;
  }));
}
// A strip above every experiment's panel: whether the image model is in use here, and the one
// thing to press next. The side panel has the same controls; this puts them where the eye is.
function realBar() {
  const uses = active !== fractals, button = (text, onclick) => el('button', { type: 'button', text, onclick });
  const bar = (text, action) => el('div', { class: 'real-bar' + (uses && real.on ? ' on' : '') }, el('b', { text: 'IMAGE MODEL' }), el('span', { text }), action);
  if (!uses) return bar('This experiment draws everything in your browser and never uses the image model. Experiments 02, 03 and 04 do.', button('Go to Style prompts', () => selectExperiment('styles')));
  if (!config.paid) return bar(howToPaint(), null);
  if (config.invite && !invite.unlocked) return bar('Real pictures are available here with an invite code: the same one as Painted sky in the studio.', button('Enter invite code', () => { const input = $('invite-code'); input.scrollIntoView({ block: 'center' }); input.focus({ preventScroll: true }); }));
  if (!real.on) return bar('Off. This experiment is showing stand-ins.', button('Turn on real pictures', () => { clearError(); setReal(true); }));
  return bar(active.realNote(), button('Turn off', () => setReal(false)));
}
function renderDetail() {
  // Rebuilding the panel must not throw away what is being typed.
  const typing = document.activeElement?.id === 'artist-query' ? document.activeElement.value : null;
  $('experiment-detail').replaceChildren(
    el('div', { class: 'detail-head' }, el('div', {}, el('h3', { text: active.name }), el('p', { text: active.describe })), el('div', { class: 'detail-actions' }, ...active.controls().filter(Boolean))),
    realBar(), active.panel());
  if (typing !== null) { const input = $('artist-query'); input.value = typing; input.focus(); }
}

// A palette from a record cover: five colours from dark to light, so the fractals can wear them.
async function coverPalette(url) {
  try {
    const image = new Image(); image.crossOrigin = 'anonymous'; image.src = url; await image.decode();
    const canvas = el('canvas', { width: '24', height: '24' }), c = canvas.getContext('2d', { willReadFrequently: true });
    c.drawImage(image, 0, 0, 24, 24);
    const data = c.getImageData(0, 0, 24, 24).data, pixels = [];
    for (let i = 0; i < data.length; i += 4) pixels.push([data[i], data[i + 1], data[i + 2]]);
    pixels.sort((a, b) => (a[0] * .3 + a[1] * .59 + a[2] * .11) - (b[0] * .3 + b[1] * .59 + b[2] * .11));
    const colors = [0, 1, 2, 3, 4].map(band => {
      const part = pixels.slice(Math.floor(pixels.length * (.08 + band * .18)), Math.floor(pixels.length * (.08 + (band + 1) * .18)));
      const mean = [0, 1, 2].map(channel => part.reduce((sum, pixel) => sum + pixel[channel], 0) / part.length), grey = (mean[0] + mean[1] + mean[2]) / 3;
      // Covers are often muted; push each colour away from grey and lift the dark end off black.
      return mean.map(value => Math.round(clamp((grey + (value - grey) * 1.5) / 255 * .85 + .12 + band * .02) * 255));
    });
    return { name: 'Cover art', colors, hex: colors.map(color => '#' + color.map(value => value.toString(16).padStart(2, '0')).join('')) };
  } catch { return null; }
}

// ── Stage ─────────────────────────────────────────────────────────────────────
const stage = $('stage');
const expanded = () => Boolean(document.fullscreenElement) || stage.classList.contains('theater');
function updateControls() {
  const micActive = source === 'mic', demoActive = source === 'demo';
  $('mic-button').textContent = starting ? 'Connecting…' : micActive ? 'Stop microphone' : 'Start microphone';
  $('mic-button').classList.toggle('active', micActive); $('mic-button').disabled = starting;
  $('demo-button').textContent = demoActive ? 'Stop demo' : `Watch the demo · ${DEMO_SECONDS}s`; $('demo-button').disabled = starting;
  $('demo-progress').hidden = !demoActive;
  $('stage-label').textContent = `LAB ${active.number} · ${active.name.toUpperCase()}${active === fractals ? ' · ' + FORMS[fractals.form].label.toUpperCase() : ''}`;
  $('stage-hint').textContent = active.hint;
  stage.classList.toggle('scenic', active !== fractals);
  $('fullscreen-button').textContent = expanded() ? 'Exit fullscreen' : 'Fullscreen';
}
async function savePicture() {
  const blob = await painter.snapshot();
  if (!blob) { showError('The picture could not be saved as an image.'); return; }
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: `formant-lab-${active.id}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (stage.classList.contains('theater')) stage.classList.remove('theater');
  else { try { await stage.requestFullscreen(); } catch { stage.classList.add('theater'); } }
  painter.resize(); updateControls();
}
$('mic-button').addEventListener('click', toggleMic); $('demo-button').addEventListener('click', toggleDemo);
$('clear-button').addEventListener('click', () => { active.reset(); measure.reset(); });
$('save-button').addEventListener('click', savePicture);
$('hide-button').addEventListener('click', () => stage.classList.toggle('controls-hidden')); $('show-button').addEventListener('click', () => stage.classList.toggle('controls-hidden'));
$('fullscreen-button').addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => { painter.resize(); updateControls(); });
for (const name of ['level', 'grit', 'wobble']) $(`key-${name}`).addEventListener('input', event => { keys[name] = Number(event.target.value); $(`key-${name}-value`).textContent = keys[name].toFixed(2); });
// The letter keys play notes, so the lab has no single-letter shortcuts of its own.
const typingIn = target => target.matches?.('input[type=text],textarea,select');
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && stage.classList.contains('theater')) { stage.classList.remove('theater'); painter.resize(); updateControls(); return; }
  if (typingIn(event.target) || event.metaKey || event.ctrlKey || event.altKey || source !== 'idle') return;
  if (keys.press(event.key.toLowerCase())) event.preventDefault();
});
document.addEventListener('keyup', event => keys.release(event.key.toLowerCase()));
window.addEventListener('blur', () => keys.reset());

// ── Start-up ──────────────────────────────────────────────────────────────────
painter.scene = { draw: (c, effects) => active.draw(c, effects) };
try {
  const saved = JSON.parse(localStorage.getItem('formant-lab')) || {};
  if (Object.hasOwn(FORMS, saved.form)) { fractals.form = saved.form; fractals.scene = FORMS[saved.form].make(); }
  if (Object.hasOwn(STYLES, saved.style)) styles.style = saved.style;
  if (Object.hasOwn(SCENES, saved.place)) popins.place = saved.place;
  if (Object.hasOwn(DATA_VARIANTS, saved.variant)) raw.variant = saved.variant;
  active = experiments.find(item => item.id === saved.experiment) || fractals;
} catch { /* Start from the first experiment. */ }
styles.air.setKind(STYLES[styles.style].ambience); styles.backdrop.show(`${styles.style}-calm`, 0);
popins.pop.configure({ tiers: SCENES[popins.place].tiers }); popins.backdrop.show(SCENES[popins.place].image, 0);
renderGrid(); renderDetail(); updateControls();
$('footer-status').textContent = standing();
$('real-switch').addEventListener('change', event => { clearError(); setReal(event.target.checked); });
$('invite-form').addEventListener('submit', event => { event.preventDefault(); checkInvite($('invite-code').value); });
$('invite-remove').addEventListener('click', () => { forgetInvite(); renderDetail(); });
showAccount();
fetch('/api/lab/config').then(response => response.ok ? response.json() : null).then(found => {
  if (!found) return;
  config = { ...config, ...found }; popins.pop.configure({ price: Number(found.prices?.asset) || .006 });
  showAccount(); renderDetail();
  // A code remembered from an earlier visit, here or in the studio, is checked again quietly.
  if (config.paid && config.invite && invite.code) checkInvite(invite.code, true);
}).catch(() => { /* Without the server the lab still runs on its stand-ins. */ });

// ── Frame loop ────────────────────────────────────────────────────────────────
const setBar = (id, value) => { $(id).firstElementChild.style.width = `${Math.round(clamp(value) * 100)}%`; };
const ENGINE = { agents: [], sparks: [] };
let last = performance.now(), lastUI = 0, shownNote = '—', noteTime = 0;
// One step of listening and updating, with no drawing, so time can also be run forward by hand.
function step(dt) {
  let tone = idleTone(), features = null;
  if (source === 'mic') {
    features = mic.read(1);
    const pitch = features.audible && mic.context ? detectPitch(mic.samples, mic.context.sampleRate) : { hz: 0, clarity: 0 };
    tone = tracker.update(features, pitch, dt, mic.response.noiseFloor * 2, Boolean(mic.response.toneLearning.profile));
    if (ambient) {
      // As in the studio, the first moments measure the room so its hum is not taken for notes.
      ambient.elapsed += dt; if (features.rms > 0) ambient.samples.push(features.rms);
      tone = idleTone();
      if (ambient.elapsed >= 1.5) {
        const sorted = ambient.samples.sort((a, b) => a - b);
        if (sorted.length) mic.response.adoptNoiseFloor(sorted[Math.floor((sorted.length - 1) * .2)] * 1.5);
        ambient = null; tracker.reset();
      }
    }
  } else if (source === 'demo') {
    tone = demo.update(dt);
    if (demo.done) { if ($('demo-loop').checked) demo = new DemoPerformance(); else { source = 'idle'; demo = null; updateControls(); } }
  } else tone = keys.update(dt);
  const playing = source !== 'idle' || keys.active;
  intensity = measure.update(tone, dt);
  wind = smooth(wind, tone.audible ? tone.sway * .6 + tone.wobble * .4 : 0, dt, .5);
  active.update(tone, dt, intensity, playing);
  return { tone, features, playing };
}
// For trying things out from the console: formantLab.skip(20) plays the demo or held keys
// forward 20 seconds at once. A page in a background tab runs slowly, and this does not wait for it.
window.formantLab = { skip(seconds = 5) { for (let i = 0; i < Math.round(seconds * 60); i++) step(1 / 60); return active.note(); } };
function frame(now) {
  const dt = Math.min((now - last) / 1000, .1); last = now;
  const { tone, features, playing } = step(dt);
  painter.render(ENGINE, dt, null);

  if (now - lastUI > 80) {
    lastUI = now;
    setBar('level-meter', tone.level); $('level-meter').setAttribute('aria-valuenow', String(Math.round(tone.level * 100)));
    $('level-value').textContent = source !== 'mic' ? '— dB' : features?.rms > .0001 ? `${Math.round(20 * Math.log10(features.rms))} dB` : '−∞ dB';
    setBar('intensity-meter', intensity); setBar('grit-meter', tone.grit); setBar('wobble-meter', tone.wobble);
    if (tone.hz > 0) { shownNote = noteName(tone.hz); noteTime = now; } else if (now - noteTime > 700) shownNote = '—';
    $('note-value').textContent = shownNote;
    const word = !tone.audible ? 'Waiting for a note' : tone.grit > .6 ? 'Heavy' : tone.grit > .3 ? 'Crunchy' : tone.wobble > .4 ? 'Wobbling' : 'Clean';
    $('tone-word').textContent = word;
    $('listening-dot').classList.toggle('active', playing);
    $('listening-status').textContent = starting ? 'Waiting for microphone…' : source === 'mic' ? (ambient ? 'Measuring the room · stay quiet' : tone.audible ? 'Listening · ' + word.toLowerCase() : 'Listening · waiting for sound') : source === 'demo' ? 'Demo is playing' : keys.active ? 'Playing from the keys' : 'Ready when you are';
    $('stage-live').classList.toggle('active', playing);
    $('stage-live-text').textContent = source === 'mic' ? (ambient ? 'MEASURING ROOM · STAY QUIET' : 'LISTENING · ' + (tone.audible ? word.toUpperCase() : 'READY'))
      : source === 'demo' ? `DEMO · ${String(Math.floor(demo?.time || 0)).padStart(2, '0')}/${DEMO_SECONDS}${tone.audible ? ' · ' + word.toUpperCase() : ''}` : keys.active ? 'KEYS · ' + word.toUpperCase() : 'READY';
    const note = active.note();
    $('stage-note').hidden = !note; $('stage-note-text').textContent = note || '';
    $('stage-center').classList.toggle('hidden', playing || active.touched());
    if (demo) $('demo-progress').firstElementChild.style.width = `${demo.time / DEMO_SECONDS * 100}%`;
    active.tick?.();
    $('footer-status').textContent = playing && painter.fps ? `${standing()} · ${painter.fps} fps` : standing();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('pagehide', () => { mic.stop(); });
