import { chartId, shallows } from "./shallows.js";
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
    return digest?.startsWith(chartId) ? { plan: shallows, bundled: true } : {};
  };
  if (!local) return bundled();
  const res = await fetch(url(id), { cache: "no-store" });
  if (!res.ok)
    throw Error("Open Windward with the local studio server to use AI worlds.");
  const saved = await res.json();
  return saved.plan ? saved : { ...saved, ...(await bundled()) };
}
export function worldUI({ panel, dialog, sail, refresh }) {
  const button = document.getElementById("generate-world");
  let current;
  function label() {
    button.hidden = !current || (!local && !current.saved?.plan);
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
        for (const s of plan.sites) {
          const row = document.createElement("li");
          row.textContent =
            s.time.toFixed(1) + "s · " + s.technique + " · " + s.name;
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
        (item.saved.bundled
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
      if (!plan.layout || item.saved.previous) {
        const more = document.createElement("button");
        more.textContent = plan.layout
          ? "Explore original voyage"
          : "Add listening landmarks…";
        more.onclick = () => {
          if (current !== item) return;
          if (!plan.layout) return open(true);
          dialog.close();
          sail(item.saved.previous.plan);
        };
        article.append(more);
      }
    };
    try {
      if (!item.saved?.plan) item.saved = await savedWorld(item.id);
      if (!article.isConnected || current !== item) return;
      if (item.saved.plan && !upgrade) {
        label();
        return launch();
      }
      if (!upgrade && !item.saved.ready)
        throw Error("Set GEMINI_API_KEY in .env and restart the local server.");
      if (item.buffer.duration < 2 || item.buffer.duration > 300)
        throw Error("Choose 2 seconds to 5 minutes of music.");
    } catch (e) {
      info.textContent = e.message;
      return;
    }
    info.textContent =
      "Helium will place 2–5 landmarks along your coast. Each one plays a passage and explains what you’re hearing.";
    const field = document.createElement("textarea"),
      notice = document.createElement("p"),
      submit = document.createElement("button");
    const instrument = document.createElement("select");
    for (const name of ["Auto", "Guitar", "Piano", "Other"])
      instrument.add(new Option(name, name));
    const labelText = document.createElement("label");
    labelText.append("Instrument  ", instrument);
    field.setAttribute("aria-label", "Creative direction");
    field.rows = 3;
    field.maxLength = 400;
    field.placeholder =
      "Try “Shallow water, fingerpicking, possible pull-off around 7s”";
    notice.textContent =
      "One paid Google request sends a mono audio copy and your direction. Video stays local. The world is saved on this Mac.";
    submit.className = "enter-world";
    submit.textContent = "Generate with Helium · Paid";
    article.append(labelText, field, notice, submit);
    submit.onclick = async () => {
      if (current !== item || item.busy) return;
      item.busy = true;
      instrument.disabled = field.disabled = submit.disabled = true;
      label();
      info.textContent = "Listening and designing your world…";
      try {
        const audio = await encode(item.buffer);
        const result = await fetch(url(item.id), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audio,
            upgrade,
            instrument: instrument.value,
            direction:
              field.value.trim() ||
              "Follow the recording's mood and surprise me.",
          }),
        });
        const saved = await result.json();
        if (!result.ok || !saved.plan)
          throw Error(saved.error || "No world returned.");
        item.saved = saved;
        refresh(item.id, saved.plan, item.buffer);
        if (article.isConnected && current === item) launch();
      } catch (e) {
        info.textContent = e.message;
        notice.textContent =
          "No automatic retry. Close and reopen to check for a saved result.";
      } finally {
        item.busy = false;
        label();
      }
    };
  }
  button.onclick = () => open();
  return select;
}
