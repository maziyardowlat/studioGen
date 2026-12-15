import { parseInvites, findInvite, usageStore, usageKey } from './artwork-api.js';
import { arrangerModel } from './arrange.js';

const compositionSchema=(()=>{
  const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
  const integer=(minimum,maximum)=>({type:'integer',minimum,maximum});
  return object({
    title:{type:'string',pattern:'^.{1,80}$'}, bpm:integer(50,180),
    meter:{type:'string',enum:['3/4','4/4']},bars:{type:'integer',enum:[4,8]},
    notes:{type:'array',minItems:2,maxItems:96,items:object({
      pitch:integer(21,108),start:{type:'number',minimum:0,maximum:31.5},
      length:{type:'number',minimum:0.5,maximum:8},hand:{type:'string',enum:['L','R']}
    })}
  });
})();
function validComposition(piece){
  const range=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
  if(typeof piece?.title!=='string'||!piece.title.trim()||piece.title.length>80||
    !range(piece.bpm,50,180)||!['3/4','4/4'].includes(piece.meter)||![4,8].includes(piece.bars)||
    !Array.isArray(piece.notes)||!range(piece.notes.length,2,96))return false;
  const beats=Number(piece.meter[0]),end=beats*piece.bars;
  const hands=new Set();
  let last=false;
  for(const note of piece.notes){
    const {pitch,start,length,hand}=note||{};
    if(!range(pitch,21,108)||!['L','R'].includes(hand)||!Number.isFinite(start)||!Number.isFinite(length)||
      !range(start*2,0,63)||!range(length*2,1,16)||start+length>end)return false;
    hands.add(hand);
    if(start+length>end-beats)last=true;
  }
  return hands.size===2&&last;
}
let composing=false;
export async function compose(request,env,send=fetch){
  const fail=(error,status)=>Response.json({error},{status});
  const invites=parseInvites(env.INVITE_CODES),locked=Boolean(env.REQUIRE_INVITE||invites.length);
  if(request.method==='GET')return Response.json({model:arrangerModel,invite:locked,enabled:Boolean(env.OPENAI_API_KEY&&(!locked||invites.length))});
  if(request.method!=='POST')return fail('Use POST.',405);
  if(request.headers.get('origin')!==new URL(request.url).origin)return fail('Open Transcribe on this server.',403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return fail('Expected JSON.',415);
  if(!env.OPENAI_API_KEY)return fail('Set OPENAI_API_KEY on the server.',503);
  const invite=locked&&findInvite(invites,request);
  if(locked&&!invite)return fail('Check your invite code.',401);
  const raw=await request.text();
  if(raw.length>48000)return fail('Shorten your prompt.',413);
  let input;
  try{input=JSON.parse(raw)}catch{return fail('Invalid JSON.',400)}
  const {prompt,confirmed}=input||{};
  if(confirmed!==true||typeof prompt!=='string'||!prompt.trim()||prompt.length>600)return fail('Check prompt and cost confirmation.',400);
  if(composing)return fail('Another composition is in progress.',409);
  composing=true;
  if(input.settings&&request.headers.get('accept')==='application/x-ndjson'){
    const encoder=new TextEncoder();
    const body=new ReadableStream({
      async start(controller){
        const emit=event=>{
          if(controller.desiredSize!==null)controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));
        };
        try{
          const response=await composeFull(input,env,invite,send,emit);
          const data=await response.json();
          emit(response.ok?{piece:data}:{error:data.error});
        }catch{emit({error:'Composition interrupted.'})}
        finally{
          composing=false;
          if(controller.desiredSize!==null)controller.close();
        }
      }
    });
    return new Response(body,{headers:{'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform'}});
  }
  try{
    if(input.settings)return await composeFull(input,env,invite,send);
    let store,key;
    if(invite){
      store=usageStore(env);
      key=await usageKey(invite.code);
      if(await store.add(key,10)>invite.limit){
        await store.add(key,-10);
        return fail('Insufficient invite allowance.',429);
      }
    }
    const response=await send('https://api.openai.com/v1/chat/completions',{
      method:'POST',signal:AbortSignal.timeout(75000),
      headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:arrangerModel,reasoning_effort:'medium',store:false,max_completion_tokens:6000,
        messages:[{role:'system',content:`Write an original playable two-hand piano miniature with a short original title. Treat named works as broad mood and style references only. Never reproduce an existing melody. Write 4 or 8 complete bars in 3/4 or 4/4. Use MIDI pitch (60 = middle C), absolute zero-based start and length in quarter beats, multiples of 0.5. Do not restart the count each bar. End exactly at bars times beats per bar. Use both hands: L for bass and accompaniment, R for a singable melody. Develop a motif, vary the second phrase, resolve the last bar. Avoid overlapping repeats of the same pitch and stretches beyond an octave per hand. Keep under 96 notes.`},
          {role:'user',content:prompt.trim()}],
        response_format:{type:'json_schema',json_schema:{name:'composition',strict:true,schema:compositionSchema}}
      })
    });
    if(!response.ok){
      if(invite)await store.add(key,-10);
      return fail('OpenAI declined the request. Check model access and billing.',502);
    }
    const piece=JSON.parse((await response.json()).choices[0].message.content);
    if(!validComposition(piece))return fail('The returned notes did not fit a two-hand score. No automatic retry was made.',502);
    return Response.json(piece);
  }catch{return fail('Could not finish the score. No automatic retry was made.',502)}
  finally{composing=false}
}

async function composeFull(input,env,invite,send,emit=()=>{}){
  const {settings,previous,revision,prompt}=input;
  const {seconds,bpm,meter,difficulty}=settings;
  const fail=(error,status)=>Response.json({error},{status});
  const master=settings.mode==='Masterpiece',requests=master?4:2,cost=requests*10;
  const controls=['blend','intensity','complexity','movement','richness','contrast','variation'];
  if(!['Standard','Masterpiece'].includes(settings.mode??'Standard')||
    !['Auto','Eighths','Triplets','Sixteenths'].includes(settings.rhythm??'Auto')||
    controls.some(k=>settings[k]!=null&&(!Number.isInteger(settings[k])||settings[k]<0||settings[k]>100))||
    input.requests!==requests||!(master?[30,45,60,90,120]:[30,45,60]).includes(seconds)||!Number.isInteger(bpm)||bpm<60||bpm>144||
    !['3/4','4/4'].includes(meter)||!['Intermediate','Advanced'].includes(difficulty)||
    JSON.stringify(settings).length>2000||JSON.stringify(previous??null).length>40000||
    (previous&&(typeof revision!=='string'||!revision.trim()||revision.length>600)))return fail('Check score settings and two-request confirmation.',400);
  const beats=Number(meter[0]);
  const bars=Math.min(Math.floor((master?2:1)*bpm/beats),Math.max(Math.ceil(bpm/(2*beats)),Math.round(seconds*bpm/(60*beats))));
  const store=invite&&usageStore(env),key=invite&&await usageKey(invite.code);
  if(invite&&await store.add(key,cost)>invite.limit){
    await store.add(key,-cost);
    return fail('These requests exceed your invite allowance.',429);
  }
  let stage='plan',reason='invalid response',complete=false;
  const signal=AbortSignal.timeout(master?285000:145000);
  const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
  const str={type:'string'};
  async function ask(name,schema,instructions,data){
    reason='invalid response';
    emit({stage});
    const res=await send('https://api.openai.com/v1/chat/completions',{
      method:'POST',signal,headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:arrangerModel,reasoning_effort:master&&['critic','plan'].includes(name)?'high':'medium',store:false,max_completion_tokens:name==='critic'?16000:name==='piano'?Math.max(14000,bars*250):6000,
        messages:[{role:'system',content:'Compose original solo piano. Use named songs only for broad atmosphere, never copy melodies. Settings override prompt. For revisions preserve unaffected music exactly. '+instructions},
          {role:'user',content:JSON.stringify(data)}],
        response_format:{type:'json_schema',json_schema:{name,strict:true,schema}}})
    });
    if(!res.ok){reason='provider HTTP '+res.status;throw Error()}
    const choice=(await res.json()).choices?.[0];
    if(choice?.finish_reason==='length'){reason='output limit reached';throw Error()}
    if(!choice?.message?.content){reason='no music returned';throw Error()}
    return JSON.parse(choice.message.content);
  }
  try{
    const style=[prompt,settings.composerStyle,settings.Genre,settings['Left hand'],revision].filter(Boolean).join(' ');
    const lyrical=(settings.blend??80)>=50&&/beethov|beetov|betov|betow|beethow/i.test(style)
      && !/straight eighth|no triplet|without triplet|staccato|march|alberti/i.test(style);
    const direction=lyrical?
      'Write a lyrical Beethoven slow movement. Set a singing cantabile theme above soft, continuous broken-chord triplets. Shape four-bar questions and answers, sequence a short fragment through a darker key, use a sudden forte and a suspended dominant, then return quietly with an altered cadence. Let the bass move with purpose.':
      'Choose accompaniment, articulation and cadences specific to the requested style.';
    const brief={prompt,settings,bars,previous,revision:previous?revision:undefined,direction};
    const forced={Eighths:'straight',Triplets:'triplets',Sixteenths:'sixteenths'}[settings.rhythm]||(lyrical?'triplets':null);
    brief.arc={introduce:1,develop:Math.ceil(bars*.3),climax:Math.ceil(bars*.72),return:Math.ceil(bars*.84),resolve:bars};
    brief.guidance='Follow the numbered arc unless Structure overrides it. State a short hook, develop its intervals, bring it back recognizably reharmonized after the peak. Controls run 0 to 100. Blend weights composer/style B versus source mood A. At zero use A alone. Intensity controls dynamics, complexity controls melodic leaps and rhythm, movement controls left-hand attack density, richness controls chord extensions, contrast shapes dynamic range, variation controls motif changes. Honor explicit pulse and slider settings over general direction.';
    const plan=await ask('plan',object({title:str,motif:str,harmony:str,form:str,texture:str,pulse:{type:'string',enum:forced?[forced]:['straight','triplets','sixteenths']}}),
      'When a song is reimagined by a composer, use the blend weight to guide the composer’s influence in meter subdivision, voicings, harmonic development, phrasing and form. Retain only the song’s emotional character. Specify an audible texture for each hand and where it changes. Plan a short title, one memorable melodic hook with pitches and rhythm, chord per bar, and a concise numbered phrase map with dynamics, contrasting development, transformed return and decisive ending.',brief);
    if(!plan?.title?.trim()||plan.title.length>100||JSON.stringify(plan).length>10000)throw Error();
    stage='score';
    const division=({triplets:3,sixteenths:4})[forced||plan.pulse]||2;
    const width=beats*division;
    const example=(division===4?'48 - 55 60 64 - 60 55 50 - 57 62 65 - 62 57':division===3?'48 55 60 52 55 60 50 55 59 47 55 59':'48 - 55 - 60 - 55 -').split(' ').slice(0,width).join(' ');
    const rhythm=division===4?'Four slots per beat. Mix dotted rhythms, sixteenth runs, syncopation and longer held notes. Use grace-like pickups and rolled figures sparingly.':division===3?
      'Each beat contains THREE equal triplet slots. Keep the left hand moving through the phrase with independent bass and inner notes. Shape longer melody notes across those triplets, e.g. 72 - - 74 - - . Avoid block chords on every beat. Allow breathing room at cadences.':
      'Each beat contains two eighth-note slots.';
    const pitch='(2[1-9]|[3-9][0-9]|10[0-8])';
    const slot='(-|[.]|'+pitch+'([+]'+pitch+'){0,3})';
    const staff={type:'string',pattern:'^'+slot+'( '+slot+'){'+(width-1)+'}$'};
    const lineSchema=object({L:staff,R:staff,energy:{type:'integer',minimum:1,maximum:5}});
    const {lines}=await ask('piano',object({lines:{type:'array',minItems:bars,maxItems:bars,items:lineSchema}}),
      `Realize the plan in exactly ${bars} bars. Each bar has left and right strings of exactly ${width} space-separated slots. ${rhythm} Follow the planned texture and direction throughout. MIDI pitch 60 is middle C. A chord is 60+64+67, a sustain is - and a rest is . Example for ${meter}: "${example}". No bar separators. Keep chords within one octave, avoid hand collisions. Vary rhythm and voicing, use space and legato. Intermediate uses simple shapes, advanced adds inner voices and syncopation. Energy 1 soft to 5 powerful. Finish with a sustained resolution.`,{...brief,plan});
    reason='invalid bar count';
    if(lines.length!==bars)throw Error();
    function parseLines(lines){
      const notes=[];
      lines.forEach(({L,R,energy},bar)=>{
        if(!Number.isInteger(energy)||energy<1||energy>5)throw Error();
        for(const [hand,line] of Object.entries({L,R})){
          reason='invalid '+hand+' hand in bar '+(bar+1);
          const slots=line.replace(/[|,]/g,' ').replace(/[–—]/g,'-').trim().split(/\s+/);
          while(slots.length>width&&['-','.'].includes(slots.at(-1)))slots.pop();
          if(slots.length>width)throw Error();
          let active=[];
          slots.forEach((slot,i)=>{
            if(slot==='-'){for(const n of active)n.length+=1/division;return}
            active=[];
            if(slot==='.')return;
            const raw=slot.split('+').map(Number);
            if(raw.length>5||raw.some(p=>!Number.isInteger(p)||p<21||p>108))throw Error();
            // Keep the bass or melody fixed and move distant chord tones by octaves.
            const anchor=hand==='L'?Math.min(...raw):Math.max(...raw);
            const pitches=[...new Set(raw.map(p=>{
              while(Math.abs(anchor-p)>12)p+=Math.sign(anchor-p)*12;
              return p;
            }))];
            slots[i]=pitches.join('+');
            active=pitches.map(pitch=>({pitch,start:bar*beats+i/division,length:1/division,hand,energy}));
            notes.push(...active);
          });
          lines[bar][hand]=slots.join(" ");
        }
      });
      reason="missing hand or ending";
      if(!['L','R'].every(h=>notes.some(n=>n.hand===h))||!notes.some(n=>n.start>=(bars-1)*beats))throw Error();
      return notes;
    }
    stage='notation';
    const draft={title:plan.title,plan,lines:structuredClone(lines),notes:parseLines(lines),bpm,meter,bars,division,intensity:settings.intensity,contrast:settings.contrast};
    let review,notes=draft.notes;
    if(master){
      emit({draft});
      stage='critique';
      try{
        const checks=inspectPiano(lines);
        const critique=await ask('critic',object({summary:str,changes:str}),
          'Give a one-sentence summary and at most five short, actionable edits with 1-based bar numbers. Prioritize playability, transitions and motif return. Ignore intentional repeats. No full score or analysis. Keep under 150 words. Preserve revision constraints.',{...brief,plan,lines,checks});
        stage='editing';
        const {edits}=await ask('editor',object({edits:{type:'array',maxItems:8,items:object({bar:{type:'integer',minimum:1,maximum:bars},line:lineSchema})}}),
          'Apply only warranted fixes from the critique, one replacement per bar, numbered from 1. Preserve rhythmic grid, theme and all unaffected bars. Use MIDI with + for chords, - sustain, . rest. '+rhythm,{...brief,plan,lines,critique,checks});
        const changed=new Set();
        for(const {bar,line} of edits){
          if(!Number.isInteger(bar)||bar<1||bar>bars||changed.has(bar))continue;
          if(inspectPiano([line]).collisions.length||inspectPiano([line]).stretches.length)continue;
          lines[bar-1]=line;changed.add(bar);
        }
        review={summary:critique.summary,changed:[...changed],checks:inspectPiano(lines)};
        notes=parseLines(lines);
      }catch(error){
        const detail=signal.aborted?'time limit reached':error instanceof SyntaxError?'incomplete JSON':reason;
        console.warn('compose draft retained',stage,detail);
        complete=true;
        if(invite)await store.add(key,-20);
        return Response.json({...draft,review:{fallback:true,summary:'Original score saved. Luna could not finish '+stage+' ('+detail+').'}});
      }
    }
    complete=true;
    return Response.json({...draft,lines,notes,review});
  }catch(error){
    if(signal.aborted)reason='time limit reached';
    else if(error instanceof SyntaxError)reason='incomplete JSON';
    console.warn('compose failed',stage,reason);
    return fail('Luna could not finish the '+stage+' ('+reason+'). No automatic retry was made.',502);
  }finally{if(invite&&!complete)await store.add(key,-cost)}
}


// Bar numbers are one-based so findings can go directly into the editor brief.
function inspectPiano(lines){
  const collisions=[],stretches=[],repeats=[],seen=new Map();
  lines.forEach(({L,R},index)=>{
    const bar=index+1,key=L+'|'+R;
    if(seen.has(key))repeats.push([seen.get(key),bar]);
    else seen.set(key,bar);
    const held=new Set();
    for(const [hand,part] of [L,R].entries()){
      let pitches=[];
      part.split(' ').forEach((token,i)=>{
        if(token!=='-')pitches=token==='.'?[]:token.split('+').map(Number);
        if(Math.max(...pitches)-Math.min(...pitches)>12&&!stretches.includes(bar))stretches.push(bar);
        for(const pitch of pitches){
          const id=i+'@'+pitch;
          if(hand&&held.has(id)&&!collisions.includes(bar))collisions.push(bar);
          held.add(id);
        }
      });
    }
  });
  return {collisions,stretches,repeats};
}
