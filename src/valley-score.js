import { spectral } from "./transcription.js";

// Group rolled attacks without moving the player's first attack onto a grid.
export function score(data) {
  const notes = spectral(data).filter(
    (n) => n.duration >= 0.15 && n.level >= 0.43,
  );
  const events = [];
  let lastBass = -Infinity,
    lastDrum = -Infinity;
  for (let i = 0; i < notes.length;) {
    const time = notes[i].time;
    let energy = 0;
    for (
      let j = Math.floor(time * 22050);
      j < Math.min(data.length, (time + 0.18) * 22050);
      j++
    )
      energy += data[j] * data[j];
    const strength = Math.min(1, Math.sqrt(energy / 3969) * 14);
    const group = [];
    while (i < notes.length && notes[i].time < time + 0.145)
      group.push(notes[i++]);
    if (strength < 0.025) continue;
    group.sort((a, b) => a.pitch - b.pitch);
    const low = group[0],
      high = group.at(-1);
    const add = (part, n, pitch, duration, volume) =>
      events.push({
        part,
        time: n.time,
        pitch,
        duration,
        volume: volume * strength * n.level,
      });
    if (low.pitch <= 62 && time - lastBass > 0.35) {
      add(
        "bass",
        low,
        36 + (low.pitch % 12),
        Math.min(2, low.duration * 1.6),
        0.28,
      );
      lastBass = time;
    }
    if (high.pitch >= 60)
      add("lead", high, high.pitch, Math.min(1.7, high.duration * 1.35), 0.14);
    for (const n of group.slice(0, 4)) {
      add("keys", n, n.pitch, Math.min(2, n.duration * 1.6), 0.115);
      if (n.duration >= 0.3)
        add(
          "strings",
          n,
          n.pitch < 48 ? n.pitch + 12 : n.pitch,
          Math.min(3, n.duration * 1.75),
          0.105,
        );
    }
    if (time - lastDrum > 0.3) {
      add(
        "drums",
        low,
        low.pitch <= 62 ? 46 : 0,
        low.pitch <= 62 ? 0.3 : 0.09,
        low.pitch <= 62 ? 0.27 : 0.048,
      );
      lastDrum = time;
    }
  }
  return events.sort((a, b) => a.time - b.time);
}

export async function analyze(buffer) {
  const context = new OfflineAudioContext(
    1,
    Math.ceil(buffer.duration * 22050),
    22050,
  );
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  const samples = (await context.startRendering()).getChannelData(0);
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./valley-analysis.js", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = ({ data }) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(Error("Analysis failed"));
    };
    worker.postMessage(samples, [samples.buffer]);
  });
}
