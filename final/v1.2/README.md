<div align="center">
  <img src="brand-icon-192.png" alt="Antariksha Emblem" width="108" height="108" />

  <h1>Antariksha</h1>
  <p><strong>An offline-first 3D cosmic observatory uniting Solar System ephemerides, 34 deep-universe catalogs, real-time SGP4 satellites, J2000 bright stars, and a 354-card NASA/IAU encyclopedia in WebGL2.</strong></p>
  <p>8 planets + Moon · 9 dwarf &amp; minor worlds · 3,188 J2000 stars · 89 constellations · 354 encyclopedia cards · 34 Digital Universe catalogs · 10 meteor showers</p>

  <p>
    <a href="https://github.com/KSHNKMRJHA/Antariksha/actions/workflows/quality.yml"><img src="https://github.com/KSHNKMRJHA/Antariksha/actions/workflows/quality.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/KSHNKMRJHA/Antariksha/releases"><img src="https://img.shields.io/badge/version-1.2.0-blue" alt="Version 1.2.0" /></a>
    <a href="https://github.com/KSHNKMRJHA/Antariksha/commits/main"><img src="https://img.shields.io/github/last-commit/KSHNKMRJHA/Antariksha" alt="Last Commit" /></a>
    <img src="https://img.shields.io/badge/python-3.10%E2%80%933.14-blue" alt="Python 3.10 to 3.14" />
    <img src="https://img.shields.io/badge/Three.js-0.172.0%20%2F%20WebGL2-7c5cff" alt="Three.js WebGL2" />
    <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License" />
    <img src="https://img.shields.io/badge/offline-100%25-brightgreen" alt="100% Offline" />
  </p>

  <p><strong>Created &amp; maintained by <a href="https://www.linkedin.com/in/kshnkmrjha/">Kishan J.</a> (<a href="https://github.com/KSHNKMRJHA">@KSHNKMRJHA</a>)</strong> · Made with love and Open-Source AI</p>
</div>

---

## Why Antariksha

Space data is usually fragmented across planetarium viewers, static tables, NASA image archives, and command-line orbital tools. **Antariksha** merges verified astrometry, offline planetary ephemerides, satellite propagation, and curated reference cards inside one local browser interface — with zero runtime internet dependencies or telemetry.

| Principle | What it means in practice |
|---|---|
| **Offline-first** | Runs from local Python + bundled Three.js `0.172.0` (`vendor/three`) and packaged wheels. Even without the optional 1.2 GB OpenSpace asset pack, Keplerian ephemerides and all 354 encyclopedia cards work out of the box. |
| **True ephemeris & orbit math** | Computes planetary vectors from NASA/JPL **DE430 SPICE** (`1850–2150`) with automatic Keplerian (`1800–2050`) fallback, plus **SGP4** 3D satellite orbits, velocity vectors, and topocentric rise/transit/set times. |
| **Copyright-clean 354-card encyclopedia** | Bundles 68 high-res NASA/JPL public-domain photos (`>= 500 px`), 89 custom Delporte IAU SVG star charts, key metrics, and machine-verifiable license attribution (`MEDIA_LICENSE_MANIFEST.json`). |
| **Uncluttered 3D sky & label solver** | Pre-reserves projected sphere radii and star exclusion zones so labels sit beside planets, moons, bright stars, and deep-sky objects rather than covering their centers. |

---

## At a Glance

| Aspect | Details |
|---|---|
| **Release** | `v1.2.0` (`2026-12-14`) |
| **Explorers** | Solar System · Wider Universe (`34` catalogs) · Earth Satellites (`SGP4`) · 3D Model Gallery |
| **Encyclopedia** | `354` curated cards (`Constellations`, `Deep Sky`, `Stars`, `Moons`, `Planets`, `Showers`, `Spacecraft`) |
| **Sky Star Catalog** | `3,188` real J2000 stars in `B–V` spectral color · `326` proper-named bright stars · `89` IAU constellations |
| **Observation Sites** | `23` presets including `13` Indian cities & observatories (`Hanle IAO`, `ARIES Nainital`, `Kavalur`, `IUCAA Pune`, `PRL`, etc.) |
| **Runtime** | Python `3.10–3.14` (`ThreadingHTTPServer`) · ES Modules + WebGL2 |
| **Verification** | `unittest` (`12` backend/HTTP tests) · `py_compile` · `node --check` · Playwright WebGL E2E |
| **License** | [MIT License](LICENSE) © 2026 Kishan J. |

---

## What's New in v1.2.0

- **354-Card Cosmic Encyclopedia (`data/v2_cards/`)**: Interactive category tabs (`Constellations`, `Deep Sky`, `Stars & Asterisms`, `Moons`, `Planets & Craft`, `Showers`), universal catalog search matches, NASA public-domain imagery, IAU vector constellation charts, attribution license pills, clickable member stars, and related-object jump links.
- **Constellation Star Names & 3,188 J2000 Stars (`sky_catalog.json`)**: Real J2000 starfield aligned with constellation stick figures and IAU Delporte boundaries, toggleable via **Constellation star names** (`constellationStars`) across Solar, Universe, and Satellites modes and clickable directly on the 3D sky.
- **Zero-Overlap Radial & Perimeter Label Solver**: Dynamically reserves projected world spheres (`DISPLAY_RADII_AU`, camera FOV, Saturn rings) and star dots, placing labels along 8 radial perimeter slots (`right`, `tr`, `br`, `top`, `bottom`, `tl`, `bl`, `left`) across concentric rings instead of over object centers.
- **All 10 Annual Meteor Showers**: Added `Delta Aquariids`, `Puppid-Velids`, and `Ursids` alongside `Quadrantids`, `Lyrids`, `Eta Aquariids`, `Perseids`, `Orionids`, `Leonids`, and `Geminids`.

---

## Four Explorers in One HUD

| Mode | Capabilities |
|---|---|
| **Solar System** | Photosphere Sun, 8 planets + Moon, Phobos/Deimos GLB moons, Galilean/Saturnian/Uranian moons, `Vesta`, `Ceres`, `Orcus`, `Haumea`, `Quaoar`, `Makemake`, `Gonggong`, `Eris`, `Sedna`, `1P/Halley`, Main Asteroid Belt, Jupiter Trojans (`L4`/`L5`), Kuiper Belt, Oort Cloud, Zodiac sectors, and 95% optical glass default material. |
| **Wider Universe** | `34` AMNH Digital Universe catalogs (`Stars`, `Milky Way 3D`, `Exoplanets`, `Tully Galaxies` with 23 NOAO cutouts, `Abell Clusters`, `Superclusters`, `Cosmic Voids`, `Quasars`, `Pulsars`, `Planetary Nebulae`, `WMAP/Planck/COBE`), named object dropdown, and J2000/Horizon rise-set calculation. |
| **Earth Orbit (Satellites)** | Local TLE/OMM SGP4 feeds (`ISS`, `Starlink`, `Tiangong`, `GPS`, `Stations`, `GEO`, `Visual`), 3D orbital curves, velocity & Keplerian telemetry, nadir ground footprint, and 100% opaque `ISS.fbx` / `tiangong.glb` 3D models. |
| **3D Models** | Normalized studio inspection turntable stage for local `.glb`, `.gltf`, and `.fbx` geometry files. |

---

## Quick Start

### Option 1 — Run From This Repository

```powershell
# Clone repository (includes 354 encyclopedia cards, NASA/IAU media & 3,188 J2000 stars)
git clone https://github.com/KSHNKMRJHA/Antariksha.git
cd Antariksha

# Windows (uses bundled wheels or installed Python 3.10–3.14)
python server.py
```

Open **<http://127.0.0.1:8000>** in any WebGL2-capable browser.

> **Linux / macOS or clean environments:** Install `pip install -r requirements.txt` before `python server.py`. If the optional `data/openspace-0.22.1/` asset mirror is omitted, Antariksha automatically uses built-in Keplerian orbital math (`1800–2050`), all `354` encyclopedia cards, and all `3,188` J2000 catalog stars.

### Option 2 — Standalone Offline Distribution (`final/v1.2`)

- **Windows:** Double-click [`Launch_Antariksha.bat`](Launch_Antariksha.bat) inside `final/v1.2/`.
- **macOS / Linux:** `chmod +x start.sh && ./start.sh`.
- **Rebuild from source** (when `data/openspace-0.22.1/` is present):
  ```powershell
  python tools/build_v1_bundle.py --profile full --dest final/v1.2
  ```

### Option 3 — Docker

```bash
docker build -t antariksha:v1.2 .
docker run --rm -p 8000:7860 antariksha:v1.2
```

See [HOSTING.md](HOSTING.md) for Hugging Face Spaces, Oracle Cloud Always Free ARM, Render, Fly.io, and Cloudflare Quick Tunnel deployment notes.

---

## Architecture & Layout

```text
Antariksha/
├── server.py                  Python ThreadingHTTPServer, DE430/Kepler/SGP4/v2/OpenSpace engines
├── index.html                 Responsive Edge-Orb HUD, modals, mode switcher & observatory layout
├── styles.css                 Theme tokens (Midnight/Day), container queries & radial label styling
├── app.js                     State controller, 354-card encyclopedia, SGP4/Universe & rise-set UI
├── scene.js                   Three.js WebGL2 engine, 3,188 J2000 stars & zero-overlap label solver
├── data/
│   ├── orbital_elements.json  JPL Keplerian orbital parameters & ephemeris snapshot
│   ├── kernels/naif0012.tls   NAIF SPICE leap-seconds kernel
│   └── v2_cards/              354 encyclopedia cards, sky_catalog.json & verified NASA/IAU media
├── tools/
│   ├── build_v1_bundle.py     Standalone release packager (--profile full / lite)
│   ├── build_hf_space.py      < 1 GB Hugging Face Spaces packager
│   └── import_openspace.ps1   Read-only OpenSpace 0.22.1 mirror importer
└── tests/
    └── test_atlas.py          Unit & live HTTP integration tests (12 tests)
```

---

## API Endpoints

| Route | Description |
|---|---|
| `GET /` & `HEAD /health` | App shell and JSON runtime health status (`version`, `v2Cards`, `v2SkyCatalog`, `spice`, `sgp4`, `openSpaceData`) |
| `GET /api/catalog` | Solar System bodies, physical telemetry & local map references |
| `GET /api/positions` | Heliocentric Ecliptic XYZ (`DE430 SPICE` or `Kepler`), phase, elongation & rise/transit/set (`lat`/`lon`/`epoch`) |
| `GET /api/orbits` & `/api/trajectory` | Planetary orbital paths and historical trajectory curves |
| `GET /api/riseset` | Topocentric Horizon rise/transit/set & azimuth/altitude from J2000 `(ra, dec)` |
| `GET /api/v2/cards` | Complete `354`-card encyclopedia bundle with media paths, license metadata & cross-links |
| `GET /api/v2/sky-stars` | `3,188` J2000 bright stars mapped across all `89` IAU constellations |
| `GET /api/openspace/*` | Digital Universe point clouds (`universe`, `universe-names`), `satellites`, `satellite-orbits`, `constellations`, `models`, `catalog` |

---

## Verification & CI

```powershell
python -m py_compile server.py tests/test_atlas.py
python -m unittest discover -s tests -v
node --check app.js
node --check scene.js
```

Every push and pull request runs automated verification on Windows via [`.github/workflows/quality.yml`](.github/workflows/quality.yml). See [CHANGELOG.md](CHANGELOG.md) for the full release history.

---

## Links

- 📦 **Repository:** <https://github.com/KSHNKMRJHA/Antariksha>
- 🏷️ **Releases:** <https://github.com/KSHNKMRJHA/Antariksha/releases>
- 🐛 **Issues & Feature Requests:** <https://github.com/KSHNKMRJHA/Antariksha/issues>
- 💼 **LinkedIn:** <https://www.linkedin.com/in/kshnkmrjha/>

---

## Credits & Data Attributions

- **Created & maintained by** [Kishan J.](https://www.linkedin.com/in/kshnkmrjha/) — [@KSHNKMRJHA](https://github.com/KSHNKMRJHA)
- **Made with** love and Open-Source AI

Scientific catalogs, ephemeris data, 3D assets, and reference imagery are compiled from publicly documented astronomical & government sources:
- **NASA / JPL:** NAIF SPICE kernels (`de430.bsp`, `naif0012.tls`), SSD planetary orbital elements, and public-domain NASA/CXC/STScI mission imagery (`data/v2_cards/MEDIA_LICENSE_MANIFEST.json`).
- **OpenSpace 0.22.1 & AMNH Digital Universe:** Deep-space catalogs, galaxy cutouts, sky surveys, and `ISS`/`Tiangong`/`Phobos`/`Deimos` 3D geometry (`data/openspace-0.22.1/attribution/`).
- **IAU Boundaries & WebGL2 Engine:** Eugène Delporte (1930) B1875/J2000 constellation boundary coordinates and bundled `Three.js 0.172.0` (`vendor/three/LICENSE`).

---

## License

[MIT](LICENSE) © 2026 Kishan J.
