import {midiHz,noteLabel} from './band.js';

export async function neural(data,progress) {
  const {BasicPitch,outputToNotesPoly,noteFramesToTime}=await import('https://esm.sh/@spotify/basic-pitch@1.0.1?bundle');
  const model=new BasicPitch('https://cdn.jsdelivr.net/gh/spotify/basic-pitch-ts@main/model/model.json');
  const frames=[],onsets=[];
  await model.evaluateModel(data,(f,o)=>{frames.push(...f);onsets.push(...o)},progress);
  return noteFramesToTime(outputToNotesPoly(frames,onsets,.42,.28,7))
    .map(n=>({time:n.startTimeSeconds,pitch:n.pitchMidi,duration:n.durationSeconds,level:n.amplitude}))
    .filter(n=>Number.isFinite(n.level+n.time+n.pitch+n.duration) && n.time>=0 && n.time<data.length/22050);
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
export function arrange(notes,style,capo,easy,strings=tuning){
  const groups=[];
  for(const n of [...notes].sort((a,b)=>a.time-b.time)){
    if(!groups.length || n.time-groups.at(-1)[0].time>.048) groups.push([]);
    groups.at(-1).push(n);
  }
  let hand=2;
  const result=[];
  for(const group of groups){
    const sorted=group.sort((a,b)=>b.pitch-a.pitch);
    const targets=style==='Melody'?[sorted[0]]:style==='Fingerstyle'?[...new Set([sorted[0],sorted.at(-1),...sorted.slice(1)])].slice(0,3):sorted.slice(0,6);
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
            const cost=path.cost+Math.abs(pitch-note.pitch)*.9+(fret?Math.abs(hand-fret)*.65+fret*.18:0);
            next.push({cost,frets,items:[...path.items,{...note,pitch,fret,string}]});
          }
        });
      }
      paths=next.sort((a,b)=>a.cost-b.cost).slice(0,36);
    }
    if(!paths.length) continue;
    const {items,frets}=paths[0];
    if(frets.length) hand=Math.min(...frets);
    result.push(items);
  }
  // A string stops ringing at its next attack.
  const ends=Array(6).fill(Infinity);
  for(let i=result.length-1;i>=0;i--) for(const n of result[i]){
    n.duration=Math.min(n.duration,ends[n.string]-n.time);
    ends[n.string]=n.time;
  }
  return result;
}

export function midi(groups,bpm){
  const events=[],ticks=480*bpm/60;
  for(const n of groups.flat()){
    const t=Math.round(n.time*ticks);
    events.push([t,144,n.pitch,Math.max(1,Math.min(127,Math.round(n.level*110)))],
      [Math.max(t+1,Math.round((n.time+n.duration)*ticks)),128,n.pitch,0]);
  }
  const tempo=Math.round(60000000/bpm);
  const track=[0,255,81,3,tempo>>16,tempo>>8,tempo,0,192,25];
  let last=0;
  for(const [time,...message] of events.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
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
