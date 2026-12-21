import test from 'node:test';
import assert from 'node:assert/strict';
import { melody, neckPoint, validNeck, noteGate } from '../src/lesson.js';
import { detectPitch } from '../src/pitch.js';

test('each target matches its standard tuning position and the opening melody', () => {
  assert.equal(melody.map(n => n.name[0]).join(''), 'EEFGGFEDCCDEEDDEEFGGFEDCCDEDCC');
  for (const n of melody) assert.equal(n.midi, [null,64,59][n.string]+n.fret);
  for (let bar=1;bar<=8;bar++) {
    assert.equal(melody.filter(n=>n.bar===bar).reduce((sum,n)=>sum+n.beats,0),4);
  }
});

test('reversed neck and angled strings preserve nut, third wire and B string', () => {
  const corners = [[800,310],[100,210],[90,90],[820,220]];
  assert.ok(validNeck(corners));
  assert.deepEqual(neckPoint(corners,1,0), corners[0]);
  assert.deepEqual(neckPoint(corners,2,3), [98,186]);
  assert.ok(!validNeck([corners[0],corners[2],corners[1],corners[3]]));
  assert.ok(!validNeck(Array(4).fill(corners[0])));
});

test('brief pitch glitches and dropouts cannot double-count a held note', () => {
  const gate = noteGate();
  const events = [330,330,330,330,294,330,0,330,330,330,330,330].map((hz,i)=>gate(hz,i*30));
  assert.deepEqual(events.filter(Number.isFinite),[64]);
});

test('pitch detector and gate recognize the full lesson including repeated notes', () => {
  const gate = noteGate(), heard = [];
  let time = 0;
  for (const n of melody) {
    const hz = 440 * 2 ** ((n.midi-69)/12);
    const samples = Float32Array.from({length:4096},(_,i)=>{
      const phase = 2*Math.PI*hz*i/48000;
      return .1*Math.sin(phase)+.06*Math.sin(2*phase);
    });
    const pitch = detectPitch(samples,48000);
    assert.ok(pitch.clarity>.85);
    for (const value of [pitch.hz,pitch.hz,pitch.hz,pitch.hz,0,0,0,0]) {
      const event = gate(value,time+=30);
      if (event!==undefined) heard.push(event);
    }
  }
  assert.deepEqual(heard,melody.map(n=>n.midi));
});
