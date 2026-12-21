// The recording stays on its original channel. Sample its dynamics in advance
// so a quiet passage can pull the whole soundscape back before the next attack.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const profiles = new WeakMap();
export function dynamics(buffer) {
  if (profiles.has(buffer)) return profiles.get(buffer);
  const span = Math.round(buffer.sampleRate / 4);
  const levels = new Float32Array(Math.ceil(buffer.length / span));
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const samples = buffer.getChannelData(ch);
    for (let i = 0; i < samples.length; i += 4)
      levels[Math.floor(i / span)] += samples[i] ** 2;
  }
  for (let i = 0; i < levels.length; i++)
    levels[i] = Math.sqrt(
      (levels[i] * 4) /
        (buffer.numberOfChannels * Math.min(span, buffer.length - i * span)),
    );
  const sorted = levels.slice().sort();
  const reference = sorted[Math.floor(0.8 * levels.length)];
  const result = (seconds) => {
    const i = Math.floor(seconds * 4) % levels.length;
    const local = Math.max(levels[i], levels[i + 1] || 0, levels[i - 1] || 0);
    return clamp((0.24 * reference + 0.76 * local) / 0.125, 0.04, 1.22);
  };
  profiles.set(buffer, result);
  return result;
}

export function location(listener, site) {
  const dx = site.x - listener.x,
    dy = site.y - listener.y;
  const range = Math.hypot(dx, dy);
  return {
    pan: clamp(dx / Math.max(105, range), -0.9, 0.9),
    presence: clamp((480 - range) / 380, 0, 1) ** 1.5,
  };
}

export function soundscape(b, state, cue) {
  const c = b.c,
    song = b.buffers.song;
  const profile = dynamics(song);
  const bus = c.createGain();
  bus.gain.value = 0;
  bus.connect(b.master);
  const loops = [],
    short = new Set();
  const piano = b.detected.filter((n) => n.part === "keys");
  const freq = (midi) => 440 * 2 ** ((midi - 69 + (b.tuning || 0) / 100) / 12);
  const slider = document.getElementById("world-level");
  const water = document.getElementById("water-level");
  const control = document.getElementById("world-control");
  // Keep the accompaniment calibrated to the original mix even at piano mute.
  const studioVolume = b.s.song;
  const recording = document.getElementById("piano-level");
  recording.value = studioVolume;
  function adjustRecording() {
    b.s.song = Number(recording.value);
    b.channels.song.gain.setTargetAtTime(b.s.song / 100, c.currentTime, 0.035);
  }
  recording.addEventListener("input", adjustRecording);
  control.hidden = false;
  let lastPlayer = null,
    lastTime = -1,
    nextBird = c.currentTime + 1.4;
  let source = null;
  const nextCall = [0, 0, 0];
  const target = (param, value, s = 0.15) =>
    param.setTargetAtTime(value, c.currentTime, s);
  const level = (pos) =>
    profile(pos) * ((studioVolume || 85) / 85) * (Number(slider.value) / 70);
  function panNode(pan) {
    const node = c.createStereoPanner();
    node.pan.value = pan;
    node.connect(bus);
    return node;
  }
  // Independent, gently swept bands of surf, wind and bow spray.
  const noise = c.createBuffer(1, Math.ceil(c.sampleRate * 5.3), c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;
  function wash(hz, q, pan) {
    const o = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      gain = c.createGain();
    o.buffer = noise;
    o.loop = true;
    filter.type = "bandpass";
    filter.frequency.value = hz;
    filter.Q.value = q;
    gain.gain.value = 0;
    const spatial = panNode(pan);
    o.connect(filter).connect(gain).connect(spatial);
    o.start(0, Math.random() * 4);
    loops.push(o);
    return { filter, gain: gain.gain, pan: spatial.pan };
  }
  const left = wash(420, 0.75, -0.76),
    right = wash(650, 0.8, 0.76),
    wind = wash(270, 2, 0.2),
    wake = wash(1450, 0.85, 0);
  function voice(
    at,
    hz,
    end,
    seconds,
    amp,
    pan,
    attack = 0.012,
    wave = "sine",
  ) {
    if (seconds <= 0.025) return;
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(hz, at);
    o.frequency.exponentialRampToValueAtTime(end, at + seconds);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(amp, at + Math.min(attack, seconds * 0.75));
    g.gain.exponentialRampToValueAtTime(0.00001, at + seconds);
    o.connect(g).connect(panNode(pan));
    short.add(o);
    o.onended = () => short.delete(o);
    o.start(at);
    o.stop(at + seconds + 0.01);
  }
  function hush() {
    for (const o of short) o.stop();
    short.clear();
  }
  // Use the sounding note or its nearest attack for in-key island calls.
  function pitchAt(pos) {
    let lo = 0,
      hi = piano.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (piano[mid].time <= pos) lo = mid + 1;
      else hi = mid;
    }
    return piano[Math.max(0, lo - 1)]?.pitch ?? 69;
  }
  function accent(i, p) {
    const site = state.sites[i],
      { pan } = location(p, site);
    const t = c.currentTime + 0.06,
      root = freq(60 + (pitchAt(site.time) % 12));
    if (i === 0) {
      // Canvas snaps open, followed by a rising fanfare.
      voice(t, 160, 47, 0.22, 0.115, pan);
      for (const [j, r] of [1, 1.5, 2].entries())
        voice(
          t + 0.1 + j * 0.15,
          root * r * 0.98,
          root * r,
          1,
          0.057,
          pan,
          0.09,
          "triangle",
        );
    } else if (i === 1) {
      // Chain rattles down before the pitched bell.
      for (let j = 0; j < 6; j++)
        voice(
          t + j * 0.07,
          1530 - j * 125,
          870 - j * 90,
          0.09,
          0.036,
          pan,
          0.003,
          "triangle",
        );
      voice(t + 0.42, 140, 39, 0.38, 0.14, pan);
    } else {
      for (const [j, r] of [2, 3, 4, 6].entries())
        voice(
          t + j * 0.18,
          root * r,
          root * r * 1.006,
          1.55,
          0.038 - j * 0.005,
          clamp(pan + j * 0.12, -1, 1),
        );
    }
  }
  function finale(pos) {
    // Schedule relative to the performance clock so pause/resume cannot
    // replay a spent cue. Use the bass and string voicing from the piano.
    const remaining = Math.min(4.5, song.duration - cue);
    const chord = b.initialScore.filter((e) => e.time <= cue + 0.15);
    const bass =
      chord.findLast((e) => e.part === "bass")?.pitch ??
      36 + (pitchAt(cue) % 12);
    const third =
      chord.findLast(
        (e) =>
          e.part === "strings" && [3, 4].includes((e.pitch - bass + 12) % 12),
      )?.pitch ?? bass + 12;
    const play = (when, ...args) => {
      if (when >= pos - 0.01) voice(b.startTime + when, ...args);
    };
    const rise = cue - pos;
    if (rise > 0.1) {
      for (const side of [-1, 1]) {
        const f = freq(bass + 12);
        play(
          pos,
          f,
          f * (1 + side * 0.005),
          rise + 0.6,
          0.04,
          side * 0.7,
          rise,
          "triangle",
        );
      }
      for (let i = 0; i < 8; i++) {
        const at = cue - (8 - i) * 0.21;
        play(at, 104, 54, 0.32, 0.022 + i * 0.007, i % 2 ? 0.3 : -0.3);
      }
    }
    play(cue, 122, 40, 0.85, 0.16, 0);
    const notes = [bass, bass + 12, bass + 19, third + 12, bass + 24];
    notes.forEach((n, i) => {
      const f = freq(n);
      for (const side of [-1, 1]) {
        play(
          cue + i * 0.045,
          f,
          f * (1 + side * 0.004),
          remaining * 0.89,
          0.047 - i * 0.004,
          side * 0.76,
          0.22 + i * 0.09,
          "triangle",
        );
      }
    });
    const top = freq(bass + 36);
    for (let i = 0; i < 3; i++)
      play(
        cue + 0.32 + i * 0.21,
        top * (i + 1),
        top * (i + 1),
        remaining * 0.58,
        0.034 - i * 0.009,
        (i - 1) * 0.65,
      );
  }
  function transport(pos) {
    hush();
    source = b.sources.song;
    if (!b.running) {
      target(bus.gain, 0, 0.02);
      return;
    }
    if (state.finale) finale(pos);
  }
  function update(p, pos) {
    if (source !== b.sources.song) transport(pos);
    if (!b.running) return;
    const t = c.currentTime;
    const speed = lastPlayer
      ? clamp(
          Math.hypot(p.x - lastPlayer.x, p.y - lastPlayer.y) /
            Math.max(1, (t - lastTime) * 210),
          0,
          1,
        )
      : 0;
    const dx = lastPlayer ? p.x - lastPlayer.x : 0;
    lastPlayer = p;
    lastTime = t;
    const strength = level(pos);
    target(bus.gain, strength, 0.22);
    const calm = state.mask & 2 ? 0.48 : 1;
    const waterGain = Number(water.value) / 100;
    const surf = waterGain * (state.finale ? 0.18 : calm);
    target(left.gain, surf * (0.096 + 0.065 * Math.sin(t * 1.45)));
    target(right.gain, surf * (0.078 + 0.055 * Math.sin(t * 1.21 + 1.7)));
    target(left.filter.frequency, 660 + 290 * Math.sin(t * 1.45 - 0.7));
    target(right.filter.frequency, 790 + 350 * Math.sin(t * 1.21 + 1));
    target(
      wind.gain,
      surf * (0.105 + 0.06 * Math.sin(t * 0.66)) * (state.mask & 1 ? 1.35 : 1),
    );
    target(wind.pan, 0.68 * Math.sin(t * 0.44));
    target(wake.gain, waterGain * speed * 0.084, 0.09);
    target(wake.pan, clamp(-dx * 0.17, -0.65, 0.65));
    if (state.finale) return;
    if (t >= nextBird) {
      const side = 0.8 * Math.sin(t * 0.36);
      voice(t, 1670, 2350, 0.17, 0.017, side, 0.065);
      voice(t + 0.16, 2260, 1280, 0.26, 0.015, side, 0.025);
      voice(t + 0.51, 1790, 2010, 0.16, 0.011, side * 0.87, 0.04);
      nextBird = t + 7 + Math.random() * 6;
    }
    state.sites.forEach((site, i) => {
      const { presence, pan } = location(p, site);
      if (presence < 0.05 || t < nextCall[i]) return;
      nextCall[i] = t + 2.8 - presence * 1.55;
      const f = freq(60 + (pitchAt(pos) % 12));
      const amp = presence * 0.044;
      if (i === 0) voice(t, f * 0.995, f, 1.7, amp, pan, 0.47, "triangle");
      if (i === 1) {
        voice(t, f, f, 1.5, amp, pan);
        voice(t, f * 2.01, f * 2.01, 0.8, amp * 0.4, pan);
      }
      if (i === 2) {
        voice(t, f * 2, f * 2, 0.9, amp, pan);
        voice(t + 0.16, f * 3, f * 3, 0.72, amp * 0.65, pan);
      }
    });
  }
  function close() {
    recording.removeEventListener("input", adjustRecording);
    b.s.song = studioVolume;
    control.hidden = true;
    hush();
    for (const o of loops) o.stop();
    bus.disconnect();
  }
  return { update, transport, level, accent, bus, close };
}
