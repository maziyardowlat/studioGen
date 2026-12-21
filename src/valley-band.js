import { programSamples, closestSample } from "./session-samples.js";
import { programs, pattern, extraParts } from "./instruments.js";
import { detectPitch } from "./pitch.js";
export const silentPrograms = Object.fromEntries(
  extraParts.map((id) => [id, 0]),
);
export const defaults = {
  ...silentPrograms,
  styles: {},
  keys: 68,
  bass: 42,
  strings: 35,
  drums: 0,
  drumStyle: "sticks",
  lead: 50,
  violin: 0,
  saxophone: 0,
  song: 0,
  loop: 0,
  bpm: 78,
  light: "day",
  weather: "clear",
  filter: 90,
  wind: 1,
  width: 35,
  riff: [],
  tone: "piano",
  chords: "Dmaj7 A Bm7 Gmaj7",
  melody: [74, 81, 78, 76, 73, 76, 81, 85, 83, 78, 74, 73, 71, 74, 81, 78],
};
const roots = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function parseChords(text) {
  const result = [];
  for (const token of String(text)
    .trim()
    .split(/[ ,|]+/)) {
    const match = /^([A-G])([#b]?)(m|maj7|m7|7|maj)?$/.exec(token);
    if (!match || result.length >= 16) return null;
    const [, key, shift, type = ""] = match;
    const root = 48 + roots[key] + (shift === "#" ? 1 : shift === "b" ? -1 : 0);
    result.push([
      root,
      root + (["m", "m7"].includes(type) ? 3 : 4),
      root + 7,
      root + (type === "maj7" ? 11 : type.endsWith("7") ? 10 : 12),
    ]);
  }
  return result;
}
export const parts = [
  "keys",
  "bass",
  "strings",
  "drums",
  "lead",
  "saxophone",
  "violin",
  "song",
  "loop",
  ...extraParts,
];
export class Band {
  constructor(state) {
    this.s = state;
    const c = (this.c = new AudioContext());
    this.master = c.createGain();
    this.filter = c.createBiquadFilter();
    this.meter = c.createAnalyser();
    this.mix = c.createMediaStreamDestination();
    this.master
      .connect(this.filter)
      .connect(c.createDynamicsCompressor())
      .connect(this.meter);
    this.meter.connect(c.destination);
    this.meter.connect(this.mix);
    const delay = c.createDelay(),
      echo = c.createGain();
    delay.delayTime.value = 0.39;
    echo.gain.value = 0.21;
    delay.connect(echo).connect(delay);
    echo.connect(this.master);
    this.channels = {};
    this.pans = {};
    this.delay = delay;
    this.sends = {};
    this.samples = new Map();
    this.loading = new Set();
    this.failed = new Set();
    for (const k of parts) if (!programs.has(k)) this.channel(k);
    this.voices = new Set();
    this.reed = c.createPeriodicWave(
      new Float32Array(10),
      Float32Array.from([
        0, 1, 0.65, 0.44, 0.32, 0.21, 0.14, 0.08, 0.04, 0.025,
      ]),
    );
    this.memory = [];
    this.sources = {};
    this.buffers = {};
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.update();
  }
  // One parallel, modulated delay bus, shared only by guitar voices.
  setChorus(on) {
    this.chorusOn = on;
    this.wet?.gain.setTargetAtTime(on ? 0.42 : 0, this.c.currentTime, 0.025);
  }
  guitarBus() {
    if (!this.chorus) {
      const c = this.c;
      this.chorus = c.createDelay(0.05);
      this.chorus.delayTime.value = 0.019;
      const depth = c.createGain(),
        lfo = c.createOscillator();
      lfo.frequency.value = 0.78;
      depth.gain.value = 0.004;
      lfo.connect(depth).connect(this.chorus.delayTime);
      lfo.start();
      this.wet = c.createGain();
      this.wet.gain.value = this.chorusOn ? 0.42 : 0;
      this.chorus.connect(this.wet).connect(this.master);
    }
    return this.chorus;
  }
  channel(k) {
    if (this.channels[k]) return this.channels[k];
    const c = this.c;
    const g = (this.channels[k] = c.createGain());
    g.gain.value = this.s[k] / 100;
    const pan = (this.pans[k] = c.createStereoPanner());
    // Microphone loops are monitor-only. Never route them to the master or echo.
    if (k === "loop") {
      g.connect(pan).connect(c.destination);
      return g;
    }
    g.connect(pan).connect(this.master);
    if (programs.get(k)?.family === "Guitar") pan.connect(this.guitarBus());
    const send = (this.sends[k] = c.createGain());
    send.gain.value = ["lead", "keys"].includes(k) ? 1 : 0;
    g.connect(send).connect(this.delay);

    return g;
  }
  load(k) {
    if (this.samples.has(k) || this.loading.has(k) || this.failed.has(k))
      return;
    this.loading.add(k);
    programSamples(this.c, programs.get(k))
      .then((bank) => this.samples.set(k, bank))
      .catch(() => this.failed.add(k))
      .finally(() => {
        this.loading.delete(k);
        this.onSample?.(k);
      });
  }
  update() {
    const t = this.c.currentTime;
    this.activePrograms = extraParts.filter((k) => this.s[k] > 0);
    for (const k of parts) {
      if (!this.s[k] && !this.channels[k]) continue;
      this.channel(k).gain.setTargetAtTime(
        this.s[k] / 100,
        t,
        this.amber && k === "strings" ? 0.32 : 0.035,
      );
      if (this.s[k] && programs.has(k)) this.load(k);
      if (this.s[k]) this.onChannel?.(k, this.channels[k]);
    }
    for (const [k, p] of Object.entries({
      keys: -0.8,
      lead: 0.45,
      strings: 1,
      loop: -0.35,
    }))
      this.pans[k].pan.setTargetAtTime((p * this.s.width) / 100, t, 0.05);
    this.filter.frequency.setTargetAtTime(
      150 * 2 ** (this.s.filter / 14),
      t,
      0.05,
    );
    this.progression = parseChords(this.s.chords);
  }
  play(on, offset = 0) {
    this.running = on;
    if (on) {
      this.c.resume();
      this.step = 0;
      this.next = this.c.currentTime + 0.04;
      this.startTime = this.cycleStart = this.next - offset;
      this.cursor = 0;
      this.master.gain.setTargetAtTime(1, this.c.currentTime, 0.03);
      for (const k of Object.keys(this.buffers))
        this.startSample(k, this.next, k === "song" ? offset : 0);
      this.timer = setInterval(() => this.tick(), 25);
    } else {
      clearInterval(this.timer);
      for (const voice of this.voices) voice.stop();
      this.voices.clear();
      this.master.gain.setTargetAtTime(0, this.c.currentTime, 0.02);
      for (const source of Object.values(this.sources)) source.stop();
      this.sources = {};
    }
  }
  startSample(k, when = 0, offset = 0) {
    this.sources[k]?.stop();
    const src = (this.sources[k] = this.c.createBufferSource());
    src.buffer = this.buffers[k];
    src.loop = true;
    src.connect(this.channels[k]);
    src.start(when, offset);
  }
  note(k, midi, t, d, v, wave = "sine", attack = 0.012) {
    if (!this.s[k]) return;
    const c = this.c,
      g = c.createGain();
    const sax = k === "saxophone";
    const violin = k === "violin";
    const program = programs.get(k);
    const sample = closestSample(this.samples.get(k), midi);
    const o =
      sample || wave === "noise"
        ? c.createBufferSource()
        : c.createOscillator();
    if (sample) {
      o.buffer = sample.buffer;
      o.playbackRate.value = sample.rate;
    } else if (wave === "noise") {
      o.buffer = this.noise;
    } else {
      if (sax) o.setPeriodicWave(this.reed);
      else if (this.amber && (k === "lead" || k === "bass")) {
        const flute = k === "lead";
        const harmonics = flute
          ? [0, 1, 0.15, 0.06, 0.015]
          : [0, 1, 0.58, 0.34, 0.17, 0.09];
        const waves = (this.amberWaves ??= {});
        o.setPeriodicWave(
          (waves[k] ??= c.createPeriodicWave(
            new Float32Array(harmonics.length),
            Float32Array.from(harmonics),
          )),
        );
        if (flute) {
          attack = Math.min(0.08, d * 0.28);
          o.frequency.setValueAtTime(440 * 2 ** ((midi - 69) / 12) * 0.993, t);
          o.frequency.linearRampToValueAtTime(
            440 * 2 ** ((midi - 69) / 12),
            t + attack,
          );
        }
      } else o.type = program ? "triangle" : wave;
      o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
      if (k === "drums") o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    }
    const brush = k === "drums" && this.s.drumStyle === "brushes";
    if (brush && midi) v *= 0.45;
    if (brush && !midi) {
      d = 0.38;
      attack = 0.115;
      v = Math.min(0.13, v * 1.7);
    }
    g.gain.setValueAtTime(0, t);
    const cents = this.events && k !== "drums" ? this.tuning || 0 : 0;
    o.detune.value = cents;
    if (program) {
      const peak = Math.min(0.32, v * (sample ? 1.35 : 0.82));

      g.gain.linearRampToValueAtTime(
        peak,
        t +
          Math.min(
            violin
              ? 0.025
              : program.role === "pad"
                ? 0.095
                : sax
                  ? 0.036
                  : 0.006,
            d * 0.25,
          ),
      );
      g.gain.linearRampToValueAtTime(peak * 0.8, t + d * 0.8);
    } else if (this.amber && (k === "strings" || k === "lead")) {
      // Hold the body of each bowed or blown note before the release.
      g.gain.linearRampToValueAtTime(v, t + Math.min(attack, d * 0.3));
      g.gain.linearRampToValueAtTime(v * 0.74, t + d * 0.68);
    } else g.gain.linearRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    if (brush && !midi) {
      const sweep = c.createBiquadFilter();
      sweep.type = "bandpass";
      sweep.frequency.setValueAtTime(1700, t);
      sweep.frequency.linearRampToValueAtTime(4200, t + d);
      o.connect(sweep).connect(g);
    } else o.connect(g);
    g.connect(this.channels[k]);
    this.voices.add(o);
    o.onended = () => this.voices.delete(o);
    o.start(t);
    o.stop(t + d + 0.01);
  }
  // Keep the scheduler and sounding notes intact when adding a new layer.
  addParts(events, added) {
    if (!this.running || !this.events.length) return this.replaceScore(events);
    const boundary =
      this.events[this.cursor]?.time ?? this.buffers.song.duration;
    const now = this.c.currentTime;
    this.events = events;
    this.cursor = 0;
    const fresh = new Set(added);
    while (this.cursor < events.length && events[this.cursor].time < boundary) {
      const event = events[this.cursor++];
      const at = this.cycleStart + event.time;
      if (fresh.has(event) && at >= now)
        this.playEvent(
          event,
          at,
          Math.min(event.duration, this.buffers.song.duration - event.time),
        );
    }
    this.followRecording();
  }
  // Swap the band at the current playback position. Keep the original sample running.
  replaceScore(events) {
    this.events = events;
    if (!this.running) return;
    const now = this.c.currentTime;
    for (const voice of this.voices) voice.stop(now + 0.02);
    const period = this.buffers.song.duration;
    this.cycleStart += Math.floor((now - this.cycleStart) / period) * period;
    this.cursor = 0;
    while (
      this.cursor < events.length &&
      this.cycleStart + events[this.cursor].time < now
    ) {
      const e = events[this.cursor++];
      const remaining = this.cycleStart + e.time + e.duration - now;
      if (remaining > 0.08 && e.part !== "drums")
        this.playEvent(e, now, remaining);
    }
    this.followRecording();
  }
  playEvent({ part, pitch, volume }, at, length) {
    const strings = part === "strings";
    const wave =
      part === "drums" && !pitch
        ? "noise"
        : strings || (part === "keys" && this.s.tone === "organ")
          ? "triangle"
          : "sine";
    if (length > 0.025)
      this.note(
        part,
        pitch,
        at,
        length,
        volume,
        wave,
        strings ? Math.min(0.24, length * 0.33) : 0.012,
      );
  }
  // The sample loops on the audio clock. Keep the same epoch across timer delays.
  followRecording() {
    const now = this.c.currentTime,
      period = this.buffers.song.duration;
    if (!this.events.length) return;
    if (now >= this.cycleStart + period) {
      this.cycleStart += Math.floor((now - this.cycleStart) / period) * period;
      this.cursor = 0;
    }
    while (true) {
      if (this.cursor === this.events.length) {
        this.cursor = 0;
        this.cycleStart += period;
      }
      const event = this.events[this.cursor];
      const at = this.cycleStart + event.time;
      if (at > now + 0.12) return;
      this.cursor++;
      if (at < now - 0.06) continue;
      this.playEvent(
        event,
        Math.max(at, now),
        Math.min(event.duration, period - event.time),
      );
    }
  }
  tick() {
    if (this.events) return this.followRecording();
    const c = this.c;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.015;
    while (this.next < c.currentTime + 0.12) {
      const time = this.next,
        i = this.step % 8,
        bar = Math.floor(this.step / 8),
        beat = 60 / this.s.bpm;
      const chord = this.progression[bar % this.progression.length];
      const follow = this.pitch && time - this.pitch.time < 1.3;
      const root = follow ? 48 + (this.pitch.midi % 12) : chord[0];
      const notes = follow ? [root, root + 7, root + 12, root + 19] : chord;
      if (i === 0 || i === 4)
        for (const k of this.activePrograms) {
          for (const [offset, pitch, duration, volume] of pattern(
            k,
            root % 12,
            notes[1] - root,
            Math.floor(this.step / 4),
            this.s.styles[k],
          )) {
            this.note(
              k,
              pitch,
              time + offset * beat * 2,
              duration * beat * 2,
              volume,
            );
          }
        }
      const organ = this.s.tone === "organ";
      const key = notes[[0, 2, 1, 3, 2, 1, 3, 2][i]] + (i === 6 ? 12 : 0);
      this.note(
        "keys",
        key,
        time,
        beat * (organ ? 3 : 2),
        0.17,
        organ ? "triangle" : "sine",
        organ ? 0.09 : 0.008,
      );
      this.note("keys", key + 12, time, organ ? 1 : 0.35, 0.045, "triangle");
      if (this.s.riff.length) {
        if (i % 2 === 0) {
          const n = this.s.riff[(this.step / 2) % this.s.riff.length];
          if (n) this.note("bass", 36 + (n % 12), time, beat * 1.6, 0.24);
        }
      } else if (i % 4 === 0)
        this.note("bass", root - 12, time, beat * 3, 0.26);
      if (!i)
        notes
          .slice(1)
          .forEach((n) =>
            this.note(
              "strings",
              n + 12,
              time,
              beat * 6,
              0.065,
              "triangle",
              beat,
            ),
          );
      if (i % 2 === 0 && !follow) {
        const n = this.s.melody[(this.step / 2) % this.s.melody.length];
        if (n) this.note("lead", n, time, beat * 2, 0.13, "sine", 0.08);
      }
      if (i === 1 || i === 5)
        this.note(
          "violin",
          notes[i === 1 ? 2 : 1] + 24,
          time,
          beat * 1.8,
          0.18,
        );
      if (i === 0 || i === 3 || i === 6)
        this.note(
          "saxophone",
          notes[i === 0 ? 1 : i === 3 ? 2 : 0] + 12,
          time,
          beat * (i === 3 ? 0.65 : 1.3),
          0.22,
        );
      if (i % 4 === 0) this.note("drums", 46, time, 0.35, 0.34);
      if (i % 4 === 2) this.note("drums", 0, time, 0.19, 0.12, "noise");
      if (i % 2) this.note("drums", 0, time, 0.08, 0.045, "noise");
      this.step++;
      this.next += beat / 2;
    }
  }
  async listen() {
    const c = this.c;
    await c.audioWorklet.addModule("/src/valley-memory.js");
    const stream = (this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    }));
    const tap = (this.tap = new AudioWorkletNode(c, "memory"));
    this.input = c.createMediaStreamSource(stream);
    this.input.connect(tap).connect(c.destination);

    tap.port.onmessage = ({ data }) => {
      this.memory.push(data);
      if (this.memory.length > (60 * c.sampleRate) / data.length)
        this.memory.shift();
      const { hz, clarity } = detectPitch(data, c.sampleRate);
      if (clarity > 0.88 && hz)
        this.pitch = {
          midi: Math.round(69 + 12 * Math.log2(hz / 440)),
          time: c.currentTime,
        };
    };
  }
  disconnect() {
    this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.input.disconnect();
    this.tap.disconnect();
    this.tap.port.onmessage = null;
    this.pitch = null;
  }
  recentRiff() {
    const notes = [];
    for (const frame of this.memory.slice(
      -Math.ceil((8 * this.c.sampleRate) / 4096),
    )) {
      const { hz, clarity } = detectPitch(frame, this.c.sampleRate);
      if (clarity < 0.9 || !hz) continue;
      const n = Math.round(69 + 12 * Math.log2(hz / 440));
      if (notes.at(-1) !== n) notes.push(n);
    }
    return notes.slice(-16);
  }
  recall(seconds, ago) {
    const rate = this.c.sampleRate,
      frames = this.memory;
    const end = frames.length - Math.round((ago * rate) / 4096);
    const count = Math.round((seconds * rate) / 4096);
    if (end < count) return false;
    const buffer = (this.buffers.loop = this.c.createBuffer(
      1,
      count * 4096,
      rate,
    ));
    frames
      .slice(end - count, end)
      .forEach((frame, i) => buffer.copyToChannel(frame, 0, i * 4096));
    if (this.running) this.startSample("loop");
    return true;
  }
}
