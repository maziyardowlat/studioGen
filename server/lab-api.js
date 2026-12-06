// The lab's API, used by the localhost server and by a hosted copy (through server/hosted.js).
//  · GET  /api/lab/config   what is switched on
//  · GET  /api/lab/artist   look up an artist or song and suggest a style from its genres
//  · POST /api/lab/paint    build the prompt for a style picture, a pop-in asset or raw data
// Painting is a dry run unless the request says paid:true AND real pictures are allowed here.
// Without both it returns the prompt and paints nothing, so nothing is spent. Who is allowed:
//  · Where invite codes are in use (always on a hosted copy; on localhost when INVITE_CODES is
//    set), whoever sends a valid code. Each picture is charged to that code's allowance, the
//    same allowance Painted sky draws on.
//  · Otherwise only a local server started with LAB_PAID=on, up to a spending limit for each
//    run of the server (LAB_BUDGET, in dollars).
import { IMAGE_MODEL, SESSION_PRICES, parseInvites, findInvite, usageKey, usageStore, thousandths, allowanceLeft } from './artwork-api.js';
import { stylePrompt, assetPrompt, dataPrompt, cleanData, matchStyle, validStyle, validProfile, validAsset, DATA_VARIANTS } from '../lab/prompts.js';

// A sprite is a square at low quality. The guide lists low at 1024 × 1024 a little above the wide size.
export const LAB_PRICES = { style: SESSION_PRICES.low, data: SESSION_PRICES.low, asset: .006 };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
function access(env) {
  const invites = parseInvites(env.INVITE_CODES), needed = Boolean(env.REQUIRE_INVITE) || invites.length > 0;
  return { invites, needed, on: Boolean(env.OPENAI_API_KEY) && (needed ? invites.length > 0 : env.LAB_PAID === 'on') };
}
// The page can repaint on its own while a demo loops, so the server keeps count and stops at a
// limit. The count starts again when the server does. The amounts are the estimates above.
export const LAB_BUDGET = 1;
const LEDGER = { spent: 0, pictures: 0 };
const budgetOf = env => { const dollars = Number.parseFloat(env.LAB_BUDGET); return Number.isFinite(dollars) && dollars >= 0 ? Math.min(dollars, 20) : LAB_BUDGET; };
const charge = (ledger, dollars, pictures) => { ledger.spent = Math.max(0, Math.round((ledger.spent + dollars) * 1e4) / 1e4); ledger.pictures = Math.max(0, ledger.pictures + pictures); };
const spotifyOn = env => Boolean(env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET);
const AGENT = { 'User-Agent': 'formant-lab/0.1' };
let inFlight = false;

// ── Music lookup ──────────────────────────────────────────────────────────────
// iTunes Search needs no key and answers for songs as well as artists, so it is the default.
// Each genre comes back as one broad word ("Alternative", "Soundtrack").
export async function lookupItunes(query, send = fetch) {
  const ask = async entity => {
    const response = await send(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=${entity}&limit=5`, { headers: AGENT, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('lookup failed');
    return (await response.json()).results || [];
  };
  const [songs, artists] = await Promise.all([ask('song'), ask('musicArtist')]);
  const wanted = query.toLowerCase().trim();
  // A query that is exactly an artist's name means the artist; otherwise the best song match.
  const artist = artists.find(item => item.artistName?.toLowerCase() === wanted);
  const song = songs[0];
  if (!artist && !song) return null;
  const mine = artist ? songs.filter(item => item.artistId === artist.artistId) : [];
  const genres = [...new Set([artist?.primaryGenreName, ...(artist ? mine : [song]).map(item => item.primaryGenreName)].filter(Boolean))];
  const cover = (artist ? mine[0] : song)?.artworkUrl100;
  return { source: 'itunes', name: artist ? artist.artistName : song.artistName, track: artist ? null : song.trackName, genres, artwork: typeof cover === 'string' && /^https:\/\/[a-z0-9-]+\.mzstatic\.com\//.test(cover) ? cover.replace('100x100', '300x300') : null };
}
// Spotify needs an app's client id and secret. Its artist genres are finer ("bedroom pop"), but
// see lab/README.md before relying on it: the field is marked deprecated and the terms restrict
// what its data may be used for.
export async function lookupSpotify(query, env, send = fetch) {
  const token = await send('https://accounts.spotify.com/api/token', { method: 'POST', headers: { Authorization: 'Basic ' + btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials', signal: AbortSignal.timeout(8000) });
  if (!token.ok) throw new Error('Spotify refused the client id and secret.');
  const { access_token: access } = await token.json();
  const response = await send(`https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=artist&limit=1`, { headers: { Authorization: 'Bearer ' + access }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Spotify could not search just now.');
  const artist = (await response.json()).artists?.items?.[0];
  if (!artist) return null;
  return { source: 'spotify', name: artist.name, track: null, genres: Array.isArray(artist.genres) ? artist.genres.slice(0, 8) : [], artwork: null, link: artist.external_urls?.spotify || null };
}
export async function lookupMusic(query, env = {}, send = fetch) {
  let found = null, note = null;
  if (spotifyOn(env)) {
    try { found = await lookupSpotify(query, env, send); } catch (error) { note = error.message; }
    // Spotify can know the artist and still return no genres. iTunes then fills them in.
    if (found && !found.genres.length) { const other = await lookupItunes(found.name, send).catch(() => null); if (other) found = { ...found, genres: other.genres, artwork: other.artwork, source: 'spotify + itunes' }; }
  }
  if (!found) found = await lookupItunes(query, send);
  if (!found) return null;
  return { ...found, ...(note ? { note } : {}), suggestion: matchStyle(found.genres) };
}

// ── Requests ──────────────────────────────────────────────────────────────────
export async function handleLabRequest(request, env = {}, send = fetch, ledger = LEDGER) {
  const url = new URL(request.url), budget = budgetOf(env), allowed = access(env);
  // What has been spent: against the run's limit, or, where codes are in use, what the code has left.
  let account = () => ({ spent: ledger.spent, pictures: ledger.pictures, budget });
  if (url.pathname === '/api/lab/config' && request.method === 'GET') return json({ paid: allowed.on, invite: allowed.needed, model: IMAGE_MODEL, prices: LAB_PRICES, lookup: spotifyOn(env) ? 'spotify' : 'itunes', ...(allowed.needed ? {} : account()) });
  if (url.pathname === '/api/lab/artist' && request.method === 'GET') {
    const query = (url.searchParams.get('q') || '').trim();
    if (query.length < 2 || query.length > 80) return json({ error: 'Type an artist or a song, up to 80 characters.' }, 400);
    try {
      const found = await lookupMusic(query, env, send);
      return found ? json(found) : json({ error: 'Nothing was found for that. Try the artist’s name alone.' }, 404);
    } catch { return json({ error: 'The music lookup could not be reached. Pick a style by hand instead.' }, 502); }
  }
  if (url.pathname !== '/api/lab/paint') return json({ error: 'Not found' }, 404);
  if (request.method !== 'POST') return json({ error: 'Use POST to build a prompt.' }, 405);
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Use the lab page to send this.' }, 403);
  let body;
  try { const text = await request.text(); if (text.length > 4000) return json({ error: 'Request is too large.' }, 413); body = JSON.parse(text); } catch { return json({ error: 'Invalid request.' }, 400); }
  let prompt, job;
  if (body?.kind === 'style') {
    if (!validStyle(body.style) || !validProfile(body.profile)) return json({ error: 'Send a known style and a session profile made of the known words.' }, 400);
    prompt = stylePrompt(body.style, body.profile); job = { size: '1536x1024' };
  } else if (body?.kind === 'asset') {
    if (!validStyle(body.style) || !validAsset(body.asset)) return json({ error: 'Send a known style and a known asset.' }, 400);
    // Transparent backgrounds are listed as a preview feature for this model and need PNG or WebP.
    prompt = assetPrompt(body.style, body.asset); job = { size: '1024x1024', background: 'transparent' };
  } else if (body?.kind === 'data') {
    if (body.variant !== undefined && !Object.hasOwn(DATA_VARIANTS, body.variant)) return json({ error: 'Unknown data layout.' }, 400);
    prompt = dataPrompt(body.data, body.variant); job = { size: '1536x1024' };
  } else return json({ error: 'Choose style, asset or data.' }, 400);
  const price = LAB_PRICES[body.kind];
  // The dry run: this is what the lab does unless paid pictures were switched on by hand.
  if (body.paid !== true || !allowed.on) return json({ dryRun: true, kind: body.kind, prompt, price, ...(body.kind === 'data' ? { data: cleanData(body.data) } : {}) });
  const invite = allowed.needed ? findInvite(allowed.invites, request) : null;
  if (allowed.needed && !invite) return json({ error: 'Real pictures need a valid invite code here.' }, 401);
  if (!invite && ledger.spent + price > budget + 1e-9) return json({ error: `This run’s limit of US$${budget.toFixed(2)} for real pictures is reached. Raise LAB_BUDGET in .env, or restart npm run dev to start the count again.`, ...account() }, 402);
  if (inFlight) return json({ error: 'A picture is already being painted. Wait for it to finish.' }, 409);
  inFlight = true;
  // A host that caps the size of a reply gets smaller files: JPEG for a scene, and WebP for a
  // sprite, because a sprite needs its transparent background.
  const small = env.IMAGE_FORMAT === 'jpeg', format = !small ? 'png' : job.background ? 'webp' : 'jpeg', cost = thousandths(price);
  let store, key, refund = () => charge(ledger, -price, -1);
  try {
    // Counted before it is sent, so a request that times out and may still be billed stays
    // counted. It comes off again only when the image service itself refuses or is unreachable.
    if (invite) {
      let spent;
      try { store = usageStore(env); key = await usageKey(invite.code); spent = await store.add(key, cost); }
      catch { return json({ error: 'The allowance for this invite code could not be checked, so nothing was painted.' }, 503); }
      if (spent > invite.limit) { await store.add(key, -cost).catch(() => {}); return json({ error: 'This invite code has used up its allowance. Ask whoever gave it to you for more.', allowance: { remaining: allowanceLeft(invite, spent - cost) } }, 429); }
      account = () => ({ allowance: { remaining: allowanceLeft(invite, spent) } });
      refund = async () => { spent -= cost; await store.add(key, -cost).catch(() => {}); };
    } else charge(ledger, price, 1);
    const response = await send('https://api.openai.com/v1/images/generations', {
      method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: IMAGE_MODEL, prompt, quality: 'low', n: 1, output_format: format, ...(small ? { output_compression: 85 } : {}), ...job }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!response.ok) {
      await refund();
      // The image service's own 401 means the server's key is wrong. Where codes are in use it
      // is passed on as 502, so the page does not take it for a wrong invite code.
      return json({ error: 'The image service refused the request. Nothing was retried; check your usage before trying again.', prompt, ...account() }, response.status >= 500 || (invite && response.status === 401) ? 502 : response.status);
    }
    const base64 = (await response.json()).data?.[0]?.b64_json;
    if (typeof base64 !== 'string' || !base64.length) return json({ error: 'No usable image came back. Check API usage before retrying.', prompt, ...account() }, 502);
    return json({ dryRun: false, kind: body.kind, prompt, price, model: IMAGE_MODEL, dataURL: `data:image/${format};base64,${base64}`, ...account() });
  } catch (error) {
    const timedOut = error.name === 'TimeoutError';
    if (!timedOut) await refund();
    return json({ error: timedOut ? 'Painting timed out. It may still be billed; check usage before retrying.' : 'The image service could not be reached. Nothing was retried.', prompt, ...account() }, 502);
  }
  finally { inFlight = false; }
}
