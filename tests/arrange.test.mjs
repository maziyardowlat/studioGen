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
