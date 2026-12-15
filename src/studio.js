import { Microphone, microphoneError } from './audio.js';
import { Recorder } from './recording.js';
import { ToneSetup } from './tone-setup.js';
import { detectPitch, noteName } from './pitch.js';
import { ToneTracker, idleTone } from './tone-tracker.js';
import { BrushEngine } from './brush.js';
import { Painter, PALETTES, fitToPaper } from './painter.js';
import { DemoPerformance, DEMO_SECONDS } from './demo-performance.js';
import { MuralStore, FREE_MODE, SKY_MODE } from './mural-store.js';
import { SkyScene, SessionProfile } from './sky.js';
import { SkyView } from './sky-view.js';
import { BandPlayer } from './band-audio.js';
import { BandScene } from './band-view.js';
import { STYLES, DEFAULT_SONGS, PARTS, normalizeSong, mergeSongs, parseProgression, bandParts } from './band.js';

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
const mic = new Microphone(), tracker = new ToneTracker(), brush = new BrushEngine(), store = new MuralStore();
const painter = new Painter($('paint-canvas'));
const sky = new SkyScene(), skyView = new SkyView(sky), profile = new SessionProfile();
const band = new BandPlayer(), bandScene = new BandScene();
painter.band = bandScene; skyView.band = bandScene;
const urls = new Map();
let source = 'idle', sensitivity = 1, brushSize = 1, ready = false, starting = false, demo = null, recording = null;
let ambient = null;
// Generated pictures of how a living-sky session is being played. They cost money, so `plan`
// is only ever set by the player choosing it:
//  · once: one picture, painted in the background and held back until the playing stops
//  · live: a new picture every few seconds of playing, each shown as soon as it arrives,
//          until LIVE.cap pictures have been asked for
// Either way the plan switches itself off when its pictures are spent or a request fails.
const LIVE = { first: 5, gap: 5, cap: 60 };
const keepsake = { available: false, prices: { low: 0, medium: 0 }, model: '', plan: 'off', busy: false, waiting: null, shown: false, count: 0, since: 0 };
// On a shared copy the server only paints for an invite code. The code is kept in this browser
// so it is typed once, and it rides along on each paid request.
const INVITE_HEADER = 'X-Formant-Invite', INVITE_KEY = 'formant.invite';
const invite = { needed: false, code: '', unlocked: false, checking: false, left: null, draft: '' };
try { invite.code = localStorage.getItem(INVITE_KEY) || ''; } catch { /* Storage is off: the code is asked for each visit. */ }
let modes = [], mode = null, muralIndex = 0, loadToken = 0, completedAt = 0, advancing = false, deleteArmed = false;
const toneSetup = new ToneSetup(mic, () => ({ source, ready, starting, recording: Boolean(recording?.active), generating: false }), startMic, updateControls);

function showError(message) { $('input-error').textContent = message; $('input-error').hidden = false; }
function clearError() { $('input-error').hidden = true; }

// ── Audio sources ─────────────────────────────────────────────────────────────
async function startMic() {
  if (starting || !ready) return;
  if (source === 'mic') { if (recording?.active) recording.stop(); source = 'idle'; updateControls(); await mic.stop(); return; }
  if (recording?.active) { showError('Stop your recording before changing the audio source.'); return; }
  starting = true; clearError(); updateControls();
  try {
    if (await mic.start()) {
      source = 'mic'; demo = null; tracker.reset(); brush.reset(); profile.reset(); ambient = { elapsed: 0, samples: [] };
      mic.stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (source !== 'mic') return;
        source = 'idle'; recording?.stop(); mic.stop();
        showError('Your microphone disconnected. Reconnect it and start the microphone again.'); updateControls();
      }, { once: true });
    }
  } catch (error) { showError(microphoneError(error)); }
  finally { starting = false; updateControls(); }
}
async function toggleDemo() {
  if (!ready || starting) return;
  if (mic.response.toneLearning.capture) { showError('Finish or close tone setup before changing the audio source.'); return; }
  if (recording?.active) { showError('Stop your recording before changing the audio source.'); return; }
  if (source === 'demo') { source = 'idle'; demo = null; }
  else { await mic.stop(); source = 'demo'; demo = new DemoPerformance(); brush.reset(); profile.reset(); clearError(); }
  updateControls();
}

// ── Play along ────────────────────────────────────────────────────────────────
// A song is a tempo, a style and its chords; the band plays every part except yours.
// Songs and these choices are kept in this browser.
const SONGS_KEY = 'formant.songs', BAND_KEY = 'formant.band';
const play = { songs: [], removed: [], songId: '', you: 'guitar', listen: 'headphones', starting: false, editing: null, deleteArmed: false };
const currentSong = () => play.songs.find(song => song.id === play.songId) || play.songs[0];
function loadBand() {
  let songs = null, settings = {};
  try { songs = JSON.parse(localStorage.getItem(SONGS_KEY)); settings = JSON.parse(localStorage.getItem(BAND_KEY)) || {}; } catch { /* Start from the examples. */ }
  play.removed = Array.isArray(settings.removed) ? settings.removed.filter(id => typeof id === 'string') : [];
  play.songs = mergeSongs(songs, play.removed);
  play.songId = play.songs.some(song => song.id === settings.song) ? settings.song : play.songs[0].id;
  if (PARTS.includes(settings.you)) play.you = settings.you;
  if (settings.listen === 'speakers') play.listen = 'speakers';
  if (Number.isFinite(settings.volume)) band.volume = Math.min(1, Math.max(0, settings.volume));
  mic.cancelEcho = play.listen === 'speakers';
  $('band-volume').value = String(band.volume);
}
function saveBand() {
  try {
    localStorage.setItem(SONGS_KEY, JSON.stringify(play.songs));
    localStorage.setItem(BAND_KEY, JSON.stringify({ song: play.songId, you: play.you, listen: play.listen, volume: band.volume, removed: play.removed }));
  } catch { /* The choices last for this visit only. */ }
}
function describeSong(song) {
  const { chords, unknown } = parseProgression(song.chords);
  const length = { 2: 'half a bar', 4: 'a bar', 8: 'two bars' }[song.beatsPerChord];
  const harmony = chords.length ? `${chords.map(chord => chord.name).join(' ')} · ${length} each` : 'no chords, so drums only';
  return `${STYLES[song.style].name} · ${song.bpm} BPM · ${harmony}${song.drumsOnly && chords.length ? ' · band plays drums only' : ''}${unknown.length ? ` · skipped ${unknown.join(', ')}` : ''}`;
}
function renderBand() {
  const song = currentSong();
  // The list is rebuilt only when it changes, so an open menu is not closed under the pointer.
  const options = JSON.stringify(play.songs.map(item => [item.id, item.name]));
  if ($('band-song').dataset.options !== options) { $('band-song').replaceChildren(...play.songs.map(item => el('option', { value: item.id, text: item.name }))); $('band-song').dataset.options = options; }
  $('band-song').value = song.id;
  $('band-summary').textContent = describeSong(song);
  const parts = bandParts(play.you, song.drumsOnly);
  $('band-lineup').textContent = parts.length ? `band: ${parts.join(' · ')}` : 'band: count-in only';
  for (const button of document.querySelectorAll('[data-you]')) button.setAttribute('aria-pressed', String(button.dataset.you === play.you));
  for (const button of document.querySelectorAll('[data-listen]')) button.setAttribute('aria-pressed', String(button.dataset.listen === play.listen));
  $('band-listen-note').textContent = play.listen === 'speakers'
    ? 'Chrome is asked to take the band back out of the microphone. That also smooths your own sound a little, and it has not been tried with an amp yet: if the band’s hits paint strokes, use headphones.'
    : 'The microphone only hears your instrument while the band plays in your ears.';
  $('band-button').textContent = play.starting ? 'Starting…' : band.playing ? 'Stop the band' : 'Start the band';
  $('band-button').classList.toggle('active', band.playing); $('band-button').disabled = play.starting || !ready;
  $('band-volume-value').textContent = `${Math.round(band.volume * 100)}%`;
}
async function startBand() {
  if (play.starting || !ready) return;
  play.starting = true; renderBand();
  try { await band.start(currentSong(), play.you); bandScene.reset(); clearError(); }
  catch { showError('The band could not start. Check that this browser can play sound, then try again.'); }
  play.starting = false; renderBand(); updateControls();
}
function stopBand() { band.stop(); bandScene.reset(); renderBand(); updateControls(); }
function toggleBand() { if (band.playing) stopBand(); else startBand(); }
// A change of song or part while the band plays starts it again from the count-in.
function bandChanged() { saveBand(); if (band.playing) startBand(); else renderBand(); }
async function setListen(value) {
  if (value === play.listen) return;
  if (source === 'mic' && recording?.active) { showError('Stop your recording before changing how you hear the band.'); return; }
  play.listen = value; mic.cancelEcho = value === 'speakers'; saveBand(); renderBand();
  // Echo cancellation is chosen when the microphone opens, so an open one is reopened.
  if (source === 'mic') { source = 'idle'; await mic.stop(); await startMic(); }
}
function openSong(song) {
  play.editing = song?.id || null; play.deleteArmed = false;
  const draft = song || normalizeSong({ name: '', style: currentSong().style, bpm: currentSong().bpm, chords: '', beatsPerChord: 4 });
  $('song-heading').textContent = song ? 'Edit this song.' : 'Set up a song.';
  $('song-style').replaceChildren(...Object.entries(STYLES).map(([id, style]) => el('option', { value: id, text: style.name })));
  $('song-name').value = song ? draft.name : ''; $('song-style').value = draft.style; $('song-bpm').value = String(draft.bpm);
  $('song-chords').value = draft.chords; $('song-length').value = String(draft.beatsPerChord); $('song-drums-only').checked = draft.drumsOnly;
  $('song-delete').hidden = !song; $('song-delete').disabled = play.songs.length < 2; $('song-delete').textContent = 'Delete song';
  checkChords(); $('song-dialog').showModal();
}
function checkChords() {
  const { chords, unknown } = parseProgression($('song-chords').value), check = $('song-check');
  check.classList.toggle('bad', unknown.length > 0);
  check.textContent = unknown.length ? `Not recognised, so skipped: ${unknown.join(', ')}` : chords.length ? `${chords.length} chord${chords.length > 1 ? 's' : ''}: ${chords.map(chord => chord.name).join(' · ')}` : 'No chords yet: the band plays drums only.';
}
$('song-chords').addEventListener('input', checkChords);
$('song-form').addEventListener('submit', () => {
  const song = normalizeSong({ id: play.editing || crypto.randomUUID(), name: $('song-name').value, style: $('song-style').value, bpm: $('song-bpm').value, chords: $('song-chords').value, beatsPerChord: $('song-length').value, drumsOnly: $('song-drums-only').checked, edited: DEFAULT_SONGS.some(item => item.id === play.editing) });
  const index = play.songs.findIndex(item => item.id === song.id);
  if (index >= 0) play.songs[index] = song; else play.songs.push(song);
  play.songId = song.id; bandChanged();
});
$('song-delete').addEventListener('click', () => {
  if (play.songs.length < 2) return;
  if (!play.deleteArmed) { play.deleteArmed = true; $('song-delete').textContent = 'Click again to delete'; return; }
  play.songs = play.songs.filter(song => song.id !== play.editing);
  // A deleted built-in song is remembered, so it does not come back on the next visit.
  if (DEFAULT_SONGS.some(song => song.id === play.editing)) play.removed.push(play.editing);
  if (!play.songs.some(song => song.id === play.songId)) play.songId = play.songs[0].id;
  $('song-dialog').close(); bandChanged();
});
$('band-song').addEventListener('change', event => { play.songId = event.target.value; bandChanged(); });
$('band-edit').addEventListener('click', () => openSong(currentSong()));
$('band-new').addEventListener('click', () => openSong(null));
for (const button of document.querySelectorAll('[data-you]')) button.addEventListener('click', () => { if (play.you !== button.dataset.you) { play.you = button.dataset.you; bandChanged(); } });
for (const button of document.querySelectorAll('[data-listen]')) button.addEventListener('click', () => setListen(button.dataset.listen));
$('band-volume').addEventListener('input', event => { band.setVolume(Number(event.target.value)); renderBand(); });
$('band-volume').addEventListener('change', saveBand);
$('band-button').addEventListener('click', toggleBand);
function bandText() {
  const at = band.position();
  if (!at) return '';
  if (at.countIn) return `COUNT-IN · ${at.beat + 1} · FIRST ${at.next?.name || 'BEAT'}`;
  return `BAR ${at.bar + 1} · BEAT ${at.beat + 1}${at.chord ? ` · ${at.chord.name}${at.next && at.next.name !== at.chord.name ? ` → ${at.next.name}` : ''}` : ''}`;
}

// ── Modes and murals ──────────────────────────────────────────────────────────
const murals = () => mode?.images || [];
const scenic = () => mode?.id === SKY_MODE;
const builtIn = item => item.id === FREE_MODE || item.id === SKY_MODE;
function thumbnail(image) {
  if (image.url) return image.url;
  if (!urls.has(image.id)) urls.set(image.id, URL.createObjectURL(image.blob));
  return urls.get(image.id);
}
async function save(target) {
  // Folder murals are read from disk on every load, so only uploaded ones are stored.
  const stored = { ...target, images: target.images.filter(image => !image.folder) };
  delete stored.folder;
  try { await store.put(stored); }
  catch { showError('This change could not be saved in the browser, so it will be gone after a reload.'); }
}
async function showMural(index, immediate = false) {
  const token = ++loadToken, list = murals();
  muralIndex = list.length ? ((index % list.length) + list.length) % list.length : 0;
  brush.reset();
  let image = null;
  if (list.length) {
    try {
      const chosen = list[muralIndex];
      const blob = chosen.blob || await fetch(chosen.url).then(response => { if (!response.ok) throw new Error('missing'); return response.blob(); });
      const bitmap = await createImageBitmap(blob);
      image = fitToPaper(bitmap, bitmap.width, bitmap.height); bitmap.close?.();
    } catch { showError('That image could not be opened. Remove it, or check the file in the murals folder.'); }
    if (token !== loadToken) return;
  }
  painter.setMural(image, immediate);
  renderModes(); updateControls();
}
async function selectMode(id) {
  const next = modes.find(item => item.id === id) || modes[0];
  const keepPainting = !painter.image && painter.pending === undefined && !next.images.length;
  mode = next; deleteArmed = false;
  painter.palette = PALETTES[mode.palette] || PALETTES.meadow;
  painter.scene = scenic() ? skyView : null; brush.reset();
  try { localStorage.setItem('formant-mode', mode.id); } catch { /* The choice simply is not remembered. */ }
  if (keepPainting) { muralIndex = 0; renderModes(); updateControls(); } else await showMural(0);
}
async function addMurals(files) {
  if (!mode || builtIn(mode)) { showError(`${mode?.name || 'This mode'} does not take murals. Pick or create another mode, then add images to it.`); return; }
  const added = [];
  let skipped = 0;
  for (const file of files) {
    if (!file.type.startsWith('image/') || file.size > 30 * 1024 * 1024) { skipped++; continue; }
    try { const bitmap = await createImageBitmap(file); bitmap.close?.(); added.push({ id: crypto.randomUUID(), name: file.name, blob: file }); }
    catch { skipped++; }
  }
  if (skipped) showError(`${skipped} file${skipped > 1 ? 's' : ''} could not be added. Use PNG, JPEG or WebP images under 30 MB.`); else clearError();
  if (!added.length) return;
  const first = !mode.images.length;
  mode.images.push(...added);
  await save(mode);
  if (first) await showMural(0); else { renderModes(); updateControls(); }
}
async function removeMural(id) {
  const index = mode.images.findIndex(image => image.id === id);
  if (index < 0) return;
  URL.revokeObjectURL(urls.get(id)); urls.delete(id);
  mode.images.splice(index, 1);
  await save(mode);
  if (index === muralIndex) await showMural(Math.min(index, mode.images.length - 1));
  else { if (index < muralIndex) muralIndex--; renderModes(); updateControls(); }
}
async function createMode(name, palette) {
  const created = { id: crypto.randomUUID(), name, palette, images: [], order: Date.now() };
  modes.push(created); await save(created); await selectMode(created.id);
}
async function deleteMode() {
  if (!deleteArmed) { deleteArmed = true; renderModes(); return; }
  const removed = mode;
  for (const image of removed.images) { URL.revokeObjectURL(urls.get(image.id)); urls.delete(image.id); }
  modes = modes.filter(item => item !== removed);
  try { await store.remove(removed.id); } catch { showError('This mode could not be removed from the browser.'); }
  await selectMode(FREE_MODE);
}
async function setPalette(name) {
  mode.palette = name; painter.palette = PALETTES[name];
  await save(mode); renderModes();
}

// ── Invite code ───────────────────────────────────────────────────────────────
function forgetInvite() {
  invite.code = ''; invite.unlocked = false; invite.left = null; keepsake.plan = 'off';
  try { localStorage.removeItem(INVITE_KEY); } catch { /* Nothing was stored. */ }
}
// Asks the server whether a code is known. This spends nothing. `quiet` is the check of a
// remembered code at start-up, which should not put an error on screen.
async function checkInvite(code, quiet = false) {
  code = code.trim(); invite.draft = code;
  if (!code) { showError('Type the invite code you were given.'); return; }
  invite.checking = true; renderModes();
  try {
    const response = await fetch('/api/artwork/invite', { method: 'POST', headers: { [INVITE_HEADER]: code } });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) forgetInvite();
    if (!response.ok) throw new Error(result.error || 'The invite code could not be checked. Try again shortly.');
    invite.code = code; invite.unlocked = true; invite.draft = ''; invite.left = Number.isFinite(result.remaining) ? result.remaining : null;
    try { localStorage.setItem(INVITE_KEY, code); } catch { /* It still works for this visit. */ }
    clearError();
  } catch (error) { if (!quiet) showError(error.message); }
  invite.checking = false; renderModes();
}

// ── Keepsake ──────────────────────────────────────────────────────────────────
// Once a session has shown how it is being played, one picture is painted in the background
// from five descriptive words (never audio). It is held back until the playing stops.
async function requestKeepsake() {
  const live = keepsake.plan === 'live', words = profile.describe();
  keepsake.busy = true; keepsake.since = 0; keepsake.count++;
  // A single keepsake spends its one request here. Repainting starts listening afresh for the
  // next picture, and stops by itself after the last one it is allowed.
  if (!live || keepsake.count >= LIVE.cap) keepsake.plan = 'off';
  if (live) profile.reset();
  renderModes();
  try {
    const response = await fetch('/api/artwork/session', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(invite.code ? { [INVITE_HEADER]: invite.code } : {}) }, body: JSON.stringify({ profile: words, quality: live ? 'low' : 'medium', costConfirmed: true }) });
    const result = await response.json().catch(() => ({}));
    if (Number.isFinite(result.allowance?.remaining)) invite.left = result.allowance.remaining;
    // The server no longer knows this code, so ask for one again.
    if (response.status === 401 && invite.needed) forgetInvite();
    if (!response.ok || typeof result.dataURL !== 'string') throw new Error(result.error || 'The picture could not be painted.');
    const bitmap = await createImageBitmap(await (await fetch(result.dataURL)).blob());
    const image = fitToPaper(bitmap, bitmap.width, bitmap.height); bitmap.close?.();
    if (live) { skyView.showKeepsake(image, 2.5); keepsake.shown = true; } else keepsake.waiting = image;
  } catch (error) {
    keepsake.plan = 'off';
    showError(`${error.message || 'The picture could not be painted.'} Nothing was retried${live ? ' and repainting has stopped' : ''}. Choose it again if you want another attempt.`);
  }
  keepsake.busy = false;
  renderModes();
}
// Half-cent pictures need a third decimal, or the first few would all read as one cent.
const dollars = amount => `US$${amount.toFixed(amount < .1 ? 3 : 2)}`;
function keepsakeText() {
  if (!scenic()) return '';
  const spent = `${keepsake.count} painted · about ${dollars(keepsake.count * keepsake.prices.low)}`;
  if (keepsake.plan === 'live') return keepsake.busy ? `Painting picture ${keepsake.count} of up to ${LIVE.cap}…` : keepsake.count ? `${spent} · next after a few seconds of playing` : source === 'idle' ? 'Repainting on · start playing' : 'Repainting on · first picture after a few seconds of playing';
  if (keepsake.busy) return keepsake.count > 1 ? `Painting picture ${keepsake.count}, the last…` : 'Painting your keepsake in the background…';
  if (keepsake.waiting) return 'Keepsake ready · it arrives when you stop playing';
  if (keepsake.plan === 'once') return source === 'idle' ? 'Keepsake on · start playing' : 'Keepsake on · listening to how you play';
  return keepsake.shown ? keepsake.count > 1 ? `${spent} · Save image keeps this one` : 'Your keepsake · Save image to keep it' : '';
}
const swatch = (name, selected, onclick) => el('button', { class: 'swatch', type: 'button', title: PALETTES[name].name, 'aria-label': `${PALETTES[name].name} colours`, 'aria-pressed': String(selected), onclick },
  ...PALETTES[name].hex.slice(1, 4).map(color => el('i', { style: `background:${color}` })));

function renderModes() {
  const grid = $('mode-grid');
  grid.replaceChildren();
  for (const item of modes) {
    const count = item.images.length;
    const card = el('button', { class: 'mode-card', 'aria-pressed': String(item === mode), onclick: () => selectMode(item.id) },
      el('span', { class: 'stripe' }, ...(PALETTES[item.palette] || PALETTES.meadow).hex.map(color => el('i', { style: `background:${color}` }))),
      el('div', {}, el('h3', { text: item.name }), el('p', { text: item.id === FREE_MODE ? 'Blank canvas' : item.id === SKY_MODE ? 'Your playing is the weather' : count ? `${count} mural${count > 1 ? 's' : ''}` : 'No murals yet' })));
    if (count) card.style.backgroundImage = `url(${thumbnail(item.images[0])})`;
    else if (item.id === SKY_MODE) card.style.backgroundImage = 'linear-gradient(#1f2c54,#46557f 45%,#a9788a 75%,#f6cf94)';
    grid.append(card);
  }
  grid.append(el('button', { class: 'mode-card new', text: '+ New mode', onclick: () => { $('mode-name').value = ''; renderPaletteChoice('dusk'); $('mode-dialog').showModal(); } }));

  const free = builtIn(mode), list = murals();
  const actions = el('div', { class: 'detail-actions' });
  if (!scenic()) actions.append(el('div', { class: 'swatches' }, ...Object.keys(PALETTES).map(name => swatch(name, name === mode.palette, () => setPalette(name)))));
  else if (keepsake.available && invite.needed && !invite.unlocked) {
    const input = el('input', { id: 'invite-code', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Invite code', 'aria-label': 'Invite code for Painted sky', value: invite.draft });
    const unlock = el('button', { type: 'submit', text: invite.checking ? 'Checking…' : 'Unlock' });
    input.disabled = unlock.disabled = invite.checking;
    actions.append(el('form', { class: 'keepsake-choice', onsubmit: event => { event.preventDefault(); checkInvite(input.value); } }, el('label', { for: 'invite-code', text: 'Painted sky' }), input, unlock));
  }
  else if (keepsake.available) {
    const choice = el('select', { id: 'keepsake-plan', onchange: event => { keepsake.plan = event.target.value; keepsake.count = keepsake.busy ? 1 : 0; if (keepsake.plan !== 'off') clearError(); } },
      el('option', { value: 'off', text: 'Off' }),
      el('option', { value: 'once', text: `One keepsake at the end · about ${dollars(keepsake.prices.medium)}` }),
      el('option', { value: 'live', text: `Repaint as I play · up to ${LIVE.cap}, about ${dollars(LIVE.cap * keepsake.prices.low)}` }));
    choice.value = keepsake.plan;
    actions.append(el('label', { class: 'keepsake-choice', for: 'keepsake-plan' }, el('span', { text: 'Painted sky' }), choice));
    if (invite.needed) {
      const remove = el('button', { type: 'button', text: 'Remove code', onclick: () => { forgetInvite(); renderModes(); } });
      remove.disabled = keepsake.busy;
      actions.append(remove);
    }
  }
  if (!free) actions.append(el('button', { class: 'add', text: 'Add murals', onclick: () => $('mural-input').click() }));
  if (!free && !mode.folder) actions.append(el('button', { class: 'danger', text: deleteArmed ? 'Click again to delete' : 'Delete mode', onclick: deleteMode }));
  const detail = $('mode-detail');
  detail.replaceChildren(el('div', { class: 'detail-head' },
    el('div', {}, el('h3', { text: mode.name }), el('p', { text: scenic() ? 'A still evening sky that your playing adds to. Soft, clean notes bring out stars, louder ones roll in clouds, and distortion builds a storm with rain and lightning. Chorus or flanger lights an aurora. Stop, and it clears.' : free ? 'Paint on a blank canvas. The colours follow your notes.' : list.length ? `Your playing uncovers these in order. Click one to start from it.${mode.folder ? ` Images in murals/${mode.folder} load automatically.` : ''}` : 'No murals yet. Without one, this mode paints on a blank canvas.' })),
    actions));
  if (list.length) detail.append(el('div', { class: 'mural-strip' }, ...list.map((image, index) => el('div', { class: index === muralIndex ? 'mural current' : 'mural' },
    el('img', { src: thumbnail(image), alt: '' }),
    el('button', { class: 'open', 'aria-label': `Start from mural ${index + 1}: ${image.name}`, onclick: () => showMural(index) }),
    el('span', { class: 'order', text: String(index + 1) }),
    image.folder ? null : el('button', { class: 'remove', 'aria-label': `Remove mural ${index + 1}: ${image.name}`, text: '×', onclick: () => removeMural(image.id) })))));
  else if (!free) detail.append(el('p', { class: 'mode-note', text: 'Add one or more images, or drag them onto the stage. They are kept in this browser only.' }));
  if (scenic()) detail.append(el('p', { class: 'mode-note', text: keepsake.available && invite.needed && !invite.unlocked
    ? 'Painted sky repaints the backdrop to match how you play. Each picture costs a little to make, so on this copy it needs an invite code from whoever shared the link with you. Everything else here is free and needs no code.'
    : keepsake.available
    ? `${invite.needed && invite.left !== null ? `Your invite code has about ${dollars(invite.left)} left. ` : ''}Painted sky adds pictures made by ${keepsake.model} to match how you play; each is one paid request. “One keepsake” paints a single finished picture after about 20 seconds of playing and fades it in when you stop. “Repaint as I play” asks for a quicker, rougher picture every few seconds for as long as notes keep coming, each one replacing the last as the backdrop, and stops by itself after ${LIVE.cap}. How often they arrive depends on how long each takes to paint. Only five descriptive words are sent, such as “heavy” or “slow”, never audio. It switches itself off when its pictures are used up or a request fails.`
    : invite.needed ? 'The sky can also be repainted as you play, or finished with a painted keepsake. That is not switched on for this copy yet.'
    : 'The sky can also be repainted as you play, or finished with a painted keepsake. That needs an OpenAI API key on the server: set OPENAI_API_KEY in .env and restart.' }));
}
let chosenPalette = 'dusk';
function renderPaletteChoice(name) {
  chosenPalette = name;
  $('mode-palettes').replaceChildren(...Object.keys(PALETTES).map(key => swatch(key, key === name, () => renderPaletteChoice(key))));
}
$('mode-form').addEventListener('submit', () => { const name = $('mode-name').value.trim(); if (name) createMode(name, chosenPalette); });
$('mural-input').addEventListener('change', event => { addMurals([...event.target.files]); event.target.value = ''; });

// ── Stage ─────────────────────────────────────────────────────────────────────
const stage = $('stage');
const expanded = () => Boolean(document.fullscreenElement) || stage.classList.contains('theater');
function updateControls() {
  const micActive = source === 'mic', demoActive = source === 'demo';
  $('mic-button').textContent = starting ? 'Connecting…' : micActive ? 'Stop microphone' : 'Start microphone';
  $('mic-button').classList.toggle('active', micActive); $('mic-button').disabled = !ready || starting;
  $('fullscreen-mic').textContent = $('mic-button').textContent; $('fullscreen-mic').disabled = !ready || starting;
  const demoBlocked = !ready || starting || Boolean(mic.response.toneLearning.capture);
  $('demo-button').textContent = demoActive ? 'Stop demo' : `Watch the demo · ${DEMO_SECONDS}s`; $('demo-button').disabled = demoBlocked;
  $('fullscreen-demo').textContent = demoActive ? 'Stop demo' : 'Play demo'; $('fullscreen-demo').disabled = demoBlocked;
  $('demo-progress').hidden = !demoActive;
  const list = murals();
  $('stage-label').textContent = mode ? mode.name.toUpperCase() + (list.length ? ` · MURAL ${muralIndex + 1} OF ${list.length}` : '') : '';
  $('reveal').hidden = !list.length; $('next-button').hidden = list.length < 2;
  stage.classList.toggle('scenic', scenic());
  $('stage-hint').textContent = scenic() ? 'Play a note. Change the weather.' : 'Play a note. Leave a mark.';
  $('clear-button').title = scenic() ? 'Clear the sky and start again' : 'Start this canvas again';
  $('fullscreen-button').textContent = expanded() ? 'Exit fullscreen' : 'Fullscreen';
  renderBand();
}
function clearCanvas() {
  if (!scenic()) { painter.clear(); brush.reset(); return; }
  sky.reset(); skyView.clearKeepsake();
  keepsake.shown = false;
}
async function savePainting() {
  const blob = await painter.snapshot();
  if (!blob) { showError('The painting could not be saved as an image.'); return; }
  const url = URL.createObjectURL(blob), name = (mode?.name || 'painting').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'painting';
  el('a', { href: url, download: `formant-${name}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (stage.classList.contains('theater')) stage.classList.remove('theater');
  else { try { await stage.requestFullscreen(); } catch { stage.classList.add('theater'); } }
  painter.resize(); updateControls();
}
function toggleOverlays() { stage.classList.toggle('controls-hidden'); }
function nextMural() { if (murals().length > 1) showMural(muralIndex + 1); }
$('mic-button').addEventListener('click', startMic); $('fullscreen-mic').addEventListener('click', startMic);
$('demo-button').addEventListener('click', toggleDemo); $('fullscreen-demo').addEventListener('click', toggleDemo);
$('clear-button').addEventListener('click', clearCanvas); $('save-button').addEventListener('click', savePainting);
$('next-button').addEventListener('click', nextMural);
$('hide-button').addEventListener('click', toggleOverlays); $('show-button').addEventListener('click', toggleOverlays);
$('fullscreen-button').addEventListener('click', toggleFullscreen); $('fullscreen-exit').addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => { painter.resize(); updateControls(); });
$('calibrate-button').addEventListener('click', () => { if (source === 'mic' && !recording?.active) { mic.calibrate(); clearError(); } });
$('brush-size').addEventListener('input', event => { brushSize = Number(event.target.value); $('brush-value').textContent = brushSize.toFixed(1) + '×'; });
$('sensitivity').addEventListener('input', event => { sensitivity = Number(event.target.value); $('sensitivity-value').textContent = sensitivity.toFixed(2).replace(/0$/, '') + '×'; });
document.addEventListener('keydown', event => {
  if (event.target.matches('input,textarea') || document.querySelector('dialog[open]') || event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 'f') { event.preventDefault(); toggleFullscreen(); }
  if (key === 'h') toggleOverlays();
  if (key === 'n') nextMural();
  if (key === 'b') toggleBand();
  if (event.key === 'Escape' && stage.classList.contains('theater')) { stage.classList.remove('theater'); painter.resize(); updateControls(); }
});
const carriesFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');
stage.addEventListener('dragover', event => { if (carriesFiles(event)) { event.preventDefault(); $('stage-drop').hidden = false; } });
stage.addEventListener('dragleave', event => { if (!stage.contains(event.relatedTarget)) $('stage-drop').hidden = true; });
stage.addEventListener('drop', event => { if (!carriesFiles(event)) return; event.preventDefault(); $('stage-drop').hidden = true; addMurals([...event.dataTransfer.files]); });
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
}
// The lab (lab.html) is not part of every copy of the app, so its link shows only where it answers.
fetch('/api/lab/config').then(response => { $('lab-link').hidden = !response.ok; }).catch(() => { /* No lab here: the link stays hidden. */ });
$('help-button').addEventListener('click', () => $('help-dialog').showModal()); $('help-done').addEventListener('click', () => $('help-dialog').close());

// ── Start-up ──────────────────────────────────────────────────────────────────
// Each folder in murals/ is a mode and its images are that mode's murals, so they
// appear in any browser without being added again. The hosted build has no folder.
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
async function loadFolderMurals() {
  let folders = [];
  try { const response = await fetch('/murals/index.json'); if (response.ok) folders = await response.json(); } catch { return; }
  if (!Array.isArray(folders)) return;
  for (const { folder, files } of folders) {
    const key = slug(String(folder));
    if (!key || key === FREE_MODE || key === SKY_MODE || !Array.isArray(files) || !files.length) continue;
    let target = modes.find(item => item.id === key) || modes.find(item => item.id !== FREE_MODE && slug(item.name) === key);
    if (!target) {
      const name = /[A-Z ]/.test(folder) ? folder : folder.replace(/[-_]+/g, ' ').replace(/^./, letter => letter.toUpperCase());
      target = { id: key, name, palette: 'dusk', images: [], order: Date.now() + modes.length };
      modes.push(target);
    }
    target.folder = folder;
    target.images = [...files.map(file => ({ id: `folder:${folder}/${file}`, name: file, url: `/murals/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`, folder: true })), ...target.images];
  }
}
loadBand();
const persistent = await store.open();
modes = await store.all();
await loadFolderMurals();
let remembered = null;
try { remembered = localStorage.getItem('formant-mode'); } catch { /* Start from the first mode. */ }
mode = modes.find(item => item.id === remembered) || modes[0];
painter.palette = PALETTES[mode.palette] || PALETTES.meadow;
painter.scene = scenic() ? skyView : null;
await showMural(0, true);
recording = new Recorder(painter, mic, () => source, band);
ready = true; updateControls();
const readyText = persistent ? 'Paper ready' : 'Paper ready · murals will not be kept after a reload in this browser';
$('footer-status').textContent = readyText;
// Ask whether the server can paint keepsakes. This reads configuration only and spends nothing.
fetch('/api/artwork/config').then(response => response.ok ? response.json() : null).then(config => {
  if (!config) return;
  invite.needed = Boolean(config.invite);
  if (config.configured) {
    keepsake.available = true; keepsake.model = config.model;
    keepsake.prices = { low: Number(config.sessionPrices?.low) || 0, medium: Number(config.sessionPrices?.medium) || 0 };
    // A code remembered from an earlier visit is checked quietly; a refused one is dropped.
    if (invite.needed && invite.code) return checkInvite(invite.code, true);
  }
  renderModes();
}).catch(() => { /* Without the server the sky simply has no keepsake option. */ });

// ── Frame loop ────────────────────────────────────────────────────────────────
const env = { size: 1, pull: .85, coverage: (x, y) => painter.coverage(x, y), sparse: (count, random) => painter.image ? painter.sparse(count, random) : [], mark: (x, y) => painter.mark(x, y) };
const setBar = (id, value) => { $(id).firstElementChild.style.width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`; };
let last = performance.now(), lastUI = 0, shownNote = '—', noteTime = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, .1); last = now;
  let tone = idleTone(), features = null;
  if (source === 'mic') {
    features = mic.read(sensitivity);
    const pitch = features.audible && mic.context ? detectPitch(mic.samples, mic.context.sampleRate) : { hz: 0, clarity: 0 };
    // A note must stand clearly above the room before it may paint; sensitivity trades that margin.
    tone = tracker.update(features, pitch, dt, mic.response.noiseFloor * Math.max(1.25, 2 / sensitivity), Boolean(mic.response.toneLearning.profile));
    if (ambient) {
      // The first moments after the microphone starts measure the room, so its hum,
      // fans and distant voices are known as background before any note is painted.
      ambient.elapsed += dt; if (features.rms > 0) ambient.samples.push(features.rms);
      tone = idleTone();
      if (ambient.elapsed >= 1.5) {
        const sorted = ambient.samples.sort((a, b) => a - b);
        if (sorted.length) mic.response.adoptNoiseFloor(sorted[Math.floor((sorted.length - 1) * .2)] * 1.5);
        ambient = null; tracker.reset();
      }
    }
    // The brush rests while the room or the player's tones are being measured.
    if (features.calibrating || mic.response.toneLearning.capture) tone = { ...tone, audible: false, attack: 0 };
  } else if (source === 'demo') {
    tone = demo.update(dt);
    if (demo.done) { source = 'idle'; demo = null; recording?.stop(); updateControls(); }
  }
  // Murals use a finer brush so one lasts about a song rather than a few bars.
  env.size = brushSize * (painter.image ? .6 : 1); env.pull = painter.image ? .3 : .85;
  const scene = scenic();
  if (scene) {
    sky.update(tone, dt); skyView.update(dt);
    if (source !== 'idle') profile.update(tone, dt);
    keepsake.since += dt;
    if (!keepsake.busy && source !== 'idle') {
      if (keepsake.plan === 'once' && profile.ready) requestKeepsake();
      // Repainting: the next picture is asked for once the last has landed, at least a few seconds
      // on, and only while notes are still coming. It describes the playing since the last request.
      else if (keepsake.plan === 'live' && keepsake.since >= LIVE.gap && profile.quiet < 2 && profile.enough(LIVE.first, 3)) requestKeepsake();
    }
    // A single keepsake waits for the end: the session stopping, or a few seconds of silence.
    if (keepsake.waiting && (source === 'idle' || profile.quiet > 4)) { skyView.showKeepsake(keepsake.waiting); keepsake.waiting = null; keepsake.shown = true; }
  }
  // The band's hits light up as they are heard.
  bandScene.mode = scene ? 'sky' : 'paint';
  for (const event of band.due()) bandScene.trigger(event);
  bandScene.update(dt);
  const marks = scene ? [] : brush.update(tone, dt, env);
  if (!painter.complete && !painter.finishing) painter.apply(marks);
  painter.render(brush, dt, recording?.active ? recording.canvas : null);

  if (!painter.complete) { completedAt = 0; advancing = false; }
  else if (!completedAt) completedAt = now;
  else if (!advancing && now - completedAt > 6000 && muralIndex < murals().length - 1) { advancing = true; showMural(muralIndex + 1); }

  if (now - lastUI > 80) {
    lastUI = now;
    const live = source !== 'idle', room = mic.response.status(), tuning = room.phase === 'noise' || room.phase === 'playing', learning = Boolean(mic.response.toneLearning.capture);
    setBar('level-meter', tone.level); $('level-meter').setAttribute('aria-valuenow', String(Math.round(tone.level * 100)));
    $('level-value').textContent = source !== 'mic' ? '— dB' : features?.rms > .0001 ? `${Math.round(20 * Math.log10(features.rms))} dB` : '−∞ dB';
    setBar('grit-meter', tone.grit); setBar('wobble-meter', tone.wobble); setBar('bright-meter', tone.audible ? tone.brightness : 0);
    if (tone.hz > 0) { shownNote = noteName(tone.hz); noteTime = now; } else if (now - noteTime > 700) shownNote = '—';
    $('note-value').textContent = shownNote;
    const word = !tone.audible ? 'Waiting for a note' : tone.grit > .6 ? 'Heavy' : tone.grit > .3 ? 'Crunchy' : tone.wobble > .4 ? 'Wobbling' : 'Clean';
    $('tone-word').textContent = word;
    $('listening-dot').classList.toggle('active', live);
    $('listening-status').textContent = starting ? 'Waiting for microphone…' : source === 'mic' ? (ambient ? 'Measuring the room · stay quiet' : tuning ? room.phase === 'noise' ? 'Measuring room sound' : 'Learning your normal volume' : learning ? 'Learning your tone' : tone.audible ? 'Listening · ' + word.toLowerCase() : 'Listening · waiting for sound') : source === 'demo' ? 'Demo is playing' : 'Ready when you are';
    $('calibrate-button').disabled = source !== 'mic' || Boolean(ambient) || Boolean(recording?.active) || tuning || learning;
    $('calibrate-button').textContent = tuning ? 'Tuning…' : mic.response.calibrated ? 'Retune' : 'Tune room';
    $('room-status').textContent = source === 'mic' ? (ambient ? 'Measuring the room' : room.phase === 'noise' ? `Stay quiet · ${room.seconds}s` : room.phase === 'playing' ? `Play normally · ${room.seconds}s` : room.phase === 'learning' ? 'Settling in · play a few notes' : room.phase === 'ready' ? 'Room tuned' : 'Playing level adapted') : 'Adapts to your playing';
    $('stage-live').classList.toggle('active', live);
    $('stage-live-text').textContent = source === 'mic' ? (ambient ? 'MEASURING ROOM · STAY QUIET' : tuning ? (room.phase === 'noise' ? 'STAY QUIET' : 'PLAY NORMALLY') + ' · ' + room.seconds + 's' : learning ? 'LEARNING TONE' : 'LISTENING · ' + (tone.audible ? word.toUpperCase() : 'READY'))
      : source === 'demo' ? `DEMO · ${String(Math.floor(demo?.time || 0)).padStart(2, '0')}/${DEMO_SECONDS}${tone.audible ? ' · ' + word.toUpperCase() : ''}` : 'READY';
    if (murals().length) {
      const percent = Math.min(100, Math.round(painter.progress / .9 * 100)), final = muralIndex >= murals().length - 1;
      $('reveal-fill').style.width = `${painter.complete ? 100 : percent}%`;
      $('reveal-text').textContent = painter.pending !== undefined ? 'Next mural' : painter.complete ? final ? 'Uncovered · Clear to play it again' : 'Uncovered · next mural coming' : `${percent}% uncovered`;
    }
    const note = keepsakeText();
    $('keepsake').hidden = !note; $('keepsake-text').textContent = note;
    const bandAt = bandText();
    $('band-pill').hidden = !bandAt; $('band-pill').textContent = bandAt;
    $('stage-center').classList.toggle('hidden', live || band.playing || (scene ? sky.touched || keepsake.shown : !painter.blank));
    if (demo) $('demo-progress').firstElementChild.style.width = `${demo.time / DEMO_SECONDS * 100}%`;
    recording?.updateTimer(); toneSetup.update();
    $('footer-status').textContent = live && painter.fps ? `${readyText} · ${painter.fps} fps` : readyText;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('pagehide', () => { recording?.dispose(); mic.stop(); band.close(); });
