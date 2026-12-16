import {midiHz,noteLabel} from './band.js';
import {position} from './tab.js';
import {MODELS,runModel} from './note-models.js';

// The notes an AI model hears in data (mono, 22,050 samples a second): model is 'basic' (Basic
// Pitch, any instrument) or 'piano' (Onsets and Frames). It runs in a worker started for this
// recording and ended after it, or on the page where no worker can start. signal stops it.
export async function neural(data,progress=()=>{},{model='basic',signal}={}) {
  const rate=MODELS[model]?.rate;
  if(!rate)throw Error('Unknown model '+model);
  const audio=rate===22050?data:await resample(data,22050,rate);
  let notes;
  try{notes=await hearInWorker(model,audio,progress,signal)}
  catch(e){
    if(!e.noWorker)throw e;
    notes=await runModel(model,audio,progress);
  }
  notes=notes.filter(n=>Number.isFinite(n.level+n.time+n.pitch+n.duration) && n.time>=0 && n.time<data.length/22050);
  return model==='piano' && notes.length?recoverPianoAttacks(data,notes):notes;
}
function hearInWorker(model,audio,progress,signal){
  return new Promise((resolve,reject)=>{
    const unavailable=()=>reject(Object.assign(Error('No worker'),{noWorker:true}));
    if(location.protocol==='file:')return unavailable();
    let worker;
    try{worker=new Worker(new URL('./transcriber-worker.js',import.meta.url),{type:'module'})}
    catch{return unavailable()}
    let heard=false;
    const end=()=>{worker.terminate();signal?.removeEventListener('abort',abort)};
    const abort=()=>{end();reject(signal.reason??Error('Stopped'))};
    if(signal?.aborted)return abort();
    signal?.addEventListener('abort',abort);
    worker.onmessage=({data})=>{
      heard=true;
      if(data.progress!==undefined){progress(data.progress);return}
      end();
      data.error?reject(Error(data.error)):resolve(data.notes);
    };
    // A worker that fails before it says anything could not load: the page runs the model.
    worker.onerror=e=>{e.preventDefault?.();end();heard?reject(Error(e.message||'Transcription failed')):unavailable()};
    // Copied, not moved: for Basic Pitch this is the page's own recording.
    worker.postMessage({model,audio});
  });
}
async function resample(data,from,to){
  const context=new OfflineAudioContext(1,Math.ceil(data.length*to/from),to);
  const buffer=context.createBuffer(1,data.length,from);
  buffer.copyToChannel(data,0);
  const source=context.createBufferSource();
  source.buffer=buffer;source.connect(context.destination);source.start();
  return (await context.startRendering()).getChannelData(0);
}

// Offline fallback. Compare local spectral peaks on a semitone grid,
// suppress weak overtones and require consecutive frames for each attack.
export function spectral(data) {
  const rate=22050/4,hop=220,size=1024;
  const coeff=Array.from({length:62},(_,i)=>2*Math.cos(2*Math.PI*midiHz(i+33)/rate));
  const win=Float32Array.from({length:size},(_,i)=>Math.sin(Math.PI*i/size)**2);
  const frame=new Float32Array(size),active=new Map(),notes=[];
  let peak=0;
  for(const x of data) peak=Math.max(peak,Math.abs(x));
  for(let center=0;center<data.length/4;center+=hop){
    for(let j=0;j<size;j++){
      const k=4*(center+j-size/2);
      frame[j]=win[j]*((data[k]+data[k+1]+data[k+2]+data[k+3])||0)/4;
    }
    const power=coeff.map(c=>{
      let a=0,b=0;
      for(let j=0;j<size;j++){const next=frame[j]+c*a-b;b=a;a=next}
      return Math.sqrt(Math.max(0,a*a+b*b-c*a*b));
    });
    const max=Math.max(...power),time=center/rate,seen=new Set();
    for(let i=1;i<power.length-1;i++){
      const p=power[i];
      if(p<=Math.max(peak*3,max*.2,power[i-1],power[i+1])) continue;
      if([12,19,24,28,31].some(d=>power[i-d]>p*1.6)) continue;
      seen.add(i);
      let note=active.get(i);
      if(!note || (p>note.last*2.2 && note.duration>.13)){
        note={time,pitch:i+33,duration:0,level:0};
        notes.push(note);active.set(i,note);
      }
      note.duration=time-note.time+hop/rate;
      note.last=p;
      note.level=Math.max(note.level,p/max);
    }
    for(const key of active.keys()) if(!seen.has(key)) active.delete(key);
  }
  return notes.filter(n=>n.duration>=.11);
}

// Cross-check the piano model against the recording. Spectral peaks alone can be overtones
// or ringing strings, so require a fresh rise at a pitch the model already heard nearby.
export function recoverPianoAttacks(data,notes){
  const recovered=[];
  const sorted=notes.map(n=>({...n})).sort((a,b)=>a.time-b.time);
  const byPitch=new Map();
  for(const n of sorted){
    if(!byPitch.has(n.pitch))byPitch.set(n.pitch,[]);
    byPitch.get(n.pitch).push(n);
  }
  for(const n of spectral(data)){
    if(n.pitch<67 || n.level<.85 || n.duration<.115)continue;
    const same=byPitch.get(n.pitch)??[];
    if(!same.some(m=>Math.abs(m.time-n.time)<4) || same.some(m=>Math.abs(m.time-n.time)<.2))continue;
    // Leave an existing treble attack in charge of its event. A nearby higher attack
    // also makes the candidate more likely to be an inner voice.
    if(sorted.some(m=>m.pitch>=67 && m.duration>=.16 && Math.abs(m.time-n.time)<.115))continue;
    if(sorted.some(m=>m.pitch>n.pitch && m.duration>=.12 && m.level>=.55 && Math.abs(n.time-m.time)<.24))continue;
    const rise=[-.045,-.025,-.005,.015,.035].some(offset=>{
      const time=n.time+offset;
      return pitchEnergy(data,n.pitch,time)>2.2*Math.max(.2,pitchEnergy(data,n.pitch,time-.055));
    });
    if(!rise)continue;
    const previous=[...same].reverse().find(m=>m.time<n.time && m.time+m.duration>n.time);
    const duration=previous?Math.max(n.duration,previous.time+previous.duration-n.time):n.duration;
    const level=Math.max(.55,previous?.level??0);
    if(previous)previous.duration=n.time-previous.time;
    recovered.push({time:n.time,pitch:n.pitch,duration,level,recovered:true,...(previous?{reattack:true}:{})});
  }
  return [...sorted,...recovered].sort((a,b)=>a.time-b.time);
}

function pitchEnergy(data,pitch,time){
  const rate=22050,size=1024,start=Math.round(time*rate),freq=2*Math.PI*midiHz(pitch)/rate;
  let real=0,imaginary=0;
  for(let i=0;i<size;i++){
    const sample=(data[start+i]??0)*Math.sin(Math.PI*i/size)**2;
    real+=sample*Math.cos(i*freq);
    imaginary+=sample*Math.sin(i*freq);
  }
  return Math.hypot(real,imaginary);
}

export function modes(notes){
  const weights=Array(12).fill(0);
  for(const n of notes) weights[n.pitch%12]+=Math.min(n.duration,1)*n.level;
  const total=weights.reduce((a,b)=>a+b,0);
  if(!total || weights.filter(w=>w>total*.025).length<4) return 'Too few distinct notes';
  const names=['Ionian (major)','Dorian','Phrygian','Lydian','Mixolydian','Aeolian (minor)','Locrian'];
  const scale=[0,2,4,5,7,9,11],scores=[];
  for(let key=0;key<12;key++) scale.forEach((offset,i)=>{
    const root=(key+offset)%12;
    const fit=scale.reduce((sum,d)=>sum+weights[(key+d)%12],0)/total;
    const score=fit+.42*weights[root]/total+(notes.at(-1).pitch%12===root?.045:0);
    scores.push({score,name:noteLabel(root)+' '+names[i]});
  });
  scores.sort((a,b)=>b.score-a.score);
  return scores[0].name+(scores[0].score-scores[1].score<.04?' or '+scores[1].name:'');
}

export const tuning=[40,45,50,55,59,64];
// Ways into a note that need the string the note before was played on.
const LINKED=new Set(['legato','slide','bend']);
export function arrange(notes,style,capo,easy,strings=tuning){
  const groups=[];
  for(const n of [...notes].sort((a,b)=>a.time-b.time)){
    if(!groups.length || n.time-groups.at(-1)[0].time>.048) groups.push([]);
    groups.at(-1).push(n);
  }
  let hand=2,last=null;
  const result=[];
  const top=Math.min(20-capo,easy?5:15);
  for(const group of groups){
    const sorted=group.sort((a,b)=>b.pitch-a.pitch);
    const targets=style==='Melody'?[sorted[0]]:style==='Fingerstyle'?[...new Set([sorted[0],sorted.at(-1),...sorted.slice(1)])].slice(0,3):sorted.slice(0,6);
    // A hammer-on, pull-off, slide or bend stays on the string of the note before it, the same
    // interval away. Where it cannot (out of reach, or a slide or bend that would need an open
    // string to move), the note is picked.
    const single=targets.length===1 && group.length===1,attack=targets[0]?.attack;
    if(single && LINKED.has(attack) && last){
      const pitch=targets[0].pitch+last.shift,fret=pitch-strings[last.string]-capo;
      const moves=attack==='legato' || (last.fret>0 && (attack==='bend' || fret>0));
      if(fret>=0 && fret<=top && moves){
        result.push([{...targets[0],pitch,fret,string:last.string}]);
        if(attack==='slide')hand=fret;
        last={...last,fret};
        continue;
      }
    }
    // Beam search over alternative fingerings. Preserve the top voice first.
    let paths=[{cost:0,items:[],frets:[]}];
    for(const note of targets){
      const next=[];
      for(const path of paths){
        if(path.items.length) next.push({...path,cost:path.cost+24});
        strings.forEach((base,string)=>{
          if(path.items.some(x=>x.string===string)) return;
          for(let pitch=note.pitch-48;pitch<=note.pitch+48;pitch+=12){
            const fret=pitch-base-capo;
            if(fret<0 || fret>Math.min(20-capo,easy?5:15)) continue;
            const frets=fret?[...path.frets,fret]:path.frets;
            if(frets.length>4 || Math.max(...frets)-Math.min(...frets)>(easy?2:4)) continue;
            // An open string cannot take vibrato, so a held, singing note is fretted where it can be.
            const cost=path.cost+Math.abs(pitch-note.pitch)*.9+(fret?Math.abs(hand-fret)*.65+fret*.18:note.vibrato>=.03?4:0);
            next.push({cost,frets,items:[...path.items,{...note,pitch,fret,string}]});
          }
        });
      }
      paths=next.sort((a,b)=>a.cost-b.cost).slice(0,36);
    }
    if(!paths.length){last=null;continue}
    const {items,frets}=paths[0];
    if(frets.length) hand=Math.min(...frets);
    last=single && items.length===1?{string:items[0].string,shift:items[0].pitch-targets[0].pitch,fret:items[0].fret}:null;
    result.push(items.map(n=>LINKED.has(n.attack)?{...n,attack:'pick'}:n));
  }
  // A string stops ringing at its next attack.
  const ends=Array(6).fill(Infinity);
  for(let i=result.length-1;i>=0;i--) for(const n of result[i]){
    n.duration=Math.min(n.duration,ends[n.string]-n.time);
    ends[n.string]=n.time;
  }
  return result;
}

// A MIDI file of the guitar part (program: the General MIDI instrument, 0-based). Given the bars
// from tab.js, it is written on them: a tempo for every pulse, so it still plays in time with the
// recording, and a time signature wherever a bar's length changes, so a sequencer or notation
// program shows the same bars as the tab. Given a tempo alone, it runs at that one tempo.
export function midi(groups,grid,program=25){
  const events=[];
  let tick,track;
  if(typeof grid==='number'){
    const ticks=480*grid/60,tempo=Math.round(60000000/grid);
    tick=t=>Math.round(t*ticks);
    track=[0,255,81,3,tempo>>16,tempo>>8,tempo,0,192,program];
  }else{
    const {times,bars,meter}=grid,per=1920/meter.unit;
    tick=t=>Math.max(0,Math.round(position(times,t)*per));
    track=[0,192,program];
    let previous;
    times.slice(0,-1).forEach((t,i)=>{
      const us=Math.min(16777215,Math.round((times[i+1]-t)*1e6*meter.unit/4));
      if(us!==previous)events.push([i*per,0,255,81,3,us>>16&255,us>>8&255,us&255]);
      previous=us;
    });
    const click=Math.round(24*meter.beat*4/meter.unit);
    let size;
    for(const bar of bars){
      const length=bar.to-bar.from;
      if(length===size)continue;
      size=length;
      const [count,unit]=length===meter.bar?meter.sig.split('/').map(Number):[length,meter.unit];
      events.push([bar.from*per,0,255,88,4,count,Math.log2(unit),click,8]);
    }
  }
  for(const n of groups.flat()){
    const t=tick(n.time);
    events.push([t,2,144,n.pitch,Math.max(1,Math.min(127,Math.round(n.level*110)))],
      [Math.max(t+1,tick(n.time+n.duration)),1,128,n.pitch,0]);
  }
  let last=0;
  for(const [time,,...message] of events.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
    let delta=time-last;
    const bytes=[delta&127];
    while(delta>>=7) bytes.unshift(128|(delta&127));
    track.push(...bytes,...message);last=time;
  }
  track.push(0,255,47,0);
  const l=track.length;
  return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,l>>24,l>>16,l>>8,l,...track]);
}

// Search for open strings that match frequently played pitches without
// forcing the low parts of the performance up an extra octave.
export function suggestCapo(notes){
  const scores=Array.from({length:10},(_,capo)=>notes.reduce((score,n)=>{
    const open=tuning.includes(n.pitch-capo);
    return score+n.level*((open?1:0)-(n.pitch>=40 && n.pitch<40+capo?.85:0)-capo*.012);
  },0));
  return scores.indexOf(Math.max(...scores));
}

export function rhythm(notes,chords,bpm,start){
  const beat=60/bpm;
  const attacks=new Map();
  for(const n of notes){
    const slot=Math.max(0,Math.round((n.time-start)/beat));
    if(!attacks.has(slot)||attacks.get(slot).level<n.level) attacks.set(slot,n);
  }
  const result=[];
  let last=-Infinity;
  for(const [slot,n] of attacks){
    if(n.time-last<beat*.48)continue;
    const chord=chords[Math.min(chords.length-1,Math.floor(slot/4))];
    if(!chord)continue;
    const root=45+(chord.root+3)%12;
    for(const [i,d] of chord.intervals.entries()){
      result.push({pitch:root+d,time:n.time+i*.009,duration:beat*.82,level:n.level});
    }
    last=n.time;
  }
  return result;
}
