export function circle(g, x, y, r, c) {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
export function shape(g, d, c) {
  g.fillStyle = c;
  g.fill(new Path2D(d));
}
export function halo(g, x, y, r, color) {
  const light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, color);
  light.addColorStop(1, "transparent");
  circle(g, x, y, r, light);
}
// Each landmark has its own silhouette even before the player is in range.
export function landmark(g, i, t, lit) {
  const brass = lit ? "#fff1a8" : "#d9984e",
    shadow = "#442e43",
    edge = "#ffe8b3";
  g.save();
  if (i === 0) {
    for (const sign of [-1, 1]) {
      g.save();
      g.scale(sign, 1);
      shape(
        g,
        "M-73 24 L-68 -18 Q-65 -74 1 -77 V-55 Q-39 -53 -40 -12 L-41 24Z",
        shadow,
      );
      shape(g, "M-65 14 V-17 Q-62 -71 1 -73 V-63 Q-52 -61 -54 -15 V14Z", brass);
      shape(g, "M-76 25 L-66 4 H-42 L-32 25Z", edge);
      for (let j = 0; j < 6; j++)
        circle(
          g,
          -58 * Math.cos(0.24 * j),
          -12 - 55 * Math.sin(0.24 * j),
          2,
          edge,
        );
      g.restore();
    }
    for (let j = 0; j < 4; j++) {
      const x = -90 + ((t * 58 + j * 41) % 148),
        y = -33 + j * 11;
      g.strokeStyle = "#ffedbcaf";
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 19, y - 10, x + 37, y);
      g.stroke();
    }
  } else if (i === 1) {
    shape(g, "M-45 11 H45 L31 25 H-33Z", shadow);
    shape(g, "M-38 10 V-53 H38 V10 H31 V-47 H-31 V10Z", "#c0754a");
    shape(g, "M-45 -50 L0 -71 L45 -50Z", shadow);
    g.translate(0, -47);
    g.rotate(Math.sin(t * (lit ? 6 : 2)) * (lit ? 0.22 : 0.06));
    circle(g, 0, 48, 6, edge);
    shape(
      g,
      "M-27 43 Q-17 38 -16 20 Q-14 1 0 1 Q14 1 16 20 Q17 38 27 43Z",
      brass,
    );
    shape(g, "M-14 36 Q-12 4 -3 9 L-6 36Z", edge);
    shape(g, "M-26 42 H26 V46 H-26Z", "#885635");
  } else {
    for (let j = 0; j < 9; j++) {
      g.save();
      g.translate(Math.sin(j * 2.4) * 48, Math.cos(j * 2.4) * 20);
      g.rotate(Math.sin(j * 3.7) * 0.6);
      g.scale(0.7, 0.6 + (j % 3) * 0.3);
      shape(g, "M-10 2 L-8 -32 L0 -55 L12 -28 L8 1Z", "#8eeede");
      shape(g, "M0 -55 L12 -28 L8 1 L0 -6Z", "#3487a7");
      shape(g, "M-8 -32 L0 -55 V-21Z", "#efffe2");
      g.restore();
    }
  }
  g.restore();
}
// Waterline silhouettes and reflections stay anchored as the camera moves.
export function coast(g, kind, t, lit, light, level) {
  g.save();
  const dark = "#233b47",
    sand = "#ffdd96";
  for (let n = 0; n < 12; n++) {
    const w = 66 - n * 4 + 8 * Math.sin(t * 1.3 + n);
    g.fillStyle = n % 2 ? light + "64" : "#07384066";
    g.fillRect(-w / 2 + 8 * Math.sin(n * 13 + t * 2), 10 + n * 3, w, 1.6);
  }
  if (Array.isArray(kind)) {
    // Fading broken reflection beneath the actual silhouette.
    g.save();
    g.globalAlpha *= 0.24;
    g.translate(0, 6);
    g.scale(1, -0.34);
    paint(g, kind, 0, 0, 1, t, level);
    g.restore();
    paint(g, kind, 0, 0, 1, t, level);
  }
  if (kind === "arch" || kind === "bell")
    landmark(g, kind === "arch" ? 0 : 1, t, lit);
  if (kind === "light") {
    g.save();
    g.translate(0, -84);
    g.rotate(t * 0.44);
    const beam = g.createLinearGradient(0, 0, 485, 0);
    beam.addColorStop(0, light + (lit ? "d9" : "75"));
    beam.addColorStop(1, "transparent");
    shape(g, "M0 0 L495 -77 V77 Z", beam);
    g.restore();
    shape(
      g,
      "M-70 10 L-53 -9 L-34 -14 L-26 -24 L17 -23 L40 -10 L53 -8 L73 9 L9 18Z",
      dark,
    );
    shape(g, "M-50 -9 L-19 -27 L24 -23 L37 -11 L17 -4Z", "#62af8c");
    shape(g, "M-19 -14 L-10 -75 H10 L18 -14Z", "#fff3ce");
    shape(
      g,
      "M-14 -48 H13 L14 -36 H-15Z M-11 -70 H11 L12 -60 H-12Z",
      "#d65d42",
    );
    shape(g, "M4 -74 H10 L18 -14 H5Z", "#633d455c");
    shape(
      g,
      "M-16 -74 V-78 H16 V-74Z M-17 -92 L0 -105 L17 -92Z M-5 -14 V-27 Q0 -33 5 -27 V-14Z",
      dark,
    );
    g.fillStyle = sand;
    g.fillRect(-9, -92, 18, 14);
    halo(g, 0, -84, lit ? 105 : 44, light + "c8");
    circle(g, 0, -84, 6, "#fff9cd");
  } else if (kind === "harbor") {
    shape(g, "M-83 8 L-60 -6 H54 L87 6 L54 14 H-57Z", dark);
    for (const x of [-62, -38, 34, 61]) {
      g.fillStyle = "#765148";
      g.fillRect(x, -17, 5, 34);
    }
    shape(g, "M-42 1 V-45 L-7 -77 L30 -45 V1Z", "#bf6641");
    shape(g, "M-7 -76 L30 -45 V1 H-7Z", "#824146");
    shape(g, "M-58 -39 L-7 -87 L44 -40 L30 -38 L-7 -70 L-42 -38Z", dark);
    shape(g, "M-58 -39 L-7 -87 L44 -40 L-7 -78Z", sand);
    for (const x of [-34, 11]) {
      g.fillStyle = sand;
      g.fillRect(x, -35, 14, 18);
      g.fillStyle = dark;
      g.fillRect(x + 6, -35, 2, 18);
      g.fillRect(x, -27, 14, 2);
      halo(g, x + 7, -25, 27, light + "75");
    }
    shape(g, "M-14 2 V-27 Q-7 -34 0 -27 V2Z", dark);
    for (const x of [-61, 64]) lantern(g, x, -20 + Math.sin(t + x) * 2, 0.57);
    if (lit)
      for (let i = 0; i < 5; i++)
        lantern(
          g,
          Math.sin(i * 58) * 74,
          -36 - ((t * 14 + i * 35) % 174),
          0.42,
        );
  } else if (kind === "reef") {
    for (let i = 0; i < 11; i++) {
      g.save();
      g.translate((i - 5) * 12, Math.sin(i * 2) * 12);
      g.rotate(0.52 * Math.sin(i * 2.9) + Math.sin(t + i) * 0.08);
      g.scale(0.7, 0.45 + Math.abs(Math.cos(i * 11)) * 0.75);
      g.lineCap = "round";
      g.lineWidth = 7;
      g.strokeStyle = ["#fa8a79", "#ffca82", "#d75f6d", "#80eac9"][i % 4];
      g.stroke(
        new Path2D(
          "M0 0 V-51 M0 -14 Q-21 -16 -18 -37 M0 -26 Q15 -23 16 -44 M-17 -29 L-26 -37",
        ),
      );
      g.restore();
    }
    for (let j = 0; j < 8; j++) {
      g.save();
      g.translate(Math.sin(t * 0.68 + j * 0.43) * 92, 18 + Math.sin(t + j) * 9);
      g.scale(Math.sign(Math.cos(t * 0.68 + j * 0.43)), 1);
      shape(
        g,
        "M-9 0 Q-2 -7 6 0 Q-2 7 -9 0 L-14 -4 V4Z",
        j % 2 ? sand : "#8bfff0",
      );
      g.restore();
    }
  }
  if (lit)
    for (let j = 0; j < 14; j++) {
      const x = Math.sin(j * 9 + t * 0.33) * 85,
        y = -24 + Math.cos(j * 3.6 + t) * 52;
      halo(g, x, y, 8 + level * 12, light + "88");
      circle(g, x, y, 1.6, light);
    }
  g.restore();
}

export function lantern(g, x, y, size) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  halo(g, 0, 0, 48, "#ffb934ab");
  shape(g, "M-11 -15 H11 L8 11 H-8Z", "#ff9b49");
  shape(g, "M-7 -15 H6 L4 11 H-4Z", "#fff2ae");
  shape(g, "M-12 -17 H12 V-14 H-12Z M-9 11 H9 V14 H-9Z", "#703c38");
  circle(g, 0, 8, 3, "white");
  g.restore();
}

export function coastalWorld(world, plan) {
  if (!plan?.layout) return world;
  const region = ["frost", "dusk", "jade", "night", "rain", "sun"].indexOf(
    plan.climate,
  );
  const sites = plan.sites.map((site, i) => ({
    ...site,
    landmark:
      site.drawing ??
      site.landmark ??
      (i === plan.sites.length - 1
        ? "light"
        : ["harbor", "reef", "arch", "bell"][i]),
  }));
  return { ...world, name: plan.title, region, plan: { ...plan, sites } };
}

// A validated drawing uses a 160×140 artboard with the waterline at y=130.
// Compile each layer once. The cache goes away with the album or voyage.
const paths = new WeakMap();
export function paint(g, layers, x, y, scale, t = 0, level = 0) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  for (const layer of layers) {
    const [color, d, motion] = layer;
    if (!paths.has(layer)) paths.set(layer, new Path2D(d));
    g.save();
    if (motion === "sway")
      g.rotate(Math.sin(t * 1.3) * (0.032 + 0.038 * level));
    if (motion === "float") g.translate(0, Math.sin(t * 2) * (3 + level * 3));
    if (motion === "pulse") {
      g.globalAlpha *= 0.77 + 0.18 * Math.sin(t * 3) + 0.05 * level;
      g.shadowColor = color;
      g.shadowBlur = 4 + level * 10;
    }
    g.translate(-80, -130);
    g.fillStyle = color;
    g.fill(paths.get(layer));
    g.restore();
  }
  g.restore();
}
