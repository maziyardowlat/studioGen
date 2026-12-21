// A bundled chart. The matching recording stays on the listener’s device.
export const chartId = "e6ea5b1ad6d9e43d74a51274";
export const shallows = {
  title: "Sunlit Shallows",
  instrument: "Guitar",
  listeningNotes:
    "A gentle fingerpicked acoustic guitar progression moves through open, resonant chords with a bright, delicate top melody and a brief descending ornament.",
  water: "#146377",
  light: "#ffdb8c",
  layout: "arc",
  climate: "sun",
  reward: "ripples",
  ending: "The final open chord rings out smoothly over calm, sunlit water.",
  sites: [
    {
      name: "Warm Inlet",
      time: 0.8,
      technique: "Arpeggio balance",
      listen:
        "The chord unfolds one note at a time. Listen for the low note still ringing as the brighter strings come in above it.",
    },
    {
      name: "Coral Bend",
      time: 4.1,
      technique: "Rhythm echo",
      listen:
        "The chord changes, but the spacing between the plucked notes stays nearly the same. That repeated pulse gives the phrase its rolling feel.",
    },
    {
      name: "Driftwood Pass",
      time: 7.1,
      technique: "Pull-off vs re-pick",
      listen:
        "Hear how the melody slips down without a distinct second attack? One possible explanation is a pull-off. The fretting finger releases the higher note, letting the lower one sound without another pick stroke.",
    },
    {
      name: "Shallows Rest",
      time: 11.5,
      technique: "Sustain and release",
      listen:
        "Listen past the last attack. The strings keep vibrating, so the notes blend together as the chord fades.",
    },
  ],
};

// Helium artwork and listening cues only. No audio or video.
export const illustratedShallows = {
  art: {
    palette: ["#7ae6d7", "#ffe8a3", "#fff4c2", "#1e9b9e", "#d4b475", "#0c4f59"],
    grove: [
      ["#0e7a78", "M70 130 Q55 90 68 65 Q80 95 75 130 Z", "sway"],
      ["#25b8ab", "M85 130 Q100 85 92 55 Q75 90 80 130 Z", "sway"],
      ["#ffe066", "M68 65 Q62 55 72 52 Q76 62 68 65 Z", "pulse"],
    ],
    drift: [
      ["#9ef7e8", "M70 70 Q80 60 90 70 Q80 80 70 70 Z", "float"],
      ["#ffffff", "M76 70 Q80 66 84 70 Q80 74 76 70 Z", "pulse"],
    ],
  },
  title: "Sunlit Shallows",
  instrument: "Guitar",
  listeningNotes:
    "Crisp plucked acoustic guitar phrases move over a steady bass into a bright, ringing chord.",
  mission:
    "Sail the luminous turquoise shallows to discover four living musical sculptures.",
  water: "#128594",
  light: "#ffe48f",
  layout: "arc",
  climate: "sun",
  reward: "ripples",
  ending:
    "A bright, open chord sustains and slowly dissolves into the warm turquoise water.",
  sites: [
    {
      name: "Ripple Spire",
      time: 0.6,
      technique: "Plucked rhythm",
      listen: "Crisp, evenly spaced plucked notes open the phrase.",
      detail: "Clean separation lets each acoustic string ring over the water.",
      drawing: [
        ["#0c4f59", "M35 130 L50 105 L110 105 L125 130 Z", "still"],
        ["#168a8a", "M55 105 Q60 55 80 15 Q100 55 105 105 Z", "still"],
        ["#36d6c3", "M65 105 Q70 60 80 28 Q90 60 95 105 Z", "sway"],
        ["#ff9e6d", "M45 95 L80 45 L115 95 L80 80 Z", "still"],
        ["#ffe066", "M74 28 Q80 10 86 28 Q80 42 74 28 Z", "pulse"],
        ["#b5fff4", "M60 112 Q80 102 100 112 Q80 120 60 112 Z", "pulse"],
        ["#ffffff", "M78 52 L82 52 L82 88 L78 88 Z", "still"],
      ],
      at: [-280, 120],
    },
    {
      name: "Bass Coral Arch",
      time: 3.5,
      technique: "Walking bass",
      listen: "Lower, warmer notes ground the melody as the harmony shifts.",
      detail: "Steady bass tones anchor the higher plucked voices.",
      drawing: [
        [
          "#0b3d47",
          "M20 130 Q30 40 80 30 Q130 40 140 130 L110 130 Q105 70 80 65 Q55 70 50 130 Z",
          "still",
        ],
        [
          "#1a7882",
          "M30 130 Q40 50 80 40 Q120 50 130 130 L115 130 Q108 75 80 70 Q52 75 45 130 Z",
          "still",
        ],
        ["#ff785a", "M35 80 Q50 55 70 65 Q55 85 35 80 Z", "sway"],
        ["#ff9e6d", "M125 80 Q110 55 90 65 Q105 85 125 80 Z", "sway"],
        ["#36d6c3", "M70 42 L80 18 L90 42 Z", "pulse"],
        ["#ffe48f", "M65 110 Q80 90 95 110 Q80 125 65 110 Z", "float"],
        ["#ffffff", "M75 106 Q80 98 85 106 Q80 112 75 106 Z", "pulse"],
      ],
      at: [-100, -440],
    },
    {
      name: "Pearl Slip Gate",
      time: 7,
      technique: "Possible pull-off",
      listen: "A quick descending flicker connects two notes smoothly.",
      detail: "Could be a pull-off or light re-picking; the effect is fluid.",
      drawing: [
        ["#0c4f59", "M30 130 L45 110 L115 110 L130 130 Z", "still"],
        ["#22a6a6", "M45 110 Q35 60 65 30 L78 45 Q55 70 62 110 Z", "still"],
        ["#22a6a6", "M115 110 Q125 60 95 30 L82 45 Q105 70 98 110 Z", "still"],
        ["#7ef7e6", "M65 30 Q80 15 95 30 L80 48 Z", "pulse"],
        ["#ffcf70", "M72 65 Q80 55 88 65 Q80 75 72 65 Z", "float"],
        ["#ff8c66", "M68 85 Q80 75 92 85 Q80 95 68 85 Z", "sway"],
        ["#ffffff", "M76 62 L84 62 L80 72 Z", "pulse"],
      ],
      at: [320, -360],
    },
    {
      name: "Sunbloom Lantern",
      time: 11.2,
      technique: "Final sustain",
      listen: "A warm, resonant chord rings brightly into the open air.",
      detail: "Open strings blend and decay gradually without damping.",
      drawing: [
        ["#0c4f59", "M50 130 L68 95 L92 95 L110 130 Z", "still"],
        ["#1e9b9e", "M68 95 Q40 65 30 40 Q60 55 74 88 Z", "sway"],
        ["#1e9b9e", "M92 95 Q120 65 130 40 Q100 55 86 88 Z", "sway"],
        ["#ff9e6d", "M65 88 Q50 50 80 15 Q110 50 95 88 Z", "pulse"],
        ["#ffe066", "M70 82 Q60 52 80 28 Q100 52 90 82 Z", "pulse"],
        ["#fff5cc", "M74 68 Q80 48 86 68 Q80 78 74 68 Z", "pulse"],
        ["#7ef7e6", "M45 108 Q80 98 115 108 Q80 118 45 108 Z", "float"],
      ],
      at: [520, 140],
    },
  ],
};
