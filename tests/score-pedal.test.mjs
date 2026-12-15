// Pedalling as a pianist writes it: pressed with the harmony and changed when it changes, once.
// Measured on the original test pieces (score-fixtures.mjs), played with pedal and human timing:
// the score marked a change on the bar line and another an eighth later, at the estimated chord
// change. A pianist does not change the pedal twice within a beat, and Verovio drops a bracket
// whose two ends land on the same left-hand note, so the page showed fewer pedal marks than the
// MusicXML had.
import test from 'node:test';
import assert from 'node:assert/strict';
import {WALTZ,LYRICAL,BARCAROLLE,MINOR,perform,transcribe,readMusicXML} from './score-fixtures.mjs';

// Every pedal mark with where it falls, in ticks (48 a quarter) from the start of the piece.
function pedalMarks(xml){
  const parsed=readMusicXML(xml),marks=[];
  let start=0;
  for(const m of parsed.measures){
    for(const d of m.directions){
      const type=/<pedal type="(\w+)"/.exec(d.body)?.[1];
      if(!type)continue;
      const offset=+(/<offset>(-?\d+)<\/offset>/.exec(d.body)?.[1]??0)*48/parsed.divisions;
      marks.push({type,at:start+d.at+Math.round(offset),measure:m.number});
    }
    start+=m.expected??m.written;
  }
  return marks;
}
const beatOf=fx=>fx.sig==='6/8'?72:48;

for(const fx of [MINOR,LYRICAL,BARCAROLLE,WALTZ]){
  test(fx.title+': the pedal is never changed twice within a beat',()=>{
    const played=perform(fx,{jitter:.02,rubato:.05,pedal:true,levelNoise:.08,seed:3});
    const marks=pedalMarks(transcribe(played.notes,played.end).xml);
    assert.ok(marks.length>=2,'the left hand rings on under the pedal, so the score pedals it');
    const close=[];
    for(let i=1;i<marks.length;i++){
      const a=marks[i-1],b=marks[i];
      if(a.type!=='stop' && b.at-a.at<beatOf(fx))close.push(a.type+' then '+b.type+' '+(b.at-a.at)+' ticks apart in bar '+b.measure);
    }
    assert.deepEqual(close,[],close.length+' of '+marks.length+' marks follow the one before within a beat');
  });
}

// A piece whose harmony changes once a bar, on the downbeat (the G minor study: G, Cm, D7, G…)
// needs one pedal change a bar, on the downbeat.
test('Minor Study (test): one pedal change a bar, on beat one, where the harmony changes once a bar',()=>{
  const played=perform(MINOR,{jitter:.015,pedal:true,seed:5});
  const marks=pedalMarks(transcribe(played.notes,played.end).xml).filter(m=>m.type!=='stop');
  const perBar=new Map();
  for(const m of marks)perBar.set(m.measure,(perBar.get(m.measure)??0)+1);
  const extra=[...perBar].filter(([,n])=>n>1).map(([bar,n])=>'bar '+bar+': '+n);
  assert.deepEqual(extra,[],'bars with more than one pedal mark');
});
