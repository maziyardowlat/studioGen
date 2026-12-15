import test from 'node:test';
import assert from 'node:assert/strict';
import {produce} from '../server/producer.js';
import {barGrid} from '../src/tab.js';

const context={meter:'3/4',key:'7 minor',observation:'Listen for the waltz pulse.'};
const review={task:'review',context,detected:{meter:'4/4',key:'A minor',bpm:100},events:[[100,60,500,70]]};
function request(fields,answer){
  const origin='http://localhost';
  return produce(new Request(origin+'/api/producer',{method:'POST',headers:{origin,'Content-Type':'application/json'},
    body:JSON.stringify({title:'Waltz',confirmed:true,...fields})}),{OPENAI_API_KEY:'mock'},async (_,options)=>{
      const body=JSON.parse(options.body);
      assert.equal(body.model,'gpt-6-luna');
      assert.equal(body.store,false);
      assert.equal(JSON.parse(body.messages[1].content).audio,undefined);
      return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
    });
}
test('context and review accept structured guidance without audio',async()=>{
  assert.deepEqual(await (await request({task:'context',audio:'ignored'},context)).json(),context);
  const result={...context,key:'9 minor',checks:[{event:0,reason:'Check the pickup.'}]};
  assert.deepEqual(await (await request(review,result)).json(),result);
});
test('reject unpaid requests, malformed notes and invented event references',async()=>{
  assert.equal((await request({...review,confirmed:false})).status,400);
  assert.equal((await request({...review,events:[[0,999,10,80]]})).status,400);
  assert.equal((await request(review,{...context,checks:[{event:1,reason:'Missing'}]})).status,502);
});
test('a title breaks a close meter tie but manual time wins',()=>{
  const count=options=>barGrid({beat:.5,chords:[],melody:[],accompaniment:[]},[],5,options).sig;
  assert.equal(count({}),'4/4');
  assert.equal(count({hint:'3/4'}),'3/4');
  assert.equal(count({hint:'3/4',meter:'4/4'}),'4/4');
});
