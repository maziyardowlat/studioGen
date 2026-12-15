import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange } from '../server/arrange.js';

const url='http://localhost:5175/api/arrange';
const env={OPENAI_API_KEY:'fake'};
const input={prompt:'Shuffle',bpm:96,bars:8,chords:'Am F C G',take:'Pocket',confirmed:true};
const request=(body=input,origin=new URL(url).origin)=>new Request(url,{
  method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)
});
const bar={kick:'X...x...X...x...',snare:'....x.......X...',hat:'x.x.x.x.x.x.x.x.',bass:'1.......5.......',guitar:'..m...s...m...r.'};
const score={name:'Shuffle',swing:30,bars:[bar]};
const provider=value=>Response.json({choices:[{message:{content:JSON.stringify(value)}}]});

test('arranger blocks cross-origin, unconfirmed and uninvited requests before spending',async()=>{
  let calls=0;
  const send=()=>{calls++;};
  assert.equal((await arrange(request(input,'https://example.org'),env,send)).status,403);
  assert.equal((await arrange(request({...input,confirmed:false}),env,send)).status,400);
  assert.equal((await arrange(request(),{...env,REQUIRE_INVITE:true},send)).status,401);
  assert.equal(calls,0);
});
test('only musical metadata goes into the model request',async()=>{
  let sent;
  const res=await arrange(request({...input,audio:'private'}),env,async(_,options)=>{
    sent=JSON.parse(options.body);
    return provider(score);
  });
  assert.deepEqual(await res.json(),score);
  assert.deepEqual(JSON.parse(sent.messages[1].content),{prompt:'Shuffle',bpm:96,bars:8,chords:'Am F C G',take:'Pocket'});
  assert.equal(sent.model,'gpt-6-luna');
  assert.equal(sent.reasoning_effort,'low');
  assert.equal(sent.store,false);
});
test('invalid score fails safely and releases the arranger',async()=>{
  for(const bad of [{bars:[]},{swing:90},{bars:[{...bar,bass:'bad'}]}]){
    assert.equal((await arrange(request(),env,async()=>provider({...score,...bad}))).status,502);
  }
  assert.equal((await arrange(request(),env,async()=>provider(score))).status,200);
});

test('constrains instrument grids at generation and handles harmless formatting in one call',async()=>{
  let calls=0, schema;
  const response=await arrange(request(),env,async(_,options)=>{
    calls++;
    schema=JSON.parse(options.body).response_format.json_schema.schema.properties;
    return provider({...score,bars:[{...bar,kick:'X... | x... | X... | x..',bass:bar.bass+'.'}]});
  });
  assert.equal(calls,1);
  assert.deepEqual(await response.json(),score);
  assert.deepEqual([schema.swing.minimum,schema.swing.maximum,schema.bars.minItems,schema.bars.maxItems],[0,60,1,8]);
  for(const [key,field] of Object.entries(schema.bars.items.properties)){
    const pattern=new RegExp(field.pattern);
    assert.match(bar[key],pattern);
    assert.doesNotMatch(bar[key]+'.',pattern);
    assert.doesNotMatch(bar[key].slice(1),pattern);
    assert.doesNotMatch('!'.repeat(16),pattern);
  }
});
test('never discards a hit outside the bar or accepts an entirely silent score',async()=>{
  const silent=Object.fromEntries(Object.keys(bar).map(k=>[k,'.'.repeat(16)]));
  for(const grid of [silent,{...bar,kick:bar.kick+'X'}]){
    assert.equal((await arrange(request(),env,async()=>provider({...score,bars:[grid]}))).status,502);
  }
});

import { performanceMap, applyFeel } from '../src/session-engine.js';
const performanceFixture=()=>{
  const samples=new Float32Array(1150).fill(.5);
  samples.fill(0,400,800);
  samples.fill(1,800);
  return performanceMap({duration:11.5,sampleRate:100,getChannelData:()=>samples},
    Array.from({length:13},(_,i)=>i),true,true);
};
test('beat measurements, rests and AI half-time phrasing survive one round trip',async()=>{
  const performance=performanceFixture();
  assert.deepEqual(performance.rows.map(r=>r.phase),['intro','pause','return']);
  assert.deepEqual(performance.rows[2],{times:[8000,9000,10000,11000],volume:[100,100,100,100],rests:[1,1,0,0],phase:'return'});
  let calls=0;
  const variant={...bar,kick:'X.........x.....'};
  const response=await arrange(request({...input,bars:3,performance:{...performance,audio:'private'}}),env,async(_,opts)=>{
    calls++;
    const sent=JSON.parse(opts.body);
    assert.deepEqual(JSON.parse(sent.messages[1].content).performance,performance);
    assert.equal(sent.response_format.json_schema.schema.properties.order.maxItems,3);
    return provider({...score,bars:[bar,variant],order:[1,0,2]});
  });
  assert.equal(calls,1);
  assert.equal(response.status,200);
  const result=applyFeel(await response.json(),'half','',0,96);
  assert.deepEqual(result.bars.map(b=>b.kick),[bar.kick,'.'.repeat(16),variant.kick]);
  assert.equal(result.halfTime,true);
});
test('rejects bad measurements before spending and invalid pattern references after generation',async()=>{
  const performance=performanceFixture();
  const body={...input,performance,bars:3};
  for(const order of [[1,2,1],[1,1],[0,0,0]]){
    assert.equal((await arrange(request(body),env,async()=>provider({...score,order}))).status,502);
  }
  performance.rows[1].times[0]=100;
  let calls=0;
  assert.equal((await arrange(request(body),env,()=>calls++)).status,400);
  assert.equal(calls,0);
});
