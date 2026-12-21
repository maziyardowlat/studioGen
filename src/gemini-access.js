// Credentials live only in this page's closure. The owner key never enters the page.
export function geminiAccess(panel, dialog) {
  const button = document.getElementById("gemini-access");
  let selection = null;
  const forget = () => {
    selection = null;
    button.textContent = "✦ Gemini";
  };
  window.addEventListener("pagehide", forget);
  async function options() {
    const res = await fetch("/api/world?access=1", {
      cache: "no-store",
      redirect: "error",
    });
    if (!res.ok) throw Error("World generation is unavailable on this server.");
    return res.json();
  }
  function picker(article, config) {
    const box = document.createElement("fieldset");
    box.className = "gemini-picker";
    box.innerHTML = `<legend>Gemini access</legend>
    <select aria-label="Gemini access method"></select>
    <input type="password" spellcheck="false" autocomplete="off" autocapitalize="none" aria-label="Gemini credential" />
    <p></p><button type="button" class="forget">Forget credential</button>`;
    const select = box.querySelector("select"),
      input = box.querySelector("input"),
      note = box.querySelector("p"),
      remove = box.querySelector("button");
    if (config.server) select.add(new Option("Local studio key", "server"));
    select.add(new Option("My Gemini API key", "key"));
    const invite = new Option("Formant invite code", "invite");
    select.add(invite);
    if (
      selection &&
      [...select.options].some((o) => o.value === selection.method)
    )
      select.value = selection.method;
    const stored = () => selection?.method === select.value && selection.value;
    function update() {
      const method = select.value;
      input.value = "";
      input.hidden =
        method === "server" || (method === "invite" && !config.invite);
      remove.hidden = !selection?.value;
      input.placeholder = stored()
        ? "In memory · type to replace"
        : method === "invite"
          ? "Enter invite code"
          : "Paste Google AI Studio key";
      input.maxLength = method === "invite" ? 200 : 256;
      note.textContent =
        method === "server"
          ? "Paid by the local studio’s Gemini account."
          : method === "key"
            ? "Your Google account pays. Windward forwards the key to Google through this server only when you generate. The key stays in memory until you forget it or reload."
            : config.invite
              ? "The studio owner pays. Each request uses $" +
                config.debit.toFixed(2) +
                " of your Formant invite allowance, even if Google returns an error."
              : "The studio owner hasn’t enabled Gemini invites here. Use a personal API key.";
      if (method === "key") {
        const link = document.createElement("a");
        link.href = "https://aistudio.google.com/apikey";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open Google AI Studio ↗";
        note.append(link);
      }
    }
    remove.onclick = () => {
      forget();
      update();
    };
    select.onchange = update;
    update();
    dialog.addEventListener("close", () => (input.value = ""), { once: true });
    article.append(box);
    return {
      box,
      read() {
        const method = select.value;
        if (method === "invite" && !config.invite)
          throw Error("Invites are unavailable here. Choose another method.");
        const value =
          method === "server" ? "" : input.value.trim() || stored() || "";
        if (
          (method === "key" && !/^[-.a-zA-Z0-9_]{16,256}$/.test(value)) ||
          (method === "invite" && !/^[ -~]{8,200}$/.test(value))
        ) {
          input.focus();
          throw Error(
            method === "key"
              ? "Enter your Gemini API key."
              : "Enter your Formant invite code.",
          );
        }
        selection = { method, value };
        button.textContent =
          method === "server"
            ? "✦ Gemini"
            : method === "key"
              ? "✦ Gemini · Key"
              : "✦ Gemini · Invite";
        update();
        return method === "key"
          ? { "X-Windward-Gemini": value }
          : method === "invite"
            ? { "X-Formant-Invite": value }
            : {};
      },
    };
  }
  button.onclick = async () => {
    const article = panel(
      "World generation",
      '<p role="status">Checking access options…</p>',
    );
    const info = article.querySelector("p");
    try {
      const config = await options();
      if (!article.isConnected || !dialog.open) return;
      info.textContent =
        "Choose how to pay for illustrated worlds. Import a song, then select Generate world. Saved worlds play for free.";
      const access = picker(article, config);
      const save = document.createElement("button");
      save.className = "enter-world";
      save.textContent = "Use for this tab";
      save.onclick = () => {
        try {
          access.read();
          dialog.close();
        } catch (e) {
          info.textContent = e.message;
        }
      };
      const hint = document.createElement("p");
      hint.textContent =
        "No request to Google now. Credentials are checked when you generate.";
      article.append(save, hint);
    } catch {
      info.textContent = "World generation is unavailable on this server.";
    }
  };
  return { options, picker };
}
