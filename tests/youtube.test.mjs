import test from 'node:test';
import assert from 'node:assert/strict';
import {youtubeLink,trimCapture} from '../src/youtube.js';

test('YouTube links retain cue time and drop tracking parameters',()=>{
  const link='https://www.youtube.com/watch?v=SFwckBG8AT4';
  assert.equal(youtubeLink(link),link);
  assert.equal(youtubeLink('https://youtu.be/SFwckBG8AT4?si=abc&t=2m3s'),link+'&t=2m3s');
  assert.equal(youtubeLink('https://m.youtube.com/shorts/SFwckBG8AT4'),link);
  for(const bad of ['','javascript:alert(1)',link.replace('.com','.com.example'),link.slice(0,-1)])assert.equal(youtubeLink(bad),null);
});

test('capture trims quiet edges across channels and rejects silence',()=>{
  const data=[new Float32Array(4000),new Float32Array(4000)];
  const buffer={sampleRate:1000,length:4000,numberOfChannels:2,getChannelData:i=>data[i]};
  const decoder={createBuffer:(channels,length)=>({length,copyToChannel(){}})};
  assert.throws(()=>trimCapture(buffer,decoder),/No sound/);
  data[1][1000]=.2;
  data[0][3000]=-.2;
  assert.equal(trimCapture(buffer,decoder).length,2500);
});
