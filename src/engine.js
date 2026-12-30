export const WORLDS = [
  { id: 'forest', name: 'Sunlit forest', subtitle: 'Soft light. Slow wonder.', accent: '#dce7a7' },
  { id: 'storm', name: 'Industrial storm', subtitle: 'Raw energy. Electric skies.', accent: '#edbc87' },
  { id: 'cosmos', name: 'Dreamy cosmos', subtitle: 'Drift beyond the familiar.', accent: '#bbc9f2' },
  { id: 'city', name: 'Rainy neon city', subtitle: 'Late nights. Bright feelings.', accent: '#e4aad0' },
];
// The station has fixed artwork, outside the four generatable worlds.
export const SELECTABLE_WORLDS = [...WORLDS,
  { id: 'station', name: 'Alien radio', subtitle: 'Midnight on the air.', accent: '#ffbb75' },
];
export const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
export const smooth = (value, target, dt, seconds) => value + (target - value) * (1 - Math.exp(-dt / seconds));
export const emptyFeatures = () => ({ level: 0, rms: 0, brightness: 0, bass: 0, mid: 0, treble: 0, rhythm: 0, onset: 0 });

export function extractFeatures(samples, spectrum, previousSpectrum, sampleRate, fftSize, sensitivity = 1) {
  let sum = 0, peak = 0;
  for (const sample of samples) { sum += sample * sample; peak = Math.max(peak, Math.abs(sample)); }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  let total = 0, weighted = 0, bass = 0, mid = 0, treble = 0, flux = 0, previousTotal = 0;
  let shapeSum = 0, shapeLog = 0, shapeCount = 0;
  let dominant = 0, dominantMagnitude = 0, toneTotal = 0;
  for (let i = 1; i < spectrum.length; i++) {
    const hz = i * sampleRate / fftSize;
    if (hz > 10000) break;
    const power = Number.isFinite(spectrum[i]) ? Math.pow(10, spectrum[i] / 20) : 0;
    const previous = Number.isFinite(previousSpectrum?.[i]) ? Math.pow(10, previousSpectrum[i] / 20) : 0;
    total += power; weighted += power * hz; previousTotal += previous;
    if (hz >= 70 && hz <= 6000) toneTotal += power;
    if (hz >= 70 && hz <= 1200 && power > dominantMagnitude) { dominantMagnitude = power; dominant = hz; }
    flux += Math.max(0, power - previous);
    if (hz >= 100 && hz <= 5500) {
      const magnitude = Math.max(power, 1e-9);
      shapeSum += magnitude; shapeLog += Math.log(magnitude); shapeCount++;
    }
    if (hz < 250) bass += power;
    else if (hz < 2500) mid += power;
    else treble += power;
  }
  const level = clamp((rms - .003) * 9 * sensitivity);
  const audible = rms > .00001;
  const centroid = total > 1e-9 ? weighted / total : 0;
  const brightness = audible ? clamp(Math.log2((centroid + 100) / 350) / 3.2) : 0;
  const onset = audible ? clamp(flux / Math.max(1e-9, total, previousTotal) * 2.4) : 0;
  const flatness = shapeCount && shapeSum > 1e-9 ? clamp(Math.exp(shapeLog / shapeCount) / (shapeSum / shapeCount)) : 0;
  let upperTone = 0;
  for (let i = 1; dominant && i < spectrum.length; i++) {
    const hz = i * sampleRate / fftSize;
    if (hz > 6000) break;
    if (hz > dominant * 1.8 && Number.isFinite(spectrum[i])) upperTone += Math.pow(10, spectrum[i] / 20);
  }
  const harmonicRichness = clamp(upperTone / Math.max(toneTotal, 1e-9));
  return { rms, level, brightness, centroid, flatness, harmonicRichness, crest: rms > 1e-9 ? peak / rms : 0, bass: bass / Math.max(total, 1e-9), mid: mid / Math.max(total, 1e-9), treble: treble / Math.max(total, 1e-9), rhythm: onset, onset };
}

export function chooseWorld(intensity, brightness, rhythm) {
  if (intensity > .64) return 'storm';
  if (intensity > .14 && brightness > .53) return 'cosmos';
  if (intensity > .28 && rhythm > .24) return 'city';
  return 'forest';
}

const HEAVY_ENTER = .68, HEAVY_EXIT = .56, HEAVY_HOLD = 4;
export function chooseCharacterWorld(intensity, brightness, rhythm, drive, heavy = drive > HEAVY_ENTER) {
  if (heavy) return 'storm';
  if (brightness > .72 && drive < .56 && intensity > .17) return 'cosmos';
  if (rhythm > .35 && drive > .38 && intensity > .24) return 'city';
  return 'forest';
}

export class VisualState {
  constructor() {
    this.world = 'forest'; this.nextWorld = null; this.queuedWorld = null; this.transition = 0;
    this.automatic = true; this.time = 0; this.lastChange = -12;
    this.candidate = null; this.candidateTime = 0;
    this.level = 0; this.intensity = 0; this.brightness = 0; this.rhythm = 0;
    this.onset = 0; this.presence = .9; this.bass = 0; this.treble = 0;
    this.drive = 0; this.texture = 0; this.sustain = 0;
    this.heavyTime = 0; this.heavy = false;
    this.heavyRelease = 0; this.quietTime = 0; this.character = 'Gentle'; this.characterTime = 0; this.characterCandidate = null;
    this.everPlayed = false;
  }
  setAutomatic(enabled) {
    this.automatic = enabled; this.candidate = null; this.candidateTime = 0;
    if (enabled) this.queuedWorld = null;
    this.lastChange = this.time;
  }
  selectWorld(world) {
    if (!SELECTABLE_WORLDS.some(item => item.id === world)) return;
    this.setAutomatic(false);
    if (this.nextWorld) {
      this.queuedWorld = world === this.nextWorld ? null : world;
      return;
    }
    if (world !== this.world) this.beginTransition(world);
  }
  beginTransition(world) {
    this.nextWorld = world; this.transition = 0;
    this.candidate = null; this.candidateTime = 0;
  }
  update(features, dt, active) {
    dt = clamp(dt, 0, .15); this.time += dt;
    this.level = smooth(this.level, features.level, dt, features.level > this.level ? .045 : .24);
    this.intensity = smooth(this.intensity, features.level, dt, 2.8);
    this.brightness = smooth(this.brightness, features.brightness, dt, 2.5);
    this.rhythm = smooth(this.rhythm, features.rhythm, dt, 1.3);
    this.drive = smooth(this.drive, features.drive || 0, dt, .9);
    this.quietTime = features.level > .02 ? 0 : this.quietTime + dt;
    const eligible = active && features.character && !features.learning && !features.calibrating;
    const heavyEvidence = eligible && this.quietTime < .35 && this.drive > (this.heavy ? HEAVY_EXIT : HEAVY_ENTER);
    if (!eligible) { this.heavyTime = 0; this.heavyRelease = 0; this.heavy = false; }
    else if (heavyEvidence) {
      if (features.level > .02) this.heavyTime += dt;
      this.heavyRelease = 0;
      if (this.heavyTime >= HEAVY_HOLD) this.heavy = true;
    } else {
      this.heavyRelease += dt;
      if (!this.heavy) this.heavyTime = Math.max(0, this.heavyTime - dt * 2);
      if (this.heavyRelease > 1.2) { this.heavy = false; this.heavyTime = 0; }
    }
    const character = features.learning ? 'Settling in' : this.heavy ? 'Heavy' :
      this.drive > (this.character === 'Driving' ? .3 : .43) ? 'Driving' : this.brightness > .72 ? 'Shimmering' : 'Gentle';
    if (character !== this.characterCandidate) { this.characterCandidate = character; this.characterTime = 0; }
    this.characterTime = character === this.character ? 0 : this.characterTime + dt;
    if (character === 'Settling in' || character === 'Heavy' || this.characterTime >= .7) { this.character = character; this.characterTime = 0; }
    this.texture = smooth(this.texture, features.texture || 0, dt, .8);
    this.sustain = smooth(this.sustain, features.sustain || 0, dt, .6);
    this.bass = smooth(this.bass, features.bass, dt, .4);
    this.treble = smooth(this.treble, features.treble, dt, .4);
    this.onset = Math.max(features.onset, this.onset * Math.exp(-dt / .18));
    if (active && features.level > .02) this.everPlayed = true;
    const presence = !this.everPlayed && !active ? .9 : features.level > .018 ? 1 : .025;
    this.presence = smooth(this.presence, presence, dt, presence > this.presence ? 1.1 : 5.5);
    if (this.nextWorld) {
      this.transition = clamp(this.transition + dt / 4.5);
      if (this.transition === 1) {
        this.world = this.nextWorld; this.nextWorld = null; this.transition = 0;
        this.lastChange = this.time;
        if (this.queuedWorld && !this.automatic) {
          const queued = this.queuedWorld; this.queuedWorld = null;
          if (queued !== this.world) this.beginTransition(queued);
        }
      }
      return;
    }
    if (!this.automatic || !active || features.calibrating || features.learning || this.intensity < .06) { this.candidate = null; this.candidateTime = 0; return; }
    // Let a developing heavy phrase finish its confirmation rather than taking
    // an intermediate city detour that would impose another full dwell period.
    if (features.character && !this.heavy && this.heavyTime > 0 && this.drive > HEAVY_ENTER) { this.candidate = null; this.candidateTime = 0; return; }
    const target = features.character ? chooseCharacterWorld(this.intensity, this.brightness, this.rhythm, this.drive, this.heavy) : chooseWorld(this.intensity, this.brightness, this.rhythm);
    if (target === this.world) { this.candidate = null; this.candidateTime = 0; return; }
    if (this.candidate !== target) { this.candidate = target; this.candidateTime = 0; }
    this.candidateTime += dt;
    const hold = features.character ? target === 'storm' ? .2 : 2.2 : 3.2;
    if (this.time - this.lastChange >= 11 && this.candidateTime >= hold) this.beginTransition(target);
  }
}

export function demoFeatures(time) {
  if (time >= 60) return emptyFeatures();
  let level, brightness, rhythm;
  if (time < 12) { level = .2 + time / 12 * .12; brightness = .23; rhythm = .1; }
  else if (time < 26) { level = .46; brightness = .36; rhythm = .46; }
  else if (time < 43) { level = .89; brightness = .44; rhythm = .65; }
  else if (time < 55) { level = .41; brightness = .85; rhythm = .16; }
  else return emptyFeatures();
  const beat = Math.pow(Math.max(0, Math.sin(time * (time > 26 && time < 43 ? 11 : 7))), 8);
  level = clamp(level * (.83 + .25 * beat));
  const drive = time < 12 ? .18 : time < 26 ? .46 : time < 43 ? .88 : .2;
  return { level, rms: level / 9, brightness, rhythm, onset: beat * .8, drive, texture: drive, sustain: .7, character: true, bass: .25 + level * .25, mid: .5, treble: brightness * .35 };
}
