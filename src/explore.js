import { coastalWorld } from "./coast.js";
import { lessonMap, lessonVoyage } from "./lessons.js";
import { amberTitle, amberVoyage } from "./amber.js";
import { lagoon, move, reach, distance } from "./lagoon.js";
import { lagoonView } from "./lagoon-view.js";

const $ = (id) => document.getElementById(id);
const clock = (t) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const directions = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];
const bearing = (p, q) =>
  directions[
    (Math.round((Math.atan2(q.y - p.y, q.x - p.x) * 4) / Math.PI) + 8) % 8
  ];
const keys = {
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
};

export function explore(b, world, id, title, play, edit, amber = false, plan) {
  const dialog = $("sail"),
    canvas = $("sea"),
    action = $("discover");
  const duration = b.buffers.song.duration;
  const seed = world.seed;
  const lessons = !!plan?.layout;
  $("recording-label").textContent = lessons
    ? plan.instrument
    : plan
      ? "Song"
      : "Piano";
  if (lessons) world = coastalWorld(world, plan);
  else if (amber)
    world = {
      ...world,
      name: plan?.title ?? amberTitle,
      region: plan ? 5 : 3,
      seed: 10,
      plan,
    };
  const { sites: normalSites, land } = lessons
    ? lessonMap(world.plan, seed, duration, b.detected)
    : lagoon(world, b.detected, duration);
  const checkpoint =
    (lessons
      ? plan.art
        ? "windward-illustrated-"
        : "windward-listening-"
      : plan
        ? "windward-world-"
        : amber
          ? "windward-amber-"
          : "windward-sail-") +
    (id ?? "import") +
    "-" +
    seed;
  const found = new Set();
  try {
    const mask = Number(localStorage.getItem(checkpoint));
    normalSites.forEach((_, i) => {
      if (mask & (1 << i)) found.add(i);
    });
  } catch {} // Private browsing can disable progress storage.
  const controller = new AbortController();
  const on = (el, type, fn) =>
    el.addEventListener(type, fn, { signal: controller.signal });
  const voyage = lessons
    ? lessonVoyage(b, plan, normalSites, found, play, on, checkpoint, () =>
        position(),
      )
    : amber
      ? amberVoyage(b, checkpoint, found, play, on, plan)
      : null;
  const sites = voyage?.sites ?? normalSites;
  const down = new Set(),
    bins = new Uint8Array(128);
  let p = { x: 0, y: 0 },
    heading = 0,
    goal = null,
    paused = 0,
    frame,
    last = performance.now(),
    active = -1;
  const near = () => sites.findIndex((site) => distance(p, site) <= reach);
  const home = () => distance(p, land[0]) < 158;
  const position = () =>
    voyage?.excerpt
      ? voyage.excerpt.time()
      : voyage?.finished
        ? duration
        : b.running
          ? Math.max(0, b.c.currentTime - b.startTime) % duration
          : paused;
  const next = () =>
    sites
      .filter((_, i) => !found.has(i))
      .sort((a, c) => distance(p, a) - distance(p, c))[0] ?? land[0];
  const piano = b.detected.filter((e) => e.part === "keys");
  const hasNotes = piano.length > 0;
  const voices = ["lead", "drums", "bass"];
  const recruit = $("recruit");
  function toggle(part) {
    if (!b.running) play(true, paused);
    const volume = b.s[part] ? 0 : 38;
    edit({
      [part]: volume,
      ...(part === "drums" && volume ? { drumStyle: "brushes" } : {}),
    });
    update();
  }
  function join() {
    const i = near();
    if (lessons) return voyage.activate(i, 0.75);
    if (voyage) return voyage.toggle(i);
    if (hasNotes && found.has(i)) toggle(voices[i]);
  }
  $("isle").textContent = world.name;
  $("steer").textContent = matchMedia("(pointer:coarse)").matches
    ? "Tap water to sail · Drag to steer · Tap the action near a buoy"
    : "WASD / arrows or tap water · E to interact · F for band · Esc to leave";
  if (lessons)
    $("steer").textContent =
      "Sail to a landmark to listen · E to replay · Esc to leave";
  dialog.showModal();
  const view = lagoonView(canvas, world, land, sites, piano, voyage);
  function interact() {
    const i = near();
    if (lessons) {
      if (i >= 0) {
        stop();
        active = i;
        voyage.activate(i);
      }
      return;
    }
    if (i >= 0) {
      goal = null;
      found.add(i);
      try {
        localStorage.setItem(
          checkpoint,
          String([...found].reduce((m, j) => m | (1 << j), 0)),
        );
      } catch {}
      active = i;
      if (voyage) voyage.activate(i, p);
      else {
        play(false);
        play(true, sites[i].offset);
      }
    } else if (home() && found.size === 3) {
      if (voyage) {
        stop();
        voyage.finaleStart();
      } else if (hasNotes) toggle("strings");
      else {
        play(false);
        play(true);
      }
    }
    update();
  }
  function update() {
    const i = near(),
      s = sites[i],
      q = next(),
      complete = found.size === sites.length;
    const route =
      bearing(p, q) +
      " " +
      (complete
        ? (plan?.beacon ?? "Lighthouse")
        : voyage
          ? q.name
          : "Gold buoy") +
      " · " +
      Math.ceil(distance(p, q) / 10) +
      " m";
    const label = s ? s.name + " " + s.detail + " · " + clock(s.time) : "";
    const atBeacon = complete && home();
    if (voyage) {
      voyage.hud(i, atBeacon, route, position());
      const timer =
        found.size +
        " / " +
        sites.length +
        " found · " +
        clock(position()) +
        " / " +
        clock(duration);
      if ($("found").textContent !== timer) $("found").textContent = timer;
      const button = voyage.excerpt
        ? "End clip"
        : b.running
          ? "Pause"
          : "Resume";
      if ($("listen").textContent !== button) $("listen").textContent = button;
      return;
    }
    action.disabled = !s && !atBeacon;
    recruit.hidden = !hasNotes || !found.has(i);
    if (!recruit.hidden) {
      const playing = !!b.s[voices[i]];
      const caption =
        (playing ? "Mute " : "Add ") + ["lead", "brushes", "bass"][i];
      if (recruit.textContent !== caption) {
        recruit.textContent = caption;
        recruit.setAttribute("aria-pressed", String(playing));
      }
    }
    const text = s
      ? (found.has(i) ? "Replay " : "Discover ") + label
      : atBeacon
        ? hasNotes
          ? b.s.strings
            ? "Mute strings"
            : "Join with strings"
          : "Replay from start"
        : "";
    const hint = atBeacon
      ? "Lighthouse lit · All three passages found"
      : s && !found.has(i)
        ? "Listen to this part of your performance"
        : s && found.has(i)
          ? "✓ " + label + "   /   " + route
          : route;
    for (const [el, value] of [
      [action, text],
      [$("bearing"), hint],
      [$("listen"), b.running ? "Pause" : "Resume"],
      [
        $("found"),
        found.size +
          " / " +
          sites.length +
          " found · " +
          clock(position()) +
          " / " +
          clock(duration),
      ],
    ]) {
      if (el.textContent !== value) el.textContent = value;
    }
  }
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let x = 0,
      y = 0;
    for (const key of down) {
      x += keys[key][0];
      y += keys[key][1];
    }
    if (goal) {
      x = goal.x - p.x;
      y = goal.y - p.y;
    }
    const d = Math.hypot(x, y);
    if (voyage?.finale || now < voyage?.anchorUntil) stop();
    else if (d) {
      const step = goal ? Math.min(d, dt * 210) : dt * 210;
      heading = Math.atan2(y, x);
      const after = move(p, (x / d) * step, (y / d) * step, land);
      if (goal && (d <= step || distance(p, after) < 0.01)) goal = null;
      p = after;
    }
    voyage?.updateSound(p, position());
    if (b.running || voyage?.excerpt) b.meter.getByteFrequencyData(bins);
    const level = b.running || voyage?.excerpt ? Math.max(...bins) / 255 : 0;
    view.draw(p, heading, goal, found, now / 1000, level, active, position());
    update();
    frame = requestAnimationFrame(tick);
  }
  function stop() {
    down.clear();
    goal = null;
  }
  on(window, "blur", stop);
  on(window, "keydown", (e) => {
    if (!dialog.open || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.target?.type === "range" && e.code.startsWith("Arrow")) return;
    if (Object.hasOwn(keys, e.code)) {
      e.preventDefault();
      goal = null;
      down.add(e.code);
    }
    if (e.code === "KeyF" && !e.repeat) join();
    if (e.code === "KeyE" && !e.repeat) {
      e.preventDefault();
      interact();
    }
  });
  on(window, "keyup", (e) => down.delete(e.code));
  function steer(e) {
    if (!e.isPrimary) return;
    down.clear();
    goal = view.target(e.clientX, e.clientY, p);
  }
  on(canvas, "pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    steer(e);
  });
  on(canvas, "pointermove", (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) steer(e);
  });
  on(canvas, "pointercancel", stop);
  on($("reset-voyage"), "click", () => {
    stop();
    play(false);
    found.clear();
    try {
      localStorage.removeItem(checkpoint);
      localStorage.removeItem(checkpoint + "-mix");
    } catch {}
    p = { x: 0, y: 0 };
    heading = paused = 0;
    active = -1;
    voyage?.reset();
    view.reset();
    play(true);
    update();
  });
  on(action, "click", interact);
  on(recruit, "click", join);
  on($("listen"), "click", () => {
    if (voyage?.excerpt) {
      voyage.stop();
      update();
      return;
    }
    if (b.running) {
      paused = position();
      play(false);
    } else {
      play(true, paused);
      if (voyage?.finale) voyage.finishSource();
    }
    update();
  });
  on($("dock"), "click", () => dialog.close());
  on(dialog, "close", () => {
    cancelAnimationFrame(frame);
    controller.abort();
    voyage?.close();
  });
  $("found").title = title;
  update();
  frame = requestAnimationFrame(tick);
}
