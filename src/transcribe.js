import {electricMix,cleanSamples,smoothPart} from './electric.js';
import {parseProgression} from './band.js';
import {timing,harmony,wav} from './session-engine.js';
import {BandPlayer} from './band-audio.js';
import {extractAAC} from './movie.js';
import {spectral,neural,arrange,modes,midi,suggestCapo,rhythm} from './transcription.js';

const el=id=>document.getElementById(id);
const status=text=>el('status').textContent=text;
let rhythmNotes,ctx,original,notes,bpm,groups,guitar,started,current=-1,playing=[],busy=false,revision=0;
const rate=22050;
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
function rebuild(){
  stop();guitar=null;current=-1;revision++;
  const style=el('style').value;
  el('sound').textContent=el('voice').value==='Clean samples'?'Clean electric samples load on playback. Local pickup works offline.':'Local electric pickup';
  el('tone').textContent='Mustang starting point · '+({Smooth:'Twin Clean, gain 3, chorus rate 2, depth 5, reverb 2',Melody:'Deluxe Clean, gain 4, light delay',Rhythm:'Twin Clean, gain 3, spring reverb 2',Fingerstyle:'Princeton, gain 3, light compression',Faithful:'Twin Clean, gain 2, reverb 2'})[style];
  groups=arrange(style==='Smooth'?smoothPart(notes):style==='Rhythm'?rhythmNotes:notes,style,+el('capo').value,el('reach').value==='Easy');
  el('editor').hidden=!groups.length;
  if(!groups.length) throw Error('No playable notes found.');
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
  el('info').textContent=groups.flat().length+' notes · Standard tuning · Frets relative to capo. Tap a column to seek. Spacing shows attacks, playback follows recorded time.';
  display(+el('seek').value);
}
function display(t){
  el('clock').textContent=stamp(t)+' / '+stamp(original.duration);
  el('seek').value=t;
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
let request=0,frame;
function stop(){
  request++;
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
      src.connect(gain).connect(ctx.destination);src.start(at,offset);playing.push(src);
    }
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
el('seek').oninput=()=>jump(+el('seek').value);
el('mix').onchange=()=>jump(+el('seek').value);
for(const id of ['style','reach','capo']) el(id).onchange=rebuild;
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
  let text=el('title').textContent+' · '+el('style').value+' · capo '+el('capo').value+' · '+bpm+' BPM\n';
  for(let i=0;i<groups.length;i+=16){
    const block=groups.slice(i,i+16).map(lines);
    text+='\n'+groups[i][0].time.toFixed(2)+' s\n';
    [...'eBGDAE'].forEach((s,j)=>text+=s+'|'+block.map(row=>row[j]).join('')+'|\n');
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
