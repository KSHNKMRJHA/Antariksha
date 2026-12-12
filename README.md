# Antariksha — Open Cosmic Atlas

An offline-first, open-source cosmic atlas. It combines local planetary ephemerides, satellite orbit feeds, star and exoplanet catalogs, and OpenSpace visual assets. The Python server binds to localhost and the app makes no automatic internet requests.

## Run without internet

Requirements: Python 3.14 is recommended for the bundled SPICE runtime. Python 3.10 or newer can run the Kepler-only fallback. No separate Node installation is required.

```powershell
python server.py
```

Open <http://127.0.0.1:8000>. Keep the project folder together: the local Three.js runtime is in `vendor/three`, and the offline orbital parameters are in `data/orbital_elements.json`. The public Git repository excludes the 15 GB OpenSpace bundle; this local installation keeps it under `data/openspace-0.22.1`.

To recreate the local bundle from a read-only OpenSpace copy on Windows, run this from the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\import_openspace.ps1 -SourcePath 'D:\Project\OpenSpace-0.22.1'
```

The importer copies into Antariksha and never removes files from the source. Keep the project folder together for offline use. The app needs the local Python server; opening `index.html` directly will not provide its API routes.

`/health` is a local server health route. The UI, scripts, renderer, textures, object facts, and orbital parameters are loaded from this project folder.

## What is stored locally

- Object descriptions, beginner facts, identifiers, and their source references are in `server.py`.
- Planet orbital elements and rates are in `data/orbital_elements.json`, copied from NASA/JPL SSD's Table 1 for approximate planet positions. JPL gives this fit a valid date range of 1800–2050.
- Ceres, Pluto, and Halley have a local snapshot of JPL Small-Body Database osculating elements. The snapshot date and each orbit solution identifier are recorded in the JSON file. A simple two-body model propagates these elements; it does not integrate planetary perturbations or comet outgassing.
- The Moon uses a simplified mean orbit around the Earth-Moon barycenter. Earth and Moon positions are therefore approximate.
- Three.js 0.172.0 and its OrbitControls addon are bundled in `vendor/three`, with the package license retained there. Fonts use local system fallbacks. There are no runtime CDN dependencies.

The DE430 mode calculates positions with the local JPL SPICE kernel. Kepler mode solves orbital elements and transforms heliocentric coordinates into the J2000 ecliptic frame. Solar System positions and orbit paths use a linear scale of 1 scene unit per AU. Full orbit curves use the bundled osculating elements; the selected-object trail samples the active DE430 or Kepler ephemeris over 30 days, 1 year, or 10 years. Planet display sizes are enlarged for clarity and are not to scale; the Moon’s visible marker is offset as a callout while its displayed position values remain unchanged. The asteroid belt remains a visual guide. Neither mode is live spacecraft tracking.

## Offline limits

Every core atlas feature works without internet, including search, filters, the 3D scene, object facts, date selection, local position calculations, bundled maps, and the copied OpenSpace catalogs. Source URLs are saved with the records for attribution, but opening those pages and using external image-search links requires internet. Selected planetary maps and craft models are included locally.

The Kepler fallback accepts dates from 1800 through 2050. The DE430 planetary kernel covers 1850–2150. Pluto, Ceres, and especially Halley use local two-body propagation and become less reliable far from their saved orbit epochs. Satellite positions use dated TLE/OMM records; their accuracy degrades as those element epochs get older.

## OpenSpace 0.22.1 local data bundle

The project now contains a read-only copy of the local OpenSpace science data in `data/openspace-0.22.1`. The original `D:\Project\OpenSpace-0.22.1` folder is the source and is not modified. The bundle includes the complete `data` directory, all synchronized HTTP and URL datasets, local caches and generated TLE/SPK data, and OpenSpace attribution files. It is about 15 GB because it includes all locally synchronized planetary and deep-space kernels, imagery, model files, catalogs, and duplicated cache copies.

The app has four views:

- **Solar System:** local DE430 SPICE positions from 1850–2150, with the existing JPL Kepler model available as a fallback for 1800–2050. Earth uses the bundled Blue Marble and cloud maps. The Layers panel offers standard 1× maps or the bundled high-detail Mars/Jupiter maps, which load only when selected.
- **Wider Universe:** the 112,747-star Gaia/XHIP nearby-star catalog, 4,680 exoplanet host systems, and the bundled OpenSpace point catalogs. Large catalogs load in batches of 50,000 points; the full source remains in the project and is browsable in Data Library.
- **Earth satellites:** local ISS, Starlink, Tiangong, GPS, geostationary, station, visual, and general TLE/OMM feeds propagated with SGP4. The globe uses local Earth textures; optional ISS and Tiangong 3D models load on request. TLE element ages are shown because offline snapshots do not update themselves.
- **3D model gallery:** indexes every local `.glb`, `.gltf`, and `.fbx` model under the OpenSpace synchronized assets and cache, then loads the selected file into an orbitable, normalized inspection stage. The current bundle has eight model files across ISS, Tiangong, Phobos, and Deimos; cached and synchronized versions are listed separately.

**Data Library** indexes all bundled asset definitions and synchronized dataset families, with links into the local files. Some uncommon OpenSpace asset types are retained and browsable as source files even when the atlas does not render that format as a 3D point layer. The full DE430 SPK is paired with the NAIF leap-seconds kernel `naif0012.tls`; SPICE requires both to convert UTC to ephemeris time. Antariksha includes local mapped textures for Mercury, Venus, Earth, the Moon, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto; Ceres and Halley use procedural fallback surfaces until matching maps are added.

Python libraries for SPICE and SGP4 are bundled in `vendor/python`, so the new views work offline. The bundled native SPICE wheel targets 64-bit Windows and CPython 3.14; the Kepler fallback remains available when running without the compatible SPICE runtime. Package versions are listed in `requirements-offline.txt`.

The OpenSpace source license and credits are preserved in `data/openspace-0.22.1/attribution`. OpenSpace's software license does not automatically cover every included catalog, image, or model; review each dataset's attribution and license before redistributing the bundle.

The view toolbar provides zoom in/out, reset, gentle motion, and per-view scene layers. In Wider Universe, choose illustrated catalog symbols or simple point markers. Galaxy entries use a procedural instanced spiral mesh; other catalogs use local star, quasar, and nebula sprites. These are visual proxies, not measured surface models. Selecting an object opens its catalog record and focuses the camera. Distances within each Wider Universe catalog retain the source coordinates’ linear spacing; each catalog has its own coordinate units and frame, so separate catalogs are not presented as one shared scale. Camera framing adjusts to the selected dataset. Solar System body selection focuses the camera close enough to inspect the available local surface maps.

Choose the local Milky Way H-alpha all-sky image or the Planck cosmic microwave background map in Scene Layers. Both images are bundled from OpenSpace and render offline; the CMB option is a false-color microwave survey, not visible-light scenery.

## Attribution and licensing

- Planet element source: [NASA/JPL SSD Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html). Its page documents the elements, calculation steps, and 1800–2050 fit interval.
- Small-body elements: [NASA/JPL Small-Body Database API](https://ssd-api.jpl.nasa.gov/doc/sbdb.html). The local file preserves the SBDB object IDs, orbit IDs, epochs, and source URLs.
- Curated physical facts link to NASA Solar System Exploration reference pages. Third-party data, image links, and source pages retain their own terms.
- Application code uses the MIT license in [LICENSE](LICENSE). The bundled Three.js files are separately licensed; retain `vendor/three/LICENSE` when redistributing them.

## Configuration and extension

`ATLAS_HOST` and `ATLAS_PORT` configure the local server. For example, in PowerShell:

```powershell
$env:ATLAS_HOST = "127.0.0.1"
$env:ATLAS_PORT = "8000"
python server.py
```

To add a body, add its local facts/source links to `BODIES` in `server.py`, add its orbital parameters to `data/orbital_elements.json`, and extend `positions_for` with the matching model. Record the source and epoch, mark the model status, and show unavailable values rather than guessing them.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development and review process. `CHANGELOG.md` records shipped changes; Git commits provide the full source history. GitHub Actions checks Python and JavaScript syntax on each push and pull request.

For detailed data import, refresh, provenance, and future-agent procedures, read [DATA_OPERATIONS.md](DATA_OPERATIONS.md). Research findings and the prioritized UI, data, and performance roadmap are in [RESEARCH_AND_ROADMAP.md](RESEARCH_AND_ROADMAP.md).
