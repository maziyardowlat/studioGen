const $=id=>document.getElementById(id);
const clock=seconds=>`${Math.floor(seconds/60).toString().padStart(2,'0')}:${Math.floor(seconds%60).toString().padStart(2,'0')}`;
export function supportedFormat(Recorder=globalThis.MediaRecorder) {
  if(!Recorder?.isTypeSupported)return null;
  return ['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(type=>Recorder.isTypeSupported(type))||null;
}

export class Recorder {
  constructor(renderer,microphone,getSource,band=null) {
    this.renderer=renderer;this.microphone=microphone;this.getSource=getSource;this.band=band;
    this.active=false;this.stopping=false;this.ratio='landscape';this.mime=supportedFormat();this.url=null;
    $('recording-open').addEventListener('click',()=>{this.updateFormat();$('recording-dialog').showModal();});
    for(const button of document.querySelectorAll('[data-ratio]'))button.addEventListener('click',()=>{
      if(this.active||this.stopping)return;this.ratio=button.dataset.ratio;
      for(const choice of document.querySelectorAll('[data-ratio]'))choice.setAttribute('aria-pressed',String(choice===button));
      this.updateFormat();
    });
    $('record-button').addEventListener('click',()=>this.active?this.stop():this.start());
    this.updateFormat();
  }
  updateFormat(){
    const codec=this.mime?.includes('vp9')?'VP9':this.mime?.includes('vp8')?'VP8':'browser codec';
    const reframed=this.ratio==='portrait'&&this.renderer.portraitArtwork?.[this.renderer.currentState?.world]?.reframed;
    $('record-format').textContent=this.mime?`WebM · ${codec} · 30 fps target · ${this.band?.playing?(this.getSource()==='mic'?'band and microphone audio included':'band audio included'):this.getSource()==='mic'?'microphone audio included':'demo recordings are visual only'}${reframed?' · landscape AI reframed for portrait':''}`:'Recording is unavailable here. Open Formant in Chrome with MediaRecorder support.';
    $('record-button').disabled=!this.mime||this.stopping;
  }
  start(){
    if(!this.mime||this.stopping)return;
    if(this.getSource()==='idle'&&!this.band?.playing){$('record-feedback').textContent='Start your microphone, the demo or the band first, then begin recording.';return;}
    if(!this.renderer.canvas.captureStream){$('record-feedback').textContent='Canvas recording is unavailable in this browser. Try Chrome.';return;}
    try{
      if(this.url){URL.revokeObjectURL(this.url);this.url=null;}
      const preview=$('record-preview');if(preview){preview.pause();preview.removeAttribute('src');preview.load();preview.hidden=true;}
      $('download-recording').hidden=true;
      if(this.ratio==='portrait')this.renderer.preparePortrait();
      this.canvas=document.createElement('canvas');this.canvas.width=this.ratio==='portrait'?720:1280;this.canvas.height=this.ratio==='portrait'?1280:720;
      const art=this.ratio==='portrait'?this.renderer.portraitArtwork:this.renderer.artwork;
      this.renderer.draw(this.canvas.getContext('2d',{alpha:false}),this.canvas.width,this.canvas.height,this.renderer.currentState,art);
      this.videoStream=this.canvas.captureStream(30);
      // With the band playing, its sound and the microphone are mixed into one track: a recording keeps only one.
      const mic=this.getSource()==='mic'?this.microphone.stream:null;
      const audio=this.band?.playing?this.band.recordTracks(mic):(mic?.getAudioTracks()||[]).map(track=>track.clone());
      this.stream=new MediaStream([...this.videoStream.getVideoTracks(),...audio]);
      this.recorder=new MediaRecorder(this.stream,{mimeType:this.mime,videoBitsPerSecond:5_000_000,audioBitsPerSecond:128_000});
      this.chunks=[];this.bytes=0;this.failure=false;
      this.recorder.addEventListener('dataavailable',event=>{if(event.data.size){this.chunks.push(event.data);this.bytes+=event.data.size;if(this.bytes>256*1024*1024&&this.active){this.stop();$('record-feedback').textContent='Recording stopped at the local memory limit. Your performance will be ready to download.';}}});
      this.recorder.addEventListener('error',()=>{this.failure=true;this.stop();$('record-feedback').textContent='Recording failed. Please try again in Chrome.';});
      this.recorder.addEventListener('stop',()=>this.finish(),{once:true});
      this.startedAt=performance.now();this.recorder.start(1000);this.active=true;
      $('record-button').textContent='Stop recording';$('record-feedback').textContent='Recording · 00:00';
      for(const button of document.querySelectorAll('[data-ratio]'))button.disabled=true;
      this.updateFormat();
    }catch(error){this.releaseTracks();this.active=false;this.stopping=false;$('record-feedback').textContent='Could not start recording. Try again in Chrome, or select landscape.';this.resetControls();}
  }
  stop(){
    if(!this.active)return;
    this.active=false;this.stopping=true;
    $('record-button').disabled=true;$('record-feedback').textContent='Finishing your recording…';
    if(this.recorder?.state!=='inactive')this.recorder.stop();else this.finish();
  }
  finish(){
    this.releaseTracks();this.active=false;this.stopping=false;
    if(this.chunks.length&&!this.failure){
      const blob=new Blob(this.chunks,{type:this.recorder.mimeType||this.mime});this.url=URL.createObjectURL(blob);
      const download=$('download-recording');download.href=this.url;download.download=`formant-${this.ratio}-${new Date().toISOString().replace(/[:.]/g,'-')}.webm`;download.hidden=false;
      const preview=$('record-preview');preview.src=this.url;preview.hidden=false;
      $('record-feedback').textContent=`Your ${clock((performance.now()-this.startedAt)/1000)} performance is ready · ${(blob.size/1024/1024).toFixed(1)} MB`;
    }else if(!this.failure){$('record-feedback').textContent='No frames were recorded. Start a session and try again.';}
    this.chunks=[];this.resetControls();
  }
  updateTimer(){
    if(!this.active)return;const elapsed=clock((performance.now()-this.startedAt)/1000);
    $('record-feedback').textContent=`Recording · ${elapsed}`;$('recording-open').innerHTML=`<span class="recording-dot"></span> Recording ${elapsed} <span>↗</span>`;
  }
  resetControls(){
    $('record-button').textContent='Start recording';$('recording-open').innerHTML='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/></svg>Capture a performance <span>↗</span>';
    for(const button of document.querySelectorAll('[data-ratio]'))button.disabled=false;
    this.updateFormat();
  }
  releaseTracks(){this.band?.releaseRecording();this.stream?.getTracks().forEach(track=>track.stop());this.videoStream?.getTracks().forEach(track=>track.stop());}
  dispose(){this.stop();this.releaseTracks();if(this.url)URL.revokeObjectURL(this.url);}
}
