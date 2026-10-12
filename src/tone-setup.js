import { ToneLearning, validToneProfile } from './tone-learning.js';

const key = 'formant-tone-profile-v1';
const $ = id => document.getElementById(id);
export class ToneSetup {
  constructor(mic, session, startMic, controlsChanged) {
    this.mic = mic; this.session = session; this.controlsChanged = controlsChanged;
    this.step = 'gentle'; this.lastResult = null; this.feedback = ''; this.storageError = false;
    try {
      const profile = JSON.parse(localStorage.getItem(key));
      if (validToneProfile(profile)) { mic.toneProfile = profile; mic.response.toneLearning = new ToneLearning(profile); }
    } catch { /* An unavailable or invalid saved profile leaves default detection active. */ }
    this.savedProfile = mic.toneProfile;
    this.lastLearner = mic.response.toneLearning;
    $('tone-button').addEventListener('click', () => {
      this.step = 'gentle'; this.feedback = ''; this.lastResult = null;
      $('tone-dialog').showModal(); this.update();
    });
    $('tone-start-mic').addEventListener('click', async () => {
      await startMic();
      if (this.session().source !== 'mic') this.feedback = $('input-error').textContent || 'Start your microphone to learn your tones.';
      this.update();
    });
    $('tone-capture').addEventListener('click', () => {
      if (!this.canCapture() || this.step === 'done') return;
      this.feedback = ''; this.lastResult = null;
      mic.response.toneLearning.begin(this.step); this.controlsChanged(); this.update();
    });
    $('tone-reset').addEventListener('click', () => {
      mic.toneProfile = null; mic.response.toneLearning = new ToneLearning(); this.savedProfile = null;
      this.step = 'gentle'; this.feedback = 'Saved tones cleared. Default detection is active.';
      try { localStorage.removeItem(key); } catch { this.storageError = true; }
      this.controlsChanged(); this.update();
    });
    $('tone-done').addEventListener('click', () => $('tone-dialog').close());
    $('tone-dialog').addEventListener('close', () => { mic.response.toneLearning.cancel(); this.controlsChanged(); });
  }
  canCapture() {
    const session = this.session();
    return session.source === 'mic' && !session.recording && !this.mic.response.calibration && !this.mic.response.toneLearning.capture;
  }
  update() {
    const mic = this.mic, session = this.session(), learner = mic.response.toneLearning;
    if (learner !== this.lastLearner) {
      this.lastLearner = learner; this.step = 'gentle'; this.lastResult = null;
      this.feedback = '';
    }
    if (mic.toneProfile !== this.savedProfile) {
      this.savedProfile = mic.toneProfile;
      try { if (mic.toneProfile) localStorage.setItem(key, JSON.stringify(mic.toneProfile)); }
      catch { this.storageError = true; }
    }
    $('tone-button').disabled = !session.ready || session.starting || session.recording || session.generating || Boolean(mic.response.calibration);
    $('tone-status').textContent = mic.toneProfile ? this.storageError ? 'Your tones learned for this session' : 'Your tones learned · saved here' : 'Match your gentle and heavy playing';
    if (!$('tone-dialog').open) return;
    const capture = learner.capture;
    if (learner.result && learner.result !== this.lastResult) {
      this.lastResult = learner.result;
      this.feedback = learner.result.error || (learner.result.kind === 'gentle' ? 'Gentle captured. Now use your distorted tone and play a heavy riff.' : 'Your tones are learned. Leave Auto on and play freely.');
      if (!learner.result.error) this.step = learner.result.kind === 'gentle' ? 'heavy' : 'done';
      this.controlsChanged();
    }
    $('tone-start-mic').hidden = session.source === 'mic';
    $('tone-start-mic').disabled = !session.ready || session.starting || session.recording || session.generating;
    $('tone-capture').hidden = this.step === 'done';
    $('tone-capture').disabled = !this.canCapture();
    $('tone-capture').textContent = capture ? 'Listening…' : `Capture ${this.step === 'heavy' ? 'heavy' : 'gentle'} · 5s`;
    $('tone-reset').hidden = !mic.toneProfile; $('tone-reset').disabled = Boolean(capture);
    $('tone-gentle-step').classList.toggle('complete', this.step !== 'gentle');
    $('tone-heavy-step').classList.toggle('complete', this.step === 'done');
    $('tone-progress').hidden = !capture;
    $('tone-progress').setAttribute('aria-valuenow', String(capture ? Math.min(5, capture.elapsed).toFixed(1) : 0));
    $('tone-progress').firstElementChild.style.width = `${capture ? capture.elapsed / 5 * 100 : 0}%`;
    $('tone-guidance').textContent = capture ? `Play ${capture.kind === 'gentle' ? 'gently' : 'your heavy riff'} · ${Math.max(1, Math.ceil(5 - capture.elapsed))}s` :
      this.step === 'done' ? 'Ready for your playing' : session.source !== 'mic' ? 'Start your microphone, then capture each example.' :
      this.step === 'gentle' ? '1 of 2 · Play your gentle phrase when you click Capture.' : '2 of 2 · Switch to your distorted tone, then click Capture.';
    $('tone-feedback').textContent = this.feedback;
  }
}
