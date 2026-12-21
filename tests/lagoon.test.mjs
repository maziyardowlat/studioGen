import test from "node:test";
import assert from "node:assert/strict";
import { destination } from "../src/archipelago.js";
import { distance, lagoon, move, radius, reach } from "../src/lagoon.js";

function recording() {
  return [
    [1, 48, 1],
    [3, 72, 1],
    [12, 65, 2],
    [16, 69, 0.8],
    [21, 55, 2],
    [25, 59, 1],
  ].map(([time, pitch, duration]) => ({ part: "keys", time, pitch, duration }));
}

test("the three clues point into different passages of the original performance", () => {
  const notes = recording();
  notes.push({ time: 2, part: "lead", pitch: 90, duration: 3 });
  const { sites } = lagoon(destination(notes, 30), notes, 30);
  assert.deepEqual(
    sites.map((s) => s.time),
    [3, 12, 21],
  );
  assert.deepEqual(
    sites.map((s) => s.detail),
    ["C5", "F4", "G3"],
  );
  for (const [i, s] of sites.entries()) {
    assert.ok(s.offset >= i * 10 && s.offset <= s.time);
    assert.ok(s.time - s.offset <= 1.201);
  }
});

test("unpitched recordings use time markers and avoid inventing pitches", () => {
  const { sites } = lagoon(destination([], 15), [], 15);
  assert.deepEqual(
    sites.map((s) => s.offset),
    [0, 5, 10],
  );
  assert.ok(sites.every((s) => !s.detail));
});

test("reloading reproduces the layout and a changed performance moves the sites", () => {
  const notes = recording();
  const layout = () => lagoon(destination(notes, 30), notes, 30);
  const first = layout();
  assert.deepEqual(first, layout());
  notes[1].pitch++;
  assert.notDeepEqual(
    first.sites.map((s) => s.x),
    layout().sites.map((s) => s.x),
  );
});

test("sites have navigable clearance and separate interaction zones across island rotations", () => {
  const notes = recording(),
    world = destination(notes, 30);
  for (let seed = 0; seed < 360; seed++) {
    const { sites, land } = lagoon({ ...world, seed }, notes, 30);
    for (const [i, s] of sites.entries()) {
      assert.ok(Math.hypot(s.x, s.y) + reach < radius);
      for (const l of land) assert.ok(distance(s, l) > l.r + 17 + reach);
      for (const other of sites.slice(i + 1))
        assert.ok(distance(s, other) > 2 * reach);
    }
  }
});

test("the player can stop, steer around the lighthouse and reach open water", () => {
  const notes = recording(),
    { land } = lagoon(destination(notes, 30), notes, 30);
  const start = { x: 0, y: 0 };
  assert.deepEqual(move(start, 0, 0, land), start);
  let p = start;
  for (let i = 0; i < 40; i++) p = move(p, 0, -5, land);
  assert.ok(p.y > -50 && p.y < 0);
  for (let i = 0; i < 24; i++) p = move(p, 5, 0, land);
  for (let i = 0; i < 40; i++) p = move(p, 0, -5, land);
  assert.ok(p.y < -200);
  assert.ok(
    Math.hypot(...Object.values(move({ x: radius, y: 0 }, 10, 0, land))) <=
      radius,
  );
});
