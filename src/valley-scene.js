import { boat } from "./archipelago.js";
export function landscape(canvas, s, getBand) {
  const g = canvas.getContext("2d"),
    img = new Image();
  img.src = "/valley.jpg";
  canvas.width = 1600;
  canvas.height = 900;
  const dust = Array.from({ length: 180 }, () => [
    Math.random() * 1600,
    Math.random() * 900,
    Math.random() * 3 + 1,
  ]);
  const sailing = document.getElementById("sail");
  const bins = new Uint8Array(1024);
  let travel = 0,
    last = 0,
    level = 0;
  function frame(time) {
    requestAnimationFrame(frame);
    if (sailing?.open) return;
    const band = getBand();
    if (!band?.island && !img.naturalWidth) return;
    band?.meter.getByteFrequencyData(bins);
    const peak = (i, n) => Math.max(...bins.subarray(i, i + n)) / 255;
    const low = peak(1, 6),
      high = peak(45, 100);
    const playing = band?.pitch && band.c.currentTime - band.pitch.time < 0.5;
    level += ((playing ? 1 : peak(8, 30)) - level) * 0.07;
    travel += Math.min(60, time - last) * 0.014 * s.wind * (1 + level * 2);
    last = time;
    const w = 1600,
      h = 900;
    g.drawImage(band?.island || img, 0, 0, w, h);
    g.fillStyle =
      s.light === "night"
        ? "#0c134ead"
        : s.light === "dusk"
          ? "#ef621f55"
          : "#fce89808";
    g.fillRect(0, 0, w, h);
    const rain = s.weather === "rain";
    const snow = s.weather === "snow";
    if (s.weather === "fog" || snow) {
      const mist = g.createLinearGradient(0, 0, 0, h);
      mist.addColorStop(0, "#bcd2e133");
      mist.addColorStop(0.6, snow ? "#c9ddf366" : "#d9e6efcf");
      mist.addColorStop(1, "#91a6b53a");
      g.fillStyle = mist;
      g.fillRect(0, 0, w, h);
    }
    if (rain) {
      g.fillStyle = "#09203766";
      g.fillRect(0, 0, w, h);
    }
    g.globalCompositeOperation = "lighter";
    const glow = g.createRadialGradient(940, 470, 0, 940, 470, 500);
    glow.addColorStop(0, "rgba(255,203,110," + (0.04 + low * 0.18) + ")");
    glow.addColorStop(1, "transparent");
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);
    for (const [x, y, z] of dust) {
      const a = (x + travel * z) % w,
        b = rain ? (y + time * 0.35 * z) % h : y + 30 * Math.sin(a * 0.008 + z);
      g.fillStyle =
        "rgba(255,240,167," + (0.23 + high * 0.5 + level * 0.17) + ")";
      if (snow) {
        g.fillStyle = "rgba(235,248,255,0.78)";
        g.beginPath();
        g.arc(
          a + Math.sin(time / 950 + y) * 16,
          (y + time * 0.045 * z) % h,
          z,
          0,
          Math.PI * 2,
        );
        g.fill();
        continue;
      }
      if (rain) {
        g.fillRect(a, b, 1, 6 * z);
        continue;
      }
      g.beginPath();
      g.ellipse(a, b, z * (1 + level), z * 0.55, a / 60, 0, Math.PI * 2);
      g.fill();
    }
    if (level > 0.05) {
      for (let j = 0; j < 4; j++) {
        g.beginPath();
        for (let x = 0; x < w; x += 8) {
          const y =
            555 +
            70 * Math.sin(x / 240 + travel * 0.01) +
            j * 11 +
            Math.sin(x / 80 + time / 700) * level * 32;
          g.lineTo(x, y);
        }
        g.lineWidth = 1 + j;
        g.strokeStyle =
          "rgba(255,235,154," + level * (playing ? 0.48 : 0.18) + ")";
        g.stroke();
      }
    }
    g.globalCompositeOperation = "source-over";
    if (band?.island && band.running) boat(g,band,time);
  }
  requestAnimationFrame(frame);
}

function database() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("windward", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("takes", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function access(action) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("takes", "readwrite"),
      request = action(tx.objectStore("takes"));
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}
function wavMix(band) {
  const c = band.c;
  const node = new AudioWorkletNode(c, "take-pcm", {
    channelCount: 2,
    channelCountMode: "explicit",
  });
  const blocks = [];
  const result = new Promise((resolve, reject) => {
    node.onprocessorerror = () => reject(Error("WAV capture failed"));
    node.port.onmessage = ({ data }) => {
      if (data) return blocks.push(data);
      const size = blocks.reduce((n, b) => n + b.byteLength, 0);
      const header = new DataView(new ArrayBuffer(44));
      const tag = (i, text) =>
        [...text].forEach((ch, j) => header.setUint8(i + j, ch.charCodeAt(0)));
      const word = (i, n) => header.setUint32(i, n, true);
      tag(0, "RIFF");
      word(4, 36 + size);
      tag(8, "WAVEfmt ");
      word(16, 16);
      word(20, 0x20001);
      word(24, c.sampleRate);
      word(28, c.sampleRate * 4);
      word(32, 0x100004);
      tag(36, "data");
      word(40, size);
      resolve(new Blob([header, ...blocks], { type: "audio/wav" }));
    };
  });
  band.meter.connect(node).connect(c.destination);
  return () => {
    node.port.postMessage("finish");
    return result.finally(() => {
      band.meter.disconnect(node);
      node.disconnect();
      node.port.close();
    });
  };
}
export async function record(band, canvas, screenTrack) {
  await band.c.audioWorklet.addModule("/src/valley-pcm.js");
  const finishMix = wavMix(band);
  const streams = {
    Film: new MediaStream([screenTrack, ...band.mix.stream.getAudioTracks()]),
  };
  const taps = [];
  function tapChannel(node) {
    const tap = band.c.createMediaStreamDestination();
    node.connect(tap);
    taps.push(() => node.disconnect(tap));
    return tap.stream;
  }
  for (const [k, node] of Object.entries(band.channels))
    if (band.s[k] && k !== "loop") streams[k] = tapChannel(node);

  function startStem(name, stream) {
    const r = new MediaRecorder(
        stream,
        name === "Film" ? { videoBitsPerSecond: 6000000 } : {},
      ),
      chunks = [];
    const result = new Promise((resolve, reject) => {
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onerror = (e) => reject(e.error);
      r.onstop = () => resolve([name, new Blob(chunks, { type: r.mimeType })]);
    });
    r.start(1000);
    return { r, result };
  }
  const sessions = Object.entries(streams).map(([name, stream]) =>
    startStem(name, stream),
  );
  const startTime = band.c.currentTime;
  // Late stems are labelled with their offset so they can be aligned in a DAW.
  band.onChannel = (k, node) => {
    if (k === "loop" || streams[k]) return;
    streams[k] = tapChannel(node);
    sessions.push(
      startStem(
        k + " +" + (band.c.currentTime - startTime).toFixed(2) + "s",
        streams[k],
      ),
    );
  };
  return async () => {
    band.onChannel = null;
    const mix = finishMix();
    const image = canvas.toDataURL("image/jpeg", 0.9);
    sessions.forEach(({ r }) => {
      if (r.state !== "inactive") r.stop();
    });
    streams.Film.getVideoTracks()[0].stop();
    taps.forEach((f) => f());
    const files = Object.fromEntries(
      await Promise.all(sessions.map((x) => x.result)),
    );
    const id = Date.now();
    const wav = await mix;
    for (const file of [files.Film, wav]) {
      const link = document.createElement("a");
      const ext =
        file === wav ? "wav" : file.type.includes("mp4") ? "mp4" : "webm";
      link.download = "Windward-" + id + "." + ext;
      link.href = URL.createObjectURL(file);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }
    await access((store) =>
      store.put({ id, image, files: { Mix: wav, ...files } }),
    );
  };
}
export async function gallery(article) {
  const takes = await access((store) => store.getAll());
  if (!article.isConnected) return;
  const urls = [];
  article
    .closest("dialog")
    .addEventListener(
      "close",
      () => urls.forEach((u) => URL.revokeObjectURL(u)),
      { once: true },
    );
  if (!takes.length)
    article.append(
      "Press Record, share the Windward tab, then Save take. Replays and stems stay in this browser.",
    );
  for (const { id, image, files } of takes.reverse()) {
    const video = document.createElement("video");
    video.controls = true;
    video.poster = image;
    video.preload = "none";
    article.append(
      video,
      new Date(id).toLocaleString(),
      document.createElement("br"),
    );
    for (const [name, file] of Object.entries({ ...files, Artwork: image })) {
      const link = document.createElement("a");
      link.textContent =
        file.type === "audio/wav"
          ? "Mix WAV"
          : name === "Film"
            ? "Video"
            : name;
      link.href = name === "Artwork" ? image : URL.createObjectURL(file);
      if (name !== "Artwork") urls.push(link.href);
      if (name === "Film") video.src = link.href;
      link.download =
        "Windward-" +
        id +
        "-" +
        name +
        "." +
        (name === "Artwork"
          ? "jpg"
          : file.type === "audio/wav"
            ? "wav"
            : file.type.includes("mp4")
              ? "mp4"
              : "webm");
      article.append(link);
    }
  }
}
