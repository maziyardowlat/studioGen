// Emit 40 ms frames from a 16 kHz voice graph, without monitoring the microphone.
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame=new Int16Array(640);
    this.index=0;
  }
  process(inputs) {
    const channel=inputs[0]?.[0];
    if(channel) for(const x of channel) {
      this.frame[this.index++]=Math.max(-32768,Math.min(32767,x*32768));
      if(this.index===this.frame.length) {
        this.port.postMessage(this.frame.buffer,[this.frame.buffer]);
        this.frame=new Int16Array(640);
        this.index=0;
      }
    }
    return true;
  }
}
registerProcessor('station-voice',VoiceCapture);
