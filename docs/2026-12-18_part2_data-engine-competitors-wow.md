# Antariksha research, part 2: unused data, engine merge, competitors, open source, "wow" features

**Date:** 2026-12-18 · Companion to `2026-12-18_ui-and-free-hosting.md`.
Items marked **SHIPPED** are implemented in `claude/` today; everything else is a proposal.

> **Update, round 4 (same day):**
> - **Shipped:** all 16 satellite kernels (423 moons) with families and elements; the moon system explorer; the eclipse and Galilean event finders; the volumetric Milky Way; the cosmic zoom; the light sphere; the nakshatra ring; panchang; music of the spheres; the open-source panel; and theme tokens.
> - **Still proposals:** shadows on Jupiter's disc in 3D, mission trajectories, HiPS imagery, octree star LOD and the Jantar Mantar UI.

---

## 1. Using the "unused" 12.7 GB: moon kernels and the Milky Way volume

### 1.1 What is actually in the kernels (inspected with NAIF SPICE)

| Kernel | Size | Bodies | Coverage | SPK type |
|---|---|---|---|---|
| `jup365.bsp` | 1.14 GB | Io, Europa, Ganymede, Callisto, Amalthea, Thebe, Adrastea, Metis | 1600–2200 | 2 |
| `jup347.bsp` | 0.92 GB | ~90 irregular Jovian moons (Himalia, Elara, Pasiphae, Sinope, …) | 1800–2200 | 2 |
| `sat441.bsp` | 0.66 GB | Mimas, Enceladus, Tethys, Dione, Rhea, Titan, Hyperion, Iapetus, Phoebe, Helene, Telesto, Calypso, … | 1750–2250 | 2 |
| `sat415.bsp` | 0.62 GB | Janus, Epimetheus, Atlas, Prometheus, Pandora, Pan, … (ring shepherds) | 1950–2050 | 2, 3 |
| `sat454/455.bsp` | 0.56 GB | ~250 small/irregular Saturnian moons | 1750–2150 | 2 |
| `ura111.bsp` | 0.17 GB | Miranda, Ariel, Umbriel, Titania, Oberon | 1900–2099 | 2, 3 |
| `ura184_part-1/2/3.bsp` | 4.5 GB | 13 inner moons (Cordelia, Puck, Mab, …) + irregulars (Caliban, Sycorax, …) | 1900–2100 (part 3: 1600–2400) | 2 |
| `nep097/095/104.bsp` | 2.1 GB | Triton, Nereid, Proteus, Larissa, Naiad, … + irregulars | 1600–2400 | 2 |
| `nep101xl-802.bsp` | 0.77 GB | Nereid only, 13 001 BC – AD 17 000 | — | 2 |
| `mar097.bsp` | 0.47 GB | Phobos, Deimos | 1900–2099 | 2, 3 |
| `plu043.bsp` | 0.07 GB | Charon, Nix, Hydra, Kerberos, Styx | 1900–2099 | 3 |
| `NavPE_de433_*`, `NavSE_plu047_*` | 8 MB | New Horizons navigation ephemerides (short spans) | 1990–2021 | 2, 3 |
| `MilkyWayRGBAVolume1024x1024x128.raw` | 512 MB | Volumetric Milky Way (RGBA8 voxels) | — | — |

In total there are **~400 real moons** with JPL-quality ephemerides.

### 1.2 Second engine or merged? **Merged** (SHIPPED)

One engine, one SPICE runtime, one lock. `claude/engine/moons.py` is a module of the same engine:

- It loads a system's kernel lazily, the first time that system is requested.
- **Priority guard:** satellite kernels also contain Sun/Earth segments, and SPICE lets the most recently loaded kernel win. So DE430 is unloaded and reloaded after every satellite kernel. Tested: DE430 planet positions are bit-identical before and after loading the moon kernels.
- `GET /api/moons?epoch=…&systems=jupiter,saturn` returns planet-centred J2000-ecliptic position and velocity in km and km/s. Live now: **34 moons in 6 systems**, of which the 20 the scene renders are placed for real.
- **Scene:** each moon's direction *and* its true orbital plane (from r×v) are applied. Display orbit radii stay enlarged for visibility. Toggle: Studio → Rendering → "True moon positions".
- Kernels are pre-warmed in a background thread at server start (a cold first load of a 1 GB kernel took several seconds; warm queries take 5–10 ms).

Why not a second program: two processes would duplicate the 3,500-file data loader, fight over the SPICE kernel pool (it is global per process) and need IPC for every frame. A module costs nothing extra.

### 1.3 Next steps for the moon data

1. **Moon labels and inspector cards** for all 34 (then ~400) moons, with real distance, speed, period, and "next transit/occultation of Jupiter".
2. **Galilean events.** Compute shadow transits, eclipses and occultations of Io, Europa, Ganymede and Callisto from these vectors plus the Sun direction. These are classic backyard-telescope events, and few web apps get them right.
3. **True-scale toggle.** Switch from enlarged to real orbit radii per system, so the Jovian system becomes a correct miniature solar system.
4. **Irregular-moon swarms** (`jup347`, `sat454/455`, `ura184` part 3, `nep104`), drawn as an instanced point cloud of retrograde, inclined orbits. Visually striking and scientifically honest.
5. **Web version.** The JS SPK reader handles Type 2 only; add Type 3 (Chebyshev position + velocity, a small extension) for `mar097`, `ura111` and `plu043`. On the HF Dataset the 1 GB kernels are fine, because range reads fetch only the few kB needed per epoch.

### 1.4 Milky Way volume, a "wow" feature (proposal)

- **OpenSpace's asset** (`scene/milkyway/milkyway/volume.asset`) gives the volume as 1024×1024×128 RGBA, size 1.2e21 × 1.2e21 × 0.15e21 m (~39 × 39 × 4.9 kpc), centred 8 kpc from the Sun along galactic +x. It is rendered by ray-marching emission and absorption (`StepSize 0.01`, `EmissionMultiply 250`, `AbsorptionMultiply 200`), with `Downscale 0.4`.
- **Three.js port:**
  - load the `.raw` file into a `Data3DTexture` (WebGL2 supports 3D textures);
  - draw a box with a ray-marching `ShaderMaterial`, porting the MIT-licensed `galaxyraycast.glsl` with attribution;
  - blend it with the existing `MilkyWayPoints.off` star cloud.
- **Two quality levels:**
  - **0.4× (OpenSpace's default):** 410×410×51 voxels, ~34 MB of GPU memory, fine for laptops.
  - **Full:** 1024×1024×128, 512 MB, an opt-in "Ultra" setting for GPUs with ≥4 GB.
  - The source file is kept byte-identical either way; downscaling happens at load time.
- **Payoff:** flying out of the Solar System reveals a glowing, dust-laned spiral with the Sun's position marked. This is the single most "eye-catching" upgrade available from data already on disk.

### 1.5 Mission data available on request

The OpenSpace install contains asset definitions for ~30 missions (Voyager, Pioneer, New Horizons, Juno, Cassini-era, Rosetta, Dawn, OSIRIS-REx, BepiColombo, JUICE, Perseverance, Apollo, Artemis, Parker/SOHO/SDO/STEREO/Solar Orbiter). Their kernels are **not downloaded**. OpenSpace's sync system fetches them by identifier and version. Adding Voyager 1/2 and New Horizons trajectories would give "Grand Tour" fly-alongs. This needs a one-time download, which is your call.

---

## 2. Competitor landscape: what to learn and what to beat

| Product | Licence | Learn from it | Antariksha's edge |
|---|---|---|---|
| **OpenSpace** | **MIT** (verified locally: `LICENSE.md`) | Profiles, focus/anchor navigation, delta-time stepping, session recording and playback, dome/planetarium output, globe browsing | Runs in a browser, installs in one click, ships an encyclopedia, Indian observatory sites |
| NASA Eyes on the Solar System | Proprietary | Time bar always visible; **share/embed links**; mission storytelling | Deep-sky catalogs, satellite swarms, offline use |
| Celestia | GPL-2.0 (reported) | Add-on ecosystem (SSC/STC catalogs), "Go to" with travel time | Modern UI, live SGP4, web |
| Gaia Sky | MPL-2.0 (reported) | Billions of stars via an octree LOD, VR, cinematic camera | Planets, moons and satellites in one app |
| Stellarium / Stellarium Web | GPL-2.0+ / **AGPL-3.0** (web engine) | Magnitude-limited labels, sky cultures, telescope control, ground view with atmosphere | 3D fly-through plus ephemerides |
| SpaceEngine | Proprietary | Cinematic visuals, procedural galaxies | Real data only, free, open |
| Solar System Scope | Proprietary | Very polished, simple onboarding | Scientific depth |
| Stuff in Space / KeepTrack / satellitemap.space | KeepTrack is AGPL (reported); others vary | Live TLE swarms, pass predictions, search by NORAD ID | Satellites *inside* a full-universe app |
| Sky Map (stardroid) / SkySafari / Star Walk | Sky Map v1 Apache-2.0, **v2 GPL-3.0, branding reserved**; others proprietary | Phone-sensor AR pointing, night mode | Desktop 3D + encyclopedia |
| WorldWide Telescope | Open source (licence to confirm per repo) | Huge HiPS/TOAST imagery, guided tours | Planets + satellites + ephemerides |

### 2.1 Open-source reuse rules for an MIT project like Antariksha

- **Can copy code (keep the licence notice):** OpenSpace (MIT), Three.js (MIT), astronomy-engine (MIT; computes eclipses, transits, lunar phases, rise/set, equinoxes), satellite.js (MIT), spiceypy (MIT), Sky Map **v1** (Apache-2.0 with NOTICE).
- **Ideas only, re-implement from scratch:** GPL/AGPL projects (Celestia, Stellarium, Stellarium Web Engine, Aladin Lite GPL-3, Sky Map **v2**, KeepTrack). Copying their code would force Antariksha to become GPL/AGPL.
  - ⚠️ The local `sample/com.google.android.stardroid_1794` APK is probably the GPL-3 v2 build with reserved branding. Don't copy its database, shaders or images into Antariksha. Use it only as a UX reference.
- **MPL-2.0 (Gaia Sky):** file-level copyleft. Copied files stay MPL; prefer re-implementing.

### 2.2 Features worth adopting (licence-safe route for each)

1. **Session recording and cinematic tours** (OpenSpace, MIT, so the approach and code can be ported): record camera, time and toggles as keyframes; play them back; export 4K video.
2. **Eclipse, transit and conjunction finder:** astronomy-engine (MIT) in JS/Python. Show the "next solar eclipse visible from Hanle" with a shadow-path map.
3. **Pass predictor for satellites:** existing SGP4 plus observer location gives "ISS visible tonight from Pune at 19:42, max 68°".
4. **Sky-culture overlays:** re-implement the idea with Indian *nakshatra* (27 lunar mansions) and *rashi* boundaries from public sources. This is unique branding no competitor ships well.
5. **HiPS survey imagery** (WWT/Aladin idea; data from CDS HiPS, licence per survey). An optional online layer; offline stays the default.
6. **Octree star LOD** (Gaia Sky idea, re-implemented) to scale towards Gaia DR4 samples.

---

## 3. "Wow factor" and unique representation (proposals, ranked by impact ÷ effort)

1. **Volumetric Milky Way** (§1.4): data on disk; the shader logic is MIT and portable.
2. **"Cosmic Zoom" scale journey:** one continuous camera move from the Pune skyline → Earth orbit (ISS) → Solar System → Oort cloud → Milky Way volume → SDSS galaxy web, with a live log-scale ruler ("1 light-year ↔ 63,241 AU"). Every layer already exists in Antariksha; this ties them into one story.
3. **Light-travel sphere:** an expanding shell from the Sun or Earth at true light speed (accelerated by the time rate). It shows how long light takes to reach each planet, using the Instruments distance maths.
4. **Galilean moon theatre:** true moon positions (shipped) plus shadows on Jupiter's disc during transits.
5. **Jantar Mantar instruments as UI** (brand signature): Samrat Yantra transit curve in the inspector, Nadivalaya time dial, Jai Prakash reticle, Rama Yantra alt-az readout. These are real Indian astronomical instruments, so the branding is authentic, educational and distinctive.
6. **"Your sky tonight" card** for the 23 built-in sites (13 Indian observatories): planets up, Moon phase, ISS passes, next meteor shower. Shareable as an image.
7. **Sonification:** the OpenSpace pack includes a sonification example (`Greetings_from_Earth`). Map orbital periods to tones, the "music of the spheres", as an optional mode.
8. **Planet line-up and size-comparison cinematic** (Instruments → Worlds, rendered in 3D).

---

## 4. Speed, help and quality (item 10): shipped today vs next

**Shipped**
- **Auto quality:** starts at full 2× resolution and steps down only if the frame rate stays below 28 fps; steps back up when there is headroom. No permanent quality loss.
- **SPICE pre-warm** at launch.
- **Instruments panel:** 5 tools, Copy and CSV export with provenance header (epoch, ephemeris, frame).
- **Exports:** positions CSV, positions + moons JSON, view JSON; **hi-res snapshots** 1×/2×/4× with labels and watermark.
- **Guided tour:** 8 steps, first run plus F2; palette search across everything (F1); shortcuts (?).
- **Credits:** creator card in Settings and About; data attributions.

**Next**
- Label LOD/declutter (spec in the part-1 report).
- Timeline dock.
- Undo/redo for view changes.
- Import of view JSON (round-trip).
- In-app "Learn" cards linked from the inspector.
- Keyboard-only flight mode (WASD).
- Offline PWA cache for the web edition.

---

## Sources
- Licence search summary: https://github.com/cosinekitty/astronomy (MIT) · https://aladin.cds.unistra.fr/ (GPL-3) · https://github.com/sky-map-team/stardroid (v1 Apache-2.0, v2 GPL-3.0) · https://f-droid.org/en/packages/com.google.android.stardroid/ · Celestia/Gaia Sky/Stellarium listings via https://alternativeto.net/software/celestia/?license=opensource and https://stack.liuhuo.org/en/discover/stellarium-web (secondary; confirm in each repo before reuse)
- OpenSpace licence: local `D:\Project\OpenSpace-0.22.1\LICENSE.md` (MIT). Volume asset: `data/assets/scene/milkyway/milkyway/volume.asset` and `examples/renderable/renderablegalaxy/galaxy_shader.asset`.
- Kernel contents: inspected locally with spiceypy `spkobj` / `spkcov` / DAF summaries (2026-12-18).
