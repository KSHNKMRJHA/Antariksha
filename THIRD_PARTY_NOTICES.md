# Antariksha Studio — third-party notices

Antariksha Studio is MIT-licensed, © 2026 Kishan J. (KSHNKMRJHA). See `LICENSE`.
It bundles or uses the components below. Each one keeps its own licence. The full
texts appear in the app under **Studio → Open source**, in `vendor/` and here.

## Code bundled or re-implemented

| Component | Version | Licence | How Antariksha uses it |
|---|---|---|---|
| three.js | r172 | MIT, © 2010-2024 three.js authors | WebGL2 renderer, loaders, OrbitControls (`vendor/three`) |
| OpenSpace | 0.22.1 | MIT, © 2014-2026 OpenSpace contributors | Data-pack layout, asset parameters and the Milky Way ray-cast *method* (emission + dust-tint absorption from `galaxyraycast.glsl`, re-implemented in `web/wow.js`). Volume size and orientation come from `scene/milkyway/milkyway/volume.asset`. |
| NumPy | 2.5.5 | BSD-3-Clause | Array maths, volume downsampling (bundled wheel) |
| python-sgp4 | 2.27 | MIT, © Brandon Rhodes | Satellite propagation (bundled wheel) |
| SpiceyPy | 8.4.0 | MIT, © Andrew Annex | Python wrapper for NAIF CSPICE (bundled wheel) |
| NAIF CSPICE | N0067 | NAIF rules: free to use and redistribute, no warranty | Ephemeris engine inside SpiceyPy |
| Python | 3.10+ | PSF License | Runtime (not bundled) |

## Data

| Data | Source | Terms |
|---|---|---|
| DE430 planetary ephemeris; satellite kernels jup347/365, sat415/441/454/455, ura111/184, nep095/097/101xl/104, mar097, plu043 | NASA/JPL Solar System Dynamics, NAIF | US Government work, public domain in the US. Credit NASA/JPL. |
| Digital Universe catalogs (stars, galaxies, SDSS, 2MASS …) | AMNH Hayden Planetarium, via OpenSpace | Attribution required; non-commercial and educational use. Check the AMNH terms before any commercial use. |
| Milky Way RGBA volume and points | National Astronomical Observatory of Japan (NAOJ) simulation, via OpenSpace | Attribution "NAOJ / OpenSpace" |
| Planet and moon textures, imagery | NASA, JPL, USGS, ESA, STScI, ESO (eso9845d) via OpenSpace | NASA media is public domain. ESO images are CC BY 4.0 (credit ESO). |
| Satellite element sets | CelesTrak (T.S. Kelso) | Free use with attribution |
| Constellation boundaries | IAU (Delporte 1930) | Public domain |
| Nakshatra / rashi / tithi definitions | Classical Indian astronomy (Surya Siddhanta tradition) | Public domain knowledge; Lahiri ayanamsa per the Indian Calendar Reform Committee (1955) |

## Ideas studied, code never copied

The following projects are copyleft or proprietary. Antariksha learned from their UX ideas, and every
feature was written from scratch from published astronomy, not from their source:

- Stellarium and Stellarium Web Engine (GPL-2.0+ / AGPL-3.0): magnitude-limited labels, sky cultures
- Celestia (GPL-2.0): "go to" travel, catalog add-ons
- Gaia Sky (MPL-2.0): octree LOD, cinematic camera
- KeepTrack (AGPL-3.0) and Stuff in Space: satellite swarms, pass prediction
- Sky Map v2 (GPL-3.0, branding reserved): sensor AR pointing
- NASA Eyes, SpaceEngine, Solar System Scope (proprietary): time bar, storytelling, cinematic look

Eclipse, Galilean-event and panchang computations are original code over SPICE state vectors.

---

## OpenSpace licence (MIT)

```
Copyright (c) 2014-2026 OpenSpace contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this
software and associated documentation files (the "Software"), to deal in the Software
without restriction, including without limitation the rights to use, copy, modify,
merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice shall be included in all copies
or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE
OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

The three.js, NumPy, sgp4 and SpiceyPy licence texts ship unchanged in `vendor/three/LICENSE` and
`vendor/python/*.dist-info/licenses/`. The Studio serves them at `/api/studio/licenses`.
