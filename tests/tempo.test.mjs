// The tempo of the score: a piece is written at the speed it is played, not at twice it, however
// its rhythm is broken up and whichever few notes the AI model places a hair early or late.
import test from 'node:test';
import assert from 'node:assert/strict';
import {transcribe,random} from './score-fixtures.mjs';
import {barGrid,METERS} from '../src/tab.js';

// An original riff (D, A, F# minor, E; two bars of 4/4): each chord comes in on the rhythm
// 3+5+3+5 eighths. The left hand leaves gaps, and the tune moves mostly with the chords, so
// neither hand alone plays an even beat. Five rounds.
const RIFF=[
  {at:0,bass:38,inner:[[1,57]],tune:[[0,74,3]]},
  {at:3,bass:45,inner:[[1,52],[3,57]],tune:[[0,73,3],[3,69,2]]},
  {at:8,bass:42,inner:[[1,57]],tune:[[0,69,3]]},
  {at:11,bass:40,inner:[[1,52],[3,56]],tune:[[0,71,3],[3,68,2]]}
];
function riff(quarter,seed,{jitter=.01,levelNoise=.05,running=false}={}){
  const rand=random(seed),eighth=30/quarter,notes=[];
  const off=by=>(rand()*2-1)*by;
  const add=(at,pitch,length,level)=>notes.push({time:+(.4+at*eighth+off(jitter)).toFixed(4),pitch,duration:+(length*eighth*.95).toFixed(4),level:+(level*(1+off(levelNoise))).toFixed(3)});
  for(let round=0;round<5;round++)for(const c of RIFF){
    const at=round*16+c.at;
    add(at,c.bass,3,.65);
    if(running)for(let k=1;k<(c.at%8?5:3);k++)add(at+k,c.bass+[12,7][k%2],1,.5);
    else for(const [k,p] of c.inner)add(at+k,p,1.5,.5);
    for(const [k,p,length] of running?c.tune.slice(0,1):c.tune)add(at+k,p,length,.7);
  }
  notes.sort((a,b)=>a.time-b.time||a.pitch-b.pitch);
  return {notes,end:Math.max(...notes.map(n=>n.time+n.duration))+.5};
}

test('a riff of threes and fives (3+5+3+5 eighths) is written in 4/4 at the tempo played, whatever the timing noise',()=>{
  const wrong=[];
  for(const quarter of [88,101,112])for(let seed=1;seed<=12;seed++){
    const {notes,end}=riff(quarter,seed),{score}=transcribe(notes,end);
    if(score.meter.sig!=='4/4' || Math.abs(score.tempo.bpm/quarter-1)>.1)
      wrong.push(quarter+' (take '+seed+'): '+score.meter.sig+' at '+score.tempo.bpm);
  }
  assert.deepEqual(wrong,[],wrong.join('; '));
});

test('a tune in threes and fives over running eighths does not bend the beat: every bar lasts what it was played',()=>{
  const wrong=[];
  for(const quarter of [88,101,112])for(let seed=1;seed<=12;seed++){
    const {notes,end}=riff(quarter,seed,{running:true}),{score}=transcribe(notes,end);
    const bars=score.measures.slice(1,-1).map(m=>(m.seconds[1]-m.seconds[0])/(240/quarter));
    if(score.meter.sig!=='4/4' || Math.abs(score.tempo.bpm/quarter-1)>.05 || bars.some(b=>Math.abs(b-1)>.1))
      wrong.push(quarter+' (take '+seed+'): '+score.meter.sig+' at '+score.tempo.bpm+', bars '+Math.min(...bars).toFixed(2)+' to '+Math.max(...bars).toFixed(2)+' of their length');
  }
  assert.deepEqual(wrong,[],wrong.join('; '));
});

test('a pulse of eighths is never counted as quarters at over 180 a minute',()=>{
  // Every third pulse leans, which fits a bar of three quarters as well as it fits 6/8.
  const pulse=.29,track=Array.from({length:72},(_,i)=>({time:i*pulse,count:i,run:0}));
  const melody=[],accompaniment=[];
  track.forEach(({time},i)=>{
    if(i%3===0){accompaniment.push({time,pitch:40,duration:pulse*3,level:.8});melody.push({time,pitch:72,duration:pulse*3,level:.8})}
    else accompaniment.push({time,pitch:55,duration:pulse,level:.4});
  });
  const grid=barGrid({beat:pulse,melody,accompaniment,chords:[]},track,72*pulse);
  assert.ok(grid.bpm<=180,grid.sig+' at '+grid.bpm);
  assert.ok(METERS.includes(grid.meter));
});
