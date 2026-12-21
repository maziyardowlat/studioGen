import { extraParts, programList } from "./instruments.js";
import { parts } from "./valley-band.js";
export const ranges = {
  ...Object.fromEntries(parts.map((k) => [k, [0, 100]])),
  bpm: [45, 180],
  filter: [0, 100],
  wind: [0, 4],
  width: [0, 100],
};
export const enums = {
  weather: ["clear", "rain", "snow", "fog"],
  light: ["day", "dusk", "night"],
  tone: ["piano", "organ"],
  drumStyle: ["sticks", "brushes"],
};
export const properties = {
  layers: {
    type: "ARRAY",
    description:
      "Add instruments or set volumes. Mute the old instrument when replacing it. Choose these program IDs: " +
      programList,
    items: {
      type: "OBJECT",
      properties: {
        instrument: { type: "STRING" },
        volume: {
          type: "NUMBER",
          description: "0 to mute, 65 normal, 100 maximum",
        },
        style: { type: "STRING", description: "solo, strum, or arpeggio" },
      },
      required: ["instrument", "volume"],
    },
  },
  ...Object.fromEntries(
    Object.entries(ranges)
      .filter(([k]) => !extraParts.includes(k))
      .map(([k, r]) => [k, { type: "NUMBER", description: r.join(" to ") }]),
  ),
  ...Object.fromEntries(
    Object.entries(enums).map(([k, values]) => [
      k,
      { type: "STRING", enum: values },
    ]),
  ),
  ...Object.fromEntries(
    ["undo", "reset", "play"].map((k) => [k, { type: "BOOLEAN" }]),
  ),
  chords: {
    type: "STRING",
    description:
      "Space separated chord symbols, one per bar. C Dm Fmaj7 G7 etc. Up to 16.",
  },
  bassFrom: {
    type: "STRING",
    enum: ["mic", "lead"],
    description:
      "Turn recent microphone phrase or current lead melody into a bassline.",
  },
  melody: {
    type: "ARRAY",
    items: { type: "INTEGER" },
    description: "Lead MIDI notes, one per beat, 36 to 96 or 0 rest. Up to 64.",
  },
  seconds: {
    type: "NUMBER",
    description: "Loop this many seconds of local jam microphone history.",
  },
  ago: {
    type: "NUMBER",
    description: "Seconds before now when loop ends. Total memory 60s.",
  },
};
