# Antariksha: UI research and free lossless hosting (research only, no code changed)

**Date:** 2026-12-18 · **Scope:** (1) how to host the full program free on a website, with no loss of data, detail or features; (2) deeper UI research for the Studio edition.
**Status:** a recommendation only. Nothing in `claude/web`, the engine, `final/` or `mobile/` was modified for this report.

---

## 1. Bottom line

1. **Free, always-on, lossless hosting is possible, but not with the Python server.** Every free *compute* host in 2026 either sleeps, has 512 MB RAM and a few GB of bandwidth, has started charging, or needs a card. The working free route is a **static website** that runs the astronomy engine **in the browser**, plus a **free data CDN** for the 1.25 GB of assets.
2. **Most of that engine already exists.** The Android build has a pure-JS DE430 SPICE reader, Kepler and rise/set solver, SGP4 and v2-cards store (`mobile/src/engine/`), plus `api_shim.js`. Its parity tests against Python are < 1e-8 AU for DE430 and < 1e-9 AU for Kepler. The shim covers **11 of the 14** server API routes. The missing 3 (`/api/openspace/constellations`, `/universe` and `/universe-names`) live in Android Java and need a JS (Web Worker) port.
3. **The data is 1.25 GB, not 14 GB.** The runtime set (`final/v1.2/data`) is **1,247 MB in 3,508 files**. About 11 GB of the local 14 GB OpenSpace pack is planetary-moon SPICE kernels (`ura184`, `nep095`, `jup365`, `sat441`, …) and volume data that the app never reads; the server only loads `de430.bsp` and `naif0012.tls`. "Lossless" therefore means serving those 3,508 files byte-identical, with SHA-256 verification.
4. **Recommended stack (US$0):** **Hugging Face public Dataset** for the data, and **Cloudflare (Workers static assets / Pages)** or a **Hugging Face Static Space** for the app. I tested this today: HF file URLs pass a browser CORS preflight with `Range` and return `206 Partial Content` with `access-control-allow-origin: *` after the CDN redirect. That is exactly what the DE430 byte-range reader and streaming catalogs need.
5. **The existing `HOSTING.md` and `hf-space/` plan is out of date.** New Docker Spaces now need HF PRO ($9/mo). Oracle halved its free Arm allowance in June 2026. Render's free bandwidth and Koyeb's card-free plan have both changed. See §3.

---

## 2. What "lossless, all detail, all features" means here

| Item | Size | Notes |
|---|---|---|
| App code (`index.html`, `app.js`, `scene.js`, `styles.css`, Studio layer, three.js vendor) | ~3 MB + three.js | Fits any static host |
| v2 encyclopedia (354 cards, NASA/IAU media, `sky_catalog.json`) | 26 MB | Fits any static host |
| OpenSpace curated runtime set | 1,212 MB | 3,345 files |
| **Total runtime data** | **1,247 MB / 3,508 files** | measured from `final/v1.2/data` |
| Files > 25 MiB (too big for Cloudflare static assets) | 10 files | `sdss.speck` 277 MB, `MilkyWayPoints.off` 202, `tiangong.glb` 132, `de430.bsp` 114, `jupiter_juno_cassini.png` 99, `qso.speck` 64, `mars.png` 35, Triton mosaic 31, `stars.speck` 29, a 25 MB `.wav` example |
| Files > 100 MB (too big for GitHub) | 4 files | `sdss`, `MilkyWayPoints`, `tiangong`, `de430` |
| SPECK/OFF/label point catalogs | 627 MB | all 34 Digital Universe catalogs, incl. 2,862,767 SDSS galaxies |
| Unused local kernels/volumes | ~12.7 GB | **do not host**; not referenced by the engine |

**Feature parity checklist** (every item has to work online for the site to count as lossless):

- Solar System: DE430 SPICE positions 1850–2150 with Kepler fallback, orbits, trajectories, rise/transit/set, 21 bodies plus moons/belts/Oort/zodiac, high-detail maps.
- Wider Universe: all 34 catalogs, including full SDSS, quasars, Milky Way 3D points, Tully cut-outs, constellations (boundaries, stick figures, 85 artwork plates), name search.
- Earth Orbit: SGP4 on all feeds (~12k objects), orbits, ISS `.fbx` and Tiangong `.glb` models.
- 3D Models gallery; encyclopedia cards; 3,188 J2000 stars; 23 observer sites plus browser geolocation.
- Recording (WebM works in browsers), Studio features (themes, palette, views, snapshot download instead of save-to-disk).

---

## 3. Free hosting landscape, verified December 2026

| Host | Free offer now | Fit for Antariksha | Verdict |
|---|---|---|---|
| **Hugging Face Dataset (public)** | Public storage free (best-effort; staff and docs describe no hard per-repo limit for public repos, with recommended chunking); Xet/CDN delivery | **Tested 2026-12-18:** CORS preflight `200`, `Access-Control-Allow-Headers: range`, CDN `206` with `content-range` and `access-control-allow-origin: *` | ✅ **Data host** |
| **Hugging Face Static Space** | "Static Spaces are free for everyone"; optional `app_build_command` build step | Serves the web app; no Python | ✅ App host (option) |
| Hugging Face Docker/Gradio Space | **Creating one now requires PRO ($9/mo)** (free accounts keep 2 ZeroGPU Gradio Spaces only); 2 vCPU / 16 GB / 50 GB non-persistent disk; sleeps after 48 h idle | Would run Python unchanged | ❌ Not free any more; existing `hf-space/` plan is blocked |
| **Cloudflare Workers static assets / Pages** | Static asset requests **free and unlimited**; **25 MiB per file**; 20,000 files per version on Free | App fits easily; the 10 big data files do not | ✅ **App host** (best CDN) |
| Cloudflare R2 | 10 GB-month storage, 1M Class A and 10M Class B ops, **free egress** | 1.25 GB fits, but `r2.dev` is "rate-limited and should only be used for development"; production needs a custom domain (~US$10/yr) | ⚠️ Near-free; good paid-domain upgrade |
| GitHub Pages | 1 GB site, soft 100 GB/month bandwidth, 100 MB/file | App only; data too large | ⚠️ App host only |
| GitHub Releases | 2 GiB/asset | Browser `fetch` blocked: redirect to an S3 host without CORS | ❌ Not for in-browser data |
| Oracle Cloud Always Free | **Ampere A1 cut to 2 OCPU / 12 GB (15 June 2026)**; 200 GB block storage; idle reclaim if 95th-percentile CPU, network *and* memory < 20% for 7 days; card and identity check | Runs the Python Studio unchanged, 24/7 | ⚠️ Free but fragile (capacity, reclaim, card); best "real server" option |
| Render free | 512 MB, sleeps after 15 min (≈1 min wake), 750 h/month; **bandwidth reportedly cut to 5 GB/month in April 2026** | One SDSS load is 277 MB | ❌ Lite mode only |
| Koyeb free | 1 instance, 512 MB, 0.1 vCPU, 2 GB SSD, scales to zero after 1 h; reports of a card hold since the Mistral acquisition | Too small | ❌ |
| Cloudflare Quick Tunnel from your PC | Free | Full Python Studio, but only while the PC is on | ✅ For demos only |

---

## 4. Recommended architecture: "Antariksha Web" (static, US$0, lossless)

```text
 Browser ──► app (Cloudflare Workers static assets  or  HF Static Space)
   │          index.html · app.js · scene.js · studio.* · three.js · engine/*.js (Web Workers)
   │
   └─fetch/Range──► HF Dataset  <user>/antariksha-data   (byte-identical copy of final/v1.2/data)
                      de430.bsp (range reads) · *.speck/*.off (streamed) · textures · glb/fbx · v2_cards
                      MANIFEST.json  (path, bytes, sha256, source, licence)
```

**One web codebase, two backends.** Add a small "backend adapter" in the web layer:
- **Desktop (Studio):** `fetch('/api/...')` goes to the local Python engine, as it does today.
- **Web:** the same calls go to the in-browser engine (the `api_shim.js` pattern from mobile), with `DATA_BASE_URL` pointing at the HF Dataset.

Python stays the reference engine. The CI parity tests (`mobile/tests/engine.test.js` against `server.py`) keep both engines honest.

**Work needed, in order (estimates assume one focused developer):**

1. **Data mirror (½ day).** Upload `final/v1.2/data` unchanged to a public HF Dataset with `huggingface-cli upload` (Xet handles the large files). Publish a `MANIFEST.json` with SHA-256 for every file. Verify by re-downloading and hashing.
2. **Engine port of the 3 missing routes (2–4 days).** Port `constellations`, `universe` and `universe-names` from `AntarikshaAssetEngine.java` to JS **Web Workers**. Stream `.speck` with `fetch().body` and a line parser into typed arrays (no per-row objects), which follows the roadmap's "chunked typed arrays" advice. Keep 2.86M SDSS points as `Float32Array` (positions, ~34 MB) and load them on demand.
3. **Loading UX for 1.25 GB (1–2 days).** Load lazily per workspace (Solar first, about 150 MB), show progress bars with byte counts, and add a **Service Worker + Cache Storage** so repeat visits and offline use don't re-download. Add an "Offline pack" button that pre-caches everything, if storage quota allows.
4. **Satellite freshness (½ day).** A scheduled **GitHub Action** fetches CelesTrak OMM daily and commits it to the dataset, so the site never needs a server. The UI shows element epoch age, as roadmap item P0 requires.
5. **Deep links (1 day).** Encode mode, object, epoch, camera and theme in the URL hash. This is essential for a public site: shareable views, and the basis of the Studio "saved views".
6. **Fonts.** The current stack (`Bahnschrift`, `Segoe UI Variable`, `Cascadia Mono`) exists only on Windows, so Mac, Linux and phone visitors would see generic fallbacks. Self-host OFL-licensed web fonts (e.g. a variable grotesk plus a mono) as WOFF2 to keep the brand identical everywhere.

**Constraints to plan around:**
- **Licensing:** a public mirror *redistributes* the data. NASA/JPL kernels and imagery are public domain, and the v2 cards have a licence manifest. The AMNH Digital Universe/OpenSpace catalogs and models carry their own attribution terms, so review `data/openspace-0.22.1/attribution/` and ship it with the dataset and an in-app "Credits" panel before going public.
- **HF rate limits:** responses carry `RateLimit` headers. Design for a few large requests per session, not thousands of small ones (bundle the ~2,900 small textures/sprites into a few archives or a tile pack, keeping the originals in the dataset).
- **Browser memory:** full SDSS plus Milky Way points plus textures can exceed 2 GB on low-end devices. Add a quality-based point budget (the Studio presets) and an explicit "load all 2.86M" toggle.
- **Mobile Safari** has stricter memory and Cache Storage quotas. Test there.

**Fallbacks:** (a) Oracle Always Free VM with Docker + Caddy HTTPS, running `studio_server.py` unchanged (free, full, but card/idle/capacity risks). (b) Cloudflare R2 + a ~US$10/yr domain if HF changes its policy. (c) Quick Tunnel for live demos from your PC.

---

## 5. UI research

### 5.1 Benchmarks and what to borrow

| Reference | Pattern worth borrowing |
|---|---|
| **NASA Eyes on the Solar System** | Time is first-class: fast-forward/rewind across a bounded range, with the controls always visible but minimisable. **Share/Embed** links that encode the view and toggles. Controls line the screen edges, leaving the centre for the scene. |
| **Google Sky Map (stardroid, analysed locally)** | FOV-dependent magnitude limit for labels, AABB overlap resolution, a **200 ms fade** envelope, 36 dp visuals inside 48 dp hit boxes, rail captions that fade out after 3 interactions. |
| **Stellarium** | Labels gated by magnitude and zoom; per-category label toggles (stars / planets / DSOs / constellations / meteor showers); sky-culture choice. |
| **Google Earth (your saved `sample/Google Earth.html`)** | Minimal left rail (Search · Projects · Layers · Voyager stories), a large unobstructed canvas, bottom-right navigation cluster (compass, 2D/3D, zoom, "my location"), and guided "Voyager" story tours. |
| **OpenSpace (your reference)** | Profiles, focus/anchor navigation, a time panel with delta-time steps, and a session-recording/playback concept. |

### 5.2 Audit of the current Studio build (from the 2026-12-18 screenshots)

1. **Label overload.** Solar view shows ~45 labels at once (21 bodies, ~20 named stars, constellation names). Rigid 2-line boxes (~105×36 px) appear even when a body is < 1 px wide, and constellation boundaries cross the planetary disc. *This is the single biggest visual problem.*
2. **Control density.** A 9-control top bar plus 7 edge orbs plus a timeline pill compete for attention. There are three parallel entry points (orbs, top pills, palette) without a clear hierarchy.
3. **Theme coverage.** Studio themes re-tint Studio surfaces and labels, but ~300 hard-coded violet values in `styles.css` keep the orbs and tabs purple.
4. **Time is hidden.** The epoch sits in a small bottom pill, and stepping requires opening a panel. For an ephemeris app, time should be as visible as in NASA Eyes.
5. **Typography is Windows-only** (see §4, item 6).
6. **Performance:** `backdrop-filter: blur(8px)` on every moving label (45+ blur layers per frame). The Studio "Minimal" style already avoids it; it should become the default for unselected labels.

### 5.3 Recommended desktop information architecture

```text
┌ top: brand · [Solar | Universe | Orbit | Models] · search/command (Ctrl+K / F1) · status · settings ┐
│ left rail (icons + labels):  Explore · Layers · Saved views · Tours                                  │
│                                                                                       right drawer: │
│                         3D canvas (unobstructed centre)                               Inspector    │
│                                                                                       (on select)  │
│ bottom: ◀◀ ◀ ▶ ▶▶  [====== time scrubber with year ticks ======]  speed ×1 ×60 ×3600 · NOW · date │
└ bottom-right: compass/orientation · zoom ± · reset · frame selected ──────────────────────────────────┘
```

- **One primary entry per job:** search, commands and object lookup merge into one bar (Ctrl+K opens the same palette, with an "Objects" scope). The edge orbs become a 4-item left rail.
- **The time scrubber gets its own dock:** a logarithmic speed ladder; drag to scrub; DE430 range 1850–2150 shaded; outside that range it switches visibly to the Kepler model (1800–2050), so the active model is always stated near the time it qualifies (roadmap principle "make state explicit").
- **Inspector peek → full card:** selecting an object first opens a compact peek (distance, magnitude, rise/set), then expands to the full v2 card, following the mobile "Samrat transit curve" design so desktop and mobile share one mental model.

### 5.4 Label system specification (desktop numbers, from the prior LOD research)

- **Three tiers, driven by apparent radius `pxR`:**
  - **borderless halo text** when unselected and `pxR < 2 px`;
  - **compact one-line pill** when `2 ≤ pxR < 16.5 px`;
  - **full card** when selected, hovered, or `pxR ≥ 16.5 px`.
  Blur is used only on selected or hovered labels (≤ 2 at a time).
- **Budget:** hard cap of **32 labels on desktop** (20 on tablet, 12 on phone), allocated by priority: selected > Sun/planets > bright named stars > dwarf planets > constellations.
- **Magnitude limit** rises with zoom: `m_lim = m_base + 1.45·log2(clamp(43/fov,1,8)) + 0.45·log10(clamp(96.66/d_cam,1,20))`, with a 0.5 mag fade band.
- **Overlap:** greedy AABB placement in priority order, with ±5 px / ±6 px padding. Losers fade out over 200 ms instead of popping.
- **Hit targets:** at least 44×44 px invisible `::before` hit boxes; the visual box stays tight.
- **Category toggles** (Stellarium-style): Planets · Moons · Dwarf/minor · Stars · Constellations · Showers · Satellites.

### 5.5 Brand system

- **Identity:** "Antariksha" (Sanskrit for *space*) combined with the precision of Indian observatory instruments. Use the Jantar Mantar instrument names from the earlier research as *named features*: **Samrat** (transit/rise–set curve in the inspector), **Nadivalaya** (time scrubber), **Jai Prakash** (search reticle and off-screen target chevron). This is distinctive and not borrowed from any existing app.
- **Tokens:** replace hard-coded colours with ~24 semantic tokens (`--surface-1..3`, `--ink-1..3`, `--accent`, `--accent-2`, `--focus`, `--danger`, `--orbit-line`, `--constellation-line`, `--label-bg`, …). Themes then only re-map tokens, and the scene's line and label colours follow the theme too.
- **Typography:** one self-hosted variable display/text family plus one mono for numerics (tabular figures for coordinates and time).
- **Motion:** 160–320 ms ease-out for UI; 200 ms label fades; respect `prefers-reduced-motion` (Studio already has a toggle).

### 5.6 Rendering outlook

- **WebGPU** now ships in Chrome/Edge 144, Firefox 141 (Windows; macOS Arm from 145) and Safari 26. Three.js's `WebGPURenderer` (r171+) falls back to WebGL2 automatically.
- **But** Antariksha uses custom `ShaderMaterial`s (stars, universe and satellite point clouds), which would need rewriting in TSL. **Recommendation:** stay on WebGL2 for now. Revisit WebGPU only for the million-point catalogs, where compute-based culling and LOD would pay off.

---

## 6. Proposed phases (each needs your go-ahead; nothing started)

| Phase | Deliverable | Hosting impact |
|---|---|---|
| H1 | HF Dataset mirror of `final/v1.2/data` + SHA-256 manifest + licence/attribution review | Data online, lossless, verifiable |
| H2 | Backend adapter + JS Web Worker port of the 3 missing routes (reuse `mobile/src/engine`) + parity tests | Full features without a server |
| H3 | Static deploy (Cloudflare or HF Static Space) + Service Worker cache + deep links + CelesTrak cron | Public, free, shareable |
| U1 | Colour token refactor + self-hosted fonts | Themes cover the whole UI on every OS |
| U2 | Label LOD/declutter (§5.4) + category toggles | Biggest visual gain |
| U3 | Time dock ("Nadivalaya") + inspector peek ("Samrat") + Google-Earth-style nav cluster | Clearer controls |
| U4 | Guided tours (Voyager-style) + onboarding | Branding and storytelling |

**Order:** U1 → U2 → H1 → H2 → H3 → U3 → U4. The UI fixes come first because they benefit desktop and web alike, and H1 can run in parallel at any time.

---

## Sources

- Hugging Face, Spaces overview (paid plan for Docker/Gradio; static free; 16 GB/2 CPU/50 GB): https://huggingface.co/docs/hub/en/spaces-overview
- Hugging Face, Static HTML Spaces: https://huggingface.co/docs/hub/en/spaces-sdks-static
- Hugging Face, Storage limits: https://huggingface.co/docs/hub/en/storage-limits · staff note on public storage: https://huggingface.co/posts/julien-c/388331843225875 · hub-docs PR #2926: https://github.com/huggingface/hub-docs/pull/2926
- HF CORS/Range issue history (Jan 2026; behaviour re-tested by us 2026-12-18): https://discuss.huggingface.co/t/cors-support-for-http-range-requests-on-dataset-files/172172 · https://github.com/huggingface/datasets/issues/7931
- Cloudflare Workers limits (25 MiB/file, 20k files Free): https://developers.cloudflare.com/workers/platform/limits/ · static assets billing ("free and unlimited"): https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/ · public buckets (r2.dev rate-limited): https://developers.cloudflare.com/r2/buckets/public-buckets/
- GitHub Pages limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits · Releases CORS: https://github.com/orgs/community/discussions/45446
- Oracle Always Free: https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm · 2026 cut: https://www.infoq.com/news/2026/07/oracle-cloud-free-tier-limits/
- Render free: https://render.com/docs/free · bandwidth change report: https://jwatte.com/blog/render-com-platform-review/ · Koyeb pricing: https://www.koyeb.com/docs/faqs/pricing
- WebGPU support: https://web.dev/blog/webgpu-supported-major-browsers
- NASA Eyes: https://science.nasa.gov/eyes/ · June 2026 release notes: https://science.nasa.gov/blogs/eyes/2026/07/01/nasas-eyes-software-june-release-notes/
- Stellarium guide: https://stellarium.org/guide/
- Local: `mobile/docs/android_ui_ux_research_log.md` (4-agent UI/LOD audit); `C:\Users\Lenovo\.gemini\antigravity\brain\ff1158d5-…\stardroid_reference_analysis.md`; `final/v1.2/PACKAGE_MANIFEST.json`; `RESEARCH_AND_ROADMAP.md`.
