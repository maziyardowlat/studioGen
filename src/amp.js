// A high-gain guitar rig in plain JavaScript: plucked strings (Karplus–Strong with a moving
// pitch for slides, bends and vibrato), a three-stage preamp run at four times the sample rate,
// a tone stack, a sagging power amp and a 4×12 cabinet. Rhythm is double-tracked left and right,
// the lead sits in the middle with delay and reverb. heavy.js decides what is played.
import {midiHz} from './band.js';
import {RIG,FEEL,LEVELS,clamp} from './heavy.js';

export const RATE=44100;
// A cheap tanh. Close enough for a tube curve and several times faster than Math.tanh.
const sat=x=>x<-3?-1:x>3?1:x*(27+x*x)/(27+9*x*x);
function random(seed){
  let s=(seed*2654435761>>>0)||1;
  return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296*2-1};
}

// Biquads from the Audio EQ Cookbook.
function coeffs(type,f,rate,q=Math.SQRT1_2,db=0){
  const w=2*Math.PI*Math.min(f,rate*.49)/rate,cos=Math.cos(w),alpha=Math.sin(w)/(2*q),A=10**(db/40);
  let b0,b1,b2,a0,a1,a2;
  if(type==='lowpass'){b0=(1-cos)/2;b1=1-cos;b2=b0;a0=1+alpha;a1=-2*cos;a2=1-alpha}
  else if(type==='highpass'){b0=(1+cos)/2;b1=-(1+cos);b2=b0;a0=1+alpha;a1=-2*cos;a2=1-alpha}
  else if(type==='peak'){b0=1+alpha*A;b1=-2*cos;b2=1-alpha*A;a0=1+alpha/A;a1=-2*cos;a2=1-alpha/A}
  else{
    const s=2*Math.sqrt(A)*alpha,sign=type==='lowshelf'?1:-1;
    b0=A*((A+1)-sign*(A-1)*cos+s);b1=sign*2*A*((A-1)-sign*(A+1)*cos);b2=A*((A+1)-sign*(A-1)*cos-s);
    a0=(A+1)+sign*(A-1)*cos+s;a1=-sign*2*((A-1)+sign*(A+1)*cos);a2=(A+1)+sign*(A-1)*cos-s;
  }
  return [b0/a0,b1/a0,b2/a0,a1/a0,a2/a0];
}
class Biquad{
  constructor(c){[this.b0,this.b1,this.b2,this.a1,this.a2]=c;this.z1=0;this.z2=0}
  run(x){const y=this.b0*x+this.z1;this.z1=this.b1*x-this.a1*y+this.z2;this.z2=this.b2*x-this.a2*y;return y}
}
function filter(data,...list){
  for(const [b0,b1,b2,a1,a2] of list){
    let z1=0,z2=0;
    for(let i=0;i<data.length;i++){
      const x=data[i],y=b0*x+z1;
      z1=b1*x-a1*y+z2;z2=b2*x-a2*y;data[i]=y;
    }
  }
  return data;
}
const onePole=(f,rate)=>1-Math.exp(-2*Math.PI*f/rate);

// The string. `pitch` and `loss` are read every sample, so the pitch can glide while the string
// rings, and the fretting hand can damp it. Each pluck adds a burst shaped by where it is picked.
function string(length,rate,{pitch,loss,plucks}){
  const out=new Float32Array(length),drive=new Float32Array(length);
  for(const p of plucks){
    const start=Math.round(p.time*rate);
    if(start<0 || start>=length)continue;
    const period=rate/midiHz(pitch[start]||p.pitch),size=Math.max(4,Math.round(period));
    // The string's shape as the pick lets go: a triangle peaked where it is picked, which
    // cancels the harmonics with a node there, plus a little noise from the pick itself.
    const noise=random(p.seed),burst=new Float32Array(size),at=clamp(p.position,.05,.5);
    let mean=0;
    for(let k=0;k<size;k++){
      const x=(k+.5)/size;
      burst[k]=(x<at?x/at:(1-x)/(1-at))+.22*noise();
      mean+=burst[k]/size;
    }
    // A darker pick (or the palm on the strings) rounds the shape off.
    const tone=clamp(p.bright,.05,1);
    let smooth=burst[size-1]-mean;
    for(let pass=0;pass<2;pass++)for(let k=0;k<size;k++){smooth+=tone*(burst[k]-mean-smooth);burst[k]=smooth}
    for(let k=0;k<size && start+k<length;k++)drive[start+k]+=p.level*burst[k];
  }
  const at=t=>{
    // Cubic interpolation keeps the tone steady while the delay length moves.
    const i=Math.floor(t),f=t-i;
    if(i<1)return 0;
    const a=out[i-1],b=out[i],c=out[i+1]||0,d=out[i+2]||0;
    return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
  };
  let last=NaN,period=0;
  for(let n=0;n<length;n++){
    if(pitch[n]!==last){last=pitch[n];period=rate/midiHz(last)}
    const back=n-period+.5;
    out[n]=drive[n]+(back>=2?loss[n]*.5*(at(back)+at(back-1)):0);
  }
  return out;
}
const decay=(seconds,hz)=>.001**(1/Math.max(.004,seconds*hz));

// Power chords and palm mutes. Every string of a stroke stops at the next stroke.
export function rhythmTrack(events,length,rate,take=0){
  const out=new Float32Array(length);
  const nudge=random(take*977+13),detune=take?.035:-.03;
  for(const [index,e] of events.entries()){
    const jitter=take?nudge()*.004:nudge()*.0015;
    // A full chord is strummed across the strings, slower than a power chord is picked.
    const spread=e.mute>.5?.002:e.voicing?.009:.004;
    e.pitches.forEach((p,s)=>{
      const order=e.up?e.pitches.length-1-s:s;
      const time=Math.max(0,e.time+jitter+order*spread);
      // A palm-muted chug is choked by the next pick stroke, a few milliseconds before it lands,
      // so each attack starts from near silence. Open chords ring into the next stroke.
      const choke=e.mute>.5 || e.duration<.6;
      const ring=choke?Math.max(.03,e.duration-.006):e.duration+.03;
      const count=Math.min(length-Math.round(time*rate),Math.round((ring+(choke?.025:.08))*rate));
      if(count<=0)return;
      const pitch=new Float32Array(count).fill(p+detune),loss=new Float32Array(count);
      const held=decay(e.mute>.5?.07+.2*(1-e.mute):3.2,midiHz(p)),stopped=decay(choke?.008:.035,midiHz(p));
      const stop=Math.round(ring*rate);
      for(let i=0;i<count;i++)loss[i]=i<stop?held:stopped;
      const voice=string(count,rate,{pitch,loss,plucks:[{time:0,pitch:p,level:e.level*(1+.08*nudge()),
        bright:e.mute>.5?.4:.55,position:.11+.05*Math.abs(nudge()),seed:index*7+s*131+take*7919}]});
      const start=Math.round(time*rate);
      const tail=rate*(choke?.006:.02);
      for(let i=0;i<count;i++)out[start+i]+=voice[i]*Math.min(1,(count-i)/tail);
    });
  }
  return out;
}

// One continuous string for the lead: picks excite it, hammer-ons barely do, slides and bends
// only move the pitch. Vibrato is a bend that rises and returns, as a fretting hand does it.
export function leadTrack(events,length,rate,seed=1){
  const pitch=new Float32Array(length).fill(events[0]?.pitch??60),loss=new Float32Array(length);
  const gate=new Float32Array(length),plucks=[];
  let previous=events[0]?.pitch??60;
  const hold=.4/rate;
  events.forEach((e,k)=>{
    const start=Math.max(0,Math.round(e.time*rate)),end=Math.min(length,Math.round((e.time+e.duration)*rate));
    const from=e.attack==='pick'?e.pitch:previous,glide=Math.max(1,e.glide*rate),settle=.28*rate,sustain=decay(4,midiHz(e.pitch));
    for(let n=start;n<end;n++){
      const t=n-start;
      let p=e.pitch;
      if(t<glide && from!==e.pitch){
        const x=t/glide;
        p=from+(e.pitch-from)*(e.attack==='bend'?1-(1-x)**2:x*x*(3-2*x));
      }
      if(e.vibrato && t>settle){
        const v=(t-settle)/rate;
        p+=e.vibrato*Math.min(1,v/.4)*(.5-.5*Math.cos(2*Math.PI*5.2*v));
      }
      pitch[n]=p;
      loss[n]=sustain;
      gate[n]=1;
    }
    if(e.attack==='pick' || e.attack==='legato')
      plucks.push({time:e.time,pitch:e.pitch,level:e.attack==='pick'?.9*e.level+.15:.22*e.level,bright:e.attack==='pick'?.6:.3,position:.13,seed:seed*104729+k});
    // Let go between phrases: the string is damped and the gate closes.
    const next=events[k+1];
    if(!next || next.time-(e.time+e.duration)>.01){
      const stop=Math.min(length,end+Math.round(.09*rate));
      for(let n=end;n<stop;n++){pitch[n]=e.pitch;loss[n]=decay(.05,midiHz(e.pitch));gate[n]=1-(n-end)/(stop-end)}
    }
    previous=e.pitch;
  });
  for(let n=1;n<length;n++)if(!gate[n] && !loss[n]){pitch[n]=pitch[n-1];loss[n]=0}
  const out=string(length,rate,{pitch,loss,plucks});
  // Smooth the gate so it never clicks.
  let g=0;
  for(let n=0;n<length;n++){g+=(gate[n]-g)*(gate[n]>g?.02:hold*40);out[n]*=g}
  return out;
}

export function bassTrack(events,length,rate){
  const out=new Float32Array(length);
  events.forEach((e,k)=>{
    const start=Math.round(e.time*rate),ring=e.duration+.02;
    const count=Math.min(length-start,Math.round((ring+.06)*rate));
    if(count<=0)return;
    const pitch=new Float32Array(count).fill(e.pitch),loss=new Float32Array(count);
    const held=decay(e.mute?.35:2.4,midiHz(e.pitch)),stopped=decay(.04,midiHz(e.pitch));
    for(let i=0;i<count;i++)loss[i]=i<ring*rate?held:stopped;
    const voice=string(count,rate,{pitch,loss,plucks:[{time:0,pitch:e.pitch,level:e.level,bright:.3,position:.2,seed:k*31+5}]});
    for(let i=0;i<count;i++)out[start+i]+=voice[i]*Math.min(1,(count-i)/(rate*.02));
  });
  return out;
}

// Drum voices. Recorded kick, snare, hat and toms when the page could load them, synthesized
// otherwise. Cymbals are always synthesized: a cluster of detuned square waves and noise.
// Synthesized toms sit at the pitches of the recorded ones.
const TOMS={'tom-high':150,'tom-mid':108,'tom-low':75};
export const DRUM_VOICES=['kick','snare','hat','crash','ride',...Object.keys(TOMS)];
function synthDrum(voice,rate,seed){
  const seconds={kick:.5,snare:.4,hat:.12,crash:2.4,ride:1}[voice]??.9,out=new Float32Array(Math.round(seconds*rate));
  const noise=random(seed);
  if(voice in TOMS){
    // A skin that drops a little in pitch as it settles, with the stick's crack on top.
    const pitch=TOMS[voice];
    let phase=0,low=0;
    for(let i=0;i<out.length;i++){
      const t=i/rate,n=noise();
      low+=.3*(n-low);
      phase+=2*Math.PI*pitch*(1+.5*Math.exp(-t*22))/rate;
      out[i]=(Math.sin(phase)+.2*Math.sin(1.59*phase))*Math.exp(-t*(4+pitch/40))+.4*(n-low)*Math.exp(-t*45);
    }
  }else if(voice==='kick'){
    let phase=0;
    for(let i=0;i<out.length;i++){
      const t=i/rate;
      phase+=2*Math.PI*(54+100*Math.exp(-t*30))/rate;
      out[i]=Math.sin(phase)*Math.exp(-t*15);
    }
  }else if(voice==='snare'){
    let low=0;
    for(let i=0;i<out.length;i++){
      const t=i/rate,n=noise();
      low+=.35*(n-low);
      out[i]=.55*Math.sin(2*Math.PI*185*t)*Math.exp(-t*28)+.8*(n-low)*Math.exp(-t*13);
    }
  }else{
    const ratios=[1,1.342,1.2312,1.6532,1.9523,2.1523],base=voice==='ride'?420:voice==='hat'?540:360;
    const decay={hat:45,crash:2.1,ride:4.5}[voice];
    let low=0;
    for(let i=0;i<out.length;i++){
      const t=i/rate;
      let metal=0;
      for(const r of ratios)metal+=Math.sign(Math.sin(2*Math.PI*base*r*t));
      const n=noise();
      low+=.6*(n-low);
      out[i]=(.06*metal+.7*(n-low))*Math.exp(-t*decay)*Math.min(1,i/(rate*.002));
    }
    filter(out,coeffs('highpass',voice==='hat'?7000:3500,rate,.7),coeffs('peak',voice==='ride'?5200:8000,rate,1.2,4),coeffs('lowpass',12000,rate,.7),coeffs('highshelf',9000,rate,.7,-4));
  }
  return out;
}
function drumVoices(rate,kit={}){
  const voices={};
  for(const voice of DRUM_VOICES)voices[voice]=kit[voice]?.length?Float32Array.from(kit[voice]):synthDrum(voice,rate,voice.length*97);
  // A metal kick needs its beater: a short click on top of whatever kick there is.
  const click=random(5);
  for(let i=0;i<rate*.004;i++)voices.kick[i]+=.5*click()*(1-i/(rate*.004));
  filter(voices.kick,coeffs('highpass',38,rate,.7),coeffs('peak',70,rate,1.1,2),coeffs('peak',350,rate,1,-6),coeffs('peak',3800,rate,1.4,7));
  filter(voices.snare,coeffs('peak',200,rate,1,3),coeffs('highshelf',5000,rate,.7,3));
  for(const voice of Object.values(voices)){
    let peak=0;
    for(const x of voice)peak=Math.max(peak,Math.abs(x));
    if(peak)for(let i=0;i<voice.length;i++)voice[i]/=peak;
  }
  return voices;
}
export function drumTrack(events,length,rate,kit){
  const voices=drumVoices(rate,kit),L=new Float32Array(length),R=new Float32Array(length);
  // Fast double-kick stays punchy rather than booming: each hit is quieter and shorter.
  const kicks=events.filter(e=>e.voice==='kick').map(e=>e.time);
  const busy=t=>{const i=kicks.indexOf(t);return i>0 && t-kicks[i-1]<.3};
  const gains={kick:.95,snare:.8,hat:.42,crash:.42,ride:.3,'tom-high':.7,'tom-mid':.72,'tom-low':.78};
  const pans={kick:0,snare:.04,hat:.4,crash:-.45,ride:.45,'tom-high':.18,'tom-mid':-.06,'tom-low':-.32};
  let side=1;
  for(const e of events){
    const sound=voices[e.voice],start=Math.round(e.time*rate);
    if(!sound || start<0 || start>=length)continue;
    let pan=pans[e.voice];
    if(e.voice==='crash')pan*=side=-side;
    const fast=e.voice==='kick' && busy(e.time);
    const g=gains[e.voice]*e.level*(fast?.72:1),l=g*Math.cos((pan+1)*Math.PI/4)*Math.SQRT2,r=g*Math.sin((pan+1)*Math.PI/4)*Math.SQRT2;
    const count=Math.min(fast?Math.round(rate*.16):sound.length,length-start);
    for(let i=0;i<count;i++){const fade=fast?Math.min(1,(count-i)/(rate*.03)):1;L[start+i]+=sound[i]*l*fade;R[start+i]+=sound[i]*r*fade}
  }
  return [L,R];
}

// A noise gate keyed from the clean signal, as on a real metal rig. High gain lifts a palm
// mute's dying tail almost to full volume, so without it each chug smears into the next and
// the attacks stop reading as rhythm. The gate shuts once the string falls about 36 dB.
export function gate(out,di,rate,{threshold=-36,release=.022}={}){
  let peak=0;
  for(const x of di)peak=Math.max(peak,Math.abs(x));
  if(!peak)return out.fill(0);
  const open=peak*10**(threshold/20),close=open*.5,fall=Math.exp(-1/(rate*.004));
  const rise=1-Math.exp(-1/(rate*.0003)),drop=1-Math.exp(-1/(rate*release));
  let env=0,on=false,g=0;
  for(let i=0;i<out.length;i++){
    const a=Math.abs(di[i]);
    env=a>env?a:env*fall;
    if(env>open)on=true;else if(env<close)on=false;
    g+=((on?1:0)-g)*(on?rise:drop);
    out[i]*=g;
  }
  return out;
}

// The input stage of a pedal or preamp, run at four times the sample rate so the harmonics a
// clipper makes do not fold back down as noise. `stage` maps one oversampled value to the next.
function oversampled(x,stage){
  const F=4,q=[.5098,.6013,.9,2.5629],rate=1;
  const up=q.map(v=>new Biquad(coeffs('lowpass',.45*rate,F*rate,v)));
  const down=q.map(v=>new Biquad(coeffs('lowpass',.45*rate,F*rate,v)));
  const out=new Float32Array(x.length);
  for(let i=0;i<x.length;i++){
    let kept=0;
    for(let j=0;j<F;j++){
      let v=j?0:x[i]*F;
      for(const f of up)v=f.run(v);
      v=stage(v);
      for(const f of down)v=f.run(v);
      if(!j)kept=v;
    }
    out[i]=kept;
  }
  return out;
}

// A fuzz pedal in the Big Muff mould: two clipping stages, each followed by a capacitor that
// rounds off the fizz, then the pedal's tone control, a low-pass and a high-pass blended so the
// middle drops out. It holds a decaying string at full level for seconds, which is the sustain
// a wall of fuzz is built on. Amount runs 0 (off) to 10.
export function fuzz(input,rate,amount){
  const a=clamp(amount,0,10)/10;
  if(!a)return input;
  const x=filter(Float32Array.from(input),coeffs('highpass',90,rate,.7));
  const pre=10**((16+a*26)/20),lp1=onePole(5200,rate*4),lp2=onePole(3600,rate*4);
  let s1=0,s2=0;
  const clipped=oversampled(x,v=>{
    // A diode pair clips a little softer than a hard limit, and slightly unevenly.
    v=sat(v*pre+.04)-sat(.04);
    s1+=lp1*(v-s1);
    v=sat(s1*6-.03)+sat(.03);
    s2+=lp2*(v-s2);
    return s2;
  });
  const low=filter(Float32Array.from(clipped),coeffs('lowpass',520,rate,.7));
  const high=filter(clipped,coeffs('highpass',1300,rate,.7));
  for(let i=0;i<high.length;i++)high[i]=.55*(.62*low[i]+.38*high[i]);
  return high;
}

// The clean channel: a big clean amp with an open-backed 2×12, lots of headroom and a bright,
// glassy top. The gain knob sets how hard it is pushed, from sparkling (0 to 3) to a warm edge
// of breakup (7 to 10).
function cleanAmp(input,rate,rig){
  const g=clamp(rig.gain,0,10)/10,drive=.25+g*1.6;
  const x=filter(Float32Array.from(input),coeffs('highpass',rig.tight?90:55,rate,.7));
  const out=oversampled(x,v=>sat(v*drive)/drive);
  filter(out,coeffs('lowshelf',120,rate,.7,(rig.bass-5)*1.5),coeffs('peak',480,rate,.7,(rig.mid-5)*1.5-2),
    coeffs('highshelf',2400,rate,.7,(rig.treble-5)*1.4+1.5),coeffs('highshelf',5000,rate,.7,(rig.presence-5)*1.2));
  filter(out,coeffs('highpass',75,rate,.8),coeffs('peak',140,rate,1,2),coeffs('peak',2600,rate,1.2,2.5),
    coeffs('lowpass',7200,rate,.7),coeffs('peak',9500,rate,1,-5));
  return compress(out,rate);
}
// The compressor a clean player keeps on: quick to catch the pick, slow to let go, three to
// one above a fifth of the loudest moment. It then sets the level, so a clean part sits about
// as loud in the mix as a distorted one, however hard the strings were played.
function compress(out,rate,target=.78){
  const attack=1-Math.exp(-1/(rate*.0004)),release=1-Math.exp(-1/(rate*.15)),envelope=new Float32Array(out.length);
  let env=0,top=0;
  for(let i=0;i<out.length;i++){
    const a=Math.abs(out[i]);
    env+=(a-env)*(a>env?attack:release);
    envelope[i]=env;top=Math.max(top,env);
  }
  if(!top)return out;
  const threshold=top*.2,makeup=target/(threshold*5**(1/3));
  // What gets past the compressor's attack is rounded off by a soft limiter.
  for(let i=0;i<out.length;i++){
    const e=envelope[i];
    out[i]=sat(out[i]*makeup*(e>threshold?threshold*(e/threshold)**(1/3)/e:1)/1.4)*1.4;
  }
  return out;
}

// A chorus after the amp: the signal mixed with a copy through a short delay swept by a slow
// sine, which detunes it back and forth. `phase` is where the sweep starts; two copies half a
// turn apart, one on each side, make the wide stereo shimmer of a 1980s ballad. Amount sets the
// depth and the mix, speed the rate (about 0.3 Hz at 0, 3.3 Hz at 10).
export function chorus(input,rate,{amount=0,speed=4,phase=0}={}){
  const a=clamp(amount,0,10)/10;
  if(!a)return input;
  const hz=.3+clamp(speed,0,10)*.3,base=.0068*rate,sweep=(.0008+.0032*a)*rate;
  const size=Math.ceil(base+sweep)+4,buffer=new Float32Array(size),out=new Float32Array(input.length);
  const wet=.25+.4*a,dry=1-.35*a,step=2*Math.PI*hz/rate;
  for(let n=0;n<input.length;n++){
    buffer[n%size]=input[n];
    const back=base+sweep*.5*(1+Math.sin(step*n+phase)),read=n-back;
    const i=Math.floor(read),f=read-i;
    const at=k=>k<0?0:buffer[((k%size)+size)%size];
    const y=at(i)+f*(at(i+1)-at(i));
    out[n]=dry*input[n]+wet*y;
  }
  return out;
}

// The amp. Gain and tone controls run 0 to 10 like the knobs on a real head. A fuzz pedal sits
// in front when switched on; the clean channel is a different amp altogether.
export function amp(input,rate,rig=RIG){
  if(rig.fuzz)input=fuzz(input,rate,rig.fuzz);
  if(rig.clean)return cleanAmp(input,rate,rig);
  const g=clamp(rig.gain,0,10),F=4,length=input.length;
  const x=Float32Array.from(input);
  // A tight boost in front: cut the lows that turn to mud and push the mids into the preamp.
  filter(x,coeffs('highpass',rig.tight?95:65,rate,.7),
    ...(rig.boost?[coeffs('peak',760,rate,.8,6),coeffs('lowshelf',220,rate,.7,-3)]:[]));
  const q=[.5098,.6013,.9,2.5629];
  const up=q.map(v=>new Biquad(coeffs('lowpass',rate*.45,rate*F,v)));
  const down=q.map(v=>new Biquad(coeffs('lowpass',rate*.45,rate*F,v)));
  const first=10**((6+g*3.4)/20),second=10**((2+g*1.9)/20),bias=Math.tanh(.2);
  const hp1=Math.exp(-2*Math.PI*(rig.tight?90:60)/(rate*F)),lp1=onePole(7500,rate*F),lp2=onePole(5800,rate*F),dc=Math.exp(-2*Math.PI*30/(rate*F));
  let h=0,hx=0,l1=0,l2=0,d=0,dx=0;
  const out=new Float32Array(length);
  for(let i=0;i<length;i++){
    let kept=0;
    for(let j=0;j<F;j++){
      let v=j?0:x[i]*F;
      for(const f of up)v=f.run(v);
      v=sat(v*first+.2)-bias;
      h=hp1*(h+v-hx);hx=v;v=h;
      l1+=lp1*(v-l1);v=l1;
      v=sat(v*second-.12)+.1194;
      d=dc*(d+v-dx);dx=v;v=d;
      l2+=lp2*(v-l2);v=sat(1.4*l2);
      for(const f of down)v=f.run(v);
      if(!j)kept=v;
    }
    out[i]=kept*.5;
  }
  // Tone stack, then a power amp whose supply sags under a hard pick.
  filter(out,coeffs('lowshelf',130,rate,.7,(rig.bass-5)*1.6+1.5),coeffs('peak',650,rate,.75,(rig.mid-5)*1.8),coeffs('highshelf',2800,rate,.7,(rig.treble-5)*1.4));
  let env=0;
  for(let i=0;i<length;i++){
    const a=Math.abs(out[i]);
    env+=(a-env)*(a>env?.01:.0003);
    out[i]=sat(out[i]*1.5/(1+.5*env))*.75;
  }
  filter(out,coeffs('highshelf',4200,rate,.7,(rig.presence-5)*1.3));
  // A closed 4×12: low resonance, a dip in the boxy mids, the speaker's upper-mid bite,
  // and a steep fall above 5 kHz that takes the fizz away.
  return filter(out,coeffs('highpass',70,rate,.9),coeffs('peak',110,rate,1.2,4.5),coeffs('peak',420,rate,1.1,-3.5),
    coeffs('peak',2300,rate,1.4,4),coeffs('peak',4100,rate,2.4,2),coeffs('lowpass',5400,rate,.62),coeffs('lowpass',6800,rate,.9),
    coeffs('peak',8500,rate,1,-6));
}

function bassAmp(input,rate){
  const out=Float32Array.from(input);
  filter(out,coeffs('highpass',45,rate,.7),coeffs('peak',95,rate,.9,2));
  for(let i=0;i<out.length;i++)out[i]=sat(out[i]*3.2)*.6;
  return filter(out,coeffs('peak',800,rate,1,2.5),coeffs('lowpass',2600,rate,.7),coeffs('lowpass',3800,rate,.7));
}

// Freeverb's comb and all-pass network, one tuning per side.
function reverb(input,rate,size=.84,damp=.3){
  const scale=rate/44100;
  return [0,23].map(spread=>{
    const out=new Float32Array(input.length);
    const combs=[1116,1188,1277,1356,1422,1491].map(n=>({buf:new Float32Array(Math.round((n+spread)*scale)),i:0,low:0}));
    const passes=[556,441,341].map(n=>({buf:new Float32Array(Math.round((n+spread)*scale)),i:0}));
    for(let n=0;n<input.length;n++){
      const x=input[n]*.12;
      let y=0;
      for(const c of combs){
        const v=c.buf[c.i];
        c.low=v*(1-damp)+c.low*damp;
        c.buf[c.i]=x+c.low*size;
        c.i=(c.i+1)%c.buf.length;
        y+=v;
      }
      for(const a of passes){
        const v=a.buf[a.i];
        a.buf[a.i]=y+v*.5;
        a.i=(a.i+1)%a.buf.length;
        y=v-y;
      }
      out[n]=y;
    }
    return out;
  });
}
// A darkening ping-pong delay.
function pingPong(input,rate,time,feedback=.34){
  const size=Math.max(1,Math.round(time*rate)),left=new Float32Array(input.length),right=new Float32Array(input.length);
  const a=new Float32Array(size),b=new Float32Array(size),c=onePole(3200,rate);
  let la=0,lb=0;
  for(let n=0;n<input.length;n++){
    const k=n%size,ya=a[k],yb=b[k];
    la+=c*(ya-la);lb+=c*(yb-lb);
    a[k]=input[n]+lb*feedback;
    b[k]=la;
    left[n]=ya;right[n]=yb;
  }
  return [left,right];
}

// Everything to a stereo pair, levelled so the loudest moment peaks a little under full scale.
export function renderRig(performance,seconds,{rig=RIG,feel=FEEL,levels=LEVELS,rate=RATE,kit}={}){
  const length=Math.max(1,Math.ceil(seconds*rate));
  const L=new Float32Array(length),R=new Float32Array(length);
  const add=(data,gain,pan=0)=>{
    if(!gain)return;
    const l=gain*Math.cos((pan+1)*Math.PI/4)*Math.SQRT2,r=gain*Math.sin((pan+1)*Math.PI/4)*Math.SQRT2;
    for(let i=0;i<length;i++){L[i]+=data[i]*l;R[i]+=data[i]*r}
  };
  const rhythmLevel=levels.rhythm/10,leadLevel=levels.lead/10,bassLevel=levels.bass/10;
  // A clean chord is left to ring out; fuzz is gated only once the string has nearly stopped,
  // to keep its sustain; high gain is gated tight so palm mutes read as rhythm.
  const shut=rig.clean?null:rig.fuzz?{threshold:-48,release:.06}:{threshold:-30,release:.012};
  const pedals=(data,phase,share=1)=>chorus(data,rate,{amount:(rig.chorus??0)*share,speed:rig.speed??4,phase});
  if(performance.rhythm.length && rhythmLevel){
    const takes=[0,1].map(take=>rhythmTrack(performance.rhythm,length,rate,take));
    const sides=[rig,{...rig,mid:clamp(rig.mid+.6,0,10)}].map((setting,k)=>{
      const out=amp(takes[k],rate,setting);
      // Each side's chorus sweeps half a turn from the other's, for a wide stereo chorus.
      return pedals(shut?gate(out,takes[k],rate,shut):out,k*Math.PI);
    });
    const [left,right]=sides;
    add(left,.5*rhythmLevel,-.92);add(right,.5*rhythmLevel,.92);
    // A clean ballad sits in a bigger room, which the reverb knob sets.
    const roomy=rig.clean?.7+feel.reverb/10:1;
    const room=reverb(left.map((v,i)=>v+right[i]),rate,rig.clean?.8:.7,.45);
    add(room[0],.18*roomy*rhythmLevel,-1);add(room[1],.18*roomy*rhythmLevel,1);
  }
  if(performance.bass.length && bassLevel){
    const di=bassTrack(performance.bass,length,rate);
    add(gate(bassAmp(di,rate),di,rate,{threshold:-40,release:.03}),.42*bassLevel);
  }
  const drumLevel=(levels.drums??6)/10;
  if(performance.drums?.length && drumLevel){
    const [dl,dr]=drumTrack(performance.drums,length,rate,kit);
    for(let i=0;i<length;i++){L[i]+=dl[i]*.62*drumLevel;R[i]+=dr[i]*.62*drumLevel}
    const room=reverb(dl.map((v,i)=>v+dr[i]),rate,.6,.5);
    add(room[0],.22*drumLevel,-1);add(room[1],.22*drumLevel,1);
  }
  const leadRig={...rig,mid:clamp(rig.mid+2,0,10),bass:clamp(rig.bass-1,0,10),tight:false};
  if(performance.lead.length && leadLevel){
    const gain=.62,dry=amp(leadTrack(performance.lead,length,rate,1),rate,leadRig);
    // The lead's chorus is lighter than the rhythm's, spread a little either side of centre.
    if(rig.chorus){add(pedals(dry,0,.6),gain*leadLevel*.5,-.35);add(pedals(dry,Math.PI,.6),gain*leadLevel*.5,.35)}
    else add(dry,gain*leadLevel,-.06);
    const [dl,dr]=pingPong(dry,rate,clamp(performance.beat*1.5,.25,.6));
    const echo=feel.delay/10*.42*gain*leadLevel;
    add(dl,echo,-.8);add(dr,echo,.8);
    const [rl,rr]=reverb(dry,rate,.86,.25);
    const wet=feel.reverb/10*.9*gain*leadLevel;
    add(rl,wet,-1);add(rr,wet,1);
  }
  // Glue: a slow compressor on the mix, then set the peak.
  let env=0,peak=0;
  for(let i=0;i<length;i++){
    const a=Math.max(Math.abs(L[i]),Math.abs(R[i]));
    env+=(a-env)*(a>env?.003:.00008);
    const reduce=env>.3?(.3+(env-.3)/2.5)/env:1;
    L[i]*=reduce;R[i]*=reduce;
    peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));
  }
  const gain=peak?1/peak:0,top=sat(1.1);
  for(let i=0;i<length;i++){L[i]=sat(L[i]*gain*1.1)/top*.94;R[i]=sat(R[i]*gain*1.1)/top*.94}
  // Fade the very end so a ringing chord never stops on a click.
  const fade=Math.min(length,Math.round(rate*.04));
  for(let i=0;i<fade;i++){const k=length-1-i;L[k]*=i/fade;R[k]*=i/fade}
  return [L,R];
}
