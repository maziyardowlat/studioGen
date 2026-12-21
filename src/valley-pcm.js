// Capture only the post-master stereo bus. Batch PCM to keep UI traffic low.
class TakePCM extends AudioWorkletProcessor {
  block = new Int16Array(16384);
  index = 0;
  constructor() {
    super();
    this.port.onmessage = () => {
      this.flush();
      this.port.postMessage(null);
      this.done = true;
    };
  }
  flush() {
    if (!this.index) return;
    const pcm = this.block.slice(0, this.index);
    this.port.postMessage(pcm, [pcm.buffer]);
    this.index = 0;
  }
  process([input], [output]) {
    if (this.done) return false;
    for (let i = 0; i < output[0].length; i++) {
      for (let ch = 0; ch < 2; ch++) {
        const v = input[ch]?.[i] ?? input[0]?.[i] ?? 0;
        this.block[this.index++] = Math.round(
          Math.max(-1, Math.min(1, v)) * 32767,
        );
      }
      if (this.index === this.block.length) this.flush();
    }
    return true;
  }
}
registerProcessor("take-pcm", TakePCM);
