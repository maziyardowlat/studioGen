# Formant Lab

Four experiments on what playing could paint, kept apart from the main app. Nothing here changes `index.html` or anything in `src/`; the lab only reads those modules.

```bash
npm run dev
```

Then open http://localhost:5173/lab.html. Use the microphone, **Watch the demo**, or the keyboard (the A–; row and the Q–P row play notes, Space strums; the three sliders set how loud, gritty and wobbly the keys sound).

**No picture in the lab is painted by a model.** Every "generated" picture is a stand-in found online, and the wait for it is simulated. The lab shows the exact text a real request would send, and what it would cost.

## The four experiments

| | What it is | Where the logic lives |
|---|---|---|
| 01 Fractals & geometry | Six forms drawn live from the playing: Fibonacci bloom, golden spiral, branching trees, polygon mandala, Koch snowflakes, Julia set | `fractals.js`, `julia-view.js` |
| 02 Style prompts | A dropdown of looks (anime film, indie sad winter, woodblock print, impressionist, heavy gothic) used in place of the fixed sky. A song or artist lookup suggests a look | `prompts.js`, `session.js`, `ambience.js` |
| 03 Scene + pop-ins | One still picture; small things pop in as intensity rises. Compares a prepared pack of sprites with painting each one live | `popins.js`, `sprites.js` |
| 04 Data, no prompt | Sends only the numbers measured from the playing, in four layouts, with no description of a scene | `session.js`, `prompts.js` |

`lab.js` wires them to the page. `server/lab-api.js` is the local API, reached only through `npm run dev`.

## What was measured

Over the 42-second demo (clean, then wobbling, then heavy):

- **Fractals** cost nothing and respond on the same frame as the note. Heavy playing is the hardest to keep readable; the Julia set needed its zoom and folding limited to stop it going blank.
- **Style prompts** at one repaint about every nine seconds (5 s gap + 4 s pretend wait): the pictures went calm, calm, calm, calm, building, intense, intense. The picture trails the playing by about one repaint.
- **Pop-ins from a prepared pack**: 84 appeared in 33 seconds, each on its note, from a pack of 8 kinds (about US$0.05 once).
- **Pop-ins painted live** at 5 seconds each: 12 asked, 6 arrived, 6 still waiting, 37 skipped because the queue was full. Sprites arrived about 17 seconds after the note that asked for them, and the cost keeps growing (US$0.07 in 33 seconds).
- **Lookup**: "Beanie Chezile" → Chezile, Alternative → Indie · sad winter. "Merry-Go-Round of Life" → Joe Hisaishi, Soundtrack → Anime film.

Not measured: what a model returns for experiment 4, real waiting times, and whether transparent sprites come back clean. Those need real requests.

## Switching on a real request

Off by default. To try one picture, add to `.env`:

```
LAB_PAID=on
```

Restart `npm run dev`. A **for real** button then appears in experiments 02 and 04. One click sends one low-quality request (about half a cent). Nothing is sent automatically, and with `LAB_PAID` unset the route only returns the text it would have sent.

Optional, for artist genres from Spotify instead of iTunes:

```
SPOTIFY_CLIENT_ID=…
SPOTIFY_CLIENT_SECRET=…
```

## Things to know before building any of this into the app

- **Spotify.** A development app now needs its owner to have Premium, and the artist `genres` field is marked deprecated. Spotify's Developer Terms (section IV) also forbid using Spotify content with a machine-learning or AI model. Choosing one of our own fixed looks from a genre word is a grey area; passing artist names, cover art or audio features into an image prompt is not allowed. The lab uses the iTunes Search API by default, which needs no key. The Spotify path in `server/lab-api.js` has only been tested against stand-in responses.
- **Image model.** The docs list `gpt-image-2` (what the app uses) as deprecated. Transparent backgrounds, which sprites need, are marked as a preview feature. No typical waiting time is documented. These were read from the documentation in December 2026 and are worth checking again.
- **Named films and artists.** The looks describe a technique ("hand-painted background from a Japanese animated feature film") and never name a studio, a film or a living artist. A test checks this.
- **Data-only prompts** are rebuilt on the server from numbers alone, so no free text can ride along. The local "data portrait" is a Julia set driven by the same numbers. It is a placeholder so the page has something to show, not a prediction of what a model would paint.

## Where the stand-in pictures came from

All in `lab/assets/`, used only on this local page. The lab is listed in `.vercelignore`, so it is never uploaded.

| File | Source |
|---|---|
| `anime-calm`, `anime-meadow`, `anime-building`, `anime-intense` | Stills from *Howl's Moving Castle*, from Studio Ghibli's own gallery (ghibli.jp/works/howl), which the studio released for people to use freely within common sense. They are in the repository so the lab works after a clone, but they remain the studio's pictures: keep them to this test page and out of the hosted app. |
| `winter-calm` | Claude Monet, *The Magpie* (1868–69) |
| `winter-building` | Caspar David Friedrich, *Winter Landscape with Church* (1811) |
| `winter-intense` | J. M. W. Turner, *Snow Storm – Steam-Boat off a Harbour's Mouth* (1842) |
| `print-calm` | Utagawa Hiroshige, *Night Snow at Kambara* (c. 1833) |
| `print-building` | Utagawa Hiroshige, *Sudden Shower over Shin-Ōhashi Bridge and Atake* (1857) |
| `print-intense` | Katsushika Hokusai, *The Great Wave off Kanagawa* (c. 1831) |
| `impression-calm` | Claude Monet, *Water Lilies* (1906) |
| `impression-building` | Claude Monet, *Impression, Sunrise* (1872) |
| `impression-intense` | Vincent van Gogh, *The Starry Night* (1889) |
| `gothic-calm` | Caspar David Friedrich, *The Abbey in the Oakwood* (1809–10) |
| `gothic-building` | John Martin, *Pandemonium* (1841) |
| `gothic-intense` | John Martin, *The Great Day of His Wrath* (1851–53) |

The paintings are in the public domain and were downloaded from Wikimedia Commons.

## Tests

`tests/lab.test.mjs` covers the lab's rules without a browser: the fractal maths, the prompt text, the pop-in queue, the data cleaning, and that the local API never calls the image provider unless both the server switch and the request say so. Run with `npm test`.
