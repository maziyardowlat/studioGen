export function youtubeLink(value){
  let url;
  try{url=new URL(value)}catch{return null}
  if(!['https:','http:'].includes(url.protocol))return null;
  const host=url.hostname.replace(/^(www|m|music)\./,'');
  const [,path,arg]=url.pathname.split('/');
  const id=host==='youtu.be'?path:host==='youtube.com'?
    (path==='watch'?url.searchParams.get('v'):['shorts','embed','live'].includes(path)?arg:null):null;
  if(!id||!/^[-\w]{11}$/.test(id))return null;
  const t=url.searchParams.get('t')||url.searchParams.get('start');
  return 'https://www.youtube.com/watch?v='+id+(t&&/^[0-9hms]+$/.test(t)?'&t='+t:'');
}

export function trimCapture(buffer,decoder){
  const rate=buffer.sampleRate;
  let first=buffer.length,last=-1;
  for(let i=0;i<buffer.numberOfChannels;i++){
    const samples=buffer.getChannelData(i);
    first=Math.min(first,samples.findIndex(x=>Math.abs(x)>.001)>>>0);
    last=Math.max(last,samples.findLastIndex(x=>Math.abs(x)>.001));
  }
  if(last<0)throw Error('No sound detected. Enable tab audio and play the video.');
  const start=Math.max(0,first-Math.round(rate*.15));
  const end=Math.min(buffer.length,last+Math.round(rate*.35),start+300*rate);
  const result=decoder.createBuffer(buffer.numberOfChannels,end-start,rate);
  for(let i=0;i<buffer.numberOfChannels;i++)result.copyToChannel(buffer.getChannelData(i).subarray(start,end),i);
  return result;
}

export function setupYoutube(el,{begin,end}){
  const input=el('yt-url'),start=el('yt-start'),finish=el('yt-finish'),cancel=el('yt-cancel');
  const say=text=>el('yt-state').textContent=text;
  const reveal=()=>{if(location.hash==='#youtube')el('youtube').open=true};
  reveal();
  window.addEventListener('hashchange',reveal);
  el('yt-example').onclick=()=>{input.value='https://www.youtube.com/watch?v=SFwckBG8AT4';say('Open the video to cue your passage.')};
  el('yt-open').onclick=()=>{
    const link=youtubeLink(input.value);
    if(!link){say('Paste a valid YouTube video link.');input.focus();return}
    window.open(link,'_blank','noopener,noreferrer');
    say('Pause the video, then share its tab here.');
  };
  start.onclick=async()=>{
    if(!navigator.mediaDevices?.getDisplayMedia||!window.MediaRecorder){
      say('Use desktop Chrome on HTTPS or localhost, or import an audio file.');return;
    }
    try{if(!begin())return}catch(error){say(error.message);return}
    start.disabled=true;
    let stream,timer,clock,recorder,done=false,discard=false,failed=false;
    const release=()=>{
      clearTimeout(timer);clearInterval(clock);
      stream?.getTracks().forEach(track=>track.stop());
    };
    const complete=(message,file)=>{
      if(done)return;
      done=true;
      release();
      start.hidden=start.disabled=false;
      finish.hidden=cancel.hidden=true;
      say(message);
      end(file);
    };
    try{
      stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:{suppressLocalAudioPlayback:false},selfBrowserSurface:'exclude',systemAudio:'exclude'});
      const audio=stream.getAudioTracks()[0],video=stream.getVideoTracks()[0];
      const surface=video?.getSettings().displaySurface;
      if(!audio||(surface&&surface!=='browser')){
        complete('Select the YouTube tab and enable “Share tab audio”.');return;
      }
      recorder=new MediaRecorder(new MediaStream([audio]));
      const chunks=[];
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.onerror=()=>{failed=true;release()};
      recorder.onstop=()=>{
        if(discard)return complete('Recording discarded.');
        if(failed||!chunks.length)return complete('Recording failed. Try sharing the tab again.');
        complete('Recording ready. See transcription progress below.',new File(chunks,'YouTube performance.audio',{type:recorder.mimeType}));
      };
      const stopCapture=()=>{
        if(recorder.state!=='inactive')recorder.stop();
        release();
      };
      video.onended=audio.onended=finish.onclick=stopCapture;
      cancel.onclick=()=>{discard=true;stopCapture()};
      recorder.start(1000);
      start.hidden=true;
      finish.hidden=cancel.hidden=false;
      const since=Date.now();
      const tick=()=>say('Recording · '+Math.floor((Date.now()-since)/1000)+' / 300 s · Play the passage on YouTube.');
      tick();clock=setInterval(tick,1000);
      timer=setTimeout(stopCapture,300000);
    }catch(error){
      complete(error.name==='NotAllowedError'?'Tab sharing cancelled or blocked.':'Could not record tab audio. Try desktop Chrome.');
    }
  };
}
