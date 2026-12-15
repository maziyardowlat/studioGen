import test from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../server/compose.js';
import {compositionScore} from '../src/composition.js';
import {toMusicXML} from '../src/musicxml.js';
import {writtenNotes} from '../src/score-audio.js';

const env={OPENAI_API_KEY:'test'};
const request=(confirmed=true)=>new Request('https://example.org/api/compose',{method:'POST',
  headers:{origin:'https://example.org','content-type':'application/json'},
  body:JSON.stringify({prompt:'Quiet dance',confirmed})});
const response=piece=>Response.json({choices:[{message:{content:JSON.stringify(piece)}}]});
for(const beats of [3,4])test('Composes and engraves '+beats+'/4',async()=>{
  const piece={title:'Dance',bpm:90,meter:beats+'/4',bars:4,
    notes:Array.from({length:4},(_,i)=>[
      {hand:'L',pitch:48,start:i*beats,length:beats},
      ...Array.from({length:beats},(_,j)=>({hand:'R',pitch:64+j,start:i*beats+j,length:1}))
    ]).flat()};
  const result=await compose(request(),env,async(_,options)=>{
    const body=JSON.parse(options.body);
    assert.equal(body.model,'gpt-6-luna');
    assert.equal(body.response_format.json_schema.strict,true);
    return response(piece);
  });
  assert.equal(result.status,200);
  const score=compositionScore(await result.json());
  assert.equal(score.stats.bars,4);
  assert.match(toMusicXML(score),new RegExp('<beats>'+beats+'</beats>'));
  assert.ok(writtenNotes(score).some(n=>n.pitch===48));
  assert.ok(writtenNotes(score).some(n=>n.pitch===64));
});
test('Guards paid requests and rejects bad model timing without retry',async()=>{
  let calls=0;
  const send=async()=>{calls++;return response({title:'Dance',meter:'4/4',bars:4,bpm:90,notes:[
    {hand:'L',pitch:48,start:0,length:4},{hand:'R',pitch:64,start:15,length:2}]})};
  assert.equal((await compose(request(false),env,send)).status,400);
  assert.equal((await compose(request(),{...env,REQUIRE_INVITE:true},send)).status,401);
  assert.equal(calls,0);
  assert.equal((await compose(request(),env,send)).status,502);
  assert.equal(calls,1);
});

import {midi} from '../src/transcription.js';
import {renderPiano} from '../src/score-audio.js';
test('Plans, writes and revises a 45 second score with two calls per version',async()=>{
  const settings={seconds:45,bpm:96,meter:'4/4',difficulty:'Advanced'};
  const plan={title:'Moon',motif:'Rising',harmony:'C',form:'A B A'};
  const lines=Array.from({length:18},()=>({L:'48 - 55 - 52 - 55 -',R:'64+67 - 69 71 72 - - -',energy:3}));
  for(const previous of [undefined,{plan,lines}]){
    const req=new Request('https://example.org/api/compose',{method:'POST',headers:{origin:'https://example.org','content-type':'application/json'},
      body:JSON.stringify({settings,previous,revision:'Change the ending',prompt:'Jazz',confirmed:true,requests:2})});
    const calls=[];
    const res=await compose(req,env,async(_,opts)=>{
      const body=JSON.parse(opts.body);
      calls.push(JSON.parse(body.messages[1].content));
      return response(calls.length===1?plan:{lines});
    });
    assert.equal(res.status,200);
    assert.equal(calls.length,2);
    assert.deepEqual(calls[1].plan,plan);
    assert.deepEqual(calls[1].previous,previous);
    const score=compositionScore(await res.json()),notes=writtenNotes(score);
    assert.equal(score.stats.bars,18);
    assert.ok(notes.length>100);
    assert.ok(renderPiano(notes,1,22050).some(x=>x>0));
    assert.equal(Buffer.from(midi([notes],score.grid,0)).subarray(0,4).toString(),'MThd');
    assert.match(toMusicXML(score),/<measure number="18"/);
  }
});

test('Midnight jazz settings repair wide voicings and refund failed scores',async()=>{
  let spent=0;
  const config={...env,INVITE_CODES:'test:compose-test-12345:1',USAGE_STORE:{async add(_,n){return spent+=n}}};
  for(const fail of [true,false]){
    const req=new Request('https://example.org/api/compose',{method:'POST',headers:{origin:'https://example.org','content-type':'application/json','X-Formant-Invite':'compose-test-12345'},
      body:JSON.stringify({settings:{seconds:45,bpm:84,meter:'4/4',difficulty:'Intermediate'},prompt:'Midnight jazz',confirmed:true,requests:2})});
    const res=await compose(req,config,async(_,options)=>{
      const schema=JSON.parse(options.body).response_format.json_schema;
      if(schema.name==='plan')return response({title:'Jazz'});
      const pattern=new RegExp(schema.schema.properties.lines.items.properties.L.pattern);
      assert.ok(pattern.test('36+55 - - - 43 - - -'));
      assert.ok(!pattern.test('36 - 43 -'));
      return fail?new Response('',{status:429}):response({lines:Array(16).fill({L:'36+55 - - - 43 - - -',R:'72 - 76 - 79 - 74 - -',energy:3})});
    });
    assert.equal(res.status,fail?502:200);
    assert.equal(spent,fail?0:20);
    if(!fail){
      const piece=await res.json();
      assert.equal(piece.lines[0].L,'36+43 - - - 43 - - -');
      assert.equal(compositionScore(piece).stats.bars,16);
    }
  }
});

test('Beethoven crossover uses medium reasoning and engraved triplets under a held melody',async()=>{
  const req=new Request('https://example.org/api/compose',{method:'POST',headers:{origin:'https://example.org','content-type':'application/json'},
    body:JSON.stringify({settings:{seconds:30,bpm:96,meter:'4/4',difficulty:'Intermediate'},prompt:'Passionfruit reimagined by Beethoven',confirmed:true,requests:2})});
  const calls=[];
  const line={L:'48 55 60 52 55 60 50 55 59 47 55 59',R:'72 - - 74 - - 76 - - 72 - -',energy:3};
  const res=await compose(req,env,async(_,options)=>{
    calls.push(JSON.parse(options.body));
    return response(calls.length===1?{title:'Dusk',pulse:'triplets'}:{lines:Array(12).fill(line)});
  });
  assert.deepEqual(calls.map(c=>c.reasoning_effort),['medium','medium']);
  assert.match(calls[0].messages[1].content,/cantabile/);
  const pattern=calls[1].response_format.json_schema.schema.properties.lines.items.properties.L.pattern;
  assert.ok(new RegExp(pattern).test(line.L));
  const piece=await res.json();
  assert.equal(piece.notes[1].start,1/3);
  assert.equal(piece.notes[12].length,1);
  const score=compositionScore(piece);
  assert.ok(toMusicXML(score).includes('<actual-notes>3</actual-notes>'));
  assert.ok(writtenNotes(score).some(n=>Math.abs(n.time-60/96/3)<.01));
});

import {pianoPerformance,roomSound} from '../src/piano-expression.js';
test('Masterpiece requires four requests and edits only selected bars of a two-minute score',async()=>{
  const settings={mode:'Masterpiece',seconds:120,bpm:80,meter:'4/4',difficulty:'Advanced',rhythm:'Sixteenths',blend:80};
  const line={L:'48 - - - 55 - - - 52 - - - 55 - - -',R:'72 - - 74 76 - - - 74 - - - 72 - - -',energy:3};
  const calls=[];
  const send=async(_,opts)=>{
    const body=JSON.parse(opts.body);
    calls.push(body);
    return response([{title:'Arc'}, {lines:Array(40).fill(line)}, {summary:'Vary the return',changes:'Bar 34'},
      {edits:[{bar:34,line:{...line,energy:5}},{bar:4,line:{...line,L:line.R}}]}][calls.length-1]);
  };
  const run=requests=>compose(new Request('https://example.org/api/compose',{method:'POST',headers:{origin:'https://example.org','content-type':'application/json'},
    body:JSON.stringify({settings,prompt:'Sonata',confirmed:true,requests})}),env,send);
  assert.equal((await run(2)).status,400);
  assert.equal(calls.length,0);
  const piece=await (await run(4)).json();
  assert.deepEqual(calls.map(c=>c.reasoning_effort),['high','medium','high','medium']);
  assert.equal(JSON.parse(calls[2].messages[1].content).checks.repeats.length,39);
  assert.deepEqual(piece.review.changed,[34]);
  assert.equal(piece.lines[33].energy,5);
  assert.equal(piece.division,4);
  assert.equal(compositionScore(piece).stats.bars,40);
});
test('Expressive timing stays bounded and rooms produce stereo reflections',()=>{
  const notes=[{pitch:48,time:1,duration:.3,level:.5}],piece={meter:'4/4',bars:16,bpm:84};
  assert.deepEqual(pianoPerformance(notes,piece,0),notes);
  const express=pianoPerformance(notes,piece,1)[0];
  assert.ok(express.time>1&&express.time<1.2);
  const impulse=new Float32Array(4000);impulse[0]=1;
  const [l,r]=roomSound(impulse,22050,'Concert hall');
  assert.ok(l.some((x,i)=>i>0&&x!==r[i]));
});

for(const failure of ['critique','editing'])test('Streams and keeps the 90-second draft on '+failure+' token limit',async()=>{
  const settings={mode:'Masterpiece',seconds:90,bpm:72,meter:'4/4',difficulty:'Advanced',rhythm:'Triplets'};
  const req=new Request('https://example.org/api/compose',{method:'POST',headers:{origin:'https://example.org','content-type':'application/json',accept:'application/x-ndjson','X-Formant-Invite':'compose-test-12345'},
    body:JSON.stringify({settings,prompt:'Chopin nocturne',confirmed:true,requests:4})});
  let spent=0;
  const calls=[];
  const res=await compose(req,{...env,INVITE_CODES:'test:compose-test-12345:1',USAGE_STORE:{async add(_,n){return spent+=n}}},async(_,opts)=>{
    calls.push(JSON.parse(opts.body));
    if(calls.length===1)return response({title:'Nocturne'});
    if(calls.length===2)return response({lines:Array(27).fill({L:'48 55 60 52 55 60 50 55 59 47 55 59',R:'72 - - 74 - - 76 - - 72 - -',energy:3})});
    if(calls.length===3&&failure==='editing')return response({summary:'Good',changes:'Soften the ending'});
    return Response.json({choices:[{finish_reason:'length',message:{content:''}}]});
  });
  const events=(await res.text()).trim().split('\n').map(s=>JSON.parse(s));
  assert.equal(calls[2].max_completion_tokens,16000);
  assert.equal(calls.length,failure==='critique'?3:4);
  assert.deepEqual(events.slice(0,-1).map(e=>e.stage||'draft'),['plan','score','draft','critique','editing'].slice(0,calls.length+1));
  const piece=events.at(-1).piece;
  assert.equal(piece.review.fallback,true);
  assert.match(piece.review.summary,/output limit reached/);
  assert.deepEqual(piece.notes,events[2].draft.notes);
  assert.equal(compositionScore(piece).stats.bars,27);
  assert.equal(spent,20);
});
