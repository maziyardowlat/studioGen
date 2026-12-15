// The AI models that hear the notes of a recording, loaded on first use like the engraver.
// Basic Pitch (Spotify) hears any instrument. Onsets and Frames (Magenta), trained on the MAESTRO
// recordings of concert pianists on a Disklavier, hears only the piano, and far fewer notes
// that were never played: on test pieces rendered on a sampled grand, 0.95 to 0.99 of its notes
// match what was played (onset within 50 ms, same key), against 0.78 to 0.82 for Basic Pitch.
// Each runs in a worker of its own (transcriber-worker.js), so the two copies of TensorFlow.js
// they bring never meet: in one page, the second to load runs on the first one's engine and
// gives wrong pitches or fails to compile. runModel also runs on the page where no worker can
// start (the page opened from Finder).
export const MODELS={
  piano:{name:'Onsets and Frames',rate:16000},
  basic:{name:'Basic Pitch',rate:22050}
};
const BASIC={code:'https://esm.sh/@spotify/basic-pitch@1.0.1?bundle',weights:'https://cdn.jsdelivr.net/gh/spotify/basic-pitch-ts@main/model/model.json'};
const ONSETS={core:'https://esm.sh/@tensorflow/tfjs-core@2.8.6',webgl:'https://esm.sh/@tensorflow/tfjs-backend-webgl@2.8.6',
  code:'https://esm.sh/@magenta/music@1.23.1/es6/transcription.js',
  checkpoint:'https://storage.googleapis.com/magentadata/js/checkpoints/transcription/onsets_frames_uni'};

// Basic Pitch cuts the audio (after 3,840 samples of lead-in) into windows of 43,844 samples,
// 36,164 apart, the last padded out, and joins them with one concat. TensorFlow.js's WebGL
// backend joins more than 16 textures in halves, and a count one past a multiple of 16 (17, 33,
// 49, 65…) leaves a shader it cannot compile: the model threw, and the page fell back to the
// spectral estimate, for about one recording in sixteen. An even count never does.
const LEAD=3840,WINDOW=43844,HOP=36164;
export function basicPitchWindows(samples){
  const size=samples+LEAD;
  let s=0,n=0;
  while(s+WINDOW<=size){n++;s+=HOP}
  while(s<size){n++;s+=HOP}
  return n;
}
// The audio, with silence added at the end where that makes the count of windows even.
export function padForBasicPitch(audio){
  let length=audio.length;
  while(basicPitchWindows(length)%2)length+=2048;
  if(length===audio.length)return audio;
  const padded=new Float32Array(length);
  padded.set(audio);
  return padded;
}

// Onsets and Frames gives each note a velocity, which follows how hard the key was struck but
// spans a narrow band (about 0.25 to 0.55 of full). The score reads a note's level on Basic
// Pitch's scale (about 0.4 to 0.75 for real notes), so the velocities are laid out over that
// range by rank: the loudest note of the recording highest, notes struck alike level alike.
export const PIANO_LEVELS=[.38,.76];
export function pianoLevels(notes){
  const sorted=[...new Set(notes.map(n=>n.velocity))].sort((a,b)=>a-b);
  const rank=new Map(sorted.map((v,i)=>[v,sorted.length>1?i/(sorted.length-1):.5]));
  const [low,high]=PIANO_LEVELS;
  return notes.map(({velocity,...n})=>({...n,level:+(low+(high-low)*rank.get(velocity)).toFixed(3)}));
}

let loadedModel=null;
// The notes of audio (mono, at the model's rate) as {time, pitch, duration, level}.
export async function runModel(model,audio,progress=()=>{}){
  // On a page with no worker, each model brings its own TensorFlow.js, and the second would run
  // on the first one's engine.
  if(typeof WorkerGlobalScope==='undefined'){
    if(loadedModel && loadedModel!==model)throw Error('Reload the page to change the AI model.');
    loadedModel=model;
  }
  return model==='piano'?onsetsAndFrames(audio,progress):basicPitch(audio,progress);
}

async function basicPitch(audio,progress){
  const {BasicPitch,outputToNotesPoly,noteFramesToTime}=await import(BASIC.code);
  const model=new BasicPitch(BASIC.weights),frames=[],onsets=[];
  await model.evaluateModel(padForBasicPitch(audio),(f,o)=>{frames.push(...f);onsets.push(...o)},progress);
  return noteFramesToTime(outputToNotesPoly(frames,onsets,.42,.28,7))
    .map(n=>({time:n.startTimeSeconds,pitch:n.pitchMidi,duration:n.durationSeconds,level:n.amplitude}));
}

async function onsetsAndFrames(audio,progress){
  const tf=await import(ONSETS.core);
  await import(ONSETS.webgl);
  // Magenta makes an OfflineAudioContext as its module loads, and refuses to in a worker. Audio
  // given at 16 kHz never uses it, so for that moment the worker passes for a page. TensorFlow.js
  // and its WebGL backend are loaded first: they need to know they are in a worker.
  const scope=globalThis.WorkerGlobalScope;
  const hide=value=>Object.defineProperty(globalThis,'WorkerGlobalScope',{value,configurable:true,writable:true});
  let magenta;
  if(scope!==undefined){
    globalThis.OfflineAudioContext??=class{};
    hide(undefined);
    try{magenta=await import(ONSETS.code)}finally{hide(scope)}
  }else magenta=await import(ONSETS.code);
  if(tf.getBackend()!=='webgl')await tf.setBackend('webgl').catch(()=>false);
  progress(.1);
  const model=new magenta.OnsetsAndFrames(ONSETS.checkpoint);
  await model.initialize();
  progress(.2);
  try{
    const sequence=await model.transcribeFromAudioBuffer({sampleRate:16000,numberOfChannels:1,length:audio.length,
      duration:audio.length/16000,getChannelData:()=>audio});
    progress(1);
    return pianoLevels(sequence.notes.map(n=>({time:n.startTime,pitch:n.pitch,duration:n.endTime-n.startTime,velocity:n.velocity??80})));
  }finally{model.dispose()}
}
