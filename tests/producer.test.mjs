import test from 'node:test';
import assert from 'node:assert/strict';
import {produce,producerSchema} from '../server/producer.js';

const url='http://localhost:5175/api/producer';
const env={OPENAI_API_KEY:'fake'};
const section=(i)=>({section:i+1,start:i*10,end:i*10+10,chords:'Dm C B♭ A',melodyNotes:12,melodyRange:'D4–A4',leftHandAttacks:40,loudness:.45});
const input={prompt:'Epic metal cover',title:"Ezio's Family",key:'D minor',bpm:124,duration:40,tuning:'Drop D',
  sections:[0,1,2,3].map(section),confirmed:true};
const request=(body=input,origin=new URL(url).origin,headers={})=>new Request(url,{
  method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)
});
const plan={name:'Ashes',notes:'Big and dark.',tuning:'Drop D',
  rig:{gain:8,bass:6,mid:4,treble:6,presence:6,boost:true,tight:true,clean:false,fuzz:0,chorus:0,speed:4},
  feel:{vibrato:7,slides:5,bends:5,delay:4,reverb:5},levels:{rhythm:7,lead:8,bass:6,drums:7},
  sections:[{rhythm:'sustain',lead:'melody',drums:'off',intensity:2},{rhythm:'chug',lead:'melody',drums:'halftime',intensity:3},
    {rhythm:'gallop',lead:'melody',drums:'double',intensity:4},{rhythm:'tremolo',lead:'melody',drums:'double',intensity:5}]};
const provider=value=>Response.json({choices:[{message:{content:JSON.stringify(value)}}]});

test('the producer blocks cross-origin, unconfirmed, malformed and uninvited requests before spending',async()=>{
  let calls=0;
  const send=()=>{calls++;};
  assert.equal((await produce(request(input,'https://example.org'),env,send)).status,403);
  assert.equal((await produce(request({...input,confirmed:false}),env,send)).status,400);
  assert.equal((await produce(request({...input,sections:[]}),env,send)).status,400);
  assert.equal((await produce(request({...input,sections:Array.from({length:17},(_,i)=>section(i))}),env,send)).status,400);
  assert.equal((await produce(request({...input,sections:[{...section(0),chords:{}}]}),env,send)).status,400);
  assert.equal((await produce(request({...input,tuning:'Open G'}),env,send)).status,400);
  assert.equal((await produce(request(),{...env,REQUIRE_INVITE:true},send)).status,401);
  assert.equal((await produce(request(),{},send)).status,503);
  assert.equal(calls,0);
});
test('only the musical summary reaches the model, with a schema sized to the piece',async()=>{
  let sent;
  const response=await produce(request({...input,audio:'private',sections:input.sections.map(s=>({...s,notes:[1,2,3]}))}),env,async(_,options)=>{
    sent=JSON.parse(options.body);
    return provider(plan);
  });
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),plan);
  const user=JSON.parse(sent.messages[1].content);
  assert.deepEqual(Object.keys(user).sort(),['bpm','duration','key','request','sections','title','tuning']);
  assert.deepEqual(user.sections,input.sections);
  assert.equal(sent.store,false);
  const schema=sent.response_format.json_schema;
  assert.equal(schema.strict,true);
  assert.equal(schema.schema.properties.sections.minItems,4);
  assert.equal(schema.schema.properties.sections.maxItems,4);
});
test('a plan that does not fit the piece is refused and the producer is released',async()=>{
  for(const bad of [{sections:plan.sections.slice(1)},{rig:{...plan.rig,gain:11}},{rig:{...plan.rig,fuzz:11}},{rig:{...plan.rig,chorus:-1}},
    {rig:{...plan.rig,clean:'yes'}},{rig:{...plan.rig,speed:undefined}},{levels:{...plan.levels,drums:undefined}},
    {sections:plan.sections.map(s=>({...s,rhythm:'djent'}))},{sections:plan.sections.map(()=>({rhythm:'rest',lead:'rest',drums:'off',intensity:1}))}]){
    assert.equal((await produce(request(),env,async()=>provider({...plan,...bad}))).status,502);
  }
  assert.equal((await produce(request(),env,async()=>Response.json({choices:[{message:{content:'not json'}}]}))).status,502);
  assert.equal((await produce(request(),env,async()=>provider(plan))).status,200);
});
test('a failed provider call returns the invite allowance',async()=>{
  const spent=new Map();
  const store={async add(key,n){spent.set(key,(spent.get(key)||0)+n);return spent.get(key)}};
  const invited={...env,INVITE_CODES:'sara:evening-piano-48213:1',USAGE_STORE:store};
  const headers={'X-Formant-Invite':'evening-piano-48213'};
  assert.equal((await produce(request(input,undefined,headers),invited,async()=>new Response('no',{status:500}))).status,502);
  assert.deepEqual([...spent.values()],[0]);
  assert.equal((await produce(request(input,undefined,headers),invited,async()=>provider(plan))).status,200);
  assert.deepEqual([...spent.values()],[10]);
});
test('every knob in the schema is a bounded integer and every part an enum',()=>{
  const {properties}=producerSchema(3);
  for(const group of ['feel','levels'])for(const field of Object.values(properties[group].properties))
    assert.deepEqual([field.type,field.minimum,field.maximum],['integer',0,10]);
  const part=properties.sections.items.properties;
  assert.ok(part.rhythm.enum.includes('tremolo') && part.lead.enum.join()==='rest,melody' && part.drums.enum.includes('halftime'));
  assert.deepEqual(Object.keys(part).sort(),properties.sections.items.required.slice().sort());
});
test('a named sound reaches the model as words, and its pedals come back on the rig',async()=>{
  let sent;
  // A chorused clean ballad, the way a request for Purple Rain should come back.
  const ballad={...plan,name:'Rain on the Villa',rig:{gain:3,bass:5,mid:5,treble:6,presence:5,boost:false,tight:false,clean:true,fuzz:0,chorus:7,speed:3},
    sections:[{rhythm:'rest',lead:'melody',drums:'off',intensity:2},{rhythm:'arpeggio',lead:'melody',drums:'halftime',intensity:3},
      {rhythm:'arpeggio',lead:'melody',drums:'halftime',intensity:4},{rhythm:'strum',lead:'melody',drums:'halftime',intensity:5}]};
  const response=await produce(request({...input,prompt:'Make it sound like Purple Rain by Prince'}),env,async(_,options)=>{
    sent=JSON.parse(options.body);
    return provider(ballad);
  });
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),ballad);
  assert.equal(JSON.parse(sent.messages[1].content).request,'Make it sound like Purple Rain by Prince');
  // The model is told what each pedal does and how a named record maps onto them.
  const system=sent.messages[0].content;
  for(const words of ['clean = true','Fuzz','Chorus','Purple Rain','Smashing Pumpkins','arpeggio','strum'])assert.ok(system.includes(words),words);
});
test('the rig schema has the clean channel and the pedals, and the clean parts',()=>{
  const {properties}=producerSchema(2);
  const rig=properties.rig;
  assert.deepEqual(rig.required.slice().sort(),Object.keys(rig.properties).sort());
  assert.equal(rig.properties.clean.type,'boolean');
  for(const k of ['fuzz','chorus','speed'])assert.deepEqual([rig.properties[k].type,rig.properties[k].minimum,rig.properties[k].maximum],['integer',0,10]);
  for(const part of ['strum','arpeggio'])assert.ok(properties.sections.items.properties.rhythm.enum.includes(part));
});
test('the time signature the tab counts in reaches the model, and only one it can play',async()=>{
  let calls=0,sent;
  const send=async(_,options)=>{calls++;sent=JSON.parse(options.body);return provider(plan)};
  for(const meter of ['5/4','6/8 ',68,null])
    assert.equal((await produce(request({...input,meter}),env,send)).status,400,String(meter));
  assert.equal(calls,0);
  assert.equal((await produce(request({...input,meter:'6/8'}),env,send)).status,200);
  const user=JSON.parse(sent.messages[1].content);
  assert.equal(user.meter,'6/8');
  assert.match(sent.messages[0].content,/meter/);
});
