import test from 'node:test';
import assert from 'node:assert/strict';
import {rollRange,bandLanes} from '../src/visual.js';
import {analyze,autoPlan,perform} from '../src/heavy.js';

const note=(time,pitch,duration=.4,level=.6)=>({time,pitch,duration,level});
function piece(){
  const notes=[];
  [74,77,74,79,77,74,81,79].forEach((p,i)=>notes.push(note(i*.5,p,.45,.65)));
  const roots=[[38,45,50,53],[36,43,48,52],[34,41,46,50],[33,40,45,49]];
  for(let bar=0;bar<8;bar++){
    const shape=roots[Math.floor(bar/2)%4];
    for(let k=0;k<8;k++)notes.push(note(4+bar*2+k*.25,shape[[0,1,2,1,3,1,2,1][k]],.24,.45));
    notes.push(note(4+bar*2,[62,65,67,69][bar%4],.9,.7));
  }
  return notes;
}

test('the piano window spans the notes with room, and at least two octaves',()=>{
  assert.deepEqual(rollRange([note(0,60),note(1,64)]),[50,74]);
  const [lo,hi]=rollRange([note(0,33),note(1,81)]);
  assert.ok(lo<=31 && hi>=83);
  assert.deepEqual(rollRange([]),[48,84]);
  const [a,b]=rollRange([note(0,21),note(1,22)]);
  assert.ok(a>=21 && b-a>=24);
});

test('every part of the band lands in its own lane, inside it',()=>{
  const a=analyze(piece(),20),show=perform(a,autoPlan(a));
  const items=bandLanes(show);
  const count=lane=>items.filter(i=>i.lane===lane).length;
  assert.equal(count('lead'),show.lead.length);
  assert.equal(count('rhythm'),show.rhythm.length);
  assert.equal(count('bass'),show.bass.length);
  assert.equal(count('drums'),show.drums.length);
  for(const i of items){
    assert.ok(i.y>=0 && i.y<=1,i.lane+' at '+i.y);
    assert.ok(i.end>i.start);
  }
  for(let k=1;k<items.length;k++)assert.ok(items[k].start>=items[k-1].start);
});

test('a chord name shows where the rhythm guitar changes chord, not on every stroke',()=>{
  const show={lead:[],bass:[],drums:[],rhythm:[
    {time:0,duration:.25,pitches:[38,45,50],mute:.08,level:1},
    {time:.25,duration:.25,pitches:[38,45],mute:.85,level:.9},
    {time:.5,duration:.25,pitches:[38,45,50],mute:.08,level:1},
    {time:.75,duration:.25,pitches:[36,43,48],mute:.08,level:1}]};
  assert.deepEqual(bandLanes(show).map(i=>i.label),['D5','','','C5']);
});

test('drums sit on three rows: kick low, snare in the middle, cymbals on top',()=>{
  const show={lead:[],bass:[],rhythm:[],drums:['kick','snare','hat','crash','ride'].map((voice,i)=>({time:i,voice,level:.8}))};
  assert.deepEqual(bandLanes(show).map(i=>i.y),[0,.5,1,1,1]);
});
