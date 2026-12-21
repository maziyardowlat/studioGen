import { test } from "node:test";
import assert from "node:assert/strict";
import { lessonPrompt, readLessons } from "../server/lessons.js";
import { lessonMap, duckLevel, description } from "../src/lessons.js";
import { distance, reach, radius } from "../src/lagoon.js";
const base = {
  title: "Glass",
  instrument: "Piano",
  listeningNotes: "Light touch",
  mission: "Trace the phrase",
  water: "#186768",
  light: "#ffeebb",
  layout: "arc",
  climate: "frost",
  reward: "stars",
  ending: "Quiet",
};
const shape = {
  place: "Inlet",
  technique: "Legato",
  listen: "A smooth attack.",
  detail: "The notes are linked.",
  landmark: "harbor",
};
const duple = { ...shape, time: 0.1 };
const sustain = { ...shape, time: 3.2, landmark: "reef" };
const plan = { ...base, lessons: [duple, sustain] };
test("listening landmarks preserve the instrument and ignore assessment data", () => {
  const sheet = readLessons(
    {
      ...plan,
      lessons: [{ ...duple, task: "quiz", practice: "Try it" }, sustain],
    },
    10,
    "Piano",
  );
  assert.equal(sheet.instrument, "Piano");
  assert.equal(sheet.sites[0].task, undefined);
  assert.equal(
    description(sheet.sites[0]),
    "A smooth attack. The notes are linked.",
  );
  assert.equal(
    readLessons({ ...plan, instrument: "Guitar" }, 10, "Guitar").instrument,
    "Guitar",
  );
  assert.match(
    lessonPrompt(10, "Guitar", "pull-off"),
    /Instrument selection: Guitar/,
  );
  assert.equal(
    readLessons({ ...plan, listeningNotes: "Piano music" }, 10, "Guitar"),
    null,
  );
  for (const bad of [
    { time: 10 },
    { time: 0 },
    { landmark: "script" },
    { detail: null },
  ]) {
    assert.equal(
      readLessons({ ...base, lessons: [duple, { ...sustain, ...bad }] }, 10),
      null,
    );
  }
});
test("previously saved pull-off cue explains a possibility without requiring a response", () => {
  const text = description({
    technique: "Pull-off vs re-pick",
    task: "quiz",
    practice: "play it",
  });
  assert.match(text, /possible/);
  assert.doesNotMatch(text, /play it/);
});
test("all lesson routes allow a clear approach from spawn to each distinct playable marker", () => {
  for (const layout of ["arc", "crossing", "channel"])
    for (let n = 2; n <= 5; n++) {
      const sites = Array.from({ length: n }, (_, i) => ({
        ...duple,
        time: i * 1.8,
      }));
      const map = lessonMap({ layout, sites }, 91, 10, []);
      for (const site of map.sites) {
        assert.ok(Math.hypot(site.x, site.y) < radius - reach);
        for (const other of map.sites)
          if (site !== other) assert.ok(distance(site, other) > 2 * reach);
        for (let t = 0; t <= 1; t += 0.02)
          for (const rock of map.land)
            assert.ok(
              distance({ x: t * site.x, y: t * site.y }, rock) > rock.r + 17,
            );
      }
    }
});
test("approach fades progressively and stays quiet in interaction range", () => {
  assert.equal(duckLevel(0), 0.18);
  assert.equal(duckLevel(reach), 0.18);
  assert.ok(duckLevel(150) < duckLevel(220));
  assert.equal(duckLevel(500), 1);
});
