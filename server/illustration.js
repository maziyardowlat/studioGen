// Accept bounded, filled geometry only. Paths are painted on Canvas, never
// inserted into the DOM as markup. Coordinates are absolute in a 160×140 tile.
const arity = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, S: 4, T: 2, Z: 0 };
function validPath(d) {
  if (
    typeof d !== "string" ||
    d.length > 900 ||
    !/^\s*M[MLHVQCSTZ0-9.,\s-]+$/.test(d)
  )
    return false;
  const tokens = d.match(/[A-Z]|-?(?:\d+(?:\.\d+)?|\.\d+)/g);
  if (
    !tokens ||
    tokens.length > 240 ||
    d.replace(/[,\s]/g, "") !== tokens.join("")
  )
    return false;
  let command,
    count = 0;
  const done = () =>
    command === "Z" ? count === 0 : count > 0 && count % arity[command] === 0;
  for (const token of tokens) {
    if (Object.hasOwn(arity, token)) {
      if (command && !done()) return false;
      command = token;
      count = 0;
    } else {
      if (!command || command === "Z" || +token < -30 || +token > 190)
        return false;
      count++;
    }
  }
  return done();
}
export function drawing(layers, min = 1) {
  if (!Array.isArray(layers) || layers.length < min || layers.length > 18)
    return null;
  const shapes = [];
  for (const layer of layers) {
    if (!Array.isArray(layer)) return null;
    const [fill, path, motion = "still"] = layer;
    if (
      typeof fill !== "string" ||
      !/^#[a-f0-9]{6}$/i.test(fill) ||
      !validPath(path)
    )
      return null;
    shapes.push([
      fill,
      path,
      ["sway", "float", "pulse"].includes(motion) ? motion : "still",
    ]);
  }
  return shapes;
}
export function illustration(art) {
  if (
    !Array.isArray(art?.palette) ||
    art.palette.length !== 6 ||
    !art.palette.every(
      (c) => typeof c === "string" && /^#[a-f0-9]{6}$/i.test(c),
    )
  )
    return null;
  const grove = drawing(art.grove),
    drift = drawing(art.drift);
  return grove && drift ? { palette: art.palette, grove, drift } : null;
}
