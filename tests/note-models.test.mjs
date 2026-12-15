// The note models' own arithmetic: Basic Pitch's windows (a count one past a multiple of 16 made
// its WebGL concat fail to compile, and the page fell back to the spectral estimate) and the
// loudness of Onsets and Frames' notes on the scale the score reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import {basicPitchWindows,padForBasicPitch,pianoLevels,PIANO_LEVELS,MODELS} from '../src/note-models.js';

const RATE=22050;

// Measured in the browser on IMG_6619 (Basic Pitch 1.0.1, TensorFlow.js WebGL): these lengths
// threw "Failed to compile fragment shader", the others transcribed.
const FAILED=[53.847,53.1,27.2,53.5,79.7,106.0],WORKED=[54,55,52.3,51.7,40.4,33.3,14.1,107.6,69.36,113.24,55.04];
test('the recordings Basic Pitch failed on are the ones cut into 17, 33, 49 or 65 windows',()=>{
  for(const s of FAILED)assert.equal(basicPitchWindows(Math.round(s*RATE))%16,1,s+' s');
  for(const s of WORKED)assert.notEqual(basicPitchWindows(Math.round(s*RATE))%16,1,s+' s');
});

// tf.signal.frame with padEnd: a window starts every 36,164 samples while one still starts
// before the end, so the count is the number of window starts inside the audio and its lead-in.
test('windows are counted as Basic Pitch frames the audio: one every 36,164 samples after 3,840 of lead-in',()=>{
  assert.equal(basicPitchWindows(1),1);
  assert.equal(basicPitchWindows(36164-3840),1);
  assert.equal(basicPitchWindows(36164-3840+1),2);
  assert.equal(basicPitchWindows(2*36164-3840),2);
  assert.equal(basicPitchWindows(2*36164-3840+1),3);
  for(const n of [5e4,1e6,6.6e6])assert.equal(basicPitchWindows(n),Math.ceil((n+3840)/36164));
});

test('audio for Basic Pitch is padded with silence to an even count of windows, never one past a multiple of 16',()=>{
  for(let s=1;s<=300;s+=.37){
    const audio=new Float32Array(Math.round(s*RATE)).fill(.25);
    const padded=padForBasicPitch(audio);
    const n=basicPitchWindows(padded.length);
    assert.equal(n%2,0,s.toFixed(2)+' s gives '+n+' windows');
    assert.ok(padded.length-audio.length<36164+2048,'at most about a window of silence added');
    // The recording itself is untouched and the added samples are silent.
    assert.equal(padded[0],.25);assert.equal(padded[audio.length-1],.25);
    if(padded.length>audio.length)assert.equal(padded[padded.length-1],0);
    else assert.equal(padded,audio);
  }
});

test('the IMG_6619 recording (53.85 s) is padded to 34 windows',()=>{
  const audio=new Float32Array(Math.round(53.847*RATE));
  assert.equal(basicPitchWindows(audio.length),33);
  assert.equal(basicPitchWindows(padForBasicPitch(audio).length),34);
});

test('piano velocities are laid out over the score\'s level range by rank: loudest highest, equal velocities equal',()=>{
  const notes=[{velocity:40},{velocity:70},{velocity:55},{velocity:70},{velocity:33}].map((n,i)=>({time:i,pitch:60+i,duration:.5,...n}));
  const out=pianoLevels(notes);
  const [low,high]=PIANO_LEVELS;
  assert.equal(out.length,5);
  assert.equal(out[4].level,low);assert.equal(out[1].level,high);
  assert.equal(out[1].level,out[3].level);
  assert.ok(out[0].level<out[2].level && out[2].level<out[1].level);
  for(const n of out){assert.equal(n.velocity,undefined);assert.ok(Number.isFinite(n.time+n.pitch+n.duration))}
});

test('a recording whose notes are all struck alike sits in the middle of the range',()=>{
  const out=pianoLevels([{time:0,pitch:60,duration:1,velocity:64},{time:1,pitch:62,duration:1,velocity:64}]);
  assert.deepEqual(out.map(n=>n.level),[.57,.57]);
});

test('the piano model hears at 16 kHz and Basic Pitch at 22,050 Hz',()=>{
  assert.equal(MODELS.piano.rate,16000);
  assert.equal(MODELS.basic.rate,22050);
});
