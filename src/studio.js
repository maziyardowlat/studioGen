import { Microphone, microphoneError } from './audio.js';
import { Recorder } from './recording.js';
import { ToneSetup } from './tone-setup.js';
import { detectPitch, noteName } from './pitch.js';
import { ToneTracker, idleTone } from './tone-tracker.js';
import { BrushEngine } from './brush.js';
import { Painter, PALETTES, fitToPaper } from './painter.js';
import { DemoPerformance, DEMO_SECONDS } from './demo-performance.js';
import { MuralStore, FREE_MODE } from './mural-store.js';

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
const urls = new Map();
let source = 'idle', sensitivity = 1, brushSize = 1, ready = false, starting = false, demo = null, recording = null;
let ambient = null;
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
      source = 'mic'; demo = null; tracker.reset(); brush.reset(); ambient = { elapsed: 0, samples: [] };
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
  else { await mic.stop(); source = 'demo'; demo = new DemoPerformance(); brush.reset(); clearError(); }
  updateControls();
}

// ── Modes and murals ──────────────────────────────────────────────────────────
const murals = () => mode?.images || [];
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
  try { localStorage.setItem('formant-mode', mode.id); } catch { /* The choice simply is not remembered. */ }
  if (keepPainting) { muralIndex = 0; renderModes(); updateControls(); } else await showMural(0);
}
async function addMurals(files) {
  if (!mode || mode.id === FREE_MODE) { showError('Free paint is a blank canvas. Pick or create another mode, then add images to it.'); return; }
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
const swatch = (name, selected, onclick) => el('button', { class: 'swatch', type: 'button', title: PALETTES[name].name, 'aria-label': `${PALETTES[name].name} colours`, 'aria-pressed': String(selected), onclick },
  ...PALETTES[name].hex.slice(1, 4).map(color => el('i', { style: `background:${color}` })));

function renderModes() {
  const grid = $('mode-grid');
  grid.replaceChildren();
  for (const item of modes) {
    const count = item.images.length;
    const card = el('button', { class: 'mode-card', 'aria-pressed': String(item === mode), onclick: () => selectMode(item.id) },
      el('span', { class: 'stripe' }, ...(PALETTES[item.palette] || PALETTES.meadow).hex.map(color => el('i', { style: `background:${color}` }))),
      el('div', {}, el('h3', { text: item.name }), el('p', { text: item.id === FREE_MODE ? 'Blank canvas' : count ? `${count} mural${count > 1 ? 's' : ''}` : 'No murals yet' })));
    if (count) card.style.backgroundImage = `url(${thumbnail(item.images[0])})`;
    grid.append(card);
  }
  grid.append(el('button', { class: 'mode-card new', text: '+ New mode', onclick: () => { $('mode-name').value = ''; renderPaletteChoice('dusk'); $('mode-dialog').showModal(); } }));

  const free = mode.id === FREE_MODE, list = murals();
  const actions = el('div', { class: 'detail-actions' },
    el('div', { class: 'swatches' }, ...Object.keys(PALETTES).map(name => swatch(name, name === mode.palette, () => setPalette(name)))));
  if (!free) actions.append(el('button', { class: 'add', text: 'Add murals', onclick: () => $('mural-input').click() }));
  if (!free && !mode.folder) actions.append(el('button', { class: 'danger', text: deleteArmed ? 'Click again to delete' : 'Delete mode', onclick: deleteMode }));
  const detail = $('mode-detail');
  detail.replaceChildren(el('div', { class: 'detail-head' },
    el('div', {}, el('h3', { text: mode.name }), el('p', { text: free ? 'Paint on a blank canvas. The colours follow your notes.' : list.length ? `Your playing uncovers these in order. Click one to start from it.${mode.folder ? ` Images in murals/${mode.folder} load automatically.` : ''}` : 'No murals yet. Without one, this mode paints on a blank canvas.' })),
    actions));
  if (list.length) detail.append(el('div', { class: 'mural-strip' }, ...list.map((image, index) => el('div', { class: index === muralIndex ? 'mural current' : 'mural' },
    el('img', { src: thumbnail(image), alt: '' }),
    el('button', { class: 'open', 'aria-label': `Start from mural ${index + 1}: ${image.name}`, onclick: () => showMural(index) }),
    el('span', { class: 'order', text: String(index + 1) }),
    image.folder ? null : el('button', { class: 'remove', 'aria-label': `Remove mural ${index + 1}: ${image.name}`, text: '×', onclick: () => removeMural(image.id) })))));
  else if (!free) detail.append(el('p', { class: 'mode-note', text: 'Add one or more images, or drag them onto the stage. They are kept in this browser only.' }));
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
  $('fullscreen-button').textContent = expanded() ? 'Exit fullscreen' : 'Fullscreen';
}
function clearCanvas() { painter.clear(); brush.reset(); }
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
    if (!key || key === FREE_MODE || !Array.isArray(files) || !files.length) continue;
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
const persistent = await store.open();
modes = await store.all();
await loadFolderMurals();
let remembered = null;
try { remembered = localStorage.getItem('formant-mode'); } catch { /* Start from the first mode. */ }
mode = modes.find(item => item.id === remembered) || modes[0];
painter.palette = PALETTES[mode.palette] || PALETTES.meadow;
await showMural(0, true);
recording = new Recorder(painter, mic, () => source);
ready = true; updateControls();
const readyText = persistent ? 'Paper ready' : 'Paper ready · murals will not be kept after a reload in this browser';
$('footer-status').textContent = readyText;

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
  const marks = brush.update(tone, dt, env);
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
    $('stage-center').classList.toggle('hidden', live || !painter.blank);
    if (demo) $('demo-progress').firstElementChild.style.width = `${demo.time / DEMO_SECONDS * 100}%`;
    recording?.updateTimer(); toneSetup.update();
    $('footer-status').textContent = live && painter.fps ? `${readyText} · ${painter.fps} fps` : readyText;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('pagehide', () => { recording?.dispose(); mic.stop(); });
