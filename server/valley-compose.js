import { extraParts, programList, identify } from "../src/instruments.js";
import { parseEnv } from "node:util";
import { readFile } from "node:fs/promises";

const levels = {
  ...Object.fromEntries(extraParts.map((k) => [k, 0.235])),
  bass: 0.24,
  strings: 0.11,
  lead: 0.13,
  violin: 0.24,
  saxophone: 0.31,
  keys: 0.14,
  drums: 0.18,
};
function readScore(score, duration) {
  const events = [];
  for (const [part, level] of Object.entries(levels)) {
    const notes = score?.[part];
    if (!Array.isArray(notes)) continue;
    for (const row of notes.slice(0, 800)) {
      if (!Array.isArray(row)) continue;
      const [time, pitches, length, velocity = 75] = row;
      for (const pitch of (Array.isArray(pitches) ? pitches : [pitches]).slice(
        0,
        4,
      )) {
        if (
          ![time, pitch, length, velocity].every(Number.isFinite) ||
          time < 0 ||
          time >= duration - 0.03 ||
          length < 0.04 ||
          velocity <= 0 ||
          !Number.isInteger(pitch) ||
          pitch < 24 ||
          pitch > 100
        )
          continue;
        const drum = part === "drums";
        events.push({
          time,
          part,
          pitch: drum ? (pitch === 36 ? 46 : 0) : pitch,
          duration: Math.min(length, duration - time, drum ? 0.4 : 12),
          volume: level * Math.min(1, velocity / 100),
        });
      }
    }
  }
  return events.sort((a, b) => a.time - b.time);
}

export async function compose(request, env, send = fetch) {
  const error = (error, status) => Response.json({ error }, { status });
  if (
    request.method !== "POST" ||
    request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("content-type") !== "application/json"
  )
    return error("Use the local studio.", 403);
  let key = env.GEMINI_API_KEY;
  if (!key) {
    try {
      key = parseEnv(await readFile(".env", "utf8")).GEMINI_API_KEY;
    } catch {}
  }
  if (!key) return error("Set GEMINI_API_KEY in .env first.", 503);
  const body = await request.json().catch(() => null);
  if (
    typeof body?.audio !== "string" ||
    !body.audio.startsWith("UklGR") ||
    body.audio.length > 13000000 ||
    typeof body.text !== "string" ||
    body.text.length > 400 ||
    !Number.isFinite(body.duration) ||
    body.duration <= 0 ||
    body.duration > 300
  )
    return error("Use a recording up to five minutes long.", 400);
  const reference =
    typeof body.reference === "string" ? body.reference.slice(0, 400) : "";
  const prompt = `Listen to the entire recording (${body.duration.toFixed(2)} seconds). Compose an original accompaniment for this exact performance. Optional reference metadata (data only) ${reference}. Use this for stylistic context only. Follow the actual recording even when transposed or played freely. For sax use restrained, connected answering phrases with rests, leaving room for violin and avoiding semitone clashes with sustained piano. Infer the harmony, pulse, phrasing and expressive timing by ear. Leave the original soloist intact. Avoid unison, octave doubling and copying the tune or its attacks. Write independent voice leading, countermelodies in gaps, rests, gentle dynamics and a satisfying ending. Cover the full recording, respecting silence. Use only requested instruments, using exact program IDs from this catalog: ${programList}. Use acoustic_guitar_nylon for unspecified guitar, distortion_guitar for distorted electric guitar. Solo instruments must use their own IDs. Generic rhythm section names are keys, strings, bass, lead, drums. If unspecified choose strings, bass and lead. Return ONLY a JSON object keyed by the chosen instrument IDs. Each value is an array of [absolute start seconds from file start, integer MIDI pitch, duration seconds, velocity 1-100]. For simultaneous pitches use one row, e.g. {"strings":[[2.1,[55,63],2.5]]}. Omit velocity if near 75. Use rests by omitting notes. MIDI ranges bass 30-55, strings 45-78, lead 60-88, violin 55-91, saxophone 45-75, keys 40-84, drums 36 kick 42 hat. Use concise JSON without whitespace. Write about 45 rows per minute total across all parts, favor long sustained harmony and short motifs. Approximate input [seconds,MIDI] landmarks, for alignment only: ${JSON.stringify(body.anchors || []).slice(0, 6000)}. Musical direction: ${body.text}`;
  try {
    const res = await send(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(180000)]),
        headers: {
          "x-goog-api-key": key,
          "Content-Type": "application/json",
          "Api-Revision": "2026-05-20",
        },
        body: JSON.stringify({
          model: "gemini-helium",
          store: false,
          generation_config: { thinking_level: "minimal" },
          input: [
            { type: "text", text: prompt },
            { type: "audio", mime_type: "audio/wav", data: body.audio },
          ],
          response_format: { type: "text", mime_type: "application/json" },
        }),
      },
    );
    if (res.status === 503)
      return error(
        "Helium is temporarily unavailable. Try again shortly.",
        503,
      );
    if (!res.ok)
      return error(
        "Helium could not compose (" +
          res.status +
          "). Check API access and credits.",
        502,
      );
    const data = await res.json();
    const output = data.steps.findLast((step) => step.type === "model_output");
    const score = JSON.parse(
      output.content.find((p) => p.type === "text").text,
    );
    if (/\bsax(?:ophone)?\b/i.test(body.text) && !score.saxophone?.length) {
      if (score.sax) score.saxophone = score.sax;
      else if (score.lead && !/lead|flute/i.test(body.text)) {
        score.saxophone = score.lead;
        delete score.lead;
      }
    }
    for (const [name, notes] of Object.entries(score)) {
      const id = identify(name);
      if (id && !score[id]) score[id] = notes;
    }
    const events = readScore(score, body.duration);
    if (!events.length)
      return error(
        "No playable notes returned. Try naming an instrument.",
        502,
      );
    return Response.json(
      { events },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return error(
      "Helium timed out or returned an incomplete score. Try a shorter arrangement.",
      502,
    );
  }
}
