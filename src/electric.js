import {midiHz} from './band.js';

// Keep the musical attacks, but don't re-pick every fragment of a ringing
// piano note. Favor a continuous upper line and quieter chord tones below it.
export function smoothPart(notes){
  const events=[],recent=new Map();
  let lead;
  for(const n of [...notes].sort((a,b)=>a.time-b.time)){
    if(n.duration<.105 || n.level<.14)continue;
    const last=recent.get(n.pitch);
    if(last && n.time-last.time<.235 && n.time<=last.time+last.duration+.09){
      last.duration=Math.max(last.duration,n.time+n.duration-last.time);
      continue;
    }
    const copy={...n};
    recent.set(n.pitch,copy);
    if(!events.length || n.time-events.at(-1)[0].time>.084) events.push([]);
    events.at(-1).push(copy);
  }
  const part=[];
  let previous=-1;
  for(const event of events){
    const score=n=>n.level+.38*Math.min(1,n.duration/.45)
      -(n.pitch<50?.36:0)-(n.pitch>81?.45:0)
      -.018*Math.abs(n.pitch-(lead??65))+.012*(n.pitch-60);
    event.sort((a,b)=>score(b)-score(a));
    const top=event[0];
    if(top.time-previous<.125 || (top.duration<.18 && top.level<.48))continue;
    if(lead && Math.abs(top.pitch-lead)>16 && top.duration<.21 && top.time-previous<.4)continue;
    const bass=event.filter(n=>n.pitch<top.pitch-2 && n.duration>=.17 && n.level>=top.level*.36)
      .sort((a,b)=>b.level-a.level)[0];
    lead=top.pitch;
    previous=top.time;
    while(top.pitch>79)top.pitch-=12;
    while(top.pitch<47)top.pitch+=12;
    part.push({...top,duration:Math.max(.44,Math.min(2.4,top.duration+.16)),level:.48+.45*top.level});
    if(bass){
      while(bass.pitch<40)bass.pitch+=12;
      if(bass.pitch<top.pitch-2)part.push({...bass,time:top.time,duration:Math.min(1.35,Math.max(.54,bass.duration)),level:.32+.21*bass.level});
    }
  }
  return part.length?part:notes;
}

// FluidR3 GM clean electric via Gleitz's MIDI.js soundfonts. Read only MP3
// data URIs from the bank, never execute its JavaScript.
let bank;
export async function cleanSamples(pitches){
  bank??=fetch('https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/electric_guitar_clean-mp3.js',
    {signal:AbortSignal.timeout(9000),referrerPolicy:'no-referrer'}).then(async response=>{
      if(!response.ok)throw Error('Sample bank unavailable');
      const text=await response.text(),clips=new Map();
      for(const [,letter,acc,octave,data] of text.matchAll(/["']([A-G])([b#]?)(\d)["']\s*:\s*["']data:audio\/(?:mp3|mpeg);base64,([^"']+)["']/g)){
        const key=12*(Number(octave)+1)+[9,11,0,2,4,5,7][letter.charCodeAt(0)-65]+(acc==='b'?-1:acc?1:0);
        clips.set(key,data);
      }
      if(!clips.size)throw Error('Unknown soundfont');
      return clips;
    }).catch(e=>{bank=null;throw e});
  const clips=await bank,decoder=new OfflineAudioContext(1,1,22050);
  const samples=new Map();
  await Promise.all([...new Set(pitches)].map(async pitch=>{
    if(!clips.has(pitch))return;
    const bytes=Uint8Array.from(atob(clips.get(pitch)),c=>c.charCodeAt(0));
    const buffer=await decoder.decodeAudioData(bytes.buffer);
    const data=buffer.getChannelData(0);
    let peak=0;
    for(const x of data)peak=Math.max(peak,Math.abs(x));
    if(peak<.001)return;
    const start=Math.max(0,data.findIndex(x=>Math.abs(x)>peak*.015)-18);
    samples.set(pitch,Float32Array.from(data.subarray(start),x=>x/peak));
  }));
  return samples;
}

// Offline voice. Pluck and pickup positions weight the string modes.
// Upper partials lose energy faster than the fundamental.
function pickup(pitch,rate){
  const hz=midiHz(pitch),data=new Float32Array(Math.ceil(rate*3));
  for(let h=1;h<=Math.min(16,Math.floor(6600/hz));h++){
    const w=2*Math.PI*hz*h*(1+.000018*(h*h-1))/rate;
    const loss=Math.exp(-(1.16+.13*h+.032*h*h)/rate);
    const coeff=2*Math.cos(w)*loss;
    let a=0,b=-Math.sin(w)*Math.sin(.52*h)*Math.sin(.81*h)/h;
    for(let j=0;j<data.length;j++){
      const x=coeff*a-loss*loss*b;b=a;a=x;
      data[j]+=x;
    }
  }
  return data;
}

export function electricMix(groups,length,rate,samples=new Map(),chorus=.42,room=.16){
  const dry=new Float32Array(length),voices=new Map(samples);
  for(const group of groups)for(const n of group){
    if(!voices.has(n.pitch)) voices.set(n.pitch,pickup(n.pitch,rate));
    const sound=voices.get(n.pitch),start=Math.round(n.time*rate);
    const count=Math.min(length-start,sound.length,Math.round((n.duration+.075)*rate));
    const gain=.57*Math.sqrt(n.level)/Math.sqrt(group.length);
    const attack=rate*.008,release=Math.min(count*.45,rate*.135);
    for(let j=0;j<count;j++){
      const fade=Math.min(1,j/attack,(count-j)/release);
      dry[start+j]+=gain*sound[j]*fade*fade*(3-2*fade);
    }
  }
  // Soft amp compression, cabinet roll-off, then parallel stereo modulated
  // delay. The dry path is never delayed, so the attacks stay on the piano.
  let low=0,cab=0,peak=0;
  for(let i=0;i<length;i++){
    low+=.018*(dry[i]-low);
    cab+=.61*(Math.tanh(1.65*(dry[i]-.7*low))-cab);
    dry[i]=cab;
  }
  const channels=[0,1].map(side=>{
    const out=new Float32Array(length);
    const taps=(side?[.043,.061,.089,.113]:[.037,.053,.079,.107]).map(s=>new Float32Array(Math.round(rate*s)));
    for(let i=0;i<length;i++){
      const phase=2*Math.PI*.69*i/rate+side*1.9;
      const t=i-rate*(.017+.0029*Math.sin(phase)+.0006*Math.sin(phase*1.67));
      const k=Math.floor(t);
      const wet=k>=0?dry[k]+(dry[k+1]-dry[k])*(t-k):0;
      const amp=dry[i]+chorus*wet;
      let reflections=0;
      for(const tap of taps){
        const j=i%tap.length;
        reflections+=tap[j];
        tap[j]=amp+.53*tap[j];
      }
      out[i]=(amp+room*.5*reflections)*Math.min(1,(length-i)/(rate*.035));
      peak=Math.max(peak,Math.abs(out[i]));
    }
    return out;
  });
  const gain=Math.min(4,.86/Math.max(.001,peak));
  for(const ch of channels)for(let i=0;i<length;i++)ch[i]*=gain;
  return channels;
}
