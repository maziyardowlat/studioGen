import {liveTransfer} from './live-transfer.js';
const shareRecording=liveTransfer(pause);
import { setupStage } from './session-stage.js';
import { setupDemoRecorder } from './demo-recorder.js';
import { extractAAC } from './movie.js';
import { sessionSamples } from './session-samples.js';
import { chorusTone, performanceMap, halfTimeFor, applyFeel, beatMap, estimateKey, timing, harmony, groove, render, wav } from './session-engine.js';
import { parseProgression } from './band.js';

const $=id=>document.getElementById(id);
const tracks=['Original','Drums','Bass','Guitar'].map((name,i)=>{
  const row=document.createElement('div');
  row.className='track';
  row.innerHTML='<label for="vol'+i+'">'+name+'</label><input type="range" id="vol'+i+'" max="100" value="'+[85,50,45,60][i]+'">';
  $('tracks').append(row);
  const track={part:name.toLowerCase(),volume:row.querySelector('input')};
  track.volume.oninput=update;
  for (const key of ['Mute','Solo']) {
    const button=document.createElement('button');
    button.textContent=key;
    button.setAttribute('aria-label',key+' '+name);
    button.ariaPressed='false';
    button.onclick=()=>{ track[key]=!track[key]; button.ariaPressed=String(track[key]); update(); };
    row.append(button);
  }
  return track;
});
let ctx, original, playing=false, origin=0, nodes=[], peaks=[], busy=false;
const demoOutput=setupDemoRecorder(()=>ctx ||= new AudioContext());
const status=text=>$('status').textContent=text;
const level=t=>t.Mute || (!t.Solo && tracks.some(x=>x.Solo)) ? 0 : +t.volume.value/100;
const stage=setupStage(tracks,level,draw);
function update() {
  draw();
  for (const {gain,track} of nodes) gain.gain.setTargetAtTime(level(track),ctx.currentTime,.012);
}
function mix(context, start, offset) {
  const master=context.createDynamicsCompressor();
  master.threshold.value=-6; master.ratio.value=16; master.attack.value=.002;
  master.connect(context===ctx?demoOutput(context):context.destination);
  return tracks.filter(t=>t.buffer).map(track=>{
    const source=context.createBufferSource(), gain=context.createGain();
    source.buffer=track.buffer; gain.gain.value=level(track);
    source.connect(gain).connect(master); source.start(start,offset);
    return {source,gain,track};
  });
}
function draw() {
  const canvas=$('wave'), g=canvas.getContext('2d'), pos=+$('seek').value;
  stage.draw(pos,playing);
  g.clearRect(0,0,1800,160);
  for (let i=0;i<450;i++) {
    g.fillStyle=original && i/450<pos/original.duration?'#d6ed9b':'#697668';
    const h=peaks[i] || 1;
    g.fillRect(i*4,80-h,3,h*2);
  }
  const time=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  $('clock').value=time(pos)+(original?' / '+time(original.duration):'');
}
draw();
let frame;
function pause() {
  stage.pause();
  cancelAnimationFrame(frame);
  for (const node of nodes) node.source.stop();
  nodes=[]; playing=false; $('play').textContent='Play';
}
function tick() {
  const pos=Math.max(0,ctx.currentTime-origin);
  if (pos>=original.duration) { pause(); $('seek').value=0; }
  else { $('seek').value=pos; frame=requestAnimationFrame(tick); }
  draw();
}
function play() {
  ctx.resume();
  const start=ctx.currentTime+.03;
  const offset=+$('seek').value>=original.duration-.005?0:+$('seek').value;
  nodes=mix(ctx,start,offset);
  origin=start-offset; playing=true; $('play').textContent='Pause'; tick();
}
$('play').onclick=()=>playing?pause():play();
$('seek').oninput=()=>{ if (playing) { pause(); play(); } else draw(); };
function lock(value) {
  busy=value;
  for (const id of ['feel','sounds','breaks','drum-earlier','drum-later','swing','follow','early','late','fast','slow','analyze','composer','invite','demo','file','take','tempo','start','chords','prompt']) $(id).disabled=value;
  for (const id of ['play','seek','generate']) $(id).disabled=value || !original;
  if (isAI() && !available) $('generate').disabled=true;
  $('save').disabled=value || !tracks[1].buffer;
}
const takes=new Map();
const isAI=()=>$('composer').value==='ai';
let available=false, supportsPerformance=false;
$('composer').onchange=async()=>{
  clearBand();
  $('ai-info').hidden=!isAI();
  $('preset-help').hidden=isAI();
  $('generate').textContent=isAI()?'Generate AI take · paid request':'Generate backing tracks';
  available=false;
  lock(false);
  if (!isAI()) return;
  $('availability').textContent='Checking the arranger…';
  try {
    if(location.protocol==='file:') throw Error();
    const response=await fetch('/api/arrange',{cache:'no-store'});
    if(!response.ok) throw Error();
    const config=await response.json();
    supportsPerformance=config.performanceMap===true;
    available=config.enabled;
    $('invite-row').hidden=!config.invite;
    $('availability').textContent=!available?'Configure the server API key and any required invites first.':
      !supportsPerformance?'Basic AI only · No beat map. Restart npm run dev and refresh for performance timing.':
      'Ready · '+config.model+' · Beat map enabled';
    if(available && !original) status('Import a recording or choose Try demo to enable generation.');
  } catch {
    $('availability').textContent='AI needs the updated server. Run PORT=5175 npm run dev and open http://localhost:5175/session.html or use local presets.';
  }
  lock(busy);
};
async function compose(bpm,beats,chords) {
  const prompt=$('prompt').value.trim();
  if (!prompt) throw Error('Describe the groove first.');
  const headers={'Content-Type':'application/json'};
  if (!$('invite-row').hidden) headers['X-Formant-Invite']=$('invite').value.trim();
  status('Composing '+$('take').value+'…');
  const response=await fetch('/api/arrange',{method:'POST',headers,body:JSON.stringify({
    prompt,bpm,chords:chords.map(c=>c.name).join(' '),take:$('take').value,
    bars:Math.ceil((beats.length-1)/4),confirmed:true,
    performance:supportsPerformance?performanceMap(original,beats,halfTimeFor($('feel').value,prompt,bpm),$('breaks').checked):undefined
  })});
  const result=await response.json();
  if (!response.ok) throw Error(result.error || 'Arrangement failed.');
  return result;
}
function clearBand() {
  $('score').textContent='';
  pause();
  for (const t of tracks.slice(1)) {t.buffer=null;t.cues=null;}
  draw();
  $('save').disabled=true;
}
$('demo').onclick=()=>load({demo:true,name:'Piano sketch'});
$('file').onchange=()=>load($('file').files[0]);
let analysis, drumMs=0;
for(const direction of [-1,1]) {
  $(direction<0?'drum-earlier':'drum-later').onclick=async()=>{
    if(busy || !original) return;
    drumMs=Math.max(-250,Math.min(250,drumMs+direction*10));
    $('drum-time').value=drumMs?Math.abs(drumMs)+' ms '+(drumMs<0?'early':'late'):'On beat';
    if(tracks[1].buffer) await generate(true);
  };
}
$('sounds').onchange=()=>{
  if(tracks[1].buffer) generate(true);
  else $('bank-status').textContent=$('sounds').value==='samples'?'Recorded samples load when you generate.':'Offline synthesized instruments.';
};
$('feel').onchange=$('breaks').onchange=()=>{if(tracks[1].buffer) generate(true);};
$('swing').onchange=()=>{if(isAI() && tracks[1].buffer) generate(true);};
function analyzeAudio(audio) {
  const data=audio.getChannelData(0), rate=audio.sampleRate;
  const pulse=timing(data,rate,true);
  const beats=beatMap(pulse,pulse.bpm,pulse.start,audio.duration);
  return {...pulse,chords:harmony(data,rate,pulse.bpm,pulse.start,beats)};
}
function showAnalysis(result) {
  analysis=result;
  drumMs=0;
  $('drum-time').value='On beat';
  $('tempo').value=result.bpm;
  $('start').value=result.start;
  $('chords').value=result.chords;
  $('key').textContent='Estimated key · '+estimateKey(result.chords)+' · 4/4 assumed';
  $('follow').checked=true;
  $('fix').hidden=false;
  $('change').value='';
  status(result.uncertain?'The beat was hard to hear. Try generating a take, then use “Band out of sync?” if needed.':'Beat and chords detected. Describe the sound you want, then generate your band.');
}
function currentBeats() {
  return beatMap(analysis,+$('tempo').value,+$('start').value,original.duration,$('follow').checked);
}
for(const id of ['early','late','fast','slow','analyze','follow']) {
  const adjust=async()=>{
    if(!original || busy) return;
    const replay=Boolean(tracks[1].buffer);
    if(id==='analyze') {
      showAnalysis(analyzeAudio(original));
      $('change').value='Restored automatic timing and chords.';
    } else {
      if(!$('tempo').validity.valid || !$('start').validity.valid || +$('start').value>=original.duration) {
        $('advanced').open=true;
        return status('Check your timing settings or reanalyze the recording.');
      }
      if(id==='follow') {
        $('change').value=$('follow').checked?'Following your playing.':'Using a steady beat.';
      } else {
        const shift=id==='early'||id==='late';
        const field=$(shift?'start':'tempo'), old=+field.value;
        const next=shift?Math.max(0,Math.min(Math.floor((original.duration-.001)*1000)/1000,old+(id==='early'?.05:-.05)))
          :Math.max(40,Math.min(240,old*(id==='fast'?.99:1.01)));
        field.value=next.toFixed(shift?3:2);
        $('change').value=old===+field.value?'Already at the limit.':({
          early:'Moved the band later.',late:'Moved the band earlier.',fast:'Slowed the band down.',slow:'Sped the band up.'
        })[id];
        if(old===+field.value) return;
      }
    }
    if(replay) await generate(true);
  };
  $(id)[id==='follow'?'onchange':'onclick']=adjust;
}

async function load(file) {
  if (!file) return;
  $('file').value='';
  pause(); lock(true); status('Finding the pulse and chords…');
  try {
    if (file.size>300*1024*1024) throw Error('limit');
    ctx ||= new AudioContext();
    let audio;
    if(file.demo) audio=demoAudio(ctx);
    else {
      try { audio=await ctx.decodeAudioData(await file.arrayBuffer()); }
      catch(error) {
        if(!/\.(mov|mp4|m4a)$/i.test(file.name)) throw error;
        // decodeAudioData may detach the original even when decoding fails.
        audio=await ctx.decodeAudioData(extractAAC(await file.arrayBuffer()));
      }
    }
    if (audio.duration>300 || audio.duration<1) throw Error('limit');
    const data=audio.getChannelData(0);
    const result=analyzeAudio(audio);
    takes.clear(); clearBand();
    original=tracks[0].buffer=audio;
    stage.attach(file);shareRecording(file);
    showAnalysis(result);
    $('name').textContent=file.name;
    $('seek').max=audio.duration; $('seek').value=0;
    peaks=Array.from({length:450},(_,i)=>{
      let peak=0;
      for(let j=Math.floor(i*data.length/450);j<(i+1)*data.length/450;j++) peak=Math.max(peak,Math.abs(data[j]));
      return Math.min(79,Math.sqrt(peak)*80);
    });
    draw();

  } catch(e) {
    status(e.message==='limit'?'Choose 1 second to 5 minutes, up to 300 MB.':e.message==='Silent recording'?'No sound detected.':'Could not decode this file. Try exporting its audio as WAV or M4A.');
  } finally { lock(false); }
};
async function generate(reuse=false) {
  if (busy || !original) return;
  const bpm=+$('tempo').value, start=+$('start').value;
  const {chords,unknown}=parseProgression($('chords').value);
  if (!$('tempo').validity.valid || !$('start').validity.valid || start>=original.duration || unknown.length || !chords.length) $('advanced').open=true;
  if (!$('tempo').reportValidity() || !$('start').reportValidity()) return;
  if (start>=original.duration) return status('The first beat must be inside the recording.');
  if (unknown.length || !chords.length) return status('Check chord symbols. Try Em7 A Dmaj7 Bm7.');
  const beats=currentBeats();
  const take=$('take').value;
  const resume=playing;
  pause(); lock(true);
  try {
    const pattern=isAI() ? (reuse?takes.get(take):await compose(bpm,beats,chords))
      : groove($('prompt').value,$('take').selectedIndex);
    const arrangement=isAI() && !$('swing').checked ? {...pattern,swing:0} : pattern;
    const playback=applyFeel(arrangement,$('feel').value,$('prompt').value,$('take').selectedIndex,bpm);
    const recorded=$('sounds').value==='samples';
    if(recorded) $('bank-status').textContent='Loading recorded instruments…';
    const banks=recorded?await sessionSamples():{};
    const missing=Object.keys(banks).filter(key=>!banks[key]);
    $('bank-status').textContent=!recorded?'Offline synthesized instruments.':
      !missing.length?'Recorded · Acoustic kit, fingerstyle bass, clean and muted electric guitar.':
      'Sample downloads unavailable for '+missing.join(', ')+'. Using alternate sounds for those parts.';
    const buffers=[],events=[];
    for (const t of tracks.slice(1)) {
      status('Rendering '+t.part+'…');
      const cues={};events.push(cues);
      buffers.push(await render(t.part,original,{cues,chorus:chorusTone($('prompt').value),follow:$('follow').checked,bpm,start,chords,pattern:playback,banks,beats,drumMs,breaks:$('breaks').checked}));
    }
    buffers.forEach((b,i)=>Object.assign(tracks[i+1],{buffer:b,cues:events[i]}));
    draw();
    if (isAI()) {
      takes.set(take,pattern);
      $('score').textContent=pattern.name+' · '+pattern.bars.length+' bars · '+(pattern.patterns?pattern.patterns+' patterns · ':'Basic AI · ')+playback.swing+'% swing';
    }
    status((pattern.style || 'AI')+' · '+take+(playback.halfTime?' · Half-time':' · Original rhythm')+'. Ready to play.');
    if (resume) play();
  } catch(e) { status(e.message || 'Rendering failed. Try a shorter clip.'); }
  finally { lock(false); }
}
$('generate').onclick=()=>generate();
$('take').onchange=()=>{
  if (!isAI()) return generate();
  clearBand();
  if (takes.has($('take').value)) return generate(true);
  status('Generate this take or return to a previous one. No request sent.');
};
for (const id of ['tempo','start','prompt','chords']) $(id).oninput=()=>{
  if(id==='chords') $('key').textContent='Estimated key · '+estimateKey($('chords').value)+' · 4/4 assumed';
  takes.clear();
  if (tracks[1].buffer) { clearBand(); status('Generate again to hear your changes.'); }
};
$('save').onclick=async()=>{
  pause(); lock(true); status('Mixing stereo WAV…');
  try {
    const output=new OfflineAudioContext(2,original.length,original.sampleRate);
    mix(output,0,0);
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([wav(await output.startRendering())],{type:'audio/wav'}));
    a.download='Formant-'+$('take').value+'.wav'; a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    status('Stereo WAV ready.');
  } catch { status('Export failed. Try a shorter recording.'); }
  finally { lock(false); }
};

// Short original keyboard progression with a half-second lead-in.
function demoAudio(context) {
  const rate=context.sampleRate;
  const audio=context.createBuffer(1,rate*20.5,rate);
  const samples=audio.getChannelData(0);
  const bars=[[57,60,64],[53,57,60],[60,64,67],[55,59,62]];
  for (let beat=0;beat<32;beat++) {
    const offset=Math.round((.5+beat*.625)*rate);
    const notes=bars[Math.floor(beat/4)%4];
    for (let i=0;i<rate*.625 && i+offset<samples.length;i++) {
      const t=i/rate;
      for (const note of notes) {
        const phase=2*Math.PI*440*2**((note-69)/12)*t;
        samples[offset+i]+=.105*Math.min(1,t*250)*Math.exp(-8*t)*
          (Math.sin(phase)+.25*Math.sin(2*phase)+(note===notes[beat%3]?.6*Math.sin(4*phase):0));
      }
    }
  }
  return audio;
}
