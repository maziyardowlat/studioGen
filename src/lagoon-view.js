import {
  paint,
  circle,
  shape,
  halo,
  landmark,
  coast,
  lantern,
} from "./coast.js";
import { regions } from "./archipelago.js";
import { distance, radius } from "./lagoon.js";

function ring(g, x, y, r, color, width = 1) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
}

// Paint the shoreline once. The camera moves over it independently of playback.
function terrain(world, land, rand) {
  const canvas = document.createElement("canvas");
  const half = 1280;
  canvas.width = canvas.height = half * 2;
  const g = canvas.getContext("2d");
  g.translate(half, half);
  const [sky, haze, sun, far, mid, dark] =
    world.plan?.art?.palette ?? regions[world.region].palette;
  const sea = g.createLinearGradient(-550, -850, 600, 900);
  sea.addColorStop(0, mid);
  sea.addColorStop(0.42, world.plan?.water ?? "#246272");
  sea.addColorStop(1, dark);
  circle(g, 0, 0, radius + 160, sea);
  for (let i = 0; i < 85; i++)
    halo(
      g,
      rand() * 2150 - 1075,
      rand() * 2150 - 1075,
      150 + rand() * 280,
      i % 2 ? sky + "50" : "#60cfb032",
    );
  for (let i = 0; i < 5000; i++) {
    const x = rand() * 2350 - 1175,
      y = rand() * 2350 - 1175;
    g.fillStyle = i % 3 ? "#d4fff620" : "#00133925";
    g.fillRect(x, y, rand() * 20 + 2, rand() * 2 + 1);
  }
  if (world.plan?.layout)
    for (const s of world.plan.sites) {
      // Wisps of shallow sand break up the coves.
      const a = rand() * 6;
      g.save();
      g.rotate(a);
      g.translate(0, 360 + (s.time % 90));
      for (let j = 0; j < 6; j++) {
        const wisp = g.createLinearGradient(-440, 0, 400, 0);
        wisp.addColorStop(0, "transparent");
        wisp.addColorStop(0.55, j === 0 ? "#52f4d547" : "#ccffeb40");
        wisp.addColorStop(1, "transparent");
        g.strokeStyle = wisp;
        g.lineWidth = j === 0 ? 124 : 2;
        g.stroke(new Path2D("M-440 -80 Q-160 32 0 0 T400 -54"));
        g.translate(0, 9);
      }
      g.restore();
    }
  for (const { x, y, r } of land) {
    g.save();
    g.translate(x, y);
    const path = new Path2D();
    for (let j = 0; j < 110; j++) {
      const a = (j * Math.PI) / 55,
        l =
          r *
          (0.88 +
            Math.sin(a * 5) * 0.045 +
            Math.cos(a * 7) * 0.046 +
            rand() * 0.08);
      path.lineTo(Math.cos(a) * l, Math.sin(a) * l);
    }
    path.closePath();
    for (const [scale, color] of [
      [1.5, "#62e8c81c"],
      [1.29, "#8fe5d133"],
      [1.12, "#d3fff788"],
      [1.03, sun],
      [0.92, haze],
      [0.82, far],
      [0.7, mid],
    ]) {
      g.save();
      g.scale(scale, scale);
      g.fillStyle = color;
      g.fill(path);
      g.restore();
    }
    for (let j = 0; j < r * 0.32; j++) {
      const a = rand() * 6.28,
        l = rand() * r * 0.75;
      g.save();
      g.translate(Math.cos(a) * l, Math.sin(a) * l);
      const h = rand() * 0.85 + 0.55;
      g.scale(h, h);
      if (world.plan?.art) {
        paint(g, world.plan.art.grove, 0, 0, 0.31);
        g.restore();
        continue;
      }
      shape(g, "M0 2 L26 9 L10 -4Z", "#00142244");
      shape(
        g,
        "M-13 0 L-6 -12 H-10 L-4 -22 H-7 L0 -39 L8 -22 H5 L11 -12 H7 L13 0Z",
        dark,
      );
      shape(
        g,
        "M0 -39 L-7 -22 H-4 L-10 -12 H-6 L-13 0 L0 -5Z",
        world.region === 0 ? "#c7e9ef" : "#639f83",
      );
      g.restore();
    }
    g.restore();
  }
  if (!world.plan?.layout) {
    g.save();
    g.translate(0, -107);
    shape(g, "M-10 12 L-8 -47 H8 L11 12Z", "#fff2cd");
    shape(g, "M-10 1 L-9 -11 H10 L10 1Z M-9 -23 L-8 -35 H9 L9 -23Z", "#b9503d");
    shape(g, "M-15 -46 H15 V-52 H-15Z M-14 -66 L0 -79 L14 -66Z", dark);
    g.restore();
  }
  g.setLineDash([6, 12]);
  ring(g, 0, 0, radius, "#ffe7a198", 3);
  return canvas;
}

function fireflies(g, p, t, quest) {
  for (let j = 0; j < 65; j++) {
    const x = p.x + Math.cos(j * 1.9 + t * 0.24) * (60 + j * 6);
    const y = p.y + Math.sin(j * 0.75 + t * 0.42) * (40 + j * 5);
    g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 2 + j);
    halo(g, x, y, 13, "#ffcc4faf");
    circle(g, x, y, 1.9, "#ffef96");
  }
  g.globalAlpha = 1;
  if (quest.launch) {
    const age = t - quest.launch.time;
    if (age < 10)
      lantern(
        g,
        quest.launch.x + Math.sin(age) * 24,
        quest.launch.y - age * 40,
        1.2,
      );
  }
}
function finale(g, t, color) {
  for (let j = 0; j < 9; j++) {
    g.save();
    g.translate(0, -166);
    g.rotate((j * Math.PI * 2) / 9 + t * 0.15);
    shape(g, "M0 0 L-42 -740 L42 -740Z", color + "27");
    g.restore();
  }
  for (let i = 0; i < 3; i++) {
    const pulse = (t * 0.31 + i / 3) % 1;
    g.globalAlpha = 1 - pulse;
    ring(g, 0, -166, 24 + pulse * 370, color, 3);
  }
  g.globalAlpha = 1;
  for (let j = 0; j < 17; j++) {
    const y = 180 - ((t * 30 + j * 83) % 740);
    lantern(
      g,
      Math.sin(j * 48 + 1) * 365 + Math.sin(t + j) * 14,
      y,
      0.42 + (j % 4) * 0.18,
    );
  }
}

export function lagoonView(canvas, world, land, sites, piano, quest) {
  const lessons = !!world.plan?.layout;
  let warmth = 0,
    zoom = 0;
  let seed = world.seed;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const g = canvas.getContext("2d"),
    chart = terrain(world, land, rand);
  const sparkles = Array.from({ length: 900 }, () => [
    rand() * 2300 - 1150,
    rand() * 2300 - 1150,
    rand() * 7,
  ]);
  const drifting = sparkles.slice(0, 210);
  const trail = [];
  let firstNote = 0,
    lastTime = -1;
  const gold = "#ffde82",
    mint = "#9fffe3",
    ink = "#0b2c3b";
  let w, h, scale;
  function resize() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.max(0.69, Math.min(1.15, Math.min(w, h) / 700));
  }
  resize();
  function target(x, y, p) {
    return { x: p.x + (x - w / 2) / scale, y: p.y + (y - h / 2) / scale };
  }
  function draw(p, heading, goal, found, t, level, active, position) {
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) resize();
    const full = quest ? !!quest.ending : found.size === 3;
    const color = quest?.ending?.color ?? gold;
    const calm = quest?.mask & 2;
    const brass = quest?.mask & 1;
    warmth += ((brass ? 1 : 0) - warmth) * 0.055;
    zoom += ((quest?.finale ? 1 : 0) - zoom) * 0.045;
    g.fillStyle = "#10293d";
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, h / 2);
    g.scale(scale * (1 + zoom * 0.27), scale * (1 + zoom * 0.27));
    g.translate(-p.x * (1 - zoom), -p.y * (1 - zoom) + zoom * 100);
    g.drawImage(chart, -1280, -1280);
    if (quest) {
      g.fillStyle = world.plan ? world.plan.water + "55" : "#18124977";
      g.fillRect(-1280, -1280, 2560, 2560);
      g.globalAlpha = warmth;
      const sunset = g.createLinearGradient(0, p.y - 480, 0, p.y + 400);
      sunset.addColorStop(0, (world.plan?.light ?? "#ffa45c") + "c9");
      sunset.addColorStop(0.6, "#ed7f514d");
      sunset.addColorStop(1, "#9d447531");
      g.fillStyle = sunset;
      g.fillRect(-1280, -1280, 2560, 2560);
      g.globalAlpha = 1;
      if (quest.ending) finale(g, t, color);
    }
    for (const [x, y, phase] of sparkles) {
      if (
        Math.abs(p.x - x) > w / scale / 2 ||
        Math.abs(p.y - y) > h / scale / 2
      )
        continue;
      const b = Math.cos(t * (calm ? 0.4 : 1.7) + phase);
      if (b > (calm ? 0.92 : 0.3)) {
        g.fillStyle = "#e3fffe7a";
        g.fillRect(x + b * 4, y, b * (7 + level * 9), 1.6);
      }
    }
    if (lessons) {
      const light = world.plan.light;
      if (world.plan.art) {
        for (const [x, y, phase] of drifting) {
          if (
            Math.abs(p.x - x) > w / scale / 2 + 85 ||
            Math.abs(p.y - y) > h / scale / 2 + 85
          )
            continue;
          const pace = 0.3 + phase * 0.08;
          paint(
            g,
            world.plan.art.drift,
            x + Math.sin(t * pace + phase) * 52,
            y + Math.cos(t * pace) * 25,
            0.21 + phase * 0.023 + level * 0.07,
            t + phase,
            level,
          );
        }
      }
      if (found.size === sites.length) {
        if (world.plan.reward === "fireflies") fireflies(g, p, t, quest);
        else if (world.plan.reward === "stars") {
          for (let j = 0; j < 52; j++) {
            const x = p.x + Math.sin(j * 36) * 540,
              y = p.y + ((j * 93 + t * 55) % 780) - 390;
            halo(g, x, y, 12 + level * 12, light + "bb");
            circle(g, x, y, 2, light);
          }
        } else
          for (let j = 0; j < 80; j++) {
            const x = p.x + Math.sin(j * 42 + t * 0.035) * 670,
              y = p.y + Math.cos(j * 82 + t * 0.018) * 490;
            g.globalAlpha = 0.4 + 0.35 * Math.sin(t * 2 + j);
            g.fillStyle = light;
            g.fillRect(x, y, 9 + level * 22, 2);
          }
        g.globalAlpha = 1;
      }
    } else {
      g.save();
      g.translate(0, -166);
      g.rotate(t * 0.48);
      const beam = g.createLinearGradient(0, 0, full ? 900 : 400, 0);
      beam.addColorStop(0, full ? color + "c9" : "#ffec9f52");
      beam.addColorStop(1, "transparent");
      shape(g, "M0 0 L900 -155 V155Z", beam);
      g.restore();
      halo(g, 0, -166, full ? 160 + level * 100 : 48, color + "dd");
      circle(g, 0, -166, 8, color);
    }
    if (!quest?.finale)
      sites.forEach((s, i) => {
        const color = found.has(i) ? mint : (world.plan?.light ?? gold);
        g.save();
        g.translate(s.x, s.y - (lessons ? 48 : 0));
        halo(g, 0, 0, 86 + level * 32, color + "75");
        if (!lessons) {
          ring(g, 0, 0, 42 + ((t * 28) % 54), color + "77", 2);
          ring(g, 0, 0, 37 + level * 16, color, 2);
        }
        g.translate(0, Math.sin(t * 2 + i) * 4);
        if (lessons)
          coast(g, s.landmark, t, found.has(i), world.plan.light, level);
        else if (quest) landmark(g, i, t, quest.mask & (1 << i));
        else {
          shape(g, "M-18 6 L-10 14 H10 L18 6 L7 1 L5 -17 H-5 L-7 1Z", ink);
          circle(g, 0, -16, 9, color);
        }
        g.textAlign = "center";
        g.fillStyle = ink;
        g.beginPath();
        if (quest) g.translate(0, s.drawing ? -91 : lessons ? -63 : -46);
        const width = quest ? 208 : 118;
        g.roundRect(-width / 2, -78, width, 29, 14);
        g.fill();
        g.fillStyle = color;
        g.font = "600 15px system-ui";
        g.fillText((found.has(i) ? "✓ " : "") + s.name, 0, -58, width - 12);
        if (!lessons && active === i && found.has(i)) {
          g.fillStyle = color;
          s.phrase.forEach((pitch, j) =>
            g.fillRect(
              (j - s.phrase.length / 2) * 7,
              -86,
              4,
              -(pitch - 18) * (0.25 + level * 0.5),
            ),
          );
        }
        g.restore();
      });
    if (goal) ring(g, goal.x, goal.y, 13 + Math.sin(t * 4) * 3, "#fffdcb", 2);
    if (!trail.length || distance(p, trail.at(-1)) > 6) trail.push({ ...p, t });
    while (trail.length && t - trail[0].t > 1.1) trail.shift();
    if (!calm)
      for (const pt of trail) {
        const age = t - pt.t;
        ring(
          g,
          pt.x,
          pt.y,
          5 + age * 25,
          "rgba(206,255,255," + (0.25 - age * 0.22) + ")",
          1.5,
        );
      }
    // Each detected piano attack releases a ripple on the original audio clock.
    if (position < lastTime) firstNote = 0;
    lastTime = position;
    while (firstNote < piano.length && piano[firstNote].time < position - 1.5)
      firstNote++;
    for (
      let j = firstNote;
      j < piano.length && piano[j].time <= position;
      j++
    ) {
      const n = piano[j],
        age = (position - n.time) / 1.5;
      const a = (n.pitch * Math.PI) / 6,
        r = 36 + age * 95;
      const x = p.x + r * Math.cos(a),
        y = p.y + r * Math.sin(a);
      g.globalAlpha = (1 - age) * (calm ? 0.34 : 0.85);
      circle(g, x, y, 2.7, n.pitch >= 60 ? gold : mint);
      ring(g, x, y, 6 + age * 15, n.pitch >= 60 ? gold : mint);
    }
    g.globalAlpha = 1;
    g.save();
    g.translate(p.x, p.y);
    if (quest?.mask & 4) lantern(g, -24, -18 + Math.sin(t) * 3, 0.55);
    if (t < quest?.anchorUntil / 1000) {
      g.strokeStyle = "#fff0b2";
      g.lineWidth = 3;
      g.stroke(new Path2D("M0 0 L32 32 V60 M23 41 H41 M19 48 Q32 70 45 48"));
    }
    g.rotate(heading + Math.PI / 2);
    shape(g, "M0 -29 Q21 -8 11 19 L-11 19 Q-21 -8 0 -29", ink);
    shape(g, "M0 -23 Q16 -7 8 15 L-8 15 Q-16 -7 0 -23", "#bc663c");
    if (brass) {
      shape(g, "M-2 -31 Q-29 -17 -32 15 L-2 18Z", "#ffb141");
      shape(g, "M-3 -26 Q-20 -11 -21 11 L-3 15Z", "#ffe998");
    } else shape(g, "M-2 -22 L-19 8 L-2 13Z", "#fff7d8");
    shape(g, "M2 -17 Q21 0 17 9 L2 4Z", gold);
    circle(g, 0, -25, 3, "white");
    g.restore();
    if (quest?.mask & 4) fireflies(g, p, t, quest);
    g.restore();
    if (quest?.finale) return;
    // North-up inset chart always includes the player, lighthouse and all buoys.
    const r = Math.min(85, w * 0.135, h * 0.14);
    g.save();
    g.translate(w - r - 15, Math.min(h * 0.32, 92 + r));
    if (lessons) {
      g.fillStyle = "#072a35dc";
      g.strokeStyle = "#fce7ac88";
      g.beginPath();
      g.roundRect(-r, -r, r * 2, r * 2, 14);
      g.fill();
      g.stroke();
    } else {
      circle(g, 0, 0, r, "#082637cf");
      ring(g, 0, 0, r, "#fff7ce91");
    }
    const k = (r - 6) / radius;
    for (const l of land) {
      if (!lessons) circle(g, l.x * k, l.y * k, l.r * k, "#75958d");
      else {
        g.save();
        g.translate(l.x * k, l.y * k);
        g.rotate(l.y);
        g.scale(l.r * k, l.r * k);
        shape(
          g,
          "M-1 .2 L-.7 -.6 L-.2 -.5 L.4 -1 L.94 -.3 L.75 .2 L.96 .5 L-.14 .95Z",
          "#6f9e8c",
        );
        g.restore();
      }
    }
    for (const [i, s] of sites.entries()) {
      if (!lessons) circle(g, s.x * k, s.y * k, 4, found.has(i) ? mint : gold);
      else {
        g.save();
        g.translate(s.x * k, s.y * k);
        shape(
          g,
          "M0 -7 L2 -2 L6 0 L2 2 L0 7 L-2 2 L-6 0 L-2 -2Z",
          found.has(i) ? mint : gold,
        );
        g.restore();
      }
    }
    g.fillStyle = full ? gold : "#eee";
    if (!lessons) g.fillRect(-3, -107 * k - 3, 6, 6);
    circle(g, p.x * k, p.y * k, 5, ink);
    circle(g, p.x * k, p.y * k, 3.5, "white");
    g.restore();
  }
  function reset() {
    trail.length = 0;
    firstNote = zoom = warmth = 0;
    lastTime = -1;
  }
  return { target, draw, reset };
}
