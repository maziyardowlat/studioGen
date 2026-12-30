const video=document.querySelector('video');
const $=id=>document.getElementById(id);
const start=$('start'), mic=$('mic'), save=$('save'), status=$('status');
let take,url;
function release() {
  clearInterval(take.timer);
  for (const stream of take.streams) for (const track of stream.getTracks()) track.stop();
  take.ctx?.close();
  take=null;
  video.srcObject=null;
  video.hidden=!url;
  $('empty').hidden=!!url;
  video.controls=true;
  video.muted=false;
  if (url) video.src=url;
  save.hidden=!url;
  start.disabled=mic.disabled=false;
  start.classList.remove('active');
  start.textContent='Record screen';
}
function stop() {
  if (take?.recorder?.state==='recording') {
    start.disabled=true;
    start.textContent='Finishing…';
    take.recorder.stop();
  }
}
start.onclick=async()=>{
  if (take) return stop();
  start.disabled=mic.disabled=true;
  const session=take={streams:[]};
  const chunks=[];
  video.pause();
  status.textContent='Choose the tab, window or screen to capture.';
  try {
    const display=await navigator.mediaDevices.getDisplayMedia({
      video:{displaySurface:'browser',frameRate:{ideal:30,max:30}},audio:true,selfBrowserSurface:'exclude'
    });
    session.streams.push(display);
    const [picture]=display.getVideoTracks();
    picture.onended=stop;
    if (mic.checked) {
      status.textContent='Allow microphone access to include your guitar.';
      session.streams.push(await navigator.mediaDevices.getUserMedia({audio:{noiseSuppression:false,autoGainControl:false}}));
    }
    const sources=session.streams.filter(s=>s.getAudioTracks().length);
    let audio=sources.flatMap(s=>s.getAudioTracks());
    if (sources.length>1) {
      const ctx=session.ctx=new AudioContext();
      await ctx.resume();
      const output=ctx.createMediaStreamDestination();
      for (const source of sources) ctx.createMediaStreamSource(source).connect(output);
      session.streams.push(output.stream);
      audio=output.stream.getAudioTracks();
    }
    if (picture.readyState==='ended') throw new Error('Sharing ended.');
    const stream=new MediaStream([picture,...audio]);
    const type=['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
    const recorder=session.recorder=new MediaRecorder(stream,type?{mimeType:type}:{});
    recorder.ondataavailable=e=>{if(e.data.size) chunks.push(e.data);};
    recorder.onerror=()=>{session.failed=true;};
    recorder.onstop=()=>{
      if (!chunks.length) {
        status.textContent='No frames recorded. Try a longer take.';
      } else {
        if (url) URL.revokeObjectURL(url);
        const mime=chunks[0].type || recorder.mimeType;
        save.href=url=URL.createObjectURL(new Blob(chunks,{type:mime}));
        save.download='Formant-'+Date.now()+(mime.includes('mp4')?'.mp4':'.webm');
        status.textContent=session.failed?'Interrupted. Check the partial video.':'Review your take and download it before leaving or recording again.';
      }
      release();
    };
    recorder.start(1000);
    video.controls=false;
    video.muted=true;
    video.srcObject=stream;
    video.hidden=false;
    $('empty').hidden=save.hidden=true;
    video.play().catch(()=>{});
    const from=Date.now();
    $('time').textContent='00:00';
    session.timer=setInterval(()=>{
      const t=Math.floor((Date.now()-from)/1000);
      $('time').textContent=[Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':');
    },500);
    start.disabled=false;
    start.classList.add('active');
    start.textContent='Stop recording';
    const inputs=[display.getAudioTracks().length?'shared audio':'',mic.checked?'mic':''].filter(Boolean);
    status.textContent='Recording '+(inputs.length?'with '+inputs.join(' and '):'video only')+'. Return to Practice and play. Stop sharing when finished.';
  } catch {
    release();
    status.textContent='Recording cancelled or blocked. Check screen and microphone permissions and try again.';
  }
};
if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
  start.disabled=true;
  status.textContent='Screen capture requires a supported desktop browser on HTTPS or localhost.';
}
window.addEventListener('beforeunload',e=>{if(take){e.preventDefault();e.returnValue=true;}});
window.addEventListener('pagehide',()=>{if(take)stop();});
