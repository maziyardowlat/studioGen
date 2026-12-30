import { parseInvites, findInvite, usageStore, usageKey } from './artwork-api.js';
import { melody } from '../src/lesson.js';

export async function coach(request, env, send=fetch) {
  const model = 'gpt-6-luna';
  const invites = parseInvites(env.INVITE_CODES);
  const required = Boolean(env.REQUIRE_INVITE || invites.length);
  const enabled = Boolean(env.OPENAI_API_KEY && (!required || invites.length));
  const error = (message,status) => Response.json({error:message},{status});
  if (request.method==='GET') return Response.json({enabled,invite:required,model});
  if (request.method!=='POST') return error('Use POST.',405);
  if (request.headers.get('origin')!==new URL(request.url).origin) return error('Open Practice on this site.',403);
  if (!enabled) return error('Coaching is unavailable on this server.',503);
  const invite = required && findInvite(invites,request);
  if (required && !invite) return error('Check your Formant invite code.',401);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return error('Expected JSON.',415);
  const raw = await request.text();
  if (raw.length>4000) return error('Too many notes.',413);
  let data;
  try { data=JSON.parse(raw); } catch { return error('Invalid summary.',400); }
  if (data?.confirmed!==true || !Array.isArray(data.misses) || !data.misses.length || data.misses.length>30)
    return error('Play a note and confirm coaching.',400);
  const mistakes = [];
  for (const pair of data.misses) {
    if (!Array.isArray(pair) || pair.length!==2) return error('Invalid note.',400);
    const [index,midi] = pair;
    const n = Number.isInteger(index) && melody[index];
    if (!n || !Number.isInteger(midi) || midi<24 || midi>120 || midi===n.midi) return error('Invalid note.',400);
    const heard = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][midi%12]+(Math.floor(midi/12)-1);
    mistakes.push({bar:n.bar,step:index+1,target:n.name,string:n.string,fret:n.fret,heard});
  }
  let store,key,reserved=false;
  try {
    if (invite) {
      store=usageStore(env);
      key=await usageKey(invite.code);
      const total=await store.add(key,10);
      reserved=true;
      if (total>invite.limit) return error('Insufficient invite allowance.',429);
    }
    const result=await send('https://api.openai.com/v1/responses',{
      method:'POST',signal:AbortSignal.timeout(45000),
      headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model,store:false,reasoning:{effort:'low'},max_output_tokens:640,
        instructions:'Coach a beginner playing Ode to Joy in C on standard guitar. You have only recent pitch errors in order, not timing or actual finger positions. String 1 is high E, string 2 is B. Give a specific correction for the most useful error, then a short repeatable drill using the target bar, string and fret. Fret 0 means open. Never assume the cause or claim you saw or heard the performance. Plain text, under 65 words.',
        input:JSON.stringify(mistakes)})
    });
    if (!result.ok) return error('Luna unavailable. Check model access, billing and rate limits.',502);
    const body=await result.json();
    const tip=body.output?.flatMap(item=>item.content||[]).find(part=>part.type==='output_text')?.text?.trim();
    if (!tip || body.status!=='completed') return error('No complete tip returned. Try again.',502);
    reserved=false;
    return Response.json({tip,model});
  } catch { return error('Could not reach the coach. Try again shortly.',503); }
  finally { if (reserved) await store.add(key,-10).catch(()=>{}); }
}
