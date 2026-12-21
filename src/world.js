import { geminiAccess } from "./gemini-access.js";
import { paint } from "./coast.js";
import { chartId, shallows, illustratedShallows } from "./shallows.js";
import { encode } from "./valley-compose.js";

// A content key keeps reimports and album copies on the same saved adventure.
// Only the digest is used for local lookups.
export async function recordingId(bytes) {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
const local = ["localhost", "127.0.0.1"].includes(
  globalThis.location?.hostname,
);
const url = (id) => "/api/world?id=" + id;
export async function savedWorld(id) {
  const bundled = async () => {
    const digest = await recordingId(
      new TextEncoder().encode("windward:" + id),
    );
    return digest?.startsWith(chartId)
      ? {
          plan: illustratedShallows,
          previous: { plan: shallows },
          bundled: true,
        }
      : {};
  };
  if (!local) {
    const included = await bundled();
    if (included.plan) return included;
    try {
      return JSON.parse(localStorage.getItem("windward:world:" + id)) ?? {};
    } catch {
      return {};
    }
  }
  const res = await fetch(url(id), { cache: "no-store" });
  if (!res.ok)
    throw Error("Open Windward with the local studio server to use AI worlds.");
  const saved = await res.json();
  if (saved.plan?.art) return saved;
  const included = await bundled();
  if (!included.plan) return saved;
  return saved.plan
    ? { ...included, previous: saved }
    : { ...saved, ...included };
}
export function worldUI({ panel, dialog, sail, refresh }) {
  const button = document.getElementById("generate-world");
  const access = geminiAccess(panel, dialog);
  let current;
  function label() {
    button.hidden = !current;
    if (!current) return;
    button.disabled = current.busy;
    button.textContent = current.busy
      ? "Listening…"
      : current.saved?.plan
        ? "✦ " + current.saved.plan.title
        : "✦ Generate world";
  }
  async function select(buffer, id) {
    current = null;
    label();
    if (!buffer || !globalThis.crypto?.subtle) return;
    const item = (current = { buffer, id, busy: true });
    label();
    try {
      // Albums imported before content IDs were introduced contain PCM only.
      item.id ??= await recordingId(buffer.getChannelData(0));
      item.saved = await savedWorld(item.id);
      if (item.saved.plan) refresh(item.id, item.saved.plan, item.buffer);
    } catch {
      item.saved = null;
    } finally {
      item.busy = false;
      label();
    }
  }
  async function open(upgrade = false) {
    const item = current;
    if (!item || item.busy) return;
    const article = panel(
      "AI world",
      '<p role="status">Checking saved worlds…</p>',
    );
    const info = article.querySelector("p");
    const launch = () => {
      const { plan } = item.saved;
      article.querySelector("h2").textContent = plan.title;
      info.textContent = plan.layout
        ? "Sail close to a landmark to hear that part of your recording on its own."
        : plan.mission;
      const notes = document.createElement("div"),
        enter = document.createElement("button"),
        cost = document.createElement("p");
      notes.textContent =
        (plan.layout ? plan.instrument + " · " : "") + plan.listeningNotes;
      if (plan.layout) {
        const list = document.createElement("ul");
        if (plan.art) list.className = "illustrations";
        for (const s of plan.sites) {
          const row = document.createElement("li");
          row.textContent =
            s.time.toFixed(1) + "s · " + s.technique + " · " + s.name;
          if (plan.art) {
            const canvas = document.createElement("canvas");
            canvas.width = 192;
            canvas.height = 168;
            const g = canvas.getContext("2d");
            const sky = g.createLinearGradient(0, 0, 0, 168);
            sky.addColorStop(0, plan.art.palette[5]);
            sky.addColorStop(1, plan.water);
            g.fillStyle = sky;
            g.fillRect(0, 0, 192, 168);
            paint(g, s.drawing, 96, 148, 1.05);
            const name = document.createElement("strong");
            name.textContent = s.name;
            row.replaceChildren(
              canvas,
              name,
              document.createTextNode(s.time.toFixed(1) + "s · " + s.technique),
            );
          }
          list.append(row);
        }
        notes.append(list);
      }
      if (plan.layout)
        notes.append(
          "AI listening notes · Techniques and timings are estimates.",
        );
      enter.textContent = "▶ Explore world";
      enter.className = "enter-world";
      enter.onclick = () => {
        if (current !== item) return;
        dialog.close();
        sail(plan);
      };
      cost.textContent =
        (item.saved.temporary
          ? "Browser storage full · Only available until you change tracks or reload"
          : item.saved.bundled
            ? "Included chart · Replay is free"
            : "Saved locally · Replay is free") +
        (item.saved.inputTokens
          ? " · " +
            item.saved.inputTokens +
            " input / " +
            item.saved.outputTokens +
            " output tokens"
          : "");
      article.replaceChildren(
        article.querySelector("h2"),
        info,
        notes,
        enter,
        cost,
      );
      if (local && !plan.art) {
        const redraw = document.createElement("button");
        redraw.textContent = "Illustrate this world…";
        redraw.onclick = () => {
          if (current === item) open(true);
        };
        article.append(redraw);
      }
      for (
        let earlier = item.saved.previous;
        earlier;
        earlier = earlier.previous
      ) {
        const more = document.createElement("button");
        more.textContent = earlier.plan.layout
          ? "Explore previous coastline"
          : "Explore original voyage";
        more.onclick = () => {
          if (current !== item) return;
          dialog.close();
          sail(earlier.plan);
        };
        article.append(more);
      }
    };
    let config;
    try {
      if (!item.saved?.plan) item.saved = await savedWorld(item.id);
      if (!article.isConnected || current !== item) return;
      if (item.saved.plan && !upgrade) {
        label();
        return launch();
      }
      config = await access.options();
      if (!article.isConnected || !dialog.open || current !== item) return;
      if (item.buffer.duration < 2 || item.buffer.duration > config.maxSeconds)
        throw Error(
          "Choose a recording between 2 and " +
            config.maxSeconds +
            " seconds for this server.",
        );
    } catch (e) {
      info.textContent = e.message;
      return;
    }
    info.textContent =
      "Helium will listen to your song and draw original landmarks, island scenery and drifting details for its musical passages.";
    const field = document.createElement("textarea"),
      notice = document.createElement("p"),
      submit = document.createElement("button");
    const instrument = document.createElement("select");
    for (const name of ["Auto", "Guitar", "Piano", "Other"])
      instrument.add(new Option(name, name));
    if (upgrade) {
      info.textContent += " Your earlier voyage will remain playable.";
      if (["Guitar", "Piano"].includes(item.saved.plan.instrument))
        instrument.value = item.saved.plan.instrument;
      field.value =
        "Keep the title " +
        item.saved.plan.title +
        ". " +
        item.saved.plan.listeningNotes.slice(0, 180);
    }
    const labelText = document.createElement("label");
    labelText.append("Instrument  ", instrument);
    field.setAttribute("aria-label", "Creative direction");
    field.rows = 3;
    field.maxLength = 400;
    field.placeholder =
      "Try “A moonlit garden of glass flowers, each one shaped by a chord”";
    notice.textContent =
      "One paid Google request sends a mono audio copy and your direction through this server. Video stays local. The world is saved " +
      (local ? "on this computer." : "in this browser.");
    submit.className = "enter-world";
    submit.textContent = "Generate with Helium · Paid";
    article.append(labelText, field);
    const picker = access.picker(article, config);
    article.append(notice, submit);
    submit.onclick = async () => {
      if (current !== item || item.busy) return;
      let credentials;
      try {
        credentials = picker.read();
      } catch (e) {
        info.textContent = e.message;
        return;
      }
      picker.box.disabled = true;
      item.busy = true;
      instrument.disabled = field.disabled = submit.disabled = true;
      label();
      info.textContent = "Listening and designing your world…";
      try {
        const audio = await encode(item.buffer);
        const generate = async () => {
          if (!local) {
            const existing = await savedWorld(item.id);
            if (existing.plan) return existing;
          }
          const result = await fetch(url(item.id), {
            redirect: "error",
            method: "POST",
            headers: { "Content-Type": "application/json", ...credentials },
            body: JSON.stringify({
              confirmed: true,
              audio,
              upgrade,
              instrument: instrument.value,
              direction:
                field.value.trim() ||
                "Follow the recording's mood and surprise me.",
            }),
          });
          const saved = await result
            .json()
            .catch(() => ({
              error: "The server could not process this recording.",
            }));
          if (!result.ok || !saved.plan)
            throw Error(saved.error || "No world returned.");
          if (!local) {
            try {
              localStorage.setItem(
                "windward:world:" + item.id,
                JSON.stringify(saved),
              );
            } catch {
              saved.temporary = true;
            }
          }
          return saved;
        };
        const saved = navigator.locks
          ? await navigator.locks.request("world:" + item.id, generate)
          : await generate();
        item.saved = saved;
        refresh(item.id, saved.plan, item.buffer);
        if (article.isConnected && current === item) launch();
      } catch (e) {
        info.textContent = e.message;
        notice.textContent =
          "No automatic retry. A charge may apply. Check your access before submitting again.";
        picker.box.disabled =
          instrument.disabled =
          field.disabled =
          submit.disabled =
            false;
      } finally {
        item.busy = false;
        label();
      }
    };
  }
  button.onclick = () => open();
  return select;
}
