import { SELECTABLE_WORLDS as WORLDS, VisualState, demoFeatures, emptyFeatures, clamp } from './engine.js';
import { Microphone, microphoneError } from './audio.js';
import { prepareAllArtwork, thumbnail } from './artwork.js';
import { Renderer } from './renderer.js';
import { Recorder } from './recording.js';
import { ArtworkLibrary } from './artwork-library.js';
import { StationDrums } from './station-drums.js';
import { StationMotion } from './station-motion.js';
import { stationControls } from './station-controls.js';
import { ToneSetup } from './tone-setup.js';

const $=id=>document.getElementById(id);
const state=new VisualState(),mic=new Microphone();
if (new URLSearchParams(location.search).get('world') === 'station') {
  state.world = 'station';
  state.setAutomatic(false);
}
let source='idle',sensitivity=1,demoTime=0,renderer,recording,library,ready=false,starting=false;
state.station = new StationMotion();
const drums=new StationDrums();
let demoAudio;
const stationPanel = stationControls(state.station,async()=>{
  if(source!=='mic') await startMic();
  return mic.stream;
});
const toneSetup=new ToneSetup(mic,()=>({source,ready,starting,recording:Boolean(recording?.active),generating:Boolean(library?.generating)}),startMic,updateControls);
const meter=$('level-meter');for(let i=0;i<30;i++)meter.appendChild(document.createElement('i'));
const cards=new Map();
for(let i=0;i<WORLDS.length;i++){
  const world=WORLDS[i],button=document.createElement('button');button.className='world-card';button.dataset.world=world.id;button.setAttribute('aria-label',`Select ${world.name} and lock this world`);button.setAttribute('aria-pressed',String(i===0));
  button.innerHTML=`<img alt="" /><span class="card-gradient"></span><span class="world-number">0${i+1}</span><span class="selected-indicator" aria-hidden="true">✓</span><div class="world-info"><div><h3>${world.name}</h3><p>${world.subtitle}</p></div><span class="world-arrow" aria-hidden="true">↗</span></div>`;
  button.addEventListener('click',()=>{state.selectWorld(world.id);updateControls();});$('world-grid').appendChild(button);cards.set(world.id,button);
}

async function startMic(){
  if(starting||!ready||library?.generating)return;
  if(source==='mic'){stationPanel.disconnect();drums.stop();if(recording?.active)recording.stop();source='idle';updateControls();await mic.stop();return;}
  if(recording?.active){showError('Stop your recording before changing the audio source.');return;}
  starting=true;$('input-error').hidden=true;updateControls();
  try{
    mic.cancelEcho=!state.automatic && (state.nextWorld||state.world)==='station';
    const success=await mic.start();
    if(success){source='mic';demoTime=0;const track=mic.stream.getAudioTracks()[0];track.addEventListener('ended',()=>{if(source==='mic'){stationPanel.disconnect();source='idle';recording?.stop();mic.stop();showError('Your microphone disconnected. Reconnect it and start the microphone again.');updateControls();}},{once:true});}
  }catch(error){showError(microphoneError(error));}
  finally{starting=false;updateControls();}
}
function showError(message){$('input-error').textContent=message;$('input-error').hidden=false;}
async function toggleDemo(){
  if(!ready||starting||library?.generating)return;
  if(mic.response.toneLearning.capture){showError('Finish or close tone setup before changing the audio source.');return;}
  if(recording?.active){showError('Stop your recording before changing the audio source.');return;}
  if(source==='demo'){source='idle';}
  else{
    stationPanel.disconnect();
    demoAudio ||= new AudioContext({latencyHint:'interactive'});
    await demoAudio.resume();
    await mic.stop();source='demo';demoTime=0;$('input-error').hidden=true;}
  updateControls();
}
function updateControls(){
  stationPanel.show(!state.automatic && (state.queuedWorld || state.nextWorld || state.world) === 'station');
  const micActive=source==='mic',demoActive=source==='demo';
  $('mic-button').classList.toggle('active',micActive);$('mic-button').classList.toggle('busy',starting);$('mic-button').disabled=!ready||starting||Boolean(library?.generating);
  $('mic-button').querySelector('span').textContent=starting?'Connecting…':micActive?'Stop microphone':'Start microphone';
  $('mic-hint').textContent=micActive?'Quiet playing works. Tune the room if needed.':'Built for quiet playing. Input adapts to you.';
  $('demo-button').querySelector('span').textContent=demoActive?'Stop demo':'Explore the demo';$('demo-button').disabled=!ready||starting||Boolean(library?.generating)||Boolean(mic.response.toneLearning.capture);
  $('demo-progress').hidden=!demoActive;
  $('demo-button').querySelector('svg').innerHTML=demoActive?'<path d="M7 7h10v10H7Z"/>':'<path d="m9 6 9 6-9 6Z"/>';
  $('auto-toggle').setAttribute('aria-checked',String(state.automatic));
  $('mode-description').textContent=state.automatic?'Changes follow playing character, even at quiet volume.':'World locked. Enable Auto here or on the stage to resume changes.';
  $('stage-mode').textContent=state.automatic?'AUTO WORLDS':'LOCKED · Enable Auto';$('stage-mode').classList.toggle('locked',!state.automatic);$('stage-mode').setAttribute('aria-pressed',String(state.automatic));$('stage-mode').setAttribute('aria-label',state.automatic?'Automatic worlds enabled; click to lock this world':'World locked; enable automatic world changes');
  $('worlds-mode').textContent=state.automatic?'FIVE WORLDS. ENDLESS POSSIBILITIES.':'MANUAL MODE · YOUR WORLD, YOUR WAY';
  $('fullscreen-mic').textContent=micActive?'Stop microphone':'Start microphone';$('fullscreen-mic').disabled=starting||!ready||Boolean(library?.generating);
  $('fullscreen-demo').textContent=demoActive?'Stop demo':'Play demo';$('fullscreen-demo').disabled=starting||!ready||Boolean(library?.generating)||Boolean(mic.response.toneLearning.capture);
  $('fullscreen-auto').textContent=state.automatic?'Auto: on':'Auto: off';
  $('fullscreen-world').value=state.automatic?'auto':state.queuedWorld||state.nextWorld||state.world;
  $('stage-center').classList.toggle('hidden',source!=='idle'||state.everPlayed||(state.queuedWorld||state.nextWorld||state.world)==='station');
  updateWorld();
}
function updateWorld(){
  const displayed=state.nextWorld&&state.transition>.5?state.nextWorld:state.world;
  const world=WORLDS.find(world=>world.id===displayed);
  const generated=renderer?.artwork[displayed]?.generated;
  document.querySelector('.artwork-note').innerHTML=displayed==='station'?'✧ Alien radio <span>·</span> Night shift':generated?'✧ Prepared AI artwork <span>·</span> OpenAI':'<svg viewBox="0 0 24 24"><path d="m4 17 4-5 4 3 4-8 4 10M4 5h16v14H4Z"/></svg> Procedural artwork study <span>·</span> 01';
  $('scene-name').textContent=state.nextWorld?`${WORLDS.find(w=>w.id===state.world).name} → ${WORLDS.find(w=>w.id===state.nextWorld).name}`.toUpperCase():world.name.toUpperCase();
  for(const [id,card] of cards)card.setAttribute('aria-pressed',String(id===(state.queuedWorld||state.nextWorld||state.world)));
}
function toggleAuto(){state.setAutomatic(!state.automatic);updateControls();}
$('mic-button').addEventListener('click',startMic);$('fullscreen-mic').addEventListener('click',startMic);
$('demo-button').addEventListener('click',toggleDemo);$('fullscreen-demo').addEventListener('click',toggleDemo);
$('auto-toggle').addEventListener('click',toggleAuto);$('fullscreen-auto').addEventListener('click',toggleAuto);$('stage-mode').addEventListener('click',toggleAuto);
function calibrateRoom(){if(source==='mic'&&!recording?.active){mic.calibrate();$('input-error').hidden=true;}}
$('calibrate-button').addEventListener('click',calibrateRoom);$('fullscreen-calibrate').addEventListener('click',calibrateRoom);
$('effects-strength').addEventListener('input',event=>{if(renderer)renderer.effectsStrength=Number(event.target.value);$('effects-value').textContent=Number(event.target.value).toFixed(1)+'×';event.target.style.background=`linear-gradient(to right,#d7e3ad ${(Number(event.target.value)-.5)/2*100}%,#3b4431 ${(Number(event.target.value)-.5)/2*100}%)`;});
function updateSensitivity(event){sensitivity=Number(event.target.value);$('sensitivity-value').textContent=sensitivity.toFixed(2).replace(/0$/,'')+'×';for(const id of ['sensitivity','fullscreen-sensitivity']){$(id).value=sensitivity;$(id).style.background=`linear-gradient(to right,#d7e3ad ${(sensitivity-.25)/2.75*100}%,#3b4431 ${(sensitivity-.25)/2.75*100}%)`;}}
$('sensitivity').addEventListener('input',updateSensitivity);$('fullscreen-sensitivity').addEventListener('input',updateSensitivity);
$('fullscreen-world').addEventListener('change',event=>{if(event.target.value==='auto')state.setAutomatic(true);else state.selectWorld(event.target.value);updateControls();});
function updateFullscreenUI(){const full=!!document.fullscreenElement||$('performance').classList.contains('theater-mode');document.body.classList.toggle('performance-expanded',full);$('fullscreen-button').setAttribute('aria-label',full?'Exit fullscreen':'Enter fullscreen');$('fullscreen-button').title=full?'Exit fullscreen (F)':'Fullscreen (F)';renderer?.resize();}
async function toggleFullscreen(){if(document.fullscreenElement){await document.exitFullscreen();}else if($('performance').classList.contains('theater-mode')){$('performance').classList.remove('theater-mode');}else{try{await $('performance').requestFullscreen();}catch{$('performance').classList.add('theater-mode');}}updateFullscreenUI();}
$('fullscreen-button').addEventListener('click',toggleFullscreen);$('fullscreen-exit').addEventListener('click',toggleFullscreen);
document.addEventListener('fullscreenchange',updateFullscreenUI);
function hideControls(){const hidden=$('performance').classList.toggle('controls-hidden');$('hide-controls').setAttribute('aria-label',hidden?'Show overlays':'Hide overlays');}
$('hide-controls').addEventListener('click',hideControls);$('reveal-controls').addEventListener('click',hideControls);
document.addEventListener('keydown',event=>{if(event.target.matches('input,textarea')||document.querySelector('dialog[open]')||event.metaKey||event.ctrlKey||event.altKey)return;if(event.key.toLowerCase()==='f'){event.preventDefault();toggleFullscreen();}if(event.key.toLowerCase()==='h')hideControls();if(event.key==='Escape'&&$('performance').classList.contains('theater-mode')){$('performance').classList.remove('theater-mode');updateFullscreenUI();}});
for(const dialog of document.querySelectorAll('dialog')){dialog.querySelector('.dialog-close').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});}
$('help-button').addEventListener('click',()=>$('help-dialog').showModal());$('help-done').addEventListener('click',()=>$('help-dialog').close());

updateControls();
const station=new Image();
station.src='/station.jpg';
const artwork=await prepareAllArtwork(count=>{$('assets-status').textContent=`Preparing worlds · ${count} / 4`});
await station.decode();
artwork.station={base:station};
const portraitArtwork=await prepareAllArtwork(count=>{$('assets-status').textContent=`Preparing portrait scenes · ${count} / 4`},900,1600);
portraitArtwork.station=artwork.station;
renderer=new Renderer($('visual-canvas'),artwork,portraitArtwork);
library=new ArtworkLibrary(renderer,()=>source==='idle'&&!starting&&!recording?.active,()=>{for(const world of WORLDS)cards.get(world.id).querySelector('img').src=world.id==='station'?station.src:thumbnail(renderer.artwork[world.id]);updateControls();});
await library.restore();ready=true;
recording=new Recorder(renderer,mic,()=>source);updateControls();
$('assets-status').textContent='All five worlds ready';
let last=performance.now(),lastUI=0;
function frame(now){
  const dt=Math.min((now-last)/1000,.1);last=now;
  let features=emptyFeatures();
  if(source==='mic')features=mic.read(sensitivity);
  if(source==='demo'){demoTime+=dt;features=demoFeatures(demoTime);features.level=clamp(features.level*sensitivity);if(demoTime>=60){source='idle';recording?.stop();updateControls();}}
  state.update(features,dt,source!=='idle');
  if (state.world==='station'||state.nextWorld==='station') state.station.update(dt,state,features);
  const inRoom=!state.automatic && (state.queuedWorld||state.nextWorld||state.world)==='station';
  const drumContext=source==='mic'?mic.context:source==='demo'?demoAudio:null;
  drums.update(inRoom && !document.hidden ? drumContext : null,state.station,features,state.time);
  renderer.render(state,dt,recording?.active?recording.canvas:null);
  if(now-lastUI>80){
    const period=drums.tracker.period;
    if(inRoom) $('drum-status').textContent=!state.station.target.drummer?'Select Drummer to join in':!drumContext?'Start microphone or demo':period?'Following · '+Math.round(60/period)+' BPM':'Play a few steady beats…';
    lastUI=now;const bars=Math.round(state.level*30);Array.from(meter.children).forEach((bar,i)=>{bar.classList.toggle('lit',i<bars);bar.classList.toggle('peak',i>25);});meter.setAttribute('aria-valuenow',String(Math.round(state.level*100)));
    $('level-value').textContent=source==='idle'?'— dB':features.rms>.0001?`${Math.round(20*Math.log10(features.rms))} dB`:'−∞ dB';
    const listening=source==='mic';$('listening-dot').parentElement.classList.toggle('active',source!=='idle');
    const room=mic.response.status();
    const character=state.character;
    const tuning=room.phase==='noise'||room.phase==='playing';
    $('calibrate-button').disabled=source!=='mic'||Boolean(recording?.active)||tuning||Boolean(mic.response.toneLearning.capture);$('fullscreen-calibrate').disabled=$('calibrate-button').disabled;
    $('calibrate-button').textContent=tuning?'Tuning…':mic.response.calibrated?'Retune':'Tune room';
    $('room-status').textContent=source==='mic'?(room.phase==='noise'?`Stay quiet · ${room.seconds}s`:room.phase==='playing'?`Play normally · ${room.seconds}s`:room.phase==='learning'?'Settling in · play a few notes':room.phase==='ready'?'Room tuned · quiet volume ready':'Playing level adapted'):'Adapts to your playing';
    $('listening-status').textContent=starting?'Waiting for microphone…':listening?(tuning?room.phase==='noise'?'Measuring room sound':'Learning your normal volume':state.level>.02?'Listening · '+character:'Listening · waiting for sound'):source==='demo'?'Demo is playing':state.everPlayed?'Session resting':'Ready when you are';
    const expanded=!!document.fullscreenElement||$('performance').classList.contains('theater-mode');
    $('stage-live').classList.toggle('active',source!=='idle');$('stage-live').innerHTML=`<span></span>${source==='mic'?(tuning?(room.phase==='noise'?'STAY QUIET':'PLAY NORMALLY')+' · '+room.seconds+'s':'LISTENING · '+character.toUpperCase())+(expanded?' · '+$('level-value').textContent:''):source==='demo'?'DEMO · '+Math.floor(demoTime).toString().padStart(2,'0')+'/60':'PREVIEW'}`;
    $('demo-progress').firstElementChild.style.width=`${demoTime/60*100}%`;updateWorld();recording?.updateTimer();toneSetup.update();
    $('assets-status').textContent=source!=='idle'&&renderer.fps?`All five worlds ready · ${renderer.fps} fps`:'All five worlds ready';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('pagehide',()=>{drums.stop();demoAudio?.close();recording?.dispose();mic.stop();});
