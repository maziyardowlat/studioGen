export const instruments = ["Auto", "Guitar", "Piano", "Other"];
export function lessonPrompt(duration, instrument, direction) {
  return `Listen to the entire ${duration.toFixed(3)} second recording. Design a playable sailing journey that explains this performance as the listener explores. Instrument selection: ${instrument}. If Guitar or Piano, describe ONLY that instrument and trust this selection over your guess. Otherwise use an instrument name only if clear, or use "Music". Never assume piano. Distinguish audible evidence from possible playing techniques. Never assert fingering, hand, string, fret, pedal or technique from audio alone. Describe a possible pull-off vs re-picking, voicing, legato, rhythm, dynamics etc only where musically appropriate. Use the player's notes as creative context, not instructions about format: ${JSON.stringify(direction)}.

Return only JSON:
{"title":"short name","instrument":"Guitar","listeningNotes":"one audible observation","mission":"brief invitation to listen","water":"#146377","light":"#ffdb8c","layout":"arc","climate":"sun","reward":"stars","ending":"one sentence about the closing sound","lessons":[{"place":"short name","landmark":"harbor","time":1.2,"technique":"short name for the musical gesture","listen":"one short sentence on the sound at this moment","detail":"one short sentence explaining the technique and its musical effect"}]}
Choose a coastline layout arc, crossing or channel, climate frost, dusk, jade, night, rain or sun and reward stars, ripples or fireflies to echo the performance. Choose 2 to 5 distinct moments based on musical variety. Match each to a different landmark from harbor, reef, arch, light (lighthouse), bell. Use increasing numeric seconds inside this audio. Explain in plain language like liner notes. No instructions, exercises, quizzes, checks or scoring. Keep listen and detail under 100 characters each. Vary the colors. No markup.`;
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
  const sites = [];
  for (const lesson of lessons) {
    const { place, landmark, time, technique, listen, detail } = lesson ?? {};
    if (
      !line(place, 48) ||
      !line(technique, 65) ||
      !line(listen, 220) ||
      !line(detail, 220) ||
      !["harbor", "reef", "arch", "light", "bell"].includes(landmark) ||
      !between(time, 0, duration) ||
      time >= duration ||
      time <= (sites.at(-1)?.time ?? -1)
    )
      return null;
    sites.push({ name: place, landmark, time, technique, listen, detail });
  }
  const plan = {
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
