import { parseInvites, findInvite, usageStore, usageKey } from './artwork-api.js';
import { arrangerModel } from './arrange.js';
// The AI producer for Transcribe's high-gain mode. It reads a summary of the piano piece (tempo,
// key, chords and melody range per section — never audio or notes) and a request in words, and
// answers with an amp setting and a part for each section. The browser renders the sound.
const RHYTHMS=['rest','sustain','chug','drive','gallop','tremolo'];
const LEADS=['rest','melody','harmony','octave'];
const DRUMS=['off','halftime','backbeat','double','blast'];
const knob={type:'integer',minimum:0,maximum:10};
const knobs=names=>({type:'object',additionalProperties:false,required:names,properties:Object.fromEntries(names.map(n=>[n,knob]))});
export function producerSchema(count){
  return {type:'object',additionalProperties:false,required:['name','notes','tuning','rig','feel','levels','sections'],properties:{
    name:{type:'string',pattern:'^.{1,80}$'},
    notes:{type:'string',pattern:'^.{1,600}$'},
    tuning:{type:'string',enum:['Drop D','E standard']},
    rig:{type:'object',additionalProperties:false,required:['gain','bass','mid','treble','presence','boost','tight'],properties:{
      gain:knob,bass:knob,mid:knob,treble:knob,presence:knob,boost:{type:'boolean'},tight:{type:'boolean'}}},
    feel:knobs(['vibrato','slides','bends','delay','reverb']),
    levels:knobs(['rhythm','lead','bass','drums']),
    sections:{type:'array',minItems:count,maxItems:count,items:{type:'object',additionalProperties:false,required:['rhythm','lead','drums','intensity'],properties:{
      rhythm:{type:'string',enum:RHYTHMS},lead:{type:'string',enum:LEADS},drums:{type:'string',enum:DRUMS},intensity:{type:'integer',minimum:1,maximum:5}}}}
  }};
}
const isKnob=v=>Number.isInteger(v) && v>=0 && v<=10;
export function validPlan(plan,count){
  return typeof plan?.name==='string' && plan.name.length>0 && plan.name.length<=80 &&
    typeof plan.notes==='string' && plan.notes.length<=600 && ['Drop D','E standard'].includes(plan.tuning) &&
    ['gain','bass','mid','treble','presence'].every(k=>isKnob(plan.rig?.[k])) &&
    typeof plan.rig.boost==='boolean' && typeof plan.rig.tight==='boolean' &&
    ['vibrato','slides','bends','delay','reverb'].every(k=>isKnob(plan.feel?.[k])) &&
    ['rhythm','lead','bass','drums'].every(k=>isKnob(plan.levels?.[k])) &&
    Array.isArray(plan.sections) && plan.sections.length===count &&
    plan.sections.every(s=>RHYTHMS.includes(s?.rhythm) && LEADS.includes(s?.lead) && DRUMS.includes(s?.drums) && Number.isInteger(s?.intensity) && s.intensity>=1 && s.intensity<=5) &&
    plan.sections.some(s=>s.rhythm!=='rest' || s.lead!=='rest');
}
const text=(v,max)=>typeof v==='string' && v.length<=max;
const number=(v,min,max)=>Number.isFinite(v) && v>=min && v<=max;
// Keep only the fields the producer needs, so nothing else the page sends reaches the model.
function summary(input){
  const {prompt,title,key,bpm,duration,tuning,sections}=input||{};
  if(!text(prompt,400) || !text(title,120) || !text(key,40) || !number(bpm,30,300) || !number(duration,1,300) ||
    !['Drop D','E standard'].includes(tuning) || !Array.isArray(sections) || !sections.length || sections.length>16)return null;
  const clean=[];
  for(const s of sections){
    if(!number(s?.start,0,300) || !number(s?.end,0,300) || !text(s.chords,160) || !Number.isInteger(s.melodyNotes) ||
      !text(s.melodyRange,20) || !Number.isInteger(s.leftHandAttacks) || !number(s.loudness,0,1))return null;
    clean.push({section:clean.length+1,start:s.start,end:s.end,chords:s.chords,melodyNotes:s.melodyNotes,
      melodyRange:s.melodyRange,leftHandAttacks:s.leftHandAttacks,loudness:s.loudness});
  }
  return {request:prompt.trim()||'Epic high-gain metal cover',title,key,bpm,duration,tuning,sections:clean};
}
const instructions=`You produce high-gain electric guitar covers of solo piano pieces, like a YouTube metal cover of a game or film theme. You are given the piece as sections with their chords, melody range and how busy the pianist's left hand is, plus the listener's request. Choose the rig and a part for every section, in order, one entry per section.

Rhythm guitar (double-tracked, power chords on the chord roots, picking where the left hand plays):
rest = silent; sustain = big ringing chords on each chord change; chug = palm-muted chugs following the left hand, open accents on chord changes; drive = chugs doubled to sixteenths; gallop = eighth plus two sixteenths, Iron Maiden style; tremolo = fast open tremolo picking, the most epic and intense.
Lead guitar (plays the piano melody): rest; melody = single lead; harmony = twin lead in diatonic thirds; octave = melody doubled an octave up, for the climax.
Drums (they lock to the same beat as the rhythm guitar, which follows the pianist's left hand): off; halftime = heavy and spacious, the safe choice; backbeat = twice as busy, for driving sections; double = double-kick under a half-time snare; blast = blast beat, only for the most extreme moments or when asked.
Intensity 1 to 5 is how hard that section is played.

A section with almost no leftHandAttacks is the piano melody on its own: give it rhythm rest and drums off so the lead carries the melody alone (its chords are only guessed from the melody), unless the request asks otherwise.
Build dynamics like a real arrangement: a quieter or sparser opening, growth through the middle, the biggest section near the end. Leave the lead on wherever the piano has melody notes unless asked otherwise. Never make every section identical. Honor explicit requests (for example clean-ish, no rhythm guitar, djent, doom, power metal).
Rig knobs are 0 to 10 like a real amp head. Typical modern metal: gain 7 to 9, bass 5 to 7, mid 3 to 6, treble 5 to 7, presence 5 to 7, boost and tight on. Lower gain (3 to 5) suits classic or blues rock. Use Drop D when the music sits in D or wants a lower, heavier rhythm, otherwise E standard. Feel: vibrato, slides, bends, delay and reverb on the lead. Slides and bends glide between melody notes in ways the pianist never played, which makes the tune sound wobbly: keep both at 0 to 2 so the melody is played as written, and raise them only when the request asks for a bluesy, expressive or shred lead. Vibrato 2 to 4 sounds natural; above 6 only when asked for wide vibrato. Levels balance the rhythm guitars, lead, bass and drums.
Name the cover in a few words and write two or three short sentences of producer notes for the player: the tone and the arc of the arrangement.`;
let producing=false;
export async function produce(request,env,send=fetch){
  const reply=(error,status)=>Response.json({error},{status});
  const invites=parseInvites(env.INVITE_CODES);
  const protectedRoute=env.REQUIRE_INVITE || invites.length;
  if(request.method==='GET')return Response.json({model:arrangerModel,invite:Boolean(protectedRoute),
    enabled:Boolean(env.OPENAI_API_KEY && (!protectedRoute || invites.length))});
  if(request.method!=='POST')return reply('Use POST.',405);
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply('Open Transcribe on this server.',403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return reply('Expected JSON.',415);
  if(!env.OPENAI_API_KEY)return reply('Set OPENAI_API_KEY on the server.',503);
  const invite=protectedRoute && findInvite(invites,request);
  if(protectedRoute && !invite)return reply('Check your invite code.',401);
  const raw=await request.text();
  if(raw.length>12000)return reply('The piece has too many sections.',413);
  let input;
  try{input=JSON.parse(raw)}catch{return reply('Invalid JSON.',400)}
  const piece=input?.confirmed===true?summary(input):null;
  if(!piece)return reply('Check the request, the sections and the cost confirmation.',400);
  if(producing)return reply('The producer is busy with another request.',409);
  producing=true;
  let store,key;
  try{
    if(invite){
      store=usageStore(env);
      key=await usageKey(invite.code);
      if(await store.add(key,10)>invite.limit){
        await store.add(key,-10);
        return reply('Insufficient invite allowance.',429);
      }
    }
    const count=piece.sections.length;
    const response=await send('https://api.openai.com/v1/chat/completions',{
      method:'POST',signal:AbortSignal.timeout(60000),
      headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({
        model:arrangerModel,reasoning_effort:'low',store:false,max_completion_tokens:6000,
        messages:[{role:'system',content:instructions},{role:'user',content:JSON.stringify(piece)}],
        response_format:{type:'json_schema',json_schema:{name:'guitar_cover',strict:true,schema:producerSchema(count)}}
      })
    });
    if(!response.ok){
      if(invite)await store.add(key,-10);
      return reply('OpenAI declined the request. Check model access, billing and rate limits.',502);
    }
    let plan;
    try{plan=JSON.parse((await response.json()).choices[0].message.content)}catch{plan=null}
    if(!validPlan(plan,count))return reply('The AI returned a plan that does not fit this piece. No automatic retry was made.',502);
    return Response.json(plan);
  }catch{return reply('Could not reach the producer. Check the connection and server configuration.',502)}
  finally{producing=false}
}
