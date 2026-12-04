// Single-note pitch estimate for guitar (YIN-style difference function).
// Works on the analyser's time-domain window; no audio is retained.
const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const NONE = Object.freeze({ hz: 0, clarity: 0 });
let work = new Float32Array(0), difference = new Float32Array(0);

export function noteName(hz) {
  if (!(hz > 0)) return '—';
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  return NOTES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

export function detectPitch(samples, sampleRate, minHz = 70, maxHz = 1200) {
  if (!samples?.length || !(sampleRate > 0)) return NONE;
  // Halving the rate keeps the search cheap; guitar fundamentals sit far below the new Nyquist limit.
  const step = sampleRate >= 32000 ? 2 : 1, rate = sampleRate / step, length = Math.floor(samples.length / step);
  const maxLag = Math.min(Math.ceil(rate / minHz), (length >> 1) - 1), minLag = Math.max(2, Math.floor(rate / maxHz));
  if (maxLag <= minLag + 1) return NONE;
  if (work.length < length) work = new Float32Array(length);
  if (difference.length < maxLag + 2) difference = new Float32Array(maxLag + 2);
  let energy = 0;
  for (let i = 0; i < length; i++) {
    const value = step === 2 ? (samples[2 * i] + samples[2 * i + 1]) * .5 : samples[i];
    work[i] = value; energy += value * value;
  }
  if (!(energy / length > 1e-9)) return NONE;
  const size = length - maxLag;
  let running = 0;
  difference[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < size; i++) { const delta = work[i] - work[i + lag]; sum += delta * delta; }
    running += sum;
    difference[lag] = running > 0 ? sum * lag / running : 1;
  }
  let best = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (difference[lag] < .15) {
      while (lag + 1 <= maxLag && difference[lag + 1] < difference[lag]) lag++;
      best = lag; break;
    }
  }
  if (best < 0) {
    best = minLag;
    for (let lag = minLag + 1; lag <= maxLag; lag++) if (difference[lag] < difference[best]) best = lag;
  }
  let refined = best;
  if (best > 1 && best < maxLag) {
    const a = difference[best - 1], b = difference[best], c = difference[best + 1], curve = a - 2 * b + c;
    if (curve > 1e-9) refined = best + Math.max(-.5, Math.min(.5, .5 * (a - c) / curve));
  }
  return { hz: rate / refined, clarity: Math.max(0, Math.min(1, 1 - difference[best])) };
}
