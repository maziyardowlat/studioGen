import { worldUI, recordingId } from "./world.js";
import { explore } from "./explore.js";
import { destination } from "./archipelago.js";
import { album } from "./album.js";
import {
  catalog,
  programs,
  extraParts,
  recognize,
  identify,
  labelFor,
} from "./instruments.js";
import { silentPrograms } from "./valley-band.js";
import { composeParts, sketch, cachedScore } from "./valley-compose.js";
import { analyze } from "./valley-score.js";
import { ranges, enums, properties } from "./valley-controls.js";
import { StationLive } from "./station-live.js";
import { Band, parts, defaults, parseChords } from "./valley-band.js";
import { landscape, record, gallery } from "./valley-scene.js";
import { loadTracker } from "./fingers.js";
const $ = (q) => document.querySelector(q),
  canvas = $("canvas"),
  dialog = $("dialog");
const instruments = parts.filter((k) => k !== "song" && k !== "loop");
const layered = new WeakSet();
const previews = new WeakSet();
const report = (text) => ($("output").textContent = text);
const pressed = (q, value) => $(q).setAttribute("aria-pressed", !!value);
const s = { ...defaults },
  history = [];
let band, live, voice, stopTake, songName, tracker, camera, screenTrack;
landscape(canvas, s, () => band);
const atlas = album({
  init,
  install,
  edit,
  play,
  report,
  home: restoreWindward,
});
const selectWorld = worldUI({
  panel,
  dialog,
  sail: (plan) => sail(true, plan),
  refresh: atlas.nameWorld,
});
function init() {
  if (!band) {
    band = new Band(s);
    band.onSample = () => render();
  }
  band.c.resume();
  return band;
}
const importMix = {
  ...silentPrograms,
  styles: {},
  keys: 0,
  bass: 0,
  strings: 0,
  lead: 0,
  violin: 0,
  saxophone: 0,
  drums: 0,
  drumStyle: "sticks",
  loop: 0,
  song: 85,
};
function studioState() {
  const compact = Object.fromEntries(
    Object.entries(s).filter(([k, v]) => !extraParts.includes(k) || v > 0),
  );
  if (!band?.events) return compact;
  const { bpm, chords, melody, riff, ...mix } = compact;
  return {
    ...mix,
    source:
      "Uploaded performance. You can add instruments at any time by setting positive volumes. The player creates missing parts. The original tempo is fixed.",
    activeParts: instruments.filter((k) => s[k] > 0),
    duration: Math.round(band.buffers.song.duration),
  };
}
function play(on, offset = 0) {
  if (!!band?.running === on) return;
  init().play(on, offset);
  atlas.transport(on, band);
  $("#play").textContent = on
    ? "Ⅱ   Stop"
    : band.events
      ? "▶   Play song"
      : "▶   Play score";
}
function render() {
  band?.update();
  atlas.sync(s);
  $("#light").value = s.light;
  $("#play").textContent = band?.running
    ? "Ⅱ   Stop"
    : band?.events
      ? "▶   Play song"
      : "▶   Play score";
  const sounding = instruments.filter((k) => s[k] > 0);
  $("#layers").textContent =
    band?.events || s.drums || sounding.some((k) => programs.has(k))
      ? sounding.length
        ? "Band · " +
          sounding
            .map(
              (k) =>
                (k === "drums" && s.drumStyle === "brushes"
                  ? "Jazz brushes"
                  : labelFor(k)) +
                (band.loading.has(k)
                  ? " (loading)"
                  : band.failed.has(k)
                    ? " (synth fallback)"
                    : ""),
            )
            .join(" · ")
        : "Recording only"
      : "";
  for (const el of document.querySelectorAll("[data-bank]")) {
    const k = el.dataset.bank;
    el.textContent = band.loading.has(k)
      ? "Loading…"
      : band.failed.has(k)
        ? "Synth fallback"
        : band.samples.has(k)
          ? "Sampled"
          : "";
  }
  $("#amber").hidden =
    $("#explore").hidden =
    $("#compose").hidden =
      !band?.events;
  $("#track").textContent = band?.events
    ? songName +
      (band.events !== band.initialScore
        ? layered.has(band.events)
          ? " · Live arrangement"
          : previews.has(band.events)
            ? " · Local preview"
            : " · Helium arrangement"
        : band.events.length
          ? " · Following your performance"
          : " · Audio only")
    : "Original score  ·  " + s.bpm + " BPM";
  for (const input of document.querySelectorAll("[data-param]"))
    input.value = s[input.dataset.param];
}
function remember() {
  history.push({ settings: { ...s }, events: band?.events });
  if (history.length > 60) history.shift();
}
function edit(args) {
  const changes = {};
  const styles = { ...s.styles };
  for (const layer of Array.isArray(args.layers) ? args.layers : []) {
    const id = identify(layer?.instrument);
    if (!id) continue;
    changes[id] = Number.isFinite(layer.volume)
      ? Math.max(0, Math.min(100, layer.volume))
      : 65;
    if (["strum", "solo", "arpeggio"].includes(layer.style))
      styles[id] = layer.style;
  }
  for (const [k, [min, max]] of Object.entries(ranges))
    if (Number.isFinite(args[k]))
      changes[k] = Math.min(max, Math.max(min, args[k]));
  for (const [k, values] of Object.entries(enums))
    if (values.includes(args[k])) changes[k] = args[k];
  if (changes.drumStyle && !s.drums && changes.drums == null)
    changes.drums = 58;
  // A scene edit alone must never change transport, even if the model sends play.
  const visualOnly =
    Object.keys(changes).length > 0 &&
    Object.keys(changes).every((k) =>
      ["light", "weather", "wind"].includes(k),
    ) &&
    !args.reset &&
    !args.seconds &&
    !args.bassFrom &&
    !args.melody &&
    !args.chords;
  if (typeof args.chords === "string" && parseChords(args.chords))
    changes.chords = args.chords;
  if (
    Array.isArray(args.melody) &&
    args.melody.length &&
    args.melody.length <= 64 &&
    args.melody.every(
      (n) => Number.isInteger(n) && (n === 0 || (n >= 36 && n <= 96)),
    )
  )
    changes.melody = args.melody;
  if (band?.events) {
    delete changes.bpm;
    delete changes.chords;
    delete changes.melody;
    if (args.bassFrom) changes.bass = 65;
    if (
      !Object.keys(changes).length &&
      (args.bpm || args.chords || args.melody) &&
      !args.reset &&
      !args.undo &&
      args.play !== false
    )
      return report(
        "Timing and notes follow your file. Try adding strings or bass.",
      );
  } else if (args.bassFrom) {
    const riff = args.bassFrom === "mic" ? band?.recentRiff() : s.melody;
    if (!riff?.length)
      return report("Play a short single-note phrase with Jam enabled first.");
    changes.riff = riff;
    changes.bass = 65;
  }
  if (args.undo || args.reset) cancelComposition();
  if (args.undo) {
    if (!history.length) return report("Nothing to undo yet.");
    const prior = history.pop();
    Object.assign(s, prior.settings);
    if (prior.events && prior.events !== band.events) {
      band.update();
      band.replaceScore(prior.events);
    }
  } else {
    if (args.reset)
      Object.assign(changes, {
        ...(band?.events ? importMix : defaults),
        ...changes,
      });
    if (Number.isFinite(args.seconds)) {
      const seconds = Math.min(60, Math.max(1, args.seconds));
      if (!band?.recall(seconds, Math.max(0, Number(args.ago) || 0)))
        return report(
          "Choose Jam with me and play long enough to fill that loop.",
        );
      changes.loop = 75;
    }
    if (changes.song && !band?.buffers.song)
      return report("Import an audio file to play a backing track.");
    if (changes.loop && !band?.buffers.loop)
      return report("Try “loop last 4 seconds” after playing.");
    if (Object.keys(changes).length) {
      const missing = band?.events
        ? instruments.filter(
            (k) =>
              changes[k] > 0 &&
              (!band.events.some((e) => e.part === k) ||
                styles[k] !== s.styles[k]),
          )
        : [];
      const additions = missing.flatMap((k) =>
        sketch(band.detected, styles[k] || "", [k]),
      );
      if (missing.length && !additions.length)
        return report("No clear notes to build that part. Try Compose.");
      remember();
      Object.assign(s, changes);
      if (!args.reset) s.styles = styles;
      const changedParts = instruments.filter((k) => k in changes);
      if (changedParts.length === 1) lastInstrument = changedParts[0];
      if (additions.length) {
        const combined = [
          ...band.events.filter((e) => !missing.includes(e.part)),
          ...additions,
        ].sort((a, b) => a.time - b.time);
        layered.add(combined);
        band.update();
        if (band.events.some((e) => missing.includes(e.part)))
          band.replaceScore(combined);
        else band.addParts(combined, additions);
      }
    }
  }
  if (!visualOnly && typeof args.play === "boolean") play(args.play);
  else if (
    !band?.events &&
    (parts.some((k) => changes[k] > 0) || changes.chords || changes.melody)
  )
    play(true);
  render();
  report(
    args.undo
      ? "Previous settings restored"
      : Object.entries(changes)
          .map(([k, v]) =>
            instruments.includes(k)
              ? labelFor(k) + (v ? " at " + v + "%" : " muted")
              : k === "drumStyle"
                ? "Drum style · " + v
                : k + " " + (k === "melody" ? "updated" : v),
          )
          .join(" · ") || (band?.running ? "Playing" : "Ready"),
  );
}
let lastInstrument;
function local(text) {
  const t = text.toLowerCase(),
    a = {};
  const swap = t.match(/(?:replace|swap) (.+?) (?:with|for) (.+)/);
  const phrases = swap
    ? ["remove " + swap[1], "add " + swap[2]]
    : t.split(/,| and | then | but /);
  const active = instruments.filter((k) => s[k] > 0);
  if (/\bundo\b/.test(t)) return edit({ undo: true });
  if (/reset|original score/.test(t)) a.reset = true;
  if (
    /stop|pause/.test(t) &&
    !recognize(t).ids.length &&
    !/(violin|fiddle|sax|bass|drum|strings|lead|keys)/.test(t)
  )
    a.play = false;
  else if (/play|start|jam with me/.test(t)) a.play = true;
  if (/dusk|sunset|evening|golden hour/.test(t)) a.light = "dusk";
  else if (/night|moon|dark|dim the (scene|lights|sky)/.test(t))
    a.light = "night";
  else if (/daylight|daytime|sunny|morning|brighter|brighten|\bday\b/.test(t))
    a.light = "day";
  if (/rain|drizzle|storm/.test(t)) a.weather = "rain";
  else if (/snow|blizzard/.test(t)) a.weather = "snow";
  else if (/fog|mist/.test(t)) a.weather = "fog";
  if (
    /clear (the )?(sky|skies|weather)|^clear[.! ]*$|sunny|(?:stop|remove|no|turn off|clear|without) (?:the )?(?:rain|snow|fog|mist|storm|drizzle)|(?:rain|snow|fog|mist) off/.test(
      t,
    )
  )
    a.weather = "clear";
  if (/\bwind(y|ier)?\b|breeze|calm/.test(t))
    a.wind = /(?:no|stop|remove|turn off) (the )?wind|calm|wind off/.test(t)
      ? 0
      : /gentle|less|breeze/.test(t)
        ? 1
        : 3;
  if (/storm|blizzard/.test(t) && a.weather !== "clear") a.wind = 4;
  if (/organ|piano/.test(t)) a.tone = t.includes("organ") ? "organ" : "piano";
  if (/underwater|muffled|bright/.test(t) && !a.light)
    a.filter = t.includes("bright") ? 95 : 28;
  const bpm = t.match(/(\d+)\s*bpm/);
  if (bpm || /faster|slower/.test(t))
    a.bpm = bpm ? +bpm[1] : s.bpm + (t.includes("faster") ? 10 : -10);
  for (const phrase of phrases) {
    const { ids, rest } = recognize(phrase, active);
    if (/brush/.test(rest)) a.drumStyle = "brushes";
    else if (/sticks/.test(rest)) a.drumStyle = "sticks";
    for (const k of parts) {
      if (extraParts.includes(k) && !ids.includes(k) && k !== lastInstrument)
        continue;
      if (
        k === "song" &&
        /\b(to|over|on|into|for) (my |the |this )?song/.test(phrase)
      )
        continue;
      const name =
        k === "drums"
          ? /drum|brush|percussion|sticks/
          : k === "violin"
            ? /violin|fiddle/
            : k === "saxophone"
              ? /\bsax(?:ophone)?\b/
              : k === "lead"
                ? /lead|flute/
                : k === "keys"
                  ? /keys|piano|organ/
                  : new RegExp(k);
      if (
        !ids.includes(k) &&
        !name.test(rest) &&
        !(
          k === lastInstrument &&
          /\b(it|that)\b/.test(phrase) &&
          /quieter|louder|softer|mute|remove/.test(phrase)
        )
      )
        continue;
      const style = /solo|lick|melody/.test(phrase)
        ? "solo"
        : /strum|chord/.test(phrase)
          ? "strum"
          : /arpegg|fingerpick/.test(phrase)
            ? "arpeggio"
            : null;
      if (style && programs.has(k))
        (a.layers ??= []).push({ instrument: k, style });
      a[k] = /\b(no|stop|mute|drop|remove|off|cut|without)\b/.test(phrase)
        ? 0
        : /lower|softer|quieter/.test(phrase)
          ? (s[k] || 65) - 20
          : /louder|more/.test(phrase)
            ? s[k] + 20
            : k === "violin"
              ? 70
              : k === "saxophone"
                ? 80
                : 65;
    }
  }
  if (/bass/.test(t) && /melody|riff|played/.test(t))
    a.bassFrom = /played|riff/.test(t) ? "mic" : "lead";
  const loop = t.match(/loop (?:the )?(?:last )?(\d+)/);
  if (loop) a.seconds = +loop[1];
  if (parseChords(text)) a.chords = text;
  if (a.weather || a.light || a.wind != null) {
    if (
      !/\b(play|pause|stop|start) (the |my )?(music|song|track|band|playback)\b/.test(
        t,
      )
    )
      delete a.play;
  }
  if (!Object.keys(a).length)
    return report(
      "No change made. Try “add violin”, “mute sax” or “add bass”.",
    );
  edit(a);
  return true;
}
$("#play").onclick = () => play(!band?.running);
$("#undo").onclick = () => edit({ undo: true });
$("#light").onchange = (e) => edit({ light: e.target.value });
let helium = false;
$("#helium").onclick = () => {
  helium = !helium;
  pressed("#helium", helium);
  $("#helium").textContent = helium ? "Chat · Helium" : "Chat · Local";
  $("#prompt").placeholder = helium
    ? "Describe a change to Helium…"
    : "Try “add saxophone” or “mute bass”";
  report(
    helium
      ? "Helium on · Typed requests and band settings go to Google. API charges apply."
      : "Helium off",
  );
};
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("#prompt").value.trim();
  if (!text) return;
  init();
  if (
    /^(?:(?:please )?(?:add|bring in|play|give me|layer) (?:a |some |the )?(?:tenor |smooth |jazzy )?)?(?:violin|fiddle|sax(?:ophone)?)[.!]?$/i.test(
      text,
    ) ||
    /^(?:(?:please )?(?:mute|unmute|drop|remove|cut|lower|more|louder|softer|quieter) (?:the )?(?:strings|bass|keys|lead|drums|song|loop|violin|fiddle|sax(?:ophone)?)|(?:strings|bass|keys|lead|drums|song|loop|violin|fiddle|sax(?:ophone)?) (?:off|louder|softer|quieter)|undo|stop|play|night|day|sunset|rain|clear)$/i.test(
      text,
    )
  ) {
    local(text);
  } else if (helium) {
    const input = $("#prompt");
    if (input.disabled) return;
    const source = band.events;
    input.disabled = true;
    report("Helium is arranging…");
    try {
      const res = await fetch("/api/helium", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          state: studioState(),
          playing: band.running,
        }),
      });
      const data = await res.json();
      if (source !== band.events)
        return report("Song changed. Send the edit again.");
      if (!res.ok) return report(data.error);
      if (!Object.keys(data).length)
        return report(
          "Helium returned no playable edits. Try a chord or instrument change.",
        );
      edit(data);
    } catch {
      return report("Helium needs the local Formant server.");
    } finally {
      input.disabled = false;
      input.focus();
    }
  } else local(text);
  $("#prompt").value = "";
};
function panel(title, html = "") {
  const article = document.createElement("article");
  $("article").replaceWith(article);
  article.innerHTML = "<h2>" + title + "</h2>" + html;
  dialog.showModal();
  return article;
}
$("#close").onclick = () => dialog.close();
$("#instruments").onclick = () => {
  const article = panel(
    "Instruments",
    '<p>Add a sound to the current arrangement. Samples load from FluidR3 on demand.</p><input id="find-sound" type="search" placeholder="Search 128 sounds…" aria-label="Search instruments"><div id="sounds"></div>',
  );
  const search = $("#find-sound"),
    list = $("#sounds");
  function populate() {
    list.replaceChildren();
    const words = search.value.toLowerCase().trim().split(/\s+/);
    let family;
    for (const item of catalog) {
      const { id, name } = item;
      if (
        !words.every((w) =>
          (name + " " + item.family).toLowerCase().includes(w),
        ) &&
        identify(search.value) !== id
      )
        continue;
      if (family !== item.family) {
        family = item.family;
        const group = document.createElement("h3");
        group.textContent = family;
        list.append(group);
      }
      const button = document.createElement("button");
      button.textContent = (s[id] ? "✓ " : "＋ ") + name;
      button.onclick = () => {
        init();
        dialog.close();
        edit({ [id]: s[id] || 65 });
      };
      list.append(button);
    }
    if (!list.childElementCount) list.textContent = "No matching sounds.";
  }
  search.oninput = populate;
  populate();
  search.focus();
};
$("#mix").onclick = () => {
  const article = panel(
    "Mixer",
    band?.events
      ? "<p>Song sets the recording volume. The band follows notes and timing detected on this device.</p>"
      : "<p>Tempo and instrument edits affect the band.</p>",
  );
  for (const [k, [min, max]] of Object.entries(ranges)) {
    if (
      extraParts.includes(k) &&
      !s[k] &&
      !band?.events?.some((e) => e.part === k) &&
      !band?.channels[k]
    )
      continue;
    if (band?.events && k === "bpm") continue;
    const label = document.createElement("label"),
      input = document.createElement("input");
    label.textContent = labelFor(k);
    Object.assign(input, {
      type: "range",
      min,
      max,
      value: s[k],
      step: k === "wind" ? 0.1 : 1,
    });
    input.dataset.param = k;
    input.oninput = () => {
      s[k] = +input.value;
      render();
    };
    if (band?.events && parts.includes(k) && !["song", "loop"].includes(k))
      input.disabled = !band.events.some((e) => e.part === k);
    if (["song", "loop"].includes(k)) input.disabled = !band?.buffers[k];
    label.append(input);
    if (instruments.includes(k) && band?.channels[k]) {
      const strip = document.createElement("div");
      strip.className = "strip";
      const mute = document.createElement("button");
      const status = document.createElement("span");
      status.dataset.bank = k;
      let prior = s[k] || 65;
      const sync = () => (mute.textContent = s[k] ? "Mute" : "Unmute");
      mute.onclick = () => {
        if (s[k]) prior = s[k];
        edit({ [k]: s[k] ? 0 : prior });
        sync();
      };
      input.addEventListener("input", sync);
      sync();
      const echo = document.createElement("input");
      echo.type = "range";
      echo.min = 0;
      echo.max = 100;
      echo.value = band.sends[k].gain.value * 100;
      echo.setAttribute("aria-label", labelFor(k) + " echo");
      echo.oninput = () =>
        band.sends[k].gain.setTargetAtTime(
          echo.value / 100,
          band.c.currentTime,
          0.02,
        );
      strip.append(label, mute, "Echo", echo, status);
      article.append(strip);
    } else article.append(label);
  }
  render();
  const reset = document.createElement("button");
  reset.textContent = band?.events ? "Return to Windward" : "Restore score";
  reset.onclick = () => {
    if (band?.events) {
      restoreWindward();
    } else edit({ reset: true });
    dialog.close();
  };
  article.append(reset);
};
function restoreWindward() {
  selectWorld();
  atlas.clear(band);
  play(false);
  cancelComposition();
  delete band.events;
  delete band.detected;
  band.tuning = 0;
  delete band.buffers.song;
  history.length = 0;
  Object.assign(s, defaults);
  render();
  report("Windward score restored");
}
let pending = null;
const composeButton = $("#compose");
function cancelComposition() {
  if (!pending) return;
  pending.abort();
  pending = null;
  composeButton.textContent = "✦ Compose";
}
function applyArrangement(events, previousMix, direction) {
  if (!previousMix || previousMix.drumStyle === s.drumStyle)
    s.drumStyle = /brush/i.test(direction) ? "brushes" : "sticks";
  if (previousMix) {
    const extra = band.events.filter(
      (n) =>
        previousMix[n.part] === 0 &&
        s[n.part] > 0 &&
        !events.some((e) => e.part === n.part),
    );
    if (extra.length) {
      events = [...events, ...extra].sort((a, b) => a.time - b.time);
      layered.add(events);
    }
  }
  const voices = new Set(events.map((e) => e.part));
  for (const k of instruments) {
    if (previousMix && s[k] !== previousMix[k]) continue;
    s[k] = voices.has(k)
      ? k === "violin"
        ? 70
        : k === "saxophone"
          ? 80
          : k === "lead"
            ? 42
            : 58
      : 0;
  }
  band.update();
  band.replaceScore(events);
  render();
}
function showScore(events, cached = false) {
  const start = events[0].time;
  report(
    (cached ? "Saved Helium score" : "Helium") +
      " · " +
      events.length +
      " notes · " +
      [...new Set(events.map((e) => e.part))].map(labelFor).join(" · ") +
      (start > 3 ? " · First entry at " + start.toFixed(1) + "s" : ""),
  );
}
composeButton.onclick = () => {
  if (pending) {
    cancelComposition();
    return report(
      "Stopped waiting for Helium. Undo restores the previous arrangement.",
    );
  }
  atlas.loop(band);
  const buffer = band.buffers.song,
    detected = band.detected;
  const article = panel(
    "Compose around my song",
    `
 <p>Compose replaces the band. Press Play to listen when ready. To add a single instrument, use chat or voice.</p>
 <label>Original song<input id="original-title" maxlength="90" placeholder="The Path of the Wind"></label>
 <label>Artist<input id="original-artist" maxlength="70" placeholder="Joe Hisaishi"></label>
 <p>Optional context for Helium. Your recording sets the key and timing.</p>
 <textarea aria-label="Musical direction" maxlength="400" rows="4"></textarea>
 <p>Send to Helium shares audio, song details, timing cues and instructions with Google. API charges apply.</p>
 <button id="send-score">Send to Helium</button><button id="preview-score">Local only</button>`,
  );
  for (const key of ["title", "artist"]) {
    const input = $("#original-" + key);
    input.value = band.reference[key] || "";
    input.oninput = () => (band.reference[key] = input.value);
  }
  const field = article.querySelector("textarea");
  field.value =
    $("#prompt").value.trim() ||
    atlas.direction() ||
    "Write warm string harmonies, a sparse moving bass and a flute-like answering melody in the gaps.";
  const submit = async (remote) => {
    const text = field.value.trim();
    if (!text) return field.focus();
    dialog.close();
    if (remote && buffer.duration > 300)
      return report("Choose a clip up to five minutes for Helium.");
    const reference = JSON.stringify(band.reference);
    const saved = remote && cachedScore(buffer, text, reference);
    if (saved) {
      if (band.events !== saved) {
        remember();
        applyArrangement(saved, null, text);
      }
      return showScore(saved, true);
    }
    const draft = remote && !band.running ? [] : sketch(detected, text);
    if (draft.length) {
      previews.add(draft);
      remember();
      applyArrangement(draft, null, text);
    }
    if (!remote)
      return report(
        draft.length
          ? "Local preview · Undo to revert"
          : "No clear notes for a local preview.",
      );
    const mix = { ...s };
    const controller = (pending = new AbortController());
    composeButton.textContent = "Cancel Helium";
    report(
      (draft.length ? "Local preview ready · " : "") +
        "Helium is writing parts…",
    );
    try {
      const events = await composeParts(
        buffer,
        detected,
        text,
        controller.signal,
        reference,
      );
      if (pending !== controller || buffer !== band.buffers.song) return;
      if (!draft.length || band.events !== draft) remember();
      applyArrangement(events, mix, text);

      showScore(events);
    } catch (error) {
      if (pending === controller)
        report(error.message + (draft.length ? " Local preview kept." : ""));
    } finally {
      if (pending === controller) {
        pending = null;
        composeButton.textContent = "✦ Compose";
      }
    }
  };
  $("#send-score").onclick = () => submit(true);
  $("#preview-score").onclick = () => submit(false);
};
function install(buffer, { notes: events, beats, cents }, title, id) {
  selectWorld(buffer, id);
  const b = init();
  atlas.clear(b);
  lastInstrument = undefined;
  events.beats = beats;
  b.tuning = cents;
  play(false);
  cancelComposition();
  b.buffers.song = buffer;
  b.reference = {};
  b.detected = events;
  b.events = sketch(events, "", ["keys", "lead", "strings", "drums", "bass"]);
  b.initialScore = b.events;
  songName = title.slice(0, 44);
  history.length = 0;
  Object.assign(s, importMix, {
    filter: defaults.filter,
    riff: [],
    melody: [],
    chords: "",
  });
  render();
}
$("#import").onclick = () => $("#file").click();
$("#file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  try {
    const b = init();
    $("#atlas").disabled = $("#import").disabled = true;
    lastInstrument = undefined;
    play(false);
    cancelComposition();
    report("Listening for notes and timing on this device…");
    const bytes = await file.arrayBuffer();
    const id = await recordingId(bytes);
    const buffer = await b.c.decodeAudioData(bytes);
    install(buffer, await analyze(buffer), file.name, id);
    report(
      b.detected.length
        ? "Ready · Compose a full score, or type or say “add saxophone”."
        : "Ready · No clear notes detected. Try Compose or Play song.",
    );
  } catch {
    report("Could not decode or analyze this file. Try an MP3 or WAV.");
  } finally {
    $("#atlas").disabled = $("#import").disabled = false;
  }
};
$("#jam").onclick = async () => {
  if (live) return report("Stop voice control before starting Jam.");
  const b = init();
  if (b.stream) {
    b.disconnect();
    pressed("#jam", false);
    report("Mic off · recent playing available in this tab");
    return;
  }
  $("#jam").disabled = true;
  try {
    await b.listen();
    if (live) return b.disconnect();
    pressed("#jam", true);
    edit({ drums: 40, bass: 55, keys: 45 });
    report(
      "Mic on · Play single notes with headphones. Try “loop last 4 seconds”.",
    );
  } catch {
    report("Allow microphone access to jam.");
  } finally {
    $("#jam").disabled = false;
  }
};
$("#live").onclick = () => {
  if (live) return live.close();
  const article = panel(
    "Gemini Live",
    "<p>Try “add a saxophone”, “make it darker” or “let it snow”. Voice control turns off the Jam mic. Saved takes exclude microphone audio and Jam loops. Changes are confirmed on screen. Gemini won’t talk over your music. Chat stays separate. Google receives microphone audio while connected. API charges may apply. Use headphones.</p><p>Requires the local Formant server and GEMINI_API_KEY in .env.</p><button>Connect microphone</button>",
  );
  article.querySelector("button").onclick = async () => {
    dialog.close();
    init();
    if (band.stream) {
      band.disconnect();
      pressed("#jam", false);
    }
    const session = (live = new StationLive(
      null,
      (msg) => {
        if (session.ready) $("#live").textContent = "● Listening · Stop";
        report(msg);
      },
      () => {},
      (msg) => {
        voice?.getTracks().forEach((t) => t.stop());
        voice = null;
        $("#heard").textContent = "";
        live = null;
        pressed("#live", false);
        $("#live").textContent = "Voice · Gemini Live";
        report(msg);
      },
      {
        silent: true,
        heard(fragment) {
          const now = performance.now();
          if (!this.lastWord || now - this.lastWord > 1800 || this.handled) {
            this.applied = 0;
            this.words = "";
            this.handled = false;
          }
          this.words += fragment;
          this.lastWord = now;
          $("#heard").textContent = "Heard · " + this.words.slice(-150);
          clearTimeout(this.timer);
          const song = band.buffers.song;
          this.timer = setTimeout(() => {
            if (session.closed || song !== band.buffers.song || this.handled)
              return;
            const command = this.words.toLowerCase();
            if (/\b(don't|do not|dont|never)\b/.test(command)) return;
            if (
              /\b(add|bring|play|give|put|introduce|replace|swap|layer|mute|unmute|drop|remove|stop|pause|undo|quieter|softer|louder|lower|turn|more|less|take out|make|dark|darker|brighter|night|sunset|daylight|rain|snow|fog|wind|clear|sunny|dim|let)\b/.test(
                command,
              )
            ) {
              this.applied = performance.now();
              this.handled = !!local(
                command
                  .replace(/take out/, "remove")
                  .replace(/turn (.*?) down/, "lower $1")
                  .replace(/turn (.*?) up/, "more $1"),
              );
            }
          }, 650);
        },
        instruction:
          "You are the voice controller inside Formant Living Studio, in the active Windward music project. All requests refer to the current song. Never ask which app or project. Use violin for a solo violin or fiddle, distinct from strings. Use light night for darker, dusk for sunset, day for brighter. Set weather to rain, snow, fog or clear and wind from 0 to 4. Scene edits must omit play and all audio fields. Ignore music and silence. Call edit_studio for each spoken change. Use layers to add any General MIDI sound or replace instruments, selecting exact IDs from the tool description. Add missing instruments by setting their volume. For sax or saxophone set saxophone to 80, never lead. Preserve all other parts. Uploaded music supports new instruments and mix changes during playback. Keep replies brief. Instrument values are volumes 0-100. Invent chord progressions and lead MIDI melodies when requested. A low filter sounds underwater. Song is a single uneditable imported mix. Loop requires Jam mic. Only change requested parameters. Initial state " +
          JSON.stringify(studioState()),
        tool: {
          name: "edit_studio",
          description:
            "Add or mute instruments and change the landscape. For sax use saxophone. For violin use violin. Empty object reads the current state.",
          parameters: { type: "OBJECT", properties },
        },
        invoke(name, args) {
          if (name !== "edit_studio") return { error: "Unknown action" };
          if (Object.keys(args).length) {
            clearTimeout(this.timer);
            if (
              !this.handled ||
              !this.applied ||
              performance.now() - this.applied > 4000
            )
              edit(args);
            this.handled = true;
          }
          return {
            state: studioState(),
            playing: !!band.running,
            result: $("output").textContent,
          };
        },
      },
    ));
    report("Connecting to Gemini Live…");
    pressed("#live", true);
    $("#live").textContent = "Connecting…";
    try {
      await session.connect(async () => {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        if (session.closed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        return (voice = stream);
      });
    } catch (e) {
      session.close(e.message);
    }
  };
};
$("#hands").onclick = async () => {
  if (camera) {
    camera.getTracks().forEach((t) => t.stop());
    camera = null;
    pressed("#hands", false);
    report("Gestures off");
    return;
  }
  $("#hands").disabled = true;
  try {
    report("Loading hand tracking…");
    tracker ??= await loadTracker();
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    const stream = (camera = await navigator.mediaDevices.getUserMedia({
      video: true,
    }));
    video.srcObject = stream;
    await video.play();
    pressed("#hands", true);
    report(
      "Camera on · Raise a hand to brighten the sound. Spread hands for stereo width. Make a fist to loop 4 seconds.",
    );
    let closed = false;
    function track() {
      if (camera !== stream) return;
      const hands = tracker.detectForVideo(video, performance.now()).landmarks;
      const hand = hands[0];
      if (hands.length === 2)
        s.width = Math.min(100, Math.abs(hand[9].x - hands[1][9].x) * 145);
      if (hand) {
        s.filter = Math.round(
          Math.min(100, Math.max(0, (1 - hand[9].y) * 100)),
        );
        band?.update();
        const fist = [8, 12, 16, 20].every((i) => hand[i].y > hand[i - 2].y);
        if (fist && !closed) edit({ seconds: 4 });
        closed = fist;
      }
      setTimeout(track, 90);
    }
    track();
  } catch {
    camera?.getTracks().forEach((t) => t.stop());
    camera = null;
    report("Gestures need camera access and the online hand tracking model.");
  } finally {
    $("#hands").disabled = false;
  }
};
$("#record").onclick = async () => {
  const btn = $("#record");
  btn.disabled = true;
  try {
    if (stopTake) {
      screenTrack.onended = null;
      const finish = stopTake;
      stopTake = null;
      btn.innerHTML = "<i></i> Record";
      pressed("#record", false);
      await finish();
      report("Saved in Gallery · Screen video and WAV downloads requested");
    } else {
      init();
      if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder)
        return report("Screen recording unavailable. Open in desktop Chrome.");
      report("Choose the Windward tab to record the studio and its music.");
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "browser", frameRate: { ideal: 30, max: 30 } },
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        surfaceSwitching: "exclude",
        monitorTypeSurfaces: "exclude",
      });
      screenTrack = display.getVideoTracks()[0];
      if (!screenTrack || screenTrack.readyState === "ended")
        return report("Sharing ended before recording started.");
      stopTake = await record(band, canvas, screenTrack);
      screenTrack.onended = () => {
        if (stopTake) btn.click();
      };
      pressed("#record", true);
      btn.textContent = "Save take";
      report("Recording screen · Studio audio only · Save take to finish");
    }
  } catch (error) {
    report(
      error.name === "NotAllowedError" || error.name === "AbortError"
        ? "Screen sharing canceled or blocked. Choose the Windward tab to record."
        : "Recording failed. Check browser support and available storage.",
    );
  } finally {
    btn.disabled = false;
    if (!stopTake) {
      screenTrack?.stop();
      screenTrack = null;
    } else if (screenTrack.readyState === "ended") btn.click();
  }
};
$("#library").onclick = () =>
  gallery(panel("Gallery")).catch(() => report("Browser storage unavailable."));
$("#full").onclick = () => {
  document.body.classList.add("clean");
  document.documentElement.requestFullscreen?.().catch(() => {});
};
function exit() {
  document.body.classList.remove("clean");
  if (document.fullscreenElement) document.exitFullscreen();
}
canvas.onclick = exit;
document.onfullscreenchange = () => {
  if (!document.fullscreenElement) exit();
};
document.onkeydown = (e) => {
  if (e.key === "Escape" && !$("#sail").open) exit();
};
window.addEventListener("pagehide", () => {
  screenTrack?.stop();
  live?.close();
  camera?.getTracks().forEach((t) => t.stop());
  camera = null;
  if (band?.stream) band.disconnect();
});

$("#explore").onclick = () => sail(false);
$("#amber").onclick = () => sail(true);
function sail(amber, plan) {
  if (amber && pending)
    return report(
      "Finish or cancel the current composition before starting a voyage.",
    );
  const b = init();
  atlas.loop(b);
  const track = atlas.track();
  const world =
    track?.world ?? destination(b.detected, b.buffers.song.duration);
  if (!s.song && !amber) edit({ song: 85 });
  play(true);
  explore(b, world, track?.id, songName, play, edit, amber, plan);
  $("#sail").addEventListener(
    "close",
    () => {
      play(false);
      render();
      report("Back in the studio · Press Play to listen.");
    },
    { once: true },
  );
}

import { meadow } from "./valley-run.js";
$("#run").onclick = () => {
  const b = init();
  if (b.events && !b.detected.length)
    return report("No clear notes for the run. Try a different song.");
  play(true);
  let guest;
  atlas.loop(b);
  meadow(
    b,
    (id, name) => {
      const change = {};
      if (guest && guest !== id) change[guest] = 0;
      if (!s[id]) change[id] = 58;
      if (Object.keys(change).length) edit(change);
      if (change[id] && s[id]) guest = id;
      else if (guest !== id) guest = null;
      return s[id] ? name + " joins the run" : "No clear notes for " + name;
    },
    () => {
      play(false);
      report("Back in the studio · Press Play to listen.");
    },
  );
};
