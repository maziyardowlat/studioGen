// Batch microphone frames so the main thread can retain a rolling minute.
class Memory extends AudioWorkletProcessor {
  i = 0;
  frame = new Float32Array(4096);
  process(inputs) {
    for (const sample of inputs[0]?.[0] || []) {
      this.frame[this.i++] = sample;
      if (this.i === 4096) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(4096);
        this.i = 0;
      }
    }
    return true;
  }
}
registerProcessor("memory", Memory);
