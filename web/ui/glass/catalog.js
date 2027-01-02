// Every place, button and option of the Studio, once. The rail, the View card, Settings and search are
// all drawn from these lists, so an option has one home and can't be missing from search.
//   was: the name it had before the new layout, so that search still finds it by its old name
//   get / set: where the value really lives (studio settings, the 3D picture, or a control of the program)
import { LANGUAGES } from "/ui/i18n.js";

const A = () => window.__antariksha, S = () => window.__antarikshaStudio, $ = (id) => document.getElementById(id);
const pref = (key) => ({ get: () => S().prefs[key], set: (v) => S().setPref(key, v) });
const V = () => window.__antarikshaVoice;
const voice = (key) => ({ get: () => V()?.options.get(key), set: (v) => V()?.options.set(key, v) });
const layer = (id) => ({ keep: true, get: () => Boolean(A().getLayer(id)), set: (v) => A().setLayer(id, v) });
const orbit = (id) => ({ get: () => (id === "all" ? A().getOrbits().all : A().getOrbits().categories[id] !== false), set: (v) => A().setOrbits(id, v) });
const fire = (el, type = "change") => el?.dispatchEvent(new Event(type, { bubbles: true }));
const tickbox = (id) => ({ keep: true, get: () => Boolean($(id)?.checked), set: (v) => { const n = $(id); if (n && n.checked !== v) { n.checked = v; fire(n); } } });
const choice = (id) => ({ keep: true, get: () => $(id)?.value, set: (v) => { const n = $(id); if (n) { n.value = v; fire(n); } } });
const range = (id, type = "input") => ({ keep: true, get: () => Number($(id)?.value), set: (v) => { const n = $(id); if (n) { n.value = v; fire(n, type); } } });
/** Values that Tara keeps on this PC (engine/tara_memory.py). */
const mind = (key) => ({ get: () => window.__antarikshaTara?.mind[key], set: (v) => window.__antarikshaTara?.setMind(key, v) });
/** Far from the Sun the map of the sky hides by itself (scene.js); the switch says so. */
const mapHidden = () => A().scene?.skyMapHidden ? "Hidden here. These shapes are only true near the Sun." : "";
const meteorsHidden = () => A().scene?.meteorsHidden ? "Hidden here. Meteors fall through the air of the Earth: go to Earth to see them." : "";
const pc = (v) => `${Math.round(v * 100)}%`;

export const TABS = [
  ["worlds", "Worlds", "Planets, moons and spacecraft"],
  ["sky", "Sky", "Satellites, constellations, eclipses"],
  ["universe", "Universe", "Stars, galaxies and beyond"],
  ["history", "History", "From the Big Bang to the far future"],
  ["library", "Library", "Pictures, films and what you saved"],
];

// run: "act:x" starts something, "win:x" opens a window, "uni:x" a catalogue
export const PLACES = {
  worlds: [
    { n: "Solar System", key: "Home", was: "Solar System tab, reset camera", run: "act:home" },
    { n: "Moon explorer", key: "M", was: "Moons tab, moon systems", run: "act:explorer", h: "423 moons on their real orbits" },
    { n: "Spacecraft missions", key: "V", was: "Spectacle: missions, trajectories", run: "act:missions", h: "Fly along, step by step" },
    { n: "Place names on worlds", key: "K", was: "Names on other worlds, sharp Moon", run: "act:worlds", h: "Craters, seas and mountains on 50 worlds" },
    { n: "The Moon's ground", find: "landing site in 3D, Vikram, Shiv Shakti, Chang'e-6, dark craters, south pole, Shackleton, permanent shadow, Danuri", run: "act:ground", h: "Two landing sites and the dark craters of the south pole" },
    { n: "Spacecraft in 3D", was: "3D Models tab, model gallery", run: "act:models", h: "Turn them around, close up" },
    { n: "Compare and measure", key: "I", was: "Instruments: distance, worlds, orbits, units", run: "act:instruments" },
    { n: "List of all worlds", was: "Selected objects, filter, object types, encyclopedia", run: "win:list" },
  ],
  sky: [
    { n: "Earth and its satellites", was: "Satellites tab, Earth Orbit", run: "act:satellites", h: "17,000 of them, where they are now" },
    { n: "Find a satellite", was: "filter, orbit group, country, satellite name, ISS, Starlink", run: "act:satfilter", tell: "only the window for choosing by hand", h: "By country, purpose, orbit or name" },
    { n: "Satellite dashboard", find: "CelesTrak groups, Starlink, GPS, weather, debris, in sunlight, shadow, map, list, table, TLE", run: "win:dashboard", h: "46 groups, a map and a list beside the 3D view" },
    { n: "Maps of the Earth", find: "rain, sea temperature, ice, snow, dust, vegetation, soil, carbon monoxide, fires, lightning, GIBS", run: "win:maps", h: "Rain, sea, ice, dust, fires and lightning on the globe" },
    { n: "Pictures from satellites", was: "feed, camera, live view, weather, GOES, EPIC, SDO", run: "win:feeds", h: "Live feed: the newest views of Earth and the Sun" },
    { n: "Live from space", find: "Sun film, SDO, solar flare, X-ray, protons, whistlers, SatNOGS, radio, SAR, sharp picture, 30 cm", run: "live:films", h: "Sun films, sounds, radio, radar and very sharp pictures" },
    { n: "Station video and ISRO weather", find: "browser, Sen 4K, ISS live, camera, MOSDAC, INSAT, monsoon, rain radar", run: "web:sen", h: "Sen's 4K cameras and the pages of ISRO" },
    { n: "Constellations", was: "Constellation overlay, encyclopedia", run: "win:constellations", h: "All 88, with their stars" },
    { n: "Space right now", key: "W", was: "Spectacle: live data, solar wind, aurora", find: "asteroid risk list, Sentry, Torino scale, impact", run: "act:spacenow", h: "Sun, aurora, asteroids and Earth, live" },
    { n: "Eclipses and events", key: "E", was: "Instruments: events", run: "tool:events" },
    { n: "Panchang", was: "Instruments: panchang", run: "tool:panchang" },
    { n: "Almanac, 1850 to 2150", was: "Instruments: almanac", run: "tool:almanac" },
    { n: "When does it rise?", was: "rise and set, sky view", run: "win:rise", h: "Sun, Moon and planets for your place" },
  ],
  universe: [
    { n: "Stars around us", was: "Catalogue dataset: nearby stars, Gaia, Hipparcos", run: "uni:stars" },
    { n: "Milky Way", was: "Volumetric Milky Way, galaxy", run: "act:galaxy" },
    { n: "Planets of other stars", was: "Exoplanets", run: "uni:exoplanets" },
    { n: "Neighbour galaxies", was: "Catalogue dataset: Tully galaxies", run: "uni:galaxies" },
    { n: "The far universe", was: "Catalogue dataset: quasars, SDSS", run: "uni:quasars" },
    { n: "All 34 catalogues", was: "Explore panel: catalog dataset, select object name", run: "win:catalogues" },
    { n: "Zoom journey", key: "J", was: "Cosmic zoom journey, scale jump, travel", run: "act:journey" },
    { n: "Follow the light", key: "R", was: "Light-travel sphere", run: "act:light" },
  ],
  history: [
    { n: "Cosmic History", key: "B", was: "Cosmos tab, documentary, Big Bang", run: "act:cosmos", h: "From the Big Bang to the far future" },
  ],
  library: [
    { n: "Tara", key: "Q", find: "smart, AI, assistant, ask, chat, question, viewer, plan, exploration, flight, path, route, tour", run: "tara:ask", h: "Chat, pictures and data, and plans for explorations and flights" },
    { n: "Call Tara", find: "voice, speak, talk, microphone, phone", run: "tara:call", h: "Talk to her with your voice, she answers aloud" },
    { n: "Learn step by step", find: "lessons, quiz, topics, school, beginner", run: "tara:learn", h: "Twelve subjects with a short quiz" },
    { n: "Tonight for you", find: "planets in the sky tonight, recommendation, suggestion", run: "tara:you", h: "What is up, what is new, what to see next" },
    { n: "NASA picture of the day", key: "G", was: "APOD gallery", run: "act:gallery", h: "One for each day since 1995" },
    { n: "Photos from ISRO", find: "ISRO gallery, Chandrayaan-3, Vikram, Pragyan, Mangalyaan, Aditya-L1", run: "act:isro", h: "Chandrayaan-3, Mars and the Sun" },
    { n: "Space telescopes, up close", was: "Webb and Hubble", find: "deep zoom, Nancy Grace Roman, James Webb, Hubble, nebula, galaxy, Pillars of Creation, Andromeda", run: "act:deepzoom", h: "Go into large pictures of Roman, Webb and Hubble" },
    { n: "My pictures", was: "Snapshots folder", run: "act:open-captures" },
    { n: "Satellite downloads", find: "raw data, NetCDF, CSV, storage, delete by itself, clean up", run: "win:downloads", h: "What you saved, and raw data" },
    { n: "Saved views", was: "Settings: save view, bookmarks", run: "win:saved" },
    { n: "Record a film", was: "REC, record canvas, WebM", run: "act:record" },
    { n: "Sources and data", was: "Data library", run: "win:sources" },
  ],
};

// Controls. t: sw switch, seg one of a few, sel one of many, sl slider, btn button. on: views where it does something.
const SOLAR = ["solar"], UNI = ["universe"], SAT = ["satellites"], SPACE = ["solar", "universe", "satellites"];
export const VIEW = [
  ["Show", [
    { id: "names", n: "Names", tell: "labels of planets, moons, stars, of everything", t: "sw", key: "L", was: "Names and labels", ...layer("labels") },
    { id: "orbits", n: "Orbits", tell: "the lines (kaksha) on which worlds move", t: "sw", on: ["solar", "satellites"], live: () => A().getMode() === "solar" ? "The distances are true. The worlds themselves are drawn much larger, so that you can see them." : "", was: "Show orbits (all)", ...orbit("all"), more: [
      { id: "o-planets", n: "Planets", t: "sw", ...orbit("planets") }, { id: "o-dwarfs", n: "Dwarf planets", t: "sw", ...orbit("dwarfs") },
      { id: "o-small", n: "Asteroids and comets", t: "sw", ...orbit("smallBodies") }, { id: "o-moons", n: "Moons", t: "sw", ...orbit("moons") }, { id: "o-sat", n: "Satellites", t: "sw", ...orbit("satellites") }] },
    { id: "paths", n: "Spacecraft paths", t: "sw", on: SOLAR, was: "Show trajectories (all)", ...tickbox("trajectoryAll"), more: [
      { id: "p-sel", n: "Path of the world I picked", t: "sw", was: "Selected object's path", ...tickbox("trajectorySelected") },
      { id: "p-win", n: "Length of that path", t: "seg", o: [["30", "30 days"], ["365", "1 year"], ["3650", "10 years"]], was: "Trajectory history", ...choice("trajectoryWindow") }] },
    { id: "belt", n: "Asteroid belt", t: "sw", on: SOLAR, h: "Drawn: the dots are not single asteroids", was: "Main asteroid belt", ...layer("asteroidBelt") },
    { id: "trojans", n: "Jupiter's Trojans", t: "sw", on: SOLAR, h: "Drawn: two groups, before and behind Jupiter", was: "Trojans L4 L5", ...layer("trojans") },
    { id: "kuiper", n: "Kuiper belt", t: "sw", on: SOLAR, h: "Drawn: the dots are not single worlds", ...layer("kuiperBelt") },
    { id: "oort", n: "Oort cloud", t: "sw", on: SOLAR, h: "Drawn much closer: the real one begins about 2,000 AU from the Sun", was: "Oort cloud envelope", ...layer("oortCloud") },
    { id: "points", n: "Stars and galaxies of the catalogue", t: "sw", on: UNI, was: "Catalog objects", ...layer("catalogPoints") },
    { id: "gridlines", n: "Distance grid", t: "sw", on: UNI, was: "Coordinate grid", ...layer("referenceGrid") },
    { id: "earth", n: "Earth", t: "sw", on: SAT, was: "Earth globe", ...layer("earth") },
    { id: "clouds", n: "Clouds on Earth", t: "sw", on: SAT, was: "Cloud layer", ...layer("clouds") },
    { id: "sats", n: "Satellites", tell: "the satellites themselves", t: "sw", on: SAT, was: "Satellite markers", ...layer("satellitePoints") },
    { id: "shade", n: "Darker in Earth's shadow", t: "sw", on: SAT, was: "sunlight, eclipse, shadow of the Earth", keep: true, get: () => A().scene.satelliteShade, set: (v) => A().scene.setSatelliteShade(v) },
    { id: "craft", n: "Space stations in 3D", tell: "the ISS and other stations close to Earth", t: "sw", on: SAT, was: "ISS / Tiangong models", ...layer("spacecraft"), keep: false },
    { id: "mplace", n: "Behind the spacecraft", t: "sel", on: ["models"], o: [["stars", "Stars"], ["earth", "Earth"], ["moon", "Moon"], ["mars", "Mars"], ["jupiter", "Jupiter"], ["saturn", "Saturn"], ["sun", "Sun"], ["planets", "Solar System, not to scale"], ["plain", "Plain"]], was: "background, backdrop of 3D models", keep: true, get: () => A().scene.modelPlace, set: (v) => A().scene.setModelPlace(v) },
    { id: "mturn", n: "Turn by itself", t: "sw", on: ["models"], was: "auto rotate, spin the model", keep: true, get: () => A().scene.modelTurn, set: (v) => A().scene.setModelTurn(v) },
    { id: "stage", n: "Floor under the model", t: "sw", on: ["models"], was: "Inspection stage", ...layer("modelGrid") },
  ]],
  ["Sky", [
    { id: "stars", n: "Stars", t: "sw", on: SPACE, was: "3D starfield", ...layer("starfield") },
    { id: "figures", n: "Constellations", tell: "star patterns of the sky, all parts of them", t: "sw", on: SPACE, live: mapHidden, was: "Constellation overlay", ...layer("constellations"), more: [
      { id: "c-lines", n: "Lines", tell: "only the lines between the stars", t: "sw", was: "3D stick figures", ...tickbox("constellationFigures") }, { id: "c-names", n: "Names", tell: "only the names of constellations", t: "sw", ...layer("constellationLabels") },
      { id: "c-stars", n: "Star names", tell: "only the names of single stars", t: "sw", ...layer("constellationStars") }, { id: "c-art", n: "Drawings", t: "sw", was: "Sky artwork plates", ...tickbox("constellationArtwork") },
      { id: "c-bound", n: "Borders", t: "sw", was: "IAU 88 boundaries", ...tickbox("constellationBoundaries") }, { id: "c-zod", n: "Only the zodiac", t: "sw", was: "Zodiac belt highlight", ...tickbox("constellationZodiacOnly") }] },
    { id: "zodiac", n: "Zodiac band", t: "sw", on: SPACE, h: "Signs are twelve equal parts, not the constellations of the same name. Months: where Earth stands, seen from the Sun. From Earth, the Sun is on the opposite side.", live: mapHidden, was: "Ecliptic zodiac band, 12 signs", ...layer("eclipticBand") },
    { id: "nak", n: "27 nakshatras", t: "sw", on: SOLAR, was: "Nakshatra ring, lunar mansions", ...pref("nakshatraRing") },
    { id: "meteors", n: "Meteor shower", t: "sel", on: SPACE, live: meteorsHidden, was: "Meteor radiant", o: [["off", "Off"], ["quadrantids", "Quadrantids, January"], ["lyrids", "Lyrids, April"], ["eta-aquariids", "Eta Aquariids, May"], ["delta-aquariids", "Delta Aquariids, July"], ["perseids", "Perseids, August"], ["orionids", "Orionids, October"], ["leonids", "Leonids, November"], ["puppid-velids", "Puppid-Velids, December"], ["geminids", "Geminids, December"], ["ursids", "Ursids, December"]], ...choice("meteorShower") },
    { id: "skymap", n: "Sky picture", t: "sel", on: SPACE, was: "Local universe sky background, survey", o: [["visible", "Milky Way, as the eye sees it"], ["milkyway", "Milky Way in hydrogen light"], ["planck", "Afterglow of the Big Bang, Planck"], ["cobe", "Afterglow of the Big Bang, COBE"], ["stars", "Only stars"]], ...choice("skyBackground") },
    { id: "skybright", n: "Brightness of the sky", tell: "only the empty background, not the worlds", t: "sl", on: SPACE, min: 0.2, max: 1.6, step: 0.05, f: pc, was: "Sky brightness", ...range("skyBrightness") },
    { id: "skytone", n: "Colour of the sky", t: "sel", on: SPACE, was: "Sky tone, backdrop", o: [["night", "Deep night"], ["midnight", "Midnight blue"], ["violet", "Violet"], ["warm", "Warm"], ["daylight", "Daylight blue"]], ...choice("skyMood") },
  ]],
  ["Surface", [
    { id: "surface", n: "Planets look", tell: "how the planets are drawn", t: "seg", o: [["reference", "Real"], ["transparent", "See-through"], ["solid", "Plain"]], was: "Glass, Solid, OpenSpace, transparent cutaway", keep: true, get: () => $("renderMode")?.value, set: (v) => { const n = $("renderMode"); n.value = v; fire(n); } },
    { id: "opacity", n: "How solid", t: "sl", min: 0.2, max: 1, step: 0.05, f: pc, h: "Below 100% you look inside", was: "Object opacity", ...range("modelOpacity"), keep: false },
    { id: "detail", n: "Sharp surface maps", t: "sw", was: "Surface detail 1x, texture", keep: true, get: () => $("textureDetail")?.value !== "base", set: (v) => { const n = $("textureDetail"); n.value = v ? "high" : "base"; fire(n); } },
    { id: "catstyle", n: "Stars and galaxies look", t: "seg", o: [["illustrated", "Pictures"], ["simple", "Dots"]], was: "Marker style, wider-space object rendering", ...choice("catalogStyle") },
  ]],
  ["Names", [
    { id: "n-style", n: "Style", tell: "how the names look", t: "seg", o: [["minimal", "Plain"], ["pill", "Pill"], ["bracket", "Corners"]], was: "Label style: minimal, pill, reticle", ...pref("labelStyle") },
    { id: "n-size", n: "Size", tell: "size of the names in space", t: "sl", min: 0.75, max: 1.5, step: 0.05, f: pc, was: "Label size", ...pref("labelScale") },
    { id: "n-many", n: "How many", tell: "more or fewer names", t: "seg", o: [["minimal", "Few"], ["balanced", "Some"], ["all", "All"]], was: "Label density, declutter", ...pref("labelDensity") },
    { id: "n-sub", n: "Type and distance under the name", t: "sw", was: "Subtitles", ...pref("labelSubtitles") },
  ]],
];

const lab = (n) => String(n || "").split("·")[0].trim();
export const SETTINGS = [
  ["Look", [
    { id: "theme", n: "Colour", t: "swatch", key: "T", h: "Also colours the space behind", was: "Theme", o: [["deep", "Night sky", "#ffc457", "#0a1020"], ["saffron", "Saffron", "#ff9f45", "#3a1a08"], ["aurora", "Aurora", "#63e0bd", "#063a33"], ["graphite", "Graphite", "#e8eaee", "#2a2c31"], ["nightvision", "Red light", "#ff6a58", "#330705"]], ...pref("theme") },
    { id: "glass", n: "Glass", t: "seg", o: [["full", "Full glass"], ["light", "Light glass"]], h: "Light glass uses less power", was: "Glass opacity, transparent", ...pref("glassMode") },
    { id: "clear", n: "How clear the glass is", t: "sl", min: 0, max: 1, step: 0.05, f: pc, was: "Panel opacity, transparency", ...pref("glassClear") },
    { id: "day", n: "Daylight", t: "sw", keep: true, h: "A light screen for a bright room", was: "Daylight atlas, daylight sky", get: () => document.body.dataset.theme === "day", set: (v) => { const n = $("sceneTheme"); n.value = v ? "day" : "night"; fire(n); } },
    { id: "ui", n: "Size of buttons and text", tell: "larger or smaller letters (akshar), when they are hard to read", t: "seg", o: [[0.88, "Small"], [1, "Normal"], [1.16, "Large"]], was: "Interface scale", ...pref("uiSize") },
    { id: "startfull", n: "Open in full screen", tell: "the next start fills the whole screen", t: "sw", h: "From the next start on. F11 or the button at the top right leaves it", was: "Start full screen, maximized window", ...pref("startFull") },
    { id: "zen", n: "Hide the controls when I stop moving", t: "sw", key: "Z", was: "Zen mode, HUD", ...pref("zen") },
    { id: "zend", n: "Hide them after", t: "seg", o: [[3, "3 s"], [6, "6 s"], [15, "15 s"], [30, "30 s"]], was: "Zen idle delay", ...pref("zenDelay") },
    { id: "calm", n: "Less movement", tell: "for people who get dizzy; cards fade instead of sliding", t: "sw", h: "Cards fade instead of sliding", was: "Reduce motion", ...pref("reduceMotion") },
    { id: "drift", n: "Space turns slowly by itself", tell: "the view moves by itself", t: "sw", keep: true, was: "Scene motion, manual orbit, camera drift", get: () => Boolean($("motionToggle")?.classList.contains("active")), set: () => $("motionToggle")?.click() },
  ]],
  ["Picture", [
    { id: "quality", n: "Quality", tell: "lower when the picture is slow or jerky, Save battery is the lowest", t: "sel", was: "Render quality, pixel ratio", live: () => S().pictureNow?.(), o: [["auto", "Automatic"], ["battery", "Save battery"], ["balanced", "Balanced"], ["high", "High"], ["ultra", "Highest"]], ...pref("quality") },
    { id: "exposure", n: "Brightness", tell: "light (roshni) of the whole picture, more or less", t: "sl", min: 0.4, max: 2, step: 0.05, f: pc, was: "Exposure", ...pref("exposure") },
    { id: "moonpos", n: "Exact positions of moons", t: "sw", h: "From the JPL files on this PC", was: "True moon positions, satellite kernels", get: () => S().prefs.moonEphemeris, set: (v) => { S().setPref("moonEphemeris", v); S().refreshMoons(); } },
    { id: "mwon", n: "Milky Way in 3D", t: "sw", was: "Volumetric Milky Way", ...pref("mwVolume") },
    { id: "mwlevel", n: "Milky Way detail", t: "seg", o: [["low", "8 MB"], ["medium", "64 MB"], ["full", "512 MB"]], was: "Volume detail", ...pref("mwLevel") },
    { id: "mwb", n: "Milky Way brightness", t: "sl", min: 0.3, max: 3, step: 0.05, f: pc, was: "Galaxy brightness", ...pref("mwBrightness") },
    { id: "lfrom", n: "Follow the light, start at", t: "seg", o: [["sun", "Sun"], ["earth", "Earth"]], was: "Light sphere starts at", ...pref("lightOrigin") },
    { id: "lspeed", n: "Follow the light, speed", t: "seg", o: [[1, "Real"], [60, "60 x"], [600, "600 x"], [6000, "6,000 x"]], was: "Light sphere speed", ...pref("lightSpeed") },
  ]],
  ["Sound", [
    { id: "vol", n: "Volume", tell: "everything that is heard", t: "sl", min: 0, max: 1, step: 0.05, f: pc, was: "Master volume", ...pref("mediaVolume") },
    { id: "vvoice", n: "Voice", tell: "only the speaking voice", t: "sl", min: 0, max: 1, step: 0.05, f: pc, was: "Narration volume", ...pref("voiceVolume") },
    { id: "vmusic", n: "Music", tell: "only the music", t: "sl", min: 0, max: 1, step: 0.05, f: pc, ...pref("musicVolume") },
    { id: "vfx", n: "Effects", t: "sl", min: 0, max: 1, step: 0.05, f: pc, was: "Sound effects", ...pref("sfxVolume") },
    { id: "duck", n: "Lower the music when someone speaks", t: "sw", was: "Lower music under narration", ...pref("duckMusic") },
    { id: "spheres", n: "Planets play notes as time runs", tell: "music of the planets", t: "sw", key: "S", was: "Music of the spheres", ...pref("spheresMusic") },
  ]],
  ["Voice on cards", [
    { id: "voice", n: "Read the cards aloud", tell: "off = be quiet, stop talking", t: "sw", key: "A", h: "Speaks when you click something", was: "Voiceover, voice on cards", ...voice("on") },
    { id: "vauto", n: "Begin by itself", t: "sw", was: "Autoplay", ...voice("autoplay") },
    { id: "vlang", n: "Language of the voice", tell: "which language Tara and the cards speak", t: "sel", get o() { return V()?.options.languages() || []; }, was: "Voiceover language", ...voice("lang") },
    { id: "vwho", n: "Voice of this PC", t: "sel", h: "Used where there is no recording", get o() { const l = V()?.options.voices() || []; return l.length ? l : [["", "No voice for this language"]]; }, was: "Default voice, system voice", ...voice("who") },
    { id: "vtone", n: "Tone", t: "seg", o: [["deep", "Deep"], ["natural", "Natural"], ["bright", "Bright"]], ...voice("tone") },
    { id: "vrate", n: "Speed", tell: "how fast the voice speaks", t: "seg", o: [[0.85, "0.85 x"], [1, "1 x"], [1.15, "1.15 x"], [1.3, "1.3 x"]], was: "Speaking speed", ...voice("rate") },
    { id: "vtry", n: "Listen to the voice", t: "btn", b: "Play", run: "act:voice-try", was: "Preview voice" },
    { id: "vpos", n: "Voice card back to its place", t: "btn", b: "Move back", run: "act:voice-place", was: "Reset card position" },
  ]],
  ["Cosmic History", [
    { id: "langui", n: "Language on the screen", tell: "only for Cosmic History", h: "Only for Cosmic History. The other windows are in English.", t: "sel", o: LANGUAGES.map((l) => [l.code, l.code === "en" ? l.name : `${l.name} (${l.english})`]), was: "Cosmic History screen language", ...pref("docUiLang") },
    { id: "langv", n: "Spoken language", t: "seg", o: [["en", "English"], ["hi", "हिन्दी"]], was: "Narration language", ...pref("docLang") },
    { id: "narr", n: "Spoken story", t: "sw", was: "Narration", ...pref("docVoice") },
    { id: "fmus", n: "Music", tell: "only in Cosmic History", t: "sw", was: "Documentary music", ...pref("docMusic") },
    { id: "cap", n: "Captions", t: "sw", ...pref("docCaptions") },
    { id: "pace", n: "Pace", tell: "speed of the film Cosmic History", t: "seg", o: [["documentary", "Calm"], ["quick", "Quick"]], was: "Documentary pace", ...pref("docPace") },
    { id: "pcv", n: "Use the PC's voice when there is no recording", t: "sw", was: "Preview voice, system speech", ...pref("docTts") },
  ]],
  ["Tara", [
    { id: "t-learn", n: "Remember what I look at", t: "sw", h: "For suggestions and habits. It stays on this PC.", was: "smart, AI, memory, history", ...mind("learn") },
    { id: "t-notes", n: "Tell me about events", t: "sw", h: "Eclipses, meteor showers, close asteroids, aurora: one note a day", was: "notifications", ...mind("notes") },
    { id: "t-daily", n: "New satellites every day", t: "sw", h: "Orbits and the picture of the day, fetched once a day", was: "auto update", ...mind("daily") },
    { id: "t-web", n: "Tara looks things up on the web", t: "sw", h: "Only her search words leave this PC, to Wikipedia and Spaceflight News", was: "internet, search, online", ...mind("web") },
    { id: "t-chip", n: "Tara thinks on", t: "seg", o: [["auto", "Graphics chip"], ["cpu", "Processor"]], h: "The processor is slower, but leaves the 3D picture alone", ...mind("chip") },
    { id: "t-mic", n: "Microphone", tell: "may Tara hear you", t: "seg", o: [["ask", "Ask me"], ["yes", "Allowed"], ["no", "Off"]], h: "She listens only after you press the microphone or start a call", was: "permission, mic, allow, block", get: () => S().prefs.mic || "ask", set: (v) => S().setPref("mic", v === "ask" ? null : v) },
    { id: "t-open", n: "Talk to Tara", t: "btn", b: "Open", key: "Q", run: "tara:ask", h: "Chat, call, and plans for explorations and flights" },
  ]],
  ["Your place", [
    { id: "place", n: "Place on Earth", t: "sel", h: "Used for rising times, eclipses and Panchang. It stays on this PC.", was: "Observer city, observatory preset", get o() { return [...($("observerPreset")?.options || [])].map((x) => [x.value, x.value === "custom" ? "Other coordinates" : lab(x.textContent)]); }, ...choice("observerPreset") },
    { id: "lat", n: "Latitude", t: "num", min: -89.5, max: 89.5, h: "Degrees, south is minus", ...range("observerLat", "change") },
    { id: "lon", n: "Longitude", t: "num", min: -180, max: 180, h: "Degrees, west is minus", ...range("observerLon", "change") },
    { id: "solver", n: "Positions from", t: "seg", o: [["spice", "JPL files"], ["kepler", "Quick formula"]], h: "The JPL files (DE430) are the exact ones", was: "Position model, DE430 or Kepler", ...choice("positionModel") },
  ]],
  ["Pictures and files", [
    { id: "pscale", n: "Picture size", t: "seg", o: [[1, "Screen"], [2, "2 x"], [4, "4 x"]], was: "Snapshot resolution", ...pref("captureScale") },
    { id: "pnames", n: "Names in pictures", t: "sw", was: "Include labels in snapshots", ...pref("captureLabels") },
    { id: "pmark", n: "Antariksha mark in the corner", t: "sw", was: "Watermark", ...pref("captureWatermark") },
    { id: "fold", n: "My pictures", t: "btn", b: "Open the folder", run: "act:open-captures", was: "Snapshots folder" },
    { id: "sdown", n: "Satellite downloads", t: "btn", b: "Open", run: "win:downloads", h: "And when old ones are deleted", was: "storage, auto delete" },
    { id: "csv", n: "Positions as a table", t: "btn", b: "Save CSV", run: "act:export-positions-csv", was: "Export positions CSV" },
    { id: "json", n: "Positions for programs", t: "btn", b: "Save JSON", run: "act:export-positions-json", was: "Export JSON" },
    { id: "xview", n: "This view as a file", t: "btn", b: "Save", run: "act:export-view", was: "Export view" },
  ]],
  ["Updates and help", [
    { id: "upd", n: "Updates", t: "btn", b: "Check now", run: "act:update", was: "File menu: check for updates" },
    { id: "back", n: "Earlier versions", t: "btn", b: "Show", run: "act:update-history", was: "Update history and roll back" },
    { id: "files", n: "The program's files", t: "btn", b: "Check", run: "act:file-check", was: "Verify program files" },
    { id: "tour", n: "Show me around", t: "btn", b: "Start", key: "F2", run: "act:tour", was: "Guided tour" },
    { id: "keys", n: "Keys", t: "btn", b: "Show", key: "?", run: "win:keys", was: "Keyboard shortcuts" },
    { id: "about", n: "About, credits and licences", t: "btn", b: "Open", run: "win:about", was: "About" },
    { id: "reset", n: "Put all settings back", t: "btn", b: "Put back", asks: true, run: "act:reset", h: "You are asked first. Your place and saved views stay.", was: "Reset to defaults" },
  ]],
];

/** How the options that live in the 3D picture come. "Put all settings back" uses this; a test holds it against a new profile. */
export const CAME = {
  names: true, paths: true, "p-sel": false, "p-win": "365", belt: true, trojans: true, kuiper: true, oort: true, points: true, gridlines: true, earth: true, clouds: true, sats: true,
  shade: true, craft: false, mplace: "stars", mturn: true, stage: true, stars: true, figures: true, "c-lines": true, "c-names": true, "c-stars": true, "c-art": false, "c-bound": true, "c-zod": false,
  zodiac: false, meteors: "off", skymap: "visible", skybright: 1, skytone: "night", get drift() { return !matchMedia("(prefers-reduced-motion: reduce)").matches; }, surface: "reference", opacity: 1, detail: true, catstyle: "illustrated", day: false, solver: "spice",
};

export const KEYS = [
  ["1 to 5", "Worlds, Sky, Universe, History, Library. Also while a window is open"], ["Alt 1 to 5", "The same, while you type in a box"],
  ["Ctrl K", "Search"], ["Q", "Tara"], ["Space", "Stop time or let it run. Twice quickly: also stop the slow turning"], ["[ and ]", "One day back or on"], ["N", "Now"],
  ["Home", "Whole view"], ["O", "Free camera"], ["+ and −", "Closer, further away"], ["Esc", "Back one step"], ["C", "Save a picture"], ["H", "Hide or show the controls"],
  ["L", "Names on or off"], ["F", "Full screen"], ["M", "Moon explorer"], ["V", "Spacecraft missions"], ["K", "Place names on worlds"], ["I", "Compare and measure"],
  ["E", "Eclipses and events"], ["W", "Space right now"], ["J", "Zoom journey"], ["R", "Follow the light"], ["B", "Cosmic History"], ["G", "NASA picture of the day"],
  ["A", "Read the card aloud"], ["T", "Next colour"], ["S", "Planets play notes"], ["Z", "Hide the controls when still"], ["F9", "Start or stop a film"], ["Ctrl ,", "Settings"], ["Ctrl Q", "Save and close"], ["F2", "Show me around"], ["?", "This list"],
];
