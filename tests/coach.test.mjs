import test from 'node:test';
import assert from 'node:assert/strict';
import {coach} from '../server/coach.js';
const env={OPENAI_API_KEY:'fake',REQUIRE_INVITE:true,INVITE_CODES:'test:test-invite-123456:1'};
const request=(body,code='test-invite-123456')=>new Request('https://example.org/api/coach',{
  method:'POST',headers:{origin:'https://example.org','content-type':'application/json','X-Formant-Invite':code},body:JSON.stringify(body)
});
test('Luna receives only server-derived note data, never extra fields or invite',async()=>{
  const response=await coach(request({confirmed:true,misses:[[0,62]],video:'private'}),env,async(url,options)=>{
    const payload=JSON.parse(options.body);
    assert.equal(payload.model,'gpt-6-luna');
    assert.equal(payload.store,false);
    assert.deepEqual(JSON.parse(payload.input),[{bar:1,step:1,target:'E4',string:1,fret:0,heard:'D4'}]);
    assert.doesNotMatch(options.body,/private|test-invite/);
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'Play the open high E.'}]}]});
  });
  assert.equal(response.status,200);
  assert.equal((await response.json()).tip,'Play the open high E.');
});
test('no model call without invite, opt-in and valid mistakes',async()=>{
  let calls=0;
  for (const [req,status] of [[request({confirmed:true,misses:[[0,62]]},''),401],[request({misses:[[0,62]]}),400],
    [request({confirmed:true,misses:[[0,64]]}),400],[request({confirmed:true,misses:[[99,62]]}),400]]) {
    assert.equal((await coach(req,env,()=>calls++)).status,status);
  }
  assert.equal(calls,0);
});
