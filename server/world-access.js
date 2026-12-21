import {
  parseInvites,
  findInvite,
  usageKey,
  usageStore,
  INVITE_HEADER,
} from "./artwork-api.js";

// Invite allowance is an app-level debit per submitted request, not a quote
// for Google's invoice. No credit is reserved for a lookup or cached replay.
export const worldDebit = 100;
const codes = (env) => parseInvites(env.GEMINI_INVITE_CODES);
export function options(env) {
  const hosted = !!env.REQUIRE_INVITE;
  const protectedKey =
    hosted || !!(env.GEMINI_INVITE_CODES ?? env.INVITE_CODES)?.trim();
  return {
    server: !!env.GEMINI_API_KEY && !protectedKey,
    invite:
      !!env.GEMINI_API_KEY &&
      codes(env).length > 0 &&
      (!hosted || usageStore(env).kind !== "memory"),
    debit: worldDebit / 1000,
    maxSeconds: hosted ? 100 : 300,
  };
}
export function worldAccess(request, env) {
  const url = new URL(request.url);
  const hosted = !!env.REQUIRE_INVITE;
  const opts = options(env);
  const key = request.headers.get("X-Windward-Gemini");
  const code = request.headers.get(INVITE_HEADER);
  const reject = (error, status = 401) => ({
    error: Response.json({ error }, { status }),
  });
  if (hosted && url.protocol !== "https:")
    return reject("Open the secure studio link.", 403);
  if (key !== null) {
    if (code !== null || !/^[-.a-zA-Z0-9_]{16,256}$/.test(key))
      return reject("Check your Gemini API key.");
    return { key };
  }
  if (code !== null) {
    if (!opts.invite)
      return reject(
        "Gemini invites are unavailable here. Use a personal API key.",
        503,
      );
    const invite = findInvite(codes(env), request);
    if (!invite) return reject("Check your Formant invite code.");
    return { key: env.GEMINI_API_KEY, invite };
  }
  if (opts.server) return { key: env.GEMINI_API_KEY };
  return reject("Choose a Gemini API key or Formant invite before generating.");
}
export async function debitWorld(invite, env) {
  const store = usageStore(env),
    id = await usageKey(invite.code);
  const spent = await store.add(id, worldDebit);
  if (spent <= invite.limit) return true;
  await store.add(id, -worldDebit);
  return false;
}
