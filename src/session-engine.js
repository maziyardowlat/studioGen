import { midiHz, noteLabel, guitarVoicing, parseProgression } from './band.js';
import { closestSample } from './session-samples.js';
import { BandPlayer } from './band-audio.js';

// Compare onset envelopes at candidate beat periods, then refine from nearby attacks.
export function timing(data, rate, follow=false) {
  const hop = Math.round(rate / 100), attacks = [];
  let prev = 0, peak = 0;
  for (let i = 0; i + hop <= data.length; i += hop) {
    let sum = 0;
    for (let j = i; j < i + hop; j++) sum += data[j] ** 2;
    const level = Math.sqrt(sum / hop);
    attacks.push(Math.max(0, level - prev));
    peak = Math.max(peak, level);
    prev = level;
  }
  if (!peak) throw Error('Silent recording');
  const first = Math.max(0, attacks.findIndex(x => x > peak * .05));
  let best = 0, period = 60;
  for (let lag = 33; lag <= 88; lag++) {
    let score = 0;
    for (let i = lag; i < attacks.length; i++)
      score += attacks[i] * (attacks[i-lag] + .5*((attacks[i-lag-1] || 0)+(attacks[i-lag+1] || 0)));
    if (score > best) { best = score; period = lag; }
  }
  let weighted = 0, weight = 0;
  for (let i = first + period - 2; i < attacks.length; i++) {
    const beats = Math.round((i-first)/period);
    if (Math.abs(i-first-beats*period) <= 2) {
      weight += attacks[i];
      weighted += attacks[i]*(i-first)/beats;
    }
  }
  const initial=weight ? weighted/weight : period;
  const result={bpm:Math.round(6000/initial),start:first/100};
  if (!follow) return result;

  // Score the entire performance before deciding which attacks are beats.
  // A subdivision can be louder than a downbeat. Limit its influence and
  // penalize abrupt changes so a single accent cannot redirect the grid.
  const low=Math.max(1,Math.round(initial*.88)), high=Math.round(initial*1.12);
  const width=high-low+1, n=attacks.length;
  const scores=new Float64Array(n*width).fill(-Infinity);
  const back=new Int16Array(scores.length).fill(-1);
  const strength=attacks.map(x=>Math.min(1,x/(peak*.18)));
  let end=-1, bestPath=-Infinity;
  for(let i=first;i<n;i++) {
    const reward=strength[i]+.4*((strength[i-1]||0)+(strength[i+1]||0));
    for(let p=low;p<=high;p++) {
      const idx=i*width+p-low;
      let value=i-first<initial ? -.15*(i-first)/initial : -Infinity;
      if(i-p>=first) for(let q=low;q<=high;q++) {
        const candidate=scores[(i-p)*width+q-low]-46*((p-q)/initial)**2;
        if(candidate>value) {value=candidate;back[idx]=q;}
      }
      scores[idx]=value+reward-.16-48*((p-initial)/initial)**2;
      if(i+p>=n && scores[idx]>bestPath) {bestPath=scores[idx];end=idx;}
    }
  }
  const path=[];
  while(end>=0) {
    const i=Math.floor(end/width), p=low+end%width, q=back[end];
    path.push(i);
    if(q<0) break;
    end=(i-p)*width+q-low;
  }
  path.reverse();
  const matches=path.filter(i=>strength[i]>.2).length;
  const uncertain=matches<3 || matches<path.length*.4;
  if(uncertain) return {...result,beats:[result.start],uncertain};
  // Smooth residual jitter without moving the first attack.
  const beats=path.map((i,k)=>k && k+1<path.length ?
    (path[k-1]+2*i+path[k+1])/400 : i/100);
  result.start=beats[0];
  result.bpm=Math.round(6000*(beats.length-1)/(beats.at(-1)-beats[0]))/100;
  // Preserve the last local tempo for the final partial beat.
  beats.push(beats.at(-1)+(beats.at(-1)-beats.at(-2)));
  return {...result,beats,uncertain};

}

// Transform the same pulse map for both chord windows and note scheduling.
export function beatMap(analysis,bpm,start,duration,follow=true) {
  const times=[];
  const detected=analysis.beats;
  const scale=analysis.bpm/bpm;
  for(let i=0;;i++) {
    const t=follow && i<detected.length
      ? start+(detected[i]-analysis.start)*scale
      : (times.at(-1)??(start-60/bpm))+60/bpm;
    times.push(t);
    if(t>=duration-1e-7) return times;
  }
}

export function estimateKey(text) {
  const {chords}=parseProgression(text);
  if (!chords.length) return 'Unknown';
  let best=-Infinity,key;
  for(let root=0;root<12;root++) for(const minor of [false,true]) {
    const scale=minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
    let score=0;
    for(const chord of chords) {
      for(const n of chord.intervals) score+=scale.includes((chord.root+n-root+12)%12)?1:-2;
      if(chord.root===root && chord.minor===minor) score+=1;
    }
    if(chords[0].root===root) score+=.5;
    if(score>best) { best=score; key=noteLabel(root)+(minor?' minor':' major'); }
  }
  return key;
}

// Sample several windows per bar. Sum energy at equal-tempered pitches by pitch class.
export function harmony(data, rate, bpm, start, beats) {
  const stride = Math.max(1, Math.floor(rate/4000)), size = 1024;
  const coeff = Array.from({length:48}, (_,i)=>2*Math.cos(2*Math.PI*midiHz(36+i)*stride/rate));
  const window = Float32Array.from({length:size}, (_,i)=>Math.sin(Math.PI*i/size)**2);
  const frame = new Float32Array(size), names = [];
  const bar = 240/bpm;
  for (let iBar=0; (beats ? iBar*4<beats.length-1 : start+iBar*bar<data.length/rate); iBar++) {
    const t=start+iBar*bar;
    const power = Array(12).fill(0);
    for (let b=0;b<4;b++) {
      const offset = Math.round((beats?.[iBar*4+b] ?? t+b*bar/4)*rate);
      if (offset >= data.length) break;
      for (let i=0;i<size;i++) {
        let sum=0;
        for (let j=0;j<stride;j++) sum += data[offset+i*stride+j] || 0;
        frame[i]=window[i]*sum;
      }
      coeff.forEach((c,i)=>{
        let a=0, z=0;
        for (let j=0;j<size;j++) { const next=frame[j]+c*a-z; z=a; a=next; }
        power[i%12]+=Math.sqrt(Math.max(0,a*a+z*z-c*a*z));
      });
    }
    let score=0, name=names.at(-1) || 'C';
    for (let i=0;i<12;i++) for (const third of [3,4]) {
      const value=power[i]*1.15+power[(i+third)%12]+power[(i+7)%12];
      if (value>score) { score=value; name=noteLabel(i)+(third===3?'m':''); }
    }
    names.push(name);
  }
  return names.join(' ');
}

export function groove(text, take) {
  const style = /rock|punk/i.test(text) ? 'Rock' : /funk/i.test(text) ? 'Funk'
    : /passionfruit|tropical|house/i.test(text) ? 'Tropical' : /dream|ambient/i.test(text) ? 'Dreamy' : 'Pop';
  const kicks = { Rock:[0,6,8,10], Funk:[0,3,7,10], Tropical:[0,4,8,12], Dreamy:[0,10], Pop:[0,8,10] };
  return {style, kick:[...new Set([...kicks[style], ...[[],[7],[3,14]][take]])],
    strum: [[2,6,10,14],[3,7,10,15],[0,2,6,8,11,14]][take],
    mute:/muted|palm/i.test(text) || style==='Funk',
    level:/soft|gentle|quiet/i.test(text)?.58:/energetic|heavy/i.test(text)?1.2:.85 };
}

// One row per bar. Beat times and relative RMS levels stay aligned with
// the exact playback grid, including manual offsets and a partial last bar.
export function performanceMap(audio,beats,halfTime,breaks) {
  const data=audio.getChannelData(0),rate=audio.sampleRate;
  const rms=beats.slice(1).map((end,i)=>{
    const start=Math.floor(beats[i]*rate),stop=Math.min(data.length,Math.floor(end*rate));
    let energy=0;
    for(let j=start;j<stop;j++)energy+=data[j]**2;
    return Math.sqrt(energy/Math.max(1,stop-start));
  });
  const peak=Math.max(...rms)||1;
  const levels=rms.map(x=>Math.round(x/peak*100));
  const drums=breaks?drumDynamics(beats,rms.map(x=>x<=peak*Math.sqrt(.003)),halfTime?2:0):null;
  const rows=[];
  let previous=0;
  for(let i=0;i<levels.length;i+=4){
    const volume=levels.slice(i,i+4),mean=volume.reduce((x,y)=>x+y,0)/volume.length;
    let phase=mean<=5?'pause':!i?'intro':previous<=5?'return':
      i+4>=levels.length?'end':mean-previous>=15?'lift':previous-mean>=15?'ease':'steady';
    const times=beats.slice(i,i+volume.length).map(t=>Math.round(t*1000));
    const rests=volume.map((v,j)=>drums?.[i+j]===0?1:0);
    if(mean>5 && drums){
      if(rests.some((v,j)=>!v && drums[i+j-1]===0))phase='return';
      else if(rests.includes(1))phase='break';
    }
    rows.push({times,volume,rests,phase});
    previous=mean;
  }
  return {halfTime,endMs:Math.round(audio.duration*1000),rows};
}

export function halfTimeFor(mode,prompt,bpm) {
  const gentle=/\b(passionfruit|soft|gentle|quiet|mellow|laid.back|relaxed|dreamy)\b/i.test(prompt);
  const automatic=/\bhalf[ -]?time\b/i.test(prompt) ||
    (gentle && bpm>=85 && !/\b(fast|energetic|driving|double[ -]?time|straight|full[ -]?time)\b/i.test(prompt));
  return mode==='half' || (mode==='auto' && automatic);
}

// Keep the original bar clock and chord windows. Only change the backing parts.
export function applyFeel(pattern,mode,prompt,take,bpm) {
  if(!halfTimeFor(mode,prompt,bpm)) return pattern;
  if(pattern.composedHalfTime) return {...pattern,halfTime:true};
  const line=(step,hit)=>'.'.repeat(step)+hit+'.'.repeat(15-step);
  const rest='.'.repeat(16);
  const bars=(pattern.bars || Array(4).fill(null)).map((source,i)=>{
    // Respect rests and omitted instruments in AI arrangements.
    const active=part=>!source || /[^.]/.test(source[part]);
    const pickup=take===2 || (take===1 && i%2===1);
    const guitarStep=source?source.guitar.search(/[^.]/):[i%2?10:6,3,4][take];
    const guitarHit=source?source.guitar[guitarStep]:pattern.mute?'m':'r';
    return {
      kick:active('kick')?(pickup?'X.............x.':line(0,'X')):rest,
      snare:active('snare')?line(8,'x'):rest,
      hat:active('hat')?(take===1?'......x.......x.':'....x.......x...'):rest,
      bass:active('bass')?line(0,source?.bass.match(/[1358]/)?.[0] || '1'):rest,
      guitar:guitarStep<0?rest:line(guitarStep,guitarHit)
    };
  });
  return {...pattern,bars,halfTime:true,swing:pattern.swing??0};
}

function playGrid(player, chord, grid, part, step, at, beat, halfTime) {
  if (part==='drums') {
    for (const voice of ['kick','snare','hat']) {
      const hit=grid[voice][step];
      if (hit==='.') continue;
      const velocity=halfTime ? (voice==='hat'?.16:voice==='snare'?.28:hit==='X'?.46:.25)
        : (hit==='X'?.85:.55)*(voice==='hat'?.62:1);
      player.drum({voice,velocity:halfTime && hit==='X' && voice!=='kick'?velocity*1.35:velocity},at);
    }
  } else if (part==='guitar') {
    const hit=grid.guitar[step];
    if (hit!=='.') player.guitar({voice:hit==='m'?'mute':'strum',notes:guitarVoicing(chord,false),
      duration:beat*(hit==='r'?1.6:.36),velocity:halfTime?.36:.61},at);
  } else {
    const hit=grid.bass[step];
    if (hit==='.') return;
    const interval={'1':0,'3':chord.intervals[1],'5':chord.intervals[2]??7,'8':12}[hit];
    const root=hit==='1'||hit==='8'?chord.bass:chord.root;
    const next=grid.bass.slice(step+1).search(/[^.]/);
    const length=Math.min(next<0?16-step:next+1,halfTime?14:5)*beat/4;
    player.bass(25+(root+11)%12+interval,at,length,halfTime?.26:.34,hit==='8');
  }
}

// Refine only the pickup. Keep the original grid for break detection so
// correcting a single attack cannot trigger another tempo break.
export function pickupGrid(audio,beats,dynamics) {
  const grid=beats.slice(),rate=audio.sampleRate,data=audio.getChannelData(0);
  const hop=Math.round(rate*.005);
  for(let i=1;i<dynamics.length;i++){
    if(dynamics[i-1]!==0 || !dynamics[i])continue;
    for(let j=i;j<Math.min(i+4,dynamics.length) && dynamics[j];j++){
      const center=Math.round(beats[j]*rate);
      let best=0,target=center,total=0;
      const history=[];
      for(let k=-11;k<=10;k++){
        const start=center+k*hop;
        if(start<1 || start+hop>data.length)continue;
        let energy=0;
        for(let p=start;p<start+hop;p++)energy+=(data[p]-data[p-1])**2;
        const level=Math.sqrt(energy/hop);
        total+=level;
        const rise=(level-.5*(history.at(-3)??level))*(1-.012*Math.abs(k));
        if(k>=-9 && k<=9 && rise>best){best=rise;target=start;}
        history.push(level);
      }
      if(best>Math.max(.0001,total/26))grid[j]=target/rate;
    }
  }
  return grid;
}

// Look ahead for a sustained departure from the usual tempo. Require two
// settled beats before re-entry so a single accent cannot restart the kit.
export function drumDynamics(beats, quiet=[], holdBeats=0) {
  const spans=beats.slice(1).map((t,i)=>t-beats[i]);
  const typical=[...spans].sort((a,b)=>a-b)[Math.floor(spans.length/2)];
  const breaks=spans.map((span,i)=>{
    const ratio=span/typical;
    const neighbor=(spans[i+1]??span)/typical;
    return quiet[i] || Math.abs(ratio-1)>.09 ||
      (ratio>1.04 && neighbor>1.04) || (ratio<.94 && neighbor<.94);
  });
  let resting=false, volume=1, settledCount=0;
  return spans.map((span,i)=>{
    if(breaks[i]) resting=true;
    if(resting) {
      const settled=t=>Math.abs(t/typical-1)<.035;
      if(breaks[i] || breaks[i+1] || !settled(span) || !settled(spans[i+1])) {
        settledCount=0;
        return 0;
      }
      // In half-time, leave one more half-note for the piano pickup.
      if(settledCount++ < holdBeats) return 0;
      settledCount=0;
      resting=false;
      volume=.48;
    }
    const value=breaks[i+1]?volume*.55:volume;
    volume=Math.min(1,volume+.26);
    return value;
  });
}

// Cache plucks by pitch. Each partial has its own decay, with pick and
// pickup position shaping the harmonics. The string settles after attack.
function stringSample(rate,note,bass,muted) {
  const f=midiHz(note), size=Math.ceil(rate*(bass?2.1:muted?.32:2.6));
  const pcm=new Float32Array(size);
  const tau=bass?1.45:muted?.082:.85;
  for(let h=1;h<=(bass?8:13);h++) {
    const frequency=f*h*Math.sqrt(1+.000025*h*h);
    if(frequency>rate*.45) break;
    const angle=2*Math.PI*frequency/rate;
    const decay=Math.exp(-(1+.19*(h-1))/(rate*tau));
    let amp=bass?[0,1,.34,.18,.085,.056,.04,.025,.01][h]:
      Math.sin(.23*Math.PI*h)*Math.sin(.34*Math.PI*h)*1.55/(h**1.36*(1+(frequency/2400)**2));
    const c=Math.cos(angle)*decay, s=Math.sin(angle)*decay;
    let re=amp,im=0;
    for(let j=0;j<size;j++){
      pcm[j]+=im;
      const next=re*c-im*s;
      im=re*s+im*c; re=next;
    }
  }
  return pcm;
}

export function chorusTone(prompt) {
  return /\b(chorus|passionfruit|justice der)\b/i.test(prompt) && !/\b(no chorus|dry guitar|muted guitar|palm.muted)\b/i.test(prompt);
}

function sessionPlayer(ctx,part,banks,cues,chorus) {
  function cue(at,note,voice){
    if(!cues)return;
    const event={at,note};
    (cues.all??=[]).push(event);
    if(voice)(cues[voice]??=[]).push(event);
  }
  const rate=ctx.sampleRate, cache=new Map();
  const input=ctx.createGain();
  if(part!=='bass' && banks[part]) {
    // Early room reflections at different delays keep the direct attack intact.
    for(const seconds of [.029,.047,.071]){
      const reflection=ctx.createDelay(.1),send=ctx.createGain();
      reflection.delayTime.value=seconds;
      send.gain.value=.045;
      input.connect(reflection).connect(send).connect(ctx.destination);
    }
  }
  if(part==='guitar') {
    const cab=ctx.createBiquadFilter();
    cab.type='lowpass'; cab.frequency.value=chorus?2150:2650; cab.Q.value=.5;
    input.connect(cab); cab.connect(ctx.destination);
    // Two shallow, out-of-phase modulated delays for a stereo chorus.
    const stereo=ctx.createChannelMerger(2);
    stereo.connect(ctx.destination);
    for(let side=0;side<2;side++) {
      const delay=ctx.createDelay(.1), depth=ctx.createGain(), wet=ctx.createGain();
      const lfo=ctx.createOscillator();
      delay.delayTime.value=(chorus?.021:.016)+.006*side;
      depth.gain.value=(side?1:-1)*(chorus?.0034:.0017);
      lfo.frequency.value=chorus?.37:.68; wet.gain.value=chorus?.55:.28;
      lfo.connect(depth).connect(delay.delayTime); lfo.start();
      cab.connect(delay).connect(wet).connect(stereo,0,side);
    }
  } else {
    const warmth=ctx.createBiquadFilter();
    warmth.type='lowpass'; warmth.frequency.value=part==='drums'?7800:1100;
    warmth.Q.value=.45;
    input.connect(warmth);
    if(part==='bass' && banks.bass) {
      const body=ctx.createBiquadFilter(), compressor=ctx.createDynamicsCompressor();
      body.type='lowshelf'; body.frequency.value=125; body.gain.value=3;
      compressor.threshold.value=-14; compressor.knee.value=8; compressor.ratio.value=3;
      compressor.attack.value=.02; compressor.release.value=.18;
      warmth.connect(body).connect(compressor).connect(ctx.destination);
    } else warmth.connect(ctx.destination);
  }
  const player=new BandPlayer();
  player.context=ctx; player.buses={[part]:input};
  let seed=7141;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  if(part==='drums') {
    player.noise=ctx.createBuffer(1,rate,rate);
    const noise=player.noise.getChannelData(0);
    for(let i=0;i<noise.length;i++) noise[i]=random()*2-1;
    const hit=player.drum.bind(player);
    player.drum=({voice,velocity},at)=>{
      if(!player.dynamics) return;
      const delay=voice==='snare'?(banks.drums?.007:.009):!banks.drums && voice==='hat'?.003:0;
      cue(at+delay,null,voice==='stick'?'snare':voice);
      const accent=voice==='hat'?.48:voice==='snare'?.58:voice==='stick'?.35:.87;
      if(banks.drums) {
        const source=ctx.createBufferSource(), gain=ctx.createGain();
        source.buffer=banks.drums[voice==='stick'?'snare':voice];
        const start=at+delay;
        source.playbackRate.value=(voice==='stick'?1.23:1)*(.988+.024*random());
        const length=voice==='stick'?.095:voice==='hat'?.14:.5;
        gain.gain.setValueAtTime(velocity*accent*player.dynamics*(.83+.14*random()),start);
        gain.gain.setTargetAtTime(0,start+length*.6,length*.09);
        source.connect(gain).connect(input);
        source.start(start); source.stop(start+length);
        return;
      }
      hit({voice,velocity:velocity*accent*player.dynamics*(.93+.1*random())},at+delay);
    };
  }
  // Damp the previous string on a repeated pitch. The bass plays one
  // note at a time, even when the arrangement changes pitch mid-sustain.
  const ringing=new Map();
  function pluckNote(note,at,duration,volume,muted=false) {
    const key=note+':'+muted;
    const sample=closestSample(muted && banks.muted ? banks.muted : banks[part],note);
    if(!sample && !cache.has(key)) {
      const pcm=stringSample(rate,note,part==='bass',muted);
      const buffer=ctx.createBuffer(1,pcm.length,rate);
      buffer.copyToChannel(pcm,0); cache.set(key,buffer);
    }
    const source=ctx.createBufferSource(), gain=ctx.createGain();
    source.buffer=sample?.buffer ?? cache.get(key);
    source.playbackRate.value=sample?.rate ?? 1;
    const end=at+Math.min(duration,source.buffer.duration/source.playbackRate.value);
    source.detune.setValueAtTime(4+random()*3,at);
    source.detune.setTargetAtTime(random()*3-1.5,at,.023);
    gain.gain.setValueAtTime(0,at).linearRampToValueAtTime(volume,at+(chorus?.021:sample?.002:.008))
      .setValueAtTime(volume,Math.max(at+(chorus?.021:.008),end-(chorus?.26:.055))).linearRampToValueAtTime(0,end);
    const string=part==='bass'?'bass':note;
    const prior=ringing.get(string);
    if(prior && prior.end>at) {
      const stop=Math.min(prior.end,at+.018);
      prior.damper.gain.setValueAtTime(1,at).linearRampToValueAtTime(0,stop);
      prior.source.stop(stop);
    }
    const damper=ctx.createGain();
    ringing.set(string,{damper,source,end});
    source.connect(gain).connect(damper).connect(input);
    source.start(at); source.stop(end);
  }
  player.bass=(note,at,length,volume,octave=false)=>{
    while(!octave && note>44) note-=12;
    cue(at,note);
    pluckNote(note,at,Math.max(.06,length),volume*1.22);
  };
  let up=false, previousStrum=-1;
  player.guitar=({notes,voice,duration,velocity},at)=>{
    cue(at,notes[0]);
    const muted=!chorus && voice==='mute';
    if(at-previousStrum>.85) up=false;
    previousStrum=at;
    const strings=notes.length>3?notes.slice(up?2:1,5):notes.slice();
    if(up) strings.reverse();
    strings.forEach((note,i)=>pluckNote(note,at+i*(chorus?.013:.008),chorus?Math.max(1.18,duration+.28):muted?.23:duration+.09,
      velocity*(chorus?.135:up?.16:.195)*(.9+.15*random()),muted));
    up=!up;
  };
  return player;
}

export async function render(part, audio, {bpm,start,chords,pattern,beats,drumMs=0,breaks=true,banks={},cues,chorus=false,follow=true}) {
  const ctx=new OfflineAudioContext(part==='guitar'?2:1,audio.length,audio.sampleRate);
  const player=sessionPlayer(ctx,part,banks,cues,chorus && part==='guitar');
  let dynamics;
  if(breaks && beats && (part==='drums' || follow)) {
    const data=audio.getChannelData(0);
    const energy=beats.slice(1).map((end,i)=>{
      const first=Math.floor(beats[i]*audio.sampleRate),last=Math.min(data.length,Math.floor(end*audio.sampleRate));
      let sum=0;
      for(let j=first;j<last;j++) sum+=data[j]**2;
      return sum/Math.max(1,last-first);
    });
    const peak=Math.max(...energy);
    dynamics=drumDynamics(beats,energy.map(e=>e<=peak*.003),pattern.halfTime?2:0);
  }
  if(follow && dynamics) beats=pickupGrid(audio,beats,dynamics);
  const {style,kick,strum,mute,level}=pattern;
  for (let bar=0; (beats ? bar*4<beats.length-1 : start+bar*240/bpm<audio.duration); bar++) {
    const chord=chords[bar%chords.length];
    const mellow=!pattern.bars && style==='Tropical' && level<.7 && strum.length===4 && strum[0]===2;
    const strokes=mellow?[[2,10],[6,10,14],[2,10],[6,14]][bar%4]:strum;
    for (let step=0;step<16;step++) {
      const delay=step%2 && pattern.bars ? pattern.swing/100 : 0;
      const index=bar*4+Math.floor(step/4);
      if(beats && index>=beats.length-1) break;
      player.dynamics=dynamics?.[index]??1;
      const beat=beats ? beats[index+1]-beats[index] : 60/bpm;
      const at=(beats?.[index] ?? start+index*beat)+(step%4+delay)*beat/4
        +(part==='drums'?drumMs/1000:0);
      if(at<0) continue;
      if (at>=audio.duration) break;
      if (pattern.bars) {
        playGrid(player,chord,pattern.bars[bar%pattern.bars.length],part,step,at,beat,pattern.halfTime);
        continue;
      }
      if (part==='drums') {
        if (kick.includes(step) && !(style==='Tropical' && level<.7 && step%8===4)) player.drum({voice:'kick',velocity:level*.75},at);
        if (step%8===4) player.drum({voice:style==='Tropical'?'stick':'snare',velocity:level*.68},at);
        if (step%2===0 && (style!=='Tropical' || step%4===2)) player.drum({voice:'hat',velocity:level*(step%4?.6:.28)},at);
      } else if (part==='guitar' && strokes.includes(step)) {
        player.guitar({voice:mute?'mute':'strum',notes:guitarVoicing(chord,style==='Rock'),
          duration:beat*(style==='Dreamy'?1.6:.48),velocity:level*(mellow && step===14?.46:.75)},at);
      } else if (part==='bass' && (step===0 || step===8 || ((!mellow || bar%4===3) && step===strum.at(-1)))) {
        player.bass(25+(chord.bass+11)%12+(step>8?7:0),at,beat*(step>8?.28:1.75),level*.43);
      }
    }
  }
  cues?.all?.sort((a,b)=>a.at-b.at);
  return ctx.startRendering();
}

export function wav(buffer) {
  const bytes=new ArrayBuffer(44+buffer.length*4), view=new DataView(bytes);
  const tag=(i,s)=>[...s].forEach((c,j)=>view.setUint8(i+j,c.charCodeAt(0)));
  const u32=(i,n)=>view.setUint32(i,n,true);
  tag(0,'RIFF'); u32(4,bytes.byteLength-8); tag(8,'WAVEfmt '); u32(16,16);
  u32(20,0x20001); u32(24,buffer.sampleRate); u32(28,buffer.sampleRate*4);
  u32(32,0x100004); tag(36,'data'); u32(40,bytes.byteLength-44);
  for (let c=0;c<2;c++) {
    const data=buffer.getChannelData(c);
    for (let i=0;i<data.length;i++) view.setInt16(44+i*4+c*2,Math.max(-1,Math.min(1,data[i]))*32767,true);
  }
  return bytes;
}
