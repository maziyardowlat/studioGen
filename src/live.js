import {separateSong,stemLevels} from './live-separation.js';
import {readRecording,recordingFrame} from './live-recording.js';
import {beatMap} from './session-engine.js';
import {beat,sections,cues,tracks,renderSong} from './live-song.js';
import {layers,stage} from './live-stage.js';

const $=id=>document.getElementById(id);
const draw=stage(document.querySelector('canvas'));
const set=(el,str)=>{if(el.textContent!==str)el.textContent=str};
const toggle=(el,on)=>el.setAttribute('aria-pressed',on);
const enabled=layers.map(()=>true);
let song=null,duration=48,loadId=0;
let sources=[],separation,solo=false;
let ctx,buffer,rendering,master,volumes,origin,frame,position=0,playing=false;
let quiet=matchMedia('(prefers-reduced-motion: reduce)').matches, muted=false;
toggle($('motion'),quiet);
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const players=layers.map(([name,color,path],i)=>{
  const b=document.createElement('button');
  b.hidden=i>=4;
  b.style.setProperty('--ink',color);
  b.innerHTML='<svg viewBox="0 0 28 26" aria-hidden="true"><path d="'+path+'"/></svg>'+name;
  b.title='Toggle '+name.toLowerCase()+' sound and visuals';
  toggle(b,true);
  b.onclick=()=>{
    if(solo)players.forEach((_,j)=>activate(j,j===i));
    else activate(i,!enabled[i]);
    update();
  };
  $('players').append(b);return b;
});
function activate(i,on){
  enabled[i]=on;
  toggle(players[i],on);
  if(volumes)volumes[i].gain.setTargetAtTime(+on,ctx.currentTime,.012);
}
const chapters=sections.map((name,i)=>{
  const b=document.createElement('button');
  b.innerHTML='<span>'+stamp(i*16*beat)+'</span>'+name;
  b.onclick=()=>jump(i*16*beat,true);
  document.querySelector('nav').append(b);return b;
});

function demoFrame(intro){
  const p=position/beat, k=Math.floor(p), barBeat=k%4;
  const section=Math.min(4,Math.floor(p/16));
  const [at,kind,title]=cues.findLast(([t])=>p>=t);
  let message=title;
  if(at===28)message=String(32-k);
  if(at===32)message=barBeat<2?'Sway left':'Sway right';
  if(at===16 && barBeat%2===0)message='Ready';
  const echo=at>=48 && at<64;
  if(echo&&barBeat===2)message='Rest';
  if(echo&&at%8===0&&barBeat!==2)message='Hit!';
  const hits=[0,1,2,3].filter(i=>echo?i!==2:at===16?i%2===1:at===64);
  const levels=tracks.map((notes,i)=>{
    const note=notes.findLast(n=>p>=n.at);
    const age=note?p-note.at:Infinity;
    const active=note&&age<note.len;
    players[i].classList.toggle('active',!!active&&enabled[i]&&!intro);
    if(!enabled[i])return -1;
    if(intro)return .72;
    if(!note||age>note.len+.25)return -1;
    return Math.exp(-age*3)*note.amp;
  });
  // During the silent response, keep a visual pulse for the audience.
  if(echo && at%8===4 && enabled[3] && barBeat!==2)levels[3]=Math.exp(-(p-k)*3);
  return {phase:p,levels,count:barBeat,kind,title:message,hits,show:true,section};
}

function update(){
  cancelAnimationFrame(frame);
  if(playing)position=Math.min(duration,Math.max(0,ctx.currentTime-origin));
  if(position>=duration){playing=false;$('film').pause()}
  const intro=!playing&&(position===0||position===duration);
  const view=song?recordingFrame(song,position,$('pattern').value,enabled):demoFrame(intro);
  const {phase,levels,count,kind,title,hits,show,section}=view;
  const label=song?.split?'Instruments':song?'Recording':sections[section];
  set($('part'),intro?'Formant Live':label+(show?' · Bar '+(1+Math.floor(phase/4)):''));
  set($('kind'),intro?(song?'Your recording':'Four instruments · 48 seconds'):kind);
  set($('cue'),intro?(song?song.name:'Afterglow'):title);
  $('start').hidden=!intro;$('beats').hidden=intro||!show;
  set($('start'),(position===duration?'↻  Replay ':'▶  Play ')+(song?'recording':'demo'));
  [...$('beats').children].forEach((el,i)=>{
    el.classList.toggle('on',i===count);
    el.classList.toggle('hit',hits.includes(i));
  });
  if(song){
    levels.forEach((level,i)=>{
      players[i].classList.toggle('active',enabled[i]&&!intro&&level>.38);
      if(!enabled[i])levels[i]=-1;
      else if(intro)levels[i]=.72;
    });
    const film=$('film');
    if(playing&&!film.hidden&&film.readyState>=2&&Math.abs(film.currentTime-position)>.15)film.currentTime=position;
  }else chapters.forEach((b,i)=>b.setAttribute('aria-current',i===section));
  set($('play'),playing?'Ⅱ':'▶');$('play').ariaLabel=playing?'Pause':'Play';
  set($('clock'),stamp(position));
  $('seek').value=position;$('seek').style.setProperty('--pos',position/duration*100+'%');
  draw(phase,levels,quiet);
  if(playing)frame=requestAnimationFrame(update);
}

function playFrom(t){
  const audio=song?.split?song.stems:[song?song.audio:buffer];
  const start=ctx.currentTime;
  sources=audio.map((part,i)=>{
    const src=ctx.createBufferSource();
    src.buffer=part;
    if(song)src.connect(song.split?volumes[i]:master);
    else{
      const split=ctx.createChannelSplitter(4);
      src.connect(split);
      volumes.slice(0,4).forEach((v,j)=>split.connect(v,j));
    }
    src.start(start,t);
    return src;
  });
  origin=start-t;playing=true;update();
}
let request=0;
async function jump(t,resume){
  const action=++request;
  sources.forEach(src=>src.stop());sources=[];playing=false;position=t;update();
  const film=$('film');
  if(!film.hidden){
    film.currentTime=t;
    if(resume&&t<duration)film.play().catch(()=>{});
    else film.pause();
  }
  if(!resume||t===duration)return;
  try{
    if(!ctx){
      ctx=new AudioContext();
      master=ctx.createGain();master.connect(ctx.destination);
      master.gain.value=muted?0:.85;
      volumes=enabled.map(on=>{
        const v=ctx.createGain();v.gain.value=+on;v.connect(master);return v;
      });
    }
    await ctx.resume();
    if(!song&&!buffer){
      set($('start'),'Preparing…');
      rendering ??= renderSong();
      buffer=await rendering;
    }
    if(request===action)playFrom(t);
  }catch(error){
    rendering=null;console.error(error);set($('cue'),'Audio unavailable');set($('start'),'Try again');
  }
}
function transport(){jump(position===duration?0:position,!playing)}
$('play').onclick=$('start').onclick=transport;
$('restart').onclick=()=>jump(0,playing);
$('seek').oninput=e=>jump(Number(e.target.value),playing);
$('sound').onclick=()=>{
  muted=!muted;toggle($('sound'),muted);
  set($('sound'),muted?'Unmute':'Mute');
  if(master)master.gain.setTargetAtTime(muted?0:.85,ctx.currentTime,.01);
};
$('motion').onclick=()=>{quiet=!quiet;toggle($('motion'),quiet);update()};
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
$('full').hidden=!document.fullscreenEnabled;
document.onfullscreenchange=()=>{$('full').title=$('full').ariaLabel=document.fullscreenElement?'Exit fullscreen':'Fullscreen'};
window.addEventListener('resize',update);
window.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!e.repeat&&!e.target.matches('button,input,select')){e.preventDefault();transport()}
});
update();

function notice(text){
  $('notice').hidden=!text;set($('notice'),text);
}
function tempo(){
  const value=song.manual||song.analysis.bpm;
  $('bpm').value=value;
  const unsure=!song.manual&&song.analysis.uncertain;
  set($('tempo'),unsure?'Beat uncertain':(song.manual?'':'≈ ')+value+' BPM · 4/4');
  notice(unsure?'No clear beat. Auto mix shows levels only. Set BPM to add cues.':'');
  update();
}
const mixLabels=['Mids','Bass','Highs','Hits'];
const stemLabels=['Piano','Bass','Guitar','Drums','Vocals','Other'];
function setupLayers(){
  solo=false;toggle($('solo'),false);
  const split=!!song?.split;
  $('solo').hidden=$('restore').hidden=!split;
  $('players').classList.toggle('six',split);
  $('players').ariaLabel=song&&!split?'Toggle visual layers only':'Toggle instrument sound and visuals';
  if(song)song.labels=split?stemLabels:mixLabels;
  players.forEach((b,i)=>{
    activate(i,true);
    b.hidden=!split&&i>=4;
    const label=song?song.labels[i]:layers[i][0];
    if(!b.hidden){
      b.lastChild.textContent=label;
      b.title='Toggle '+label.toLowerCase()+(song&&!split?' visuals':' sound and visuals');
    }
  });
}
function switchMix(split){
  const resume=playing;
  song.split=split;
  song.bands=split?song.stemBands:song.originalBands;
  setupLayers();
  set($('separate'),split?'Original mix':'Show instruments');
  set($('progress'),split?'Toggle sound and visuals. Turn on Solo to hear one part.':'Six tracks ready');
  set(document.querySelector('.title small'),split?'Six tracks':'Your mix');
  jump(position,resume);
}
$('solo').onclick=()=>{
  solo=!solo;toggle($('solo'),solo);
  if(!solo)players.forEach((_,i)=>activate(i,true));
  update();
};
$('restore').onclick=()=>{
  solo=false;toggle($('solo'),false);
  players.forEach((_,i)=>activate(i,true));update();
};
const modelHint='Demucs · 136 MB model · Runs locally. Allow several minutes on desktop.';
$('separate').onclick=async()=>{
  if(separation){separation.abort();return}
  if(song.stems){switchMix(!song.split);return}
  const task=separation=new AbortController();
  set($('separate'),'Cancel');
  set($('progress'),'Loading instrument model…');
  try{
    const tracks=await separateSong(song.audio,task.signal,text=>set($('progress'),text));
    if(task!==separation)return;
    song.stemBands=stemLevels(tracks);
    song.stems=tracks;song.originalBands=song.bands;
    switchMix(true);
  }catch(error){
    if(task!==separation)return;
    set($('separate'),'Separate instruments');
    if(task.signal.aborted)set($('progress'),modelHint);
    else{
      console.error(error);
      set($('progress'),'Separation failed. Check your connection or try a shorter clip on desktop. Your mix is still available.');
    }
  }finally{if(task===separation)separation=null}
};
function selectSong(next,file){
  separation?.abort();separation=null;
  $('separation').hidden=!next;
  set($('separate'),'Separate instruments');set($('progress'),modelHint);
  jump(0,false);
  song=next;duration=song?song.audio.duration:48;
  const film=$('film');
  if(film.src){film.pause();URL.revokeObjectURL(film.src);film.removeAttribute('src');film.load()}
  const video=file&&(file.type.startsWith('video/')||/\.(mp4|mov|m4v|webm)$/i.test(file.name));
  film.hidden=$('video').hidden=!video;
  if(video){
    film.src=URL.createObjectURL(file);set($('video'),'Hide video');
    film.onerror=()=>{film.hidden=$('video').hidden=true;notice('Video unavailable. Playing the audio track only.')};
  }
  $('seek').max=duration;set($('duration'),stamp(duration));
  const name=song?song.name:'Afterglow';
  document.title='Formant Live · '+name;
  set(document.querySelector('.title strong'),name);
  set(document.querySelector('.title small'),song?'Your mix':'Original demo');
  document.querySelector('nav').hidden=!!song;
  $('settings').hidden=!song;
  $('pattern').value='auto';
  setupLayers();
  notice('');
  if(song)tempo();
  else{set($('tempo'),'100 BPM · 4/4');update()}
}
async function loadRecording(file){
  if(!file)return;
  const id=++loadId;
  separation?.abort();
  jump(position,false);
  notice('Finding beats and sound levels on this device…');
  try{
    const result=await readRecording(file);
    if(id===loadId)selectSong(result,file);
  }catch(error){if(id===loadId)notice(error.message)}
}
$('upload').onclick=()=>$('file').click();
$('file').onchange=e=>{loadRecording(e.target.files[0]);e.target.value=''};
window.addEventListener('dragover',e=>{e.preventDefault();$('scene').classList.add('over')});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('scene').classList.remove('over')});
window.addEventListener('drop',e=>{
  e.preventDefault();$('scene').classList.remove('over');loadRecording(e.dataTransfer.files[0]);
});
$('demo').onclick=()=>{loadId++;selectSong(null)};
$('pattern').onchange=update;
$('video').onclick=()=>{
  const film=$('film');film.hidden=!film.hidden;
  if(film.hidden)film.pause();
  else{film.currentTime=position;if(playing)film.play().catch(()=>{})}
  set($('video'),film.hidden?'Show video':'Hide video');
};
$('bpm').onchange=e=>{
  song.manual=e.target.validity.valid?Number(e.target.value):0;
  song.beats=beatMap(song.analysis,song.manual||song.analysis.bpm,song.analysis.start,duration,!song.manual);
  tempo();
};
$('detect').onclick=()=>{$('bpm').value='';$('bpm').onchange({target:$('bpm')})};
if(location.hash==='#recording'&&window.opener){
  const receive=e=>{
    if(e.source!==window.opener||e.origin!==location.origin||!(e.data?.recording instanceof File))return;
    window.removeEventListener('message',receive);
    history.replaceState(null,'',location.pathname);
    loadRecording(e.data.recording);
  };
  window.addEventListener('message',receive);
  window.opener.postMessage('formant-ready',location.origin);
}
