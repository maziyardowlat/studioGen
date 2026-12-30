import { timing,beatMap } from './session-engine.js';
import { extractAAC } from './movie.js';

// Cache 50 frames/sec so seeking and muted playback show the same envelopes.
export function envelopes(audio){
  const rate=audio.sampleRate, step=Math.round(rate/50);
  const channels=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i));
  const frames=Math.ceil(audio.length/step);
  const bands=Array.from({length:4},()=>new Float32Array(frames));
  const low=1-Math.exp(-2*Math.PI*180/rate);
  const mid=1-Math.exp(-2*Math.PI*2400/rate);
  // Sum powers, not waveforms, to retain sounds panned out of phase.
  for(const samples of channels){
    let bass=0,body=0;
    for(let j=0;j<frames;j++){
      let a=0,b=0,c=0;
      for(let i=j*step;i<Math.min((j+1)*step,audio.length);i++){
        const s=samples[i];
        bass+=low*(s-bass);body+=mid*(s-body);
        a+=(body-bass)**2;b+=bass*bass;c+=(s-body)**2;
      }
      bands[0][j]+=a;bands[1][j]+=b;bands[2][j]+=c;
    }
  }
  let prev=0;
  for(let j=0;j<frames;j++){
    const rms=Math.sqrt((bands[0][j]+bands[1][j]+bands[2][j])/step);
    bands[3][j]=Math.max(0,rms-prev);prev=rms;
    for(let i=0;i<3;i++)bands[i][j]=Math.sqrt(bands[i][j]/step);
  }
  for(const values of bands){
    const sorted=values.slice().sort();
    const ref=Math.max(.001,sorted.at(-1)*.22,sorted[Math.floor(frames*.97)]);
    let held=0;
    for(let j=0;j<frames;j++){
      held=Math.max(held*.79,Math.min(1,values[j]/ref));
      values[j]=held;
    }
  }
  return {bands,interval:step/rate};
}

export async function readRecording(file){
  if(file.size>300*1024*1024)throw Error('Choose a recording under 300 MB.');
  const decoder=new OfflineAudioContext(1,1,44100);
  let audio;
  try{audio=await decoder.decodeAudioData(await file.arrayBuffer())}
  catch{
    try{audio=await decoder.decodeAudioData(extractAAC(await file.arrayBuffer()))}
    catch{throw Error('Could not read this soundtrack. Try WAV, MP3, M4A or a video with audio.')}
  }
  if(audio.duration<1||audio.duration>300)throw Error('Choose 1 second to 5 minutes of music.');
  const levels=envelopes(audio);
  const pulse=new Float32Array(audio.length);
  for(let i=0;i<audio.numberOfChannels;i++){
    const samples=audio.getChannelData(i);
    for(let j=0;j<samples.length;j++)pulse[j]+=Math.abs(samples[j]);
  }
  const analysis=timing(pulse,audio.sampleRate,true);
  return {audio,analysis,...levels,name:file.name.replace(/\.[^.]+$/,''),
    beats:beatMap(analysis,analysis.bpm,analysis.start,audio.duration)};
}

export function recordingFrame(song,time,mode,enabled){
  const j=Math.min(song.bands[0].length-1,Math.floor(time/song.interval));
  const levels=song.bands.map(b=>b[j]<.025?-1:b[j]);
  if(song.split&&enabled)levels.forEach((_,i)=>{if(!enabled[i])levels[i]=-1});
  const k=song.beats.findLastIndex(t=>t<=time);
  const phase=k<0?0:k+(time-song.beats[k])/(song.beats[k+1]-song.beats[k]||1);
  const count=k%4;
  const silent=levels.every(v=>v<0);
  const auto=mode==='auto';
  const pattern=auto?['follow','clap','sway','all'][Math.floor(k/16)%4]:mode;
  let title='Follow the beat',kind='Pulse',hits=[];
  if(silent||k<0){kind='Music';title='Rest'}
  else if(mode==='off'||(auto&&song.analysis.uncertain&&!song.manual)){
    kind='Sound levels';title=(song.labels||['Mids','Bass','Highs','Hits'])[levels.indexOf(Math.max(...levels))];
  }else if(auto && k%16>=12 && song.beats[k+4-count]<song.audio.duration){
    kind=['Clap on 2 & 4','Sway together','Clap every beat','Follow the beat'][Math.floor(k/16)%4]+' in';
    title=String(4-count);
  }else if(pattern==='clap'){
    kind='Clap on 2 & 4';title=count%2?'Clap!':'Ready';hits=[1,3];
  }else if(pattern==='sway'){
    kind='Sway together';title=count<2?'Sway left':'Sway right';
  }else if(pattern==='all'){
    kind='All together';title='Clap every beat';hits=[0,1,2,3];
  }
  return {levels,phase,count,kind,title,hits,show:!silent&&k>=0&&kind!=='Sound levels'};
}
