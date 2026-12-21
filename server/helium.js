import { identify } from "../src/instruments.js";
import { properties } from "../src/valley-controls.js";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";

export async function helium(request, env, send = fetch) {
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
  if (!key) return error("Set GEMINI_API_KEY in .env to use Helium.", 503);
  const body = await request.json().catch(() => null);
  if (typeof body?.text !== "string" || body.text.length > 400)
    return error("Enter a short edit.", 400);
  try {
    const res = await send(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        headers: {
          "x-goog-api-key": key,
          "Content-Type": "application/json",
          "Api-Revision": "2026-05-20",
        },
        body: JSON.stringify({
          model: "gemini-helium",
          store: false,
          generation_config: { thinking_level: "minimal" },
          input:
            'You arrange the Windward band. Return only settings to change as a JSON object. Preserve other parts. Instrument levels are 0-100. Add absent parts by setting a positive volume. For sampled instruments like guitar, koto, harmonica use layers with exact program IDs. Example {"layers":[{"instrument":"acoustic_guitar_nylon","volume":67,"style":"arpeggio"}]}. For replacements mute the old part and add the new one. Use violin:70 for solo violin or fiddle, distinct from strings. Use saxophone:80 for sax requests, never lead. Song is an imported backing mix. Loop is a mic sample. A low filter dulls sound. Be creative with original chord sequences and melody when requested. Play after musical changes unless asked to stop. For unsupported edits return {}. Never include bassFrom, seconds, ago, reset or undo unless explicitly requested. Omit all unchanged keys. Allowed fields and value types: ' +
            JSON.stringify(properties) +
            " Current state and request: " +
            JSON.stringify(body),
          response_format: {
            type: "text",
            mime_type: "application/json",
          },
        }),
      },
    );
    if (!res.ok)
      return error(
        "Helium request failed (" +
          res.status +
          "). Check model access and billing.",
        502,
      );
    const data = await res.json();
    const output = data.steps.findLast((step) => step.type === "model_output");
    const edit = JSON.parse(
      output.content.find((part) => part.type === "text").text,
    );
    const layers = Array.isArray(edit.layers) ? edit.layers : [];
    for (const [name, volume] of Object.entries(edit)) {
      const id = identify(name);
      if (id && !Object.hasOwn(properties, name) && Number.isFinite(volume))
        layers.push({ instrument: id, volume });
    }
    if (layers.length) edit.layers = layers;
    return Response.json(
      Object.fromEntries(
        Object.entries(edit).filter(([k]) => Object.hasOwn(properties, k)),
      ),
    );
  } catch {
    return error("Helium did not return a readable edit. Try again.", 502);
  }
}
