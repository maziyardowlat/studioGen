import test from 'node:test';
import assert from 'node:assert/strict';
import {applyFeel,groove} from '../src/session-engine.js';

test('Pocket halves drum density without changing the take',()=>{
  const original=groove('Passionfruit soft muted',0);
  const slower=applyFeel(original,'auto','Passionfruit',0,101.59);
  assert.equal(slower.bars.length,4);
  for(const bar of slower.bars){
    assert.equal(bar.snare,'........x.......');
    assert.equal(bar.kick,'X...............');
    assert.equal(bar.hat,'....x.......x...');
    assert.equal(bar.bass,'1...............');
    assert.equal(bar.guitar.replaceAll('.',''),'m');
  }
  assert.equal(original.bars,undefined);
  assert.equal(applyFeel(original,'normal','Passionfruit',0,101),original);
  assert.equal(applyFeel(original,'auto','soft',0,70),original);
  assert.equal(applyFeel(original,'auto','fast soft rock',0,120),original);
  assert.ok(applyFeel(original,'half','rock',0,70).halfTime);
});
test('AI rests, pitch, articulation and swing survive a feel change',()=>{
  const rest='.'.repeat(16);
  const bar={kick:rest,snare:rest,hat:rest,bass:'....5...1.......',guitar:'..r....m........'};
  const ai={bars:[bar],swing:23};
  const half=applyFeel(ai,'half','',2,102);
  assert.deepEqual(half.bars,[{...bar,bass:'5...............',guitar:'..r.............'}]);
  assert.equal(half.swing,23);
  assert.equal(ai.bars[0].guitar,'..r....m........');
});
