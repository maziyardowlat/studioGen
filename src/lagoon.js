// Divide the performance by time so every discovery plays a different passage.
// Locations depend on its register, the timing of the feature and the island seed.
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const radius = 1040;
export const reach = 104;
export function lagoon(world, events, duration) {
  const keys = events.filter((e) => e.part === "keys");
  const angle = ((world.seed % 360) * Math.PI) / 180;
  const polar = (a, r) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  const sites = [0, 1, 2].map((i) => {
    const start = (duration * i) / 3,
      end = (duration * (i + 1)) / 3;
    const notes = keys.filter((n) => n.time >= start && n.time < end);
    const value = (n) => [n.pitch, n.duration, -n.pitch][i];
    const best = notes.reduce(
      (a, n) => (!a || value(n) > value(a) ? n : a),
      null,
    );
    const time = best?.time ?? start;
    const name = best
      ? ["High note", "Held note", "Low note"][i]
      : ["Opening", "Middle", "Closing"][i];
    const detail = best
      ? ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"][
          best.pitch % 12
        ] +
        (Math.floor(best.pitch / 12) - 1)
      : "";
    return {
      ...polar(
        angle +
          (i * Math.PI * 2) / 3 +
          ((time - start) / (end - start) - 0.5) * 0.48,
        500 +
          Math.min(280, Math.abs((best?.pitch ?? 60) - 54) * 7 + notes.length),
      ),
      name,
      detail,
      offset: Math.max(start, time - Math.min(1.2, duration / 12)),
      time,
      phrase: notes
        .filter((n) => Math.abs(n.time - time) < 2)
        .slice(0, 18)
        .map((n) => n.pitch),
    };
  });
  const land = [{ x: 0, y: -107, r: 52 }];
  for (let i = 0; i < 3; i++) {
    const a = angle + ((i + 0.5) * Math.PI * 2) / 3;
    land.push(
      { ...polar(a, 420), r: 97 + world.contour[i * 12] / 2 },
      { ...polar(a + 0.32, 780), r: 115 },
      { ...polar(a - 0.35, 865), r: 67 },
    );
  }
  return { sites, land };
}

export function move(p, dx, dy, land) {
  let x = p.x + dx,
    y = p.y + dy;
  for (const rock of land) {
    const d = Math.hypot(x - rock.x, y - rock.y);
    if (d < rock.r + 17) {
      const a = Math.atan2(y - rock.y, x - rock.x);
      x = rock.x + Math.cos(a) * (rock.r + 17);
      y = rock.y + Math.sin(a) * (rock.r + 17);
    }
  }
  const scale = Math.max(1, Math.hypot(x, y) / radius);
  return { x: x / scale, y: y / scale };
}
