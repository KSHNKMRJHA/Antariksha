<div align="center">
  <img src="brand-icon-192.png" alt="Antariksha v1.0 Emblem" width="112" height="112" />

  <h1>ANTARIKSHA · Cosmic Observatory (v1.0.0)</h1>
  <p><strong>Offline-first 3D Solar System, Deep Universe, Earth Satellite & OpenSpace Asset Explorer</strong></p>

  <p>
    <a href="#quick-start"><img src="https://img.shields.io/badge/release-v1.0.0-ffd16b?style=flat-square" alt="Release v1.0.0" /></a>
    <img src="https://img.shields.io/badge/python-3.10%20%E2%80%93%203.14-70c7ff?style=flat-square" alt="Python 3.10 to 3.14" />
    <img src="https://img.shields.io/badge/renderer-Three.js%200.172.0%20%2F%20WebGL2-9dd6ff?style=flat-square" alt="Three.js WebGL2" />
    <img src="https://img.shields.io/badge/ephemeris-JPL%20DE430%20%2B%20Kepler%20%2B%20SGP4-8cf5c6?style=flat-square" alt="DE430 Kepler SGP4" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-c8a8ff?style=flat-square" alt="MIT License" /></a>
  </p>
</div>

---

**Antariksha** is an interactive, offline-first 3D cosmic atlas combining **NASA/JPL DE430 SPICE** planetary ephemerides, **SGP4** Earth-satellite orbit propagation, **34 curated AMNH Digital Universe** deep-space catalogs, **IAU 88 constellations & illustrated sky plates**, **real 3D spacecraft models** (`ISS`, `Tiangong`), and **local Three.js WebGL2 rendering**—with zero runtime CDN or internet requirements.

---

## Highlights in v1.0.0

- **Four Explorers in One Unified HUD**
  - **Solar System**: Photosphere Sun, 8 planets + Moon, Phobos/Deimos GLB moons, Galilean/Saturnian/Uranian moons, 8 dwarf/minor worlds (`Ceres`, `Vesta`, `Orcus`, `Haumea`, `Quaoar`, `Makemake`, `Gonggong`, `Eris`, `Sedna`), Halley, Main Asteroid Belt (`InstancedMesh`), **Jupiter Trojans**, Kuiper Belt, and **Oort Cloud envelope** (enabled by default).
  - **Universe (`34` OpenSpace Digital Universe Catalogs)**: Stars (`stars.speck`), **Milky Way 3D point cloud** (`MilkyWayPoints.off`), Confirmed Exoplanets & Candidates, Galaxies (`tully.speck` with 23 NOAO cutouts in Supergalactic→Galactic 3D space), Abell Clusters, Superclusters, Cosmic Voids, Quasars, Pulsars, Globular & Open Clusters, Planetary Nebulae, Supernova Remnants, White & Brown Dwarfs, H II Regions, OB Associations, 2MASS, SDSS, 6dF, 2dF, WMAP/Planck/COBE CMB maps, plus a **deduplicated Named Object Selector** (`/api/openspace/universe-names`).
  - **Satellites**: Local TLE/OMM SGP4 feeds (`ISS`, `Starlink`, `Tiangong`, `GPS`, `Stations`, `GEO`, `Visual`, `TLE-New`) with live velocity vectors, 3D orbital curves (`/api/openspace/satellite-orbits`), nadir beam/footprint, named satellite selector, and **100% opaque real OpenSpace 3D models** (`ISS.fbx` and `tiangong.glb`).
  - **3D Model Gallery**: Normalized inspection stage for bundled `.glb`, `.gltf`, and `.fbx` geometry files (`Deimos`, `Phobos`, `ISS`, `Tiangong`).
- **Default Optical Material & Visual Layers**
  - **Glass Surface (`transparent`, `95%` opacity)** & Fresnel rim glow across Solar System, Universe, and 3D Models (with spacecraft in Satellites mode preserved 100% opaque).
  - **High-Detail · 1× Default Maps**, **Jupiter Trojans**, **Oort Cloud**, and **Constellations (3D stick figures + IAU 88 boundaries + labels)** enabled cleanly out of the box.
  - **Sky-Sphere Zodiac Belt & Tangent-Arc Meteor Showers**: Spherical ecliptic overlay with clickable 12-sign Zodiac sector markers (`Aries`–`Pisces`) and sky-dome tangent meteor shower radiants (`Perseids`, `Geminids`, `Leonids`, etc.).
- **India & Global Observation Sites (`23` Presets)**
  - Includes **13 Indian cities & observatories** (`New Delhi`, `Mumbai`, `Bengaluru`, `Chennai`, `Kolkata`, `Hyderabad`, `Pune · IUCAA`, `Ahmedabad · PRL`, `Jaipur · Jantar Mantar`, `Hanle · Indian Astronomical Obs`, `Nainital · ARIES Observatory`, `Kavalur · Vainu Bappu Obs`, `Mount Abu · IR Observatory`) alongside global observatories and Greenwich UTC for accurate rise/transit/set & horizon altitude calculations.
- **Redesigned Responsive Edge-Orb HUD**
  - Permanently labeled viewport-edge orbs (`Explore`, `Objects`, `Quick`, `Options`, `Inspector`, `Camera`, `Epoch`), crisp inline vector iconography, single-click staggered planet/star label hitboxes, responsive fullscreen canvas (`setSize(w, h, false)`), stacked mobile controls (`<= 760px`), and **Night / Daylight** UI themes.

---

## Architecture

```
+-----------------------------------------------------------------------+
|  Browser UI (index.html · styles.css · app.js · scene.js)             |
|  - Pure ES Modules + Bundled Three.js 0.172.0 (vendor/three)          |
|  - Edge-Orb HUD, WebM Canvas Recorder, Offline PWA Manifest           |
+----------------------------------+------------------------------------+
                                   | HTTP JSON & Binary Assets (Local / Cloud)
+----------------------------------v------------------------------------+
|  Python Backend (server.py · AtlasHandler + ThreadingHTTPServer)      |
|  - Ephemeris Engine : JPL DE430 SPICE (1850-2150) & Kepler fallback   |
|  - Satellite Engine : SGP4 propagator from local OMM/TLE snapshots    |
|  - Catalog Engine   : 34 .speck/.off/.label parsers & /universe-names |
|  - Sky & Astrometry : IAU/AMNH constellations, J2000 & Horizon math   |
|  - Security         : Allowlisted static paths, no shell/remote calls |
+----------------------------------+------------------------------------+
                                   | Local Files (or Docker / Cloud Storage)
+----------------------------------v------------------------------------+
|  data/                                                                |
|  - orbital_elements.json & kernels/naif0012.tls (in Git)              |
|  - openspace-0.22.1/ (curated ~1.25 GB standalone / ~15 GB full mirror)|
+-----------------------------------------------------------------------+
```

---

## Quick Start

### 1. Run Standalone (`final/v1.0`) — Easiest Offline Option

If you have the standalone `final/v1.0/` folder (built via `tools/build_v1_bundle.py`):

- **Windows (Double-click):** Run [`Launch_Antariksha.bat`](Launch_Antariksha.bat) inside `final/v1.0/`. It starts `server.py` and opens `http://127.0.0.1:8000` automatically.
- **macOS / Linux:**
  ```sh
  chmod +x start.sh
  ./start.sh
  ```

### 2. Run From This Repository

```powershell
# Windows (Python 3.14 recommended for bundled offline SPICE/SGP4 wheels)
python server.py
```

Open **<http://127.0.0.1:8000>**.

> **Environment note:** When deploying on Linux/macOS or Docker containers where `vendor/python` (`cp314-win_amd64` Windows wheels) does not apply, install portable dependencies first:
> ```bash
> pip install -r requirements.txt
> python server.py
> ```
> If `data/openspace-0.22.1/` is absent (for example in a lightweight Git clone), `server.py` automatically falls back to built-in **Keplerian approximation (`1800–2050`)** without failing startup.

### 3. Recreate or Share the Standalone `final/v1.0` Distribution

To copy **only** the required runtime files (~1.25 GB instead of the 14.3 GB raw OpenSpace mirror—omitting 12+ GB of unused moon kernels, caches, and volume RAWs) into `final/v1.0/`:

```powershell
# Full curated standalone release (~1.25 GB: DE430 SPICE, all 34 catalogs, ISS & Tiangong 3D, all maps)
python tools/build_v1_bundle.py --profile full --dest final/v1.0

# Lightweight web release (<100 MB per-file cap, omits >25 MB textures/catalogs/models)
python tools/build_v1_bundle.py --profile lite --dest final/v1.0-lite
```

Each build writes a `PACKAGE_MANIFEST.json` with SHA-256 checksums and exact file counts.

### 4. Run With Docker

```bash
docker build -t antariksha:v1.0 .
docker run --rm -p 8000:7860 antariksha:v1.0
```

Then open **<http://127.0.0.1:8000>**. Notice `.dockerignore` excludes Windows wheels (`vendor/python`) so the Linux container uses native `requirements.txt` packages.

---

## Free Live Hosting Options

See **[HOSTING.md](HOSTING.md)** for full step-by-step setup, free-tier quotas, and card/RAM tradeoffs:

| Recommended Tier | Platform | Free Spec | Best Used For |
|---|---|---|---|
| **Best Free Full Demo** | **Hugging Face Spaces (Docker)** | `2 vCPU`, `16 GB RAM`, `50 GB` ephemeral disk, no card | Full **1.25 GB** bundle (`Dockerfile` ready on port `7860`, load >1 GB data via companion HF Dataset) |
| **Best 24/7 Always-On** | **Oracle Cloud Always Free (ARM)** | `2 OCPUs`, `12 GB RAM`, `200 GB` disk, `10 TB/mo` egress | Always-on Docker VPS running full `final/v1.0` |
| **Best Auto-Deploy (Lite)** | **Render (`render.yaml`)** | `512 MB RAM`, `750 hrs/mo`, no card (sleeps after 15m) | Lightweight Kepler clone straight from GitHub |
| **Container Free Tiers** | **Koyeb** / **Railway** / **Fly.io** / **Cloud Run** | `512 MB` RAM free plans or `$5/mo` credits | Lite Docker deploys or R2-backed asset hosting |
| **Instant PC Live URL** | **Cloudflare Quick Tunnel** | Uses your local SSD & GPU/CPU (`cloudflared tunnel`) | Live demoing your full workstation build in 30s |

---

## API & Health Endpoints

| Route | Description |
|---|---|
| `GET /` & `HEAD /health` | Main app shell and health check JSON (`spice`, `sgp4`, `openSpaceData`) |
| `GET /api/catalog` | Solar System bodies, curated descriptions, local map metadata & NASA links |
| `GET /api/positions?epoch=...&model=spice\|kepler&lat=...&lon=...` | Heliocentric J2000 Ecliptic XYZ, RA/Dec, elongation, phase, rise/transit/set & horizon altitude |
| `GET /api/orbits?epoch=...&samples=180` | Full osculating orbital curves across Solar System bodies |
| `GET /api/trajectory?epoch=...&id=...&model=...&days=365` | Sampled trailing historical orbit curve |
| `GET /api/riseset?ra=...&dec=...&epoch=...&lat=...&lon=...` | Daily horizon rise/transit/set times & horizontal azimuth/altitude |
| `GET /api/openspace/universe?catalog=...&limit=...&offset=...` | Paginated 3D point clouds from 34 OpenSpace Digital Universe catalogs |
| `GET /api/openspace/universe-names?catalog=...&limit=...` | Deduplicated searchable named object picker for any Universe catalog |
| `GET /api/openspace/satellites?epoch=...&feed=...` | SGP4-propagated lat/lon/alt, ECI/ECEF velocity & Keplerian orbital parameters |
| `GET /api/openspace/satellite-orbits?epoch=...&id=...` | Multi-satellite or single-target 3D orbital track coordinates |
| `GET /api/openspace/constellations` | IAU 88 boundary polylines, AMNH 3D stick figures & sky artwork plates |
| `GET /api/openspace/models` | Local `.glb` / `.gltf` / `.fbx` spacecraft & moon geometry index |
| `GET /api/openspace/catalog` | Full dataset family, asset definition & ephemeris availability inventory |

---

## Testing & Verification

```powershell
# Python syntax & unit + HTTP integration tests (12 tests)
python -m py_compile server.py
python -m unittest discover -s tests -v

# JavaScript ES module syntax
node --check app.js
node --check scene.js
```

GitHub Actions CI (`.github/workflows/quality.yml`) runs these checks automatically on pushes and pull requests.

---

## Project Structure & Documentation

- [server.py](server.py) — Local Python HTTP server, SPICE/Kepler/SGP4/catalog engines & allowlisted static file router
- [index.html](index.html), [styles.css](styles.css), [app.js](app.js), [scene.js](scene.js) — UI shell, responsive HUD, controller & Three.js WebGL2 cosmic renderer
- [tools/build_v1_bundle.py](tools/build_v1_bundle.py) — Curated standalone `final/v1.0` packager
- [tools/import_openspace.ps1](tools/import_openspace.ps1) — Read-only OpenSpace 0.22.1 local data mirror importer
- [HOSTING.md](HOSTING.md) — Detailed free cloud & container deployment blueprint
- [DATA_OPERATIONS.md](DATA_OPERATIONS.md) — Data provenance, snapshot refresh workflow & model documentation
- [RESEARCH_AND_ROADMAP.md](RESEARCH_AND_ROADMAP.md) — Design research & future roadmap
- [CHANGELOG.md](CHANGELOG.md) — Version history (`v1.0.0`)

---

## Attribution & License

- Application code is released under the **[MIT License](LICENSE)**.
- Bundled Three.js (`vendor/three`) retains [`vendor/three/LICENSE`](vendor/three/LICENSE).
- Planetary orbital approximations derive from [NASA/JPL SSD Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html) and the [NASA/JPL Small-Body Database API](https://ssd-api.jpl.nasa.gov/doc/sbdb.html).
- Deep-space catalogs, textures, constellation artwork, DE430/NAIF kernels, and 3D spacecraft models preserve original **OpenSpace 0.22.1** and **AMNH Digital Universe** attributions under `data/openspace-0.22.1/attribution/`.
