# Antariksha Studio: media platform and integration plan

**Date:** 2026-12-19 · **Scope:** how the Studio should grow so that features like the documentary
(video under the scene, narration, music, captions, Hindi), the media panel and new spectacles plug in
with little wiring. **Status:** plan. Phase 0 shipped in this round; nothing else here is built yet.

---

## 1. Bottom line

1. **Evolve the code; don't rewrite it.** The v1.2 files (`app.js`, `scene.js`, `styles.css`,
   `index.html`) stay as they are, apart from small hooks. All growth happens in the Studio layer,
   through four seams:
   * a **feature contract**;
   * one **timeline / transport service**;
   * one **media service**;
   * **content packs + i18n as data**.

   Each phase below ships on its own and leaves the app working.
2. **Phase 0 is done.** It added:
   * `transport.js`: Space and media keys for every player.
   * `media.js`: sources, embeds, and the documentary director.
   * `mediahub.js`: the Media panel, floating screen, sky overlay and music bed.
   * `web/packs/cosmos.json`: the first content pack, in EN and HI.
   * `tools/media_pack.py`: a production tool.
   * `/media/` streaming with HTTP Range, plus a single-instance launch.
3. **The cheapest big wins next:**
   * a generated static allowlist, so a new module needs no Python edit or server restart;
   * a pack JSON Schema + `media_pack.py lint`;
   * tests moved into the repo;
   * a real Hindi voice route.

## 2. Where things stand

| Layer | File | Role today |
|---|---|---|
| Server | `studio_server.py` | Subclasses the v1.2 handler. Serves the static allowlist, `/media/*` with Range, `/api/studio/media` listing, prefs, bookmarks and captures. Single instance per copy: `build` + `root` in `/api/studio/info`. |
| Shell | `web/studio.js` | Settings sheet, palette, shortcuts, Explore menu, overlays (`openOverlay`/`closeOverlay`, one at a time, `inert` when closed), prefs `DEFAULTS`, transport registration. |
| Transport | `web/transport.js` | `registerTransport(id, {active, toggle, playing, priority, overlay})`. The overlay on top wins, then the highest priority. `spaceIsNative` decides when Space belongs to a control. |
| Media | `web/media.js` | `parseSource` (file / link / YouTube / Vimeo), embed URLs and commands, `loadPack`, `createDirector` (A/B video crossfade, voice as master clock, TTS fallback, captions, ducked act music, SFX cues). |
| Media UI | `web/mediahub.js` | Media panel (P): targets Screen / Sky / History / Music bed; library; recents; levels. Also the floating screen and the sky overlay. |
| Features | `cosmos.js`, `explorer.js`, `wow.js`, `missions.js`, `spotlight.js`, `scrubber.js`, `instruments.js`, `sonify.js` | Each builds its own panel, clock and strings. |
| Content | `web/packs/cosmos.json`, `media/cosmos/*` | Schema 1: acts, chapters (duration, ease, look, narration en/hi, shots), sfx. |
| Bridges | `window.__antariksha` (`app.js`), `scene.studio()` (`scene.js`) | App state and the 3D scene extension surface (`addFrameHook`, `flyTo`, groups). |

## 3. What makes the next feature expensive

1. **Wiring is spread over about nine places.** A new module touches:
   * `STUDIO_STATIC_FILES` (Python, then a restart);
   * the imports and boot in `studio.js`;
   * `DEFAULTS`;
   * the settings markup;
   * the palette;
   * `SHORTCUTS`;
   * the Explore menu;
   * transport registration;
   * CSS z-index.
2. **The allowlist is code.** This round showed the cost: new files exist on disk, but a running
   server refuses them until it restarts. F5 alone breaks the studio layer.
3. **Prefs have no schema.** There are no types, ranges or per-key migrations. Every settings row is
   hand-written.
4. **i18n is per module.** Cosmic History speaks Hindi; the menus, palette and other panels do not.
5. **Scene layers are ad hoc.** The documentary prepends its own layer, and the sky overlay inserts
   itself before `.scene-vignette`. z-index values (90 to 96) are scattered constants.
6. **Each player has a private clock:** cosmos τ, explorer sim time, light-sphere `startedAt`,
   journey steps. Transport can only toggle them. There is no shared seek, rate, chapters or
   recording.
7. **Content lives in code.** `ERAS` in `cosmos.js` duplicates the pack chapters (aligned by id).
   The journey steps sit in `wow.js`, and the spotlight list in `spotlight.js`.
8. **Browser tests live in a scratch folder,** not in the repo.

## 4. Target design

### 4.1 Feature contract

Each feature declares itself once. The shell does all the wiring: menu, palette, shortcut, settings
section (generated from `prefs`), transport, and overlay z-order, Escape and `inert`.

```js
export default defineFeature({
  id: "cosmos",
  title: { en: "Cosmic history", hi: "ब्रह्मांडीय इतिहास" },
  key: "B", menu: { group: "Explore", glyph: "💥" },
  prefs: {
    docLang:   { type: "enum", values: ["en", "hi"], default: "en", label: { en: "Narration", hi: "वर्णन" } },
    docVoice:  { type: "bool", default: true },
    docVideoOpacity: { type: "range", min: 0, max: 1, step: 0.05, default: 1 },
  },
  commands: [{ id: "cosmos.play-hi", title: { en: "Hindi documentary" }, run: (ctx) => ctx.api.open(true) }],
  overlay: true,
  transport: { timeline: true },
  mount(ctx) { /* ctx: app, scene, media, transport, prefs, t(), announce, layers */ return api; },
});
```

Adding a feature then means one file plus one line in `web/features.json`. Existing modules
migrate one at a time behind thin adapters, so nothing breaks midway.

### 4.2 Timeline service

Extend `registerTransport` with an optional timeline: `duration`, `position`, `seek(t)`, `rate`,
`setRate(r)`, `chapters[]`, `onTick`. That gives:
* one global scrubber / HUD;
* consistent ←/→ chapter keys;
* Media Session seek and next/previous (headset and keyboard media keys);
* a single "record this timeline" path (§4.7).

Cosmic History already has everything except the interface: τ, `starts[]`, chapters, and the voice
as master clock.

### 4.3 Media service

Promote `media.js` to one service handed to every feature:
* `media.source(input)`: parse and validate a file, link, YouTube or Vimeo source.
* `media.play(src, target)`: the routing rules (§5).
* `media.layer(name, opts)`.
* Buses for master, voice, music and SFX, with ducking.
* `media.speech(lang)`: TTS with voice choice.

Today the buses are `element.volume`, which is enough. Switch to a Web Audio graph (a `GainNode`
per bus, ramped ducking, analysers for visualisers) only when a feature needs it. It is also the
route to recording audio (§4.7).

### 4.4 Scene layers

Use named layers in one fixed order, defined as CSS tokens (`--z-*`) in `studio.css`, with a
`layers.mount(name, el)` helper:

```
background-video < scene (WebGL) < sky-video < labels < vignette < captions < hud < panels < overlays < toasts
```

This replaces the hard-coded z-index numbers and the "insert before the vignette" logic.

### 4.5 i18n

* Tables in `web/i18n/en.json` and `hi.json`, read through `t(key, params)`.
* Keep **two** prefs: interface language and narration language. Someone may want Hindi narration
  with English menus.
* Move the लाख / करोड़ / अरब number formatting (now in `cosmos.js`) into a shared helper next to
  `Intl.NumberFormat("hi-IN")`.

### 4.6 Content packs

Generalise `cosmos.json` into schema `antariksha.pack/1`:

```
id, version, title{lang}, media{root, video, voice, music, sfx}, defaults, production,
acts[{id, music, from, to, title, brief, prompt}],
sfx[{id, chapter, at, gain, brief}],
chapters[{id, duration, ease, look, palette, title{lang}, summary{lang}, narration{lang}, shots[]}]
```

* Ship `web/packs/schema/pack-1.json` and a `media_pack.py lint` that checks:
  * schema validity and unique ids;
  * every chapter has each declared language;
  * durations ≥ the narration estimate;
  * sfx chapter refs resolve;
  * the shot count is sane.
* Candidate packs:
  * the cosmic zoom journey (9 steps);
  * a Voyager mission story;
  * an eclipse explainer;
  * a light-sphere tour.
* A pack placed at `media/<id>/pack.json` overrides the bundled one (this already works for cosmos).
  Packs found under `media/` could also appear in a "Documentaries" list automatically.

### 4.7 Record and share

**Live capture.** Each frame, draw the underlay video and the WebGL canvas into one offscreen
canvas. Record it with `captureStream()` plus the audio from a Web Audio
`MediaStreamAudioDestinationNode`, through `MediaRecorder`:
* WebM VP9/Opus works everywhere;
* MP4 where `MediaRecorder.isTypeSupported("video/mp4;codecs=avc1")`.

Upload the result in chunks to a new `/api/studio/recording` endpoint. The current capture endpoint
is capped at 40 MB.

**Exact 4K render.** Step τ frame by frame, seek the video per frame, and save PNG frames. Then mux
the frames with the audio cue times in ffmpeg. `media_pack.py` already knows every cue, so it can
also write an ffmpeg / EDL file for a final cut in an editor.

### 4.8 Server and tests

* **Allowlist:** generate it at startup. Allow every file under `web/` with a whitelisted extension
  that isn't a dot or underscore file. Keep the traversal and dot-file rules. A new module then
  needs no Python change and no restart.
* **Tests:** move them into `claude/tests/`:
  * `media_test.py` (45 browser checks);
  * `instance_test.py` (single-instance launch);
  * the timeline math test.

  Add `tools/run_tests.py`. It makes test media with ffmpeg (placeholders already exist), starts a
  server on a scratch port with `ANTARIKSHA_MEDIA_DIR` pointing at that media, runs the checks, and
  restores `user/prefs.json`.

## 5. Sources, codecs and policy

| Source | How it plays | Allowed targets | Notes |
|---|---|---|---|
| File in `media/` or `media/library/` | `/media/...`, HTTP Range, seekable | Screen, Sky, History, Music bed | Preferred for anything under the scene |
| File picked from disk | `blob:` URL | All | This session only (not saved in recents) |
| Direct link `.mp4 .webm .m4v .mov .mp3 .m4a .ogg .opus .wav .flac` | `<video>` / `<audio>` | All | Recording a canvas that includes it needs CORS from that host |
| YouTube | iframe (`youtube-nocookie`, `enablejsapi`) | Screen only | Player must stay visible and unobscured; no overlays, no stream extraction |
| Vimeo | iframe player API | Screen only | Same rule |
| HLS `.m3u8` / DASH `.mpd` | needs hls.js (Apache-2.0) / dash.js (BSD-3) | All, once added | Not bundled yet; add only when someone needs live streams |
| Google Drive / OneDrive / Dropbox share pages | HTML pages, not files | n/a | Dropbox `?raw=1` is a direct file. Drive breaks on large files (virus-scan page). Download to `media/library/` instead |

**Codecs (Edge on Windows):**
* Video:
  * H.264/AAC MP4 plays everywhere;
  * VP9 and AV1 WebM play;
  * HEVC needs the Windows HEVC extension;
  * ProRes, DNxHR and AC-3 don't play; add a `media_pack.py transcode` that calls ffmpeg.
* Underlays: 1080p by default. Offer `NN-name.2160.mp4` variants chosen by the quality preset.

## 6. Roadmap

| Phase | Content | Size |
|---|---|---|
| **0 (done, 2026-12-19)** | Media service, transport, cosmos pack EN/HI, Media panel, Space everywhere, `/media` Range, single-instance launch | — |
| **1: cheap content** | Pack schema + `lint`; generated allowlist; tests in repo + runner; Hindi voice route (below) | small |
| **2: one contract** | `defineFeature` + shell wiring; prefs schema → generated settings; i18n tables; layers API. Migrate cosmos first, then explorer and wow. | medium |
| **3: timelines** | Timeline interface on transport; global scrubber; Media Session seek/chapters; journey and light sphere as narrated packs | medium |
| **4: record** | Live capture to WebM/MP4; frame-exact render + ffmpeg mux; EDL export | medium |
| **5: optional** | Web Audio graph and visualisers; spatial SFX; HLS/DASH; pack discovery from `media/` | as needed |

**Hindi voice route (phase 1):**
1. **Preview:** in Edge, when it lists its online Natural voices, `pickVoice("hi")` already prefers
   Swara/Madhur (needs internet).
2. **Drafts on disk:** `media_pack.py voice --engine azure` with the user's own Speech key, kept in
   `user/` and never committed. Use `hi-IN-SwaraNeural` / `hi-IN-MadhurNeural`.
3. **Final:** recorded narration (the script has pronunciation notes). Then
   `media_pack.py retime --from-audio` fits the chapter lengths to it.

## 7. Risks

* **Embed terms (YouTube/Vimeo):** the routing enforces screen-only playback. Keep it that way in
  any refactor.
* **Media licences:** keep `media/<pack>/CREDITS.md` covering:
  * the AI video/music tool terms;
  * agency imagery (NASA is mostly public domain; ESA is often CC BY-SA 3.0 IGO);
  * music licences.
* **Disk:**

  | Underlays | Size |
  |---|---|
  | 24 × ~25 s at 4K (≈40 Mb/s) | ≈ 3 GB |
  | Same at 1080p (≈12 Mb/s) | ≈ 0.9 GB |

  Media is git-ignored. `make_portable.py` copies `media/`, so give it a `--no-media` switch before
  the folder gets big, and point `ANTARIKSHA_MEDIA_DIR` at one shared folder.
* **Autoplay:** sound needs a user gesture. Documentary playback starts from a click or Space, so
  this is fine. Never auto-start with sound on open.
* **GPU load:** 4K HEVC decode plus WebGL on integrated graphics. Hence 1080p defaults and the auto
  quality preset. The underlay already pauses when Cosmic History closes.
* **Single instance:** identity is `build` (hash of the server code) + `root` (folder). A dev copy
  and the portable copy never capture each other's launches.
