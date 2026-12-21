import { soundscape } from "./amber-audio.js";
import { distance, reach } from "./lagoon.js";

// Points follow a coastline, a stepped channel, or a winding river.
// The center stays open so the skiff can reach every landmark.
const paths = {
  arc: [
    [212, -172],
    [580, 175],
    [-315, 432],
    [-575, -238],
    [59, -640],
  ],
  crossing: [
    [-260, -155],
    [395, -405],
    [480, 128],
    [-485, 360],
    [144, 667],
  ],
  channel: [
    [255, 180],
    [-234, 347],
    [-587, -15],
    [-252, -497],
    [446, -476],
  ],
};
export function lessonMap(plan, seed, duration, notes) {
  const path = paths[plan.layout] ?? paths.channel;
  const mapped =
    plan.art &&
    plan.sites.every(
      (s, i) =>
        s.at &&
        plan.sites
          .slice(0, i)
          .every(
            (other) =>
              Math.hypot(s.at[0] - other.at[0], s.at[1] - other.at[1]) >= 260,
          ),
    );
  const mirror = mapped ? 1 : seed % 2 ? -1 : 1;
  const sites = plan.sites.map((s, i) => {
    const [x, y] = mapped ? s.at : path[i];
    const drift = mapped ? 0 : 65 * (s.time / duration - 0.5);
    return {
      ...s,
      x: mirror * (x + drift),
      y: y + drift,
      phrase: notes
        .filter((n) => n.part === "keys" && Math.abs(n.time - s.time) < 1)
        .slice(0, 18)
        .map((n) => n.pitch),
    };
  });
  const land = [];
  for (const [x, y, r] of [
    [-125, -375, 118],
    [-520, 60, 115],
    [210, 405, 107],
    [466, -334, 122],
    [-325, -665, 134],
    [740, -144, 128],
    [-700, 382, 172],
    [30, 758, 118],
    [568, 598, 176],
    [-765, -422, 97],
    [322, -742, 163],
    [-380, 715, 93],
  ]) {
    const rock = { x: x * mirror, y, r };
    if (
      sites.every((s) => {
        const f = Math.max(
          0,
          Math.min(1, (s.x * rock.x + s.y * rock.y) / (s.x * s.x + s.y * s.y)),
        );
        return distance({ x: s.x * f, y: s.y * f }, rock) > r + 36;
      })
    )
      land.push(rock);
  }
  return { sites, land };
}
export function duckLevel(d) {
  return 0.18 + 0.82 * Math.min(1, Math.max(0, (d - reach) / 150));
}
const $ = (id) => document.getElementById(id);
export function description(site) {
  if (site.detail) return site.listen + " " + site.detail;
  // Earlier saved designs only have a listening cue.
  if (/arpeggio balance/i.test(site.technique))
    return "The chord unfolds one note at a time. Listen for the low note still ringing as the brighter strings come in above it.";
  if (/rhythm echo/i.test(site.technique))
    return "The chord changes, but the spacing between the plucked notes stays nearly the same. That repeated pulse gives the phrase its rolling feel.";
  if (/sustain and release/i.test(site.technique))
    return "Listen past the last attack. The strings keep vibrating, so the notes blend together as the chord fades.";
  if (/pull.off/i.test(site.technique))
    return "Hear how the melody slips down without a distinct second attack? One possible explanation is a pull-off. The fretting finger releases the higher note, letting the lower one sound without another pick stroke.";
  return site.listen;
}
export function lessonVoyage(
  b,
  plan,
  sites,
  found,
  play,
  on,
  checkpoint,
  position,
) {
  const state = { sites, mask: 0, excerpt: null };
  const audio = soundscape(b, state, 0);
  const complete = () => found.size === sites.length;
  let duck = 1,
    near = -1,
    offset = 0,
    resume = false;
  const slow = $("recruit");
  $("sail").classList.add("listening");
  const heading = document.createElement("strong");
  heading.id = "passage";
  $("story").before(heading);
  function stop() {
    const clip = state.excerpt;
    if (!clip) return;
    state.excerpt = null;
    clip.gain.gain.setTargetAtTime(0, b.c.currentTime, 0.006);
    clip.source.stop(b.c.currentTime + 0.035);
    if (resume) {
      play(true, offset);
      b.master.gain.setTargetAtTime(0.18, b.c.currentTime, 0.02);
      duck = 0.18;
    }
  }
  function activate(i, rate = 1) {
    const s = sites[i];
    if (!s) return;
    if (state.excerpt) {
      const prev = state.excerpt;
      state.excerpt = null;
      prev.gain.gain.setTargetAtTime(0, b.c.currentTime, 0.006);
      prev.source.stop(b.c.currentTime + 0.035);
    } else {
      resume = b.running;
      offset = position();
      play(false);
      audio.transport(offset);
    }
    found.add(i);
    try {
      localStorage.setItem(
        checkpoint,
        String([...found].reduce((m, j) => m | (1 << j), 0)),
      );
    } catch {}
    const c = b.c;
    c.resume();
    const source = c.createBufferSource(),
      gain = c.createGain();
    source.buffer = b.buffers.song;
    source.playbackRate.value = rate;
    source.connect(gain).connect(b.filter);
    const start = Math.max(0, s.time - 0.85),
      end = Math.min(source.buffer.duration, s.time + 2.7);
    const t = c.currentTime + 0.06;
    state.excerpt = {
      source,
      gain,
      rate,
      site: i,
      time: () => start + Math.max(0, c.currentTime - t) * rate,
    };
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(b.s.song / 100, t + 0.02);
    gain.gain.setTargetAtTime(0, t + (end - start) / rate - 0.04, 0.008);
    source.start(t, start, end - start);
    source.onended = () => {
      gain.disconnect();
      if (state.excerpt?.source === source) stop();
    };
  }
  on($("piano-level"), "input", () =>
    state.excerpt?.gain.gain.setTargetAtTime(
      b.s.song / 100,
      b.c.currentTime,
      0.02,
    ),
  );
  function updateSound(p, pos) {
    const d = sites.map((s) => distance(p, s));
    const next = d.findIndex((v) => v <= reach);
    if (near !== next) {
      near = next;
      if (state.excerpt) stop();
      if (near >= 0 && b.running && !found.has(near)) activate(near);
    }
    if (state.excerpt) return;
    audio.update(p, pos);
    if (!b.running) {
      duck = null;
      return;
    }
    const gain = duckLevel(Math.min(...d));
    if (duck === null || Math.abs(gain - duck) > 0.004) {
      duck = gain;
      b.master.gain.setTargetAtTime(gain, b.c.currentTime, 0.12);
    }
  }
  function hud(i, home, route) {
    const s = sites[i],
      clip = state.excerpt;
    const set = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    $("discover").disabled = !s;
    slow.hidden = !s;
    slow.removeAttribute("aria-pressed");
    set(slow, "0.75×");
    set($("discover"), clip ? "▶ Replay" : s ? "▶ Hear passage" : "");
    set(
      $("bearing"),
      s
        ? s.name +
            " · " +
            s.time.toFixed(1) +
            "s" +
            (clip
              ? clip.rate === 1
                ? " · Playing solo"
                : " · Slower, lower pitch"
              : "")
        : complete()
          ? "All shores discovered"
          : route,
    );
    set(heading, s ? s.technique : "");
    set(
      $("story"),
      s ? description(s) : complete() ? plan.ending : plan.listeningNotes,
    );
    $("story").hidden = false;
  }
  function reset() {
    resume = false;
    stop();
    near = -1;
    duck = null;
  }
  function close() {
    reset();
    heading.remove();
    $("sail").classList.remove("listening");
    slow.hidden = $("story").hidden = true;
    audio.close();
    b.update();
    if (b.running) b.master.gain.setTargetAtTime(1, b.c.currentTime, 0.12);
  }
  return Object.assign(state, {
    activate,
    updateSound,
    hud,
    close,
    stop,
    reset,
  });
}
