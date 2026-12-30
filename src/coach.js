const el = id=>document.getElementById(id);
const ask = el('ask'), tip = el('tip'), code = el('code'), auto = el('auto');
let misses=[], pending, ready=false, used=false;
try { code.value=localStorage.getItem('formant.invite') || ''; } catch {}
function update() {
  ask.disabled=!ready || !misses.length || !!pending;
  ask.textContent=pending?'Thinking…':'Coach me';
}
async function review() {
  if (ask.disabled) return;
  if (!code.hidden && !code.value.trim()) {
    tip.textContent='Enter your Formant invite code to get a tip.';
    code.focus();
    return;
  }
  const controller=pending=new AbortController();
  update();
  tip.textContent='Reviewing your recent mistakes…';
  try {
    const response=await fetch('/api/coach',{method:'POST',signal:controller.signal,
      headers:{'Content-Type':'application/json','X-Formant-Invite':code.hidden?'':code.value.trim()},
      body:JSON.stringify({confirmed:true,misses})});
    const data=await response.json();
    if (pending===controller) tip.textContent=data.tip || data.error || 'No tip returned.';
  } catch {
    if (pending===controller) tip.textContent='Could not reach Luna. Try again.';
  } finally {
    if (pending===controller) { pending=null; update(); }
  }
}
ask.onclick=review;
fetch('/api/coach').then(r=>r.json()).then(config=>{
  ready=config.enabled;
  code.hidden=!config.invite;
  auto.disabled=!ready;
  if (!ready) tip.textContent='Luna is unavailable on this server. Local feedback still works.';
  update();
}).catch(()=>{tip.textContent='Could not connect to Luna. Local feedback still works.';});

export function missed(index,midi) {
  misses.push([index,midi]);
  if (misses.length>30) misses.shift();
  update();
  if (auto.checked && !used && misses.length>=2 && !pending) {
    used=true;
    review();
  }
}
export function resetCoach() {
  pending?.abort();
  pending=null;
  misses=[];
  used=false;
  if (ready) tip.textContent='Play a wrong note to unlock a targeted drill.';
  update();
}
