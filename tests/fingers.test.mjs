import test from 'node:test';
import assert from 'node:assert/strict';
import { placement } from '../src/fingers.js';
import { neckPoint } from '../src/lesson.js';

const neck = [[870,300],[210,250],[200,95],[900,180]];
function finger(id,string,fret) {
  const [x,y] = neckPoint(neck,string,fret);
  const hand = Array(21).fill({x:0,y:0});
  hand[id] = {x:1-x/1000,y:y/560};
  return [hand];
}
const target = {string:2,fret:3};

test('a mirrored sloping neck maps the ring finger to B on fret three',()=>{
  const result = placement(finger(16,2,2.68),neck,560,target);
  assert.equal(result.tips.length,1);
  assert.equal(result.tips[0].onTarget,true);
  assert.match(result.message,/Ring finger near B · fret 3. On target/);
});
test('a nearby incorrect string and fret produce a correction',()=>{
  const result = placement(finger(8,1,1.7),neck,560,target);
  assert.match(result.message,/Index near high E · fret 2. Aim for B · fret 3/);
  assert.ok(!result.tips[0].onTarget);
});
test('guidance distinguishes poor position from an alternative finger',()=>{
  assert.match(placement(finger(16,2,2.1),neck,560,target).message,/closer/);
  assert.match(placement(finger(12,2,2.7),neck,560,target).message,/ring finger/);
});
test('missing hands and fingertips near an open string give separate cues',()=>{
  const open = {string:1,fret:0};
  assert.match(placement([],neck,560,open).message,/Show your/);
  assert.match(placement(finger(8,1,.7),neck,560,open).message,/Leave that string open/);
});
