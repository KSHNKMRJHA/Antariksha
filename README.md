<div align="center">
  <img src="brand-icon-192.png" alt="Antariksha Emblem" width="112" height="112" />

  <h1>ANTARIKSHA</h1>
  <p><strong>An offline-first 3D cosmic observatory uniting Solar System ephemerides, 34 deep-universe catalogs, real-time SGP4 satellites, J2000 bright stars, and a 354-card NASA/IAU encyclopedia — on Desktop Web and native Android.</strong></p>
  <p>8 Planets + Moon · 9 Dwarf &amp; Minor Worlds · 3,188 J2000 Stars · 89 Constellations · 354 Encyclopedia Cards · 2.86M SDSS Galaxies · SGP4 Satellites</p>

  <p>
    <a href="https://github.com/KSHNKMRJHA/Antariksha/actions/workflows/quality.yml"><img src="https://github.com/KSHNKMRJHA/Antariksha/actions/workflows/quality.yml/badge.svg?style=for-the-badge" alt="CI" /></a>
    <a href="https://github.com/KSHNKMRJHA/Antariksha/releases"><img src="https://img.shields.io/badge/release-v1.2.0-7c5cff?style=for-the-badge" alt="Version 1.2.0" /></a>
    <a href="https://github.com/KSHNKMRJHA/Antariksha/releases"><img src="https://img.shields.io/badge/Android-APK%20%7C%20Play%20AAB-3ddc84?style=for-the-badge&logo=android&logoColor=white" alt="Android APK and AAB" /></a>
    <img src="https://img.shields.io/badge/Three.js-0.172.0%20WebGL2-0a0e1f?style=for-the-badge&logo=threedotjs" alt="Three.js WebGL2" />
    <img src="https://img.shields.io/badge/Capacitor-9.2-119eff?style=for-the-badge&logo=capacitor" alt="Capacitor Android" />
    <img src="https://img.shields.io/badge/SPICE-DE430%20%2B%20SGP4-f0b45a?style=for-the-badge" alt="DE430 SPICE and SGP4" />
    <img src="https://img.shields.io/badge/Offline-100%25-10b981?style=for-the-badge" alt="100% Offline" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p><strong>Created &amp; maintained by <a href="https://www.linkedin.com/in/kshnkmrjha/">Kishan J.</a> (<a href="https://github.com/KSHNKMRJHA">@KSHNKMRJHA</a>)</strong> · Built with Open-Source Science &amp; AI</p>
</div>

---

## Highlights

- **Cross-Platform Offline Observatory:** Run the packaged desktop build ([`final/v1.2/`](final/v1.2/)) or a local Python + WebGL2 observatory on desktop browsers **or** install the standalone Android app (`mobile/`, Capacitor `9.2` + Play Asset Delivery) with **zero runtime internet requirement**.
- **True Astrometry in Python & Pure JavaScript:**
  - **JPL DE430 SPICE** (`1850–2150`) via NAIF `de430.bsp` binary byte-range reads (`spiceypy` on desktop, custom pure-JS Type-2 Chebyshev reader [`spk_de430.js`](mobile/src/engine/spk_de430.js) streamed over `/api/openspace/asset-range` on Android) with automatic **Keplerian (`1800–2050`)** fallback.
  - **SGP4 Earth Satellites (`satellite.js` v7 / Python `sgp4`)** propagating live `12,000+` TLE/OMM orbital tracks, speed telemetry, and nadir views alongside 100% opaque 3D **ISS (`.fbx`)** and **Tiangong (`.glb`)** spacecraft models.
- **Native Streaming Engine for Multi-Million-Point Catalogs (`AntarikshaAssetEngine.java`):** Zero-allocation Java `.speck` / `.off` / `.label` parser inside Android WebView serving all `34` AMNH Digital Universe catalogs (including `2,862,767` Sloan Digital Sky Survey points and `118k+` stars) directly offline.
- **Copyright-Clean 354-Card Encyclopedia:** Bundled NASA/JPL/STScI public-domain imagery, `89` IAU Delporte SVG constellation charts, `3,188` J2000 bright stars, and machine-verifiable license attribution ([`MEDIA_LICENSE_MANIFEST.json`](data/v2_cards/MEDIA_LICENSE_MANIFEST.json)).
- **Localized Observation Sites:** `23` built-in coordinates including `13` Indian observatories & cities (*Hanle IAO*, *ARIES Nainital*, *Kavalur VBO*, *IUCAA Pune*, *PRL Ahmedabad*, *Jantar Mantar Jaipur*, etc.) plus live device GPS support on Android.

---

## Downloads & Quick Start

### 1. Android App (`Antariksha v1.2.0`)

Grab the signed universal APK directly from **[GitHub Releases](https://github.com/KSHNKMRJHA/Antariksha/releases)**:
- **`Antariksha-v1.2.0-universal.apk`** (~`1.24 GB`): Complete standalone offline APK bundling DE430 SPICE, OpenSpace `0.22.1` planetary textures/models, all `34` Digital Universe catalogs, `354` encyclopedia cards, and SGP4 feeds (Android 8.0+ / API 26+, `largeHeap` enabled).
- **SourceForge mirror:** [`Antariksha-v1.2.0-universal.apk`](https://sourceforge.net/projects/antariksha/files/v1.2.0/Antariksha-v1.2.0-universal.apk/download) — identical signed universal APK, `1,302,987,111` bytes.
- **Play Store Bundle (`app-release.aab`):** Splits OpenSpace media and universe catalogs cleanly across two `install-time` **Play Asset Delivery** packs (`:pack_openspace_media` and `:pack_universe_catalogs`).
- **Verify downloads:** [`Antariksha-v1.2.0-SHA256SUMS.txt`](https://github.com/KSHNKMRJHA/Antariksha/releases/download/v1.2.0/Antariksha-v1.2.0-SHA256SUMS.txt) — SHA-256 checksums for the universal APK and the desktop bundle.

### 2. Desktop / Web Observatory (`server.py`)

```powershell
git clone https://github.com/KSHNKMRJHA/Antariksha.git
cd Antariksha

# Windows (uses bundled wheels or Python 3.10–3.14)
python server.py
```

Open **<http://127.0.0.1:8000>** in any WebGL2-capable browser (`pip install -r requirements.txt` on Linux/macOS).

> **Optional 1.21 GB OpenSpace Pack:** Without `data/openspace-0.22.1/`, desktop Antariksha still runs Keplerian ephemerides (`1800–2050`), all `354` encyclopedia cards, and all `3,188` J2000 stars out of the box. Use `tools/import_openspace.ps1` when a local OpenSpace `0.22.1` mirror is available.

### 3. Windows Final Build (`final/v1.2/`)

The packaged desktop build used for the v1.2.0 release lives in [`final/v1.2/`](final/v1.2/) and is tracked in this repository — source, launcher, bundled Python wheels, and encyclopedia data included:

- **Download full offline bundle:** [`Antariksha-v1.2.0-desktop-python-windows-macos-linux.zip`](https://github.com/KSHNKMRJHA/Antariksha/releases/download/v1.2.0/Antariksha-v1.2.0-desktop-python-windows-macos-linux.zip) (`852,777,657` bytes) — complete `final/v1.2` tree including OpenSpace `0.22.1`, `354` encyclopedia cards, and bundled Python wheels.
  - **Windows x64:** run **`Launch_Antariksha.bat`** (uses the bundled `vendor/python` runtime, no install needed).
  - **macOS / Linux:** run `pip install -r requirements.txt && python3 server.py` (Python `3.10–3.14`; the same source tree is cross-platform).
  - **SourceForge mirror:** [`Antariksha-v1.2.0-desktop-python-windows-macos-linux.zip`](https://downloads.sourceforge.net/project/antariksha/v1.2.0/Antariksha-v1.2.0-desktop-python-windows-macos-linux.zip) — identical archive, `852,777,657` bytes.
- **`Launch_Antariksha.bat`** — one-click Windows launcher (uses the bundled `vendor/python` runtime; `python server.py` works too).
- **`PACKAGE_MANIFEST.json`** — build manifest (`5,621` files, `1,311.32 MB`) with SHA-256 checksums for `server.py`, `index.html`, `app.js`, `scene.js`, and `styles.css`.
- **Identical web source** — `server.py`, `index.html`, `app.js`, `scene.js`, and `styles.css` match the repository root byte-for-byte.

> **GitHub file-size note:** The OpenSpace `0.22.1` runtime pack (`final/v1.2/data/openspace-0.22.1/`, `1.21 GB`) cannot be tracked because GitHub rejects files over `100 MB` (`de430.bsp`, `sdss.speck`, `MilkyWayPoints.off`, `tiangong.glb`). It is included in the full desktop bundle above; to rebuild it locally use `tools/import_openspace.ps1`.

### 4. Build Android Project From Source (`mobile/`)

Requirements: **Node.js 22+**, **JDK 21**, **Android SDK (API 37)**, and Python `3.10+` (`bundletool` optional for universal `.apk` extraction).

```powershell
cd mobile
npm install
npm test                  # Vitest parity tests (Kepler, DE430 SPICE, SGP4, Gal->Eq)
npm run build             # Vite production bundle -> dist/
npx cap sync android      # Sync web bundle + Capacitor Geolocation plugin

cd android
.\gradlew.bat bundleRelease   # Signed/release Play Asset Delivery .aab
```

> **Note:** The complete mobile source workspace — `mobile/src/`, `mobile/dist/`, `mobile/android/app/src/main/assets/`, Gradle specs, tests, tools, and `mobile/docs/` — is tracked in Git. The OpenSpace `data/openspace-0.22.1/` binaries (`> 100 MB` files like `de430.bsp` and `sdss.speck`), `mobile/releases/` APK/AAB binaries, `node_modules/`, and Gradle `build/` outputs stay untracked. Populate `mobile/android/pack_openspace_media` & `pack_universe_catalogs` via `python tools/prepare_mobile_data.py` after placing your OpenSpace `0.22.1` bundle locally, or install the prebuilt APK from [GitHub Releases](https://github.com/KSHNKMRJHA/Antariksha/releases).

---

## Four Explorers in One Observatory

| Mode | Capabilities |
|---|---|
| **Solar System** | Photosphere Sun, 8 planets + Moon, Phobos/Deimos GLB moons, Galilean/Saturnian/Uranian moons, `Vesta`, `Ceres`, `Orcus`, `Haumea`, `Quaoar`, `Makemake`, `Gonggong`, `Eris`, `Sedna`, `1P/Halley`, Main Asteroid Belt, Jupiter Trojans (`L4`/`L5`), Kuiper Belt, Oort Cloud, Zodiac sectors, and 95% optical Glass default material. |
| **Wider Universe** | `34` AMNH Digital Universe catalogs (`Stars`, `Milky Way 3D`, `Exoplanets`, `Tully Galaxies` with 23 NOAO cutouts, `Abell Clusters`, `Superclusters`, `Cosmic Voids`, `Quasars`, `Pulsars`, `Planetary Nebulae`, `WMAP/Planck/COBE`), searchable object dropdown, and horizon rise/set telemetry. |
| **Earth Orbit (Satellites)** | Local TLE/OMM SGP4 feeds (`ISS`, `Starlink`, `Tiangong`, `GPS`, `Stations`, `GEO`, `Visual`), live 3D orbital tracks, orbital velocity/altitude metrics, and 100% opaque `ISS.fbx` / `tiangong.glb` 3D craft models. |
| **3D Models** | Normalized studio inspection turntable stage for local `.glb`, `.gltf`, and `.fbx` spacecraft & minor-body geometry. |

---

## Repository Architecture

```text
Antariksha/
├── server.py                        Python ThreadingHTTPServer, DE430/Kepler/SGP4/v2/OpenSpace engines
├── index.html · styles.css · app.js · scene.js
├── data/
│   ├── orbital_elements.json        JPL Keplerian parameters & ephemeris snapshot
│   ├── kernels/naif0012.tls         NAIF SPICE leap-seconds kernel
│   └── v2_cards/                    354 encyclopedia cards, sky_catalog.json & NASA/IAU media
├── mobile/                          Standalone Android Capacitor + Vite workspace (full source tree)
│   ├── package.json · vite.config.js · capacitor.config.json
│   ├── dist/                        Production Vite web bundle (synced into Android assets)
│   ├── src/
│   │   ├── engine/                  Pure-JS DE430 SPICE reader, Kepler/rise-set, SGP4, v2_cards store
│   │   ├── bridge/api_shim.js       Drop-in /api/* offline interceptor for Android WebView
│   │   ├── main_mobile.js           Capacitor Geolocation & Android Back handler bridge
│   │   └── index.html · styles.css · app.js · scene.js
│   ├── android/
│   │   ├── app/src/main/assets/     Capacitor-synced web bundle packaged into the APK/AAB
│   │   ├── app/src/main/java/com/antariksha/observatory/
│   │   │   ├── AntarikshaAssetEngine.java  Same-origin PAD byte-range & zero-alloc SPECK parser
│   │   │   └── MainActivity.java           Edge-to-Edge WindowInsets & WebView hooks
│   │   ├── pack_openspace_media/    PAD install-time module spec (~564 MB media + DE430)
│   │   └── pack_universe_catalogs/  PAD install-time module spec (~648 MB 34 catalogs)
│   ├── docs/                        Android UI/UX research notes
│   ├── tools/prepare_mobile_data.py Read-only asset exporter & PAD pack splitter
│   └── tests/engine.test.js         JS vs Python DE430/Kepler/SGP4 astrometry parity suite
├── final/
│   └── v1.2/                        Packaged standalone desktop build (v1.2.0 release bundle)
│       ├── Launch_Antariksha.bat    One-click Windows launcher
│       ├── PACKAGE_MANIFEST.json    Build manifest & SHA-256 checksums
│       ├── server.py · index.html · app.js · scene.js · styles.css
│       ├── vendor/python/           Bundled offline Python packages (numpy, sgp4, spiceypy)
│       └── data/                    Encyclopedia cards & kernels (openspace-0.22.1 excluded: >100 MB files)
├── tools/                           Desktop bundle packagers & OpenSpace importer
└── tests/test_atlas.py              Backend unit & live HTTP integration suite (12 tests)
```

---

## Verification Status

| Suite | Coverage | Result |
|---|---|---|
| **Desktop & CI (`tests/test_atlas.py`)** | Python syntax, coordinate math, DE430 vs Kepler, SGP4, HTTP API endpoints (`12` tests) | Passed (`py_compile` + `unittest` + `node --check`) |
| **Mobile Astrometry (`mobile/tests/engine.test.js`)** | JS Kepler parity (`< 1e-9 AU`), DE430 SPK Type-2 range read parity (`< 1e-8 AU`), SGP4 ISS & tracks (`5` tests) | Passed (`Vitest`) |
| **Android Emulator E2E (`Antariksha_API37`, `411×914`)** | Live CDP WebView verification: DE430 SPICE (`fallbackFrom: null`), `354` v2 cards, `3,188` stars, `12,059` SGP4 satellites, `2,862,767` SDSS points, zero `AndroidRuntime`/`chromium` fatal errors, signed release APK cold boot | Verified on emulator |

---

## Credits & Data Attributions

- **Created & maintained by** [Kishan J.](https://www.linkedin.com/in/kshnkmrjha/) — [@KSHNKMRJHA](https://github.com/KSHNKMRJHA)
- **Made with** open-source astronomy science & AI tooling

Scientific catalogs, ephemeris kernels, 3D models, and public-domain imagery are compiled from documented open archives:
- **NASA / JPL:** NAIF SPICE kernels (`de430.bsp`, `naif0012.tls`), SSD planetary elements, and public-domain NASA/CXC/STScI mission imagery ([`MEDIA_LICENSE_MANIFEST.json`](data/v2_cards/MEDIA_LICENSE_MANIFEST.json)).
- **OpenSpace 0.22.1 & AMNH Digital Universe:** Digital Universe point catalogs, Tully galaxy cutouts, all-sky surveys, and `ISS`/`Tiangong`/`Phobos`/`Deimos` 3D geometry.
- **IAU & Open-Source Ecosystem:** Eugène Delporte (1930) constellation boundaries, bundled `Three.js 0.172.0` (`MIT`), `satellite.js` (`MIT`), and `Capacitor` (`MIT`).

---

## License

[MIT](LICENSE) © 2026 [Kishan J.](https://github.com/KSHNKMRJHA)
