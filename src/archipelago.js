import { coast, paint } from "./coast.js";
// A recording's pitch contour becomes the skyline, its register and pace the climate.
export const regions = [
  {
    name: "Frost Reach",
    weather: "snow",
    light: "day",
    palette: ["#416191", "#ffcbb5", "#c4ebf4", "#7194b4", "#395279", "#172f51"],
    direction: "Let a solo violin rise above long, quiet string harmonies.",
  },
  {
    name: "Ember Bay",
    weather: "clear",
    light: "dusk",
    palette: ["#603053", "#ff956b", "#ffdc92", "#b25558", "#693555", "#301e3c"],
    direction:
      "Use nylon guitar arpeggios and a mellow bass. Let the final phrase fade to piano alone.",
  },
  {
    name: "Jade Sound",
    weather: "fog",
    light: "day",
    palette: ["#166d74", "#e5dd96", "#fff6c9", "#6fa897", "#306864", "#10383e"],
    direction:
      "Answer short phrases with koto and flute. Leave the opening and pauses spacious.",
  },
  {
    name: "Starfall Lake",
    weather: "clear",
    light: "night",
    palette: ["#151740", "#99659c", "#ffdfae", "#695b96", "#40376d", "#141b3c"],
    direction:
      "Bring in a quiet harp and warm strings after the opening. Build toward the highest phrase.",
  },
  {
    name: "Rain Harbor",
    weather: "rain",
    light: "day",
    palette: ["#264361", "#e2af9d", "#ffe1ab", "#708393", "#3c5168", "#17283f"],
    direction:
      "Let a tenor sax answer the piano over soft jazz brushes and upright bass.",
  },
  {
    name: "Sunlit Isles",
    weather: "clear",
    light: "day",
    palette: ["#2086a1", "#ffdfab", "#fff6ba", "#64b1a9", "#267884", "#10384b"],
    direction:
      "Add clean electric guitar, syncopated bass and restrained drums. Grow with the piano.",
  },
];
export function destination(notes, duration, occupied = []) {
  const keys = notes.filter((n) => n.part === "keys");
  const contour = Array(48).fill(0);
  let sum = 0,
    seed = Math.round(duration * 1000);
  for (const { pitch, time } of keys) {
    const i = Math.min(47, Math.floor((time * 48) / duration));
    contour[i] = Math.max(contour[i], pitch);
    sum += pitch;
    seed =
      Math.imul(seed ^ (pitch * 10000 + Math.round(time * 100)), 16777619) >>>
      0;
  }
  const high = sum / keys.length >= 64;
  const density = keys.length / duration;
  const preferred = !keys.length
    ? seed % 6
    : density < 2
      ? high
        ? 0
        : 3
      : density < 4
        ? high
          ? 2
          : 4
        : high
          ? 5
          : 1;
  // Spread similar performances across nearby unvisited islands.
  const region =
    [0, 3, 1, 5, 2, 4]
      .map((i) => (preferred + i) % 6)
      .find((i) => !occupied.includes(i)) ?? preferred;
  const { name } = regions[region];
  const count = occupied.filter((i) => i === region).length;
  return {
    seed,
    region,
    contour,
    name: name + (count ? " " + (count + 1) : ""),
    notes: keys.length,
  };
}

function random(seed) {
  return () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
function dot(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
function pine(g, x, y, h, color) {
  g.fillStyle = color;
  for (let j = 0; j < 3; j++) {
    const w = h * (0.11 + j * 0.044),
      top = y - h + j * h * 0.22;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x - w, top + h * 0.56);
    g.lineTo(x + w, top + h * 0.56);
    g.fill();
  }
}
// The shoreline sits just above the reflection line.
function landmark(g, region, ink, lamp) {
  g.save();
  g.translate(994, 550);
  const path = (d, color = ink) => {
    g.fillStyle = color;
    g.fill(new Path2D(d));
  };
  path("M-200 0 Q-50 -42 40 -26 L155 0Z");
  g.translate(0, -19);
  switch (region) {
    case 0: // Alpine cottages
      for (const x of [-72, -18, 37]) {
        g.save();
        g.translate(x, 0);
        path("M-22 0 V-28 L0 -50 L22 -28 V0Z");
        path("M-29 -24 L0 -57 L29 -24 L0 -45Z", lamp);
        g.fillStyle = lamp;
        g.fillRect(-12, -20, 7, 9);
        g.fillRect(4, -20, 7, 9);
        g.restore();
      }
      break;
    case 1: // Beacon
      path(
        "M-18 0 L-9 -99 H9 L18 0Z M-16 -96 H16 V-102 H-16Z M-15 -120 L0 -134 L15 -120Z",
      );
      path("M-11 -102 H11 V-120 H-11Z", lamp);
      path("M-8 -114 L-245 -143 L-245 -90 Z", lamp + "38");
      break;
    case 2: // Tiered pavilion
      for (let j = 0; j < 4; j++) {
        path("M-27 4 V-29 H27 V4Z");
        path(
          "M-55 -38 Q-27 -29 0 -56 Q27 -29 55 -38 Q39 -23 0 -23 Q-39 -23 -55 -38",
        );
        g.fillStyle = lamp;
        for (let x = -20; x < 23; x += 12) g.fillRect(x, -18, 5, 9);
        g.translate(0, -36);
        g.scale(0.83, 0.93);
      }
      break;
    case 3:
      dot(g, 0, -41, 52, ink);
      path("M-54 0 H54 V-44 H-54Z M-10 -66 L83 -144 L96 -125 L2 -59Z");
      path("M-40 -18 H40 V-24 H-40Z", lamp);
      break;
    case 4:
      for (let j = -5; j <= 5; j++) {
        const h = 45 + ((j * j * 37) % 86);
        g.fillStyle = ink;
        g.fillRect(j * 21, -h, 20, h + 15);
        g.fillStyle = lamp;
        for (let y = 12; y < h; y += 14) g.fillRect(j * 21 + 6, -y, 4, 6);
      }
      break;
    case 5:
      path("M-26 0 L-12 -82 H12 L26 0Z");
      g.translate(0, -80);
      g.rotate(0.48);
      for (let j = 0; j < 4; j++) {
        path("M0 0 L-6 -78 L11 -78 L5 -30Z");
        g.rotate(Math.PI / 2);
      }
  }
  g.restore();
}

export function boat(g, band, time) {
  const seconds = Math.max(0, band.c.currentTime - band.startTime);
  const fraction = (seconds / band.buffers.song.duration) % 1;
  g.save();
  g.translate(420 + fraction * 840, 623 + 2 * Math.sin(time / 600));
  g.rotate(0.05 * Math.sin(time / 920));
  g.fillStyle = "#152637";
  g.fill(new Path2D("M-42 0 L43 -4 L25 9 H-26Z"));
  g.fillRect(-4, -72, 2, 72);
  g.fillStyle = "#fff2c9";
  g.fill(
    new Path2D("M-8 -68 Q-12 -40 -33 -6 L-8 -6Z M2 -58 Q24 -38 31 -10 H2Z"),
  );
  g.globalAlpha = 0.5;
  g.fillRect(-92, 12, 114, 2);
  g.fillRect(-55, 19, 66, 2);
  g.restore();
}

export function panorama(world) {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 900;
  const g = canvas.getContext("2d"),
    rand = random(world.seed);
  const [sky, haze, glow, far, mid, near] =
    world.plan?.art?.palette ?? regions[world.region].palette;
  const sun = world.plan?.light ?? glow;
  const gradient = g.createLinearGradient(0, 0, 0, 900);
  [sky, haze, haze, world.plan?.water ?? mid, near].forEach((c, i) =>
    gradient.addColorStop([0, 0.5, 0.61, 0.8, 1][i], c),
  );
  g.fillStyle = gradient;
  g.fillRect(0, 0, 1600, 900);
  if (world.region === 3)
    for (let i = 0; i < 360; i++)
      dot(g, rand() * 1600, rand() * 420, rand() * 1.7, sun);
  const xSun = 924 + rand() * 290;
  for (let i = 5; i > 0; i--) dot(g, xSun, 282, 70 + i * 38, sun + "10");
  dot(g, xSun, 282, 74, sun);
  for (let i = 0; i < 55; i++) {
    g.fillStyle = haze + "30";
    g.fillRect(rand() * 1600, 90 + rand() * 300, rand() * 350, rand() * 8);
  }
  for (const [layer, c] of [far, mid, near].entries()) {
    const phase = rand() * 7;
    const heights = [];
    let noise = 0;
    for (let x = 0; x <= 1600; x += 4) {
      const j = (x / 1600) * 47,
        a = Math.floor(j),
        k = world.contour;
      const pitch =
        (k[a] || 48) * (1 - j + a) + (k[Math.min(47, a + 1)] || 48) * (j - a);
      noise = noise * 0.92 + rand() * 9 - 4.5;
      const y =
        450 +
        layer * 59 -
        (pitch - 43) * (layer === 0 ? 3 : 1) -
        95 * Math.cos(x / 255 + phase) -
        Math.abs(x - xSun) * 0.08 +
        noise;
      heights.push(Math.min(548, y));
    }
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, 550);
    heights.forEach((y, i) => g.lineTo(i * 4, y));
    g.lineTo(1600, 550);
    g.fill();
    if (world.plan?.art && layer === 2) {
      heights.forEach((y, i) => {
        if (i % 5 === 0)
          paint(g, world.plan.art.grove, i * 4, y + 9, 0.13 + rand() * 0.22);
      });
    } else if (layer === 2)
      heights.forEach((y, i) => pine(g, i * 4, y + 6, rand() * 30, c));
  }
  if (world.plan) {
    const sites = world.plan.sites;
    const positions = [
      [1280, 546, 1.15],
      [700, 550, 0.76],
      [399, 550, 0.84],
      [1040, 539, 0.98],
      [880, 550, 0.62],
    ];
    sites.forEach((site, i) => {
      const [x, y, scale] = positions[i];
      g.save();
      g.translate(x, y);
      const size = world.plan.art ? scale * 0.81 : scale;
      g.scale(size, size);
      coast(g, site.landmark, 1.7, false, sun, 0);
      g.restore();
    });
  } else landmark(g, world.region, near, sun);
  // Broken reflections under the horizon.
  for (let y = 551; y < 900; y += 2) {
    g.globalAlpha = 0.52 - (y - 551) / 850;
    g.drawImage(
      canvas,
      0,
      549 - (y - 551),
      1600,
      1,
      (rand() - 0.5) * (y - 520) * 0.2,
      y,
      1600,
      2,
    );
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 470; i++) {
    g.fillStyle = sun + "66";
    const y = rand() * 275;
    g.fillRect(
      xSun + (rand() - 0.5) * (75 + y),
      550 + y,
      rand() * 36,
      1 + rand() * 2,
    );
  }
  for (let i = 0; i < 145; i++) {
    const x = rand() * 1600;
    if (world.plan?.art) {
      if (Math.abs(x - 800) > 545)
        paint(g, world.plan.art.grove, x, 930, 0.4 + rand() * 1.2);
      continue;
    }
    pine(
      g,
      x,
      920,
      80 + rand() * Math.max(0, Math.abs(x - 840) - 390) * 1.45,
      near,
    );
  }
  return canvas;
}

export function port(i, count) {
  if (count === 1) return [50, 50];
  if (count < 6) return [20 + (i * 60) / (count - 1), i % 2 ? 31 : 63];
  return ports[i];
}
const ports = [
  [14, 61],
  [32, 29],
  [47, 68],
  [61, 36],
  [78, 68],
  [87, 22],
];
export function chart(canvas, tracks) {
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, 1200, 640);
  for (let x = 0; x < 1200; x += 60)
    for (let y = 0; y < 640; y += 60) dot(g, x, y, 1.4, "#b9e9d344");
  const waves = random(34);
  g.strokeStyle = "#94dfd22b";
  g.lineWidth = 2;
  for (let i = 0; i < 74; i++) {
    const x = waves() * 1200,
      y = waves() * 640;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 3; k++)
      g.quadraticCurveTo(x + 6 + 12 * k, y + 6, x + 12 + 12 * k, y);
    g.stroke();
  }
  const islands = tracks.map(({ world }, i) => {
    const rand = random(world.seed),
      [u, v] = port(i, tracks.length),
      x = u * 12,
      y = v * 6.4;
    const shape = new Path2D();
    for (let j = 0; j < 96; j++) {
      const a = (j * Math.PI) / 48,
        r = 1 + 0.17 * Math.sin(a * 3) + 0.14 * Math.cos(a * 5) + rand() * 0.09;
      shape.lineTo(Math.cos(a) * 94 * r, Math.sin(a) * 72 * r);
    }
    shape.closePath();
    g.save();
    g.translate(x, y);
    const colors = world.plan?.art?.palette ?? regions[world.region].palette;
    for (const [i, c] of [
      "#9eeede12",
      "#abe7d425",
      world.plan?.light ?? colors[2],
      colors[3],
      world.plan?.water ?? colors[4],
    ].entries()) {
      g.save();
      const scale = [1.36, 1.19, 1, 0.93, 0.72][i];
      g.scale(scale, scale);
      g.fillStyle = c;
      g.fill(shape);
      g.restore();
    }
    for (let j = 0; j < 22; j++)
      if (world.plan?.art)
        paint(
          g,
          world.plan.art.grove,
          rand() * 117 - 58,
          rand() * 66 - 33,
          0.15 + rand() * 0.16,
        );
      else
        pine(
          g,
          rand() * 117 - 58,
          rand() * 66 - 33,
          14 + rand() * 29,
          colors[5],
        );
    g.restore();
    return [x, y];
  });
  g.save();
  g.setLineDash([4, 9]);
  g.strokeStyle = "#fff4c2";
  g.lineWidth = 2;
  g.beginPath();
  islands.forEach(([x, y], i) => {
    if (!i) return g.moveTo(x, y);
    const [a, b] = islands[i - 1];
    g.bezierCurveTo(a + 100, b, x - 115, y, x, y);
  });
  g.stroke();
  g.restore();
}
