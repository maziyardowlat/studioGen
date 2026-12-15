import test from 'node:test';
import assert from 'node:assert/strict';
import { readSoundfont,closestSample } from '../src/session-samples.js';

test('bank parser accepts sharps and flats without running remote script',()=>{
  const bank=readSoundfont(`throw Error("must never execute"); {"C4":"data:audio/mp3;base64,AA==","Eb2":"data:audio/mpeg;base64,AQ==","F#3":"data:audio/mp3;base64,Ag==","G4":"https://example.com/other"}`);
  assert.deepEqual([...bank.keys()],[60,39,54]);
});
test('nearest note preserves pitch when playing below the bass bank',()=>{
  const bank=new Map([[28,'E'],[31,'G']]);
  assert.deepEqual(closestSample(bank,31),{buffer:'G',rate:1});
  assert.deepEqual(closestSample(bank,25),{buffer:'E',rate:2**(-3/12)});
  assert.equal(closestSample(null,42),null);
});
