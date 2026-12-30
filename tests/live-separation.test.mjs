import test from 'node:test';
import assert from 'node:assert/strict';
import {separateSong,stemLevels} from '../src/live-separation.js';
import {recordingFrame} from '../src/live-recording.js';

class Stereo {
  constructor({length}) { this.channels=[new Float32Array(length),new Float32Array(length)]; }
  getChannelData(i) { return this.channels[i]; }
}

test('stem envelopes retain right-only sound and reject faint bleed in silent parts',()=>{
  const stems=Array.from({length:6},()=>new Stereo({length:882*3+1}));
  stems[4].channels[1].fill(.3,882);
  stems[2].channels[0].fill(.0001);
  const levels=stemLevels(stems);
  assert.equal(levels[4][0],0);
  assert.ok(levels[4][1]>.8);
  assert.ok(levels[2].every(x=>x===0));
  assert.ok(levels.every(row=>row.length===4&&row.every(Number.isFinite)));
});

test('solo hides the louder muted instrument from the visual cue',()=>{
  const song={bands:[[.8],[.4],[0],[0],[1],[0]],interval:.02,beats:[0,.5],
    split:true,labels:['Piano','Bass','Guitar','Drums','Vocals','Other']};
  const view=recordingFrame(song,0,'off',[false,true,false,false,false,false]);
  assert.equal(view.title,'Bass');
  assert.equal(view.levels[4],-1);
  assert.equal(recordingFrame(song,0,'off',Array(6).fill(false)).title,'Rest');
});

test('two model windows preserve stereo, reorder instrument pairs, and crossfade the overlap',async t=>{
  const size=343980, stride=size*3/4;
  const oldWorker=globalThis.Worker,oldBuffer=globalThis.AudioBuffer;
  t.after(()=>{globalThis.Worker=oldWorker;globalThis.AudioBuffer=oldBuffer});
  let calls=0,stopped=false;
  globalThis.AudioBuffer=Stereo;
  globalThis.Worker=class {
    constructor(){queueMicrotask(()=>this.onmessage({data:{ready:true}}))}
    postMessage(block){
      assert.equal(block.length,2*size);
      assert.equal(block[size],block[0]);
      const samples=new Float32Array(size*12);
      for(let i=0;i<12;i++)samples.fill(1+i+calls*2,i*size,(i+1)*size);
      calls++;
      queueMicrotask(()=>this.onmessage({data:{samples}}));
    }
    terminate(){stopped=true}
  };
  const input=new Float32Array(size+200).fill(.5);
  const tracks=await separateSong({length:input.length,numberOfChannels:1,getChannelData:()=>input},
    new AbortController().signal,()=>{});
  assert.equal(calls,2);
  assert.equal(stopped,true);
  assert.deepEqual(tracks.map(track=>track.channels[0][0]),[11,3,9,1,7,5]);
  const right=tracks[3].channels[1];
  assert.equal(right[stride],2);
  assert.ok(Math.abs(right[stride+Math.floor(size/8)]-3)<.0001);
  assert.equal(right.at(-1),4);
});
