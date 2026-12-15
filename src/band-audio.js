import { Arrangement, midiHz, pluck } from './band.js';

// Plays an arrangement through Web Audio. Every sound is synthesised here: drums from noise
// and sine sweeps, the piano from a few soft oscillators, and the guitar from plucked strings.
// Events are scheduled a moment ahead on the audio clock, then handed to the visuals as they
// become audible, so what is seen lines up with what is heard.
const AHEAD = .2, AHEAD_HIDDEN = 1.5, STALE = .3;

export class BandPlayer {
  constructor() {
    this.context = null; this.arrangement = null; this.playing = false; this.volume = .8;
    this.startAt = 0; this.scheduled = 0; this.timer = 0; this.queue = []; this.sources = new Set();
    this.strings = new Map(); this.noise = null; this.recording = null;
  }
  async start(song, you) {
    this.stop();
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw new Error('UNAVAILABLE');
    this.context ||= new AudioContext({ latencyHint: 'interactive' });
    await this.context.resume();
    const c = this.context;
    this.arrangement = new Arrangement(song, you);
    if (!this.noise) {
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const data = this.noise.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    // Master: a gentle compressor keeps a full band and a lone hi-hat at a similar loudness.
    this.master = c.createGain(); this.master.gain.value = this.volume;
    const glue = c.createDynamicsCompressor(); glue.threshold.value = -16; glue.ratio.value = 3; glue.attack.value = .005; glue.release.value = .2;
    this.master.connect(glue).connect(c.destination);
    this.output = glue;
    this.recording?.reconnect?.(glue);
    this.buses = { drums: c.createGain(), piano: c.createGain(), guitar: c.createGain() };
    this.buses.drums.gain.value = .9; this.buses.piano.gain.value = .55; this.buses.guitar.gain.value = .6;
    this.buses.drums.connect(this.master); this.buses.piano.connect(this.master);
    if (this.arrangement.style.drive) {
      // A driven amp: soft clipping, then a speaker-like roll-off of the fizz.
      const shaper = c.createWaveShaper(), curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 4.5) / Math.tanh(4.5); }
      shaper.curve = curve; shaper.oversample = '2x';
      const cabinet = c.createBiquadFilter(); cabinet.type = 'lowpass'; cabinet.frequency.value = 3200; cabinet.Q.value = .7;
      const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 160; body.gain.value = -4;
      this.buses.guitar.gain.value = .5;
      this.buses.guitar.connect(shaper).connect(cabinet).connect(body).connect(this.master);
    } else this.buses.guitar.connect(this.master);
    // Strings are prepared before the first bar so the scheduler never stalls on one.
    if (this.arrangement.playing.has('guitar')) for (const note of this.arrangement.guitarNotes()) this.string(note);
    this.startAt = c.currentTime + .15; this.scheduled = 0; this.queue = []; this.playing = true;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 25);
  }
  stop() {
    clearInterval(this.timer); this.timer = 0;
    if (!this.playing) return;
    this.playing = false; this.queue = [];
    const c = this.context, now = c.currentTime;
    this.master.gain.setTargetAtTime(0, now, .015);
    for (const source of this.sources) { try { source.stop(now + .08); } catch { /* Already stopped. */ } }
    this.sources.clear();
    const master = this.master; setTimeout(() => master.disconnect(), 200);
  }
  setVolume(volume) {
    this.volume = volume;
    if (this.playing) this.master.gain.setTargetAtTime(volume, this.context.currentTime, .03);
  }
  // Song time as it is being heard, allowing for the delay between the audio clock and the speaker.
  get time() {
    if (!this.playing) return 0;
    const c = this.context;
    return c.currentTime - (c.outputLatency || c.baseLatency || 0) - this.startAt;
  }
  position() { return this.playing ? this.arrangement.position(Math.max(0, this.time)) : null; }
  schedule() {
    if (!this.playing) return;
    const c = this.context, horizon = c.currentTime - this.startAt + (document.hidden ? AHEAD_HIDDEN : AHEAD);
    if (horizon <= this.scheduled) return;
    for (const event of this.arrangement.eventsBetween(this.scheduled, horizon)) {
      this.play(event, this.startAt + event.time);
      this.queue.push(event);
    }
    this.scheduled = horizon;
  }
  // Events that have become audible since the last call. Ones long past (the tab was hidden)
  // are dropped rather than all shown at once.
  due() {
    if (!this.playing) return [];
    const now = this.time, ready = [];
    while (this.queue.length && this.queue[0].time <= now) {
      const event = this.queue.shift();
      if (now - event.time < STALE) ready.push(event);
    }
    return ready;
  }
  // The band's sound mixed with the microphone, for a recording. Call release() when done.
  recordTracks(micStream) {
    if (!this.playing) return [];
    const c = this.context, destination = c.createMediaStreamDestination(), mic = micStream ? c.createMediaStreamSource(micStream) : null;
    let output = this.output;
    output.connect(destination); mic?.connect(destination);
    this.recording = {
      // A restarted band gets a new output; the recording follows it.
      reconnect: next => { try { output.disconnect(destination); } catch { /* Gone already. */ } output = next; next.connect(destination); },
      release: () => { try { output.disconnect(destination); } catch { /* Gone already. */ } mic?.disconnect(); this.recording = null; },
    };
    return destination.stream.getAudioTracks();
  }
  releaseRecording() { this.recording?.release(); }
  async close() { this.stop(); this.releaseRecording(); await this.context?.close().catch(() => {}); this.context = null; this.strings.clear(); this.noise = null; }

  // ── Voices ──────────────────────────────────────────────────────────────────
  keep(source, until) { this.sources.add(source); source.onended = () => this.sources.delete(source); source.start(until[0]); source.stop(until[1]); }
  envelope(at, peak, decay, length = decay * 6) {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(peak, at + .002);
    gain.gain.setTargetAtTime(0, at + .002, decay);
    return [gain, at + length];
  }
  noiseBurst(at, bus, peak, decay, filters) {
    const c = this.context, source = c.createBufferSource(); source.buffer = this.noise;
    source.playbackRate.value = .9 + Math.random() * .2;
    const [gain, end] = this.envelope(at, peak, decay);
    let node = source;
    for (const [type, frequency, q = .7] of filters) { const filter = c.createBiquadFilter(); filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; node = node.connect(filter); }
    node.connect(gain).connect(bus);
    this.keep(source, [at, Math.min(end, at + .98)]);
  }
  tone(at, bus, type, from, to, sweep, peak, decay) {
    const c = this.context, osc = c.createOscillator(); osc.type = type;
    osc.frequency.setValueAtTime(from, at); osc.frequency.exponentialRampToValueAtTime(to, at + sweep);
    const [gain, end] = this.envelope(at, peak, decay);
    osc.connect(gain).connect(bus);
    this.keep(osc, [at, end]);
  }
  play(event, at) {
    if (event.part === 'drums') this.drum(event, at);
    else if (event.part === 'piano') this.piano(event, at);
    else this.guitar(event, at);
  }
  drum({ voice, velocity: v }, at) {
    const bus = this.buses.drums;
    if (voice === 'kick') { this.tone(at, bus, 'sine', 150, 46, .11, v, .14); this.noiseBurst(at, bus, v * .25, .004, [['highpass', 1500]]); }
    else if (voice === 'snare') { this.tone(at, bus, 'triangle', 220, 165, .06, v * .45, .06); this.noiseBurst(at, bus, v * .55, .07, [['highpass', 1200], ['peaking', 3500, 1]]); }
    else if (voice === 'hat') this.noiseBurst(at, bus, v * .22, .018, [['highpass', 7500], ['peaking', 10000, 1.2]]);
    else if (voice === 'hat-open') this.noiseBurst(at, bus, v * .2, .1, [['highpass', 7000]]);
    else if (voice === 'crash') { const c = this.context, source = c.createBufferSource(); source.buffer = this.noise; source.loop = true;
      const [gain, end] = this.envelope(at, v * .3, .45), filter = c.createBiquadFilter(); filter.type = 'highpass'; filter.frequency.value = 4200;
      source.connect(filter).connect(gain).connect(bus); this.keep(source, [at, end]); }
    else if (voice === 'tom-high') this.tone(at, bus, 'sine', 260, 170, .15, v * .7, .12);
    else if (voice === 'tom-low') this.tone(at, bus, 'sine', 170, 105, .18, v * .8, .15);
    else if (voice === 'stick') { this.tone(at, bus, 'square', 1900, 1700, .01, v * .12, .012); this.noiseBurst(at, bus, v * .2, .01, [['bandpass', 3000, 2]]); }
  }
  piano({ notes, velocity: v, duration }, at) {
    // A soft, bell-free keys sound: a triangle with a quiet octave, brighter when struck harder.
    const c = this.context, level = v * .32 / Math.sqrt(notes.length), end = at + duration + .25;
    for (const note of notes) {
      const hz = midiHz(note), filter = c.createBiquadFilter(), gain = c.createGain();
      filter.type = 'lowpass'; filter.frequency.setValueAtTime(900 + v * 2600, at); filter.frequency.setTargetAtTime(700, at, .5);
      gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(level, at + .004);
      gain.gain.setTargetAtTime(level * .35, at + .004, .35);
      gain.gain.setTargetAtTime(0, at + duration, .07);
      filter.connect(gain).connect(this.buses.piano);
      for (const [type, ratio, share] of [['triangle', 1, 1], ['sine', 2, .25], ['sine', 1.003, .4]]) {
        const osc = c.createOscillator(), mix = c.createGain(); osc.type = type; osc.frequency.value = hz * ratio; mix.gain.value = share;
        osc.connect(mix).connect(filter); this.keep(osc, [at, end]);
      }
    }
  }
  string(note) {
    if (!this.strings.has(note)) {
      const c = this.context, data = pluck(midiHz(note), c.sampleRate, 2.6, { brightness: .7, sustain: 2.4, seed: note });
      const buffer = c.createBuffer(1, data.length, c.sampleRate); buffer.copyToChannel(data, 0);
      this.strings.set(note, buffer);
    }
    return this.strings.get(note);
  }
  guitar({ voice, notes, velocity: v, duration, direction }, at) {
    const c = this.context, order = direction === 'up' ? [...notes].reverse() : notes;
    // A strum reaches each string a few milliseconds after the last; a palm mute is cut short and dark.
    const spread = voice === 'strum' ? .012 : 0, mute = voice === 'mute', length = mute ? .11 : duration + .1;
    order.forEach((note, i) => {
      const start = at + i * spread, source = c.createBufferSource(), gain = c.createGain();
      source.buffer = this.string(note);
      gain.gain.setValueAtTime(v * .5 / Math.sqrt(notes.length), start);
      gain.gain.setTargetAtTime(0, start + length, mute ? .02 : .06);
      let node = source;
      if (mute) { const filter = c.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900; node = node.connect(filter); }
      node.connect(gain).connect(this.buses.guitar);
      this.keep(source, [start, start + length + .4]);
    });
  }
}
