# Antariksha Research and Upgrade Roadmap

This document records a research-led audit of the current project and the next improvements that would make it more capable while preserving the offline-first design. It is a planning and verification reference, not a claim that every listed upgrade is already implemented.

**Audit baseline:** 2026-12-12. The local checkout is `D:\Project\solar_map`; OpenSpace 0.22.1 is imported as local ignored data. The external `D:\Project\OpenSpace-0.22.1` folder is read-only.

**Shipped after the audit:** per-view layer visibility controls, standard/high-detail planet map choice, close Solar System camera focus, animated catalog-scale travel, illustrated local wider-space rendering, and linear coordinate display were added. Solar System coordinates use AU directly; wider-space coordinates retain each source catalog’s native linear spacing, with per-catalog camera framing. Galaxy points use an instanced spiral mesh proxy; other catalog classes use procedural sprites. Planet display radii are enlarged for visibility, and catalogs with different units/frames are not treated as a unified physical coordinate system.

**Additional local-space controls:** a sampled OpenSpace Milky Way 3D point model, moving photographic sky dome choices, constellation boundaries, shower-radiant illustrations, satellite/universe object cards, distance measuring, UTC time-lapse, and WebM scene recording are now integrated. Wider-universe catalogs remain static snapshots where proper-motion data is absent; avoid presenting the background drift as measured object motion.

## What works today

- A localhost web app with Solar System, Wider Universe, satellite, local model-gallery, search, date selection, and a Data Library view.
- Offline Three.js runtime, local assets, local Python server, local SPICE/SGP4 dependencies, and offline Kepler fallback.
- Major-planet positions from DE430 plus locally propagated small-body element fallbacks; approximate Kepler parameters are available separately.
- OpenSpace SPECK point data, CSV OMM/TLE feeds, and GLB/glTF/FBX models are read through dedicated paths.
- The local OpenSpace bundle is excluded from Git. Public source history contains application code rather than the multi-gigabyte data payload.

The wording “full OpenSpace data” means the project has a local copy of the source directories. It does not mean Antariksha interprets every OpenSpace asset module. `.asset` files can describe rendering, transformations, data sources, and interaction behavior; copying an asset definition is not equivalent to implementing that behavior in this web app.

## Research findings that affect the roadmap

### Data freshness and coverage

- The current star catalog is described in its file as Gaia DR3/XHIP. ESA published Gaia DR4 documentation on 2026-11-30, with reference epoch J2017.5. DR4 is a clear improvement opportunity, but it is a large archive release and should be integrated as a bounded local sample with quality flags and a reproducible selection query, not as a purported full offline mirror. See the [official Gaia DR4 documentation](https://gea.esac.esa.int/archive/documentation/GDR4/).
- The current exoplanet file is an OpenSpace Digital Universe `.speck` host-system visualization catalog. NASA's Exoplanet Archive exposes a row-oriented `ps` table through TAP; its modern API superseded retired legacy confirmed/composite tables. These are different products and counts must not be compared as if they were the same unit. Add a separate NASA-derived planet table if the UI needs searchable one-row-per-planet records. See [NASA TAP usage](https://exoplanetarchive.ipac.caltech.edu/docs/TAP/usingTAP.html).
- Antariksha currently uses JPL DE430. NAIF's official planetary SPK directory lists DE442 from 2025-02-06, as well as technical notes and checksums. Evaluate DE442 with a checksum, target-coverage check, date-range check, and regression comparison before making it the default. Do not infer validity from a filename. See the [NAIF SPK directory](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/).
- Satellite positions depend on an object's element epoch. CelesTrak documents current OMM CSV/JSON/XML formats suitable for programmatic ingestion and larger identifiers. A refresh must replace local data deliberately and record retrieval time separately from element epoch. See the [CelesTrak format guide](https://celestrak.org/NORAD/documentation/gp-data-formats.php).
- OpenSpace data synchronization uses identifiers and versions to manage large files outside Git. Keep imported source versions and attribution discoverable; retain the data locally without committing giant payloads. See [OpenSpace data synchronization](https://docs.openspaceproject.com/releases-v0.22/building-content/asset-creation/data-synchronization/index.html).

### Rendering and interaction

- Three.js `InstancedMesh` reduces draw calls when rendering many copies of the same geometry. The official optimization guide also recommends reducing object/draw-call overhead for large scenes. This matters for rendering individual stars, satellites, and repeated markers. See [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh) and [Three.js optimization guide](https://threejs.org/manual/pages/optimize-lots-of-objects.html).
- The scene currently does expensive point-cloud raycasts during pointer movement for cursor feedback. Keep click selection, but avoid raycasting tens of thousands of universe/satellite points on every pointer move; use throttled/coarse picking or click-only picking and measure.
- Universe pages are parsed and accumulated in the browser. Appending pages currently rebuilds a combined point buffer and stores record objects for picking. For catalogs with millions of rows, use compact typed arrays/chunked buffers, a stable dataset-wide coordinate scale, and a deliberate memory ceiling. Do not independently normalize each page, because page boundaries would change apparent distances.
- The renderer caps pixel ratio at 2, which is a useful safety bound. A future quality menu should offer low/balanced/high presets, with balanced as default; account for device pixel ratio, point count, texture resolution, and GPU memory.
- Keep all large textures and optional models lazy-loaded. Dispose replaced geometry/material/texture resources. Show loading progress and a recoverable error rather than leaving a blank scene indefinitely.
- Consider migrating the render loop to `renderer.setAnimationLoop` and centralize resize/context-loss handling when touching the scene lifecycle; avoid unrelated rewrites without a measurable need. See [Three.js WebGLRenderer docs](https://threejs.org/docs/pages/WebGLRenderer).

## Prioritized work plan

| Priority | Work | Why it matters | Acceptance evidence |
| --- | --- | --- | --- |
| P0 | Make the satellite data date dynamic and show per-record epoch age consistently | Current response uses a hard-coded snapshot date; stale orbit elements can be mistaken for current tracking | API date derives from included element epochs or manifest; UI labels show stale records and explicitly say no live tracking |
| P0 | Add data manifest/index for every local file family | “Every data” is not auditable from counts and file paths alone | Manifest/API reports relative path, extension, byte size, source family, status (rendered/indexed/retained), license/source when known; never needs to scan all 15 GB on each request |
| P1 | Add DE442 as a separately selectable local ephemeris after validation | Newer official planetary solution is available; enables real data-model choice | Published checksum matches; supported target/date span is read from NAIF notes; SPICE results tested against DE430; active model/version is visible |
| P1 | Add curated Gaia DR4 nearby-star snapshot | Modernizes stellar catalog while keeping download manageable | Exact query, epoch, selection limits, flags, units, source release and SHA-256 saved; compare coverage/counts with DR3 without claiming full DR4 |
| P1 | Add NASA TAP exoplanet records as a separate dataset | Supplies individually searchable planet records and discovery/physical metadata | Use current `ps` or documented composite table; schema-validated query; planet-level records distinguish solution/reference and unknown values |
| P1 | Provide explicit, staged “refresh snapshot” tooling | Data can be updated while app remains offline by default | Opt-in tool writes to staging, validates and atomically promotes; failed refresh leaves previous snapshot intact; runtime makes no outbound calls |
| P1 | Optimize million-point scenes | Current page merge and raycasting can create memory and interaction bottlenecks | Record browser memory/frame-time baseline for 50k, 500k and largest available catalog; raycast cost no longer scales with every pointer move |
| P2 | Add quality controls and rendering diagnostics | Hardware differs; expensive default settings can make a capable UI feel broken | Low/balanced/high presets, selected point/texture counts, recoverable WebGL errors, accessible keyboard controls |
| P2 | Incremental OpenSpace importer audit report | Current importer is additive but gives no per-folder comparison or hash provenance | Report lists copied/skipped files and bytes; source is untouched; no automatic destination deletion |
| P2 | Broaden file browser and format capability labels | Present Data Library emphasizes asset definitions and dataset families | Search all extensions and make support explicit: rendered, parsed/indexed, downloadable/retained, or unknown; never label all content “available in 3D” |

## Product design and navigation recommendations

1. **Keep four clear workspaces:** Solar System, Wider Universe, Earth Orbit, and Model Gallery. Put data controls in a consistent left panel and facts/provenance in a right detail panel; keep the 3D canvas as the primary full-window surface.
2. **Make state explicit:** selected date/time and time scale, active ephemeris, frame, units, source release, local snapshot date, element age, and visual size exaggeration belong near the values they qualify.
3. **Make search scoped and visible:** search should say whether it searches objects, the current catalog, satellites, local files, or models. Provide a clear scope and result count.
4. **Give Data Library a capability badge per source:** “rendered in scene”, “parsed/searchable”, “indexed only”, and “retained source file”. This is the cleanest way to honor the request to preserve all source data without overclaiming format support.
5. **Add export only with provenance:** any generated CSV/JSON should include source and retrieval/model metadata, units, coordinate frame, time, and known approximations.
6. **Preserve accessible controls:** keyboard focus, visible focus styling, semantic labels, escape-to-close overlays, non-color-only status, and reduced-motion support.

## Optimization approach

Benchmark before optimizing. Use the same catalog, camera, resolution, and browser for before/after comparisons. Track initial load time, time to first interactive frame, frame time while orbiting, point selection latency, peak JS heap, GPU texture/model memory where available, and number of draw calls. Test at 50k, 500k, and a realistic large local catalog.

Recommended changes in sequence:

1. Remove repeated universe/satellite point raycasts from pointer-move cursor updates.
2. Avoid copying all accumulated points whenever a page arrives; store page chunks in typed arrays or chunk meshes and keep only selection metadata needed for visible points.
3. Compute and cache catalog-wide counts/bounds once per file version so pagination uses stable scale without reparsing the full catalog on every request.
4. Add instancing for repeated glyph geometry, and retain a `THREE.Points` path for catalogs that naturally map to one pixel per record.
5. Use adaptive point/texture budgets and lazy load; keep labels and expensive picking limited to the active/near-visible subset.
6. Verify cleanup on catalog switch and model replacement to avoid stale GPU allocations.

## Completion definition for a “whole universe” request

The phrase “whole universe” cannot mean a complete, offline, fully rendered copy of the observable universe: catalogs are finite, survey-bounded, heterogeneous, and have different epochs, units, selection functions, and licenses. A useful and honest goal is:

- keep all imported OpenSpace data in the local bundle;
- index every file and record provenance/license status when available;
- support a documented subset of formats with explicit parsers/renderers;
- expose catalog coverage, units, epochs, source, and uncertainty;
- add carefully bounded modern snapshots from primary scientific archives;
- keep refresh optional and the app functional offline;
- distinguish measured or catalogued positions from illustrative glyph sizes and other visual aids.

This is both more useful to learners and more scientifically defensible than a single unqualified “all data” label.

## Source links

- [OpenSpace v0.22 data synchronization](https://docs.openspaceproject.com/releases-v0.22/building-content/asset-creation/data-synchronization/index.html)
- [NAIF planetary SPK directory, technical comments and checksums](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/)
- [ESA Gaia DR4 documentation](https://gea.esac.esa.int/archive/documentation/GDR4/)
- [NASA Exoplanet Archive TAP guide](https://exoplanetarchive.ipac.caltech.edu/docs/TAP/usingTAP.html)
- [CelesTrak GP data formats](https://celestrak.org/NORAD/documentation/gp-data-formats.php)
- [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh)
- [Three.js optimization guide](https://threejs.org/manual/pages/optimize-lots-of-objects.html)
- [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer)
