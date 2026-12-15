import { parseInvites, findInvite, usageStore, usageKey } from './artwork-api.js';
// Compact 16th-note grids keep a complete arrangement in one bounded request.
const grids = {
  kick: '.xX', snare: '.xX', hat: '.xX', bass: '.1358', guitar: '.msr'
};
const scoreFields = {
  name: {type:'string',pattern:'^.{1,100}$'},
  swing: {type:'integer',minimum:0,maximum:60},
  bars: {type:'array',minItems:1,maxItems:8, items:{
    type:'object', additionalProperties:false, required:Object.keys(grids),
    properties:Object.fromEntries(Object.entries(grids).map(([key,alphabet])=>[key,{
      type:'string',pattern:'^['+alphabet+']{16}$'
    }]))
  }}
};
const scoreSchema = {type:'object', additionalProperties:false, required:Object.keys(scoreFields), properties:scoreFields};
function validScore(score) {
  return typeof score?.name==='string' && score.name.length<=100 &&
    Number.isInteger(score.swing) && score.swing>=0 && score.swing<=60 &&
    Array.isArray(score.bars) && score.bars.length>0 && score.bars.length<=8 &&
    score.bars.every(bar=>Object.entries(grids).every(([key,alphabet])=>{
      const line=bar?.[key];
      return typeof line==='string' && line.length===16 && [...line].every(c=>alphabet.includes(c));
    })) && score.bars.some(bar=>Object.keys(grids).some(key=>/[^.]/.test(bar[key])));
}
// Accept only compact musical measurements, never arbitrary nested input.
function validatePerformance(map,bars) {
  if(typeof map?.halfTime!=='boolean' || !Number.isInteger(map.endMs) ||
    map.endMs<1 || map.endMs>300000 || !Array.isArray(map.rows) || map.rows.length!==bars) return false;
  let last=-1;
  return map.rows.every((row,i)=>{
    const n=row?.times?.length;
    return Array.isArray(row?.times) && n>0 && n<=4 && (i===bars-1 || n===4) &&
      row.times.every(t=>{
        if(!Number.isInteger(t)||t<=last||t>map.endMs)return false;
        last=t;
        return true;
      }) && Array.isArray(row.volume) && row.volume.length===n &&
      row.volume.every(v=>Number.isInteger(v)&&v>=0&&v<=100) &&
      Array.isArray(row.rests) && row.rests.length===n && row.rests.every(v=>v===0||v===1) &&
      ['intro','steady','lift','ease','break','pause','return','end'].includes(row.phase);
  });
}
function performanceScoreSchema(count) {
  const properties={...scoreFields,order:{type:'array',minItems:count,maxItems:count,
    items:{type:'integer',minimum:0,maximum:8}}};
  return {...scoreSchema,properties,required:Object.keys(properties)};
}
const performanceInstructions=`Compose an original 4/4 accompaniment for this specific performance.
Each performance.rows entry is one bar in chronological order. times are absolute beat starts in milliseconds, endMs is the recording end. volume is relative beat loudness (0-100). rests=1 means the local player suppresses drums for that beat. phase marks drum breaks and returns or a rough energy transition, not a confirmed song section. Infer phrasing from time gaps, dynamics, chord repetition and pauses. Leave room through slowdowns, thin out on ease, build on lifts and re-enter gently after rests. Avoid fills across pauses. Leave partial last bars uncluttered.
Write up to eight reusable one-bar patterns in bars. For order return exactly one integer per input bar. Use 1 for the first pattern, 2 for the second and so on, only referencing patterns you actually wrote. Use 0 for a silent bar. Arrange the entire song, varying patterns at transitions rather than mechanically looping. If halfTime is true compose the actual half-time groove yourself on the unchanged grid, with a restrained kick, soft snare on beat 3, sparse hats, sustained bass and occasional guitar. Keep all instruments in the same meter.`;
export const arrangerModel='gpt-6-luna';
let arranging=false;
export async function arrange(request,env,send=fetch) {
  const reply=(error,status)=>Response.json({error},{status});
  const invites=parseInvites(env.INVITE_CODES);
  const protectedRoute=env.REQUIRE_INVITE || invites.length;
  if(request.method==='GET') return Response.json({model:arrangerModel,performanceMap:true,invite:Boolean(protectedRoute),
    enabled:Boolean(env.OPENAI_API_KEY && (!protectedRoute || invites.length))});
  if(request.method!=='POST') return reply('Use POST.',405);
  if(request.headers.get('origin')!==new URL(request.url).origin) return reply('Open Session Band on this server.',403);
  if(!request.headers.get('content-type')?.startsWith('application/json')) return reply('Expected JSON.',415);
  if(!env.OPENAI_API_KEY) return reply('Set OPENAI_API_KEY on the server.',503);
  const invite=protectedRoute && findInvite(invites,request);
  if(protectedRoute && !invite) return reply('Check your invite code.',401);
  const raw=await request.text();
  if(raw.length>48000) return reply('Shorten the prompt or chords.',413);
  let input;
  try { input=JSON.parse(raw); } catch { return reply('Invalid JSON.',400); }
  const {prompt,bpm,chords,take,bars,confirmed}=input||{};
  if(confirmed!==true || typeof prompt!=='string' || !prompt.trim() || prompt.length>600 ||
    typeof chords!=='string' || !chords.trim() || chords.length>2000 ||
    !Number.isFinite(bpm) || bpm<40 || bpm>240 || !Number.isInteger(bars) || bars<1 || bars>301 ||
    !['Pocket','Offbeat','Full'].includes(take)) return reply('Check prompt, tempo, chords and cost confirmation.',400);
  let performance;
  if(input.performance!==undefined) {
    if(!validatePerformance(input.performance,bars)) return reply('Invalid performance timing or dynamics.',400);
    const {halfTime,endMs,rows}=input.performance;
    performance={halfTime,endMs,rows:rows.map(({times,volume,rests,phase})=>({times,volume,rests,phase}))};
  }
  if(arranging) return reply('Another arrangement is in progress.',409);
  arranging=true;
  try {
    let store,key;
    if(invite) {
      store=usageStore(env);
      key=await usageKey(invite.code);
      const spent=await store.add(key,10);
      if(spent>invite.limit) {
        await store.add(key,-10);
        return reply('Insufficient invite allowance.',429);
      }
    }
    const response=await send('https://api.openai.com/v1/chat/completions',{
      method:'POST', signal:AbortSignal.timeout(45000),
      headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({
        model:arrangerModel,reasoning_effort:'low',store:false,max_completion_tokens:4096,
        messages:[{role:'system',content:(performance?performanceInstructions:'Compose an original loopable 4/4 accompaniment of 4 or 8 bars, fewer for short clips.')+` Chords advance each bar independently. Pocket is sparse, Offbeat syncopated, Full layered. Respect requests for silence on individual instruments. Give a short descriptive name. Swing is integer 0 to 60 percent delay of odd sixteenths. Each instrument string MUST have exactly 16 characters, no separators, one per sixteenth. Dot means rest. Kick, snare and hat use x for normal or X for accent. Bass uses 1 root, 3 chord third, 5 fifth, 8 octave. Guitar uses m muted, s short, r ringing. Include at least one audible hit in the arrangement. Example kick: "X...x...X...x..."`},
          {role:'user',content:JSON.stringify({prompt,bpm,chords,take,bars,performance})}],
        response_format:{type:'json_schema',json_schema:{name:'arrangement',strict:true,schema:performance?performanceScoreSchema(bars):scoreSchema}}
      })
    });
    if(!response.ok) {
      if(invite) await store.add(key,-10);
      return reply('OpenAI declined the request. Check model access, billing and rate limits.',502);
    }
    const score=JSON.parse((await response.json()).choices[0].message.content);
    // Some providers return beat separators or omit trailing rests.
    // Never trim audible hits or guess the position of an unknown symbol.
    if(Array.isArray(score?.bars)) for(const bar of score.bars) {
      for(const [key,alphabet] of Object.entries(grids)) {
        if(typeof bar?.[key]!=='string') continue;
        const line=bar[key].replace(/[\s|]/g,'');
        if(line.length>=15 && [...line].every(c=>alphabet.includes(c)) && /^\.*$/.test(line.slice(16))) {
          bar[key]=line.slice(0,16).padEnd(16,'.');
        }
      }
    }
    if(!validScore(score)) return reply('The AI returned an empty or incompatible arrangement. No automatic retry was made.',502);
    if(performance) {
      const {order}=score;
      if(!Array.isArray(order)||order.length!==bars||order.some(n=>!Number.isInteger(n)||n<0||n>score.bars.length))
        return reply('Invalid bar sequence. No automatic retry was made.',502);
      const silence=Object.fromEntries(Object.keys(grids).map(key=>[key,'.'.repeat(16)]));
      const timeline=order.map(n=>n===0?silence:score.bars[n-1]);
      if(!timeline.some(bar=>Object.keys(grids).some(k=>/[^.]/.test(bar[k]))))
        return reply('The arrangement was silent.',502);
      return Response.json({name:score.name,swing:score.swing,bars:timeline,
        composedHalfTime:performance.halfTime,patterns:score.bars.length});
    }
    return Response.json(score);
  } catch { return reply('Could not complete the arrangement. Check the connection and server configuration.',502); }
  finally { arranging=false; }
}
