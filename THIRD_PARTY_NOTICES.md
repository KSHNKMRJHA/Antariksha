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
| pyfive | 1.3.1 | BSD-3-Clause, © Jonathan J. Helmus and contributors (`engine/pyfive/LICENSE`) | Reads the lightning files of GOES (bundled, shortened) |
| Anek Latin (`web/ui/glass/anek.woff2`, `helper/ui/anek.woff2`) | variable | SIL Open Font License 1.1 (scripts.sil.org/OFL), © 2021 The Anek Project Authors | Letters of the Studio and the helper |
| Qwen3.5 4B, GGUF Q4_K_M | fetched on request | Apache 2.0, © Alibaba Cloud (GGUF file by Unsloth) | Language model of Tara; not part of the download |
| Tara's training, LoRA for Qwen3.5 4B | fetched on request | Apache 2.0, by the Antariksha project | Made with `tools/tara_train` from our own examples, plus general questions from Aya Dataset (Cohere Labs) and OASST2 (OpenAssistant), both Apache 2.0; changes how the model above answers |
| Qwen3-ASR 0.6B, GGUF Q8 | fetched on request | Apache 2.0, © Alibaba Cloud (GGUF files by ggml-org) | Speech model of Tara; not part of the download |
| Granite Embedding 97M multilingual r2 | fetched on request | Apache 2.0, © IBM | Search by meaning; not part of the download |
| llama.cpp | b13723, fetched on request | MIT, © The ggml authors | Runs the language model and the speech model on this PC |
| onnxruntime, tokenizers | fetched on request from PyPI | MIT, © Microsoft; Apache 2.0, © Hugging Face | Run the search model |
| Python | 3.10+ | PSF License | Runtime (not bundled) |

## Data

| Data | Source | Terms |
|---|---|---|
| DE430 planetary ephemeris; satellite kernels jup347/365, sat415/441/454/455, ura111/184, nep095/097/101xl/104, mar097, plu043 | NASA/JPL Solar System Dynamics, NAIF | US Government work, public domain in the US. Credit NASA/JPL. |
| Paths of Mangalyaan, Chandrayaan-2 and -3, Aditya-L1, Hayabusa2, Akatsuki, SLIM, Danuri, Hope and Tianwen-1 (`data/horizons/`, unchanged answers) | NASA/JPL Horizons, from ISRO, JAXA, KARI, UAE and NASA navigation data; Tianwen-1 from volunteer observers | US Government service, public domain in the US. Credit NASA/JPL Horizons. |
| Paths of Hera, Mars Express, Euclid, Didymos, Dimorphos and Phobos (`data/horizons/`, unchanged answers) | NASA/JPL Horizons, from ESA navigation data | Same as above. |
| Names on other worlds (`data/names/`, unchanged files, packed again) | IAU Gazetteer of Planetary Nomenclature, USGS Astrogeology Science Center | US Government work, public domain. |
| Maps of Ceres and Vesta (`data/worldmaps/`: the global photo mosaics of the Dawn mission, made smaller to 4,096 x 2,048 points, nothing else changed) | NASA/JPL-Caltech/UCLA/MPS/DLR/IDA, from the USGS Astrogeology Science Center: Ceres_Dawn_FC_DLR_global_59ppd_Feb2016 and Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd | Public domain. Credit as shown. |
| Orbits of the planets of other stars (`data/exoplanets/systems-exoplanetarchive.xml.gz`, unchanged file) | NASA Exoplanet Archive, run by Caltech under contract with NASA, through the Open Exoplanet Catalogue, © 2014 Open Exoplanet Catalogue | MIT License, text in the same folder. Credit the NASA Exoplanet Archive. |
| Tara's library (`user/tara/models/tara-library.db`, not part of the download): articles about space from the English Wikipedia, shortened to plain text in pieces; each answer names and links its articles | The authors of Wikipedia; files of `wikimedia/structured-wikipedia` on Hugging Face | CC BY-SA 4.0 (creativecommons.org/licenses/by-sa/4.0). The pieces in the library keep this licence. |
| Tara's library: launches, spacecraft and landings of all countries, chosen and shortened | Data from GCAT (J. McDowell, planet4589.org/space/gcat) | CC BY 4.0 |
| Landings and impacts on other worlds (`data/landings/`) and what each satellite is for (`data/satellites/psatcat.tsv.gz`), both unchanged files | Jonathan McDowell, General Catalog of Artificial Space Objects, planet4589.org/space/gcat | CC BY 4.0 |
| Full-size colour and height maps of the Moon (read from NASA, or downloaded into `data/moonmap/`) | NASA's Scientific Visualization Studio, CGI Moon Kit (Ernie Wright, Noah Petro); Lunar Reconnaissance Orbiter LROC and LOLA teams | NASA media, free to use with credit. |
| Space right now: solar wind, aurora, Kp, flares, sunspots (asked live, not included) | NOAA Space Weather Prediction Center | US Government work, public domain in the US. Credit NOAA SWPC. |
| Space right now: asteroid flybys and fireballs (asked live, not included) | NASA/JPL Center for Near Earth Object Studies | US Government service. Credit NASA/JPL. |
| Space right now: pictures of the Sun (asked live, not included) | NASA/SDO and the AIA, EVE, and HMI science teams | Free to use with this credit. |
| Space right now: pictures of the Earth and yesterday's clouds (asked live, not included) | NASA EPIC team; NASA Global Imagery Browse Services (GIBS), VIIRS on NOAA-20 | Open NASA data. Credit as shown. |
| Stars (`data/gaia/`) | ESA/Gaia/DPAC, Gaia Data Release 4 (2026); ESA, The Hipparcos and Tycho Catalogues (1997) and the new Hipparcos reduction (F. van Leeuwen, 2007), all from ESA's Gaia Archive | CC BY-NC 3.0 IGO: credit ESA/Gaia/DPAC, non-commercial use only. The Studio works out V and B-V for stars that only Gaia measured, and distances from the parallaxes. This work has made use of data from the European Space Agency (ESA) mission Gaia (https://www.cosmos.esa.int/gaia), processed by the Gaia Data Processing and Analysis Consortium (DPAC). |
| Asteroids we are watching (asked live, not included) | NASA/JPL Center for Near Earth Object Studies, Sentry | US Government work, public domain. Credit: NASA/JPL-Caltech |
| 3D models of landers and rovers (`data/models/`, unchanged files) | NASA 3D Resources | Free to use under NASA's media guidelines |
| Photos of Chandrayaan-3, Mars Orbiter Mission and Aditya-L1 (`data/isro/`, unchanged files; the small copies in `small/` are ours) | ISRO, isro.gov.in; the pictures of the Sun: ISRO, IUCAA and the SUIT team | May be reproduced free of charge with the source acknowledged, accurately and not in a misleading way (ISRO copyright policy) |
| Twelve pictures of Webb and Hubble (`data/pictures/`, ESA's publication files unchanged; the originals are fetched from ESA when asked for; the credit of each is in `data/pictures/index.json` and beside the picture) | ESA/Webb and ESA/Hubble, with NASA, CSA, STScI and the teams named | CC BY 4.0 |
| First pictures of the Nancy Grace Roman Space Telescope (`data/pictures/`; the small copies in `small/` and `preview/` are ours; the clip is NASA's, unchanged; the good size and the originals, NASA's files unchanged, are fetched when asked for, from `studio-roman` of our data repository or from NASA; the credit of each is in `data/pictures/index.json` and beside the picture) | NASA, STScI, Caltech/IPAC, JPL and the people named | Free to use with credit to NASA and STScI (stsci.edu/copyright, NASA's media guidelines). No endorsement by NASA is implied. |
| Landing sites of Chandrayaan-3 and Chang'e-6 (`data/ground/`: heights and photos cut from the originals without loss, the land around averaged) | NASA/GSFC/Arizona State University/Intuitive Machines, LRO Camera, products NAC_DTM_VIKRAMSITE1 and NAC_DTM_CHANGE6 | Public domain |
| Lunar south pole (`data/ground/southpole/`: heights at 40 m without loss, wider land averaged, map of permanent shadow) | NASA LRO, LOLA: Barker et al. 2023, Planet. Sci. J. 4, 183, doi.org/10.60903/gsfcpgda-lola-spole | Public domain, please cite |
| Star names and designations (`data/gaia/names.json.gz`) | d3-celestial, © 2015 Olaf Frohn | BSD 3-Clause, text below |
| Digital Universe catalogs (galaxies, SDSS, 2MASS, white dwarfs …; stars only as a fallback) | AMNH Hayden Planetarium, via OpenSpace | Attribution required; non-commercial and educational use. Check the AMNH terms before any commercial use. |
| Milky Way panorama behind the stars, and the sky in the pictures of the start and the end, `web/ui/glass/start.webp` and `night.webp` (made from it and from NASA's Blue Marble and city lights by `tools/start_picture.py`) | Axel Mellinger, All-Sky Milky Way Panorama, via OpenSpace; Earth: NASA | © Axel Mellinger, credit required. Ask him before any commercial use. |
| Milky Way RGBA volume and points | National Astronomical Observatory of Japan (NAOJ) simulation, via OpenSpace | Attribution "NAOJ / OpenSpace" |
| Planet and moon textures, imagery | NASA, JPL, USGS, ESA, STScI, ESO (eso9845d) via OpenSpace | NASA media is public domain. ESO images are CC BY 4.0 (credit ESO). |
| Satellite element sets and satellite catalogue (owners, launch dates) | CelesTrak (T.S. Kelso) | Free use with attribution |
| Maps of the Earth: rain, sea, ice, snow, plants, soil, dust, gas (asked live, not included) | NASA GIBS, from GPM IMERG, GHRSST MUR, VIIRS, MODIS, SMAP, AIRS | Free use. "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS)." |
| Pictures of Meteosat and the clouds of the whole world (asked live, not included) | EUMETSAT | Contains EUMETSAT data, shown with credit under the EUMETSAT data policy |
| Fires of the last day (asked live, not included) | NASA FIRMS, VIIRS on NOAA-20 and NOAA-21 | Free use. Credit NASA FIRMS. |
| Lightning, X-rays, protons, electrons, magnetic field, aurora and solar wind films (asked live, not included) | NOAA GOES-18 and GOES-19, NOAA SWPC; SOHO LASCO by ESA and NASA | US Government work, public domain in the US. Credit NOAA; SOHO (ESA and NASA). |
| Films of the Sun (asked live, not included) | NASA Solar Dynamics Observatory and the AIA and HMI science teams | Free use with credit |
| Sounds of space (asked live, not included) | University of Iowa, D. Gurnett and W. Kurth | CC BY 4.0 |
| Radio recordings of satellites (asked live, not included) | SatNOGS network, Libre Space Foundation and its volunteers | CC BY-SA 4.0 |
| Radar pictures (asked live, not included) | Capella Space Open Data | CC BY 4.0 |
| Very sharp pictures (asked live, not included) | Vantor (Maxar) Open Data Program | CC BY-NC 4.0, not for commercial use |
| Station video | Sen and NASA, played by YouTube's own player | Shown, not copied |
| Constellation boundaries | IAU (Delporte 1930) | Public domain |
| Nakshatra / rashi / tithi definitions | Classical Indian astronomy (Surya Siddhanta tradition) | Public domain knowledge; Lahiri ayanamsa per the Indian Calendar Reform Committee (1955) |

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

## d3-celestial licence (BSD 3-Clause), for the star names

```
Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## 7-Zip 26.06 (Antariksha Helper only)

`AntarikshaHelper.exe` contains the unmodified console program `7za.exe`, Copyright (C) 1999-2026 Igor Pavlov,
under the GNU LGPL and, for some code, the BSD 2-clause and 3-clause licences. Full text:
[helper/assets/7-Zip-License.txt](helper/assets/7-Zip-License.txt). Source code: <https://www.7-zip.org/>.
The helper also uses go-webview2, go-winloader (MIT and ISC style licences) and golang.org/x/sys (BSD-3-Clause).
