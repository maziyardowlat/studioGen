// Shared by the lab page and the local server: the style presets, the words that describe a
// session, and the text that would be sent to an image model. Everything here is fixed phrases
// and numbers. Nothing in this file talks to a network.

// How a session's tone maps to the three stand-in pictures each style has.
export const BUCKETS = ['calm', 'building', 'intense'];
export const bucketOf = profile => ({ clean: 'calm', crunchy: 'building', heavy: 'intense' })[profile?.tone] || 'calm';

// Each style is a look, a place, and three moods of that place chosen by how gritty the playing is.
// The looks describe a technique and never name a studio, a film or a living artist.
export const STYLES = {
  anime: {
    label: 'Anime film', vibe: 'hand-painted film backgrounds, big skies', ambience: 'petals', palette: 'meadow',
    look: 'A hand-painted background from a Japanese animated feature film: gouache and poster colour, towering crisp cumulus clouds, lush saturated greens, soft warm light and fine brush detail.',
    scene: 'Rolling alpine meadows above a small European hill town, with snow-capped mountains far off.',
    tone: { clean: 'A bright clear day, white clouds drifting, wildflowers in the grass.', crunchy: 'Dark weather rolling over the hills, smoke and steam on the wind, the grass bending.', heavy: 'Night. The town below is lit orange by fires, ash and sparks fill the air under a red sky.' },
  },
  winter: {
    label: 'Indie · sad winter', vibe: 'bare trees, grey light, film grain', ambience: 'snow', palette: 'ocean',
    look: 'A quiet, melancholy winter picture with the feel of faded 35mm film: muted blue-greys, soft grain, low overcast light and a lot of empty space.',
    scene: 'A snow-covered field with a wooden fence, bare trees and one distant house.',
    tone: { clean: 'Still air and thin sunlight on untouched snow, long pale shadows.', crunchy: 'Heavy cloud coming in, snow starting to fall, the light going flat and cold.', heavy: 'A blizzard: wind-driven snow, the trees half lost in white, everything dark at the edges.' },
  },
  print: {
    label: 'Woodblock print', vibe: 'flat colour, bold outlines, ukiyo-e', ambience: 'rain', palette: 'ocean',
    look: 'A Japanese ukiyo-e woodblock print: flat areas of colour, bold dark outlines, visible paper grain, graded indigo skies.',
    scene: 'A coastal village with a wooden bridge, pines and a far mountain.',
    tone: { clean: 'A calm evening, soft snow or mist, a few figures crossing quietly.', crunchy: 'A sudden shower: slanting lines of rain, people hurrying, dark cloud at the top of the sheet.', heavy: 'A huge clawed wave rising over the boats, spray flying, the mountain tiny behind it.' },
  },
  impression: {
    label: 'Impressionist', vibe: 'broken colour, light on water', ambience: 'motes', palette: 'dusk',
    look: 'An impressionist oil painting: short visible strokes of broken colour, soft edges, light dissolving into atmosphere.',
    scene: 'A pond and a harbour beyond it, seen across water.',
    tone: { clean: 'Still water with lilies and reflected sky, gentle greens and violets.', crunchy: 'A hazy sunrise, an orange sun through mist, restless strokes on the water.', heavy: 'A night sky in swirling, turbulent strokes, stars blazing over a dark village.' },
  },
  gothic: {
    label: 'Heavy · gothic', vibe: 'ruins, fire, vast dark skies', ambience: 'embers', palette: 'ember',
    look: 'A vast, dark Romantic oil painting in the sublime tradition: deep shadow, tiny figures, towering scale and dramatic light.',
    scene: 'A ruined abbey among bare oaks at the edge of a mountain valley.',
    tone: { clean: 'Dusk, mist on the ground, a pale band of light behind the ruin.', crunchy: 'A cavernous hall of fire and colonnades, a river of light below a black sky.', heavy: 'The mountains breaking apart, lightning, a red glow and rock falling into the valley.' },
  },
};
// The four words that do not depend on the style. Tone is the fifth and comes from the style.
export const WORDS = {
  loudness: { soft: 'Muted, gentle tones and low contrast.', moderate: 'Balanced contrast and a settled light.', loud: 'Dramatic lighting and strong contrast.' },
  pace: { slow: 'Everything is still, drawn with long, slow marks.', steady: 'An even, measured rhythm to the marks.', fast: 'Quick, energetic marks and a sense of rushing movement.' },
  motion: { still: 'The air is steady.', swaying: 'Everything leans and ripples in a slow wind.' },
  register: { low: 'Visual weight sits low in the picture, in warm, earthy colours.', middle: 'Visual weight is spread evenly.', high: 'The light gathers high in the picture, in cool, bright colours.' },
};
const ENDING = 'Compose a wide landscape picture and keep important subjects inside the central 80% of the frame. No text, letters, logos, borders, UI, people in the foreground or instruments.';
export const validStyle = id => typeof id === 'string' && Object.hasOwn(STYLES, id);
export const validProfile = profile => Boolean(profile) && typeof profile === 'object'
  && ['clean', 'crunchy', 'heavy'].includes(profile.tone)
  && Object.entries(WORDS).every(([key, words]) => typeof profile[key] === 'string' && Object.hasOwn(words, profile[key]));

// Experiment 2: the same five words as Painted sky, but the place and the look come from the style.
export function stylePrompt(style, profile) {
  if (!validStyle(style)) throw new Error('Unknown style');
  if (!validProfile(profile)) throw new Error('Unknown session profile');
  const chosen = STYLES[style];
  return [chosen.look, chosen.scene, chosen.tone[profile.tone], ...Object.entries(WORDS).map(([key, words]) => words[profile[key]]), ENDING].join(' ');
}

// Experiment 3: small things that pop in over a still picture. Each has the part of the picture it
// belongs in (as fractions of the height) and the words that would ask a model for it.
export const ASSETS = {
  flower: { phrase: 'wildflower on a thin stem', zone: [.8, .96] },
  petal: { phrase: 'drifting flower petal', zone: [.2, .8] },
  butterfly: { phrase: 'butterfly with open wings', zone: [.45, .85] },
  bird: { phrase: 'small bird in flight, seen from the side', zone: [.12, .5] },
  cloud: { phrase: 'small puffy cloud', zone: [.06, .4] },
  lantern: { phrase: 'glowing paper lantern', zone: [.3, .75] },
  star: { phrase: 'falling star with a short bright tail', zone: [.04, .4] },
  snowflake: { phrase: 'large six-armed snowflake', zone: [.05, .7] },
  flame: { phrase: 'small living flame', zone: [.6, .92] },
  crow: { phrase: 'black crow in flight', zone: [.1, .55] },
};
// Which things come in at which intensity: gentle playing first, then louder, then heavy.
export const TIERS = [['flower', 'petal', 'butterfly'], ['bird', 'cloud', 'petal'], ['lantern', 'star', 'bird'], ['flame', 'crow', 'star']];
export const SCENES = {
  castle: { label: 'Castle in the clouds', image: 'anime-calm', style: 'anime', tiers: [['petal', 'butterfly'], ['bird', 'cloud'], ['lantern', 'star', 'bird'], ['flame', 'crow', 'star']] },
  meadow: { label: 'Alpine meadow', image: 'anime-meadow', style: 'anime', tiers: TIERS },
  snow: { label: 'Snow field', image: 'winter-calm', style: 'winter', tiers: [['snowflake'], ['snowflake', 'bird', 'cloud'], ['lantern', 'star', 'snowflake'], ['crow', 'flame', 'star']] },
  ruin: { label: 'Ruined abbey', image: 'gothic-calm', style: 'gothic', tiers: [['petal', 'lantern'], ['bird', 'cloud'], ['crow', 'star'], ['flame', 'crow', 'flame']] },
};
export const tierOf = intensity => intensity < .22 ? 0 : intensity < .45 ? 1 : intensity < .7 ? 2 : 3;
export const validAsset = id => typeof id === 'string' && Object.hasOwn(ASSETS, id);
export function assetPrompt(style, asset) {
  if (!validStyle(style)) throw new Error('Unknown style');
  if (!validAsset(asset)) throw new Error('Unknown asset');
  return `${STYLES[style].look} One single ${ASSETS[asset].phrase}, alone and centred, filling most of the frame, on a fully transparent background. No ground, no shadow, no scenery, no text.`;
}

// Experiment 4: no scene and no style, only measurements. The server rebuilds this object from the
// numbers it is given, so free text can never ride along.
const number = (value, low, high, places = 2) => Number.isFinite(value) ? Number(Math.min(high, Math.max(low, value)).toFixed(places)) : 0;
const series = (list, low, high, places) => Array.isArray(list) ? list.slice(-24).map(value => number(value, low, high, places)) : [];
export function cleanData(data = {}) {
  data = data && typeof data === 'object' ? data : {};
  return {
    seconds: number(data.seconds, 0, 600, 1), notes: number(data.notes, 0, 5000, 0), notes_per_minute: number(data.notes_per_minute, 0, 2000, 0),
    strums: number(data.strums, 0, 5000, 0), silence: number(data.silence, 0, 1),
    loudness: { mean: number(data.loudness?.mean, 0, 1), peak: number(data.loudness?.peak, 0, 1) },
    grit: { mean: number(data.grit?.mean, 0, 1), peak: number(data.grit?.peak, 0, 1) },
    wobble: number(data.wobble, 0, 1), brightness: number(data.brightness, 0, 1),
    pitch_hz: { low: number(data.pitch_hz?.low, 0, 5000, 0), high: number(data.pitch_hz?.high, 0, 5000, 0) },
    series: { loudness: series(data.series?.loudness, 0, 1), grit: series(data.series?.grit, 0, 1), midi: series(data.series?.midi, 0, 127, 0) },
  };
}
export const DATA_VARIANTS = {
  numbers: { label: 'Summary numbers only', build: data => { const { series: _, ...summary } = data; return JSON.stringify(summary); } },
  series: { label: 'Numbers with per-second series', build: data => JSON.stringify(data) },
  bare: { label: 'Bare list of numbers, no names', build: data => [data.notes_per_minute, data.loudness.mean, data.loudness.peak, data.grit.mean, data.grit.peak, data.wobble, data.brightness, ...data.series.midi].join(' ') },
  nudge: { label: 'Numbers after “Paint this:”', build: data => { const { series: _, ...summary } = data; return 'Paint this: ' + JSON.stringify(summary); } },
};
export function dataPrompt(data, variant = 'numbers') {
  if (!Object.hasOwn(DATA_VARIANTS, variant)) throw new Error('Unknown data layout');
  return DATA_VARIANTS[variant].build(cleanData(data));
}

// Genres from a music lookup pick a style. The first rule with a matching word wins, so the
// narrower rules come first: “anime soundtrack” must not fall through to a plain “soundtrack”.
const RULES = [
  ['anime', /anime|ghibli|j-pop|japanese|kayokyoku|vocaloid|soundtrack|score|film|video game/],
  ['gothic', /metal|hardcore|punk|grunge|doom|goth|industrial|screamo|thrash|djent|hard rock/],
  ['winter', /indie|bedroom|folk|singer|songwriter|sad|slowcore|emo|shoegaze|lo-fi|lofi|acoustic|alternative|dream pop/],
  ['impression', /classical|jazz|ambient|piano|new age|orchestra|opera|bossa|easy listening|instrumental/],
  ['print', /hip hop|hip-hop|rap|r&b|soul|electronic|dance|house|techno|pop|funk|reggae|latin|world|k-pop/],
];
export function matchStyle(genres = []) {
  const list = (Array.isArray(genres) ? genres : []).filter(genre => typeof genre === 'string').map(genre => genre.toLowerCase());
  for (const [style, pattern] of RULES) {
    const hit = list.find(genre => pattern.test(genre));
    if (hit) return { style, because: hit };
  }
  return { style: null, because: null };
}
