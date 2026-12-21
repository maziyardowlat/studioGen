import { test } from "node:test";
import assert from "node:assert/strict";
import { drawing } from "../server/illustration.js";
import { readLessons } from "../server/lessons.js";
import { illustratedShallows as world, shallows } from "../src/shallows.js";
import { coastalWorld } from "../src/coast.js";
import { lessonMap } from "../src/lessons.js";
import { distance } from "../src/lagoon.js";

const input = {
  ...world,
  lessons: world.sites.map((s) => ({ ...s, place: s.name })),
};
test("landmarks are composed from the supplied paths without a preset ID", () => {
  const plan = readLessons(input, 13.44, "Guitar");
  assert.deepEqual(plan, world);
  const coast = coastalWorld({ seed: 1 }, plan);
  assert.equal(coast.plan.sites[0].landmark, plan.sites[0].drawing);
  assert.equal(coastalWorld({}, shallows).plan.sites[0].landmark, "harbor");
  const other = structuredClone(input);
  other.lessons[0].drawing[0] = [
    "#0ffbb1",
    "M12 16 Q48 2 96 140 H10 Z",
    "float",
  ];
  assert.deepEqual(
    readLessons(other, 13.44).sites[0].drawing[0],
    other.lessons[0].drawing[0],
  );
  other.lessons[1].drawing = other.lessons[0].drawing;
  assert.equal(readLessons(other, 13.44), null);
});
test("only bounded filled geometry enters an illustrated plan", () => {
  for (const invalid of [
    "<svg/>",
    "M0 0 L999 80Z",
    "M40 12 L5",
    "M2 4 Q0 3Z",
    "M2 4" + " L2 4".repeat(200),
  ]) {
    assert.equal(drawing([["#ddbbff", invalid]]), null);
  }
  assert.equal(drawing([["url(any)", "M0 0 L5 5 Z"]]), null);
  assert.equal(drawing(Array(40).fill(world.art.grove[0])), null);
  assert.equal(
    readLessons({ ...input, art: { ...world.art, drift: [] } }, 13.44),
    null,
  );
});
test("custom positions stay navigable and overlapping positions use the fallback route", () => {
  const map = lessonMap(world, 1, 13.44, []);
  assert.deepEqual(
    map.sites.map((s) => [s.x, s.y]),
    world.sites.map((s) => s.at),
  );
  for (const s of map.sites)
    for (let t = 0; t <= 1; t += 0.01)
      for (const rock of map.land)
        assert.ok(distance({ x: s.x * t, y: s.y * t }, rock) > rock.r + 17);
  const bad = structuredClone(world);
  bad.sites[1].at = bad.sites[0].at;
  const { sites } = lessonMap(bad, 1, 13.44, []);
  assert.ok(distance(sites[0], sites[1]) > 260);
});
