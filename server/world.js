import { instruments, lessonPrompt, readLessons } from "./lessons.js";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

const label = (s, max) =>
  typeof s === "string" && s.trim().length > 0 && s.length <= max;
const hex = (s) => typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);
export function readWorld(data, duration) {
  if (
    !label(data?.title, 60) ||
    !label(data.mission, 240) ||
    !label(data.listeningNotes, 600) ||
    !Array.isArray(data.discoveries) ||
    data.discoveries.length !== 3 ||
    !hex(data.water) ||
    !hex(data.light) ||
    !label(data.beacon, 50)
  )
    return null;
  const choices = ["sail", "bell", "lantern"];
  const sites = [];
  for (const d of data.discoveries) {
    const effect = choices.indexOf(d?.effect);
    const time = d?.second;
    if (
      effect < 0 ||
      sites[effect] ||
      !Number.isFinite(time) ||
      time < 0 ||
      time >= duration ||
      !label(d.place, 48) ||
      !label(d.action, 45) ||
      !label(d.musicalCue, 130) ||
      !label(d.consequence, 200)
    )
      return null;
    sites[effect] = {
      name: d.place,
      action: d.action,
      time,
      story: d.consequence,
      hint: d.musicalCue,
    };
  }
  const cue = data.finaleSecond;
  if (
    !Number.isFinite(cue) ||
    cue < duration * 0.55 ||
    cue >= duration ||
    !Array.isArray(data.endings) ||
    data.endings.length !== 3 ||
    !data.endings.every((line) => label(line, 200))
  )
    return null;
  return {
    title: data.title,
    mission: data.mission,
    listeningNotes: data.listeningNotes,
    water: data.water,
    light: data.light,
    beacon: data.beacon,
    sites,
    cue,
    endings: data.endings,
  };
}

const active = new Map();
export async function world(
  request,
  env,
  send = fetch,
  folder = ".artifacts/worlds",
) {
  const url = new URL(request.url),
    id = url.searchParams.get("id");
  const error = (message, status) =>
    Response.json({ error: message }, { status });
  if (!/^[a-f0-9]{64}$/.test(id)) return error("Choose a recording.", 400);
  if (
    request.method !== "GET" &&
    (request.method !== "POST" ||
      request.headers.get("origin") !== url.origin ||
      request.headers.get("content-type") !== "application/json")
  )
    return error("Use the local studio.", 403);
  const body =
    request.method === "POST" ? await request.json().catch(() => null) : null;
  let previous;
  const path = join(folder, id + ".json");
  try {
    const saved = JSON.parse(await readFile(path, "utf8"));
    if (body?.upgrade === true && !saved.plan.layout && body.instrument)
      previous = saved;
    else return Response.json({ ...saved, cached: true });
  } catch (e) {
    if (e.code !== "ENOENT")
      return error("Could not read saved world. No request sent.", 500);
  }
  if (request.method === "GET")
    return Response.json({ ready: Boolean(env.GEMINI_API_KEY) });
  if (!env.GEMINI_API_KEY)
    return error(
      "Set GEMINI_API_KEY in .env and restart the local studio.",
      503,
    );
  if (!label(body?.audio, 12800100) || !label(body.direction, 400))
    return error(
      "Choose a recording up to five minutes and enter a direction.",
      400,
    );
  if (!instruments.includes(body.instrument ?? "Auto"))
    return error("Choose an instrument.", 400);
  const wav = Buffer.from(body.audio, "base64");
  if (
    wav.length < 44 ||
    wav.toString("ascii", 0, 4) !== "RIFF" ||
    wav.toString("ascii", 8, 16) !== "WAVEfmt " ||
    wav.readUInt32LE(20) !== 0x10001 ||
    wav.readUInt32LE(24) !== 16000 ||
    wav.readUInt32LE(32) !== 0x100002 ||
    wav.toString("ascii", 36, 40) !== "data" ||
    wav.readUInt32LE(40) !== wav.length - 44
  )
    return error("Invalid listening copy.", 400);
  const duration = (wav.length - 44) / 32000;
  if (duration < 2 || duration > 300)
    return error("Choose 2 seconds to 5 minutes of music.", 400);
  if (active.has(path))
    return error("Already generating this world. Reopen it shortly.", 409);
  active.set(path, true);
  try {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const prompt = lessonPrompt(
      duration,
      body.instrument ?? "Auto",
      body.direction,
    );
    const res = await send(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(90000),
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY,
          "Api-Revision": "2026-05-20",
        },
        body: JSON.stringify({
          model: "gemini-helium",
          store: false,
          generation_config: {
            thinking_level: "minimal",
            max_output_tokens: 2048,
          },
          input: [
            { type: "text", text: prompt },
            { type: "audio", mime_type: "audio/wav", data: body.audio },
          ],
          response_format: { type: "text", mime_type: "application/json" },
        }),
      },
    );
    if (!res.ok)
      return error(
        "Helium returned HTTP " + res.status + ". No automatic retry.",
        502,
      );
    const data = await res.json();
    const text = data.steps
      .findLast((s) => s.type === "model_output")
      .content.find((p) => p.type === "text").text;
    const output = JSON.parse(text);
    const plan =
      readLessons(output, duration, body.instrument) ??
      (body.instrument === undefined ? readWorld(output, duration) : null);
    if (!plan)
      return error(
        "The generated world was incomplete. No automatic retry.",
        502,
      );
    const saved = {
      plan,
      previous,
      inputTokens: data.usage?.total_input_tokens,
      outputTokens: data.usage?.total_output_tokens,
    };
    const tmp = path + "." + randomUUID();
    await writeFile(tmp, JSON.stringify(saved), { mode: 0o600 });
    await rename(tmp, path);
    return Response.json(saved);
  } catch {
    return error(
      "Could not generate or save the world. No automatic retry. A charge may apply.",
      502,
    );
  } finally {
    active.delete(path);
  }
}
