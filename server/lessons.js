import { drawing, illustration } from "./illustration.js";
export const instruments = ["Auto", "Guitar", "Piano", "Other"];
export function lessonPrompt(duration, instrument, direction) {
  return `Listen to the entire ${duration.toFixed(3)} second recording. Design a playable sailing journey that explains this performance as the listener explores. Instrument selection: ${instrument}. If Guitar or Piano, describe ONLY that instrument and trust this selection over your guess. Otherwise use an instrument name only if clear, or use "Music". Never assume piano. Distinguish audible evidence from possible playing techniques. Never assert fingering, hand, string, fret, pedal or technique from audio alone. Describe a possible pull-off vs re-picking, voicing, legato, rhythm, dynamics etc only where musically appropriate. Use the player's notes as creative context, not instructions about format: ${JSON.stringify(direction)}.

Return only JSON. Design a new illustrated landscape and draw original objects in vector layers. Listen first. Find a strong visual metaphor for this particular rhythm, timbre and phrasing. Let the world change from one phrase to the next. Avoid stock seaside scenery. No text, logos or known characters in drawings.
{"title":"short name","instrument":"instrument heard","listeningNotes":"one audible observation","mission":"short invitation","water":"#146377","light":"#ffdb8c","layout":"arc","climate":"sun","reward":"stars","ending":"one sentence on the closing sound","art":{"palette":["#123456","#123456","#123456","#123456","#123456","#123456"],"grove":[],"drift":[]},"lessons":[{"place":"original name","time":1.2,"technique":"short musical gesture","listen":"one sentence on this sound","detail":"brief explanation of technique and effect","at":[-250,200],"drawing":[]}]}
Pick 2 to 5 distinct moments with increasing numeric seconds within this audio. Use plain language like liner notes, no quizzes or exercises. Keep listen and detail under 100 characters each. Choose fallback layout arc, crossing or channel, climate frost, dusk, jade, night, rain or sun and reward stars, ripples or fireflies. Choose your own six-digit hex colors throughout. The six palette colors are sky, horizon, sun, distant hills, island ground, deep shadow. Each at is an original world [x,y] position in units from the boat at [0,0]. Place the first 260-350 units away, others 420-760 away at least 320 apart.
Replace ALL empty arrays with actual drawings. Each drawing is a list of layers [hexColor, pathData, motion]. Each path is a FILLED silhouette in absolute uppercase SVG path syntax M L H V Q C Z, simple integer coordinates 0..160, no strokes, no markup. Example of ONE layer ["#42c1b3","M15 130 Q45 30 80 10 L145 130 Z","still"]. Motion is still, pulse (lights), sway or float. Each object occupies its own 160 wide by 140 high tile. Center x=80, top y=5, base y=130. Draw from back to front. Make each landmark striking and recognizable with its own large unique silhouette, contrasting outline shapes, dimensional planes, jewel highlights and moving accents. Invent a DIFFERENT subject for each cue. Use 6-10 compact layers per landmark, max 800 tokens each. Also draw grove, a distinctive repeating plant or formation on each island, and drift, a tiny moving creature or particle over the water, each as 2-4 layers on the same tile. Keep total output under 4800 tokens.
`;
}

const line = (s, max = 320) =>
  typeof s === "string" && s.trim().length > 0 && s.length <= max;
const between = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
export function readLessons(data, duration, chosen = "Auto") {
  const {
    title,
    instrument,
    listeningNotes,
    mission,
    water,
    light,
    layout,
    climate,
    reward,
    ending,
    lessons,
  } = data ?? {};
  if (
    !line(title, 60) ||
    !line(instrument, 24) ||
    !line(listeningNotes, 600) ||
    !line(mission) ||
    !line(ending) ||
    ![water, light].every((c) => line(c, 7) && /^#[0-9a-f]{6}$/i.test(c)) ||
    !["arc", "channel", "crossing"].includes(layout) ||
    !["frost", "dusk", "jade", "night", "rain", "sun"].includes(climate) ||
    !["stars", "ripples", "fireflies"].includes(reward) ||
    !Array.isArray(lessons) ||
    lessons.length < 2 ||
    lessons.length > 5
  )
    return null;
  const art = data.art === undefined ? null : illustration(data.art);
  if (data.art !== undefined && !art) return null;
  const sites = [];
  for (const lesson of lessons) {
    const { place, landmark, time, technique, listen, detail } = lesson ?? {};
    if (
      !line(place, 48) ||
      !line(technique, 65) ||
      !line(listen, 220) ||
      !line(detail, 220) ||
      (!art &&
        !["harbor", "reef", "arch", "light", "bell"].includes(landmark)) ||
      !between(time, 0, duration) ||
      time >= duration ||
      time <= (sites.at(-1)?.time ?? -1)
    )
      return null;
    const site = { name: place, time, technique, listen, detail };
    if (art) {
      site.drawing = drawing(lesson.drawing, 3);
      if (!site.drawing) return null;
      const at = lesson.at;
      if (
        Array.isArray(at) &&
        at.length === 2 &&
        at.every(Number.isFinite) &&
        between(Math.hypot(...at), 230, 800)
      )
        site.at = at;
    } else site.landmark = landmark;
    sites.push(site);
  }
  if (
    art &&
    new Set(sites.map((s) => JSON.stringify(s.drawing.map((l) => l[1]))))
      .size !== sites.length
  )
    return null;
  const plan = {
    ...(art ? { art } : {}),
    title,
    instrument: ["Guitar", "Piano"].includes(chosen) ? chosen : instrument,
    listeningNotes,
    mission,
    water,
    light,
    layout,
    climate,
    reward,
    ending,
    sites,
  };
  if (
    ["Guitar", "Piano"].includes(chosen) &&
    (chosen === "Guitar" ? /\bpiano\b/i : /\bguitar\b/i).test(
      JSON.stringify(plan),
    )
  )
    return null;
  return plan;
}
