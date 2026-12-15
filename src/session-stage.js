// The audio clock owns the playhead. Find the latest attack even after seeking.
export function stagePulse(events,time) {
  let lo=0,hi=events.length;
  while(lo<hi) {
    const mid=(lo+hi)>>1;
    if(events[mid].at<=time) lo=mid+1;
    else hi=mid;
  }
  const e=events[lo-1];
  return {hit:e?Math.max(0,1-(time-e.at)/.24)**2:0,note:e?.note??48};
}

function paintMusician(canvas,part,cues,time) {
  const g=canvas.getContext('2d'), drum=part==='drums',bass=part==='bass';
  const ink='#191e24', paper='#fff0cd',skin=bass?'#a45536':drum?'#cb7348':'#f0ae76';
  const accent=drum?'#ff9166':bass?'#afc6ff':'#d6ed9b';
  const pulse=key=>stagePulse(cues?.[key]??[],time);
  const {hit,note}=pulse('all'),kick=pulse('kick').hit,hat=pulse('hat').hit,snare=pulse('snare').hit;
  g.setTransform(2,0,0,2,0,0);
  g.lineCap=g.lineJoin='round';
  function oval(x,y,a,b,color,angle=0){
    g.beginPath();g.ellipse(x,y,a,b,angle,0,Math.PI*2);g.fillStyle=color;g.fill();
  }
  function line(color,width,...points){
    g.beginPath();g.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
    g.strokeStyle=color;g.lineWidth=width;g.stroke();
  }
  function box(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  box(0,0,220,242,drum?'#653632':bass?'#303c61':'#304d41');
  g.globalAlpha=.18;
  for(let x=4;x<220;x+=14)box(x,0,3,242,ink);
  g.globalAlpha=1;
  oval(110,108,91,91,accent);
  box(0,197,220,45,ink);
  g.save();g.translate(0,hit*3);
  line(ink,32,83,172,70,215);line(ink,32,117,172,139,215);
  line(ink,72,99,113,99,154);
  line(drum?paper:bass?'#ed814d':'#5269a0',64,99,112,99,152);
  line(skin,18,99,76,99,93);
  g.save();g.translate(99,67);g.rotate(.09+hit*.17);
  oval(0,-9,29,30,ink);
  oval(5,-3,22,26,skin);oval(26,1,5,4,skin);
  oval(-16,-2,6,7,skin);
  if(drum){
    oval(-1,-26,29,18,'#344962');line(ink,7,-26,-18,39,-18);
    line(ink,3,4,-4,10,-4);line(ink,3,20,-4,24,-4);
  }else{
    if(bass)for(let i=0;i<8;i++)oval(-24+i*7,-23-10*Math.sin(i*.45),11,11,ink);
    else {oval(-1,-24,29,19,'#e8754f');line('#ba5237',10,-27,-15,25,-15)}
    line(ink,4,-13,-7,26,-7);oval(7,-4,8,7,ink);oval(23,-4,7,7,ink);
  }
  line(ink,2,11,11,16,12,20,10);g.restore();
  if(drum){
    line(ink,19,75,110,54,143,80,130+snare*15);
    line(ink,19,125,110,148,133,155,112+hat*16);
    line(paper,4,80,130+snare*15,113,95+snare*54);
    line(paper,4,155,112+hat*16,191,76+hat*55);
    oval(80,130+snare*15,9,9,skin);oval(155,112+hat*16,9,9,skin);
    line(ink,5,181,121,181,208);line(ink,4,164,206,181,185,200,206);
    oval(181,132,34,6,ink,hat*.16);oval(181,127,34,5,'#e9ad37',hat*.16);
    box(41,150,76,30,ink);oval(79,150,38,7,paper);box(43,159,70,12,'#498578');
    oval(111,184,43,43,ink);oval(111,184,38+kick*3,38+kick*3,paper);
    oval(111,184,34,34,ink);oval(111,184,9+kick*12,9+kick*12,accent);
  }else{
    line(ink,9,76,87,116,146);
    const fret=139+Math.min(39,Math.abs(note-(bass?25:40))*1.7);
    line(ink,18,123,111,141,154,fret,145-(fret-95)*.39);
    g.save();g.translate(95,145);g.rotate(-.37);
    const body=bass?'#f4cf70':'#ed7959';
    oval(-20,0,40,35,ink);oval(9,0,27,26,ink);
    oval(-20,0,36,31,body);oval(9,0,23,22,body);
    oval(0,0,22,16,paper);box(7,-8,96,16,ink);
    for(let x=16;x<101;x+=9)box(x,-7,1,14,'#937760');
    line(ink,15,101,0,122,-4);
    for(let x=104;x<124;x+=6)oval(x,-11,2,3,paper);
    box(-30,-11,6,22,ink);
    for(let i=0;i<(bass?4:6);i++)box(-26,-5+i*(bass?3:2),132,.7,paper);
    g.restore();
    oval(fret,145-(fret-95)*.39,8,10,skin);
    line(ink,21,74,109,50,134,84,142+hit*(bass?10:23));
    oval(84,142+hit*(bass?10:23),10,9,skin);
  }
  g.restore();
}

// Give the decoder time to produce frames after a seek. Small drift can
// be corrected continuously without interrupting motion.
export function syncStageVideo(video,time,playing,lastSeek,now){
  const target=Math.min(time,video.duration);
  const delta=target-video.currentTime;
  const running=playing && time<video.duration;
  if(!running)video.pause();
  if(video.seeking)return lastSeek;
  if(!running || video.paused || (Math.abs(delta)>.24 && now-lastSeek>900)){
    video.playbackRate=1;
    if(Math.abs(delta)>.015){
      video.currentTime=target;
      lastSeek=now;
    }
  }else{
    const rate=Math.abs(delta)<.035?1:1+Math.max(-.06,Math.min(.06,delta*.5));
    if(Math.abs(video.playbackRate-rate)>.005)video.playbackRate=rate;
  }
  if(running && video.paused && !video.ended)video.play().catch(()=>{});
  return lastSeek;
}

export function setupStage(tracks,level,refresh) {
  const panel=document.getElementById('stage'),toggle=document.getElementById('band-view');
  const video=document.getElementById('band-video'),message=document.getElementById('video-message');
  let url,manual=false,lastSeek=-Infinity;
  const players=tracks.slice(1).map(track=>{
    const button=document.createElement('button'),canvas=document.createElement('canvas');
    canvas.width=440;canvas.height=484;canvas.setAttribute('aria-hidden','true');
    button.type='button';button.ariaPressed='true';
    button.setAttribute('aria-label','Animate '+track.part);
    button.append(canvas,track.part);
    button.onclick=()=>{button.ariaPressed=String(button.ariaPressed!=='true');refresh()};
    panel.append(button);
    return {track,button,canvas};
  });
  toggle.onclick=()=>{
    panel.hidden=!panel.hidden;
    toggle.ariaExpanded=String(!panel.hidden);
    if(panel.hidden)video.pause();
    refresh();
  };
  function attach(file,separate=false){
    if(!separate && manual && file && !file.type?.startsWith('video/') && !/\.(mov|mp4|webm)$/i.test(file.name))return;
    video.pause();
    if(url)URL.revokeObjectURL(url);
    url=null;manual=separate;
    video.removeAttribute('src');video.hidden=true;message.textContent='';
    if(file && (separate || file.type?.startsWith('video/') || /\.(mov|mp4|webm)$/i.test(file.name))){
      url=URL.createObjectURL(file);video.src=url;video.muted=true;
    }
    document.getElementById('pick-video').textContent=url?'Replace video':'Add video';
    video.load();
  }
  video.onloadedmetadata=()=>{
    video.hidden=!video.videoWidth;
    if(video.hidden)message.textContent='No playable video. Try an H.264 MP4.';
    refresh();
  };
  video.onseeked=()=>{if(!video.seeking)refresh()};
  video.onerror=()=>{if(url){video.hidden=true;message.textContent='Try an H.264 MP4 for video.'}};
  const input=document.getElementById('side-video');
  document.getElementById('pick-video').onclick=()=>input.click();
  input.onchange=()=>{if(input.files[0])attach(input.files[0],true);input.value=''};
  document.getElementById('remove-video').onclick=()=>attach(null);
  return {attach,pause:()=>video.pause(),draw(time,playing){
    if(panel.hidden)return;
    if(!video.hidden && video.readyState>=1){
      lastSeek=syncStageVideo(video,time,playing,lastSeek,performance.now());
    }
    for(const {track,button,canvas} of players){
      const active=button.ariaPressed==='true' && level(track)>0;
      paintMusician(canvas,track.part,active?track.cues:null,time);
    }
  }};
}
