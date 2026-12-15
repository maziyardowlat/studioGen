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

import {syncStageVideo} from '../src/session-stage.js';
test('camera catches up smoothly and avoids repeatedly seeking during decode',()=>{
  const video={currentTime:1,duration:20,paused:false,playbackRate:1,pause(){this.paused=true}};
  const first=syncStageVideo(video,1.15,true,-Infinity,1000);
  assert.equal(video.currentTime,1);
  assert.ok(video.playbackRate>1);
  const seek=syncStageVideo(video,1.5,true,first,1300);
  assert.equal(video.currentTime,1.5);
  syncStageVideo(video,1.9,true,seek,1700);
  assert.equal(video.currentTime,1.5);
  syncStageVideo(video,5,false,seek,1800);
  assert.equal(video.currentTime,5);
  assert.equal(video.paused,true);
  assert.equal(video.playbackRate,1);
});
