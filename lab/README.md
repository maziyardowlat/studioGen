# Formant Lab

Four experiments on what playing could paint, kept apart from the main app. Nothing here changes `index.html` or anything in `src/`; the lab only reads those modules.

```bash
npm run dev
```

Then open http://localhost:5173/lab.html. Use the microphone, **Watch the demo**, or the keyboard (the A–; row and the Q–P row play notes, Space strums; the three sliders set how loud, gritty and wobbly the keys sound).

**By default no picture in the lab is painted by a model.** Every "generated" picture is a stand-in found online, and the wait for it is simulated. The lab shows the exact text a real request would send, and what it would cost. Real pictures can be switched on; see below.

## The four experiments

| | What it is | Where the logic lives |
|---|---|---|
| 01 Fractals & geometry | Six forms drawn live from the playing: Fibonacci bloom, golden spiral, branching trees, polygon mandala, Koch snowflakes, Julia set | `fractals.js`, `julia-view.js` |
| 02 Style prompts | A dropdown of looks (anime film, indie sad winter, woodblock print, impressionist, heavy gothic) used in place of the fixed sky. A song or artist lookup suggests a look | `prompts.js`, `session.js`, `ambience.js` |
| 03 Scene + pop-ins | One still picture; small things pop in as intensity rises. Compares a prepared pack of sprites with painting each one live | `popins.js`, `sprites.js` |
| 04 Data, no prompt | Sends only the numbers measured from the playing, in four layouts, with no description of a scene | `session.js`, `prompts.js` |

`lab.js` wires them to the page. `server/lab-api.js` is the lab's API. `npm run dev` serves it on localhost, and the three files in `api/lab/` serve it on Vercel.

## What was measured

Over the 42-second demo (clean, then wobbling, then heavy):

- **Fractals** cost nothing and respond on the same frame as the note. Heavy playing is the hardest to keep readable; the Julia set needed its zoom and folding limited to stop it going blank.
- **Style prompts** at one repaint about every nine seconds (5 s gap + 4 s pretend wait): the pictures went calm, calm, calm, calm, building, intense, intense. The picture trails the playing by about one repaint.
- **Pop-ins from a prepared pack**: 84 appeared in 33 seconds, each on its note, from a pack of 8 kinds (about US$0.05 once).
- **Pop-ins painted live** at 5 seconds each: 12 asked, 6 arrived, 6 still waiting, 37 skipped because the queue was full. Sprites arrived about 17 seconds after the note that asked for them, and the cost keeps growing (US$0.07 in 33 seconds).
- **Lookup**: "Beanie Chezile" → Chezile, Alternative → Indie · sad winter. "Merry-Go-Round of Life" → Joe Hisaishi, Soundtrack → Anime film.

Not measured: what a model returns for experiment 4, real waiting times, and whether transparent sprites come back clean. Those need real requests.

## Real pictures on the hosted copy

The lab is part of the copy on Vercel, at `/lab.html`, with a link from the studio's header. Real pictures are switched on there, behind the same invite codes as Painted sky:

- A visitor types their code under **IMAGE MODEL** in the lab's side panel. A code already typed in the studio is picked up without asking, and the other way round.
- Every real picture is charged to that code's allowance, the same allowance Painted sky draws on. When it is used up the lab says so and goes back to stand-ins.
- Without a valid code the server paints nothing. Everything else in the lab is free and needs no code.
- A valid code switches real pictures on, when it is typed and when a remembered one is found on a later visit. The **Paint real pictures** box, or **Turn off** in the strip above each experiment, switches them off.
- Pictures are only asked for while someone plays in experiments 02, 03 or 04, and painting pauses after 40 pictures in a row until it is switched on again, so a page left open with the demo looping cannot keep spending.

It needs `OPENAI_API_KEY` and `INVITE_CODES` in the Vercel project, as Painted sky does. The caveats in the main README apply here too: without a Redis store connected, an allowance can reset when Vercel restarts its servers.

On the hosted copy scenes come back as JPEG and sprites as WebP, to stay under Vercel's limit on the size of a reply.

## Real pictures on localhost

If `INVITE_CODES` is set in `.env`, localhost behaves like the hosted copy and asks for a code. Otherwise two things must both be on before anything is sent to the image model.

1. In `.env`, then restart `npm run dev`:

   ```
   LAB_PAID=on
   LAB_BUDGET=1
   ```

2. On the lab page, tick **Paint real pictures** in the side panel. It is off every time the page loads.

While it is on, the experiments send their requests instead of showing stand-ins, all at low quality:

| | What is sent | Estimated price |
|---|---|---|
| 02 Style prompts | One picture per repaint while you play. The next is asked for 5 seconds of playing after the last one lands. **Paint this now** sends one without playing | about US$0.005 each |
| 03 Scene + pop-ins, prepared pack | **Paint this pack** sends one request for each sprite the scene uses (8 for the castle). They are kept until the page is reloaded | about US$0.006 each |
| 03 Scene + pop-ins, painted live | Every pop-in is its own request, one at a time. It appears when its picture comes back | about US$0.006 each |
| 04 Data, no prompt | Each capture, unless the one before is still being painted. **Send the last capture now** sends one by hand | about US$0.005 each |

Experiment 01 draws everything in the browser and never sends anything. The still backdrop in experiment 03 is always a stand-in.

What keeps the bill small:

- **A spending limit.** The server counts what it has sent and refuses once `LAB_BUDGET` dollars are reached (default 1, at most 20). The count starts again when `npm run dev` is restarted. The side panel shows the running total.
- **A failure switches it off.** A refusal, a timeout or the limit turns **Paint real pictures** off and says why. Nothing is retried.
- **One at a time.** Only one picture is ever being painted.

The amounts are estimates from the price list, not what was billed, so set a monthly budget on the OpenAI project as well. With `LAB_PAID` unset the route only returns the text it would have sent.

This path has been tested end to end against a made-up image service only. No real picture has been painted through it yet, so real waiting times, and whether sprites come back with clean transparent edges, are still unknown.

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

All in `lab/assets/`, and used only on the lab page, on localhost and on the hosted copy.

| File | Source |
|---|---|
| `anime-calm`, `anime-meadow`, `anime-building`, `anime-intense` | Stills from *Howl's Moving Castle*, from Studio Ghibli's own gallery (ghibli.jp/works/howl), which the studio released for people to use freely within common sense. They remain the studio's pictures: they are shown on the lab page as stand-ins and are not part of the studio itself. |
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
