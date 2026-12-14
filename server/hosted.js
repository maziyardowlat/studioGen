import { handleArtworkRequest } from './artwork-api.js';
import { handleLabRequest } from './lab-api.js';

// Entry point for a copy of Formant on a public host (Vercel). Two things differ from localhost:
//  · nothing is painted without an invite code, even if INVITE_CODES was never set
//  · pictures come back as JPEG, because the host refuses replies above 4.5 MB
// The platform sits in front of the function, so the address the visitor used is taken from
// the headers it sets. Without that, the same-origin check would compare against an inner URL.
export function publicRequest(request) {
  const url = new URL(request.url);
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
  if (proto === 'https' || proto === 'http') url.protocol = proto + ':';
  // The inner address may carry a port of its own; the visitor's address has only what it names.
  if (host) { url.port = ''; url.host = host; }
  if (url.href === request.url) return request;
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  return new Request(url, { method: request.method, headers: request.headers, ...(hasBody ? { body: request.body, duplex: 'half' } : {}) });
}
export function hostedEnv(source = process.env) {
  const env = { REQUIRE_INVITE: true, IMAGE_FORMAT: 'jpeg' };
  for (const name of ['OPENAI_API_KEY', 'INVITE_CODES', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET']) if (source[name]) env[name] = source[name];
  return env;
}
export const hosted = request => handleArtworkRequest(publicRequest(request), hostedEnv());
// The lab's real pictures are behind the same invite codes and are charged to the same allowance.
export const hostedLab = request => handleLabRequest(publicRequest(request), hostedEnv());
