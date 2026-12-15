import {pianoPerformance,roomSound} from './piano-expression.js';
import {compositionScore} from './composition.js';
import {createSheet} from './sheet.js';
import {toMusicXML} from './musicxml.js';
import {writtenNotes,pianoSamples,renderPiano} from './score-audio.js';
import {midi} from './transcription.js';

const el=id=>document.getElementById(id),form=el('brief'),slider=el('progress');
const state=s=>el('state').textContent=s;
for(const name of ['Key','Mood','Genre','Left hand','Right hand','Dynamics','Structure']){
  const label=document.createElement('label'),field=document.createElement('input');
  label.textContent=name;
  field.name=name;field.placeholder='AI decides';field.maxLength=80;
  label.append(field);el('extras').append(label);
}
const sliders=[
  ['blend','Influence of B',75],['intensity','Emotional intensity',70],
  ['complexity','Melodic complexity',60],['movement','Left-hand movement',75],
  ['richness','Harmonic richness',65],['contrast','Dynamic contrast',70],['variation','Motif variation',40]
];
for(const [name,label,value] of sliders){
  const wrapper=document.createElement('label'),input=document.createElement('input'),out=document.createElement('output');
  wrapper.textContent=label;
  input.type='range';input.name=name;input.defaultValue=value;
  input.oninput=()=>out.value=input.value+'%';
  wrapper.append(out,input);el('mix').append(wrapper);
}
function updateMode(){
  const master=el('mode').value==='Masterpiece',count=master?4:2;
  for(const option of form.elements.seconds.options)option.disabled=!master&&+option.value>60;
  if(!master&&+form.elements.seconds.value>60)form.elements.seconds.value=60;
  for(const [name] of sliders)form.elements[name].oninput();
  el('cost').textContent=(master?'Plan, write, critique and edit · Luna High + Medium':'Plan and write · Luna Medium')+
    ' · '+count+' paid requests per version.'+(el('access').hidden?'':' US$0.0'+count+' of invite allowance.')+
    ' Revisions also send the selected score.';
  el('revise').textContent='Make a revision · '+count+' paid requests';
}
el('mode').onchange=updateMode;
updateMode();
for(const id of ['expression','room'])el(id).oninput=()=>{stop();buffer=null};
el('sonata').onclick=()=>el('prompt').value='Imagine the bittersweet warmth of Passionfruit by Drake as a lyrical Beethoven piano sonata. Let a new, singing melody float above flowing left-hand triplets. Build tension through a minor-key variation, pause on the dominant, then bring the theme back softly.';
el('jazz').onclick=()=>el('prompt').value='Compose a melancholic piece inspired by the romantic jazz atmosphere of La La Land. Use warm extended chords, a memorable recurring melody and a dramatic ending.';
el('drama').onclick=()=>el('prompt').value='Write a dramatic piano hook for a short video, inspired by the intimacy of Beanie and the sweeping build of Golden Hour. Start immediately with a vulnerable motif, then add rolling arpeggios and a powerful octave climax.';
let history=[],current,score,xml,notes,ctx,buffer,source,run=0,enabled=false;
const key='formant.piano.history.v1';
const sheet=createSheet(el('paper'),{status:s=>el('engraving').textContent=s,onSeek:t=>play(t)});
function stop(){
  run++;
  if(source){source.onended=null;source.stop();source=null}
  el('listen').textContent='Play piano';
}
async function play(offset){
  stop();
  const token=run;
  try{
    ctx??=new AudioContext();
    await ctx.resume();
    if(token!==run)return;
    if(!buffer){
      el('audio').textContent='Loading piano samples…';
      const rate=22050;
      let samples=new Map();
      try{samples=await pianoSamples(notes.map(n=>n.pitch),rate)}catch{}
      if(token!==run)return;
      const performance=pianoPerformance(notes,current.piece,+el('expression').value/100);
      const channels=roomSound(renderPiano(performance,+slider.max,rate,samples),rate,el('room').value);
      buffer=ctx.createBuffer(channels.length,channels[0].length,rate);
      channels.forEach((data,i)=>buffer.copyToChannel(data,i));
      el('audio').textContent=samples.size?'Acoustic grand · FluidR3':'Synthesized piano · Samples unavailable';
    }
    source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);
    source.onended=()=>{stop();slider.value=0;sheet.follow(0,{scroll:false})};
    const start=ctx.currentTime;
    source.start(start,offset);
    el('listen').textContent='Pause';
    function tick(){
      if(token!==run)return;
      slider.value=offset+ctx.currentTime-start;
      sheet.follow(+slider.value);requestAnimationFrame(tick);
    }
    tick();
  }catch{if(token===run){stop();el('audio').textContent='Unable to play audio.'}}
}
el('listen').onclick=()=>source?stop():play(+slider.value);
slider.oninput=()=>{stop();sheet.follow(+slider.value)};
async function show(entry){
  stop();buffer=null;current=entry;
  const {piece,settings,prompt}=entry;
  for(const field of form.elements)if(field.name)field.value=settings[field.name]??(field.tagName==='SELECT'?field.options[0].value:field.defaultValue);
  updateMode();
  el('review').textContent=piece.review?.fallback?piece.review.summary:piece.review?piece.review.summary+' · Edited bars '+(piece.review.changed.join(', ')||'none'):'';
  el('prompt').value=prompt;el('revision').value='';
  score=compositionScore(piece);xml=toMusicXML(score);notes=writtenNotes(score);
  slider.max=Math.max(...notes.map(n=>n.time+n.duration))+1;slider.value=0;
  el('title').textContent=piece.title;
  el('meta').textContent=[score.key.name,piece.meter,piece.bpm+' BPM',piece.bars+' bars',Math.round(piece.bars*Number(piece.meter[0])*60/piece.bpm)+' s',settings.difficulty].join(' · ');
  el('form').textContent= [piece.plan.texture,piece.plan.form].filter(Boolean).join(' ');
  el('versions').replaceChildren(...history.map((v,i)=>new Option((i+1)+' · '+(v.revision||v.piece.title).slice(0,38),i,false,v===entry)));
  el('result').hidden=false;el('pdf').disabled=true;el('audio').textContent='';
  if(await sheet.show(xml,score)){el('pdf').disabled=false;el('engraving').textContent='Select a note to play from there.'}
}
el('versions').onchange=()=>show(history[+el('versions').value]);
el('pdf').onclick=()=>sheet.print(current.piece.title);
function save(data,ext,type){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([data],{type}));a.download=current.piece.title+ext;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
el('midi').onclick=()=>save(midi([notes],score.grid,0),'.mid','audio/midi');
el('xml').onclick=()=>save(xml,'.musicxml','application/vnd.recordare.musicxml+xml');
function lock(busy){
  el('generate').disabled=el('revise').disabled=busy||!enabled;
  el('versions').disabled=busy;
}
async function readComposition(res,requests){
  if(!res.headers.get('content-type')?.includes('application/x-ndjson')){
    const data=await res.json();
    if(!res.ok)throw Error(data.error||'Could not create score.');
    return data;
  }
  const steps={plan:'Planning the melody and harmony',score:'Writing both hands',critique:'Reviewing the draft',editing:'Editing selected bars'};
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending='',draft;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)throw Error('Connection closed before the score arrived.');
      const events=(pending+value).split('\n');
      pending=events.pop();
      for(const event of events){
        const data=JSON.parse(event);
        if(data.error)throw Error(data.error);
        if(data.draft)draft=data.draft;
        if(data.piece)return data.piece;
        if(data.stage){
          const step=Object.keys(steps).indexOf(data.stage)+1;
          state('Step '+step+' of '+requests+' · '+steps[data.stage]+'…');
        }
      }
    }
  }catch(error){
    if(!draft)throw error;
    return {...draft,review:{fallback:true,summary:'Review interrupted. Original score saved.'}};
  }finally{reader.releaseLock()}
}
async function generate(revise){
  if(!form.reportValidity()||!enabled||el('generate').disabled)return;
  const prompt=el('prompt').value.trim(),revision=revise?el('revision').value.trim():'';
  if(!prompt||revise&&!revision){el(!prompt?'prompt':'revision').focus();return}
  const settings=Object.fromEntries(new FormData(form));
  settings.seconds=+settings.seconds;settings.bpm=+settings.bpm;
  for(const [name] of sliders)settings[name]=+settings[name];
  const requests=settings.mode==='Masterpiece'?4:2;
  const previous=revise?{division:current.piece.division||2,plan:current.piece.plan,lines:current.piece.lines}:undefined;
  lock(true);state(requests===4?'Planning, writing, reviewing and editing your score. This can take several minutes…':'Planning the melody and harmony, then writing both hands…');
  el('state').scrollIntoView({block:'nearest'});
  try{
    const headers={'Content-Type':'application/json',Accept:'application/x-ndjson'};
    if(!el('access').hidden)headers['X-Formant-Invite']=el('code').value.trim();
    const res=await fetch('/api/compose',{method:'POST',headers,body:JSON.stringify({prompt,settings,revision,previous,requests,confirmed:true})});
    const piece=await readComposition(res,requests);
    const entry={piece,prompt,settings,revision};
    history=[...history.slice(-9),entry];
    try{localStorage.setItem(key,JSON.stringify(history))}catch{el('storage').textContent='Storage unavailable. Download before leaving.'}
    state('Engraving your score…');await show(entry);state(piece.review?.fallback?piece.review.summary:'Score ready.');el('result').scrollIntoView({behavior:'smooth'});
  }catch(e){state(e.message)}
  finally{lock(false)}
}
form.onsubmit=e=>{e.preventDefault();generate(false)};
el('revise').onclick=()=>generate(true);
try{
  history=JSON.parse(localStorage.getItem(key)||'[]');
  if(history.length)await show(history.at(-1));
}catch{history=[]}
try{
  const config=await (await fetch('/api/compose',{cache:'no-store'})).json();
  enabled=config.enabled;lock(false);
  el('access').hidden=!config.invite;el('code').required=config.invite;
  updateMode();
  state(enabled?config.model+' · Ready':'Configure the server API key and hosted invite codes.');
}catch{state('Composer unavailable. Check your Formant server.')}
