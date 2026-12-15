import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDemoRecorder} from '../src/demo-recorder.js';

for(const page of ['Session Band','Transcribe']) test(page+' saves one clip per stop and preserves playback',async t=>{
  const elements={'record-demo':{},'record-hint':{},'demo-download':{click(){this.count=(this.count||0)+1}}};
  const button=elements['record-demo'],link=elements['demo-download'];
  const track=()=>({getSettings:()=>({displaySurface:'browser'}),stop(){this.stopped=true}});
  let video,audio,cancel=false;
  class Stream {
    constructor(tracks){this.tracks=tracks}
    getTracks(){return this.tracks}
    getVideoTracks(){return [video]}
    getAudioTracks(){return [audio]}
  }
  class Recorder {
    static isTypeSupported(type){return type.includes('vp8') || type.includes('avc1')}
    constructor(stream,options){this.stream=stream;this.mimeType=options.mimeType}
    start(){this.state='recording'}
    stop(){
      this.state='inactive';
      this.ondataavailable({data:new Blob(['test'],{type:this.mimeType})});
      this.onstop();
    }
  }
  const device={async getDisplayMedia(opts){
    assert.equal(opts.audio,false);
    if(cancel)throw new DOMException('Cancelled','NotAllowedError');
    video=track();return new Stream([video]);
  }};
  for(const [name,value] of Object.entries({window:{MediaRecorder:Recorder,addEventListener(){}},document:{getElementById:id=>elements[id]},navigator:{mediaDevices:device},MediaRecorder:Recorder,MediaStream:Stream})){
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
  const endpoints=new Set();
  let active=false;
  const ctx={createConstantSource:()=>({offset:{},connect(dest){assert.ok(endpoints.has(dest))},
    start(){active=true},stop(){active=false},disconnect(){}}),resume:async()=>{},destination:{},createGain:()=>({connect:x=>endpoints.add(x),disconnect:x=>endpoints.delete(x)}),
    createMediaStreamDestination(){audio=track();return {stream:new Stream([audio])}}};
  const output=setupDemoRecorder(()=>ctx,page);
  for(const fromBrowser of [false,true]){
    await button.onclick();
    assert.equal(button.ariaPressed,'true');
    assert.equal(endpoints.size,2);
    assert.equal(active,true);
    if(fromBrowser)video.onended();else await button.onclick();
    assert.equal(active,false);
    assert.ok(video.stopped && audio.stopped);
    assert.deepEqual([...endpoints],[ctx.destination]);
    assert.equal(output(ctx),output(ctx));
    assert.match(link.download,page==='Transcribe'?/\.mp4$/:/\.webm$/);
  }
  cancel=true;await button.onclick();
  assert.equal(button.disabled,false);
  assert.equal(link.count,2);
  URL.revokeObjectURL(link.href);
});
