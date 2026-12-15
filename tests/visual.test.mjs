import test from 'node:test';
import assert from 'node:assert/strict';
import {rollRange,prepareStage,stageAt} from '../src/visual.js';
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

test('the band on stage plays exactly what the arrangement plays',()=>{
  const a=analyze(piece(),20),plan=autoPlan(a),show=perform(a,plan);
  const stage=prepareStage(show,a.sections.map((s,i)=>({start:s.start,intensity:plan[i].intensity})));
  // Right on each stroke and hit, the player has just played it.
  for(const r of show.rhythm.slice(0,40)){const at=stageAt(stage,r.time+.001).rhythm;assert.ok(at.since<.002 && at.sounding)}
  for(const d of show.drums.slice(0,40))assert.ok(stageAt(stage,d.time+.001).drums[d.voice].since<.002);
  for(const n of show.lead){const at=stageAt(stage,n.time+.01).lead;assert.equal(at.pitch,n.pitch);assert.ok(at.sounding)}
  // Before anyone plays, nobody has played.
  const start=stageAt(stage,-1);
  assert.equal(start.rhythm.since,Infinity);
  assert.equal(start.drums.kick.since,Infinity);
  assert.equal(start.lead.sounding,false);
});

test('each player knows how long until their next stroke, for the drummer to lift the sticks',()=>{
  const show={lead:[],bass:[],rhythm:[],drums:[{time:1,voice:'snare',level:.8},{time:1.5,voice:'snare',level:.8}]};
  const at=stageAt(prepareStage(show),1.2).drums.snare;
  assert.ok(Math.abs(at.since-.2)<1e-9 && Math.abs(at.until-.3)<1e-9);
  assert.equal(stageAt(prepareStage(show),2).drums.snare.until,Infinity);
});

test('the stage follows how big each section is',()=>{
  const show={lead:[],bass:[],rhythm:[],drums:[]};
  const stage=prepareStage(show,[{start:0,intensity:2},{start:10,intensity:5}]);
  assert.equal(stageAt(stage,3).intensity,2);
  assert.equal(stageAt(stage,12).intensity,5);
  assert.equal(stageAt(prepareStage(show),12).intensity,3);
});

test('the drummer hits the toms in a fill',()=>{
  const show={lead:[],bass:[],rhythm:[],drums:[{time:1,voice:'snare',level:.8,fill:true},{time:1.25,voice:'tom-high',level:.8,fill:true},
    {time:1.5,voice:'tom-mid',level:.8,fill:true},{time:1.75,voice:'tom-low',level:.9,fill:true}]};
  const stage=prepareStage(show);
  for(const d of show.drums)assert.ok(stageAt(stage,d.time+.001).drums[d.voice].since<.002,d.voice);
  assert.equal(stageAt(stage,1.3).drums['tom-low'].until.toFixed(2),'0.45');
});
