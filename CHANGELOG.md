# Changelog

Project changes are recorded here and in the Git commit history. This file follows the structure of Keep a Changelog; dates use ISO `YYYY-MM-DD`.

## [1.2.0] - 2026-12-14

### Added
- **354-Card NASA & IAU Cosmic Encyclopedia (`data/v2_cards/`)**: Merged the standalone copyright-audited English card pack (`354` curated cards across Constellations, Stars, Deep-Sky Objects, Moons, Planets & Sun, Meteor Showers, and Exotica) plus `68` high-resolution NASA/JPL public-domain photos (`>= 500 px`), `89` clean IAU/Delporte vector constellation charts (`.svg`), and machine-verifiable `MEDIA_LICENSE_MANIFEST.json` attribution badges in Inspector cards.
- **3,188 Real J2000 Bright Stars & Constellation Star Names (`sky_catalog.json`)**: Indexed 3,188 real J2000 stars matched into all 89 IAU Delporte constellation boundaries, rendered in `B-V` spectral colors inside `skyAnchor`, clickable on the 3D canvas or via sleek hairline star pills (`Constellation star names` toggle in Solar, Universe, and Satellites modes), and linked inside Constellation Inspector cards as clickable star chips.
- **v1.2 APIs & Interactive Explorer**: Added `GET /api/v2/cards`, `GET /api/v2/sky-stars`, category scope tabs (`All 354 Cards`, `Constellations`, `Stars`, `Deep Sky`, `Moons`, `Showers`, `Planets & Sun`, `Exotica`) in the Objects drawer, universal encyclopedia search fallback, related-object jump chips, and all 10 annual meteor showers (`Delta Aquariids`, `Puppid-Velids`, `Ursids` completed).

### Fixed
- **Zero-Overlap Smart Radial & Quadrant Label Solver**: Eliminated center-pinned `[0,0]` label placement over planets, moons, stars, DSOs, and satellites. Pre-reserves projected 3D sphere radii (`DISPLAY_RADII_AU` + camera FOV + Saturn rings) and star exclusion boxes in `occupied`, places labels cleanly along 8 radial perimeter slots outside object centers (`right`, `tr`, `br`, `top`, `bottom`, `tl`, `bl`, `left`) across 3 concentric rings with viewport clamping, caps simultaneous sky star pills (`<= 26` with minimum screen spacing) to prevent clutter, and keeps clickable wide-sky constellation names translucent and unobstructed.

## [1.0.0] - 2026-12-13

### Added
- **Standalone v1.0 Packager & Cloud Deployment Kit**: Added `tools/build_v1_bundle.py` (`--profile full` ~1.25 GB curated standalone or `--profile lite`), `Dockerfile`, `.dockerignore`, `render.yaml`, `requirements.txt`, `Launch_Antariksha.bat`, `start.sh`, and `HOSTING.md`.
- **Antariksha Brand Identity**: Custom circular golden-ringed planetary app icon (`brand-icon.png`, `brand-icon-192.png`, matching `favicon.svg`), PWA `site.webmanifest`, aerospace display branding, and inline vector `ui-icon` glyphs throughout HUD controls.
- **Labeled Edge-Orb HUD & Responsive Fullscreen**: Permanent `.orb-label` capsules on all viewport-edge orbs, stacked mobile orb rows at `<= 760px` with zero overlap, full-bleed resize/fullscreen canvas handling (`setSize(w, h, false)`), and high-contrast Midnight/Daylight themes.
- **Expanded Catalogs, Selectors & Observatories**: Added 10 OpenSpace Digital Universe catalogs (34 total curated datasets), `/api/openspace/universe-names` named object picker, `#satelliteObjectSelect` with `ISS.fbx` & `tiangong.glb` opaque model choice, and 13 Indian cities/astronomical observatories (including Hanle IAO, Nainital ARIES, Kavalur VBO, Pune IUCAA, Ahmedabad PRL, Jaipur Jantar Mantar, Mount Abu).
- **Default Glass 95%, Belts, Zodiac & Meteor Fixes**: Set default Glass (`transparent`) at `95%` opacity across Solar System, Universe, and 3D Models, enabled High-detail `1×` textures, Jupiter Trojans, Oort Cloud, and Constellations on by default, rebuilt the sky-sphere + solar-plane Zodiac Belt with 12 clickable sector markers, fixed meteor radiant tangent arcs across the sky dome, and fixed single-click label selection.
- OpenSpace 3D Milky Way point-cloud catalog (10% local model sample), camera-following sky domes with H-alpha/visible/Planck/COBE maps, constellation boundary overlay, meteor-shower radiant illustrations, day/night interface theme, dynamic satellite/universe object cards, distance meter, and UTC time-lapse/WebM canvas recording.
- Full local orbital paths, optional selected-object trajectory trails with 30-day/1-year/10-year windows, and offline Milky Way H-alpha / Planck all-sky background choices.
- Linear distance rendering: Solar System positions use 1 scene unit per AU, wider-space points preserve native catalog coordinates, satellite altitudes scale linearly against the displayed Earth radius, and camera framing adapts to each dataset. Planet display sizes remain enlarged for clarity.
- Wider-universe rendering choice with local star, quasar, and nebula sprites plus instanced spiral-galaxy mesh proxies; selecting a catalog object opens its record and focuses the camera.
- Scene layer switches, a guided scale journey from the Solar System through nearby stars to galaxies/quasars, and a 1×/local high-detail planet map choice.
- Detailed data operations handbook and research-led UI/data/performance roadmap for future maintainers.
- Local model gallery that indexes and renders every bundled GLB, glTF, and FBX asset.
- Locally sourced planetary maps for Mercury, Venus, Earth, the Moon, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto.
- Read-only OpenSpace import script and repository quality workflow.
- Real 3D SGP4 orbital curve endpoint (`/api/openspace/satellite-orbits`), 3D ECI/ECEF velocity & Keplerian telemetry (`inclinationDeg`, `speedKmS`, `periodMinutes`, `apogeeKm`/`perigeeKm`, `eccentricity`, `raanDeg`, `argPerigeeDeg`), velocity-oriented 3D satellite fleet buses, nadir ground track/visibility footprint, and `3D orbital paths` layer control.
- Upgraded Solar System & Wider Universe 3D OpenSpace visualizations: textured rotating photosphere Sun with glare/corona, Earth day/night/ocean reflectance/height shaders & lat-lon grid, Mars normal relief & Phobos/Deimos GLB moons, Venus cloud layer, Jupiter Galilean & Saturn Titan/Enceladus orbiting moons, radially mapped Saturn rings, 1,100-body 3D faceted Asteroid Belt `InstancedMesh`, perspective depth attenuation across Universe catalogs, 23 real NOAO/Tully galaxy cutout textures oriented in Supergalactic->Galactic 3D space, 2K Milky Way spiral disk (`eso9845d-processed.png`), and 3D inspectable exoplanet/star/galaxy focus objects.
- Surface render mode selector (`Transparent Glass`, `Solid Model`, `OpenSpace Reference`) with smooth opacity control, zero-decay solar lighting so all outer planets render solid, alpha-masked clouds, solid FBX/GLB spacecraft materials, and complete planetary moon systems (Saturn, Uranus, Neptune's Triton, Pluto's Charon) plus all 8 bundled OpenSpace dwarf/minor worlds (`Vesta`, `Orcus`, `Haumea`, `Quaoar`, `Makemake`, `Gonggong`, `Eris`, `Sedna`).
- Full constellation modes (`3D stick figures`, `IAU 88 boundaries`, `Sky artwork plates`, `Zodiac belt highlight`), cosmic belt controls (`Main asteroid belt`, `Jupiter Trojans`, `Kuiper belt`, `Ecliptic zodiac band`, `Oort cloud envelope`), and all 24 curated Digital Universe catalogs (`White Dwarfs`, `Exoplanet Candidates`, `H II Regions`, `OB Associations`, `Abell Clusters`, `Superclusters`, `Cosmic Voids`, `WMAP CMB`).
- Edge-Orb HUD UI architecture (all windows minimized cleanly to viewport-edge balls by default, expanding smoothly with CSS container queries and fluid `clamp()` scaling across viewports), startup cosmic progress loader, and custom Antariksha orbital emblem branding.
- Public repository maintenance files, contribution guide, and issue templates.

### Changed
- Universe catalogs now use stable catalog bounds and scale-specific camera distances for smoother galaxy-to-deep-universe travel; Solar System focus can zoom close to planetary surfaces.
- Satellite snapshot date now derives from the latest loaded element epoch; universe and satellite point clouds no longer run hover raycasts on every pointer move.
- Rebranded the atlas as Antariksha.
- Public source history excludes the 15 GB OpenSpace data bundle; the complete bundle remains local and reproducible from an OpenSpace source folder.

### Fixed
- Adjusted Solar System planet display radii, Moon callout offset, and Saturn ring proportions so the Sun and Earth no longer swallow Mercury or the Moon, and enabled in-place position updates without rebuilding planet meshes/labels each tick.
- Rebuilt `styles.css` and HUD layout regions in `index.html` using CSS Grid/Flex with a header segmented workspace switcher, streamlined Quick Controls bar, sectioned Scene Options drawer (switch toggles, Sky Tone preset, Sky Dome Brightness slider, segmented theme control, and context-scoped observer/distance controls), and legible typography so panels and options stay organized without overlapping across desktop and mobile viewports.
- Converted Galactic and Supergalactic Digital Universe catalog coordinates to J2000 Equatorial for accurate RA/Dec and rise/set calculations, exposed true `Mpc`/`pc` catalog units, fixed 12 unmapped constellation names (`UMa`, `CMa`, `Ser1`/`Ser2`, etc.), aligned sky dome/constellation/meteor frames, and corrected `h2.speck` and `pn.speck` label parsing.
- Preserved camera framing during satellite propagation updates, catalog pagination, and style toggles; relaxed `maxPolarAngle` for full-sphere orbiting; wired `InstancedMesh` rendering for the galaxy catalog; synced Space Options with Scene Layers and motion controls; and added `AbortController` guards and epoch validation.
- Cached parsed satellite feeds and large `.speck` catalogs, optimized single-body `/api/trajectory` sampling with boundary clamping, restricted `AtlasHandler` static file serving to app assets, and added `tests/test_atlas.py` to CI.
- Resolved `Cannot access 'skySpinQuat' before initialization` startup TDZ error in `scene.js` by declaring shared quaternions, instanced pick attributes, and `METEOR_SHOWERS` prior to `createSolarScene` loop startup.
