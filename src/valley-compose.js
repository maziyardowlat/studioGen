import { recognize, pattern, extraParts } from "./instruments.js";
// Send a mono listening copy. Never replace the user's playback buffer.
export async function encode(buffer) {
  const rate = 16000;
  const ctx = new OfflineAudioContext(
    1,
    Math.ceil(buffer.duration * rate),
    rate,
  );
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
  const samples = (await ctx.startRendering()).getChannelData(0);
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (i, s) => bytes.set(new TextEncoder().encode(s), i);
  const word = (i, n) => view.setUint32(i, n, true);
  tag(0, "RIFF");
  word(4, bytes.length - 8);
  tag(8, "WAVEfmt ");
  word(16, 16);
  word(20, 0x10001);
  word(24, rate);
  word(28, rate * 2);
  word(32, 0x100002);
  tag(36, "data");
  word(40, bytes.length - 44);
  for (let i = 0; i < samples.length; i++)
    view.setInt16(
      44 + i * 2,
      Math.min(1, Math.max(-1, samples[i])) * 32767,
      true,
    );
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes]));
  });
}

const copies = new WeakMap();
const scores = new WeakMap();
export function cachedScore(buffer, text, reference = "") {
  return scores.get(buffer)?.get(JSON.stringify([reference, text]));
}
export async function composeParts(
  buffer,
  notes,
  text,
  signal,
  reference = "",
) {
  const keys = notes.filter((n) => n.part === "keys");
  const step = Math.max(1, Math.ceil(keys.length / 320));
  const anchors = keys
    .filter((_, i) => i % step === 0)
    .map((n) => [+n.time.toFixed(2), n.pitch]);
  if (!copies.has(buffer))
    copies.set(
      buffer,
      encode(buffer).catch((err) => {
        copies.delete(buffer);
        throw err;
      }),
    );
  const audio = await copies.get(buffer);
  const res = await fetch("/api/valley-compose", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audio,
      duration: buffer.duration,
      anchors,
      text,
      reference,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.events?.length)
    throw Error(data?.error || "Use the local Formant server for composition.");
  if (!scores.has(buffer)) scores.set(buffer, new Map());
  // Keep Helium's syncopation and phrasing. Correct small timing errors near
  // the performed pulse, with a wider tolerance for percussion.
  if (notes.beats?.length > 1) {
    for (const event of data.events) {
      const i = lowerBound(notes.beats, event.time);
      if (i === 0 || i === notes.beats.length) continue;
      const left = notes.beats[i - 1],
        step = (notes.beats[i] - left) / 2;
      const target = left + Math.round((event.time - left) / step) * step;
      if (
        Math.abs(target - event.time) <
        (event.part === "drums" ? step * 0.48 : 0.052)
      )
        event.time = target;
    }
    data.events.sort((a, b) => a.time - b.time);
  }
  scores.get(buffer).set(JSON.stringify([reference, text]), data.events);
  return data.events;
}

function lowerBound(values, t) {
  let lo = 0,
    hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (values[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Use the prevailing scale to break ties when a phrase lacks a chord third.
function scaleFor(keys) {
  const weights = Array(12).fill(0);
  for (const n of keys) weights[n.pitch % 12] += n.duration * n.volume;
  let best = 0,
    scale = new Set();
  for (let root = 0; root < 12; root++) {
    const candidate = [0, 2, 4, 5, 7, 9, 11].map((x) => (x + root) % 12);
    const fit = candidate.reduce((sum, k) => sum + weights[k], 0);
    if (fit > best) {
      best = fit;
      scale = new Set(candidate);
    }
  }
  return scale;
}

// Estimate a triad per short phrase, then voice it independently of the solo.
export function sketch(notes, direction, explicit) {
  const keys = notes.filter((n) => n.part === "keys");
  const t = direction.toLowerCase();
  const names = {
    bass: /bass|cello/,
    strings: /strings?|orchestr|pad/,
    violin: /violin|fiddle/,
    lead: /flute|lead|countermelody/,
    keys: /piano|keys|organ/,
    saxophone: /sax/,
    drums: /percussion|drum|beat|brush/,
  };
  const { ids, rest } = recognize(t);
  const requested = explicit ?? [
    ...ids,
    ...Object.keys(names).filter((k) => names[k].test(rest)),
  ];
  const dynamic = requested.filter((k) => extraParts.includes(k));
  const parts = new Set(
    requested.length ? requested : ["strings", "bass", "lead"],
  );
  const scale = scaleFor(keys);
  const beats = notes.beats ?? [];
  const events = [];
  let phrase = 0;
  const previous = { saxophone: 57, violin: 70 };
  let heldStart = 0;
  const keyTimes = keys.map((n) => n.time);
  const attacks =
    beats.length > 1
      ? beats
      : notes.filter((n) => n.part === "drums").map((n) => n.time);
  // If the beat tracker is uncertain, follow actual attacks rather than
  // introducing a fixed tempo over free-time playing.
  if (!attacks.length)
    for (const n of keys)
      if (!attacks.length || n.time - attacks.at(-1) > 0.28)
        attacks.push(n.time);
  if (parts.has("drums") && keys.length) {
    let next = 0;
    for (let j = 0; j < attacks.length; j++) {
      const time = attacks[j];
      while (next < keys.length && keys[next].time < time - 0.68) next++;
      if (next === keys.length || keys[next].time > time + 0.14) continue;
      events.push({
        part: "drums",
        time,
        pitch: j % 2 ? 0 : 46,
        duration: j % 2 ? 0.09 : 0.29,
        volume: j % 2 ? 0.046 : 0.2,
      });
    }
  }
  for (let i = 0; i < keys.length;) {
    const first = keys[i].time;
    const beat = Math.max(0, lowerBound(attacks, first + 0.14) - 1);
    const start =
      attacks[beat] != null && Math.abs(attacks[beat] - first) < 0.145
        ? attacks[beat]
        : first;
    const count = /fast|disco|funk|upbeat/.test(t) ? 1 : 2;
    const limit =
      attacks[beat + count] ??
      Math.max(first + 0.25, keys.at(-1).time + keys.at(-1).duration);
    const span = limit - start;
    const weights = Array(12).fill(0);
    let end = start,
      lowest = 128;
    while (
      i < keys.length &&
      keys[i].time < Math.max(first + 0.04, limit - 0.1)
    ) {
      const n = keys[i++];
      weights[n.pitch % 12] +=
        Math.min(n.duration, span) * n.volume * (n.pitch < 60 ? 1.8 : 1);
      lowest = Math.min(n.pitch, lowest);
      end = Math.max(end, n.time + n.duration);
    }
    let best = -1,
      root = 0,
      third = 4;
    for (let p = 0; p < 12; p++)
      for (const interval of [3, 4]) {
        const fit =
          weights[p] * 1.1 +
          weights[(p + interval) % 12] +
          weights[(p + 7) % 12] +
          (lowest % 12 === p ? 0.04 : 0) +
          (scale.has(p) ? 0.018 : 0) +
          (scale.has((p + interval) % 12) ? 0.026 : 0) +
          (scale.has((p + 7) % 12) ? 0.015 : 0);
        if (fit > best) {
          best = fit;
          root = p;
          third = interval;
        }
      }
    const d = Math.min(span, end - start + 0.12);
    const emit = (part, offset, pitch, duration, volume) => {
      if (!parts.has(part) || offset >= d) return;
      const time = start + offset;
      const idx = lowerBound(attacks, time);
      const left = attacks[idx - 1],
        right = attacks[idx];
      let at = time;
      if (left != null && right != null && right - left < 1.1) {
        const step = (right - left) / 2;
        const target = left + Math.round((time - left) / step) * step;
        if (Math.abs(time - target) < 0.085 && !/strum|chord/.test(t))
          at = target;
      }
      const length = Math.min(duration, start + d - at);
      if (length > 0.04)
        events.push({ part, time: at, pitch, duration: length, volume });
    };
    for (const id of dynamic) {
      for (const [offset, pitch, length, volume] of pattern(
        id,
        root,
        third,
        phrase,
        t,
      ))
        emit(id, offset * d, pitch, length * d, volume);
    }
    // Give the violin the first breath and the tenor the reply. Test against
    // sustained notes across phrase boundaries, including the next piano attack.
    while (heldStart < keys.length && keys[heldStart].time + 2 < start)
      heldStart++;
    const nearby = keys.slice(heldStart, lowerBound(keyTimes, start + d));
    function harmony(part, offset, length, level) {
      if (!parts.has(part) || length < 0.1) return;
      const playing = nearby.filter(
        (n) =>
          n.time < start + offset + length &&
          n.time + n.duration > start + offset + 0.03,
      );
      const low = part === "saxophone" ? 49 : 63;
      let pitch,
        bestCost = Infinity;
      for (let note = low; note <= low + 15; note++) {
        const interval = (note - root + 24) % 12;
        if (![0, third, 7].includes(interval)) continue;
        if (
          playing.some((n) => [1, 11].includes(Math.abs(n.pitch - note) % 12))
        )
          continue;
        const cost =
          Math.abs(note - previous[part]) * 0.55 +
          Math.abs(note - low - 8) * 0.25 +
          (note === previous[part] ? 2 : 0) +
          (playing.some((n) => n.pitch === note) ? 6 : 0) +
          (scale.size && !scale.has(note % 12) ? 5 : 0) +
          (weights[note % 12] ? 0 : 2);
        if (cost < bestCost) {
          pitch = note;
          bestCost = cost;
        }
      }
      if (pitch != null) {
        previous[part] = pitch;
        emit(part, offset, pitch, length, level);
      }
    }
    const response = attacks[beat + 1] - start;
    const reply = response > 0.12 && response < d - 0.14 ? response : 0;
    if (phrase % 4 !== 3) harmony("violin", 0, d * 0.69, 0.096);
    if (phrase % 4 !== 1)
      harmony("saxophone", reply, (d - reply) * 0.91, 0.128);
    emit("strings", 0.04, 48 + root + third, d, 0.076);
    emit("strings", 0.04, 55 + root, d, 0.064);
    emit("bass", 0, 36 + root, d * 0.92, 0.17);
    emit("keys", d * 0.2, 60 + root, 0.55, 0.09);
    emit("keys", d * 0.6, 60 + root + third, 0.44, 0.08);
    emit(
      "lead",
      d * 0.64,
      60 + root + (phrase++ % 2 ? 7 : third),
      d * 0.46,
      0.073,
    );
  }
  return events.sort((a, b) => a.time - b.time);
}
