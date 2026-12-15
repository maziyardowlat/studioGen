import test from 'node:test';
import assert from 'node:assert/strict';
import {arrange,midi,modes,rhythm,spectral,suggestCapo,tuning} from '../src/transcription.js';
import {parseChord,midiHz} from '../src/band.js';
import {extractAAC} from '../src/movie.js';
import {identify} from '../server/identify.js';

const note=(pitch,time=0)=>({pitch,time,duration:.8,level:.7});
test('offline transcription separates a triad and tracks a delayed attack',()=>{
  const data=Float32Array.from({length:44100},(_,i)=>i<11025?0:
    [60,64,67].reduce((s,p)=>s+Math.sin(2*Math.PI*midiHz(p)*i/22050),0)/3);
  const notes=spectral(data);
  assert.deepEqual(notes.map(n=>n.pitch),[60,64,67]);
  for(const n of notes) assert.ok(Math.abs(n.time-.5)<.09);
  assert.deepEqual(spectral(new Float32Array(22050)),[]);
});
test('easy arrangements constrain stretches and preserve timestamp and pitch class',()=>{
  const notes=[24,40,48,55,59,64,72,84,100].map(p=>note(p,.187));
  for(let capo=0;capo<=9;capo++){
    const [group]=arrange(notes,'Faithful',capo,true);
    assert.equal(new Set(group.map(n=>n.string)).size,group.length);
    const frets=group.map(n=>n.fret).filter(Boolean);
    assert.ok(Math.max(...frets)-Math.min(...frets)<=2);
    for(const n of group){
      assert.ok(n.fret>=0 && n.fret<=5);
      assert.equal(n.pitch,tuning[n.string]+capo+n.fret);
      assert.equal(n.time,.187);
      assert.ok(notes.some(x=>x.pitch%12===n.pitch%12));
    }
  }
});
test('melody picks the highest voice and stops a string at the next attack',()=>{
  const notes=[note(48),note(64),note(64,.311)];
  const groups=arrange(notes,'Melody',0,false);
  assert.deepEqual(groups.flat().map(n=>n.pitch),[64,64]);
  assert.equal(groups[0][0].duration,.311);
  assert.equal(notes[1].duration,.8);
});
test('fingerstyle keeps the bass and lead',()=>{
  const notes=[40,45,50,55,64].map(p=>note(p));
  const [group]=arrange(notes,'Fingerstyle',0,false);
  assert.deepEqual(group.map(n=>n.pitch).slice(0,2),[64,40]);
  assert.ok(group.length<=3);
  assert.equal(suggestCapo(notes),0);
});
test('rhythm anchors strums to the recorded attacks',()=>{
  const notes=rhythm([note(60,.113),note(55,2.127)],[parseChord('C'),parseChord('Am')],120,0);
  assert.deepEqual(notes.map(n=>n.pitch%12),[0,4,7,9,0,4]);
  assert.equal(notes[3].time,2.127);
});
test('mode distinguishes sparse input from a complete Dorian phrase',()=>{
  assert.match(modes([note(60)]),/Too few/);
  assert.match(modes([62,64,65,67,69,71,72,74].map((p,i)=>note(p,i))),/D Dorian/);
});
test('MIDI contains one track and correct variable length time delta',()=>{
  const bytes=Buffer.from(midi([[note(64,.5)]],120));
  assert.equal(bytes.toString('ascii',0,4),'MThd');
  assert.equal(bytes.readUInt32BE(18),bytes.length-22);
  assert.deepEqual([...bytes.slice(32,36)],[131,96,144,64]);
});
test('invalid MOV data is rejected',()=>assert.throws(()=>extractAAC(new ArrayBuffer(48))));
test('title lookup blocks other origins and handles missing credentials without uploading',async()=>{
  const req={method:'POST',headers:{host:'localhost:5173',origin:'https://example.org','content-type':'audio/wav'}};
  const res={writeHead(code){this.code=code},end(){}};
  await identify(req,res,{});
  assert.equal(res.code,403);
  req.headers.origin='http://localhost:5173';
  await identify(req,res,{});
  assert.equal(res.code,503);
});
