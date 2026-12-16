// An MP4 holds one frame size, but a shared screen changes size as you work: a tab shrinks
// when Chrome's sharing bar appears, a window is resized, another surface is picked. After
// the first change QuickTime, Safari and Preview freeze on the opening frame (the top of the
// page) while the sound runs on. So the recording gets a copy at the first frame's size,
// every later frame fitted inside it. Frames drive the copy, not timers, so it keeps going
// while this tab is in the background.
export function steadyFrames(track){
  if(typeof MediaStreamTrackProcessor==='undefined' || typeof MediaStreamTrackGenerator==='undefined' || typeof OffscreenCanvas==='undefined')
    return {track,stop(){}};
  const generator=new MediaStreamTrackGenerator({kind:'video'});
  const abort=new AbortController();
  let canvas,g;
  new MediaStreamTrackProcessor({track}).readable.pipeThrough(new TransformStream({transform(frame,out){
    const w=frame.displayWidth,h=frame.displayHeight;
    if(!canvas){
      canvas=new OffscreenCanvas(Math.max(2,w&~1),Math.max(2,h&~1));
      g=canvas.getContext('2d');
    }
    const scale=Math.min(canvas.width/w,canvas.height/h);
    g.fillStyle='#000';
    g.fillRect(0,0,canvas.width,canvas.height);
    g.drawImage(frame,(canvas.width-w*scale)/2,(canvas.height-h*scale)/2,w*scale,h*scale);
    const timestamp=frame.timestamp;
    frame.close();
    out.enqueue(new VideoFrame(canvas,{timestamp}));
  }}),{signal:abort.signal}).pipeTo(generator.writable,{signal:abort.signal}).catch(()=>{});
  return {track:generator,stop(){abort.abort();generator.stop()}};
}

// A persistent audio bus lets a recording span pauses, seeks and new takes.
export function setupDemoRecorder(getContext,page='Session Band') {
  const button=document.getElementById('record-demo');
  const hint=document.getElementById('record-hint');
  const download=document.getElementById('demo-download');
  let bus,recorder,timer,url;
  function output(ctx){
    if(!bus){
      bus=ctx.createGain();
      bus.connect(ctx.destination);
    }
    return bus;
  }
  const supported=navigator.mediaDevices?.getDisplayMedia && window.MediaRecorder;
  if(!supported){
    button.disabled=true;
    hint.textContent='To record a demo, open this page in Chrome on localhost or HTTPS.';
  }
  function stop(){
    if(!recorder || recorder.state==='inactive')return;
    clearInterval(timer);
    button.disabled=true;
    button.textContent='Saving…';
    recorder.stop();
  }
  button.onclick=async()=>{
    if(recorder)return stop();
    button.disabled=true;
    let screen,audio,ctx,keepAlive,steady;
    const chunks=[];
    let failed=false;
    function finish(message){
      clearInterval(timer);
      steady?.stop();
      if(keepAlive){keepAlive.stop();keepAlive.disconnect();}
      if(audio)bus.disconnect(audio);
      for(const track of [...(screen?.getTracks()??[]),...(audio?.stream.getTracks()??[])])track.stop();
      recorder=null;
      button.disabled=false;
      button.ariaPressed='false';
      button.textContent='Record demo';
      hint.textContent=message;
    }
    try {
      ctx=getContext();
      const resume=ctx.resume();
      // The whole screen by default, so a demo shows everything on it (the page scrolled, other
      // windows, the video beside it); a window or a tab can still be picked instead. The mix
      // comes from the page's own audio, whatever is shared.
      const capture=navigator.mediaDevices.getDisplayMedia({
        video:{displaySurface:'monitor',width:{ideal:1920,max:1920},height:{ideal:1080,max:1080},frameRate:{ideal:30,max:30}},
        audio:false,selfBrowserSurface:'include',monitorTypeSurfaces:'include',surfaceSwitching:'include'
      });
      screen=await capture;
      await resume;
      const video=screen.getVideoTracks()[0];
      if(!video || video.readyState==='ended')return finish('Sharing ended before recording started.');
      audio=ctx.createMediaStreamDestination();
      output(ctx).connect(audio);
      // Web Audio can suspend an idle graph while the captured tab keeps
      // advancing. Keep the recording branch active even before first play.
      keepAlive=ctx.createConstantSource();
      keepAlive.offset.value=0.000001;
      keepAlive.connect(audio);
      keepAlive.start();
      const formats=['video/webm;codecs=vp8,opus','video/webm','video/mp4'];
      if(page==='Transcribe')formats.unshift('video/mp4;codecs=avc1.42E028,mp4a.40.2');
      const mimeType=formats
        .find(type=>MediaRecorder.isTypeSupported(type));
      // WebM follows a change of size; MP4 needs the steady copy.
      if(mimeType?.includes('mp4'))steady=steadyFrames(video);
      const stream=new MediaStream([steady?.track??video,...audio.stream.getAudioTracks()]);
      recorder=new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:8000000});
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.onerror=()=>{failed=true;stop()};
      recorder.onstop=()=>{
        if(!chunks.length)return finish('No video captured. Try recording again.');
        const type=chunks[0].type || recorder.mimeType;
        const ext=type.includes('mp4')?'mp4':'webm';
        if(url)URL.revokeObjectURL(url);
        url=URL.createObjectURL(new Blob(chunks,{type}));
        download.href=url;
        download.download='Formant-demo-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'.'+ext;
        download.textContent='Save '+ext.toUpperCase()+' again';
        download.hidden=false;
        finish(failed?'Recording interrupted. Check the partial video.':'Demo ready. Use the save link if the download didn’t start.');
        download.click();
      };
      video.onended=stop;
      recorder.start(1000);
      const start=Date.now();
      function tickDemo(){
        const seconds=Math.floor((Date.now()-start)/1000);
        button.textContent='Stop · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      }
      tickDemo();
      timer=setInterval(tickDemo,500);
      button.disabled=false;
      button.ariaPressed='true';
      hint.textContent='Recording the '+({monitor:'whole screen',window:'window',browser:'tab'}[video.getSettings().displaySurface]??'screen')+' and the selected mix. Keep the performance visible until you stop.';
    } catch(error){
      finish(error.name==='NotAllowedError'?'Sharing cancelled or blocked. Choose Entire screen to record.':'Couldn’t start recording. Try Chrome on localhost or HTTPS.');
    }
  };
  window.addEventListener('beforeunload',event=>{
    if(recorder){event.preventDefault();event.returnValue=true}
  });
  return output;
}
