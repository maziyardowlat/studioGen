import test from 'node:test';
import assert from 'node:assert/strict';
import {electricMix,smoothPart} from '../src/electric.js';
const note={time:.12,duration:.4,pitch:64,level:.74};
test('smooth arrangement suppresses repeated fragments and retains independent attacks',()=>{
  const notes=[note,{...note,time:.21},{...note,time:.63,pitch:67}];
  assert.deepEqual(smoothPart(notes).map(n=>n.time),[.12,.63]);
  assert.equal(note.duration,.4);
});
test('chorus is stereo, bounded and leaves the dry attack aligned',()=>{
  const [left,right]=electricMix([[note]],22050,22050);
  assert.ok(left.every(x=>Number.isFinite(x)&&Math.abs(x)<.87));
  assert.ok(right.every(x=>Number.isFinite(x)&&Math.abs(x)<.87));
  assert.ok(left.some((x,i)=>Math.abs(x-right[i])>.01));
  assert.equal(left.findIndex(x=>x!==0),Math.round(note.time*22050)+1);
  assert.deepEqual(left.slice(0,2800),right.slice(0,2800));
});
test('bypassing both pedals gives identical channels and respects sample input',()=>{
  const sample=new Float32Array(600).fill(.4);
  const [left,right]=electricMix([[note]],22050,22050,new Map([[64,sample]]),0,0);
  assert.ok(left.every((x,i)=>x===right[i])); // Signed zero is silence on either channel.
  assert.ok(left.some(x=>x>.1));
  assert.ok(left.slice(4500).every(x=>Math.abs(x)<.00001));
});
