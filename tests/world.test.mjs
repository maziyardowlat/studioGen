import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readWorld, world } from "../server/world.js";
import { amberSites } from "../src/amber.js";

const design = {
  title: "Glass Bay",
  mission: "Follow the light",
  listeningNotes: "High piano",
  water: "#004455",
  light: "#ffeeaa",
  beacon: "North Light",
  discoveries: ["bell", "lantern", "sail"].map((effect, i) => ({
    effect,
    second: i * 3 + 1,
    place: effect,
    action: "play",
    musicalCue: "chord",
    consequence: "Music",
  })),
  finaleSecond: 9,
  endings: ["warm", "sea", "sun"],
};
test("playing a generated world keeps each cue with its corresponding effect", () => {
  const plan = readWorld(design, 10);
  const { sites, cue } = amberSites(10, [], plan);
  assert.deepEqual(
    sites.map((s) => [s.name, s.time]),
    [
      ["sail", 7],
      ["bell", 1],
      ["lantern", 4],
    ],
  );
  assert.equal(cue, 9);
  for (const change of [
    { water: "red" },
    { finaleSecond: 10 },
    { endings: [] },
    { discoveries: Array(3).fill(design.discoveries[0]) },
    { discoveries: design.discoveries.map((d) => ({ ...d, second: null })) },
  ])
    assert.equal(readWorld({ ...design, ...change }, 10), null);
});
const origin = "http://localhost:5197",
  id = "b".repeat(64),
  url = origin + "/api/world?id=" + id;
const wav = Buffer.alloc(320044);
wav.write("RIFF");
wav.writeUInt32LE(wav.length - 8, 4);
wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt32LE(65537, 20);
wav.writeUInt32LE(16000, 24);
wav.writeUInt32LE(32000, 28);
wav.writeUInt32LE(1048578, 32);
wav.write("data", 36);
wav.writeUInt32LE(320000, 40);
function post(audio = wav.toString("base64"), source = origin) {
  return new Request(url, {
    method: "POST",
    headers: { origin: source, "Content-Type": "application/json" },
    body: JSON.stringify({ audio, direction: "clear water" }),
  });
}
async function storage(t) {
  const dir = await mkdtemp(join(tmpdir(), "studio-world-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const env = { GEMINI_API_KEY: "mock" };
test("simultaneous requests send once, save no audio and replay without credentials", async (t) => {
  const dir = await storage(t);
  let calls = 0;
  async function send(_, options) {
    calls++;
    const body = JSON.parse(options.body);
    assert.equal(body.model, "gemini-helium");
    assert.equal(body.store, false);
    assert.match(body.input[0].text, /clear water/);
    await new Promise((resolve) => setTimeout(resolve, 15));
    return Response.json({
      steps: [
        {
          type: "model_output",
          content: [{ type: "text", text: JSON.stringify(design) }],
        },
      ],
    });
  }
  const responses = await Promise.all([
    world(post(), env, send, dir),
    world(post(), env, send, dir),
  ]);
  assert.ok(responses.some((r) => r.ok));
  for (const req of [new Request(url), post()]) {
    const saved = await (await world(req, {}, send, dir)).json();
    assert.equal(saved.cached, true);
    assert.equal(saved.plan.title, design.title);
  }
  assert.equal(calls, 1);
  assert.deepEqual(
    Object.keys(JSON.parse(await readFile(join(dir, id + ".json"), "utf8"))),
    ["plan"],
  );
});
test("lookups, cross-origin posts and invalid audio never call the provider, failed generations never retry", async (t) => {
  const dir = await storage(t);
  let calls = 0;
  const submit = (req) =>
    world(
      req,
      env,
      async () => {
        calls++;
        return Response.json({ steps: [] });
      },
      dir,
    );
  assert.deepEqual(await (await submit(new Request(url))).json(), {
    ready: true,
  });
  assert.equal(
    (await submit(post(undefined, "https://other.example"))).status,
    403,
  );
  assert.equal((await submit(post("bad"))).status, 400);
  assert.equal(calls, 0);
  assert.equal((await submit(post())).status, 502);
  assert.equal(calls, 1);
});
