import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handleArtworkRequest, parseInvites, redisStore, INVITE_HEADER, SESSION_PRICES, OUTPUT_PRICES } from '../server/artwork-api.js';
import { publicRequest, hostedEnv } from '../server/hosted.js';
import { createWorker } from '../worker/index.js';

// Fixture values only: neither the key nor the codes exist anywhere else.
const origin = 'https://formant.example', KEY = 'fixture-secret-not-a-real-key';
const SARA = 'fixture-code-sara-1', OMAR = 'fixture-code-omar-2';
const profile = { pace: 'fast', loudness: 'loud', tone: 'heavy', motion: 'still', register: 'low' };
const sky = { profile, quality: 'low', costConfirmed: true };
const world = { world: 'forest', aspect: 'landscape', quality: 'medium', style: '', costConfirmed: true };
const post = (path, body, headers = {}) => new Request(origin + path, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const withCode = code => ({ [INVITE_HEADER]: code });
const image = () => new Response(JSON.stringify({ data: [{ b64_json: 'aW1hZ2U=' }], usage: { output_tokens: 1400 } }));
// A counting store that can be read back, standing in for memory or Redis.
const ledger = () => { const spent = new Map(); return { spent, total: () => [...spent.values()].reduce((sum, value) => sum + value, 0), async add(key, amount) { const total = (spent.get(key) || 0) + amount; spent.set(key, total); return total; } }; };
// A shared copy: one code worth a cent (two low pictures), one worth five dollars.
const shared = (store = ledger()) => ({ OPENAI_API_KEY: KEY, REQUIRE_INVITE: true, INVITE_CODES: `sara:${SARA}:0.01, omar:${OMAR}:5`, USAGE_STORE: store });
const provider = (reply = image) => { const calls = []; const send = async (url, options) => { calls.push(JSON.parse(options.body)); return reply(); }; send.calls = calls; return send; };

test('invite lists keep well-formed entries and drop weak or broken ones', () => {
  assert.deepEqual(parseInvites(`sara:${SARA}:3,\n omar : ${OMAR} : 0.5 `), [{ name: 'sara', code: SARA, limit: 3000 }, { name: 'omar', code: OMAR, limit: 500 }]);
  for (const bad of ['', undefined, 'sara:short:3', `sara:${SARA}:0`, `sara:${SARA}:-2`, `sara:${SARA}:lots`, `sara:${SARA}`, `:${SARA}:3`, `sara:${SARA}:3:extra`, `sara:${'x'.repeat(201)}:3`])
    assert.deepEqual(parseInvites(bad), [], `"${bad}" should give no invites`);
});

test('a hosted copy with no codes set offers no painted pictures and paints none', async () => {
  const env = { OPENAI_API_KEY: KEY, REQUIRE_INVITE: true }, send = provider();
  const config = await (await handleArtworkRequest(new Request(origin + '/api/artwork/config'), env)).json();
  assert.equal(config.configured, false); assert.equal(config.invite, true);
  for (const request of [post('/api/artwork/session', sky), post('/api/artwork/session', sky, withCode(SARA)), post('/api/artwork/generate', world)])
    assert.equal((await handleArtworkRequest(request, env, send)).status, 401);
  assert.equal(send.calls.length, 0);
});

test('configuration says a code is needed without revealing codes, names or the key', async () => {
  const text = await (await handleArtworkRequest(new Request(origin + '/api/artwork/config'), shared())).text(), config = JSON.parse(text);
  assert.equal(config.configured, true); assert.equal(config.invite, true);
  for (const secret of [KEY, SARA, OMAR, 'sara', 'omar']) assert.ok(!text.includes(secret), `config must not contain ${secret}`);
  const local = await (await handleArtworkRequest(new Request(origin + '/api/artwork/config'), { OPENAI_API_KEY: KEY })).json();
  assert.equal(local.invite, false); assert.equal(local.configured, true);
});

test('both paid routes refuse a missing, wrong or near-miss code before any paid request', async () => {
  const store = ledger(), send = provider();
  const attempts = [{}, withCode(''), withCode('fixture-code-nobody'), withCode(SARA.slice(0, -1)), withCode(SARA + 'x'), withCode(SARA.toUpperCase()), withCode('sara')];
  for (const headers of attempts) for (const request of [post('/api/artwork/session', sky, headers), post('/api/artwork/generate', world, headers)]) {
    const response = await handleArtworkRequest(request, shared(store), send), text = await response.text();
    assert.equal(response.status, 401); assert.ok(!text.includes(SARA) && !text.includes(KEY));
  }
  assert.equal(send.calls.length, 0); assert.equal(store.total(), 0);
});

test('a valid code paints one picture and is told what it has left', async () => {
  const store = ledger(), send = provider();
  const response = await handleArtworkRequest(post('/api/artwork/session', sky, withCode(OMAR)), shared(store), send), text = await response.text(), data = JSON.parse(text);
  assert.equal(response.status, 200); assert.equal(send.calls.length, 1);
  assert.equal(data.allowance.remaining, 5 - SESSION_PRICES.low);
  assert.equal(store.total(), Math.round(SESSION_PRICES.low * 1000));
  assert.ok(![...store.spent.keys()].some(key => key.includes(OMAR)), 'the store must not hold the code itself');
  assert.ok(!text.includes(OMAR) && !text.includes(KEY));
});

test('a code stops painting when its allowance is spent, and other codes are unaffected', async () => {
  const store = ledger(), send = provider(), env = shared(store);
  for (let i = 0; i < 2; i++) assert.equal((await handleArtworkRequest(post('/api/artwork/session', sky, withCode(SARA)), env, send)).status, 200);
  const third = await handleArtworkRequest(post('/api/artwork/session', sky, withCode(SARA)), env, send), body = await third.json();
  assert.equal(third.status, 429); assert.equal(body.allowance.remaining, 0); assert.equal(send.calls.length, 2);
  assert.equal(store.total(), 10, 'a refused picture leaves nothing charged');
  // One medium keepsake costs more than the whole of this allowance, so it is refused outright.
  const fresh = ledger();
  assert.equal((await handleArtworkRequest(post('/api/artwork/session', { ...sky, quality: 'medium' }, withCode(SARA)), shared(fresh), send)).status, 429);
  assert.equal(fresh.total(), 0);
  assert.equal((await handleArtworkRequest(post('/api/artwork/session', sky, withCode(OMAR)), env, send)).status, 200);
});

test('the earlier worlds are charged at their own, higher prices', async () => {
  const store = ledger();
  const response = await handleArtworkRequest(post('/api/artwork/generate', { ...world, quality: 'high' }, withCode(OMAR)), shared(store), provider());
  assert.equal(response.status, 200); assert.equal(store.total(), Math.round(OUTPUT_PRICES.high * 1000));
});

test('a picture the provider refuses is not charged; one that times out is', async () => {
  const refused = ledger();
  const response = await handleArtworkRequest(post('/api/artwork/session', sky, withCode(OMAR)), shared(refused), provider(() => new Response('{}', { status: 429 })));
  assert.equal(response.status, 429); assert.equal(refused.total(), 0);
  const timedOut = ledger();
  const late = await handleArtworkRequest(post('/api/artwork/session', sky, withCode(OMAR)), shared(timedOut), async () => { throw Object.assign(new Error('late'), { name: 'TimeoutError' }); });
  assert.equal(late.status, 502); assert.equal(timedOut.total(), 5);
});

test('a bad server key is not reported to the page as a bad invite code', async () => {
  const response = await handleArtworkRequest(post('/api/artwork/session', sky, withCode(OMAR)), shared(), provider(() => new Response('{}', { status: 401 })));
  assert.equal(response.status, 502);
});

test('nothing is painted when the allowance cannot be counted', async () => {
  const send = provider(), broken = { async add() { throw new Error('down'); } };
  const response = await handleArtworkRequest(post('/api/artwork/session', sky, withCode(OMAR)), shared(broken), send);
  assert.equal(response.status, 503); assert.equal(send.calls.length, 0);
  const after = await handleArtworkRequest(post('/api/artwork/session', sky, withCode(OMAR)), shared(), send);
  assert.equal(after.status, 200, 'a failed check must not leave the route locked');
});

test('checking a code spends nothing and answers only for a known code from this site', async () => {
  const store = ledger(), env = shared(store), send = provider();
  const check = headers => handleArtworkRequest(new Request(origin + '/api/artwork/invite', { method: 'POST', headers: { Origin: origin, ...headers } }), env, send);
  const known = await check(withCode(SARA)), body = await known.json();
  assert.equal(known.status, 200); assert.deepEqual(body, { required: true, name: 'sara', remaining: 0.01 });
  assert.equal((await check(withCode('fixture-code-nobody'))).status, 401);
  assert.equal((await check({})).status, 401);
  assert.equal((await check({ ...withCode(SARA), Origin: 'https://attacker.example' })).status, 403);
  assert.equal((await handleArtworkRequest(new Request(origin + '/api/artwork/invite', { headers: withCode(SARA) }), env, send)).status, 405);
  assert.equal(store.total(), 0); assert.equal(send.calls.length, 0);
  await handleArtworkRequest(post('/api/artwork/session', sky, withCode(SARA)), env, send);
  assert.equal((await (await check(withCode(SARA))).json()).remaining, 0.005);
  const local = await handleArtworkRequest(new Request(origin + '/api/artwork/invite', { method: 'POST', headers: { Origin: origin } }), { OPENAI_API_KEY: KEY });
  assert.deepEqual(await local.json(), { required: false });
});

test('a copy with no invite settings paints without a code, as localhost always has', async () => {
  const send = provider(), response = await handleArtworkRequest(post('/api/artwork/session', sky), { OPENAI_API_KEY: KEY }, send), data = await response.json();
  assert.equal(response.status, 200); assert.equal(send.calls.length, 1); assert.ok(!('allowance' in data));
  assert.equal(send.calls[0].output_format, 'png'); assert.ok(!('output_compression' in send.calls[0]));
});

test('a host that asks for JPEG gets JPEG requested and labelled', async () => {
  const send = provider(), response = await handleArtworkRequest(post('/api/artwork/session', sky, withCode(OMAR)), { ...shared(), IMAGE_FORMAT: 'jpeg' }, send), data = await response.json();
  assert.equal(send.calls[0].output_format, 'jpeg'); assert.equal(send.calls[0].output_compression, 85);
  assert.equal(data.dataURL, 'data:image/jpeg;base64,aW1hZ2U=');
});

test('the Redis store counts with one INCRBY and fails loudly on a bad reply', async () => {
  const sent = [];
  const store = redisStore('https://redis.example', 'fixture-token', async (url, options) => { sent.push({ url, options }); return new Response(JSON.stringify({ result: 46 })); });
  assert.equal(await store.add('formant:spent:abc', 41), 46);
  assert.equal(sent[0].url, 'https://redis.example'); assert.equal(sent[0].options.headers.Authorization, 'Bearer fixture-token');
  assert.deepEqual(JSON.parse(sent[0].options.body), ['INCRBY', 'formant:spent:abc', '41']);
  for (const reply of [() => new Response('{}', { status: 500 }), () => new Response(JSON.stringify({ error: 'WRONGPASS' })), () => new Response(JSON.stringify({ result: 'OK' }))])
    await assert.rejects(redisStore('https://redis.example', 'fixture-token', async () => reply()).add('k', 1));
});

test('the hosted entry point always demands a code and passes on only the settings it needs', () => {
  assert.deepEqual(hostedEnv({ OPENAI_API_KEY: KEY, INVITE_CODES: 'x', HOME: '/root', KV_REST_API_URL: 'u', KV_REST_API_TOKEN: 't' }), { REQUIRE_INVITE: true, IMAGE_FORMAT: 'jpeg', OPENAI_API_KEY: KEY, INVITE_CODES: 'x', KV_REST_API_URL: 'u', KV_REST_API_TOKEN: 't' });
  assert.deepEqual(hostedEnv({}), { REQUIRE_INVITE: true, IMAGE_FORMAT: 'jpeg' });
});

test('behind a proxy the request is seen at the address the visitor used', async () => {
  const inner = new Request('http://inner.local/api/artwork/session', { method: 'POST', headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'formant.example', Origin: origin, 'Content-Type': 'application/json', ...withCode(OMAR) }, body: JSON.stringify(sky) });
  const seen = publicRequest(inner);
  assert.equal(seen.url, origin + '/api/artwork/session');
  const response = await handleArtworkRequest(seen, shared(), provider());
  assert.equal(response.status, 200, 'the body and headers must survive the rewrite');
  const direct = new Request(origin + '/api/artwork/config');
  assert.equal(publicRequest(direct), direct);
});

test('the Sites worker demands a code for its API whatever its settings say', async () => {
  let seen = null;
  const worker = createWorker((request, env) => { seen = env; return new Response('ok'); }, {});
  await worker.fetch(new Request(origin + '/api/artwork/config'), { OPENAI_API_KEY: KEY, REQUIRE_INVITE: false });
  assert.equal(seen.REQUIRE_INVITE, true); assert.equal(seen.OPENAI_API_KEY, KEY);
});

test('the upload ignore list keeps secret files off the host', async () => {
  const lines = (await readFile(new URL('../.vercelignore', import.meta.url), 'utf8')).split('\n').map(line => line.trim());
  for (const needed of ['.env', '.env.*']) assert.ok(lines.includes(needed), `${needed} must be ignored`);
});
