// HT-Demucs 6s, StemSplit ONNX export. The worker has no dependency on page
// state so the standalone HTML player can use the same worker via a Blob.
async function runDemucs(){
  const model='https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/49df9b6989cf2150840ea65b0bef77a2e471b678/htdemucs_6s_fp16weights.onnx';
  const runtime='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
  const fail=e=>self.postMessage({error:String(e)});
  try{
    const ort=await import(runtime+'ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths=runtime;
    ort.env.wasm.numThreads=1;
    const response=await fetch(model,{cache:'force-cache'});
    if(!response.ok)throw Error('Model download failed: '+response.status);
    const bytes=new Uint8Array(136428532);
    const reader=response.body.getReader();
    let offset=0,percent=-1;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      bytes.set(value,offset);offset+=value.length;
      const progress=Math.floor(offset*100/bytes.length);
      if(progress!==percent)self.postMessage({status:'Loading instrument model · '+progress+'%'});
      percent=progress;
    }
    if(offset!==bytes.length)throw Error('Incomplete model');
    self.postMessage({status:'Preparing six instruments…'});
    const session=await ort.InferenceSession.create(bytes,{graphOptimizationLevel:'disabled'});
    self.onmessage=async({data})=>{
      try{
        const mix=new ort.Tensor('float32',data,[1,2,343980]);
        const {stems}=await session.run({mix});
        const samples=stems.data;
        self.postMessage({samples},[samples.buffer]);
        mix.dispose();stems.dispose();
      }catch(e){fail(e)}
    };
    self.postMessage({ready:true});
  }catch(e){fail(e)}
}

// The model returns drums, bass, other, vocals, guitar, piano, each in stereo.
const stemOrder=[5,1,4,0,3,2];
const segment=343980, overlap=segment/4, stride=segment-overlap;
export function separateSong(audio,signal,report){
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(new Blob(['('+runDemucs.toString()+')()'],{type:'text/javascript'}));
    const worker=new Worker(url);
    const finish=(error,result)=>{
      worker.terminate();URL.revokeObjectURL(url);
      signal.removeEventListener('abort',cancel);
      if(error)reject(error);else resolve(result);
    };
    const cancel=()=>finish(new DOMException('Cancelled','AbortError'));
    signal.addEventListener('abort',cancel);
    worker.onerror=e=>finish(Error(e.message||'Separation worker stopped'));
    const total=audio.length;
    const chunks=1+Math.max(0,Math.ceil((total-segment)/stride));
    let start=0,stems;
    worker.onmessage=({data})=>{
      try{
        if(data.error)throw Error(data.error);
        if(data.status)return report(data.status);
        if(data.ready)stems=stemOrder.map(()=>new AudioBuffer({numberOfChannels:2,length:total,sampleRate:44100}));
        if(data.samples){
          const length=Math.min(total-start,segment);
          for(let i=0;i<6;i++)for(let ch=0;ch<2;ch++){
            const src=(stemOrder[i]*2+ch)*segment;
            const dest=stems[i].getChannelData(ch);
            for(let j=0;j<length;j++){
              const v=data.samples[src+j];
              if(!Number.isFinite(v))throw Error('Invalid model output');
              const fade=start && j<overlap ? j/overlap : 1;
              dest[start+j]=dest[start+j]*(1-fade)+v*fade;
            }
          }
          if(start+length>=total)return finish(null,stems);
          start+=stride;
        }
        report('Separating instruments · '+(start/stride+1)+' of '+chunks);
        const block=new Float32Array(segment*2);
        for(let ch=0;ch<2;ch++){
          const channel=audio.getChannelData(ch%audio.numberOfChannels);
          block.set(channel.subarray(start,start+segment),ch*segment);
        }
        worker.postMessage(block,[block.buffer]);
      }catch(e){finish(e)}
    };
  });
}

export function stemLevels(stems){
  const step=882;
  const bands=stems.map(stem=>{
    const a=stem.getChannelData(0),b=stem.getChannelData(1);
    const levels=new Float32Array(Math.ceil(a.length/step));
    for(let i=0;i<levels.length;i++){
      let energy=0;
      for(let j=i*step;j<Math.min(a.length,(i+1)*step);j++)energy+=a[j]*a[j]+b[j]*b[j];
      levels[i]=Math.sqrt(energy/(2*step));
    }
    return levels;
  });
  // A shared floor keeps quiet bleed from lighting up every instrument.
  const peaks=bands.map(values=>values.slice().sort()[Math.floor(values.length*.98)]);
  const ref=Math.max(.0001,...peaks);
  bands.forEach((values,i)=>{
    let held=0;
    for(let j=0;j<values.length;j++){
      const energy=Math.max(0,values[j]-ref*.025)/Math.max(ref*.3,peaks[i]);
      held=Math.max(held*.76,Math.min(1,energy));
      values[j]=held;
    }
  });
  return bands;
}
