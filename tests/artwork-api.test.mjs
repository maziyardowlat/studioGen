import test from 'node:test';
import assert from 'node:assert/strict';
import {handleArtworkRequest,artworkPrompt} from '../server/artwork-api.js';
import {supportedFormat} from '../src/recording.js';
const origin='https://formant.example';
const request=(body,headers={})=>new Request(origin+'/api/artwork/generate',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
const valid={world:'forest',aspect:'landscape',quality:'medium',style:'',costConfirmed:true};
const env={OPENAI_API_KEY:'fixture-secret-not-a-real-key'};

test('configuration exposes presence and prices without returning the secret',async()=>{
 const result=await handleArtworkRequest(new Request(origin+'/api/artwork/config'),env);
 const text=await result.text();assert.equal(result.status,200);assert.equal(JSON.parse(text).configured,true);assert.ok(!text.includes(env.OPENAI_API_KEY));
});
test('a missing key fails without contacting the paid provider',async()=>{
 let calls=0;const response=await handleArtworkRequest(request(valid),{},()=>{calls++;});
 assert.equal(response.status,503);assert.equal(calls,0);
});
test('cross-origin requests cannot spend the API balance',async()=>{
 let calls=0;const response=await handleArtworkRequest(request(valid,{Origin:'https://attacker.example'}),env,()=>{calls++;});
 assert.equal(response.status,403);assert.equal(calls,0);
});
test('generation requires explicit cost confirmation and valid bounded inputs',async()=>{
 for(const body of [{...valid,costConfirmed:false},{...valid,world:'unknown'},{...valid,quality:'auto'},{...valid,style:'a'.repeat(601)},{...valid,aspect:'square'}]){
  let calls=0;const response=await handleArtworkRequest(request(body),env,()=>{calls++;});assert.equal(response.status,400);assert.equal(calls,0);
 }
});
test('the provider gets a single image request; the browser gets an image and usage, never a key',async()=>{
 let calls=0;
 const response=await handleArtworkRequest(request({...valid,aspect:'portrait'}),env,async(url,options)=>{
  calls++;assert.equal(url,'https://api.openai.com/v1/images/generations');assert.equal(options.headers.Authorization,'Bearer '+env.OPENAI_API_KEY);
  const body=JSON.parse(options.body);assert.equal(body.n,1);assert.equal(body.size,'1024x1536');assert.equal(body.quality,'medium');assert.equal(body.output_format,'png');assert.ok(!('response_format' in body));assert.ok(!body.prompt.includes(env.OPENAI_API_KEY));
  return new Response(JSON.stringify({data:[{b64_json:'aW1hZ2U='}],usage:{input_tokens:100,output_tokens:1400}}),{headers:{'Content-Type':'application/json'}});
 });
 const text=await response.text(),data=JSON.parse(text);assert.equal(response.status,200);assert.equal(calls,1);assert.equal(data.aspect,'portrait');assert.equal(data.dataURL,'data:image/png;base64,aW1hZ2U=');assert.ok(!text.includes(env.OPENAI_API_KEY));assert.equal(data.usage.output_tokens,1400);
});
test('a provider failure cannot trigger an automatic paid retry or leak its raw error',async()=>{
 let calls=0;const response=await handleArtworkRequest(request(valid),env,async()=>{calls++;return new Response(JSON.stringify({error:{message:env.OPENAI_API_KEY}}),{status:401});});
 const text=await response.text();assert.equal(response.status,401);assert.equal(calls,1);assert.ok(!text.includes(env.OPENAI_API_KEY));
});
test('concurrent clicks cannot open a second paid generation request',async()=>{
 let resolve;const waiting=new Promise(done=>{resolve=done;});let calls=0;
 const first=handleArtworkRequest(request(valid),env,async()=>{calls++;await waiting;return new Response(JSON.stringify({data:[{b64_json:'aW1hZ2U='}]}));});
 const second=await handleArtworkRequest(request(valid),env,()=>{calls++;});assert.equal(second.status,409);
 resolve();assert.equal((await first).status,200);assert.equal(calls,1);
});
test('the four scene prompts share an artistic direction and include format-specific composition',()=>{
 const scenes=['forest','storm','cosmos','city'].map(world=>artworkPrompt(world,'landscape','soft impressionism'));
 assert.ok(scenes.every(prompt=>prompt.includes('painterly')||prompt.includes('Painterly')));assert.ok(scenes.every(prompt=>prompt.includes('soft impressionism')));
 assert.ok(artworkPrompt('forest','portrait').includes('vertically layered'));assert.ok(artworkPrompt('forest','landscape').includes('central 80%'));
});
test('recording falls back to an actually supported codec and safely handles absent MediaRecorder',()=>{
 assert.equal(supportedFormat({isTypeSupported:type=>type.includes('vp8')}),'video/webm;codecs=vp8,opus');
 assert.equal(supportedFormat({isTypeSupported:()=>false}),null);assert.equal(supportedFormat(null),null);
});
