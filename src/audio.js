import { emptyFeatures, extractFeatures } from './engine.js';
import { AudioResponse } from './audio-response.js';

export class Microphone {
  constructor() { this.cancelEcho = false; this.stream = null; this.context = null; this.analyser = null; this.request = 0; this.toneProfile = null; this.response = new AudioResponse(); this.lastRead = null; }
  async start() {
    const request = ++this.request;
    if (!window.isSecureContext) throw new Error('INSECURE');
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('UNAVAILABLE');
    let stream;
    try {
      // Preserve the guitar signal: speech processing would flatten dynamics and suppress sustained notes.
      // Echo cancellation is the one exception, and only on request: it lets the browser take the
      // play-along band back out of the microphone when the band comes from the speakers.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: this.cancelEcho, noiseSuppression: false, autoGainControl: false }, video: false });
      if (request !== this.request) { stream.getTracks().forEach(track => track.stop()); return false; }
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) throw new Error('UNAVAILABLE');
      this.context = new AudioContext({ latencyHint: 'interactive' });
      await this.context.resume();
      if (request !== this.request) { stream.getTracks().forEach(track => track.stop()); await this.context.close(); this.context = null; return false; }
      this.stream = stream;
      this.source = this.context.createMediaStreamSource(stream);
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = .12;
      this.source.connect(this.analyser);
      // Deliberately do not connect to the audio destination: microphone monitoring would create feedback.
      this.samples = new Float32Array(this.analyser.fftSize);
      this.spectrum = new Float32Array(this.analyser.frequencyBinCount);
      this.previous = new Float32Array(this.analyser.frequencyBinCount).fill(-Infinity);
      this.response = new AudioResponse(this.toneProfile); this.lastRead = null;
      return true;
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      await this.context?.close().catch(() => {});
      this.context = null; this.stream = null; this.analyser = null;
      throw error;
    }
  }
  read(sensitivity) {
    if (!this.analyser || this.context?.state !== 'running') return emptyFeatures();
    this.analyser.getFloatTimeDomainData(this.samples);
    this.analyser.getFloatFrequencyData(this.spectrum);
    const features = extractFeatures(this.samples, this.spectrum, this.previous, this.context.sampleRate, this.analyser.fftSize);
    this.previous.set(this.spectrum);
    const now = this.context.currentTime;
    const dt = this.lastRead === null ? 1 / 60 : now - this.lastRead;
    this.lastRead = now;
    const response = this.response.update(features, Number.isFinite(dt) && dt > 0 ? dt : 1 / 60, sensitivity);
    this.toneProfile = this.response.toneLearning.profile;
    return response;
  }
  calibrate() { if (this.analyser) this.response.beginCalibration(); }
  async stop() {
    this.response.toneLearning.cancel();
    this.request++;
    this.stream?.getTracks().forEach(track => track.stop());
    this.source?.disconnect();
    await this.context?.close().catch(() => {});
    this.stream = null; this.context = null; this.analyser = null;
  }
}

export function microphoneError(error) {
  if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') return 'Microphone access was blocked. In Chrome, open the site controls beside the address bar and allow Microphone. Also check System Settings → Privacy & Security → Microphone for Chrome, then try again. You can explore the demo meanwhile.';
  if (error.name === 'NotFoundError' || error.message === 'UNAVAILABLE') return 'No microphone is available. Check your Mac’s input device in System Settings → Sound → Input, then try again. The demo works without a microphone.';
  if (error.name === 'NotReadableError') return 'Your microphone could not be opened. Check the selected input device, close other apps using it, and try again.';
  if (error.message === 'INSECURE') return 'Microphone access needs HTTPS or localhost. Open this app at its secure URL or run npm run dev and use http://localhost:5173.';
  return 'The microphone could not start. Check Chrome’s microphone permissions and your sound input, then try again. You can still use the demo.';
}
