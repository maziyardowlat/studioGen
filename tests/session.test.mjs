import test from 'node:test';
import assert from 'node:assert/strict';
import { timing, harmony, groove, wav } from '../src/session-engine.js';

test('detects a leading rest, pulse and bar change',()=>{
  const rate=48000;
  const data=Float32Array.from({length:rate*4.5},(_,i)=>{
    const t=i/rate-.5;
    if(t<0) return 0;
    const notes=t<2?[261.63,329.63,392]:[220,261.63,329.63];
    return Math.exp(-6*(t%.5))*notes.reduce((s,f)=>s+Math.sin(t*2*Math.PI*f),0);
  });
  assert.deepEqual(timing(data,rate),{bpm:120,start:.5});
  assert.equal(harmony(data,rate,120,.5),'C Am');
});
test('silence has no beat',()=>assert.throws(()=>timing(new Float32Array(44100),44100),/Silent/));
test('tropical takes change rhythm and respect articulation',()=>{
  const takes=[0,1,2].map(i=>groove('Passionfruit soft muted guitar',i));
  assert.equal(takes[0].style,'Tropical');
  assert.ok(takes.every(t=>t.mute && t.level<groove('energetic',0).level));
  assert.equal(new Set(takes.map(t=>t.strum.join())).size,3);
});
test('stereo WAV interleaves channels and clips safely',()=>{
  const bytes=wav({sampleRate:48000,length:2,getChannelData:c=>c?[-2,.5]:[2,0]});
  const view=new DataView(bytes);
  assert.equal(view.getUint32(24,true),48000);
  assert.equal(view.getUint32(40,true),8);
  assert.deepEqual([...new Int16Array(bytes,44)],[32767,-32767,0,16383]);
});

import { beatMap, estimateKey } from '../src/session-engine.js';

test('follows a gradually accelerating performance and supports a fixed tempo override',()=>{
  const rate=48000, data=new Float32Array(rate*32), attacks=[];
  let t=.5;
  for(let i=0;i<50;i++){
    attacks.push(t);
    data.fill(1,Math.round(t*rate),Math.round(t*rate)+960);
    t+=.63-.001*i;
  }
  const pulse=timing(data,rate,true);
  assert.equal(pulse.uncertain,false);
  const beats=beatMap(pulse,pulse.bpm,pulse.start,32);
  attacks.forEach((time,i)=>assert.ok(Math.abs(time-beats[i])<.015));
  const fixed=beatMap(pulse,120,.75,32,false);
  assert.deepEqual(fixed.slice(0,3),[.75,1.25,1.75]);
  const shifted=beatMap(pulse,pulse.bpm,.55,32);
  assert.ok(Math.abs(shifted[10]-beats[10]-.05)<1e-6);
});
test('flags an isolated attack and estimates major and minor keys',()=>{
  const data=new Float32Array(48000);
  data.fill(1,4800,5800);
  assert.equal(timing(data,48000,true).uncertain,true);
  assert.equal(estimateKey('Am F C G'),'A minor');
  assert.equal(estimateKey('C F G C'),'C major');
});

test('a stray pickup and louder subdivisions do not displace the pulse',()=>{
  const rate=10000, data=new Float32Array(rate*12);
  data.fill(.15,1000,1200);
  for(let i=0;i<20;i++){
    const at=4000+5800*i;
    data.fill(.6,at,at+150);
    if(i>=5 && i<11) data.fill(1,at+1100,at+1300);
  }
  const pulse=timing(data,rate,true);
  assert.equal(pulse.start,.4);
  for(let i=0;i<20;i++)assert.ok(Math.abs(pulse.beats[i]-(.4+.58*i))<.012);
});

import { drumDynamics } from '../src/session-engine.js';
test('drums breathe around a slowdown and return gradually after two stable beats',()=>{
  const beats=[0];
  for(const span of [.59,.59,.59,.59,.63,.64,.63,.59,.59,.59,.59]) beats.push(beats.at(-1)+span);
  const levels=drumDynamics(beats);
  assert.deepEqual(levels.slice(0,3),[1,1,1]);
  assert.ok(levels[3]<1);
  assert.deepEqual(levels.slice(4,7),[0,0,0]);
  assert.ok(levels[7]>0 && levels[7]<levels[8] && levels[8]<levels[9]);
  assert.equal(levels[9],1);
});
test('isolated jitter leaves drums intact while silent passages suppress hits',()=>{
  const beats=[0,.5,1,1.53,2.03,2.53,3.03,3.53];
  assert.ok(drumDynamics(beats).every(x=>x===1));
  const levels=drumDynamics(beats,[false,false,true,true]);
  assert.equal(levels[2],0);
  assert.equal(levels[3],0);
  assert.ok(levels[4]>0 && levels[4]<1);
});
test('half-time holds the kit for two more beats without moving later hits',()=>{
  const beats=[0,.6,1.2,1.8,2.4,3,3.6,4.2,4.8,5.4,6];
  const levels=drumDynamics(beats,[false,false,true,true],2);
  assert.deepEqual(levels,[1,.55,0,0,0,0,.48,.74,1,1]);
});
