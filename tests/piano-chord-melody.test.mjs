import test from 'node:test';
import assert from 'node:assert/strict';
import {split} from '../src/heavy.js';

const note=(time,pitch,duration=.5,level=.6)=>({time,pitch,duration,level});
const phrase=chord=>[note(5.5,77),...chord,note(6.5,76)];
const pitches=notes=>split(notes).melody.map(n=>n.pitch);

// Synthetic fault fixtures inspired by the reported chord problem around 0:06.
// These are known musical voices, not a transcription of the attached recording.
test('a louder inner chord voice does not replace the continuing upper melody',()=>{
  const notes=phrase([
    note(6,65,.6,.95),note(6,69,.6,.8),note(6,74,.5,.55),
  ]);
  assert.deepEqual(pitches(notes),[77,74,76],
    'the lead should follow F5–D5–E5 rather than jump to the chord’s F4');
});

test('a delayed inner tone of a rolled chord does not interrupt its held melody',()=>{
  const notes=phrase([note(6,74,.7,.7),note(6.12,69,.5,.65)]);
  assert.deepEqual(pitches(notes),[77,74,76],
    'the known accompanying A4 must not become a new lead attack under held D5');
});

test('real upper chord tones survive when they coincide with bass harmonics',()=>{
  const notes=phrase([
    note(6,50,.9,.8),note(6,69,.6,.6),note(6,74,.6,.6),
  ]);
  const {melody,accompaniment}=split(notes);
  assert.deepEqual(melody.map(n=>n.pitch),[77,74,76],
    'a played D5 must survive even though it is two octaves above bass D3');
  assert.ok(accompaniment.some(n=>n.pitch===69),
    'the played A4 chord tone must not be discarded as a bass overtone');
});

test('the same upper melody is retained without competing chord voices',()=>{
  assert.deepEqual(pitches(phrase([note(6,74,.5,.55)])),[77,74,76]);
});
