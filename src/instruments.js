// Program order from https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/names.json
const banks = [
  "acoustic_grand_piano",
  "bright_acoustic_piano",
  "electric_grand_piano",
  "honkytonk_piano",
  "electric_piano_1",
  "electric_piano_2",
  "harpsichord",
  "clavinet",
  "celesta",
  "glockenspiel",
  "music_box",
  "vibraphone",
  "marimba",
  "xylophone",
  "tubular_bells",
  "dulcimer",
  "drawbar_organ",
  "percussive_organ",
  "rock_organ",
  "church_organ",
  "reed_organ",
  "accordion",
  "harmonica",
  "tango_accordion",
  "acoustic_guitar_nylon",
  "acoustic_guitar_steel",
  "electric_guitar_jazz",
  "electric_guitar_clean",
  "electric_guitar_muted",
  "overdriven_guitar",
  "distortion_guitar",
  "guitar_harmonics",
  "acoustic_bass",
  "electric_bass_finger",
  "electric_bass_pick",
  "fretless_bass",
  "slap_bass_1",
  "slap_bass_2",
  "synth_bass_1",
  "synth_bass_2",
  "violin",
  "viola",
  "cello",
  "contrabass",
  "tremolo_strings",
  "pizzicato_strings",
  "orchestral_harp",
  "timpani",
  "string_ensemble_1",
  "string_ensemble_2",
  "synth_strings_1",
  "synth_strings_2",
  "choir_aahs",
  "voice_oohs",
  "synth_choir",
  "orchestra_hit",
  "trumpet",
  "trombone",
  "tuba",
  "muted_trumpet",
  "french_horn",
  "brass_section",
  "synth_brass_1",
  "synth_brass_2",
  "soprano_sax",
  "alto_sax",
  "tenor_sax",
  "baritone_sax",
  "oboe",
  "english_horn",
  "bassoon",
  "clarinet",
  "piccolo",
  "flute",
  "recorder",
  "pan_flute",
  "blown_bottle",
  "shakuhachi",
  "whistle",
  "ocarina",
  "lead_1_square",
  "lead_2_sawtooth",
  "lead_3_calliope",
  "lead_4_chiff",
  "lead_5_charang",
  "lead_6_voice",
  "lead_7_fifths",
  "lead_8_bass__lead",
  "pad_1_new_age",
  "pad_2_warm",
  "pad_3_polysynth",
  "pad_4_choir",
  "pad_5_bowed",
  "pad_6_metallic",
  "pad_7_halo",
  "pad_8_sweep",
  "fx_1_rain",
  "fx_2_soundtrack",
  "fx_3_crystal",
  "fx_4_atmosphere",
  "fx_5_brightness",
  "fx_6_goblins",
  "fx_7_echoes",
  "fx_8_scifi",
  "sitar",
  "banjo",
  "shamisen",
  "koto",
  "kalimba",
  "bagpipe",
  "fiddle",
  "shanai",
  "tinkle_bell",
  "agogo",
  "steel_drums",
  "woodblock",
  "taiko_drum",
  "melodic_tom",
  "synth_drum",
  "reverse_cymbal",
  "guitar_fret_noise",
  "breath_noise",
  "seashore",
  "bird_tweet",
  "telephone_ring",
  "helicopter",
  "applause",
  "gunshot",
];
const families = [
  "Piano",
  "Chromatic percussion",
  "Organ",
  "Guitar",
  "Bass",
  "Strings",
  "Ensemble",
  "Brass",
  "Reeds",
  "Pipe",
  "Synth lead",
  "Synth pad",
  "Synth effects",
  "World",
  "Percussion",
  "Sound effects",
];
const clean = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const aliases = {
  "nylon string acoustic guitar": 24,
  "acoustic nylon string guitar": 24,
  "nylon string guitar": 24,
  "nylon guitar": 24,
  "nylon acoustic guitar": 24,
  "classical guitar": 24,
  guitar: 24,
  "acoustic guitar": 25,
  "steel string acoustic guitar": 25,
  "steel string guitar": 25,
  "steel guitar": 25,
  "jazz guitar": 26,
  "jazz electric guitar": 26,
  "electric guitar": 27,
  "clean guitar": 27,
  "clean electric guitar": 27,
  "muted guitar": 28,
  "muted electric guitar": 28,
  "overdrive guitar": 29,
  "overdriven electric guitar": 29,
  "distorted guitar": 30,
  "distorted electric guitar": 30,
  "distortion electric guitar": 30,
  "heavy guitar": 30,
  "grand piano": 0,
  "electric piano": 4,
  rhodes: 4,
  hammond: 16,
  "pipe organ": 19,
  "electric bass": 33,
  "bass guitar": 33,
  "slap bass": 36,
  "synth bass": 38,
  harp: 46,
  choir: 52,
  brass: 61,
  horn: 60,
  sax: 66,
  saxophone: 66,
  "pan flute": 75,
  bagpipes: 109,
  taiko: 116,
};
export const catalog = banks.map((bank, i) => {
  const id = bank === "tenor_sax" ? "saxophone" : bank;
  const name = clean(bank).replace(/\b\w/g, (c) => c.toUpperCase());
  const family = families[i >> 3];
  const role =
    i >= 112 || i === 47
      ? "hit"
      : (i >= 32 && i < 40) || [42, 43, 58, 70].includes(i)
        ? "bass"
        : (i >= 24 && i < 32) || [45, 46, 104, 105, 106, 107, 108].includes(i)
          ? "pluck"
          : (i >= 88 && i < 104) ||
              (i >= 48 && i < 55) ||
              [41, 44, 61, 62, 63].includes(i)
            ? "pad"
            : i < 16
              ? "keys"
              : "solo";
  return { bank, id, name, family, role, number: i + 1 };
});
export const programs = new Map(catalog.map((item) => [item.id, item]));
export const extraParts = catalog
  .map((x) => x.id)
  .filter((k) => !["saxophone", "violin"].includes(k));
export const labelFor = (k) =>
  programs.get(k)?.name ?? k[0].toUpperCase() + k.slice(1);
const names = new Map(catalog.map(({ bank, id }) => [clean(bank), id]));
for (const [key, index] of Object.entries(aliases))
  names.set(key, catalog[index].id);
for (const sax of ["alto", "tenor", "soprano", "baritone"])
  names.set(sax + " saxophone", names.get(sax + " sax"));
const phrases = [...names.keys()].sort((a, b) => b.length - a.length);
export function identify(text) {
  if (typeof text !== "string") return;
  return names.get(clean(text));
}
// Consume the longest label so "electric bass" doesn't also add the synth bass.
export function recognize(text, active = []) {
  let rest = " " + clean(text) + " ";
  const ids = new Set();
  for (const phrase of phrases) {
    const token = " " + phrase + " ";
    if (!rest.includes(token)) continue;
    let id = names.get(phrase);
    if (
      phrase === "guitar" &&
      /mute|drop|remove|quieter|louder|lower|replace|swap|stop|off/.test(text)
    )
      id = active.find((k) => programs.get(k)?.family === "Guitar") || id;
    ids.add(id);
    rest = rest.replaceAll(token, " ");
  }
  return { ids: [...ids], rest: rest.trim() };
}
export const programList = catalog.map((p) => p.id).join(", ");

// Each role has its own rhythm and register. All offsets are fractions of a phrase.
export function pattern(id, root, third, phrase, style = "") {
  const { role, number } = programs.get(id);
  const chord = [root, root + third, root + 7, root + 12, root + third + 12];
  const base = role === "bass" ? 36 : role === "solo" ? 60 : 48;
  const result = [];
  const add = (offset, index, length, level = 0.17) =>
    result.push([offset, base + chord[index], length, level]);
  if (/solo|melod|lick/.test(style) || role === "solo") {
    add(0.08, phrase % 2 ? 1 : 0, 0.32);
    add(0.47, phrase % 2 ? 0 : 2, 0.21);
    if (phrase % 2 === 0) add(0.74, 1, 0.23);
  } else if (role === "bass") {
    add(0, 0, 0.6, 0.23);
    add(0.73, phrase % 2 ? 2 : 3, 0.22, 0.18);
  } else if (role === "pad") {
    for (const degree of [0, 1, 2]) add(0.02, degree, 0.96, 0.092);
  } else if (role === "hit") {
    add(0, 3, 0.28);
    if (number <= 120) add(0.55, 3, 0.24, 0.12);
  } else if (/strum|chord/.test(style) || [30, 31].includes(number)) {
    for (const t of [0, 0.52])
      for (const i of [0, 2, 3]) add(t + i * 0.012, i, 0.4, 0.13);
  } else {
    const sequence = phrase % 2 ? [0, 1, 3, 2] : [0, 2, 1, 3];
    sequence.forEach((degree, i) =>
      add(i * 0.25, degree, 0.4, i ? 0.145 : 0.2),
    );
  }
  return result;
}
