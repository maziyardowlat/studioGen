import test from "node:test";
import assert from "node:assert/strict";
import { amberSites, amberMix, beacon, tideBell } from "../src/amber.js";
import { lagoon, distance, reach } from "../src/lagoon.js";

test("the saved Amber Drift cues leave a lead-in on the original recording", () => {
  const { sites, cue, start } = amberSites(27.351625, [
    { part: "keys", pitch: 69, time: 2.1 },
    { part: "bass", pitch: 45, time: 2 },
  ]);
  assert.deepEqual(
    sites.map((s) => s.name),
    ["The Slipstream Arch", "Sunken Bell Buoy", "Sea-Glass Shoals"],
  );
  assert.deepEqual(
    sites.map((s) => s.time),
    [2, 10, 18],
  );
  assert.deepEqual(
    sites.map((s) => s.offset),
    [1, 9, 17],
  );
  assert.deepEqual(sites[0].phrase, [69]);
  assert.equal(cue, 24);
  assert.equal(start, 22);
});

test("short and long recordings keep all encounters and the beacon in range", () => {
  for (const seconds of [1, 8, 25, 30, 120, 300]) {
    const { sites, cue, start } = amberSites(seconds, []);
    let last = 0;
    for (const s of sites) {
      assert.ok(s.offset > last && s.offset < s.time);
      last = s.time;
    }
    assert.ok(start > last && start < cue && cue < seconds);
  }
});

test("Amber landmarks are clear of the lagoon terrain even with high notes", () => {
  const { land } = lagoon({ seed: 10, contour: Array(48).fill(127) }, [], 27);
  for (const site of amberSites(27, []).sites) {
    for (const island of land)
      assert.ok(distance(site, island) > island.r + reach + 17);
  }
});

test("all eight lighthouse mixes preserve piano and pair brushes with bass", () => {
  for (let mask = 0; mask < 8; mask++) {
    const mix = amberMix(mask);
    assert.equal("song" in mix, false);
    assert.equal(mix.drumStyle, "brushes");
    assert.equal(!!mix.strings, !!(mask & 1));
    assert.equal(!!mix.bass, !!(mask & 2));
    assert.equal(!!mix.drums, !!mix.bass);
    assert.equal(!!mix.lead, !!(mask & 4));
    assert.equal(
      beacon(mask).name,
      ["Amber", "Amber", "Teal", "Teal", "Amber", "Amber", "Teal", "Dawn-gold"][
        mask
      ],
    );
  }
});

test("bronze partials share the performance clock and release their voices", () => {
  const starts = [],
    stops = [],
    voices = new Set();
  const c = {
    createGain: () => ({
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {},
    }),
    createOscillator: () => ({
      frequency: {},
      connect: (g) => g,
      start: (t) => starts.push(t),
      stop: (t) => stops.push(t),
    }),
  };
  tideBell({ c, voices }, 3.25);
  assert.equal(voices.size, 4);
  assert.ok(starts.every((t) => t === 3.25));
  assert.ok(stops.every((t) => t > 3.25 && t < 6.5));
  for (const voice of voices) voice.onended();
  assert.equal(voices.size, 0);
});
