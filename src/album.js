import { coastalWorld } from "./coast.js";
import { recordingId, savedWorld } from "./world.js";
import { analyze } from "./valley-score.js";
import { chart, destination, port, panorama, regions } from "./archipelago.js";

const $ = (id) => document.getElementById(id);
const guitars = {
  nylon: ["acoustic_guitar_nylon", "arpeggio"],
  steel: ["acoustic_guitar_steel", "strum"],
  electric: ["electric_guitar_clean", "solo"],
};

// Keep the lightweight map separate from large audio blobs. Both writes commit together.
async function storage(action, mode = "readonly") {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("windward-album", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("tracks", {
        keyPath: "id",
        autoIncrement: true,
      });
      req.result.createObjectStore("audio");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(["tracks", "audio"], mode);
      const request = action(tx.objectStore("tracks"), tx.objectStore("audio"));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function sample(c, fast) {
  const notes = fast
    ? [60, 67, 72, 76, 79, 76, 72, 67, 57, 64, 69, 72, 76, 72, 69, 64]
    : [64, 71, 76, 79, 74, 71, 62, 69, 74, 78, 76, 69];
  const gap = fast ? 0.21 : 0.77,
    rate = 22050;
  const buffer = c.createBuffer(
    1,
    Math.ceil((notes.length * gap * 3 + 2) * rate),
    rate,
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < notes.length * 3; i++) {
    const offset = Math.round(i * gap * rate),
      pitch = notes[i % notes.length] + [0, 5, 0][Math.floor(i / notes.length)];
    for (let j = 0; j < rate * 2; j++) {
      const t = j / rate,
        phase = 2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12) * t;
      data[offset + j] +=
        0.25 *
        Math.min(1, t * 160) *
        Math.exp(-3 * t) *
        (Math.sin(phase) + 0.3 * Math.sin(phase * 2));
    }
  }
  return buffer;
}

export function album({ init, install, edit, play, report, home }) {
  const dialog = $("album"),
    status = $("progress");
  let tracks = [],
    page = 0,
    current = null,
    busy = false,
    touring = false;
  const index = () => tracks.findIndex((t) => t.id === current?.id);
  const fail = () =>
    (status.textContent =
      "Browser storage unavailable. Check local storage permissions and space.");
  const plans = new Map();
  const sceneFor = (t) => coastalWorld(t.world, plans.get(t.recordingId));
  const displayName = (t) => plans.get(t.recordingId)?.title ?? t.world.name;
  function showCover(b, world) {
    b.island = panorama(world);
    const { weather, light } = regions[world.region];
    edit({ light, weather });
  }
  function nameWorld(id, plan, buffer) {
    const previous = plans.get(id);
    plans.set(id, plan);
    if (dialog.open) draw();
    const b = init();
    if (b.buffers.song !== buffer) return;
    if (current?.recordingId === id) {
      if (plan.layout && (!previous?.layout || !!previous.art !== !!plan.art))
        showCover(b, sceneFor(current));
    } else if (!current && plan.layout) {
      showCover(
        b,
        coastalWorld(destination(b.detected, buffer.duration), plan),
      );
    } else return;
    document.querySelector("h1").textContent = plan.title;
  }
  function draw() {
    page = Math.max(0, Math.min(page, Math.ceil(tracks.length / 6) - 1));
    const visible = tracks.slice(page * 6, page * 6 + 6);
    chart(
      $("chart"),
      visible.map((t) => ({ world: sceneFor(t) })),
    );
    $("ports").replaceChildren();
    $("list").replaceChildren();
    $("page").textContent = tracks.length
      ? "Chart " + (page + 1) + " / " + Math.ceil(tracks.length / 6)
      : "No recordings";
    $("empty").hidden = !!tracks.length;
    $("back").disabled = !page;
    $("forward").disabled = (page + 1) * 6 >= tracks.length;
    $("tour").disabled = busy || !tracks.length;
    $("add").disabled = $("examples").disabled = busy;
    $("prev").disabled = $("next").disabled = busy || tracks.length < 2;
    $("import").disabled = busy;
    visible.forEach((t, i) => {
      const n = String(page * 6 + i + 1).padStart(2, "0");
      const pin = document.createElement("button");
      pin.textContent = n;
      pin.style.left = port(i, visible.length)[0] + "%";
      pin.style.top = port(i, visible.length)[1] + "%";
      pin.title = "Open " + displayName(t) + " · " + t.title;
      pin.setAttribute("aria-label", pin.title);
      pin.setAttribute("aria-current", t.id === current?.id);
      pin.onclick = () => enter(t);
      pin.disabled = busy;
      $("ports").append(pin);
      const row = document.createElement("div"),
        item = document.createElement("button"),
        detail = document.createElement("span");
      item.textContent = n + "   " + displayName(t);
      detail.textContent =
        t.title +
        " · " +
        Math.floor(t.duration / 60) +
        ":" +
        String(Math.floor(t.duration % 60)).padStart(2, "0");
      item.append(detail);
      item.onclick = pin.onclick;
      item.disabled = busy;
      item.setAttribute("aria-current", t.id === current?.id);
      const remove = document.createElement("button");
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove " + t.title);
      remove.disabled = busy;
      remove.onclick = async () => {
        if (
          !confirm(
            "Remove " +
              t.title +
              " from this browser’s album? Your original file stays intact.",
          )
        )
          return;
        try {
          await storage((list, audio) => {
            list.delete(t.id);
            audio.delete(t.id);
          }, "readwrite");
          tracks = tracks.filter((track) => track.id !== t.id);
          if (current?.id === t.id) home();
          draw();
        } catch {
          fail();
        }
      };
      row.append(item, remove);
      $("list").append(row);
    });
  }
  async function add(files) {
    if (busy) return;
    const c = init().c;
    busy = true;
    draw();
    let added = 0,
      failed = 0;
    for (const file of files) {
      status.textContent =
        "Listening locally · " + (added + failed + 1) + " of " + files.length;
      try {
        const bytes = file.demo ? null : await file.arrayBuffer();
        const id = bytes ? await recordingId(bytes) : null;
        if (id) {
          const saved = await savedWorld(id).catch(() => null);
          if (saved?.plan) plans.set(id, saved.plan);
        }
        const buffer = file.demo
          ? sample(c, file.fast)
          : await c.decodeAudioData(bytes);
        const analysis = await analyze(buffer);
        const world = destination(
          analysis.notes,
          buffer.duration,
          tracks.map((t) => t.world.region),
        );
        const base = world.name;
        for (let n = 2; tracks.some((t) => t.world.name === world.name); n++)
          world.name = base + " · " + n;
        const track = {
          recordingId: id,
          title: file.name.replace(/\.[^.]+$/, ""),
          duration: buffer.duration,
          world,
        };
        const channels = Array.from(
          { length: buffer.numberOfChannels },
          (_, i) => new Blob([buffer.getChannelData(i)]),
        );
        const data = {
          channels,
          rate: buffer.sampleRate,
          length: buffer.length,
          analysis,
        };
        track.id = await storage((list, audio) => {
          const id = list.add(track);
          id.onsuccess = () => audio.add(data, id.result);
          return id;
        }, "readwrite");
        tracks.push(track);
        page = Math.floor((tracks.length - 1) / 6);
        added++;
        draw();
      } catch {
        failed++;
      }
    }
    busy = false;
    draw();
    status.textContent =
      added +
      " added" +
      (failed
        ? " · " + failed + " failed. Check format and browser storage."
        : " · Choose an island to open.");
  }
  async function enter(t, tour = false) {
    if (busy || !t) return;
    busy = true;
    touring = false;
    draw();
    const b = init();
    try {
      const data = await storage((_, audio) => audio.get(t.id));
      const buffer = b.c.createBuffer(
        data.channels.length,
        data.length,
        data.rate,
      );
      for (const [i, blob] of data.channels.entries())
        buffer.copyToChannel(new Float32Array(await blob.arrayBuffer()), i);
      if (!t.recordingId && globalThis.crypto?.subtle) {
        t.recordingId = await recordingId(buffer.getChannelData(0));
        await storage((list) => list.put(t), "readwrite").catch(() => {});
      }
      install(buffer, data.analysis, t.title, t.recordingId);
      current = t;
      touring = tour;
      showCover(b, sceneFor(t));
      document.querySelector("main small").textContent =
        "Island " +
        (index() + 1) +
        " / " +
        tracks.length +
        " · " +
        t.world.notes +
        " notes";
      document.querySelector("h1").textContent = displayName(t);
      $("voyage").hidden = false;
      dialog.close();
      if (tour) play(true);
      report(
        (tour ? "Album playing · " : "") +
          (t.world.notes
            ? "Explore island to sail through your recording, or try guitar and Compose."
            : "Audio only · No clear notes detected."),
      );
    } catch {
      if (dialog.open) fail();
      else report("Could not open this island. Try the map again.");
    } finally {
      busy = false;
      draw();
    }
  }
  function transport(on, b) {
    if (!on) {
      touring = false;
      return;
    }
    if (!touring || !current) return;
    const source = b.sources.song;
    source.loop = false;
    source.onended = () => {
      if (!touring || source !== b.sources.song) return;
      const next = tracks[index() + 1];
      play(false);
      if (next) enter(next, true);
      else report("End of album · Open the map to explore again.");
    };
  }
  function clear(b) {
    current = null;
    touring = false;
    b.island = null;
    b.setChorus(false);
    $("pedal").setAttribute("aria-pressed", "false");
    $("guitar").value = "";
    $("voyage").hidden = true;
    document.querySelector("main small").textContent = "01 / Meadow sessions";
    document.querySelector("h1").textContent = "Windward";
  }
  $("atlas").onclick = async () => {
    if (touring) play(false);
    dialog.showModal();
    if (busy) return;
    status.textContent = "";
    busy = true;
    draw();
    try {
      tracks = await storage((list) => list.getAll());
      await Promise.all(
        tracks.map(async (t) => {
          if (!t.recordingId) return;
          const saved = await savedWorld(t.recordingId).catch(() => null);
          if (saved?.plan) plans.set(t.recordingId, saved.plan);
        }),
      );
      page = Math.floor(index() / 6);
    } catch {
      fail();
    } finally {
      busy = false;
      draw();
    }
  };
  $("exit-map").onclick = () => dialog.close();
  $("back").onclick = () => {
    page--;
    draw();
  };
  $("forward").onclick = () => {
    page++;
    draw();
  };
  $("add").onclick = () => $("batch").click();
  $("batch").onchange = (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (files.length) add(files);
  };
  $("examples").onclick = () =>
    add([
      { name: "Quiet water", demo: true },
      { name: "Skipping stones", demo: true, fast: true },
    ]);
  $("tour").onclick = () => enter(tracks[0], true);
  $("prev").onclick = () =>
    enter(tracks[(index() + tracks.length - 1) % tracks.length]);
  $("next").onclick = () => enter(tracks[(index() + 1) % tracks.length]);
  $("pedal").onclick = () => {
    const on = $("pedal").getAttribute("aria-pressed") !== "true";
    init().setChorus(on);
    $("pedal").setAttribute("aria-pressed", on);
    report(on ? "Chorus on · Guitar channels only" : "Guitar chorus off");
  };
  $("guitar").onchange = (e) => {
    const layers = Object.entries(guitars).map(
      ([key, [instrument, style]]) => ({
        instrument,
        style,
        volume: key === e.target.value ? 52 : 0,
      }),
    );
    edit({ layers });
  };
  function loop(b) {
    if (touring && b.sources.song) b.sources.song.loop = true;
    touring = false;
  }
  function sync(s) {
    if (!current) return;
    const selected = Object.entries(guitars).find(([, [k]]) => s[k] > 0);
    $("guitar").value = selected?.[0] || "";
  }
  return {
    nameWorld,
    track: () => current,
    sync,
    clear,
    transport,
    loop,
    direction: () => current && regions[sceneFor(current).region].direction,
  };
}
