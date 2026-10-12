import test from 'node:test';
import assert from 'node:assert/strict';
import {VisualState,extractFeatures,emptyFeatures,demoFeatures} from '../src/engine.js';
const signal=(level,brightness=.2,rhythm=.1)=>({...emptyFeatures(),level,rms:level/9,brightness,rhythm,onset:rhythm,bass:.3,mid:.5,treble:.2});
const advance=(state,features,seconds,active=true)=>{for(let i=0;i<Math.round(seconds*60);i++)state.update(features,1/60,active);};

test('silent input and an empty spectral history cannot create NaN or a false onset',()=>{
 const features=extractFeatures(new Float32Array(2048),new Float32Array(1024).fill(-Infinity),null,48000,2048);
 assert.equal(features.level,0);assert.equal(features.brightness,0);assert.equal(features.onset,0);
 assert.ok(Object.values(features).every(Number.isFinite));
});
test('strong strums produce a higher level than quiet notes and sensitivity does not alter raw RMS',()=>{
 const quiet=new Float32Array(2048).fill(.015),loud=new Float32Array(2048).fill(.09),spectrum=new Float32Array(1024).fill(-70);
 const a=extractFeatures(quiet,spectrum,spectrum,48000,2048,1),b=extractFeatures(loud,spectrum,spectrum,48000,2048,1),c=extractFeatures(quiet,spectrum,spectrum,48000,2048,2);
 assert.ok(b.level>a.level*4);assert.ok(c.level>a.level);assert.equal(a.rms,c.rms);
});
test('the same input intensity distinguishes a low-frequency note from a bright harmonic',()=>{
 const samples=new Float32Array(2048).fill(.03),low=new Float32Array(1024).fill(-Infinity),high=low.slice();low[5]=-12;high[180]=-12;
 const a=extractFeatures(samples,low,low,48000,2048),b=extractFeatures(samples,high,high,48000,2048);
 assert.equal(a.level,b.level);assert.ok(b.brightness>a.brightness);assert.ok(a.bass>.99);assert.ok(b.treble>.99);
});
test('an isolated strong note cannot switch a quiet world',()=>{
 const state=new VisualState();advance(state,signal(.18),12);advance(state,signal(1,.8,1),.15);advance(state,signal(.18),10);
 assert.equal(state.world,'forest');assert.equal(state.nextWorld,null);
});
test('sustained heavy playing changes the world through a continuous crossfade',()=>{
 const state=new VisualState();let seen=false,previous=0;
 for(let i=0;i<1200;i++){
  state.update(signal(.9,.3,.6),1/60,true);
  if(state.nextWorld){seen=true;assert.equal(state.nextWorld,'storm');assert.ok(state.transition>=previous);assert.ok(state.transition<=1);previous=state.transition;}
 }
 assert.ok(seen);assert.equal(state.world,'storm');assert.equal(state.nextWorld,null);
});
test('a manual world remains locked through changing sounds and silence until auto is enabled',()=>{
 const state=new VisualState();state.selectWorld('cosmos');advance(state,signal(.9),30);advance(state,emptyFeatures(),12);
 assert.equal(state.world,'cosmos');assert.equal(state.automatic,false);
 state.setAutomatic(true);advance(state,signal(.9,.3,.4),20);assert.equal(state.world,'storm');
});
test('enabling automatic mode grants the current world a full dwell period',()=>{
 const state=new VisualState();state.selectWorld('city');advance(state,signal(.9),8);state.setAutomatic(true);advance(state,signal(.9),10);
 assert.equal(state.world,'city');assert.equal(state.nextWorld,null);advance(state,signal(.9),6);assert.equal(state.world,'storm');
});
test('a new manual choice during a crossfade is queued without resetting the current blend',()=>{
 const state=new VisualState();state.selectWorld('storm');advance(state,signal(.3),2);const blend=state.transition;
 state.selectWorld('city');assert.equal(state.nextWorld,'storm');assert.equal(state.transition,blend);assert.equal(state.queuedWorld,'city');
 advance(state,signal(.3),8);assert.equal(state.world,'city');assert.equal(state.nextWorld,null);assert.equal(state.automatic,false);
});
test('silence fades gradually and resumed playing restores presence smoothly',()=>{
 const state=new VisualState();advance(state,signal(.5),5);const before=state.presence;
 state.update(emptyFeatures(),1/60,true);assert.ok(state.presence<before);assert.ok(state.presence>.9);
 advance(state,emptyFeatures(),20);assert.ok(state.presence<.1);
 const darkness=state.presence;state.update(signal(.5),1/60,true);assert.ok(state.presence>darkness);assert.ok(state.presence<.2);
 advance(state,signal(.5),3);assert.ok(state.presence>.9);
});
test('the complete demo visits all four worlds then fades toward darkness',()=>{
 const state=new VisualState(),visited=new Set([state.world]);
 for(let i=0;i<3600;i++){state.update(demoFeatures(i/60),1/60,true);visited.add(state.world);}
 assert.deepEqual(visited,new Set(['forest','city','storm','cosmos']));advance(state,emptyFeatures(),14,false);assert.ok(state.presence<.1);
});
test('alternating short phrases cannot cause rapid world thrashing',()=>{
 const state=new VisualState();let changes=0,last=state.world;
 for(let i=0;i<60*60;i++){state.update(signal(i%120<60?.9:.18,i%120<60?.8:.2,.4),1/60,true);if(state.world!==last){changes++;last=state.world;}}
 assert.ok(changes<=3,'rapid alternating notes must not cause frequent world switches');
});
