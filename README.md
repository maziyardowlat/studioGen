# Formant — Your guitar is the brush

A browser instrument for live guitar through an amp, captured by your MacBook microphone. Every note you play becomes a brush stroke, shaped by your tone. Paint on a blank canvas, or add your own murals to a mode and uncover them as you play.

## Run locally

Requires Node.js 22+. No npm dependencies.

```sh
npm run dev
```

Open http://localhost:5173 in Chrome. Choose **Watch the demo** for a 42-second performance with clean, wobbling and heavy sections, or **Start microphone** and allow input access. Pick **Living sky** under the stage to have the same playing change the weather over a still backdrop.

## Windward playable album

Run `npm run dev`, open [Living Studio](http://localhost:5173/valley.html), then select **World map → Add recordings**. Select several audio files or videos with browser-decodable audio, including supported MOV files. An empty album offers two short synthesized examples. **Import song** still opens a single temporary recording outside the album.

Each recording gets an island. Detected pitches shape the skyline. Note density and register help select a climate, with different climates assigned to similar recordings while unused ones remain. Six islands fit on one chart. Choose an island or use the arrows to browse silently. Press **Play song** to loop it or choose **Play album** to travel through all tracks in import order once. The boat follows playback. Opening the map ends the tour. Returning from a voyage or Meadow Run stops playback. **Mixer → Return to Windward** restores the original studio.

Try nylon arpeggios, steel strumming or a clean electric solo. **Chorus** adds a modulated delay to guitar channels. It leaves the imported recording dry. Sampled instruments may load from the network and have a synth fallback. **Compose** suggests a direction for the destination. **Local only** builds a preview on the device. **Send to Helium** shares the recording and instructions with Google and can incur charges. The local development server supports these AI routes. Generating the world requires no API key.

The album saves decoded audio, detected events and island details in IndexedDB for this browser profile and origin. Use the same browser, hostname and port to return. Stereo audio at 48 kHz uses about 23 MB per minute. Keep the originals since clearing browser data removes the album. The × next to a track removes its local copy after confirmation. Mix and arrangement edits reset when changing islands. Record a take to keep a performance in Gallery.

### Explore an island

Choose a recording on the world map or use **Import song**, then **Explore island**. The boat starts south of a lighthouse. Use WASD, the arrow keys, or tap the water to sail. Drag to change course. Reefs block movement, so steer around them. The inset chart points north. White marks the boat, gold marks undiscovered buoys and mint marks visited ones. The arrow gives a direct bearing, even when an island is in the way.

At a buoy press **E** or tap **Discover** to hear your own performance from just before the highlighted note. The first third features a high note, the middle a long note and the last a low note. These are estimates from local analysis. Sections without clear notes use time markers. At a discovered buoy, press **F** or tap the instrument button to toggle a lead, brushed drums or bass. Return to the lighthouse after finding all three to toggle strings with **E**. Without detected notes the lighthouse restarts the original recording instead.

**Pause** holds the music while you explore. **Esc** or **Studio** takes the current mix back to Windward. Exploration switches continuous album playback to looping the selected performance. Discovery progress stays in local browser storage when available, separately for temporary imports and album entries. Each visit starts at the lighthouse. Use **Reset voyage** at any time to clear this voyage’s discoveries and restart at the beginning.

### Generate a world with Helium

In Windward choose **Gemini** on the hub or use the access picker inside **Generate world**. This setting applies to illustrated worlds only. Import a song or select an album track, enter an optional direction and confirm with **Generate with Helium · Paid**. One paid request sends a 16 kHz mono copy and your direction through the studio server to Google. The video stays on your device. Local recordings can be 2–300 seconds. The Vercel endpoint accepts 2–100 seconds to keep the encoded upload below its request size limit.

- **My Gemini API key** uses your Google AI Studio key. Windward holds the key in this page’s memory and forwards it through the studio server only on generation. Use a server you trust. **Forget credential** or reload to clear it.
- **Local studio key** uses the local server’s `GEMINI_API_KEY` when invite protection is off.
- **Formant invite code** uses the owner’s server-side `GEMINI_API_KEY`. The owner opts in by setting `GEMINI_INVITE_CODES` in the same `name:code:dollars` format as Formant invites. Use a long random code. Reusing a code shares its existing ledger. Each submitted generation uses a fixed $0.10 of invite allowance, including failed provider calls. Google’s actual charges vary. Local usage resets at restart. Vercel requires configured KV or Upstash REST credentials for invites and never serves anonymous requests on the owner’s key.

The hosted version stores generated charts in this browser. Clearing browser storage removes those charts. The included Sunlit Shallows chart opens on import of the matching recording without an API key.

Choose Guitar, Piano, Other or Auto before generation. Helium chooses a coastline, climate, colors, a final visual effect and two to five musical landmarks. The listening notes and timestamps are estimates. Audio cannot establish exact fingering.

The mix softens on approach. At a new landmark, an excerpt plays by itself and a note explains the sound. Press **E** or tap **Hear passage** to replay. **0.75×** lowers the pitch as it slows playback. Sail away or end the clip to resume. Each new request asks Helium to draw the landmarks as layers of colored shapes, place the stops and design the island growth, drifting details and terrain colors. The cover and sailing view use the same artwork. Windward checks the coordinates and paths locally on the studio server and uses a safe route if stops are too close. The motion vocabulary is fixed to still, pulse, float and sway. Earlier local worlds offer a paid **Illustrate this world** upgrade with a separate button for replaying the previous version. The bundled Sunlit Shallows illustration opens without a paid request.

Select the title and **Explore world** to replay for free. On localhost, saved plans live in the ignored `.artifacts/worlds/` folder, keyed by file contents. Keep the original file and this folder. Re-encoding produces a different ID. Older album entries use their stored audio as the ID, so reimport the original before generating if you want to share a world with direct imports.

### Amber Drift Lagoon

In Living Studio, use **Import song** or select an album island, then choose **Amber Drift Lagoon**. This adventure uses the saved Helium design for IMG_4572.mov. It makes no AI requests. The original recording is supplied locally by the player. Other tracks use the same story with proportionally scaled cues.

**Piano** adjusts the imported recording alone and resets to the studio mix when you exit. **World** controls the quest instruments, spatial landmark calls, wildlife, interaction sounds and lighthouse score independently of your recording. **Water** trims surf, wind and wake together and starts at 16%. Set Water to zero to keep the birds and music without the water sounds. Generated worlds share these controls. The local mixer estimates the recording’s loudness in quarter-second windows and reduces the accompaniment in quieter passages.

Steer with arrows, WASD or by tapping the water. Follow the gold dots in any order. At each landmark press **E** or use its action button to replay the passage and activate its effect. Use **F** or the second button to toggle that effect.

| Landmark | Original cue | Effect |
| --- | --- | --- |
| The Slipstream Arch | 0:02 | Unfurl a brass sail for strings and apricot light |
| Sunken Bell Buoy | 0:10 | Drop anchor briefly, sound the bell and add brushes and bass |
| Sea-Glass Shoals | 0:18 | Release a lantern for fireflies and a flute lead |

After all three visits, sail to the central lighthouse. Choose which effects to keep and select **Light the beacon**. The last passage starts at 0:22 and the beacon responds at 0:24. All three effects give dawn-gold. Otherwise the bell gives teal and the remaining combinations give amber. **Remix ending** returns to the lighthouse choices. **Reset voyage** clears this adventure’s discoveries and starts again. **Studio** restores the previous studio arrangement. This quest has its own saved progress, separate from Explore island.

## How playing becomes paint

- **Each note starts a stroke.** Low notes land to the left and high notes to the right. Among candidate spots the emptiest wins, so strokes spread across the paper.
- **Dynamics set the size.** Louder attacks make wider, faster strokes. A held note keeps the brush moving until it fades.
- **Melody steers.** A rising interval bends the stroke upward and a falling one downward.
- **Tone picks the brush.** A clean tone lays soft washes. Distortion (grit) gives separate dry bristles, sharp turns and splatter. A repeating sweep in tone colour (wobble, as from chorus, flanger or phaser) makes the stroke sway.
- **Strums fan out.** An attack with no single clear pitch starts several brushes at once.

Grit leans clean by default: it looks for a spectrum that stays dense while a note rings, and ignores pick attacks, muted strums and how busy the playing is. For an accurate reading on your own amp use **Learn my tones**, which then drives grit from your clean and distorted examples. Wobble is measured within each sustained note, so it shows on held notes and chords rather than fast runs. Pitch, grit and wobble are estimates and have only been checked with synthetic signals so far; a real guitar and amp test is still needed.

## Modes and murals

A mode is a named set of murals with its own colours, such as a genre or a set list. **Free paint** is always a blank canvas. Other modes start empty: choose one, click **Add murals** (or drag images onto the stage), and your strokes uncover the first mural. When it is about 90% uncovered it completes itself, and after a few seconds the next mural begins. **Next mural** or **N** skips ahead, **Clear** starts the current one again, and **Save image** downloads the picture as a PNG.

There are two ways to add murals. Put images in `murals/<mode>/` in this project and they load automatically in any browser when you run `npm run dev`; each folder is a mode, and file-name order sets the uncover order (see `murals/README.md`). Or add them in the page, in which case they are stored in IndexedDB in that browser and origin only. Nothing is uploaded either way, and the hosted build does not include the murals folder. Images are cropped evenly to the 3:2 paper (1536 × 1024). Only add images you have the right to use, and take care before posting recordings that show other people's artwork or likenesses.

## Living sky

**Living sky** is a built-in mode with no murals. The backdrop is a still evening sky over hills, painted once and never regenerated. Your playing adds everything else, and when you stop it clears back to the plain backdrop.

- **Soft, clean notes light stars.** Pitch places them, low notes to the left and high notes to the right. A held note keeps its star or cloud growing a little.
- **Louder clean playing rolls in pale clouds.** A strum scatters several across the sky.
- **Intensity builds a storm.** Loudness and grit together are followed over a few seconds, so the storm arrives and leaves gradually. Clouds darken and thicken, rain starts at moderate intensity, and hard attacks in a full storm throw lightning. Loudness alone never brings rain; that takes grit.
- **Wobble lights an aurora** and picks up the wind, which also slants the rain.

Lightning is limited to one strike every 0.65 seconds and lifts the picture only slightly; there is no full-screen flash. **Clear** resets the sky. **Save image** and recording work as in the other modes.

### Painted sky (optional, paid)

With `OPENAI_API_KEY` set on the server (copy `.env.example` to `.env`, add the key, restart `npm run dev`), Living sky shows a **Painted sky** choice. It is off until you pick one of the two plans, and each plan switches itself off again when its pictures are used up or a request fails.

Both plans sum up the playing in five words, one each for tone (clean, crunchy, heavy), loudness, pace, motion and register, and ask for a picture of the same evening scene with weather to match. Only those five words are sent. The server builds the prompt from fixed phrases, so no audio, no measurements and no free text leave the browser. A shown picture becomes the backdrop, and the live clouds, rain and lightning carry on in front of it.

- **One keepsake at the end.** After about 20 seconds of playing, one medium-quality picture is painted in the background. It fades in when you stop the session or pause for a few seconds. One request, about US$0.04.
- **Repaint as I play.** A low-quality picture is asked for after the first 5 seconds of playing, and again each time one lands, at least 5 seconds apart and only while notes keep coming. Each describes the playing since the previous request, so the pictures follow a change of style, and each crossfades over the last. It stops by itself after 60 pictures, about US$0.30 at about half a cent each.

Things to know before relying on it:

- Five seconds is the shortest gap, not a promise. Only one picture is painted at a time, so the real pace is however long the model takes per image, which has not been measured here. The stage shows how many have been painted and the running estimate.
- The single keepsake covers what was played up to the moment of its request. If the style changes a lot afterwards, it reflects the earlier part.
- Prices are estimates from `SESSION_PRICES` in `server/artwork-api.js`, plus prompt tokens, and are not a billing cap. The low-quality figure comes from OpenAI's table of historical prices for this model and should be checked against your usage page after a first session.
- OpenAI's model page lists `gpt-image-2` as deprecated. `IMAGE_MODEL` in `server/artwork-api.js` is the one place to change it.
- A failure is never retried automatically, and it turns the plan off.
- Both plans have been tested against a stand-in image provider only. No real image has been generated through this path yet, so how the pictures look, and how well they match the built-in sky, is unchecked.

## Play along

Under **Play along** in the side panel, pick a song and the part you play (guitar, piano or drums), then **Start the band** (or press **B**). The band plays the other two parts, counts you in with four clicks, and loops the song with a fill and a crash every eight bars until you stop it. The pill on the stage shows the bar, the beat, the current chord and the next one.

- **A song is a tempo, a style and chords.** Click **New** or **Edit** to set the name, style (pop-punk, rock, ballad, funk or shuffle), tempo, chords such as `G D Em C` or `F#m7 Bb D/F#`, and how long each chord lasts (half a bar, one bar or two). Tick **The band plays drums only** for just a drummer; the chords then only keep the stage's chord display in step. Songs are kept in this browser. A few examples are built in; nothing from a real recording is used.
- **Everything is synthesised in the browser.** Drums come from noise and sine sweeps, the piano from a few soft oscillators, and the guitar from plucked strings, driven through a soft clipper in pop-punk and rock. It is a backing track in a song's feel, not the record.
- **The band shows up as light, not paint.** Each hit is a brief glow over the picture and leaves nothing on the paper, so it never uses up the canvas or uncovers a mural. The kick pulses up from the bottom (in Living sky, the sun swells), the snare throws a splash (sparks off the hills), hi-hats leave specks (twinkles), a crash bursts in a ring (a shooting star), piano notes glow as orbs placed by pitch (lanterns), and each guitar string is a line of light in strum order.
- **Use headphones.** The microphone takes no echo cancellation, so a band coming out of the speakers would be painted as your own playing. **Speakers** asks Chrome to cancel the band from the microphone instead; that also processes your own sound a little, and has not been tried with a real amp.
- A recording started while the band plays includes the band mixed with the microphone.

## Sharing a copy on Vercel

The project deploys to Vercel as it is: `vercel.json` builds the pages into `site/` and the four files in `api/artwork/` serve the painted pictures. Painting, murals added in the page and the living sky are open to anyone with the link and cost nothing to serve. Painted sky is the only paid part, and on a hosted copy it is locked behind invite codes.

```sh
npx vercel login
npx vercel --prod
```

Painted sky stays off until both of these are set in the Vercel project (Settings → Environment Variables, or `npx vercel env add <NAME> production`), followed by another `npx vercel --prod`:

- `OPENAI_API_KEY`: the same key as in `.env`.
- `INVITE_CODES`: who may use Painted sky, as `name:code:dollars` separated by commas, for example `sara:evening-piano-48213:3`. The name is only a label for you. The code is what you send the person; it needs at least 8 characters, no colon or comma, and should be long and hard to guess. The dollars are that code's allowance, counted with the price estimates in `server/artwork-api.js`.

A visitor types the code once under Living sky; the browser remembers it and **Remove code** forgets it. The server checks the code on every paid request and refuses when the allowance is spent. Changing a person's code gives them a fresh allowance.

Things to know:

- **The allowance needs a store to be dependable.** Vercel starts and stops its servers freely, and each start forgets what was spent. Connect an Upstash Redis store to the project (Vercel dashboard → Storage) and the count is kept there; it is picked up from `KV_REST_API_URL` and `KV_REST_API_TOKEN`, or the `UPSTASH_REDIS_REST_*` pair. Without one, a code still gates access but its allowance can reset. `/api/artwork/config` reports which is in use as `allowanceStore`. The Redis path has been tested against a stand-in only.
- **Set a monthly budget on the OpenAI project too.** That is the only real cap on the bill.
- Hosted pictures are requested as JPEG, because Vercel refuses replies above 4.5 MB and a PNG this size can exceed that. No real picture has been painted through the hosted path yet.
- A timed-out picture keeps its charge against the code, since OpenAI may still bill it. A picture OpenAI refuses is handed back.
- `.vercelignore` keeps `.env`, the murals folder, original artwork and tests out of the upload.
- To try the invite flow on localhost, set `INVITE_CODES` in `.env`. With it unset, localhost paints without a code as before.

## Recording and controls

**Capture a performance** records the painting with your microphone audio as a 1280 × 720 WebM. **F** toggles fullscreen, **H** hides overlays.

## Structure of the painting app

- `index.html`, `src/studio.js`, `src/studio.css`: the page, wiring and styles
- `src/pitch.js`: single-note pitch estimate
- `src/tone-tracker.js`: note starts, grit and wobble from the audio features
- `src/brush.js`: stroke geometry, with no drawing code
- `src/painter.js`: pigment, mural uncovering, progress and compositing
- `src/mural-store.js`: modes and murals in IndexedDB
- `src/sky.js`: the living sky's weather and the session summary, with no drawing code
- `src/sky-view.js`: the still backdrop and the drawing of what playing adds
- `src/demo-performance.js`: the built-in demo
- `src/band.js`: play-along songs, chords and the arrangement, with no sound or drawing code; `src/band-audio.js` synthesises and schedules it; `src/band-view.js` draws the band's lights
- `server/artwork-api.js`: painted pictures, invite codes and allowances; `server/hosted.js` and `api/artwork/`: the Vercel entry points
- `tests/brush-painting.test.mjs`, `tests/living-sky.test.mjs`, `tests/invite-codes.test.mjs`, `tests/band.test.mjs`: tests for the above

The microphone, room calibration, tone learning and recorder modules are shared with the earlier version.

## Lab

Four experiments on other things playing could paint (fractals, style presets, a still scene with pop-ins, data with no prompt) are at `/lab.html`, linked from the studio's header, on localhost and on the Vercel copy. They show stand-in pictures unless real pictures are switched on in the page; on the Vercel copy that needs the same invite code as Painted sky and is charged to the same allowance. See [lab/README.md](lab/README.md).

---

# Earlier version — Music-reactive visual worlds

The original app is still available at http://localhost:5173/worlds.html. Everything below describes that version.

## Run the earlier version

Requires Node.js 22+ (Node 24 was found on this Mac). No npm dependencies.

```sh
npm run dev
```

Open http://localhost:5173/worlds.html in Chrome. Choose **Explore the demo** for a 60-second quiet-to-heavy performance, or **Start microphone** and allow input access. Play through an amp near the MacBook and adjust sensitivity so gentle notes register. Avoid speech processing: echo cancellation, noise suppression and automatic gain are requested off. Audio is never connected to your speakers, preventing feedback.

## Prepare actual AI artwork

The first four landscape worlds have been generated with the approved OpenAI API budget and bundled with the app. The original PNG pack is in `artwork/first-pack.json`; optimized display copies are in `public/artwork-pack.json`. Prepared procedural studies remain as a clearly labeled fallback. The **Prepare AI artwork** panel uses the OpenAI Images API to generate four coherent painterly landscapes. Generation is separate from live rendering and never runs automatically.

1. Create an OpenAI API key with access to GPT Image 2 and API billing enabled. An Anthropic key cannot call the OpenAI API.
2. Copy `.env.example` to `.env`, put your key in `OPENAI_API_KEY`, and restart `npm run dev`. Do not put keys in browser code or commit `.env`.
3. Open **Prepare AI artwork**, choose landscape or portrait and medium or high quality, optionally add artistic direction, review the estimate, and click **Generate 4 worlds**.
4. Each image is saved as it finishes. Generation stops on errors without automatically repeating a paid request. A cancel action skips remaining images after the current request finishes.
5. Images persist in IndexedDB in the same browser/origin. Download an artwork pack for backup or import it on another device. Portrait artwork can be generated independently. Until that pack is prepared, landscape AI artwork is reframed around a deliberate focal point for each world; the recording panel identifies this fallback.

Model: `gpt-image-2`. Requests are one image at a time, medium/high quality, PNG, 1536 × 1024 landscape or 1024 × 1536 portrait. Images are layered with a feathered foreground, lighting, particles, drift, auroras, smoke/sparks or rain. The API key is read only on the server. The browser sends scene/style text only; no audio, spectral data or microphone capture reaches the generation server.

Pricing checked October 11, 2026: medium output is approximately US$0.041 per image (four: US$0.164); high output is approximately US$0.165 per image (four: US$0.660), **plus prompt tokens**. Generating both formats doubles the image count. These are estimates, not a billing cap. Check current OpenAI pricing and your project limits before generating.

Official references:
- https://developers.openai.com/api/docs/guides/image-generation
- https://developers.openai.com/api/reference/resources/images/methods/generate
- https://developers.openai.com/api/docs/models/gpt-image-2

The owner-private hosted build supports the same `OPENAI_API_KEY` server secret. Configure it through the OpenAI Developers plugin and Sites secret tools; no key is included in a deployment. Without a connected key, the studio and demo work, while paid generation remains disabled.

## Musical behavior

The Web Audio analyser extracts RMS, frequency bands, spectral centroid, spectral flatness, upper harmonic content and waveform crest factor from a 2048-sample window. A stateful response model adapts to the player’s microphone level, detects distinct attacks, measures strum density and sustained activity, and estimates a driving sound from spectral texture and compression. Both broadband texture and strong upper harmonic content can supply distortion evidence. This is a heuristic response to sound character; it does not identify Blackbird, Metallica, songs or genres.

Immediate lighting, camera breathing, particles and note bursts follow a 45–240 ms smoothing envelope. Driving character smooths over 0.9 seconds; intensity and brightness remain gradual. On microphone startup, world selection waits for four seconds of audible input while note effects remain active. Heavy requires four seconds of supported playing, preserving evidence through gaps shorter than 350 ms. Its label releases after 1.2 seconds of contradictory evidence; Gentle/Driving labels also use separate thresholds and a 700 ms confirmation to avoid chatter. Confirmed Heavy changes use a 200 ms candidate hold; other live world changes require 2.2 seconds. Worlds keep a minimum 11-second dwell and a 4.5-second crossfade. A developing heavy phrase keeps its current world while confirmation builds, avoiding an intermediate city change and another dwell period. Default Heavy classification requires spectral texture or harmonic content together with compression; microphone volume alone cannot qualify. Heavy enters above a drive score of 0.68 and stays eligible down to 0.56. These are starting heuristics, not measured latency guarantees.

**Learn my tones** teaches the app your own amp and microphone: capture five seconds of gentle playing, switch to your distorted tone, then capture five seconds of a heavy riff. The app compares five scalar tone descriptors, including timbre and attack activity, rather than using raw volume as a style label. Successful references persist in localStorage on this browser and origin, survive microphone restarts, and can be cleared in the setup panel. Silent or nearly identical examples are rejected without replacing existing references. World selection pauses during capture. This is local reference learning, not a cloud AI or song-recognition request; no audio is recorded or uploaded.

Selecting a world locks it until automatic mode is explicitly enabled. An amber **LOCKED · Enable Auto** button appears on the stage; click it to resume automatic changes. A new manual choice during a crossfade is queued to preserve continuity. Silence fades toward darkness over several seconds; resumed sound restores the scene smoothly. Use **Tune room** after starting the microphone: stay quiet for two seconds (with the amp on), then play for five seconds at normal apartment volume. The input model learns the noise floor and a playing reference. The response meter is normalized; the dB value still reports raw microphone RMS. You do not need to turn up the amp to make the visuals energetic. **Input sensitivity** adjusts musical response and **Visual energy** independently adjusts the animation strength. A weak signal buried in room noise still requires better mic placement or a quieter room.

## Performance controls and recording

- **F**: toggle fullscreen. **H**: hide/reveal overlays. **Esc**: leave fullscreen.
- Fullscreen includes microphone, demo, automatic mode, world selection, sensitivity and room calibration controls.
- **Capture a performance** combines a 30 fps target canvas stream and cloned microphone audio tracks in a browser MediaRecorder. Landscape is 1280 × 720; portrait is 720 × 1280 with its own prepared composition or a world-specific reframing of landscape AI artwork.
- Codec support is detected at runtime: WebM VP9/Opus, VP8/Opus, then WebM. The selected format is shown before recording.
- Start, stop, preview and download are local. Demo exports are explicitly visual only. Microphone exports contain room audio, using the media clock shared by MediaRecorder.
- Stopping/disconnecting the microphone finishes a recording. Audio-source changes are blocked during a recording. A 256 MB capture buffer limit prevents unbounded memory growth.

The footer reports observed rendering FPS. This is a runtime measurement, not a guarantee. Test quiet notes, heavy strums, silence, sustained transitions and audio/video sync on the actual MacBook with your amp before a performance.

## Commands and structure

```sh
npm run build  # embeds frontend and secure API in the Sites Worker
npm test       # fault-focused tests of the existing implementation
```

- `src/engine.js`: audio feature extraction and smoothed world state
- `src/audio.js`: microphone permission and stream lifecycle
- `src/audio-response.js`: relative input leveling, room calibration, attack density and playing character
- `src/artwork.js`: deterministic prepared procedural studies
- `src/artwork-library.js`: AI preparation, image cache, pack import/export
- `src/renderer.js`: layered canvas scenes and audio-reactive accents
- `src/recording.js`: MediaRecorder lifecycle and local export
- `server/artwork-api.js`: shared server-only OpenAI Images API handler
- `scripts/server.mjs`: localhost server with an allowlist of public files
- `worker/index.js`: private hosted runtime

No accounts, payments, public sharing, webcam compositing, song identification, uploaded-track analysis or continuous AI video generation are implemented.

## Validation on this Mac

The 60-second demo traversed forest → city → storm → cosmos and faded to rest. Landscape and portrait WebM previews decoded at 1280 × 720 and 720 × 1280. Chrome reported around 104–120 fps in warmed-up desktop demo playback; this varies with viewport, recording and browser load. All four real OpenAI generation requests succeeded, reporting 5488 image-output tokens and 527 text-input tokens in total, consistent with an approximately US$0.17 pack estimate. No automatic generation retry was used.

42 tests cover startup false positives, clean sustain, input sensitivity, quiet crunchy playing, harmonic distorted riffs, short muted gaps, stable character labels, learned tone references, invalid or indistinguishable examples, cancellation, and restoration at different gains. The harmonic riff fixtures compute their spectra from the same waveform to avoid relying on broadband noise as distortion evidence. These are synthetic fixtures; a real guitar comparison is still required. Microphone permission denial and cancellation are verified in lifecycle tests; live amp capture, perceived guitar latency and audio/video sync still need a physical guitar test. Fullscreen controls are implemented with a viewport-filling fallback for embedded browsers that reject native fullscreen. Native browser fullscreen still needs confirmation from a normal user click in Chrome.

## Reactive effects

The prepared AI paintings are animated with camera breathing, stronger light envelopes, moving mist, bounded note-burst particles, water/cloud refraction and foreground parallax. Forests use responsive light shafts and pollen, storms use smoke, ember trails and short lightning accents limited to at most one every 0.65 seconds, cosmos scenes use flowing auroras and glints, and cities use rain, neon washes and note-triggered puddle ripples. The same simulation is rendered into the live and recorded canvases. The reactivity revision reuses the prepared AI artwork and incurs no additional generation charges.

## Session Band AI arranger

For a second instance alongside an existing session, run `PORT=5175 npm run dev` and open http://localhost:5175/session.html. Set OPENAI_API_KEY in .env before launching. Hosted copies also require INVITE_CODES. The standalone HTML supports local presets only.

Import a recording or choose Try demo. Check the tempo, first beat and repeating chords. Choose AI arranger, describe the feel and select a take. For example, try “Sparse half-time drums, syncopated octave bass, muted guitar on the offbeats and a fill every fourth bar.”

Each click on Generate AI take makes a paid GPT-6 Luna request. OpenAI receives your prompt, chord symbols, tempo, bar count, take name, feel, beat timestamps, relative loudness, drum rests and estimated energy changes. Audio and video stay local. The browser synthesizes the returned score and mixes it with your recording locally. Luna writes up to eight patterns and selects a pattern or silence for each bar. Half-time takes retain the generated phrasing. Energy changes are estimates, not verse or chorus labels. Switching takes reuses saved scores until you change the inputs, load another recording or leave the page. Generating again replaces the selected take on success. Use Solo and Export mix to save individual parts.

Invite allowance is debited by a fixed US$0.01 per request, independent of actual token billing. Provider refusals at the HTTP level restore the allowance. Timeouts and invalid scores may still incur charges.

### Following a recording

Session Band estimates the first audible attack, tracks nearby beats, and uses the same timing for chord detection and playback. Open **Band out of sync?** to shift the band by 50 ms, change its speed by 1%, or reanalyze. These controls reuse the selected arrangement without a new AI request. **Advanced settings** shows the estimated key, tempo, first beat and chords. Turn off **Follow tempo changes** for a fixed pulse. The tracker assumes 4/4 and one chord per bar. Pickups, syncopation, long pauses and abrupt tempo changes can throw it off.

The tracker compares candidate beat sequences across the recording and penalizes sudden changes in tempo. AI takes play straight by default. Enable **Use AI swing on offbeats** under Advanced settings to hear the generated swing. **Drums earlier** and **Drums later** adjust only the drum track in 10 ms steps, up to 250 ms either way. These adjustments and swing changes reuse the current score locally.

### Transcribe

Open /transcribe.html with npm run dev or open dist/Transcribe.html after npm run build.
Drop a solo piano file (up to 300 MB and five minutes). An AI model hears the notes in the
browser (src/note-models.js), chosen under **Model**:

- **Piano · Onsets and Frames** (the default; Magenta.js from esm.sh, the MAESTRO-trained
  checkpoint from Google's storage). It hears only the piano and reports far fewer notes that
  were never played. On the original test pieces rendered on a sampled grand, 0.95 to 0.99 of its
  notes match what was played (same key, onset within 50 ms), against 0.78 to 0.82 for Basic
  Pitch, whose extra notes are mostly overtones an octave or a twelfth above a held note and
  re-strikes of it. It takes about a fifth of the recording's length to run.
- **Any instrument · Basic Pitch** (Spotify; code from esm.sh, weights from jsDelivr). Faster,
  and it hears other instruments.

Changing the model hears the same recording again. Each run has a Web Worker of its own
(src/transcriber-worker.js), ended when it is done: the two models bring different versions of
TensorFlow.js, and in one page the second runs on the first one's engine and gives wrong pitches
or fails. Basic Pitch's audio is padded with a moment of silence where its 2-second windows would
number one past a multiple of 16 (17, 33, 49…), a count its WebGL concat cannot compile. Opened
from Finder, the page cannot start a worker: the model runs on the page, and changing it needs a
reload. Uncheck AI before import to avoid downloads. The spectral fallback is less reliable with
sustain, overtones and room noise.
The importer also handles Apple QuickTime AAC-LC sample tables if native decoding fails.

Compare Both with Original before exporting. Faithful tries up to six notes per attack,
Fingerstyle prioritizes the outer voices, Melody takes the highest simultaneous pitch,
and Rhythm plays estimated triads at strong attacks. Notes may change octave or be omitted
to fit the selected reach. Easy limits frets to 0–5. The mode and four-beat chord estimates are guides.

#### Piano score

Under the import, **Piano score** engraves the recording as piano sheet music on a grand staff
(src/score.js builds it, src/musicxml.js writes it as MusicXML 4.0, src/sheet.js draws it with
Verovio, downloaded on first use from jsDelivr like Basic Pitch).

- **On the pianist's beat.** The bars are the tab's bars, but each beat is moved onto the attack
  the pianist meant for it (a bass note, a loud chord, the tune), at a cost for every change of
  pace, so rubato is followed. Each beat is then divided in twos, fours or eights, or in triplets
  and sextuplets (in 6/8 and 12/8: threes, sixes, or duplets), choosing the simplest division that
  fits and keeping triplets together from beat to beat. Swung eighths are written straight under
  a **Swing** marking. Every bar after the pickup is a whole bar: where the band's count drops or
  adds a pulse, the bars around it are spaced evenly rather than written as a bar of 7/8.
- **Theory conventions.** The key comes from the Krumhansl–Kessler profiles, with the bass and
  the last notes counting most, and a new key signature (after a double bar) only where another
  key holds for about eight bars. Notes are spelled on the line of fifths: each chord's notes
  together, near the key and what was just played, agreeing with the estimated harmony (G♯ in an
  E major chord in C, A♭ in F minor), the raised sixth and seventh in minor keys, and a chromatic
  note in a line as a step to where it goes (sharps rising, flats falling). Accidentals last to the
  bar line on their staff and octave, a tied note carries its own, and a courtesy sign follows a
  bar that changed the note. Note values show the beats: nothing crosses the middle of a bar of
  four except from beat one (and the quarter–half–quarter syncopation), no dotted rests in simple
  time, rests in whole beats, beams by the beat (four eighths over half a bar of four), dotted
  quarters in 6/8.
- **Hands and voices.** Each attack is cut between the hands for the whole piece at once: each
  hand within a tenth and five notes, near its register and where it just was, the tune in the
  right hand. A tune note held while softer notes move under it gets its own voice, stems up,
  over the inner voice, stems down. The left hand moves to the treble clef where it plays high
  for a bar or more; 8va and 8vb lines replace long ladders of ledger lines.
- **Expression.** An Italian tempo word and metronome mark (with *rubato* where the beat varies),
  *rit.* and *a tempo*, fermatas on held beats and the last chord, dynamics from how loud each bar
  is played against the piece, with hairpins where it grows or fades, pedal brackets changed at
  each change of harmony where the left hand rings on, phrase slurs over the tune, rolled chords
  and grace notes. **Pedal**, **Dynamics** and **Chord symbols** turn these on and off; **Key**,
  **Time** and the bar-line buttons override what was found.
- **Listen and follow.** **Listen to score** plays exactly what is written, on an acoustic grand
  (FluidR3, from the same host as the guitar samples; a small synthesized piano offline), on the
  pianist's beat, so **Listen to → Score and original** plays the two together. The notes light
  up as they sound; tap one to play from there. **Play recording** plays the original under the
  score.
- **Export.** **MusicXML ↓** opens in MuseScore, Sibelius, Finale and Dorico. **Piano MIDI ↓** is
  written on the score's bars. **Print / PDF** lays the score out on A4 pages.

The score is only as good as what the model hears: a close, quiet recording of a good piano
gives far cleaner notes than a phone across a room. It has been checked on original test pieces
modelled on a minor-key waltz and a lyrical 4/4 ballad (tests/score.test.mjs) and on the two real
recordings below, not yet against a published score by a pianist.

#### Bars, chords and techniques in the tab

The tab is laid out in bars (src/tab.js). The band's pulse from src/heavy.js is counted into
bars of 4/4, 3/4, 6/8 or 12/8, whichever fits how the piece leans: chord changes, held bass
notes, the tune's long notes and how busy the left hand is on each pulse. A pickup before the
first downbeat is a short first bar. Where the band's pulse rests for a few seconds, the rest is
counted through at the tempo either side, taking the count (within a quarter) that keeps beat one
where the music comes back. A stretch with no clear lean keeps counting from the one before it.
Inside a stretch, beat one moves only where the music leans clearly another way for several bars
in a row (as when the band carries its pulse through a pause a pulse or two short); the bar line
then moves at the longest gap between pulses nearby, leaving one bar of another length.
**Time** shows what was found (**Auto · 6/8**) and can set the count by hand; **◂ Bar lines**
and **Bar lines ▸** move every bar line by one pulse when beat one sits in the wrong place. Both
redraw the tab and the MIDI file, and for the band cover they also move the drums, which render
again.

Each bar has a column per pulse, or two where a note falls between pulses, and the chord names
from the band's chords sit over the columns where they change. Columns follow playback and seek
when tapped. The lead marks how each note is played, as the rig plays it: `h` hammer-on, `p`
pull-off, `/` and `\` slides, `b` a bend up to the fret shown, `~` vibrato, and the rhythm guitar
marks palm-muted chugs on a `PM` line. A hammer-on, slide or bend stays on the string of the note
before it; where it cannot (out of reach, or a slide or bend from an open string) the note is
picked. A held note with vibrato is fretted rather than played on an open string. The other
arrangements keep the pianist's timing, so their bars are moved back onto the recording's clock.

**Tab ↓** writes the same bars as text, about 78 characters a line, each line headed by its first
bar's number, with the time signature, tempo and the marks used at the top. **MIDI ↓** is
written on the bars: a time signature (with the pickup as its own short bar) and a tempo for every
pulse, so it plays in time with the recording and a sequencer or notation program shows the same
bars as the tab. It uses the General MIDI clean, overdriven or distortion guitar nearest the rig.
The bars are estimates: they have been checked on synthetic pieces in 4/4, 3/4 and 6/8 and on
two real piano recordings, one counted in 6/8 and one in 4/4, with no score to compare against.
They are only as good as the band's beat; where the band drifts from the recording, so do they.

Optional title matching works only on the local development server. Configure ACR_HOST
(e.g. identify-eu-west-1.acrcloud.com), ACR_KEY and ACR_SECRET in .env and restart.
Use a project with cover recognition for piano covers. Only the explicit lookup button
sends a WAV excerpt of up to ten seconds to ACRCloud and may use a paid request.

#### Band cover · AI rig

Band cover is the default Transcribe arrangement: the piano becomes a band cover with
double-tracked rhythm guitars, a lead, a bass and drums. src/heavy.js splits the transcription
into the melody and the left hand (dropping the octave ghosts Basic Pitch adds over held notes),
estimates major and minor chords with a smoothed path, and cuts the piece into sections where
the texture changes. Each section gets a rhythm part (sustain, chug, drive, gallop, tremolo,
strum, arpeggio), a lead part (the melody, one note at a time, or rest) and a drum pattern.
The lead plays only the main tune: it leaves out re-struck notes, quiet inner voices, a lone
flick too short to hold and well off the half beat (a grace note on the way to a main note),
and the rolled chord at the end. The tune's beats are chosen as one best path through its notes
rather than one at a time, so a stray note cannot lead them off, and the rules leave room for
the small level differences between two decodes of the same recording: the same video gives
the same lead. The rhythm guitar and the
drums pick where the pianist's left hand plays, so they follow rubato. The lead slides, hammers,
bends and adds vibrato on held notes.

The drums play on the same bars as the tab, with a groove written for each count, in eighth notes
from beat one. Half time is the spacious one, backbeat twice as busy, double a double kick under
the half-time snare and blast a blast beat:

| Count | Half time | Backbeat | Double | Blast |
|---|---|---|---|---|
| 4/4 | kick 1 and 4, snare on 3, hats on the beats | kick 1, 3 and the "and" of 3, snare 2 and 4, hats on eighths | kick on eighths, snare on 3, ride on the beats | kick and snare alternating on eighths, ride on eighths |
| 3/4 | kick 1, snare 3, hats on the beats | kick 1 and the "and" of 2, snare 2 and 3, hats on eighths | kick on eighths, snare 3, ride on the beats | as in 4/4 |
| 6/8 | kick 1, snare 2, hats on the beats | kick on eighths 1 and 3, snare 2, hats on eighths | kick on eighths, snare 2, ride on the beats | as in 4/4 |
| 12/8 | kick 1 and 4, snare 3, hats on the beats | kick 1, 3 and the last eighth of 3, snare 2 and 4, hats on eighths | kick on eighths, snare 3, ride on the beats | as in 4/4 |

The groove plays only where the rhythm guitar has its beats, so it rests with the band. On a
pulse of eighths or sixteenths every groove hit lands on one of the guitar's strokes; on a pulse
of quarter notes the eighths in between fall halfway between two strokes (backbeat hats, the
double kick, the blast's snare and ride). Where the left hand rests in a section that still
plays, the guitar and the drums both keep the pulse the bars are counted on through the rest.
Numbers in the table are beats (dotted quarters in 6/8 and 12/8).

Fills mark the phrases, counted in whole bars from the start of each section (a pickup is not
counted):

- **Every eighth bar**, and the last bar of a section when the next one has drums, ends in a long
  fill: the last two beats, which in 6/8 is the whole bar.
- **Every fourth bar** ends in a short fill, the last beat, from intensity 3 up.
- A fill runs down the kit, snare to high, middle and floor tom, getting louder, with the kick on
  each beat under it. From intensity 4, or under a double kick or a blast, it is in sixteenths;
  those fall between the guitar's strokes.
- At intensity 1 or 2 only the long fills play, as a single beat of snare.
- A fill one bar before another gives way to it. A fill ends where the section changes, even
  mid-bar, and less than a beat of one is left out.
- Crashes open the bar after a fill, a section that follows drums or comes in at intensity 3 or
  more, and at intensity 5 each downbeat where the chord changes. The hat or ride steps aside on
  a crash.

The toms come from the same recorded acoustic kit as the kick, snare and hat (synthesized at the
same pitches if they cannot load), and the drummer on the stage hits them. The 3/4, 6/8 and 12/8
grooves and all the fills have been checked for where each hit falls, in tests and on the one
real piece in 6/8, but not yet by ear.

**Sound** picks a starting point, each a rig, a lead feel, a mix and its own way of building
the parts: **High-gain metal** (palm-muted chugs building to tremolo), **Chorused clean · 80s
ballad** (clean channel, chorus, big reverb, arpeggios opening into strummed chords) and
**Fuzz wall · 90s alt rock** (a Big Muff style fuzz, sustained and strummed power chords
building to tremolo) and **Chill chorus · dreamy clean** (a slow, wide chorus, arpeggios all the
way through, soft drums that never pass intensity 3, lots of reverb). Strum and arpeggio play full major and minor barre chords on a clean or
lightly driven rig, and power chords through fuzz or gain 5 and up, as a guitarist would.

src/amp.js renders it on the device: plucked strings with a moving pitch, an optional fuzz
pedal, then either a three-stage preamp run at four times the sample rate, a tone stack, a
sagging power amp and a 4×12 cabinet, or the clean channel (a big clean amp with a compressor
and an open 2×12). A stereo chorus follows the amp, its sweep half a turn apart on the left and
right rhythm guitars, then ping-pong delay and reverb on the lead. Rendering runs in src/rig-worker.js when the browser
allows a module worker. The drums use the Tone.js acoustic kit when it downloads, synthesized
drums otherwise. Every knob, the tuning (Drop D or E standard) and each section's parts can be
changed by hand. Tab shows the lead or the rhythm guitar in the chosen tuning.

Two windows under the player follow playback (src/visual.js). **Your recording** plays the
uploaded video muted, held in sync with the audio through play, pause and seeking; for audio, or
a video the browser cannot show, it is a piano roll of what Basic Pitch heard instead. **The
band** is a dark stage with two guitarists, a bassist and a drummer in silhouette, each moving
to their own part: the rhythm guitarist picks every stroke, the lead's fretting hand follows the
melody up and down the neck, the drummer's sticks land on the real kicks, snares and cymbals,
and the lights pulse with the drums and build with each section.

**Produce with AI** sends one paid request to /api/producer (server/producer.js, the same model
as the Session Band arranger). It carries the title, tempo, key, the time signature the tab
counts in and, per section, the chords, melody range and left-hand activity: no audio and no
notes. The model returns the amp and
pedals, lead feel, levels, tuning and a part for every section through a strict JSON schema.
Name a sound in the request and it is matched with these controls: "make it sound like Purple
Rain" comes back as the clean channel with chorus and a big reverb over arpeggios, "a Smashing
Pumpkins wall of fuzz" as fuzz and strummed power chords. The **Default prompts** under the box
(Metal, Chill chorus, 80s ballad, Fuzz wall, Shoegaze) write a full request into it and switch to
the nearest starting sound so it plays at once; producing it with AI is still its own paid click. The Mustang line under the tab suggests the same sound on a Fender Mustang. The server
needs OPENAI_API_KEY; a hosted copy also needs an invite code and charges US$0.01 of its
allowance, refunded if OpenAI declines.

Smooth electric merges short repeated
detections and plays a main line with softer supporting notes. Clean samples
downloads the FluidR3 GM electric guitar bank from gleitz.github.io on demand.
Choose Local pickup for offline synthesis. Chorus and room affect both preview
and WAV. MIDI and tabs carry the notes without the pedal effects.

Session Band leaves space for piano slowdowns by default. During sustained tempo changes or very quiet beats, the drum kit rests and then returns gradually once two beats settle. Disable **Let drums drop out when I slow down** for continuous drums. This works locally on cached takes. Tempo-based breaks use **Follow tempo changes**. The electric guitar uses synthesized plucked strings, cabinet filtering and stereo chorus. The bass uses a low fundamental with separately decaying harmonics.

### Recorded instruments

Session Band defaults to recorded samples. The browser downloads [FluidR3 GM via MIDI.js](https://gleitz.github.io/midi-js-soundfonts/) clean and muted electric guitar and fingered electric bass, plus the [Tone.js acoustic kit](https://tonejs.github.io/audio/drum-samples/) from web-audio-samples. The sample hosts receive ordinary static requests without the recording or prompt. Assets are fetched at runtime and decoded in memory for reuse. Missing banks fall back individually to synthesis, with clean guitar used if muted samples are unavailable. Select Local synthesis before generating to avoid sample requests. Switching sounds reuses the arrangement without an AI request. Drum hits vary in level and tuning within each voice. They use a single recording per drum.
