import { StationLive } from './station-live.js';

export function stationControls(room,getStream) {
  const get = id => document.getElementById(id);
  const panel = get('station-controls'), voice = get('station-voice');
  const input = get('station-request'), feedback = get('station-feedback');
  const cues = [...panel.querySelectorAll('[data-cue]')];
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition, restart, wakeUntil = 0, failures = 0;

  const connect=get('station-live'), style=get('drum-style'), volume=get('drum-volume');
  let live;
  style.onchange=()=>{room.target.groove=style.value;room.target.drummer=1;refresh();};
  volume.oninput=()=>{room.target.volume=Number(volume.value)/100;};
  connect.onclick=async()=>{
    if(live) return live.close();
    if(recognition) stop();
    feedback.textContent='Connecting to Gemini Live…';
    voice.disabled=true;
    connect.textContent='Disconnect Live';
    connect.setAttribute('aria-pressed','true');
    const session=live=new StationLive(room,message=>feedback.textContent=message,refresh,message=>{
      live=null;
      feedback.textContent=message;
      voice.disabled=!Speech;
      connect.textContent='Connect Gemini Live';
      connect.setAttribute('aria-pressed','false');
    });
    try { await session.connect(getStream); }
    catch(error) { session.close(error.message); }
  };
  function refresh() {
    style.value=room.target.groove;
    volume.value=Math.round(room.target.volume*100);
    for (const button of cues) {
      const name = button.dataset.cue;
      if (name !== 'reset') button.setAttribute('aria-pressed', String(room.target[name] > (name==='ships' ? 1 : 0)));
    }
  }
  function run(text) {
    const result = room.command(text);
    feedback.textContent = result || 'Try “blue lights”, “more UFOs” or “reset”.';
    refresh();
    return Boolean(result);
  }
  get('station-form').onsubmit = event => {
    event.preventDefault();
    if (run(input.value)) { input.value=''; input.blur(); }
  };
  for (const button of cues) button.onclick = () => {
    const active = button.getAttribute('aria-pressed')==='true';
    const cue = button.dataset.cue;
    run(cue==='dim' && active ? 'lights on' : (active ? 'stop ' : '') + cue);
  };
  refresh();

  function stop(message='Voice off') {
    clearTimeout(restart);
    const current=recognition;
    recognition=null;
    current?.abort();
    wakeUntil=0;
    voice.textContent='Basic voice';
    voice.setAttribute('aria-pressed','false');
    feedback.textContent=message;
  }
  function listen() {
    const session = recognition = new Speech();
    session.lang='en-US';
    session.continuous=true;
    session.interimResults=false;
    voice.textContent='Stop voice';
    voice.setAttribute('aria-pressed','true');
    feedback.textContent='Starting voice…';
    session.onstart=()=>{
      if (recognition===session) feedback.textContent='Listening for “Astra”';
    };
    session.onresult=event=>{
      if (recognition!==session) return;
      failures=0;
      for (let i=event.resultIndex;i<event.results.length;i++) {
        if (!event.results[i].isFinal) continue;
        const text=event.results[i][0].transcript.trim();
        const wake=text.match(/\b(astra|astro)\b[\s,.!?-]*/i);
        if (!wake && Date.now()>=wakeUntil) continue;
        const request=wake ? text.slice(wake.index+wake[0].length) : text;
        if (!request) {
          wakeUntil=Date.now()+5000;
          feedback.textContent='What should change?';
          continue;
        }
        wakeUntil=0;
        if (/stop listening|voice off/i.test(request)) return stop();
        run(request);
      }
    };
    session.onerror=event=>{
      if (recognition!==session || event.error==='no-speech') return;
      stop('Voice unavailable ('+event.error+'). Type a cue instead.');
    };
    session.onend=()=>{
      if (recognition!==session) return;
      if (performance.now()-started<1500) failures++; else failures=0;
      if (failures>=3) return stop('Voice ended. Try again or type a cue.');
      restart=setTimeout(listen,350);
    };
    const started=performance.now();
    try { session.start(); } catch { stop('Voice could not start. Type a cue instead.'); }
  }
  if (!Speech) {
    voice.disabled=true;
    voice.textContent='Voice unavailable';
  }
  voice.onclick=()=>{
    if (recognition) return stop();
    failures=0;
    listen();
  };
  window.addEventListener('pagehide',()=>{live?.close();if(recognition) stop();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){live?.close();if(recognition) stop();}});
  // The fullscreen element owns its controls, including the theater fallback.
  const stage=get('performance');
  function movePanel() {
    const expanded=document.fullscreenElement===stage || stage.classList.contains('theater-mode');
    const destination=expanded ? stage : get('station-dock');
    if(panel.parentNode!==destination) destination.append(panel);
  }
  document.addEventListener('fullscreenchange', movePanel);
  new MutationObserver(movePanel).observe(stage,{attributes:true,attributeFilter:['class']});
  return { disconnect:()=>live?.close(), show(active) {
    if (!active) live?.close();
    panel.hidden=!active;
    if (!active && recognition) stop();
  }};
}
