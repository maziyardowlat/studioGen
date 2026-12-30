import { missed, resetCoach } from './coach.js';
import { placement, loadTracker } from './fingers.js';
import { detectPitch, noteName } from './pitch.js';
import { bars, melody, neckPoint, validNeck, noteGate } from './lesson.js';

const $ = id => document.getElementById(id);
const video = document.querySelector('video'), svg = $('neck');
const diagram = [[126,55],[930,55],[930,245],[126,245]];
const steps = ['thin high E at the nut (start of the neck)', 'thin high E at the third fret wire',
  'thick low E at the third fret wire', 'thick low E at the nut'];
let corners = [], index = 0, mistakes = 0, camera, mic, audio, timer, preview;
let accept = noteGate(), requestingMic = false;
const stop = stream => stream?.getTracks().forEach(track => track.stop());
const frequency = midi => 440 * 2 ** ((midi-69)/12);

const cells = [];
for (const bar of bars) {
  const group = document.createElement('div');
  group.className = 'measure';
  group.innerHTML = '<span>e\nB</span>';
  for (const _ of bar) {
    const cell = document.createElement('span');
    const {string,fret} = melody[cells.length];
    cell.textContent = string===1 ? fret+'\n ' : ' \n'+fret;
    group.append(cell);
    cells.push(cell);
  }
  $('tab').append(group);
}

function draw() {
  const points = camera ? corners : diagram;
  const height = camera ? 1000*video.videoHeight/video.videoWidth : 300;
  svg.setAttribute('viewBox', '0 0 1000 '+height);
  const setup = points.length < 4;
  svg.classList.toggle('setup',setup);
  $('track').hidden = !camera || setup || !melody[index];
  if ($('track').hidden) stopTracking();
  else if (tracking) $('hint').textContent = 'Checking fingertips…';
  $('view').textContent = camera ? 'MIRRORED CAMERA' : 'FRETBOARD';
  $('guide').textContent = setup ? `Step ${points.length+1}/4 · Tap the ${steps[points.length]}.` :
    camera ? 'Keep the neck still. Realign if the guide shifts.' :
    'The thinnest string is on top. Use camera to mark the same positions on your guitar.';
  const dot = ([x,y],r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e1f9a3" stroke="#18251c" stroke-width="3"/>`;
  if (setup) { svg.innerHTML = points.map(p=>dot(p,10)).join(''); return; }
  const point = (s,f) => neckPoint(points,s,f);
  const line = ([x,y],[a,b],width) => `<line x1="${x}" y1="${y}" x2="${a}" y2="${b}" stroke="#e2e1c9" stroke-width="${width}"/>`;
  const label = ([x,y],text) => `<text x="${x}" y="${y}" fill="#ced7c8" text-anchor="middle" dominant-baseline="middle" font-size="22">${text}</text>`;
  let grid = '';
  for(let s=1;s<=6;s++) {
    grid += line(point(s,0),point(s,3),camera ? 1.5 : .75+s*.45);
    if(!camera) grid += label([62,point(s,0)[1]],'eBGDAE'[s-1]);
  }
  for(let f=0;f<=3;f++) {
    grid += line(point(1,f),point(6,f),f ? 4 : 10);
    if(!camera && f) grid += label([point(1,f-.5)[0],280],f);
  }
  let marker = '';
  if (melody[index]) {
    const {string,fret} = melody[index];
    const p = point(string,fret ? fret-.32 : 0);
    marker = dot(p, camera ? 16 : 23) + `<text x="${p[0]}" y="${p[1]}" text-anchor="middle" dominant-baseline="central" font-size="22" font-weight="bold" fill="#152015">${fret}</text>`;
  }
  svg.innerHTML = `<g opacity="${camera ? .35 : .65}">${grid}</g>${marker}<g id="tips"></g>`;
}

function render(message, error=false) {
  const n = melody[index];
  $('step').textContent = n ? `BAR ${n.bar} / 8　·　NOTE ${index+1} / ${melody.length}` : 'LESSON COMPLETE';
  document.querySelector('progress').max = melody.length;
  document.querySelector('progress').value = index;
  $('target').textContent = n?.name ?? 'Done!';
  $('position').textContent = n ? (n.string===1?'High E':'B')+' string · '+(n.fret?'Fret '+n.fret:'Open') : 'All 30 notes played';
  $('misses').textContent = mistakes+' wrong '+(mistakes===1?'note':'notes');
  $('feedback').classList.toggle('error',error);
  $('feedback').textContent = message || (n ? 'Play the highlighted note. A zero means no fingers down.' : 'Try again to improve your run.');
  $('mic').textContent = requestingMic ? 'Cancel microphone' : mic ? 'Stop microphone' : n ? 'Start microphone' : 'Play again';
  $('preview').disabled = requestingMic || !!mic || !n;
  cells.forEach((cell,i)=>cell.className = i===index?'current':i<index?'played':'');
  draw();
}

let tracking;
function stopTracking(error = '') {
  clearInterval(tracking?.timer);
  tracking?.model?.close();
  tracking = null;
  $('tips')?.replaceChildren();
  $('track').textContent = 'Track fingers';
  $('fingerCoach').hidden = !error;
  $('hint').textContent = error;
}

$('track').onclick = async () => {
  if (tracking) return stopTracking();
  const session = tracking = {};
  $('track').textContent = 'Stop tracking';
  $('fingerCoach').hidden = false;
  $('hint').textContent = 'Loading hand model…';
  const fail = () => stopTracking('Tracking unavailable. Check your connection and retry, or keep using the mic.');
  try {
    const model = await loadTracker();
    if (session !== tracking) return model.close();
    session.model = model;
    let lastTime, lastMessage;
    session.timer = setInterval(()=>{
      if (document.hidden || video.readyState<2 || lastTime===video.currentTime) return;
      lastTime = video.currentTime;
      try {
        const {landmarks} = model.detectForVideo(video,performance.now());
        const {tips,message} = placement(landmarks,corners,svg.viewBox.baseVal.height,melody[index]);
        $('tips').innerHTML = tips.map(t=>
          `<circle cx="${t.x}" cy="${t.y}" r="20" fill="none" stroke="${t.onTarget?'#caff78':'#76dcff'}" stroke-width="4"/>`
        ).join('');
        // Suppress one-frame changes near the boundary between strings.
        if (message===lastMessage) $('hint').textContent = message;
        lastMessage = message;
      } catch { fail(); }
    },125);
  } catch { if (tracking===session) fail(); }
};

function align() {
  corners = [];
  draw();
}
$('align').onclick = align;
svg.onclick = event => {
  if (!camera || corners.length===4) return;
  const p = new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  corners.push([p.x,p.y]);
  if (corners.length===4 && !validNeck(corners)) {
    align();
    $('guide').textContent = 'Points crossed or too close. Start again at the thin high E on the nut.';
  } else draw();
};
function closeCamera() {
  stop(camera);
  camera = video.srcObject = null;
  video.hidden = $('align').hidden = true;
  $('camera').textContent = 'Use camera';
  align();
}
$('camera').onclick = async () => {
  if (camera) return closeCamera();
  $('camera').disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},aspectRatio:{ideal:16/9}}});
    video.srcObject = stream;
    await video.play();
    camera = stream;
    stream.getVideoTracks()[0].onended = closeCamera;
    video.hidden = $('align').hidden = false;
    $('camera').textContent = 'Camera off';
    align();
  } catch {
    stop(video.srcObject);
    closeCamera();
    $('guide').textContent = 'Camera unavailable. Check browser permissions or follow the diagram.';
  } finally { $('camera').disabled = false; }
};
video.onresize = () => { if(camera) align(); };

const input = $('input');
let micGeneration = 0;
async function listInputs() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const selected = input.value;
    const options = [new Option('System default','')];
    for (const device of devices) {
      if (device.kind==='audioinput' && device.deviceId && device.deviceId!=='default')
        options.push(new Option(device.label || 'Microphone '+options.length,device.deviceId));
    }
    input.replaceChildren(...options);
    if (options.some(option=>option.value===selected)) input.value=selected;
  } catch { /* The default input still works without device enumeration. */ }
}
listInputs();
navigator.mediaDevices?.addEventListener?.('devicechange',listInputs);
function signal(level,message) {
  $('level').firstElementChild.style.width=level+'%';
  $('level').setAttribute('aria-valuenow',level);
  if ($('signal').textContent!==message) $('signal').textContent=message;
}
function silence() {
  micGeneration++;
  requestingMic=false;
  input.disabled=false;
  signal(0,'Mic off');
  clearInterval(timer);
  stop(mic);
  mic = null;
  audio?.close();
  audio = null;
  accept = noteGate();
}
function listen(analyser, samples) {
  analyser.getFloatTimeDomainData(samples);
  let power = 0;
  for (const sample of samples) power += sample*sample;
  const rms = Math.sqrt(power/samples.length);
  const db = Math.round(20*Math.log10(Math.max(rms,1e-5)));
  const pitch = rms >= .001 ? detectPitch(samples,audio.sampleRate) : null;
  const muted = mic.getAudioTracks()[0].muted;
  const label = audio.state!=='running' ? 'Audio suspended · Restart the mic' :
    muted ? 'Input muted · Check your microphone' :
    db < -85 ? 'No signal · Check the input above' :
    !pitch ? 'Very quiet · Move closer' :
    pitch.clarity > .85 ? noteName(pitch.hz) : 'Sound detected · Pick one note';
  signal(Math.max(0,Math.min(100,Math.round((db+85)*1.4))),label+(db < -85 ? '' : ' · '+db+' dB'));
  if (muted || audio.state!=='running') return;
  const midi = accept(pitch?.clarity > .85 ? pitch.hz : 0,performance.now());
  if (midi===undefined) return;
  const heard = noteName(frequency(midi));
  if (midi !== melody[index].midi) {
    mistakes++;
    missed(index,midi);
    render(`Heard ${heard}. Try ${melody[index].name} again.`,true);
    return;
  }
  index++;
  if (index===melody.length) {
    silence();
    render(mistakes ? 'Finished! Restart to practice the melody again.' : 'Every note right on the first try!');
  } else render(`✓ ${heard} correct. `+(melody[index].midi===midi?'Mute, then pick it again.':'Play the next note.'));
}
async function startMic() {
  if (!melody[index]) restart();
  const generation=++micGeneration;
  requestingMic=input.disabled=true;
  render('Allow microphone access in your browser.');
  signal(0,'Connecting…');
  try {
    audio = new AudioContext();
    await audio.resume();
    if (generation!==micGeneration) return;
    const constraints={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
    if (input.value) constraints.deviceId={exact:input.value};
    const stream=await navigator.mediaDevices.getUserMedia({audio:constraints});
    if (generation!==micGeneration) return stop(stream);
    mic=stream;
    requestingMic=input.disabled=false;
    const track=mic.getAudioTracks()[0];
    track.onended=()=>{
      if (generation!==micGeneration) return;
      silence();
      render('Microphone disconnected. Select an input and start again.',true);
    };
    listInputs();
    const analyser=audio.createAnalyser();
    analyser.fftSize=4096;
    audio.createMediaStreamSource(mic).connect(analyser);
    const samples=new Float32Array(analyser.fftSize);
    timer=setInterval(()=>listen(analyser,samples),30);
    render('Listening for a single clear note.');
  } catch (error) {
    if (generation!==micGeneration) return;
    silence();
    const messages={
      NotAllowedError:'Mic blocked. Allow microphone access for this site and try again.',
      NotFoundError:'No microphone found. Connect one and try again.',
      NotReadableError:'Microphone busy. Close other recording apps and try again.',
      OverconstrainedError:'Input unavailable. Choose another microphone.'
    };
    render(messages[error.name] || 'Could not start the mic. Check browser and system permissions.',true);
  }
}
$('mic').onclick = () => {
  if (!mic && !requestingMic) return startMic();
  silence();
  render('Paused. Start the mic to continue.');
};
input.onchange=()=>{
  if (mic) { silence(); startMic(); }
};

function stopPreview() {
  if (!preview) return;
  preview.close();
  preview = null;
  $('mic').disabled = false;
  $('preview').textContent = '▷ Hear melody';
}
$('preview').onclick = () => {
  if (preview) return stopPreview();
  const ctx = preview = new AudioContext();
  $('mic').disabled = true;
  $('preview').textContent = '□ Stop melody';
  let start = ctx.currentTime;
  for (const [i,n] of melody.entries()) {
    const tone = ctx.createOscillator(), gain = ctx.createGain();
    tone.type = 'triangle';
    tone.frequency.value = frequency(n.midi);
    tone.connect(gain).connect(ctx.destination);
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(.18,start+.012);
    tone.start(start);
    start += n.beats*.55;
    gain.gain.exponentialRampToValueAtTime(.0001,start-.02);
    tone.stop(start);
    if (i===melody.length-1) tone.onended = () => { if (preview===ctx) stopPreview(); };
  }
};
function restart() {
  resetCoach();
  stopPreview();
  index = mistakes = 0;
  accept = noteGate();
  render(mic ? 'Listening from the beginning.' : '');
}
$('reset').onclick = restart;
window.addEventListener('pagehide',()=>{ stopPreview(); silence(); closeCamera(); render(); });
render();
