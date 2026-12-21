// Public instrument data only. No recording, notes, prompt or credentials leave the page.
const bankRoot='https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/';
const kitRoot='https://tonejs.github.io/audio/drum-samples/';
const loadedBanks=new Map();
const sampleRequest=async url=>{
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
  if(!response.ok) throw Error('Sample source unavailable');
  return response;
};

export function readSoundfont(text) {
  const clips=new Map();
  // Never evaluate a downloaded script.
  for(const [,letter,acc,octave,data] of text.matchAll(/["']([A-G])([b#]?)(\d)["']\s*:\s*["']data:audio\/(?:mp3|mpeg);base64,([^"']+)["']/g)){
    const pitch=12*(Number(octave)+1)+[9,11,0,2,4,5,7][letter.charCodeAt(0)-65]+(acc==='b'?-1:acc?1:0);
    clips.set(pitch,data);
  }
  return clips;
}

async function decodeClip(ctx,bytes) {
  const sound=await ctx.decodeAudioData(bytes);
  const samples=sound.getChannelData(0);
  let peak=0;
  for(const x of samples) peak=Math.max(peak,Math.abs(x));
  if(peak<.001) throw Error('Empty sample');
  const start=Math.max(0,samples.findIndex(x=>Math.abs(x)>peak*.012)-32);
  const result=ctx.createBuffer(1,samples.length-start,sound.sampleRate);
  const out=result.getChannelData(0);
  for(let i=0;i<out.length;i++) out[i]=samples[start+i]/peak;
  return result;
}

function cachedBank(key,load) {
  if(!loadedBanks.has(key)) loadedBanks.set(key,load().catch(error=>{
    loadedBanks.delete(key);
    throw error;
  }));
  return loadedBanks.get(key);
}

async function pitchedBank(ctx,name,low,high,stride=1) {
  const clips=readSoundfont(await (await sampleRequest(bankRoot+name+'-mp3.js')).text());
  const result=new Map();
  for(let p=low;p<=high;p+=4*stride) {
    await Promise.all(Array.from({length:4},async(_,i)=>{
      const pitch=p+i*stride;
      if(pitch>high || !clips.has(pitch)) return;
      try {
        const bytes=Uint8Array.from(atob(clips.get(pitch)),c=>c.charCodeAt(0));
        result.set(pitch,await decodeClip(ctx,bytes.buffer));
      } catch (error) {
        // Some GM banks have silent clips outside the instrument's register.
        if(stride===1) throw error;
      }
    }));
  }
  if(!result.size) throw Error('No playable notes');
  return result;
}

async function acousticKit(ctx) {
  const entries=await Promise.all(['kick','snare','hihat'].map(async name=>{
    const bytes=await (await sampleRequest(kitRoot+'acoustic-kit/'+name+'.mp3')).arrayBuffer();
    return [name==='hihat'?'hat':name,await decodeClip(ctx,bytes)];
  }));
  return Object.fromEntries(entries);
}

// Decode sparse roots and pitch-shift the nearest usable sample.
export function programSamples(ctx,program) {
  return cachedBank('gm:'+program.bank,()=>pitchedBank(ctx,program.bank,24,104,4));
}

export async function sessionSamples() {
  const ctx=new OfflineAudioContext(1,1,44100);
  const requests={
    drums:()=>acousticKit(ctx),
    bass:()=>pitchedBank(ctx,'electric_bass_finger',28,48),
    guitar:()=>pitchedBank(ctx,'electric_guitar_clean',40,76),
    muted:()=>pitchedBank(ctx,'electric_guitar_muted',40,76)
  };
  const banks={};
  await Promise.all(Object.entries(requests).map(async([name,load])=>{
    try {banks[name]=await cachedBank(name,load);}
    catch {banks[name]=null;}
  }));
  return banks;
}

export function closestSample(bank,note) {
  if(!bank?.size) return null;
  let root=note;
  if(!bank.has(note)) {
    root=[...bank.keys()].reduce((a,b)=>Math.abs(b-note)<Math.abs(a-note)?b:a);
  }
  return {buffer:bank.get(root),rate:2**((note-root)/12)};
}
