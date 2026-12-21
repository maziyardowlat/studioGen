import { soundscape } from "./amber-audio.js";
// Adapted from the saved Helium plan for IMG_4572. No model or network needed.
export const amberTitle = "Amber Drift Lagoon";
const encounters = [
  [
    "The Slipstream Arch",
    2,
    "Unfurl brass sail",
    "Sail",
    "The rising arpeggio catches your sail. Apricot light spills across the water.",
  ],
  [
    "Sunken Bell Buoy",
    10,
    "Drop anchor",
    "Tide bell",
    "The bronze bell answers the chords. Brushes and upright bass settle the tide.",
  ],
  [
    "Sea-Glass Shoals",
    18,
    "Release lantern",
    "Lantern",
    "A flute follows the high notes. Fireflies gather in your wake.",
  ],
];
export function amberSites(duration, notes, plan) {
  // Keep the saved cues on the original performance. Fit them to other recordings.
  const scale =
    Math.abs(duration - 27.351625) < 0.25 ? 1 : duration / 27.351625;
  const sites = encounters.map(([name, second, action, label, story], i) => {
    const generated = plan?.sites[i];
    const time = generated?.time ?? second * scale;
    const a = 0.18 + (i * 2 * Math.PI) / 3;
    return {
      name: generated?.name ?? name,
      time,
      action: generated?.action ?? action,
      label,
      story: generated?.story ?? story,
      hint: generated?.hint,
      offset: Math.max(0, time - Math.min(scale, 1)),
      x: Math.cos(a) * 560,
      y: Math.sin(a) * 560,
      phrase: notes
        .filter((n) => n.part === "keys" && Math.abs(n.time - time) < 2)
        .slice(0, 18)
        .map((n) => n.pitch),
    };
  });
  const cue = plan?.cue ?? 24 * scale;
  return { sites, cue, start: Math.max(0, cue - Math.min(2 * scale, 2)) };
}
export function beacon(mask) {
  if (mask === 7)
    return {
      name: "Dawn-gold",
      color: "#ffeb8b",
      ending: "Sail, bell and lantern meet in the first light of day.",
    };
  if (mask & 2)
    return {
      name: "Teal",
      color: "#56ffe0",
      ending: "The tide bell stills the sea. A ribbon of teal leads you home.",
    };
  return {
    name: "Amber",
    color: "#ff9945",
    ending: "The last chord leaves a warm amber path across the water.",
  };
}
export function amberMix(mask) {
  return {
    strings: mask & 1 ? 65 : 0,
    drums: mask & 2 ? 76 : 0,
    bass: mask & 2 ? 67 : 0,
    lead: mask & 4 ? 74 : 0,
    drumStyle: "brushes",
  };
}
export function tideBell(b, time, destination = b.master) {
  const c = b.c;
  // A quiet bronze strike with inharmonic partials. Follow the same stop/seek
  // lifecycle as scheduled notes in the band.
  for (const [ratio, amp] of [
    [1, 0.056],
    [2.01, 0.022],
    [2.76, 0.013],
    [4.07, 0.008],
  ]) {
    const o = c.createOscillator(),
      g = c.createGain();
    o.frequency.value = 330 * ratio;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(amp, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 3 / Math.sqrt(ratio));
    o.connect(g).connect(destination);
    b.voices.add(o);
    o.onended = () => b.voices.delete(o);
    o.start(time);
    o.stop(time + 3.1);
  }
}

export function amberVoyage(b, checkpoint, found, play, on, plan) {
  function result(mask) {
    const outcome = beacon(mask);
    if (plan) outcome.ending = plan.endings[mask === 7 ? 2 : mask & 2 ? 1 : 0];
    return outcome;
  }
  const { sites, cue, start } = amberSites(
    b.buffers.song.duration,
    b.detected,
    plan,
  );
  const $ = (id) => document.getElementById(id);
  const story = $("story"),
    choices = $("choices");
  const switches = Array.from(choices.children);
  const original = {
    events: b.events,
    mix: Object.fromEntries(Object.keys(amberMix(0)).map((k) => [k, b.s[k]])),
  };
  const visited = () => [...found].reduce((mask, i) => mask | (1 << i), 0);
  const state = {
    sites,
    mask: 0,
    anchorUntil: 0,
    launch: null,
    ending: null,
    finale: false,
    finished: false,
  };
  let message =
    plan?.mission ??
    "Find the arch, bell and shoals. Bring their music back to the lighthouse.";
  let until = performance.now() + 7000;
  try {
    state.mask = Number(localStorage.getItem(checkpoint + "-mix")) & visited();
  } catch {}
  const audio = soundscape(b, state, cue);
  b.amber = true;
  const parts = ["strings", "drums", "bass", "lead"];
  function updateSound(p, pos) {
    audio.update(p, pos);
    if (!b.running) return;
    // Leave room for each new layer and for the closing brass swell.
    const amount =
      audio.level(pos) * (state.finale ? 0.72 : state.mask === 7 ? 0.86 : 1);
    for (const part of parts) {
      const target = (b.s[part] / 100) * amount;
      b.channels[part].gain.setTargetAtTime(target, b.c.currentTime, 0.15);
    }
  }
  function mix() {
    Object.assign(b.s, amberMix(state.mask));
    b.update();
    switches.forEach((button, i) =>
      button.setAttribute("aria-pressed", !!(state.mask & (1 << i))),
    );
    try {
      localStorage.setItem(checkpoint + "-mix", String(state.mask));
    } catch {}
  }
  mix();
  // Use the locally sketched parts for the quest and leave any studio score intact.
  const isQuestPart = (e) => parts.includes(e.part);
  const backing = original.events.filter((e) => !isQuestPart(e));
  b.replaceScore(
    [...backing, ...b.initialScore.filter(isQuestPart)].sort(
      (a, b) => a.time - b.time,
    ),
  );
  function toggle(i) {
    if (!found.has(i) || state.finale) return;
    state.mask ^= 1 << i;
    state.ending = null;
    mix();
    until = 0;
  }
  switches.forEach((button, i) => on(button, "click", () => toggle(i)));
  function activate(i, p) {
    const site = sites[i];
    state.mask |= 1 << i;
    state.ending = null;
    mix();
    play(false);
    play(true, site.offset);
    audio.transport(site.offset);
    audio.accent(i, p);
    const now = performance.now();
    if (i === 1) {
      state.anchorUntil = now + 1450;
      tideBell(b, b.startTime + site.time, audio.bus);
    }
    if (i === 2) state.launch = { ...p, time: now / 1000 };
    message = site.story;
    until = now + 4600;
  }
  function finishSource() {
    const source = b.sources.song;
    source.loop = false;
    source.onended = () => {
      if (b.sources.song !== source || !state.finale) return;
      state.ending = result(state.mask);
      state.finished = true;
      play(false);
    };
  }
  function finale() {
    if (state.finale) {
      if (state.finished) {
        state.finale = false;
        state.finished = false;
        state.ending = null;
        play(true);
      }
      return;
    }
    state.finale = true;
    state.ending = null;
    play(false);
    play(true, start);
    audio.transport(start);
    finishSource();
  }
  function reset() {
    state.finished = state.finale = false;
    state.ending = null;
    state.anchorUntil = 0;
    state.mask = 0;
    state.launch = null;
    mix();
    message =
      plan?.mission ??
      "Find the arch, bell and shoals. Bring their music back to the lighthouse.";
    until = performance.now() + 5500;
  }
  function hud(i, atBeacon, route, pos) {
    if (state.finale && pos >= cue && !state.ending)
      state.ending = result(state.mask);
    const site = sites[i],
      seen = found.has(i);
    const locked = state.finale;
    const pick = atBeacon && !locked;
    const recruit = $("recruit"),
      action = $("discover");
    const set = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    choices.hidden = !pick;
    $("listen").hidden = state.finished;
    action.disabled = locked ? !state.finished : !site && !pick;
    recruit.hidden = locked || !seen;
    if (!recruit.hidden) {
      const enabled = !!(state.mask & (1 << i));
      set(recruit, (enabled ? "Mute " : "Add ") + site.label.toLowerCase());
      recruit.setAttribute("aria-pressed", enabled);
    }
    set(
      action,
      locked
        ? "Remix ending"
        : pick
          ? "Light the beacon"
          : (site?.action ?? ""),
    );
    const ending = state.ending;
    set(
      $("bearing"),
      locked
        ? ending
          ? ending.name + " · Voyage complete"
          : "Listen for the final bass note…"
        : pick
          ? "Choose your mix, then light the beacon"
          : site
            ? site.name + "  ·  " + (seen ? route : "Listen for the cue")
            : route,
    );
    const line = locked
      ? (ending?.ending ??
        "Your skiff glides home to " +
          (plan?.beacon ?? "the Lagoon Lighthouse") +
          ".")
      : pick
        ? "All three passages found"
        : site && !seen
          ? (site.hint ??
            [
              "Catch the rising arpeggio · strings",
              "Ring the bronze bell · brushes and bass",
              "Follow the high notes · flute and fireflies",
            ][i])
          : performance.now() < until
            ? message
            : "";
    story.hidden = !line;
    set(story, line);
  }
  function close() {
    state.finale = false;
    if (b.sources.song) {
      b.sources.song.onended = null;
      b.sources.song.loop = true;
    }
    audio.close();
    b.amber = false;
    Object.assign(b.s, original.mix);
    b.update();
    b.replaceScore(original.events);
    choices.hidden = story.hidden = true;
    $("listen").hidden = false;
  }
  return Object.assign(state, {
    reset,
    updateSound,
    toggle,
    activate,
    finaleStart: finale,
    finishSource,
    hud,
    close,
  });
}
