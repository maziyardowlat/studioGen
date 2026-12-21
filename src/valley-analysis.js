import { score } from "./valley-score.js";
import { timing } from "./session-engine.js";

// Estimate the recording's tuning from sustained fundamentals. Require agreement
// across notes before shifting the entire band.
function tuning(data, keys) {
  const offsets = [];
  const stable = keys.filter(
    (n) => n.duration >= 0.42 && n.pitch >= 53 && n.pitch <= 84,
  );
  for (let i = 0; i < stable.length; i += Math.ceil(stable.length / 80)) {
    const n = stable[i];
    const start = Math.round((n.time + 0.05) * 22050);
    const size = Math.min(
      7200,
      Math.round(n.duration * 0.48 * 22050),
      data.length - start,
    );
    if (size < 4000) continue;
    const frame = Float32Array.from(
      data.subarray(start, start + size),
      (v, j) => v * Math.sin((Math.PI * j) / size) ** 2,
    );
    let best = 0,
      offset = 0;
    for (let cents = -50; cents <= 50; cents += 2) {
      const freq = 440 * 2 ** ((n.pitch - 69 + cents / 100) / 12);
      const c = 2 * Math.cos((Math.PI * 2 * freq) / 22050);
      let a = 0,
        b = 0;
      for (let j = 0; j < size; j++) {
        const x = frame[j] + c * a - b;
        b = a;
        a = x;
      }
      const power = a * a + b * b - c * a * b;
      if (power > best) {
        best = power;
        offset = cents;
      }
    }
    if (Math.abs(offset) < 48) offsets.push(offset);
  }
  offsets.sort((a, b) => a - b);
  const median = offsets[Math.floor(offsets.length / 2)];
  return offsets.length >= 5 &&
    offsets.filter((x) => Math.abs(x - median) < 12).length >
      offsets.length * 0.55
    ? median
    : 0;
}
self.onmessage = ({ data }) => {
  const notes = score(data);
  const keys = notes.filter((n) => n.part === "keys");
  const pulse = keys.length ? timing(data, 22050, true) : null;
  const beats =
    pulse && !pulse.uncertain
      ? pulse.beats.filter((time) => time < data.length / 22050)
      : [];
  self.postMessage({ notes, beats, cents: tuning(data, keys) });
};
