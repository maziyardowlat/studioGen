import test from "node:test";
import assert from "node:assert/strict";
import { dynamics, location } from "../src/amber-audio.js";

test("landmark calls grow on approach and change side when sailed past", () => {
  const site = { x: 0, y: 0 };
  const approaching = [-600, -360, -200, -90].map((x) =>
    location({ x, y: 0 }, site),
  );
  assert.equal(approaching[0].presence, 0);
  for (let i = 1; i < approaching.length; i++) {
    assert.ok(approaching[i].presence > approaching[i - 1].presence);
    assert.ok(approaching[i].pan > 0);
  }
  assert.equal(approaching.at(-1).presence, 1);
  assert.equal(location(site, site).pan, 0);
  assert.equal(location({ x: 90, y: 0 }, site).pan, -approaching.at(-1).pan);
});

function recording(channels) {
  return {
    length: channels[0].length,
    numberOfChannels: channels.length,
    sampleRate: 800,
    getChannelData: (i) => channels[i],
  };
}

test("a quieter passage reduces the world mix and loops back on the original clock", () => {
  const sample = new Float32Array(1600).fill(0.15);
  sample.fill(0.025, 800);
  const b = recording([sample]);
  const level = dynamics(b);
  assert.ok(level(0.25) > level(1.5) * 2);
  assert.equal(level(0.25), level(2.25));
  assert.equal(dynamics(b), level);
  assert.equal(sample[0], Math.fround(0.15));
});

test("mix reference accounts for both channels, even in a very short recording", () => {
  const left = new Float32Array(10).fill(0);
  const right = new Float32Array(10).fill(0.08);
  const stereo = dynamics(recording([left, right]))(0);
  assert.ok(stereo > dynamics(recording([left]))(0));
  assert.ok(stereo < dynamics(recording([right]))(0));
  assert.ok(Number.isFinite(stereo));
});
