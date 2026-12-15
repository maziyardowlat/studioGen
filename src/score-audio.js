// The score played back: exactly the notes written on the page, each for the value written. It
// is played as a pianist would read it: at the tempo marked, steadily, broadening only where the
// music asks (a rit., a fermata, the last bars into the final chord), not with every hesitation
// of the recording. To hear it against the recording, it can also follow the pianist's own beat.
// An acoustic grand from the FluidR3 General MIDI pianoBank plays it, a small synthesized piano
// without a network.
import {DIV,secondsAt} from './score.js';

// The clock a reading of the score keeps, as [seconds, quarters] pairs (like score.clock): the
// tempo marked, slowing by a fifth through a rit. until the a tempo after it, waiting under a
// fermata, and easing by a third over the bar before the final chord.
export function steadyClock(score){
  const spq=60/score.tempo.bpm/(score.tempo.dotted?1.5:1);
  const origin=score.measures[0]?.start??0,beatQ=score.meter.beatTicks/DIV;
  const at=(m,tick)=>(m.start+tick-origin)/DIV;
  const last=score.measures.at(-1),endQ=last?at(last,last.length):0;
  const ramps=[],holds=[];
  let lastOnset=0;
  score.measures.forEach((m,k)=>{
    for(const d of m.directions??[]){
      if(d.kind!=='words' || d.text!=='rit.')continue;
      const from=at(m,d.tick);
      const back=score.measures.slice(k,k+4).flatMap(later=>(later.directions??[])
        .filter(e=>e.kind==='words' && e.text==='a tempo').map(e=>at(later,e.tick)))
        .filter(q=>q>from && q<from+8*beatQ);
      ramps.push({from,to:back.length?Math.min(...back):from+2*beatQ,peak:1.2,stay:false});
    }
    for(const v of m.voices)for(const x of v.items){
      if(x.onset && x.notes)lastOnset=Math.max(lastOnset,at(m,x.tick));
      if(x.fermata && x.onset)holds.push({from:at(m,x.tick),to:at(m,x.tick+x.dur),factor:1.8});
    }
  });
  const barQ=(last?.length??4*DIV)/DIV;
  ramps.push({from:Math.max(0,lastOnset-Math.min(barQ,4*beatQ)),to:lastOnset,peak:1.35,stay:true});
  const factor=q=>{
    let f=1;
    for(const r of ramps){
      if(q>=r.from && q<r.to)f=Math.max(f,1+(r.peak-1)*(q-r.from)/(r.to-r.from||1));
      else if(r.stay && q>=r.to)f=Math.max(f,r.peak);
    }
    for(const h of holds)if(q>=h.from && q<h.to)f*=h.factor;
    return f;
  };
  const step=1/24,pairs=[[0,0]];
  let sec=0;
  for(let q=0;q<endQ+8;q+=step){sec+=factor(q+step/2)*spq*step;pairs.push([sec,q+step])}
  return pairs;
}

// What the score says to play, in seconds: each written note from its attack to the end of its
// last tied value, grace notes just before their main note, rolled chords spread upward. With
// steady, on steadyClock's reading; otherwise on the pianist's beat, to line up with the recording.
export function writtenNotes(score,{steady=false}={}){
  const notes=[];
  const clock=steady?{clock:steadyClock(score)}:score;
  const seconds=ticks=>secondsAt(clock,ticks/DIV);
  const origin=score.measures[0]?.start??0;
  for(const m of score.measures)for(const v of m.voices){
    v.items.forEach((x,i)=>{
      if(!x.onset || !x.notes)return;
      const start=m.start+x.tick-origin;
      x.notes.forEach((n,k)=>{
        // Follow the tie to the end of the note, across bar lines.
        let end=start+x.dur,mi=score.measures.indexOf(m),j=i,item=x,note=n,line=v,bar=m;
        while(note.tieStart){
          let next=line.items[j+1],into=bar;
          if(!next){
            const later=score.measures[++mi];
            const same=later?.voices.find(w=>w.staff===line.staff && w.voice===line.voice);
            if(!same)break;
            into=later;j=0;next=same.items[0];
            line=same;
          }else j++;
          const tied=next?.notes?.find(o=>o.midi===note.midi);
          if(!tied)break;
          item=next;note=tied;end=into.start+item.tick-origin+item.dur;
          bar=into;
        }
        const roll=x.arpeggiate?k*.03:0,t=seconds(start)+roll,hold=x.fermata && !steady?1.6:1;
        notes.push({time:t,pitch:n.midi,duration:Math.max(.08,(seconds(end)-seconds(start))*hold-roll),level:n.level??.6});
      });
      for(const g of x.graces??[])notes.push({time:Math.max(0,seconds(start)-.07),pitch:g.midi,duration:.07,level:(g.level??.5)*.8});
    });
  }
  return notes.sort((a,b)=>a.time-b.time);
}

let pianoBank;
// The FluidR3 acoustic grand, one recording per key, decoded at the rate given.
export async function pianoSamples(pitches,rate){
  pianoBank??=fetch('https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/acoustic_grand_piano-mp3.js',
    {signal:AbortSignal.timeout(15000),referrerPolicy:'no-referrer'}).then(async response=>{
      if(!response.ok)throw Error('Piano samples unavailable');
      const clips=new Map();
      for(const [,letter,acc,octave,data] of (await response.text()).matchAll(/["']([A-G])([b#]?)(\d)["']\s*:\s*["']data:audio\/(?:mp3|mpeg);base64,([^"']+)["']/g))
        clips.set(12*(Number(octave)+1)+[9,11,0,2,4,5,7][letter.charCodeAt(0)-65]+(acc==='b'?-1:acc?1:0),data);
      if(!clips.size)throw Error('Unknown soundfont');
      return clips;
    }).catch(e=>{pianoBank=null;throw e});
  const clips=await pianoBank,decoder=new OfflineAudioContext(1,1,rate),samples=new Map();
  await Promise.all([...new Set(pitches)].map(async pitch=>{
    if(!clips.has(pitch))return;
    const bytes=Uint8Array.from(atob(clips.get(pitch)),c=>c.charCodeAt(0));
    const data=(await decoder.decodeAudioData(bytes.buffer)).getChannelData(0);
    const start=Math.max(0,data.findIndex(x=>Math.abs(x)>.002)-8);
    samples.set(pitch,data.subarray(start));
  }));
  return samples;
}

// A small piano when the samples cannot load: a few partials, each dying away faster than the
// one below it, and a soft hammer at the start.
function synthNote(pitch,rate,seconds){
  const f=440*2**((pitch-69)/12),length=Math.ceil(seconds*rate),out=new Float32Array(length);
  const decay=1.2+Math.max(0,(76-pitch)/18);
  for(let h=1;h<=6;h++){
    const fh=f*h*Math.sqrt(1+.0004*h*h);
    if(fh>rate/2)break;
    const amp=.5/h**1.3,d=decay/h**.6;
    for(let i=0;i<length;i++){const t=i/rate;out[i]+=amp*Math.exp(-t/d)*Math.sin(2*Math.PI*fh*t)}
  }
  for(let i=0;i<Math.min(length,rate*.004);i++)out[i]*=i/(rate*.004);
  return out;
}

// The written notes as one channel of sound, seconds long. A note sounds for its written value
// and then fades over a fifth of a second, as a key let up with the dampers falling.
export function renderPiano(notes,seconds,rate,samples=new Map()){
  const out=new Float32Array(Math.ceil(seconds*rate));
  const synth=new Map();
  for(const n of notes){
    const start=Math.round(n.time*rate);
    if(start>=out.length)continue;
    const hold=Math.round(n.duration*rate),fade=Math.round(.2*rate);
    let source=samples.get(n.pitch);
    if(!source){
      const key=n.pitch;
      if(!synth.has(key))synth.set(key,synthNote(n.pitch,rate,4));
      source=synth.get(key);
    }
    const gain=.12+.5*n.level**1.5,stop=Math.min(source.length,hold+fade,out.length-start);
    for(let i=0;i<stop;i++)out[start+i]+=source[i]*gain*(i<hold?1:1-(i-hold)/fade);
  }
  let peak=0;
  for(const x of out)peak=Math.max(peak,Math.abs(x));
  if(peak>.95)for(let i=0;i<out.length;i++)out[i]*=.95/peak;
  return out;
}
