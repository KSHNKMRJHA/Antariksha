# Changelog

Project changes are recorded here and in the Git commit history. This file follows the structure of Keep a Changelog; dates use ISO `YYYY-MM-DD`.

## [Unreleased]

### Added
- Full local orbital paths, optional selected-object trajectory trails with 30-day/1-year/10-year windows, and offline Milky Way H-alpha / Planck all-sky background choices.
- Linear distance rendering: Solar System positions use 1 scene unit per AU, wider-space points preserve native catalog coordinates, satellite altitudes scale linearly against the displayed Earth radius, and camera framing adapts to each dataset. Planet display sizes remain enlarged for clarity.
- Wider-universe rendering choice with local star, quasar, and nebula sprites plus instanced spiral-galaxy mesh proxies; selecting a catalog object opens its record and focuses the camera.
- Scene layer switches, a guided scale journey from the Solar System through nearby stars to galaxies/quasars, and a 1×/local high-detail planet map choice.
- Detailed data operations handbook and research-led UI/data/performance roadmap for future maintainers.
- Local model gallery that indexes and renders every bundled GLB, glTF, and FBX asset.
- Locally sourced planetary maps for Mercury, Venus, Earth, the Moon, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto.
- Read-only OpenSpace import script and repository quality workflow.
- Public repository maintenance files, contribution guide, and issue templates.

### Changed
- Universe catalogs now use stable catalog bounds and scale-specific camera distances for smoother galaxy-to-deep-universe travel; Solar System focus can zoom close to planetary surfaces.
- Satellite snapshot date now derives from the latest loaded element epoch; universe and satellite point clouds no longer run hover raycasts on every pointer move.
- Rebranded the atlas as Antariksha.
- Public source history excludes the 15 GB OpenSpace data bundle; the complete bundle remains local and reproducible from an OpenSpace source folder.
