import test from "node:test";
import assert from "node:assert/strict";
import { destination, port, regions } from "../src/archipelago.js";

function phrase(count, pitch) {
  return Array.from({ length: count }, (_, i) => ({
    part: "keys",
    pitch,
    time: (i * 10) / count,
  }));
}

test("the same piano phrase draws the same island even with additional backing parts", () => {
  const notes = phrase(10, 67);
  const original = destination(notes, 10);
  assert.deepEqual(
    destination([...notes, { part: "bass", pitch: 30, time: 1 }], 10),
    original,
  );
  assert.notEqual(destination(phrase(10, 68), 10).seed, original.seed);
});

test("the skyline follows the highest pitch in each time window including the final note", () => {
  const notes = [
    [0, 62],
    [0, 77],
    [5, 65],
    [10, 52],
  ].map(([time, pitch]) => ({ part: "keys", time, pitch }));
  const { contour } = destination(notes, 10);
  assert.equal(contour.length, 48);
  assert.deepEqual([contour[0], contour[24], contour[47]], [77, 65, 52]);
});

test("sparse, moderate and busy passages in low and high registers visit six climates", () => {
  const climates = [10, 30, 50].flatMap((n) =>
    [51, 70].map((p) => destination(phrase(n, p), 10).region),
  );
  assert.equal(new Set(climates).size, 6);
  for (const id of climates) assert.ok(regions[id].direction);
});

test("a collection of similar songs spans the map then gets distinct names", () => {
  const used = [],
    names = new Set();
  for (let i = 0; i < 24; i++) {
    const world = destination(phrase(40, 61), 10, used);
    used.push(world.region);
    names.add(world.name);
  }
  assert.equal(new Set(used.slice(0, 6)).size, 6);
  assert.equal(names.size, 24);
});

test("a recording with no detected piano notes still gets a playable destination", () => {
  const world = destination([], 15.4);
  assert.equal(world.notes, 0);
  assert.ok(regions[world.region]);
  assert.ok(world.contour.every((value) => value === 0));
});

test("island controls stay separate on a small mobile map", () => {
  for (let count = 1; count <= 6; count++) {
    for (let i = 0; i < count; i++) {
      const [x, y] = port(i, count);
      assert.ok(x > 6 && x < 94 && y > 12 && y < 88);
      for (let j = 0; j < i; j++) {
        const [a, b] = port(j, count);
        assert.ok(Math.hypot((x - a) * 2.7, (y - b) * 1.44) > 34);
      }
    }
  }
});

import { coastalWorld } from "../src/coast.js";
import { shallows } from "../src/shallows.js";

test("Sunlit Shallows overrides the rainy cover without changing the stored album island", () => {
  const island = destination(phrase(50, 51), 10);
  const original = structuredClone(island);
  const scene = coastalWorld(island, shallows);
  assert.equal(regions[scene.region].weather, "clear");
  assert.equal(scene.name, "Sunlit Shallows");
  assert.deepEqual(
    scene.plan.sites.map((s) => s.landmark),
    ["harbor", "reef", "arch", "light"],
  );
  assert.deepEqual(island, original);
  assert.equal(coastalWorld(island, null), island);
});
