import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pickupGrid,chorusTone,groove,halfTimeFor,applyFeel} from '../src/session-engine.js';

test('default Passionfruit prompt enables clean chorus and half-time in both modes',()=>{
  const prompt=readFileSync(new URL('../session.html',import.meta.url),'utf8').match(/<textarea id="prompt"[^>]*>([^<]+)/)[1];
  assert.ok(prompt.length<=600);
  assert.ok(chorusTone(prompt));
  assert.ok(halfTimeFor('auto',prompt,101));
  const take=groove(prompt,0);
  assert.equal(take.style,'Tropical');
  assert.equal(take.mute,false);
  assert.match(applyFeel(take,'auto',prompt,0,101).bars[0].guitar,/r/);
  const ai={composedHalfTime:true,bars:[{guitar:'....r...........'}]};
  assert.equal(applyFeel(ai,'auto',prompt,0,101).bars,ai.bars);
  assert.equal(chorusTone('Passionfruit dry guitar'),false);
  assert.equal(chorusTone('Funk muted guitar'),false);
});
test('only the returning beat window follows nearby attacks, without shifting the rest of the clock',()=>{
  const data=new Float32Array(5000);
  for(const at of [525,1525,1975,3525]) data[at]=1;
  const beats=[0,.5,1,1.5,2,2.5,3,3.5,4];
  const grid=pickupGrid({sampleRate:1000,getChannelData:()=>data},beats,[1,1,0,.48,.74,1,1,1]);
  assert.deepEqual(grid,[0,.5,1,1.525,1.975,2.5,3,3.5,4]);
  assert.equal(beats[3],1.5);
});
