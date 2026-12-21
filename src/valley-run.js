// The run uses the music clock, including the player's tempo fluctuations.
function position(band, epoch) {
  const time = band.c.currentTime - epoch;
  const beats = band.detected?.beats;
  if (!beats?.length) return (time * band.s.bpm) / 60;
  const duration = band.buffers.song.duration;
  const lap = Math.floor(time / duration),
    local = time - lap * duration;
  let i = 0;
  while (i < beats.length && beats[i] <= local) i++;
  const a = beats[i - 1] ?? beats.at(-1) - duration;
  const b = beats[i] ?? beats[0] + duration;
  return lap * beats.length + i - 1 + (local - a) / (b - a);
}
export function meadow(band, choose, leave) {
  const get = (id) => document.getElementById(id),
    canvas = get("trail"),
    g = canvas.getContext("2d"),
    ui = get("run-ui");
  canvas.hidden = ui.hidden = false;
  document.body.classList.add("running");
  const epoch = band.startTime;
  let frame,
    score = 0,
    jump = -10,
    message = "",
    until = 0,
    finished = false,
    streak = 0;
  const pairs = [
    [
      ["violin", "Violin"],
      ["acoustic_guitar_nylon", "Guitar"],
    ],
    [
      ["saxophone", "Tenor sax"],
      ["drums", "Drums"],
    ],
    [
      ["koto", "Koto"],
      ["harmonica", "Harmonica"],
    ],
    [
      ["orchestral_harp", "Harp"],
      ["electric_guitar_clean", "Electric"],
    ],
  ];
  const pair = (n) => pairs[Math.floor(n / 8) % pairs.length];
  const beat = () => position(band, epoch);
  let next = Math.max(4, Math.ceil((beat() + 3) / 4) * 4);
  function leap() {
    const now = beat();
    if (now - jump >= 1.65) jump = now;
  }
  function key(e) {
    if (e.code === "Escape") end();
    if (["Space", "ArrowUp"].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) leap();
    }
  }
  function end() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    document.removeEventListener("keydown", key);
    document.body.classList.remove("running");
    canvas.hidden = ui.hidden = true;
    leave();
  }
  get("leave").onclick = end;
  canvas.onpointerdown = leap;
  document.addEventListener("keydown", key);
  const rise = (t) =>
    Math.max(0, ((t - jump) * (1.65 - (t - jump))) / 0.680625);
  const oval = (x, y, w, h, color, r = 0) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, w, h, r, 0, Math.PI * 2);
    g.fill();
  };
  const shape = (path, color) => {
    g.fillStyle = color;
    g.fill(new Path2D(path));
  };
  function fox(phase, height) {
    g.save();
    const dark = "#412f30",
      coat = "#df602b",
      cream = "#fff3cf";
    const swing = height ? 0.6 : Math.sin(phase);
    g.translate(0, -height * 148 - Math.abs(swing) * 4);
    g.rotate(-height * 0.13);
    g.save();
    g.translate(-18, -26);
    g.rotate(0.15 * Math.cos(phase));
    shape("M4 5 Q-26 20 -62 -16 L-75 -20 Q-53 -36 -22 -17Z", cream);
    shape(
      "M5 4 Q-18 21 -52 -7 L-44 -8 L-55 -19 L-47 -18 L-51 -27 Q-30 -27 5 -6Z",
      coat,
    );
    g.restore();
    for (const side of [-1, 1])
      for (const dir of [-1, 1]) {
        g.save();
        g.translate(side * 15, -21);
        g.rotate(swing * dir * side * 0.91);
        oval(0, 8, 5, 13, dir === 1 ? coat : "#9a3826");
        oval(2, 19, 6, 4, dark);
        g.restore();
      }
    oval(0, -28, 30, 15, coat, -0.12);
    oval(7, -22, 21, 9, cream);
    g.translate(20, -46);
    shape("M-16 7 L-22 -31 L-4 -17 L13 -28 L19 -2Z", coat);
    shape("M-16 -12 L-19 -25 L-7 -15Z", dark);
    oval(1, 0, 22, 19, "#f38237");
    shape("M-21 0 Q-9 6 2 5 L10 1 L29 4 Q12 24 -5 18Z", cream);
    oval(26, 4, 4, 3, dark);
    oval(10, -4, 2.6, 3.8, dark);
    oval(11, -5, 1, 1, "white");
    g.rotate(0.06 * Math.sin(phase));
    shape("M-15 11 Q-48 -1 -76 8 L-64 12 L-70 19 Q-42 7 -18 22Z", "#b32928");
    oval(-7, 17, 18, 5, "#fa4332", 0.24);
    g.restore();
  }
  function token(x, y, name, high) {
    g.save();
    g.translate(x, y);
    g.shadowColor = high ? "#fff78c" : "#9bffed";
    g.shadowBlur = 18;
    g.fillStyle = high ? "#fff3b8" : "#c7ffeb";
    g.beginPath();
    g.roundRect(-60, -20, 120, 40, 22);
    g.fill();
    g.shadowBlur = 0;
    g.fillStyle = "#133933";
    g.textAlign = "center";
    g.font = "bold 16px system-ui";
    g.fillText("♫  " + name, 0, 6);
    g.restore();
  }
  function draw() {
    if (!band.running) return end();
    const t = beat(),
      h = rise(t);
    const scale = Math.max(0.58, Math.min(innerHeight / 650, 1.45));
    const w = innerWidth / scale,
      ground = (innerHeight * 0.76) / scale,
      x = w * 0.24,
      speed = w * 0.175;
    if (canvas.width !== innerWidth * 2 || canvas.height !== innerHeight * 2) {
      canvas.width = innerWidth * 2;
      canvas.height = innerHeight * 2;
    }
    g.setTransform(2 * scale, 0, 0, 2 * scale, 0, 0);
    g.clearRect(0, 0, w, innerHeight / scale);
    g.translate(0, ground);
    if (t >= next) {
      if (t - next < 1) {
        const high = rise(next) > 0.48;
        if (next % 8 === 0) {
          if (high) {
            streak++;
            score += 10;
            message = "Clean jump  +10";
          } else {
            streak = 0;
            message = "Try jumping a beat earlier";
          }
        } else {
          const [id, name] = pair(next)[high ? 0 : 1];
          message = choose(id, name);
        }
        until = t + 1.5;
      }
      next += 4 * Math.max(1, Math.floor((t - next) / 4) + 1);
    }
    const grad = g.createLinearGradient(0, -12, 0, 165);
    for (const [k, v] of [
      [0, "#d5d469"],
      [0.09, "#98ae45"],
      [0.26, "#527938"],
      [1, "#123b30"],
    ])
      grad.addColorStop(k, v);
    g.fillStyle = grad;
    g.fillRect(0, -3, w, ground);
    for (let i = 0; i < 2; i++) {
      const travel = t * speed * (1 + i * 0.24),
        first = Math.floor(travel / 13);
      for (let n = first - 2; n < first + w / 13 + 3; n++) {
        const px = n * 13 - travel,
          py = i ? 55 + 22 * Math.sin(n * 67) : 1;
        const length = 8 + 6 * Math.sin(n * 73);
        oval(px, py, 2.6, length, i ? "#8eae48" : "#a0b542", 0.7);
        oval(px + 5, py + 1, 4, length * 0.9, i ? "#487435" : "#d8d873", 0.92);
        if (n % 7 === 0) {
          const y = py - length;
          for (let a = 0; a < 6; a++)
            oval(
              px + 4 * Math.cos(a * 1.047),
              y + 4 * Math.sin(a * 1.047),
              3,
              2,
              "#fffae0",
              a,
            );
          oval(px, y, 2, 2, "#ecaa29");
        }
      }
    }
    for (let n = next - 4; n <= next + 8; n += 4) {
      const px = x + (n - t) * speed;
      if (px < -80 || px > w + 80 || n <= 0) continue;
      if (n % 8 === 0) {
        oval(px, 0, 43, 7, "#29361d80");
        g.save();
        g.translate(px, 0);
        shape("M-35 0 L-32 -18 L-20 -37 L4 -40 L24 -30 L34 0Z", "#46595a");
        shape("M-32 -18 L-20 -37 L4 -40 L16 -34 L-5 -27 L-14 -4Z", "#8a9480");
        oval(-6, -37, 23, 6, "#bcc750", -0.16);
        g.restore();
      } else if (n >= next) {
        const [up, down] = pair(n);
        token(px, -185, up[1], true);
        token(px, -37, down[1], false);
      }
    }
    oval(x, 1, 35 - h * 12, 6, "#1737236e");
    g.save();
    g.translate(x, 0);
    fox(t * 2 * Math.PI, h);
    g.restore();
    const text =
      t < until
        ? message
        : next % 8
          ? "Jump for " +
            pair(next)[0][1] +
            "  ·  Stay low for " +
            pair(next)[1][1]
          : "Jump over the rock";
    const hint = "Tap or Space  ·  " + text;
    if (get("hint").textContent !== hint) get("hint").textContent = hint;
    const tally = "♪  " + score + " pts   ·   " + streak + " in a row";
    if (get("tally").textContent !== tally) get("tally").textContent = tally;
    frame = requestAnimationFrame(draw);
  }
  draw();
}
