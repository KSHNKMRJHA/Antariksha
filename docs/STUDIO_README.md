# Antariksha Studio (claude edition) — v2.0 dev

A desktop edition of Antariksha: Python on localhost, rendered in a browser app window.
It keeps the v1.2 astrometry engine and the 3D scene as they are, and adds a
design and controls layer on top: themes, label styles, a command palette,
saved views, branded snapshots, quality presets and zen mode.

```powershell
cd D:\Project\solar_map\claude
.\Launch_Antariksha_Studio.bat          # or: python studio_server.py
python studio_server.py --browser       # normal browser tab instead of app window
python studio_server.py --no-window     # server only
```

The default port is **8020**, so it can run next to v1.2 on 8000. Launching the same copy again just opens another window
to the running server (single instance). If 8020 belongs to another program or to an older copy, the server takes the
next free port and says so. Python and allowlist changes need a restart: close the console window and launch again.

## Layout

```text
claude/
├── studio_server.py        Studio server: maps /data and /vendor to shared folders, adds /api/studio/*
├── Launch_Antariksha_Studio.bat
├── engine/atlas_core.py    v1.2 server.py; only the path constants changed (DATA_ROOT / VENDOR_ROOT)
├── web/
│   ├── index.html app.js scene.js styles.css   v1.2 UI + small hooks (see "Changes vs v1.2")
│   ├── studio.css          themes, label styles, Studio components
│   ├── studio.js           settings sheet, command palette, shortcuts, views, capture, zen
│   ├── transport.js        Space / media keys: which player answers (see Keyboard)
│   ├── media.js            sources (file, link, YouTube, Vimeo), packs, documentary director
│   ├── mediahub.js         Media panel (P), floating screen, sky overlay, music bed
│   ├── ui/ux.js ux.css     interaction kit: icons, glide, hold to confirm, tab bar, springs (served at /ui/)
│   ├── ui/i18n.js          the 24 screen languages, locale loading, Intl number and unit helpers
│   ├── packs/cosmos.json   documentary pack: 24 chapters, EN + HI narration, shots, music and effect cues
│   └── packs/i18n/cosmos/  Cosmic History screen text in 24 languages (en is the source)
├── media/                  documentary and library media (binaries git-ignored), see media/README.md
├── tools/media_pack.py     script, prompts, captions, placeholders, voice drafts, retime, check
├── tools/i18n_check.py     checks every locale file against English (keys, axis, eras, direction, <sup>, dashes)
└── user/                   (git-ignored) prefs.json, bookmarks.json, captures/, app-window profile
```

**Shared data.** The 14 GB `data/openspace-0.22.1` pack and `vendor/` are not copied.
`engine/atlas_core.py` looks for `claude/data` first, then `../data`. Set
`ANTARIKSHA_DATA` / `ANTARIKSHA_VENDOR` to point somewhere else (for example, a future bundle).
`final/v1.0` and `final/v1.2` are never touched.

## Studio features

| Area | What's there |
|---|---|
| **Themes** | Deep Space (v1.2 look), Saffron, Aurora, Graphite, Red Light (astronomer's night vision that preserves dark adaptation). The app's Daylight sky still works on top. Saved themes apply before first paint, so there is no flash. |
| **Labels** | Three styles: Pill (v1.2), Minimal (halo text, no per-label blur, cheaper on the GPU) and Reticle (observatory bracket). Size from 75% to 150%; subtitles can be turned off. |
| **Interface** | UI scale 80–130%, panel glass opacity, reduce motion, zen mode (HUD fades after N idle seconds). |
| **Rendering** | Quality presets that cap the pixel ratio (Battery 1×, Balanced 1.5×, High 2×, Ultra 2.5×); tone-mapping exposure. |
| **Command palette** | `F1` / `Ctrl+Shift+P`. Fuzzy search over workspaces, all 21 Solar System bodies, time controls, themes, label styles, quality, capture and saved views. |
| **Saved views** | Stores workspace + selected object + epoch in `user/bookmarks.json`. |
| **Snapshots** | `C`: renders a fresh frame, adds an ANTARIKSHA watermark with mode and UTC epoch, and saves the PNG to `user/captures/`. |
| **Desktop integration** | Frameless Edge/Chrome `--app` window with its own profile; preferences persist on disk via `/api/studio/prefs`; the "Open folder" button opens the captures folder in Explorer. |
| **True moons (merged engine)** | `engine/moons.py` reads **all 16 JPL satellite kernels** (jup347/365, sat415/441/454/455, ura111/184 ×3, nep095/097/101xl/104, mar097, plu043) plus DE430's Moon inside the same SPICE engine: **423 moons in 7 systems**, irregular swarms included (Jupiter 98, Saturn 272, Uranus 29, Neptune 16, Mars 2, Pluto 5, Earth 1). Each moon gets osculating elements and a family: regular, irregular prograde or irregular retrograde (Uranus classed against its spin pole). The 20 rendered moons in the main atlas get their real direction and orbital plane; DE430 priority is preserved. All moons warm: 0.04 s. |
| **Moon system explorer** (`M`) | Separate true-scale 3D view per planet showing every moon and orbit, coloured by family; a compressed log scale; Hill sphere; the planet oriented on its true IAU pole with Saturn's rings; a families chart (a vs inclination, which reveals the Himalia/Carme/Ananke/Pasiphae groups); search, inspector card, CSV export; time play at 1 h/s to 30 d/s with Kepler propagation that re-syncs from SPICE every 20 simulated days. **♪ Resonance** plays a note as each regular moon passes the Sun-line, so Io:Europa:Ganymede's 1:2:4 is audible. |
| **Sky events** (`E`, Instruments → Events) | `engine/events.py`: a solar and lunar eclipse finder (shadow-cone geometry on DE430). It gives type, magnitude/gamma, contact times, greatest-eclipse point and path width, plus **local circumstances for the observer site** (obscuration, Sun/Moon altitude). It also lists Jupiter's Galilean events: transits, shadow transits, occultations and eclipses, light-time corrected. A **Go** button jumps the atlas to that moment. Validated against 2026-02-17, 2026-03-03, 2026-08-12 and 2027-08-02 (greatest-eclipse positions match NASA; path width 299 vs 294 km). |
| **Panchang** (Instruments → Panchang) | Tithi, paksha, nakshatra and pada, sidereal Moon and Sun rashi, yoga, karana and vara, from DE430 positions with Lahiri ayanamsa (the exact J2000-frame form, so no precession model is needed). Includes a nakshatra wheel. |
| **Volumetric Milky Way** | Universe → Milky Way 3D: the NAOJ 1024×1024×128 RGBA volume ray-marched in WebGL2 with emission and dust extinction (OpenSpace's MIT method, re-implemented front-to-back). Orientation is verified by the bar angle (−33° vs the real ≈ −30°). Levels: Low 8 MB, High 64 MB, Full 512 MB (original, lossless); downsampled in linear space and cached in `user/cache/`. |
| **Cosmic zoom journey** (`J`) | Nine steps from Earth to the Sloan cosmic web, with captions and a powers-of-ten ruler. Cinematic mode hides the HUD. |
| **Light-travel sphere** (`R`) | A shell expanding from the Sun or Earth at light speed (real, 60×, 600× or 6,000×), announcing each world it reaches in arrival order. |
| **Nakshatra ring** | The 27 lunar mansions drawn on the sidereal ecliptic in the 3D solar view (Settings → Spectacle). |
| **Music of the spheres** (`S`) | During time-lapse each planet plays a pentatonic note when it crosses a nakshatra boundary; pitch follows orbital period, pan follows longitude. |
| **Workspaces** | Solar System, Universe, Satellites and 3D Models, plus **Moons** (the moon explorer) and **Cosmos** (cosmic history) as tabs beside them. |
| **Cosmic history** (`B`, Cosmos tab) | `cosmos.js`: Big Bang → today → far future on one slider (piecewise-log: first second · to the CMB · to today · to the last stars · beyond). Flat ΛCDM with Planck 2018 parameters; a(t) comes from integrating the Friedmann equation, then T = 2.7255 K/a and z = 1/a − 1. 24 eras from the Planck epoch to heat death, each with a short text; the plasma glows with the black-body colour of T until recombination, the **real Planck CMB map** appears at 380,000 yr, the cosmic web clusters with the growth factor, the first stars ignite, galaxies age, and the future fades to black holes. A live a(t) chart; "See it in the atlas" opens the matching real data (CMB sky, quasars, Milky Way, Sun, SDSS web, Local Group). Inflation is labelled as theory. |
| **Spacecraft missions** (`V`) | `engine/missions.py` + `missions.js`: real trajectories for **24 objects**: Voyager 1/2 (to 2100), Pioneer 10/11, New Horizons, Juno, Dawn, Rosetta, MESSENGER, OSIRIS-REx, JUICE (to 2035), BepiColombo, Perseverance, Solar Orbiter, SOHO, STEREO-A, Apollo 8/11/15, Artemis I/II, and the interstellar visitors 1I/ʻOumuamua, 2I/Borisov and 3I/ATLAS (perihelia 0.257 / 2.007 / 1.357 AU, matching JPL). SPK kernels plus JPL Horizons tables (barycentre → Sun via DE430) are merged where the SPK ends. Shown in the Solar System view: the full path, a bright "flown so far" segment to the atlas date, the craft and its live distance, and key-date chips (flybys, landings) that set the clock. Apollo/Artemis appear in a cislunar view around Earth (×33, with the Moon's real track). Kernel safety: kernels holding only natural bodies are skipped, and the moon kernels and DE430 are re-asserted after loading, so planet and moon positions never change. |
| **Almanac 1850–2150** (Instruments → Almanac) | Every eclipse (671 solar, 688 lunar), transit of Mercury/Venus (46), opposition Mars–Neptune (1,297) and great/Venus–Jupiter conjunction (67) over the whole DE430 window: **2,769 events**, built once in the background (~1 min), cached in `user/cache/`. Filters by type, century and "big ones", visibility from your site, paging, CSV export of everything, and **Go** to jump the clock. Verified: all Mercury/Venus transits (e.g. 2003-05-07 07:52, 2012-06-06 01:29), Mars 2003 opposition 0.3729 AU, great conjunction 2020-12-21 at 0.10°, the 1940–41 and 1980–81 triple conjunctions. |
| **Time scrubber** | A bottom timeline over 1850–2150: drag to scrub (one request in flight at a time, so it stays smooth), scroll to zoom from 300 years to 1 day, ± day/year steps, Now, and event marks (☀ ☾ ● ☌ ☍) that jump the clock. Shown in Solar System / Satellites; can be turned off in Settings. |
| **Universe spotlight** | In the Universe workspace: a featured object card with a catchy icon, 33 verified highlights (Andromeda, M87, Whirlpool, Virgo/Coma/Perseus clusters, Abell 1656, Shapley, Crab and Vela pulsars, ω Cen, Pleiades, Ring/Helix/Dumbbell, Cas A, TRAPPIST-1, 51 Peg…) mixed with random named discoveries; **Show me** loads the catalogue and flies to it. A row of 26 catalogue icons switches datasets in one click. |
| **Label declutter** | Labels keep their side from frame to frame (no jumping), and catalogue/satellite labels get a screen-area budget: Few · Balanced · All (Settings → Labels). |
| **3D model chooser** | A floating bar in 3D Models: grouped (Spacecraft · Small bodies · Stations · Moons), searchable, with ‹ › stepping. **24 models**, including 19 spacecraft from the OpenSpace sync server (Voyager, Juno, New Horizons, Pioneer 10/11, Dawn, Rosetta + Philae, MESSENGER, OSIRIS-REx, JUICE, BepiColombo, InSight, Perseverance, Solar Orbiter, SOHO, SDO, STEREO, Orion…). OBJ+MTL and multi-part assemblies load as one model. |
| **Themes everywhere** | 54 accent rules in `styles.css` now use theme tokens, so Saffron, Aurora, Graphite and Red Light recolour the whole HUD. |
| **Instruments** (`I`) | Replaces the old distance meter. Tools: **Distance** (AU/km/ly, light-time, radio ping, travel times, angular size); **Sky view** (geocentric distance, apparent diameter, elongation, phase, illumination, sunlight); **Worlds** (gravity, your weight and age, escape velocity, density, day, size); **Orbits** (Kepler III, Hohmann Δv, transfer time, synodic period, launch phase); **Units** (m…Mpc, magnitude ↔ brightness). Every tab has Copy and CSV export with provenance. |
| **Export** | Positions CSV, positions + moons JSON, view JSON; snapshots at 1×/2×/4× with labels redrawn at full resolution. |
| **Help** | First-run guided tour (9 steps, `F2`), command palette (`F1`, incl. "Show Voyager 1 trajectory" etc.), shortcuts (`?`). The **Explore** top-bar menu holds every spectacle. |
| **Speed** | Auto quality (starts at 2×, steps down only below 28 fps, recovers when there is headroom); SPICE kernels pre-warmed at launch. |
| **Credits** | Creator card (Kishan J., LinkedIn, GitHub) in Settings and About, plus data and library attributions. |
| **Documentary media** (Cosmic History) | Each era is a chapter. A clip from `media/cosmos/video/` plays **under** the star animation, with **Video** and **Stars** opacity sliders, and each chapter has its own look (how much of the stars, the plasma and the video show). Recorded **narration in English or Hindi** is the master clock: the timeline waits for the voice and stretches a chapter to fit a longer recording. **Captions** (EN/हिन्दी), **act music** that ducks under the voice, timed **sound effects**, and a **preview voice** (system speech) for chapters without a recording. **Documentary** pace (about 10 min) or **Quick** (the original 113 s sweep, silent). Your own background video (file or link) can replace the chapter clips. Screen text follows its own language setting, not the narration (see **Languages** below). The full production script (AI video prompts per shot, EN + HI narration, music and SFX cues, file names) is in `media/cosmos/SCRIPT.md`. |
| **Media panel** (`P`) | Play a file from your computer, the `media/library/` folder, a direct link, YouTube or Vimeo on: **Screen** (a floating, draggable, resizable player), **Sky** (blended over the 3D view, adjustable opacity), **History** (the Cosmic History background) or **Music bed** (pauses while the documentary plays its own music). Recent links, library search, and master / narration / music / effects levels. YouTube and Vimeo play on the Screen only. Their players must stay visible, so they never go under the scene. |
| **Space = play / pause** | Works in Cosmic History, the moon explorer, the journey, the light sphere, the floating screen and the atlas time-lapse. The player in front answers. Space keeps its usual job in text boxes, switches, checkboxes and menus, and a focused button is not "clicked" by Space. While the app is playing sound (documentary, screen), keyboard and headset play/pause keys use the same rule. |
| **Space twice: time and 3D motion** | A single press acts at once, as before. Two quick presses (within 0.32 s) stop time *and* the 3D motion together, or start both if both were stopped. After such a stop, single presses bring things back one at a time: the 3D motion first, then time. A small HUD shows both clocks for a moment; while frozen, a "3D motion frozen" pill (atlas) or chip (Cosmic History) undoes it in one click. In the atlas the freeze also stops the camera drift. In Universe and 3D Models the play control already is the scene motion, so the HUD shows that one clock. Also in the palette: "Freeze 3D motion". |
| **Languages** (Cosmic History) | Three separate choices. **Screen language**: 24 languages (English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Chinese, Spanish, Arabic, French, Portuguese, Russian, Indonesian, German, Japanese, Korean, Turkish, Vietnamese, Swahili), right-to-left for Arabic and Urdu, script-aware fonts, numbers and units written by `Intl` in that language (Latin digits). **Narration**: Off, English or हिन्दी (whatever the pack records). **Captions**: Off, same as narration, another narrated language (timed across the voice), or any language that has **caption files**: `media/cosmos/captions/<lang>/<NN-id>.vtt` (or `.srt`), one file per chapter, times counted from the start of that chapter's narration. A language with files appears in the caption choices on its own, with no recording needed (for example Japanese captions under English narration). Files win over the timed estimate; the preview voice's own sentence still wins in its language. `python tools/media_pack.py captions` writes them (see `media/README.md`). Example: Japanese screen, Hindi voice, English captions. 23 of the 24 screen languages are machine drafts and say so in the panel; corrections go in `web/packs/i18n/cosmos/<code>.json`, checked by `python tools/i18n_check.py`. The Studio settings (Media section) also have the screen-language list. |
| **Cosmic History settings** (⚙ or the language chip) | A sheet that grows out of the button that opened it: screen language (search, a Suggested list from current, system and most used languages, then all 24), narration, preview voice, music, captions, text size (90–130 %), and "Dim controls while playing". Changes preview live; **Save** keeps them, **Cancel** or Esc restores them, **Reset** (hold) returns to the defaults. While it is open the rest of the panel is inert. |
| **Safe exit** (⏻ in the top bar, `Ctrl+Q`) | Closes the whole app safely. A small confirm (Cancel or Esc keeps it open) explains what happens; **Save & exit** then saves your settings, the current view (workspace, selected body, date, whether Cosmic History was open) and your place in Cosmic History, writes them to disk at once, stops the app's server and closes the window. The launcher console closes with it. If the save fails, nothing stops and the app says so. A browser tab that cannot close itself shows a "closed safely" screen instead. On the next start a **Continue where you left off** chip offers **Restore** (back to that view, and Cosmic History reopens at the saved chapter, "Resumed where you saved", with **Start over**); it is offered once. Also in the command palette. Opening Cosmic History again in the same session continues where it was; the palette's "start over" and the English/Hindi documentary commands always begin from the Big Bang. |
| **Interaction kit** (`web/ui/`) | One SVG icon set instead of emoji; a gliding pill in every segmented control; hold to confirm on destructive buttons; magnetic primary buttons; section tab bars in Settings and the Media panel (scroll spy, compact on scroll, grows into a menu, sideways swipe); skeleton then stagger in the media library; rubber-band scroll edges; blurred icon swaps; elevation by lightness; a frequency-ranked palette. Where each pattern is used: `research/2026-12-19_ui-motion-and-unslop-research.md`. Reduce motion turns all of it off. |
| **Engine status** | The settings sheet shows live health for DE430/SPICE, SGP4, the OpenSpace pack, encyclopedia, sky catalog and Python version. |

### Keyboard

`F1` palette · `Ctrl+,` settings · `?` shortcuts · `1–4` workspaces · `M` moons · `B` cosmic history · `V` missions · `J` journey · `I` instruments · `E` events · `H` panels · `Z` zen ·
`T` cycle theme · `L` cycle labels · `C` snapshot · `N` now · `[` `]` ±1 day · `Home` reset camera · `F` full screen · `Ctrl+K` search (v1.2) ·
`Space` play / pause whatever is in front · `Space` `Space` (twice quickly) stop or start time and 3D motion together ·
`P` media panel · `←` `→` previous / next chapter in Cosmic History · `Ctrl+Q` safe exit

## Portable build (any location, any OS)

```powershell
python tools\fetch_missions.py           # once: spacecraft kernels + Horizons tables (2.8 GB) -> claude\missions\
python tools\fetch_missions.py --models  # once: spacecraft 3D models (0.9 GB) -> claude\missions\models\
python tools\make_portable.py            # -> claude\Antariksha-Studio\ (~16.8 GB: all moon kernels, Milky Way volume, missions)
python tools\make_portable.py --lite     # regular-moon kernels only, no volume, no missions (~4 GB)
python tools\make_portable.py --verify   # re-hash every file against MANIFEST.json (SHA-256)
```

Self-contained: app, engine, v1.2 release data, moon kernels, three.js, Windows cp314 wheels, and launchers for
Windows (`.bat`), macOS (`.command`) and Linux (`.sh`). The launchers find Python 3.10+, install
numpy/sgp4/spiceypy once if missing (otherwise the app runs in Kepler fallback), and work from any folder.
Tested by moving the build outside the workspace: all paths resolved inside it, DE430, SGP4 and the moon kernels were live, and 5,625/5,625 hashes verified.

## Changes vs v1.2 sources (web/)

- `scene.js`: adds `setMoonEphemeris` / `moonEphemerisStatus` (true moon orientation) and hi-res `capture(type, q, scale)`. Also adds `setPixelRatioCap`, `setExposure` and `capture` to the scene API; the pixel-ratio cap reads the Studio preset (default 2, same as before).
- `app.js`: dispatches `antariksha:positions` after each epoch, and exposes `window.__antariksha` (scene, mode, selectObject, epoch get/set, positions, objects, observer, model, announce); the `H` hotkey is ignored while a Studio overlay is open.
- `index.html`: Studio branding text, pre-paint theme script, `studio.css` and `studio.js` includes.
- `scene.js` (round 4): a `studio()` extension surface (THREE, scene, camera, controls, groups, `addFrameHook`, `flyTo`, `setLimits`, mode/catalog getters). `wow.js` builds on this, so the atlas is never forked. Milky Way disc meshes are tagged so the volume can replace them.
- `app.js` (round 4): the bridge adds `getMode`, `getUniverseCatalog` and `loadUniverse`.
- `styles.css` (round 4): accent colour literals are now `color-mix()` over theme tokens.
- New modules: `explorer.js`, `wow.js`, `sonify.js`; engine modules `events.py` and `galaxy.py`.
- Round 5: `scene.js` adds OBJ+MTL/multi-part model loading, label side memory and a density budget (`setLabelDensity`), and exposes `setExtraLabels` on `studio()`. `app.js` groups models in `<optgroup>`s and the bridge adds `getModels`, `loadModel`, `focusUniverse`. `index.html`: window title is now just "Antariksha Studio" (in-app branding unchanged); the pre-paint script uses the v2 defaults. New modules: `cosmos.js`, `missions.js`, `spotlight.js`, `scrubber.js`; engine `missions.py`; `tools/fetch_missions.py`. The Open source / licences panel was removed from the UI (`LICENSE` and `THIRD_PARTY_NOTICES.md` still ship).
- Round 6, media (2026-12-19): **no v1.2 file changed**. New: `transport.js`, `media.js`, `mediahub.js`, `packs/cosmos.json`, `media/`, `tools/media_pack.py`; changed Studio files: `studio.js`, `studio.css`, `cosmos.js`, `wow.js`, `explorer.js`, `studio_server.py`.
- Round 7, languages and interaction (2026-12-19): **no v1.2 file changed**. New: `web/ui/ux.js`, `web/ui/ux.css`, `web/ui/i18n.js`, `web/packs/i18n/cosmos/*.json` (24), `tools/i18n_check.py`, `research/2026-12-19_ui-motion-and-unslop-research.md`. Changed Studio files: `cosmos.js` (rewritten around the three language choices, the settings sheet and Save & exit), `media.js` (caption language separate from narration), `transport.js` (motion store, double-press gesture), `studio.js`, `studio.css`, `mediahub.js`, `studio_server.py` (serves `/ui/`; `/packs/` and `/ui/` are sent `no-cache`), `tools/make_portable.py` (ships `i18n_check.py`).
- Round 8, Safe exit and caption files (2026-12-19): **no v1.2 file changed**. Cosmic History's own Save & exit was removed (`cosmos.js` keeps `savePlace()`, which Safe exit calls; its 24 locale files lost the two keys). `studio.js` adds the top-bar Safe exit (button, confirm, end screen, restore chip, `Ctrl+Q`, palette); `studio.css` styles them; `ux.js` adds a `power` icon; `media.js` reads per-language caption files; `studio_server.py` adds `POST /api/studio/shutdown`; `tools/media_pack.py` adds the `captions` command.
- Full-screen fix (2026-12-19): `app.js` puts the whole page (`document.documentElement`) into full screen instead of `#experience`, and `styles.css` keys the button's icon swap on `:root:fullscreen`. Studio panels are appended to `<body>`, outside `#experience`, so in the old full-screen mode the browser did not draw them.

## API (localhost)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/moons?epoch=&systems=&set=all&elements=1` | planet-centred J2000-ecliptic moon states (km, km/s); `set=all` = all 423 moons, `elements=1` = osculating elements + family |
| GET | `/api/events/eclipses?from=&years=&lat=&lon=&alt=` | solar/lunar eclipses with local circumstances |
| GET | `/api/events/galilean?from=&days=` | Io/Europa/Ganymede/Callisto transits, shadows, occultations, eclipses |
| GET | `/api/milkyway/volume?level=low\|medium\|full` | RGBA8 volume bytes, `X-Volume-Dims` header |
| GET | `/api/events/catalog?fromYear=&toYear=&types=&kinds=&limit=&offset=&lat=&lon=` | the 1850–2150 almanac (paged; `{building:true}` while the one-time build runs) |
| GET | `/api/missions` | missions with downloaded data |
| GET | `/api/missions/trajectory?id=` | `points` [[TDB s past J2000, x, y, z AU]…] heliocentric ecliptic J2000 (or geocentric + `moon` track for Apollo/Artemis) |
| GET | `/api/studio/info` | edition, version, `build` (server-code hash) and `root`, data and media paths, engine capabilities |
| GET/HEAD | `/media/<path>` | files from the media folder, with HTTP Range (seeking); `ANTARIKSHA_MEDIA_DIR` moves the folder |
| GET | `/api/studio/media?dir=` | `{root, dir, exists, files:[{path, bytes}]}` for playable media, captions and pack files |
| GET/POST | `/api/studio/prefs` | UI preferences (JSON object, ≤256 KB) |
| GET/POST | `/api/studio/bookmarks` | saved views (JSON list, ≤200) |
| GET | `/api/studio/captures` | latest 50 snapshots |
| POST | `/api/studio/capture` | `{image: dataURL, label}` → PNG/JPEG in `user/captures/` |
| POST | `/api/studio/open-captures` | open the captures folder |
| POST | `/api/studio/shutdown` | Safe exit: `{"confirm": true}` as `application/json` from the app's own origin; answers, then stops the server |

All write endpoints accept requests from loopback addresses only. Every v1.2 `/api/*` endpoint is unchanged.

## Verified (2026-12-18)

Headless Chrome (SwiftShader WebGL) against the live server: the scene boots with DE430 SPICE;
the settings sheet, theme and label switching, palette search ("jup" → Jupiter), shortcuts
overlay and snapshot save to disk all work, with no console errors.

Round 4 (moons, events, spectacle) was verified in headless Chrome:
- explorer: Jupiter 98 moons, Saturn 272, Uranus 29, true and log scale;
- Events tab: 6-year eclipse list for the observer;
- panchang;
- light sphere;
- volume on/off/edge-on;
- journey with cinematic HUD;
- licence viewer with 5 texts.

No console errors. The portable build serves 423 moons, the volume and events from its own folder.

Round 5, verified in headless Chrome:
- defaults v2 applied (old saved prefs migrate once), window title, Moons/Cosmos tabs;
- missions: Voyager 1 at 38.6 AU on 1989-08-25; Artemis I 381,000 km from Earth on 2022-11-21; Apollo 11 lowest point 100 km above the Moon;
- scrubber drag/zoom/steps/mark jumps; almanac filters and paging;
- spotlight Show me; journey through Milky Way → Local Group → clusters → SDSS, with rapid skipping;
- cosmos eras (CMB map, today = 13.79 Gyr, far future);
- model chooser: Voyager GLB, 5-part MESSENGER OBJ.

No console errors (only three.js's texture-resize notice for the 14k sky map).

Round 6 (media), verified in headless Edge against a server with test media (`ANTARIKSHA_MEDIA_DIR`), **45/45 checks**:
- documentary timeline 607 s, stretched to 611 s by a 30 s recording;
- chapter underlay and per-chapter look; Video and Stars sliders;
- the clock follows the narration at real time even at 2 fps;
- EN and HI captions; Hindi title, era list, facts and axis;
- act music, a sound effect at its cue; Quick pace = 112.8 s;
- Space plays and pauses with focus on an era button without clicking it; Escape closes the popover first;
- Space in the explorer, the time-lapse, the light sphere (HUD shows "paused" at once), the journey and the floating screen (header button follows);
- YouTube is forced to the screen (nocookie, `start=`); sky video blended under the vignette; History background replaces the chapter clips;
- the music bed pauses for the documentary and resumes; no console errors.

Round 7 (languages and interaction), verified in headless Edge against a server with a scratch user folder and test media, **49/49 checks**:
- screen language apart from narration: Japanese screen with English, then Hindi narration and English captions; Japanese facts and year words; Arabic mirrors the header, eras and sheet, and every pill sits under its button;
- the settings sheet: search ("japan" → 日本語), live preview, Cancel and Esc restore, Save keeps, a click on Reset only hints, a hold (mouse or Space) resets; the rest of the panel is inert while it is open;
- Save & exit stores chapter and time; reopening continues; after a reload it resumes; Start over clears the save;
- Space: single press plays; double press stops time and 3D motion; then motion comes back first, then time; a double press with both stopped starts both; the same in the atlas (time-lapse, camera drift, frozen pill); HUD shows both clocks;
- in the Media panel, Space on a focused hold button plays or pauses instead of starting the hold, and Enter still holds;
- Settings tab bar (9 sections) and the 24-language select; palette freeze command and its Frequent group; no console errors.

Round 8 (Safe exit and caption files), same setup, **22/22 checks**, and the round 7 suite again (**49/49**, its Save & exit steps now call the saving function Safe exit uses):
- caption files: the director counts them per language (EN, HI, JA 2 each in the test media); the status line lists them; the caption choices show 日本語 from files alone; Japanese lines from `captions/ja/00-planck.vtt` show under English narration;
- Safe exit sits after the full-screen button; `Ctrl+Q` opens the confirm with Exit focused; Esc closes only the confirm; Cancel keeps the server running;
- the shutdown endpoint refuses `text/plain` (403), a foreign `Origin` (403) and a body without `confirm` (400);
- Save & exit: the end screen shows, `window.close()` is called, the server process ends by itself with code 0 and logs the safe exit; `user/prefs.json` holds the view, the open Cosmic History and its exact place;
- after a restart the chip offers the view once and clears it on disk; Restore reopens Cosmic History at the saved chapter; the next start shows no chip; the palette finds "Safe exit"; no console errors.

Fixed on the way: the end screen's logo was broken because the server stopped before it loaded (now loaded first); the restore chip's 14 s started while the 3D view was still loading (now counts from when it is up).

Bugs the tests caught and fixed: closing Cosmic History hung the page (its close observer rewrote the panel's class on every call, which re-triggered itself); the segmented-control pills stayed in their left-to-right place after a switch to Arabic; Space on a hold button both toggled playback and started the hold.
`python tools/i18n_check.py`: 24 files, 0 errors, 0 warnings.

Server: Range 206, suffix ranges, 416, traversal 404, HEAD. Timeline math: the closed-form Quick pace matches step-by-step
integration within 1e-4 s. Single instance (5/5): a second launch reuses the running copy; next to an older copy or a
foreign program it moves to the next free port instead of sharing the port.

## Research

- `research/2026-12-18_ui-and-free-hosting.md`: free lossless hosting (static site + HF Dataset), UI audit and IA.
- `research/2026-12-18_part2_data-engine-competitors-wow.md`: moon/Milky Way data, engine merge, competitor and licence matrix, wow features.
- `research/2026-12-19_media-platform-plan.md`: the media and integration plan: feature contract, timeline and media services, layers, i18n, packs, recording, a sources/codecs/policy matrix, and phases.
- `research/2026-12-19_ui-motion-and-unslop-research.md`: where each interaction pattern, UX law and animation principle is used, the unslop pass, and the outside tools (unslop, Hallmark, Astryx, 21st.dev Magic MCP) with install commands, not installed.

## Roadmap — next passes

1. **Label LOD (next step).** Per-category toggles (planets / stars / constellations / dwarfs) and magnitude-based priority for star labels.
2. **Scrubber play speeds.** Hook the time-lapse speeds into the scrubber.
3. **Camera bookmarks.** Store and restore the exact orbit-camera pose (needs a scene API `getCamera`/`setCamera`).
4. **Splash.** A richer splash with live engine checks.
5. **Integrations.** Opt-in refresh tools (CelesTrak OMM, DE442, Gaia DR4 sample) staged under `user/`; export of positions as CSV/JSON with provenance.
6. **Missions, more.** Attach the 3D spacecraft models to the trajectory markers; Cassini and Galileo (not on the OpenSpace sync server; would need NAIF downloads).
7. **Packaging.** A self-contained Windows bundle in a new `final/v2.x` folder, only when asked.
8. **Media platform.** Phases 1–5 of `research/2026-12-19_media-platform-plan.md`. Next: a pack schema and `media_pack.py lint`, a generated static allowlist, tests in the repo, and a Hindi voice route.
9. **Languages, next.** Native-speaker review of the 23 machine-drafted screen languages; narration beyond EN/HI (recordings or neural voices) and translated caption files for more languages (the files already work, see `media/README.md`); the Space HUD, the frozen pill and the Media sources popover in the screen language; the same screen-language choice for other panels.
10. **Design tooling.** If wanted: an unslop or Hallmark audit pass, and 21st.dev as a reference gallery (needs your own API key). See the round 7 research note.

Android/iOS work is on hold until confirmed.
