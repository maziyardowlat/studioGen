import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

// Only mounted by the loopback development server. No permanent key reaches the page.
export async function stationToken(request, env, send=fetch) {
  const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
  if(request.method!=='POST' || request.headers.get('origin')!==new URL(request.url).origin ||
    request.headers.get('content-type')!=='application/json') return reply({error:'Use the local station.'},403);
  let key=env.GEMINI_API_KEY;
  if (!key) {
    try { key=parseEnv(await readFile('.env','utf8')).GEMINI_API_KEY; } catch { /* Optional configuration */ }
  }
  if(!key) return reply({error:'Add GEMINI_API_KEY to .env, then reconnect. Drums work offline.'},503);
  const model='models/gemini-live-1';
  try {
    const response=await send('https://generativelanguage.googleapis.com/v1beta/auth_tokens',{
      method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(10000),
      body:JSON.stringify({uses:1,newSessionExpireTime:new Date(Date.now()+90000).toISOString(),
        bidiGenerateContentSetup:{model,generationConfig:{responseModalities:['AUDIO']}}})
    });
    if(response.ok) {
      const {name}=await response.json();
      if(name?.startsWith('auth_tokens/')) return reply({token:name,model});
    }
    return reply({error:'Gemini Live authorization failed ('+response.status+'). Check the key and model access.'},502);
  } catch { return reply({error:'Could not reach Gemini Live.'},502); }
}
