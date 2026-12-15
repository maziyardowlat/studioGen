import test from 'node:test';
import assert from 'node:assert/strict';
import {stagePulse} from '../src/session-stage.js';

test('rest, attack, decay and rewind follow the audio clock',()=>{
  const cues=[{at:1,note:40},{at:1.1,note:45}];
  assert.equal(stagePulse([],2).hit,0);
  assert.equal(stagePulse(cues,.99).hit,0);
  assert.deepEqual(stagePulse(cues,1.1),{hit:1,note:45});
  assert.ok(Math.abs(stagePulse(cues,1.22).hit-.25)<1e-6);
  assert.equal(stagePulse(cues,2).hit,0);
  assert.deepEqual(stagePulse(cues,1),{hit:1,note:40});
});
