import {electricMix,cleanSamples,smoothPart} from './electric.js';
import {parseProgression} from './band.js';
import {timing,harmony,wav,estimateKey} from './session-engine.js';
import {BandPlayer} from './band-audio.js';
import {extractAAC} from './movie.js';
import {spectral,neural,arrange,modes,midi,suggestCapo,rhythm,tuning} from './transcription.js';
import {analyze,autoPlan,normalizePlan,perform,describe,tabNotes,rhythmTab,TUNINGS,SOUNDS,RHYTHMS,LEADS,DRUMS} from './heavy.js';
import {renderRig,RATE} from './amp.js';
import {setupDemoRecorder} from './demo-recorder.js';
import {createRolls} from './visual.js';

const el=id=>document.getElementById(id);
const status=text=>el('status').textContent=text;
let rhythmNotes,ctx,original,notes,bpm,groups,guitar,started,current=-1,playing=[],busy=false,revision=0;
let heavy,plan,show,section=-1;
const rate=22050;
const output=setupDemoRecorder(()=>ctx??=new AudioContext(),'Transcribe');
const rolls=createRolls(document.getElementById('piano-roll'),document.getElementById('band-roll'));
for(let i=1;i<=9;i++) el('capo').add(new Option(i,i));
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function demo(){
  const audio=new OfflineAudioContext(1,rate*12,rate);
  const piano=new BandPlayer();
  piano.context=audio;piano.buses={piano:audio.destination};
  const shapes=[[48,55,64,67],[45,52,60,64],[41,48,57,60],[43,50,59,62]];
  for(let i=0;i<8;i++){
    const chord=shapes[i%4];
    [0,2,3,1].forEach((n,j)=>piano.piano({notes:j?[chord[n]]:[chord[0],chord[2]],duration:.34,velocity:.8},i*1.5+j*.375));
  }
  return audio.startRendering();
}
async function decode(file){
  const bytes=await file.arrayBuffer();
  let source;
  const decoder=new OfflineAudioContext(1,1,rate);
  try{source=await decoder.decodeAudioData(bytes.slice(0))}
  catch{
    try{source=await decoder.decodeAudioData(extractAAC(bytes))}
    catch{throw Error('Cannot decode this recording. Try WAV or M4A.')}
  }
  if(source.duration<1 || source.duration>300) throw Error('Choose 1 second to 5 minutes.');
  if(source.numberOfChannels===1) return source;
  const mono=decoder.createBuffer(1,source.length,rate),data=mono.getChannelData(0);
  for(let c=0;c<source.numberOfChannels;c++){
    const ch=source.getChannelData(c);
    for(let i=0;i<data.length;i++) data[i]+=ch[i]/source.numberOfChannels;
  }
  return mono;
}
async function load(file){
  if(busy)return;
  busy=true;
  stop();revision++;
  el('editor').hidden=el('results').hidden=true;
  for(const id of ['demo','pick','ai']) el(id).disabled=true;
  try{
    ctx??=new AudioContext();
    if(file?.size>300*1024*1024) throw Error('Choose a file under 300 MB.');
    status('Reading audio…');
    el('name').textContent=file?.name||'Piano study';
    original=file?await decode(file):await demo();
    showFilm(file);
    const data=original.getChannelData(0);
    const analysis=timing(data,rate);
    bpm=analysis.bpm;
    notes=[];
    if(el('ai').checked){
      status('Loading Basic Pitch…');
      const run=revision;
      let timer;
      try{
        notes=await Promise.race([neural(data,p=>{
          if(run===revision && busy)status('Transcribing · '+Math.round(p*100)+'%');
        }),new Promise((_,reject)=>{timer=setTimeout(reject,90000)})]);
      }catch{}finally{clearTimeout(timer)}
    }
    const engine=notes.length?'Basic Pitch':el('ai').checked?'AI unavailable or empty · spectral estimate':'Spectral estimate';
    if(!notes.length) notes=spectral(data);
    if(!notes.length) throw Error('No clear notes found. Try a closer recording.');
    notes.sort((a,b)=>a.time-b.time);
    el('title').textContent=file?file.name.replace(/\.[^.]+$/,''):'Piano study';
    el('match').textContent='';
    el('tempo').textContent='≈ '+bpm+' BPM';
    el('mode').textContent='Possible mode · '+modes(notes);
    const chords=harmony(data,rate,bpm,analysis.start);
    el('chords').textContent='Estimated chords (4 beats each) · '+chords;
    rhythmNotes=rhythm(notes,parseProgression(chords).chords,bpm,analysis.start);
    heavy=analyze(notes,original.duration);
    rolls.piano(heavy.melody,heavy.accompaniment,heavy.sections);
    startSound(chosenSound());
    const capo=suggestCapo(notes);
    el('suggestion').textContent=(capo?'Try capo '+capo:'Try no capo')+' for open strings.';
    el('seek').max=original.duration;el('strip').scrollLeft=0;el('seek').value=0;
    el('results').hidden=false;
    rebuild();
    status(engine+' · '+notes.length+' notes detected. Check the draft against the original.');
  }catch(e){status(e.message)}
  finally{
    busy=false;
    for(const id of ['demo','pick','ai']) el(id).disabled=false;
  }
}
function lines(group){
  const line=Array(6).fill('----');
  for(const n of group) line[5-n.string]=('-'+n.fret).padEnd(4,'-');
  return line;
}
const strings=()=>el('style').value==='Heavy'?TUNINGS[el('tuning').value]:tuning;
const names=list=>list.map((p,i)=>i===5?['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][p%12].toLowerCase():['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][p%12]).reverse();
function rebuild(){
  stop();guitar=null;current=-1;revision++;section=-1;
  const style=el('style').value,loud=style==='Heavy';
  el('rig').hidden=!loud;el('clean').hidden=loud;
  if(loud){
    const rig=readRig();
    show=perform(heavy,plan,{feel:readFeel(),tuning:el('tuning').value,rig});
    rolls.band(show,heavy.sections.map((s,i)=>({start:s.start,intensity:plan[i]?.intensity??3})));
    el('sound').textContent=rigName(rig)+' rig · renders on this device when you press play.';
    el('tone').textContent=mustang(rig,el('tuning').value);
    const part=el('part').value;
    groups=(part==='Rhythm' && el('reach').value!=='Easy' && rhythmTab(show,el('tuning').value,+el('capo').value))
      || arrange(tabNotes(show,part),'Faithful',+el('capo').value,el('reach').value==='Easy',strings());
    if(!groups.length && part==='Lead')groups=arrange(tabNotes(show,'Rhythm'),'Faithful',+el('capo').value,el('reach').value==='Easy',strings());
  }else{
    el('sound').textContent=el('voice').value==='Clean samples'?'Clean electric samples load on playback. Local pickup works offline.':'Local electric pickup';
    el('tone').textContent='Mustang starting point · '+({Smooth:'Twin Clean, gain 3, chorus rate 2, depth 5, reverb 2',Melody:'Deluxe Clean, gain 4, light delay',Rhythm:'Twin Clean, gain 3, spring reverb 2',Fingerstyle:'Princeton, gain 3, light compression',Faithful:'Twin Clean, gain 2, reverb 2'})[style];
    groups=arrange(style==='Smooth'?smoothPart(notes):style==='Rhythm'?rhythmNotes:notes,style,+el('capo').value,el('reach').value==='Easy');
  }
  if(!loud)rolls.band(null);
  el('band-pane').hidden=!loud;
  el('keys').innerHTML=names(strings()).join('<br>');
  el('editor').hidden=!groups.length && !loud;
  if(!groups.length && !loud) throw Error('No playable notes found.');
  const strip=el('strip');
  strip.replaceChildren();
  groups.forEach(g=>{
    const button=document.createElement('button');
    button.textContent=lines(g).join('\n');
    button.title=g[0].time.toFixed(2)+' s';
    button.setAttribute('aria-label',button.title+' '+g.map(n=>'string '+(6-n.string)+' fret '+n.fret).join(', '));
    button.onclick=()=>jump(Math.min(...g.map(n=>n.time)));
    strip.append(button);
  });
  el('info').textContent=groups.flat().length+' notes · '+(loud?el('tuning').value+' · '+el('part').value+' guitar':'Standard tuning')+' · Frets relative to capo. Tap a column to seek. Spacing shows attacks, playback follows recorded time.';
  display(+el('seek').value);
}
function display(t){
  el('clock').textContent=stamp(t)+' / '+stamp(original.duration);
  el('seek').value=t;
  follow(t);
  rolls.draw(t);
  if(heavy && !el('rig').hidden){
    const k=heavy.sections.findLastIndex(s=>s.start<=t+.01);
    if(k!==section){
      el('plan').children[section]?.classList.remove('current');
      el('plan').children[k]?.classList.add('current');
      section=k;
    }
  }
  let i=groups.findLastIndex(g=>Math.min(...g.map(n=>n.time))<=t+.005);
  if(i===current)return;
  const strip=el('strip');
  strip.children[current]?.classList.remove('current');
  current=i;
  const button=strip.children[i];
  if(button){
    button.classList.add('current');
    strip.scrollLeft=button.offsetLeft-strip.children[0].offsetLeft-strip.clientWidth*.35;
  }
}
let pending;
async function renderGuitar(){
  if(guitar)return guitar;
  const version=revision;
  if(pending?.version===version)return pending.promise;
  const promise=renderElectric(version);
  pending={version,promise};
  try{return await promise}
  finally{if(pending?.version===version)pending=null}
}
async function renderElectric(version){
  if(el('style').value==='Heavy')return renderHeavy(version);
  const sampled=el('voice').value==='Clean samples';
  let samples=new Map();
  if(sampled){
    el('sound').textContent='Loading clean electric samples…';
    try{samples=await cleanSamples(groups.flat().map(n=>n.pitch))}
    catch{ /* The local pickup also works with no network. */ }
  }
  if(version!==revision)return;
  const channels=electricMix(groups,original.length,rate,samples,+el('chorus').value/100,+el('room').value/100);
  guitar=ctx.createBuffer(2,original.length,rate);
  channels.forEach((ch,i)=>guitar.copyToChannel(ch,i));
  el('sound').textContent=samples.size?'FluidR3 clean electric · stereo effects':sampled?'Samples unavailable · using local electric pickup':'Local electric pickup · stereo effects';
  return guitar;
}
// The rig renders off the page when the browser allows a module worker, and here otherwise.
let worker,jobs=0,inline=location.protocol==='file:';
function inWorker(job){
  return new Promise((resolve,reject)=>{
    if(inline)return reject(Error('No worker'));
    try{worker??=new Worker(new URL('./rig-worker.js',import.meta.url),{type:'module'})}
    catch(e){inline=true;return reject(e)}
    const id=++jobs;
    const done=()=>{worker?.removeEventListener('message',reply);worker?.removeEventListener('error',fail)};
    const reply=({data})=>{if(data.id!==id)return;done();data.error?reject(Error(data.error)):resolve([data.left,data.right])};
    const fail=e=>{done();worker?.terminate();worker=null;inline=true;reject(e)};
    worker.addEventListener('message',reply);worker.addEventListener('error',fail);
    worker.postMessage({id,...job});
  });
}
// The acoustic kit Session Band uses, decoded once at the rig's rate. Synthesized drums stand in
// when it cannot be downloaded.
let kit;
function drumKit(){
  kit??=Promise.all(['kick','snare','hihat'].map(async name=>{
    const response=await fetch('https://tonejs.github.io/audio/drum-samples/acoustic-kit/'+name+'.mp3',
      {credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw Error('Kit unavailable');
    const sound=await new OfflineAudioContext(1,1,RATE).decodeAudioData(await response.arrayBuffer());
    return [name==='hihat'?'hat':name,sound.getChannelData(0)];
  })).then(Object.fromEntries).catch(()=>({}));
  return kit;
}
async function renderHeavy(version){
  el('sound').textContent='Rendering the rig · '+Math.round(original.duration)+' s of guitar…';
  const drums=show.drums.length && +el('drumLevel').value?await drumKit():{};
  if(version!==revision)return;
  const job={performance:show,seconds:original.duration,options:{rig:readRig(),feel:readFeel(),levels:readLevels(),kit:drums}};
  let channels;
  try{channels=await inWorker(job)}
  catch{
    await new Promise(resolve=>setTimeout(resolve,30));
    if(version!==revision)return;
    channels=renderRig(job.performance,job.seconds,job.options);
  }
  if(version!==revision)return;
  guitar=ctx.createBuffer(2,channels[0].length,RATE);
  channels.forEach((ch,i)=>guitar.copyToChannel(ch,i));
  el('sound').textContent=rigName(job.options.rig)+' rig · '+el('tuning').value+' · rhythm double-tracked left and right, lead in the middle'+(show.drums.length && +el('drumLevel').value?Object.keys(drums).length?' · acoustic kit':' · synthesized kit (samples unavailable)':'');
  return guitar;
}
const KNOBS=['gain','bass','mid','treble','presence'],FEELS=['vibrato','slides','bends','delay','reverb'];
// The pedals' controls, by the rig field each one sets.
const PEDALS={fuzz:'fuzz',chorus:'chorusRig',speed:'speed'};
const readRig=()=>({...Object.fromEntries(KNOBS.map(k=>[k,+el(k).value])),boost:el('boost').checked,tight:el('tight').checked,
  clean:el('cleanChannel').checked,...Object.fromEntries(Object.entries(PEDALS).map(([k,id])=>[k,+el(id).value]))});
// What the rig is, in a few words, from the settings rather than the preset it started from.
const rigName=rig=>(rig.clean?rig.chorus?'Chorused clean':'Clean':rig.fuzz?rig.chorus?'Fuzz and chorus':'Fuzz':rig.gain>=6?'High-gain':'Crunch')+
  (!rig.clean && rig.chorus && !rig.fuzz?' with chorus':'');
// The same sound on the player's own Fender Mustang, as a place to start.
function mustang(rig,tuning){
  const head=rig.clean?"'65 Twin Reverb":rig.fuzz?"British '80s":rig.gain>=6?'Metal 2000':"British '70s";
  const parts=[head+', gain '+rig.gain+', treble '+rig.treble+', middle '+rig.mid+', bass '+rig.bass];
  if(rig.fuzz)parts.push('Fuzz stompbox (Big Fuzz on a GT or LT), gain '+rig.fuzz+', tone a little dark');
  else if(rig.boost && !rig.clean)parts.push('Overdrive pedal in front, level up, gain low');
  if(rig.chorus)parts.push('Sine Chorus, level '+rig.chorus+', rate '+rig.speed+', depth '+Math.min(10,rig.chorus+1));
  return 'Mustang starting point · '+parts.join(' · ')+(tuning==='Drop D'?' · tune the low E down to D':'');
}
const readFeel=()=>Object.fromEntries(FEELS.map(k=>[k,+el(k).value]));
const readLevels=()=>({rhythm:+el('rhythm').value,lead:+el('lead').value,bass:+el('bassLevel').value,drums:+el('drumLevel').value});
function showKnobs(){for(const o of document.querySelectorAll('output[data-for]'))o.textContent=el(o.dataset.for).value}
function setRig(rig,feel,levels,tuning){
  for(const k of KNOBS)el(k).value=rig[k];
  el('boost').checked=rig.boost;el('tight').checked=rig.tight;el('cleanChannel').checked=Boolean(rig.clean);
  for(const [k,id] of Object.entries(PEDALS))el(id).value=rig[k]??SOUNDS.metal.rig[k];
  for(const k of FEELS)el(k).value=feel[k];
  el('rhythm').value=levels.rhythm;el('lead').value=levels.lead;el('bassLevel').value=levels.bass;el('drumLevel').value=levels.drums??SOUNDS.metal.levels.drums;
  el('tuning').value=tuning;
  showKnobs();
}
// Change what is played: arrange again, keep playing if it was.
function replan(){
  const resume=playing.length || el('play').textContent==='Preparing…';
  rebuild();
  if(resume)play();
}
function drawPlan(){
  const box=el('plan'),info=describe(heavy);
  box.replaceChildren();section=-1;
  heavy.sections.forEach((s,i)=>{
    const row=document.createElement('div'),label=document.createElement('small'),time=document.createElement('b');
    row.className='part';
    time.textContent=stamp(s.start)+'–'+stamp(s.end)+(s.busy?'':' · melody only');
    label.append(time,info[i].chords||'No clear chords');
    label.title='Jump here';label.style.cursor='pointer';
    label.onclick=()=>jump(s.start);
    row.append(label);
    for(const [key,options,title] of [['rhythm',RHYTHMS,'Rhythm'],['lead',LEADS,'Lead'],['drums',DRUMS,'Drums'],['intensity',[1,2,3,4,5],'Intensity']]){
      const select=document.createElement('select');
      select.setAttribute('aria-label',title+(key==='drums'?'':' guitar')+', section '+(i+1));
      if(key==='intensity')select.setAttribute('aria-label','Intensity, section '+(i+1));
      for(const o of options)select.add(new Option(key==='intensity'?'Intensity '+o:title+' · '+o,o));
      select.value=plan[i][key];
      select.onchange=()=>{plan[i][key]=key==='intensity'?+select.value:select.value;replan()};
      row.append(select);
    }
    box.append(row);
  });
}
// A starting sound sets the rig, the lead feel, the mix and every section's parts.
// After an AI take, the sound it started from is the one to reset to.
let lastSound='metal';
const chosenSound=()=>SOUNDS[el('sound-pick').value]?el('sound-pick').value:lastSound;
function startSound(name){
  const {rig,feel,levels}=SOUNDS[name];
  el('sound-pick').value=lastSound=name;
  plan=autoPlan(heavy,name);
  setRig(rig,feel,levels,heavy.tuning);
  el('take-name').textContent=el('take-notes').textContent='';
  drawPlan();
}
el('sound-pick').onchange=()=>{if(heavy && SOUNDS[el('sound-pick').value]){startSound(el('sound-pick').value);replan()}};
// Default prompts: each writes a full request into the box and switches to the nearest starting
// sound, so it can be heard at once. Producing it with AI stays its own, paid click.
const prompts=[...document.querySelectorAll('.ideas button')];
const markPrompt=()=>{for(const b of prompts)b.setAttribute('aria-pressed',String(el('ask').value.trim()===b.dataset.prompt))};
for(const button of prompts)button.onclick=()=>{
  el('ask').value=button.dataset.prompt;
  markPrompt();
  if(heavy){startSound(button.dataset.sound);replan()}
  else el('sound-pick').value=lastSound=button.dataset.sound;
};
el('ask').addEventListener('input',markPrompt);
// Gain, the channel and the fuzz decide whether the rhythm plays full chords or power chords,
// so they arrange the parts again; the other knobs only change the sound.
for(const id of ['gain','cleanChannel','fuzz']){el(id).oninput=showKnobs;el(id).onchange=()=>{showKnobs();replan()}}
for(const id of ['bass','mid','treble','presence','boost','tight','chorusRig','speed','delay','reverb','rhythm','lead','bassLevel','drumLevel']){
  const control=el(id);
  control.oninput=showKnobs;
  control.onchange=()=>{
    showKnobs();
    const resume=playing.length || el('play').textContent==='Preparing…';
    stop();revision++;guitar=null;
    if(resume)play();
  };
}
for(const id of ['vibrato','slides','bends']){el(id).oninput=showKnobs;el(id).onchange=replan}
for(const id of ['tuning','part'])el(id).onchange=replan;
el('auto').onclick=()=>{startSound(chosenSound());replan()};
// The AI producer: one paid request returns an amp setting and a part for every section.
let producer;
async function checkProducer(){
  try{
    if(location.protocol==='file:')throw Error();
    const response=await fetch('/api/producer',{cache:'no-store'});
    if(!response.ok)throw Error();
    producer=await response.json();
    el('invite-row').hidden=!producer.invite;
    el('ai-state').textContent=producer.enabled?'Ready · '+producer.model:'Set OPENAI_API_KEY in .env (and invite codes on a hosted copy), then restart the server.';
  }catch{
    producer=null;
    el('ai-state').textContent='The AI producer needs the Formant server: run npm run dev.';
  }
  el('produce').disabled=!producer?.enabled;
}
checkProducer();
el('produce').onclick=async()=>{
  const piece=heavy;
  el('produce').disabled=true;
  el('ai-state').textContent='Producing your cover…';
  try{
    const headers={'Content-Type':'application/json'};
    if(!el('invite-row').hidden)headers['X-Formant-Invite']=el('invite').value.trim();
    const key=estimateKey(piece.chords.map(c=>c.name).join(' '));
    const response=await fetch('/api/producer',{method:'POST',headers,body:JSON.stringify({
      prompt:el('ask').value.trim(),title:el('title').textContent.slice(0,120),key,
      bpm:Math.max(30,Math.min(300,bpm)),duration:Math.min(300,original.duration),tuning:el('tuning').value,
      sections:describe(piece),confirmed:true
    })});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(result.error||'The producer could not finish.');
    if(piece!==heavy)return;
    plan=normalizePlan(result.sections,autoPlan(heavy,chosenSound()));
    setRig(result.rig,result.feel,result.levels,result.tuning);
    el('sound-pick').value='custom';
    el('take-name').textContent=result.name;
    el('take-notes').textContent=result.notes;
    el('style').value='Heavy';
    drawPlan();replan();
    el('ai-state').textContent='Applied · change anything below and press play';
  }catch(e){el('ai-state').textContent=e.message}
  finally{el('produce').disabled=!producer?.enabled}
};
for(const id of ['voice','chorus','room']){
  const control=el(id);
  control.oninput=()=>{
    el('depth').textContent=el('chorus').value+'%';
    el('space').textContent=el('room').value+'%';
  };
  control.onchange=()=>{
    const resume=playing.length || el('play').textContent==='Preparing…';
    stop();revision++;guitar=null;
    if(resume)play();
  };
}
// The uploaded video plays muted beside the audio. It is nudged back whenever it drifts, and
// shows the right frame when paused or seeking. Without a picture the piano roll stands in.
function showFilm(file){
  const film=el('film');
  if(film.src)URL.revokeObjectURL(film.src);
  film.removeAttribute('src');
  const video=file && (file.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(file.name));
  const fallback=()=>{film.hidden=true;el('piano-roll').hidden=false;el('roll-key').hidden=false};
  fallback();
  if(!video)return;
  film.onloadeddata=()=>{if(!film.videoWidth)return fallback();film.hidden=false;el('piano-roll').hidden=true;el('roll-key').hidden=true;film.currentTime=+el('seek').value||0};
  film.onerror=fallback;
  film.src=URL.createObjectURL(file);
}
function follow(t){
  const film=el('film');
  if(film.hidden || !film.src)return;
  const gap=Math.abs(film.currentTime-t);
  if(film.paused?gap>.04:gap>.2)film.currentTime=t;
}
let request=0,frame;
function stop(){
  request++;
  el('film').pause();
  cancelAnimationFrame(frame);
  for(const src of playing)src.stop();
  playing=[];el('play').textContent='Play';
}
async function play(){
  const id=++request;
  el('play').textContent='Preparing…';
  try{
    await ctx.resume();
    const mix=el('mix').value;
    const buffers=mix==='Original'?[original]:mix==='Both'?[original,await renderGuitar()]:[await renderGuitar()];
    if(id!==request)return;
    const offset=+el('seek').value>=original.duration-.01?0:+el('seek').value;
    const at=ctx.currentTime+.04;
    started=at-offset;
    for(const buffer of buffers){
      const src=ctx.createBufferSource(),gain=ctx.createGain();
      src.buffer=buffer;gain.gain.value=buffers.length===2?.55:1;
      src.connect(gain).connect(output(ctx));src.start(at,offset);playing.push(src);
    }
    const film=el('film');
    if(!film.hidden && film.src){film.currentTime=offset;film.play().catch(()=>{})}
    el('play').textContent='Pause';
    function update(){
      const t=Math.max(offset,ctx.currentTime-started);
      if(t>=original.duration){stop();display(0);return}
      display(t);frame=requestAnimationFrame(update);
    }
    update();
  }catch{stop();status('Could not start playback. Try a shorter recording.')}
}
function jump(t){
  const resume=playing.length;
  stop();display(t);
  if(resume) play();
}
el('play').onclick=()=>el('play').textContent==='Play'?play():stop();
addEventListener('resize',()=>{if(original)rolls.draw(+el('seek').value)});
el('seek').oninput=()=>jump(+el('seek').value);
el('mix').onchange=()=>jump(+el('seek').value);
for(const id of ['style','reach','capo']) el(id).onchange=replan;
el('demo').onclick=()=>load();
el('pick').onclick=()=>el('file').click();
el('file').onchange=e=>{const file=e.target.files[0];if(file)load(file);e.target.value=''};
el('drop').ondragover=e=>{e.preventDefault();el('drop').classList.add('over')};
el('drop').ondragleave=()=>el('drop').classList.remove('over');
el('drop').ondrop=e=>{e.preventDefault();el('drop').ondragleave();if(e.dataTransfer.files.length)load(e.dataTransfer.files[0])};
function save(data,ext,type){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([data],{type}));
  a.download=el('title').textContent+'-guitar.'+ext;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
el('tab').onclick=()=>{
  const heavyTab=el('style').value==='Heavy';
  let text=el('title').textContent+' · '+el('style').value+(heavyTab?' · '+el('tuning').value+' · '+el('part').value:'')+' · capo '+el('capo').value+' · '+bpm+' BPM\n';
  for(let i=0;i<groups.length;i+=16){
    const block=groups.slice(i,i+16).map(lines);
    text+='\n'+groups[i][0].time.toFixed(2)+' s\n';
    names(strings()).forEach((s,j)=>text+=s.padEnd(2)+'|'+block.map(row=>row[j]).join('')+'|\n');
  }
  save(text,'txt','text/plain');
};
el('midi').onclick=()=>save(midi(groups,bpm),'mid','audio/midi');
el('wav').onclick=async()=>{
  const version=revision;
  try{const buffer=await renderGuitar();if(version===revision)save(wav(buffer),'wav','audio/wav')}
  catch{status('Export failed. Try a shorter clip.')}
};
el('identify').onclick=async()=>{
  const ref=original;
  el('identify').disabled=true;
  el('match').textContent='Looking up…';
  try{
    const start=Math.floor(+el('seek').value*rate);
    const part=ref.getChannelData(0).subarray(start,start+rate*10);
    if(part.length<rate)throw Error('Move earlier in the recording.');
    if(!['localhost','127.0.0.1'].includes(location.hostname))throw Error('Song lookup requires the local development server.');
    const response=await fetch('/api/identify',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav({length:part.length,sampleRate:rate,getChannelData:()=>part})});
    const message=await response.text();
    if(ref!==original)return;
    if(!response.ok)throw Error(message.slice(0,130));
    el('title').textContent=message;el('match').textContent='Possible match';
  }catch(e){if(ref===original)el('match').textContent=e.message}
  finally{el('identify').disabled=false}
};
