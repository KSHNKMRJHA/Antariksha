// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Names on other worlds
// Every name the International Astronomical Union has given to a crater, mountain,
// valley or plain on 50 worlds (raw files of the USGS gazetteer, data/names), on
// the maps the atlas already has. The Moon has NASA's full-size colour map and laser
// heights, read strip by strip (worlds-map.js): in data/moonmap if they were
// downloaded, otherwise from NASA.
// • landings and impacts of every country: engine/landings.py (J. McDowell's catalogue, CC BY 4.0)
// • relief is true: heights are not exaggerated
// • a world without a real map is drawn as a plain ball with a grid
// ═══════════════════════════════════════════════════════════════════════════
import { createLens, glass } from "/ui/glass/lens.js";
import { clock } from "/ui/glass/clock.js";
import { noon, stand, steady, turns } from "/ui/glass/turn.js";
import * as THREE from "three";

const OS = "/data/openspace-0.22.1/sync/http";
const ui = (w) => `${OS}/userinterface_maps/1/${w}.jpg`;
const own = (w) => `${OS}/${w}_textures/1/${w}.jpg`;
// km: mean radius. left: the longitude at the left edge of the map, found by matching names with the craters drawn on it.
const WORLDS = {
  "Planets and the Moon": {
    moon: { name: "Moon", km: 1737.4, map: ui("moon"), left: -180 },
    mercury: { name: "Mercury", km: 2439.7, map: ui("mercury"), left: -180 },
    venus: { name: "Venus", km: 6051.8, map: `${OS}/venus_textures/2/venus.jpg`, left: -180, note: "Radar map: the clouds hide this surface." },
    mars: { name: "Mars", km: 3389.5, map: `${OS}/mars_textures/3/mars.png`, left: -180 },
  },
  "Moons of Mars": {
    phobos: { name: "Phobos", km: 11.1, map: ui("phobos"), left: -180, odd: true },
    deimos: { name: "Deimos", km: 6.2, map: ui("deimos"), left: -180, odd: true },
  },
  "Moons of Jupiter": {
    io: { name: "Io", km: 1821.5, map: own("io"), left: -0.5 },
    europa: { name: "Europa", km: 1560.8, map: ui("europa"), left: 0 },
    ganymede: { name: "Ganymede", km: 2631.2, map: own("ganymede"), left: -1 },
    callisto: { name: "Callisto", km: 2410.3, map: ui("callisto"), left: -180.75 },
    amalthea: { name: "Amalthea", km: 83.5, odd: true },
    thebe: { name: "Thebe", km: 49.3, odd: true },
  },
  "Moons of Saturn": {
    mimas: { name: "Mimas", km: 198.2, map: own("mimas"), left: 0 },
    enceladus: { name: "Enceladus", km: 252.1, map: own("enceladus"), left: -3.5 },
    tethys: { name: "Tethys", km: 531, map: own("tethys"), left: 0 },
    dione: { name: "Dione", km: 561.4, map: own("dione"), left: -1 },
    rhea: { name: "Rhea", km: 763.5, map: own("rhea"), left: 0 },
    titan: { name: "Titan", km: 2574.7, map: ui("titan"), left: -180 },
    hyperion: { name: "Hyperion", km: 135, odd: true },
    iapetus: { name: "Iapetus", km: 734.3, map: own("iapetus"), left: 0 },
    phoebe: { name: "Phoebe", km: 106.5, odd: true },
    janus: { name: "Janus", km: 89.5, odd: true },
    epimetheus: { name: "Epimetheus", km: 58.2, odd: true },
  },
  "Moons of Uranus": {
    puck: { name: "Puck", km: 81 },
    miranda: { name: "Miranda", km: 235.8, map: ui("miranda"), left: -180 },
    ariel: { name: "Ariel", km: 578.9, map: ui("ariel"), left: -180 },
    umbriel: { name: "Umbriel", km: 584.7, map: ui("umbriel"), left: -180 },
    titania: { name: "Titania", km: 788.9, map: ui("titania"), left: -180 },
    oberon: { name: "Oberon", km: 761.4, map: ui("oberon"), left: -180 },
  },
  "Moons of Neptune": {
    triton: { name: "Triton", km: 1352.6, map: `${OS}/triton_textures/1/Triton_Voyager2_ClrMosaic_GlobalFill_600m.png`, left: -180 },
    proteus: { name: "Proteus", km: 210, odd: true },
  },
  "Pluto and its moons": {
    pluto: { name: "Pluto", km: 1188.3, map: ui("pluto"), left: -180 },
    charon: { name: "Charon", km: 606, map: ui("charon"), left: -180 },
    nix: { name: "Nix", km: 19, odd: true },
  },
  "Dwarf planet and asteroids": {
    ceres: { name: "Ceres", km: 469.7, map: "/data/worldmaps/ceres.png", left: -180 },
    vesta: { name: "Vesta", km: 261.4, map: "/data/worldmaps/vesta.png", left: -180, odd: true, note: "Part of the north was in the dark when Dawn took these photos." },
    lutetia: { name: "Lutetia", km: 49, odd: true },
    mathilde: { name: "Mathilde", km: 26.4, odd: true },
    ida: { name: "Ida", km: 15.7, odd: true },
    dactyl: { name: "Dactyl", km: 0.7, odd: true },
    eros: { name: "Eros", km: 8.42, odd: true },
    gaspra: { name: "Gaspra", km: 6.1, odd: true },
    steins: { name: "Šteins", km: 2.7, odd: true },
    donaldjohanson: { name: "Donaldjohanson", km: 2.3, odd: true },
    ryugu: { name: "Ryugu", km: 0.448, odd: true },
    dinkinesh: { name: "Dinkinesh", km: 0.36, odd: true },
    didymos: { name: "Didymos", km: 0.38, odd: true },
    bennu: { name: "Bennu", km: 0.245, odd: true },
    itokawa: { name: "Itokawa", km: 0.165, odd: true },
    dimorphos: { name: "Dimorphos", km: 0.075, odd: true },
  },
};
const ALL = Object.assign({}, ...Object.values(WORLDS));
export const WORLD_MAPS = ALL;
const D2R = Math.PI / 180, FOV = 40;
const COLS = 8, STRIP_ROWS = 64, MAP_ROWS = 13680, STRIPS = Math.ceil(MAP_ROWS / STRIP_ROWS), STRIP_DEG = STRIP_ROWS / MAP_ROWS * 180;
const KEEP_BYTES = 480e6;
const TURNING = "antariksha.worlds.turning";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (lon) => ((lon % 360) + 540) % 360 - 180;
const fmtKm = (km) => (km >= 100 ? `${Math.round(km).toLocaleString()} km` : km >= 1 ? `${km.toFixed(1)} km` : `${Math.round(km * 1000)} m`);
const fmtAt = (lat, lon) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? "W" : "E"}`;
/** The unit vector of a place: longitude 0 on +x, north on +y, 90° east on -z, as every globe of the atlas. */
const place = (lat, lon, out = new THREE.Vector3()) => {
  const c = Math.cos(lat * D2R);
  return out.set(c * Math.cos(lon * D2R), Math.sin(lat * D2R), -c * Math.sin(lon * D2R));
};

const VERTEX = `varying vec2 vUv; varying vec3 vDir; void main(){ vUv = uv; vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAGMENT = `
  uniform sampler2D map, slope, mask; uniform vec3 sun; uniform vec2 slopeV; uniform float left, hasMap, hasSlope, hasMask, gain;
  uniform float night;
  varying vec2 vUv; varying vec3 vDir;
  float loaded(vec2 p){ return texture2D(mask, vec2(fract(p.x), clamp(p.y, 0.0, 1.0) * ${(MAP_ROWS / STRIP_ROWS / STRIPS).toFixed(6)})).r; }  // the last strip is not a whole one
  void main(){
    if (hasMask > 0.5) {  // leave a rim of the ball under the edge of the sharp strips, so that no gap opens between them
      vec2 e = vec2(0.0008 / max(0.02, sin(vUv.y * 3.14159265)), 0.0012);
      if (min(min(loaded(vUv + e), loaded(vUv - e)), min(loaded(vUv + vec2(e.x, -e.y)), loaded(vUv + vec2(-e.x, e.y)))) > 0.5) discard;
    }
    vec3 up = normalize(vDir), n = up;
    vec3 c = vec3(0.17, 0.18, 0.21);
    if (hasMap > 0.5) c = texture2D(map, vec2(vUv.x + left, vUv.y)).rgb;
    else {
      vec2 g = vUv * vec2(24.0, 12.0), w = fwidth(g), d = abs(fract(g - 0.5) - 0.5) / w;
      c = mix(c, vec3(0.36, 0.42, 0.52), 1.0 - clamp(min(d.x, d.y), 0.0, 1.0));
    }
    if (hasSlope > 0.5) {
      vec2 s = texture2D(slope, vec2(vUv.x, mix(slopeV.x, slopeV.y, vUv.y))).rg;
      vec3 east = normalize(vec3(up.z, 0.0, -up.x) + vec3(1e-6)), north = cross(up, east);
      n = normalize(up - s.x * east - s.y * north);
    }
    float light = max(dot(n, sun), 0.0) * smoothstep(-0.02, 0.06, dot(up, sun));
    gl_FragColor = vec4(c * (night + gain * light), 1.0);
    #include <colorspace_fragment>
  }`;

// Places with land in 3D of their own (web/ground.js).
const GROUND = { "Chandrayaan-3 Vikram": "chandrayaan3|vikram", "Chang'e-6": "change6|change6" };
const DARK = new Set(["Shackleton", "Shoemaker", "Haworth", "Faustini", "de Gerlache", "Sverdrup", "Slater"]);

export function createWorlds({ openOverlay, closeOverlay, announce }) {
  const panel = document.createElement("section");
  panel.className = "studio-explorer studio-worlds studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "studioWorldsTitle");
  panel.setAttribute("tabindex", "-1");
  panel.setAttribute("inert", "");
  panel.innerHTML = `
    <header class="studio-explorer-head">
      <div><span class="studio-kicker">Names on other worlds · IAU gazetteer</span><h2 id="studioWorldsTitle">Moon</h2></div>
      <select class="studio-input" data-world aria-label="World">${Object.entries(WORLDS).map(([group, list]) => `<optgroup label="${group}">${Object.entries(list).map(([id, w]) => `<option value="${id}">${w.name}</option>`).join("")}</optgroup>`).join("")}</select>
      <span class="studio-explorer-spacer"></span>
      <button type="button" class="studio-close" data-close aria-label="Close names on other worlds">×</button>
    </header>
    <div class="studio-explorer-main">
      <div class="studio-explorer-view" data-view><div class="studio-explorer-labels" data-labels aria-hidden="true"></div>
        <div class="studio-explorer-hud" data-hud role="status"></div>
        <div class="studio-explorer-scalebar" data-scalebar aria-hidden="true"><i></i><span></span></div>
      </div>
      <aside class="studio-explorer-side">
        <input class="studio-input" type="search" data-search placeholder="Tycho, Apollo, Vikram" aria-label="Search names on all worlds">
        <select class="studio-input" data-type aria-label="Kind of feature"></select>
        <div class="studio-explorer-card" data-card hidden></div>
        <ol class="studio-explorer-list" data-list></ol>
      </aside>
    </div>
    <footer class="studio-explorer-foot">
      <button type="button" class="studio-btn" data-home>Whole world</button>
      <button type="button" class="studio-chip is-on" data-toggle="labels" aria-pressed="true">Names</button>
      <button type="button" class="studio-chip is-on" data-toggle="landings" aria-pressed="true">Landings</button>
      <button type="button" class="studio-chip is-on" data-toggle="sharp" aria-pressed="true" title="NASA's full-size colour map and laser heights of the Moon">Sharp Moon</button>
      <button type="button" class="studio-chip" data-toggle="turn" aria-pressed="false" title="The world turns by itself until you touch it">Turn by itself</button>
      <button type="button" class="studio-chip is-on" data-toggle="real" aria-pressed="true" title="Day and night as they are at the time below. Off: light from the side, wherever you look">Real sunlight</button>
      <label class="studio-worlds-range" data-height hidden>Sun height<input type="range" min="5" max="90" value="45" data-sun></label>
      <label class="studio-worlds-range">Tilt<input type="range" min="0" max="80" value="0" data-tilt></label>
      <span class="studio-explorer-spacer"></span>
      <span class="studio-worlds-note" data-note></span>
    </footer>`;
  document.body.append(panel);
  const $ = (sel) => panel.querySelector(sel);
  const view = $("[data-view]"), labelsEl = $("[data-labels]");
  const state = { world: "", names: [], sites: [], type: "", query: "", selected: null, labels: true, landings: true, sharp: true, moon: null, sun: 45, real: true, turn: localStorage.getItem(TURNING) === "1" };
  // The camera looks at a place on the ground from a distance (in radii), tilted from straight down, turned from north.
  const cam = { lat: 0, lon: 0, range: 3, tilt: 0, heading: 0 };
  let flight = null, dirty = true, moved = 0, raf = 0;
  let lens, scaleWas = 0, renderer, scene, camera, base, ring, mask;
  const sunDir = new THREE.Vector3(1, 0, 0), sunWas = new THREE.Vector3(), nightSide = { value: 0.05 };
  const textures = new Map(), nameCache = new Map();
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── the globe ──
  function material(uniforms) {
    return new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: {
      map: { value: null }, slope: { value: null }, mask: { value: null }, sun: { value: sunDir }, slopeV: { value: new THREE.Vector2(0, 1) },
      left: { value: 0 }, hasMap: { value: 0 }, hasSlope: { value: 0 }, hasMask: { value: 0 }, gain: { value: 1.35 }, night: nightSide, ...uniforms } });
  }
  /** A piece of the ball from its north-west to its south-east corner. nodes: heights in radii, row by row. */
  function patch(west, east, north, south, nx, ny, nodes) {
    const pos = new Float32Array((nx + 1) * (ny + 1) * 3), uv = new Float32Array((nx + 1) * (ny + 1) * 2), index = new Uint32Array(nx * ny * 6), v = new THREE.Vector3();
    for (let y = 0, k = 0; y <= ny; y++) for (let x = 0; x <= nx; x++, k++) {
      place(north + (south - north) * y / ny, west + (east - west) * x / nx, v).multiplyScalar(1 + (nodes ? nodes[k] : 0));
      pos.set([v.x, v.y, v.z], k * 3); uv[k * 2] = x / nx; uv[k * 2 + 1] = y / ny;
    }
    for (let y = 0, o = 0; y < ny; y++) for (let x = 0; x < nx; x++, o += 6) {
      const a = y * (nx + 1) + x, b = a + nx + 1;
      index.set([a, b, a + 1, b, b + 1, a + 1], o);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    return g;
  }
  function dataTexture(px, w, h, slopes) {
    const t = slopes ? new THREE.DataTexture(px, w, h, THREE.RGFormat, THREE.HalfFloatType) : new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
    if (!slopes) t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.needsUpdate = true;
    return t;
  }

  function initThree() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ antialias: true });
    lens = createLens(renderer);
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", "Globe. Drag to move, scroll to zoom, hold Shift and drag to tilt and turn. Click selects a feature, double-click flies to it. Arrow keys, plus and minus work too.");
    view.prepend(canvas);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 10);
    base = new THREE.Mesh(patch(-180, 180, 90, -90, 256, 128), material());
    const inside = new THREE.Mesh(new THREE.SphereGeometry(0.99, 64, 32), new THREE.MeshBasicMaterial({ color: 0x08090c }));
    ring = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthTest: false, uniforms: { eye: { value: camera.position } },
      vertexShader: `uniform vec3 eye; varying float vSeen; void main(){ vSeen = dot(normalize(position), eye) - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vSeen; void main(){ if (vSeen < 0.0) discard; gl_FragColor = vec4(1.0, 0.77, 0.42, 0.95); }` }));
    ring.visible = false; ring.renderOrder = 5; ring.frustumCulled = false;
    scene.add(base, inside, ring);
    new ResizeObserver(resize).observe(view);
    bindPointer(canvas);
  }
  function resize() {
    if (!renderer) return;
    const w = Math.max(1, view.clientWidth), h = Math.max(1, view.clientHeight);
    renderer.setPixelRatio(glass.pixelRatio(w, h));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    touch();
  }
  const touch = () => { dirty = true; moved = performance.now(); };
  const km = () => ALL[state.world].km;
  const homeRange = () => 1.32 / Math.sin(FOV / 2 * D2R) / Math.min(1, camera?.aspect || 1) - 1;
  const nearest = () => (state.world === "moon" ? 0.012 : ALL[state.world].map ? 0.12 : 0.25);

  /** Height of the ground in radii (from the Moon's half-degree nodes). */
  function ground(lat, lon) {
    const n = moonmap.nodes;
    if (state.world !== "moon" || !n) return 0;
    const x = (wrap(lon) + 180) * 2, y = (90 - clamp(lat, -90, 90)) * 2, x0 = Math.min(719, Math.floor(x)), y0 = Math.min(359, Math.floor(y)), u = x - x0, v = y - y0, at = (a, b) => n[b * 721 + a];
    return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
  }

  const up = new THREE.Vector3(), east = new THREE.Vector3(), north = new THREE.Vector3(), ahead = new THREE.Vector3(), aim = new THREE.Vector3();
  function placeCamera() {
    place(cam.lat, cam.lon, up);
    east.set(-Math.sin(cam.lon * D2R), 0, -Math.cos(cam.lon * D2R));
    north.crossVectors(up, east);
    ahead.copy(north).multiplyScalar(Math.cos(cam.heading * D2R)).addScaledVector(east, Math.sin(cam.heading * D2R));
    aim.copy(up).multiplyScalar(1 + ground(cam.lat, cam.lon));
    const t = cam.tilt * D2R;
    camera.position.copy(aim).addScaledVector(up, cam.range * Math.cos(t)).addScaledVector(ahead, -cam.range * Math.sin(t));
    const [lat, lon] = whereIs(camera.position), floor = 1 + ground(lat, lon) + 0.004;
    if (camera.position.length() < floor) camera.position.setLength(floor);
    camera.up.copy(ahead).multiplyScalar(Math.cos(t)).addScaledVector(up, Math.sin(t));
    camera.lookAt(aim);
    const high = camera.position.length() - 1;
    camera.near = Math.max(0.0005, Math.min(high, cam.range) * 0.1);
    camera.far = high + 2.1;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (state.real && sunNow()) return;
    nightSide.value = 0.05;
    const s = state.sun * D2R;
    sunDir.copy(up).multiplyScalar(Math.sin(s)).addScaledVector(east, -Math.cos(s)).normalize();
  }
  /** The Sun where it really stands at the time of the clock; false for a world whose turning nobody has measured. */
  function sunNow() {
    if (!turns(state.world)) return false;
    const n = noon(state.world, steady(state.world, clock.t, clock.rate));
    if (!n) return false;
    place(n.lat, n.lon, sunDir); nightSide.value = 0.085;
    return true;
  }
  const whereIs = (v) => [Math.asin(clamp(v.y / v.length(), -1, 1)) / D2R, Math.atan2(-v.z, v.x) / D2R];
  /** The place under a point of the view, or null beside the world. */
  function groundAt(x, y) {
    const r = renderer.domElement.getBoundingClientRect();
    const dir = new THREE.Vector3((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const b = camera.position.dot(dir), d = b * b - camera.position.lengthSq() + 1;
    if (d < 0 || b > 0) return null;
    return whereIs(dir.multiplyScalar(-b - Math.sqrt(d)).add(camera.position));
  }
  /** Pixels on the screen for one radius at the distance d. */
  let tall = 0;                                  // the height of the view, asked only when it changes: asking stops the browser
  new ResizeObserver(() => { tall = view.clientHeight; }).observe(view);
  const pixels = (d) => (tall || view.clientHeight) / 2 / Math.tan(FOV / 2 * D2R) / d;

  function flyTo(to) {
    const from = { ...cam };
    const lonBy = wrap(to.lon - from.lon), turnBy = wrap((to.heading ?? 0) - from.heading);
    const end = { lat: to.lat, lon: from.lon + lonBy, range: to.range, tilt: to.tilt ?? 0, heading: from.heading + turnBy };
    if (reduced()) { Object.assign(cam, end, { lon: wrap(end.lon) }); flight = null; return touch(); }
    const apart = place(from.lat, from.lon).angleTo(place(to.lat, to.lon));
    flight = { from, end, hop: Math.max(from.range, end.range, apart * 1.1), t0: performance.now(), ms: 900 + 1300 * Math.min(1, apart) + 500 * Math.min(2, Math.abs(Math.log(end.range / from.range)) / 2) };
  }
  function stepFlight(now) {
    if (!flight) return;
    const f = clamp((now - flight.t0) / flight.ms, 0, 1), e = f * f * (3 - 2 * f), { from, end, hop } = flight, mix = (k) => from[k] + (end[k] - from[k]) * e;
    cam.lat = mix("lat"); cam.lon = wrap(mix("lon")); cam.tilt = mix("tilt"); cam.heading = mix("heading");
    const line = Math.exp(Math.log(from.range) + (Math.log(end.range) - Math.log(from.range)) * e);
    cam.range = line + Math.max(0, hop - Math.max(from.range, end.range)) * Math.sin(Math.PI * e) ** 2;
    if (f >= 1) flight = null;
    touch();
  }

  // ── what goes on by itself: the run after a drag, the zoom of the wheel, the slow turn ──
  let pan = () => {}, busy = () => false, far = null, last = 0, sharpAt = 0;
  const glide = { x: 0, y: 0, t: 0 }, coming = [];
  function drift(now) {
    const dt = Math.min(64, now - last); last = now;
    if (flight || busy()) { far = flight ? null : far; return; }
    if (Math.hypot(glide.x, glide.y) > 0.004) { pan(glide.x * dt, glide.y * dt); const k = Math.exp(-dt / 320); glide.x *= k; glide.y *= k; } else glide.x = glide.y = 0;
    if (far !== null) {
      const k = 1 - Math.exp(-dt / 90); cam.range *= (far / cam.range) ** k;
      if (Math.abs(Math.log(far / cam.range)) < 0.002) { cam.range = far; far = null; }
      touch();
    }
    if (state.turn && !glide.x && !glide.y) { cam.lon = wrap(cam.lon - dt / 1000 * 5 * Math.min(1, cam.range / 2)); touch(); if (now - sharpAt > 1500) { sharpAt = now; wantCells(); } }
  }

  // ── pointer and keys ──
  function bindPointer(canvas) {
    const fingers = new Map();
    let travelled = 0, lastTap = { t: 0 }, pinch = null;
    busy = () => fingers.size > 0;
    pan = (dx, dy) => {
      const per = 1 / pixels(cam.range) / D2R, h = cam.heading * D2R, right = -dx * per, fwd = dy * per;
      cam.lat = clamp(cam.lat + fwd * Math.cos(h) - right * Math.sin(h), -89.5, 89.5);
      cam.lon = wrap(cam.lon + (right * Math.cos(h) + fwd * Math.sin(h)) / Math.max(0.12, Math.cos(cam.lat * D2R)));
      touch();
    };
    const turn = (dx, dy) => { cam.heading = wrap(cam.heading + dx * 0.3); setTilt(cam.tilt - dy * 0.3); };
    const zoom = (k, soft) => { far = clamp((far ?? cam.range) * k, nearest(), homeRange() * 1.6); if (!soft) { cam.range = far; far = null; } touch(); };
    const spread = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), y: (a.y + b.y) / 2 }; };
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      flight = far = null; glide.x = glide.y = 0;
      if (!fingers.size) travelled = 0;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = fingers.size === 2 ? spread() : null;
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = fingers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      travelled += Math.abs(dx) + Math.abs(dy);
      if (fingers.size === 2 && pinch) {
        const now = spread();
        zoom(pinch.d / Math.max(1, now.d));
        cam.heading = wrap(cam.heading - wrap((now.a - pinch.a) / D2R));
        setTilt(cam.tilt - (now.y - pinch.y) * 0.25);
        pinch = now;
      } else if (fingers.size === 1) {
        const turning = e.shiftKey || e.buttons & 6, dt = Math.max(4, e.timeStamp - glide.t);
        (turning ? turn : pan)(dx, dy);
        // the speed of the hand, so that the world runs on when it lets go
        const k = Math.min(1, dt / 40); glide.t = e.timeStamp;
        glide.x += ((turning ? 0 : dx / dt) - glide.x) * k; glide.y += ((turning ? 0 : dy / dt) - glide.y) * k;
      }
    });
    const drop = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      if (pinch || e.timeStamp - glide.t > 70 || reduced()) glide.x = glide.y = 0;
      pinch = null;
      if (e.type !== "pointerup" || travelled > 6 || fingers.size) return;
      const twice = e.timeStamp - lastTap.t < 420 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 14;
      lastTap = twice ? { t: 0 } : { t: e.timeStamp, x: e.clientX, y: e.clientY };
      const at = groundAt(e.clientX, e.clientY);
      if (!at) return;
      const hit = siteAt(e.clientX, e.clientY) || featureAt(...at);
      if (twice) return state.selected ? visit(state.selected) : flyTo({ lat: at[0], lon: at[1], range: Math.max(nearest(), cam.range / 3), tilt: cam.tilt, heading: cam.heading });
      select(hit);
    };
    canvas.addEventListener("pointerup", drop);
    canvas.addEventListener("pointercancel", drop);
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); flight = null; zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * 0.0014), !reduced()); }, { passive: false });
    canvas.addEventListener("keydown", (e) => {
      const go = { ArrowLeft: () => pan(60, 0), ArrowRight: () => pan(-60, 0), ArrowUp: () => pan(0, 60), ArrowDown: () => pan(0, -60), "+": () => zoom(0.8), "=": () => zoom(0.8), "-": () => zoom(1.25) }[e.key];
      if (!go) return;
      e.preventDefault(); flight = null; go();
    });
  }
  function setTilt(v) { cam.tilt = clamp(v, 0, 80); $("[data-tilt]").value = cam.tilt; touch(); }

  // ── the Moon's sharp map ──
  const moonmap = { workers: [], cells: new Map(), jobs: new Map(), files: null, nodes: null, bytes: 0, error: "", slope: null, colour: null };
  function startMoon() {
    if (moonmap.workers.length || !state.sharp || !state.moon) return;
    moonmap.files = { "lroc_color_poles.tif": 518090428, "lroc_color_poles_4k.tif": 13095388, "ldem_64_uint.tif": 530934146, "ldem_16_uint.tif": 33201026 };
    for (let k = 0; k < 2; k++) {
      const w = new Worker("/worlds-map.js");
      w.onmessage = ({ data }) => fromWorker(w, data);
      w.onerror = () => { moonmap.error = "The sharp map could not be read."; hud(); };
      w.jobs = 0;
      moonmap.workers.push(w);
    }
    moonmap.whole = true;
    moonmap.workers[0].jobs++;
    moonmap.workers[0].postMessage({ op: "whole", id: "whole", files: moonmap.files });
    hud();
  }
  function fromWorker(w, d) {
    if (d.op === "whole-colour") { moonmap.colour = dataTexture(d.px, d.width, d.height); if (state.world === "moon") dressMoon(); }
    else if (d.op === "whole-height") {
      moonmap.slope = dataTexture(d.slope.px, d.slope.w, d.slope.rows, true);
      moonmap.nodes = d.nodes;
      moonmap.ball = patch(-180, 180, 90, -90, d.nx, d.ny, d.nodes);
      if (state.world === "moon") { dressMoon(); drawRing(); }
    } else if (d.op === "cell") coming.push(d);
    else {
      w.jobs--;
      moonmap.jobs.delete(d.id);
      if (d.id === "whole") moonmap.whole = false;
      moonmap.error = d.op === "failed" ? d.error : "";
      if (d.op === "failed") moonmap.pause = performance.now() + 15000;
      else if (d.id !== "whole") wantCells();
    }
    hud(); touch();
  }
  function dressMoon() {
    const u = base.material.uniforms, sharp = state.sharp;
    if (sharp && moonmap.ball) base.geometry = moonmap.ball;
    if (sharp && moonmap.slope) { u.slope.value = moonmap.slope; u.hasSlope.value = 1; }
    if (sharp && moonmap.colour) { u.map.value = moonmap.colour; u.left.value = 0; u.hasMap.value = 1; }
    if (!mask) { mask = new THREE.DataTexture(new Uint8Array(COLS * STRIPS), COLS, STRIPS, THREE.RedFormat); mask.unpackAlignment = 1; mask.needsUpdate = true; }
    u.mask.value = mask; u.hasMask.value = sharp ? 1 : 0;
    for (const c of moonmap.cells.values()) c.mesh.visible = sharp;
    touch();
  }
  const setMask = (key, on) => { mask.image.data[key] = on ? 255 : 0; mask.needsUpdate = true; };
  function dropCell(key) {
    const c = moonmap.cells.get(key);
    if (!c) return;
    scene.remove(c.mesh);
    c.mesh.geometry.dispose(); c.mesh.material.uniforms.map.value.dispose(); c.mesh.material.uniforms.slope.value.dispose(); c.mesh.material.dispose();
    moonmap.bytes -= c.bytes;
    moonmap.cells.delete(key);
    setMask(key, false);
  }
  function addCell(d) {
    const key = d.i * COLS + d.c;
    if (moonmap.cells.get(key)?.reduce <= d.reduce) return;
    dropCell(key);
    const width = 360 / COLS, west = -180 + d.c * width;
    const mesh = new THREE.Mesh(patch(west, west + width, d.top, d.bottom, d.nx, d.ny, d.nodes), material({
      map: { value: dataTexture(d.px, d.w, d.rows) }, slope: { value: dataTexture(d.slope.px, d.slope.w, d.slope.rows, true) },
      slopeV: { value: new THREE.Vector2(d.v0, d.v1) }, hasMap: { value: 1 }, hasSlope: { value: 1 } }));
    mesh.visible = state.world === "moon" && state.sharp;
    scene.add(mesh);
    const bytes = (d.px.length + d.slope.px.length * 2) * 1.34;
    moonmap.cells.set(key, { mesh, reduce: d.reduce, bytes, seen: performance.now() });
    moonmap.bytes += bytes;
    setMask(key, true);
    touch();
  }
  /** Asks for the strips in view that are not there yet, the middle of the view first. */
  function wantCells() {
    if (state.world !== "moon" || !state.sharp || !moonmap.nodes || flight || performance.now() < (moonmap.pause || 0)) return;
    const perDeg = pixels(cam.range) * D2R * renderer.getPixelRatio();
    const here = Boolean(state.moon?.complete);          // on this computer: use it as soon as it shows more; from NASA: only close by
    if (perDeg < (here ? 13 : 42)) return;
    const reduce = perDeg > 40 ? 1 : perDeg > 20 ? 2 : 4;
    const strips = new Map(), v = new THREE.Vector3(), now = performance.now(), eye = camera.position;
    for (let i = 0; i < STRIPS; i++) for (let c = 0; c < COLS; c++) {
      let best = Infinity;
      const lat = Math.max(-90, 90 - (i + 0.5) * STRIP_DEG);
      for (let k = 0; k < 24; k++) {
        place(lat, -180 + (c + (k + 0.5) / 24) * 45, v);
        if (v.dot(eye) < 0.985) continue;
        v.project(camera);
        if (Math.abs(v.x) < 1.08 && Math.abs(v.y) < 1.08) best = Math.min(best, Math.hypot(v.x, v.y));
      }
      if (best === Infinity) continue;
      const have = moonmap.cells.get(i * COLS + c);
      if (have) have.seen = now;
      if (have?.reduce <= reduce) continue;
      const s = strips.get(i) || { i, best, cols: [] };
      s.cols.push(c); s.best = Math.min(s.best, best);
      strips.set(i, s);
    }
    moonmap.left = strips.size;
    for (const s of [...strips.values()].sort((a, b) => a.best - b.best)) {
      const w = moonmap.workers[s.i % moonmap.workers.length], id = `${s.i}`;
      if (moonmap.jobs.has(id) || w.jobs >= 3) continue;
      w.jobs++;
      moonmap.jobs.set(id, s);
      w.postMessage({ op: "cells", id, files: moonmap.files, i: s.i, cols: s.cols, reduce });
    }
    if (moonmap.bytes > KEEP_BYTES) {
      for (const [key, c] of [...moonmap.cells].sort((a, b) => a[1].seen - b[1].seen)) { if (moonmap.bytes < KEEP_BYTES * 0.8 || c.seen === now) break; dropCell(key); }
    }
    hud();
  }

  // ── names ──
  const important = (n) => (n.type === "Satellite Feature" ? 3 : 1);     // Tycho A, B, C… wait until they are large on the screen
  const tags = new Map(), pins = new Map();      // the names and dots on the screen: moved, not made anew
  let seen = 0;
  function drawLabels() {
    const w = view.clientWidth, h = view.clientHeight, eye = camera.position, boxes = glass.rects.map((r) => [r.left, r.top, r.right, r.bottom]), dots = [], out = [], v = new THREE.Vector3(), radius = km();
    const add = (n, chosen) => {
      if (n.v.dot(eye) < 1.02) return;
      const size = n.km / radius * pixels(eye.distanceTo(n.v));
      if (!chosen && (size < 13 * important(n) || size > h * 2.5)) return;
      v.copy(n.v).multiplyScalar(1 + ground(n.lat, n.lon)).project(camera);
      const x = (v.x + 1) / 2 * w, y = chosen ? Math.max(14, ringTop(h) - 14) : (1 - v.y) / 2 * h, wide = n.name.length * 7.6 + 14;
      if (x < 0 || y < 0 || x > w || y > h) return;
      const box = [x - wide / 2 - 3, y - 11, x + wide / 2 + 3, y + 11];
      if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return;
      boxes.push(box);
      out.push([n, "span", chosen ? "is-sel" : "", x, y, ""]);
    };
    // landings first: a dot on the place, its name above it where there is room
    if (state.landings || state.selected?.site) for (const n of [state.selected, ...shownSites()]) {
      if (!n?.site || !n.v || (n !== state.selected && !state.landings) || n.v.dot(eye) < 1.02) continue;
      if (n === state.selected && out.length) continue;
      v.copy(n.v).multiplyScalar(1 + ground(n.lat, n.lon)).project(camera);
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h, wide = n.name.length * 7.6 + 14;
      if (x < 0 || y < 0 || x > w || y > h) continue;
      dots.push([n, "i", n.landed ? "is-landed" : "is-impact", x, y, n.landed ? "" : " rotate(45deg)"]);
      const box = [x - wide / 2 - 3, y - 28, x + wide / 2 + 3, y - 6];
      if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      boxes.push(box);
      out.push([n, "span", `is-site${n === state.selected ? " is-sel" : ""}`, x, y - 17, ""]);
    }
    if (state.selected && !state.selected.site) add(state.selected, true);
    if (state.labels) for (const n of state.names) { if (out.length >= 70) break; if (n !== state.selected) add(n); }
    seen++;
    for (const [n, tag, cls, x, y, more] of [...dots, ...out]) {
      const kept = tag === "i" ? pins : tags;
      let t = kept.get(n);
      if (!t) { t = { el: labelsEl.appendChild(document.createElement(tag)) }; if (tag === "span") t.el.textContent = n.name; kept.set(n, t); }
      t.seen = seen;
      if (t.cls !== cls) t.el.className = t.cls = cls;
      t.el.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) translate(-50%,-50%)${more}`;
    }
    for (const kept of [tags, pins]) for (const [n, t] of kept) if (t.seen !== seen) { t.el.remove(); kept.delete(n); }
    // scale bar at the middle of the view
    const per = radius / pixels(cam.range), wanted = per * 120, unit = 10 ** Math.floor(Math.log10(wanted)), nice = [5, 2, 1].find((k) => k * unit <= wanted) * unit;
    const bar = $("[data-scalebar]");
    const long = `${(nice / per).toFixed(1)}px`, words = `${fmtKm(nice).replace(".0 ", " ")} · ${fmtAt(cam.lat, cam.lon)}`;
    if (bar.dataset.now === long + words) return;
    bar.dataset.now = long + words;
    bar.querySelector("i").style.inlineSize = long;
    bar.querySelector("span").textContent = words;
  }
  /** The highest point of the circle on the screen, so that the chosen name does not cover its feature. */
  function ringTop(h) {
    const p = ring.geometry.getAttribute("position"), v = new THREE.Vector3();
    let top = h;
    for (let i = 0; i < p.count; i += 6) if (v.fromBufferAttribute(p, i).dot(camera.position) > 1) top = Math.min(top, (1 - v.project(camera).y) / 2 * h);
    return top;
  }
  /** The landings of the chosen country, or all; soft landings first, so that they keep their names. */
  function shownSites() {
    const land = state.type[0] === "@" ? state.type.slice(1) : "";
    return state.sites.filter((s) => !land || s.country === land).sort((a, b) => b.landed - a.landed);
  }
  /** The landing whose dot is under a point of the view. */
  function siteAt(x, y) {
    if (!state.landings) return null;
    const r = renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3();
    let best = null, near = 13;
    for (const n of shownSites()) {
      if (!n.v || n.v.dot(camera.position) < 1.02) continue;
      v.copy(n.v).multiplyScalar(1 + ground(n.lat, n.lon)).project(camera);
      const d = Math.hypot((v.x + 1) / 2 * r.width + r.left - x, (1 - v.y) / 2 * r.height + r.top - y);
      if (d < near) { near = d; best = n; }
    }
    return best;
  }
  /** The smallest feature around a place. */
  function featureAt(lat, lon) {
    const v = place(lat, lon), radius = km(), least = 9 / pixels(cam.range);
    let best = null, size = Infinity;
    for (const n of state.names) {
      if (n.km >= size) continue;
      const a = v.distanceTo(n.v);
      if (a < Math.max(n.km / 2 / radius, least)) { best = n; size = n.km; }
    }
    return best;
  }
  function drawRing() {
    const n = state.selected;
    ring.visible = Boolean(n && !n.site);
    if (!ring.visible) return touch();
    const a = clamp(n.km / 2 / km(), 0.0005, 1.4), axis = n.v, e = new THREE.Vector3(-Math.sin(n.lon * D2R), 0, -Math.cos(n.lon * D2R)), q = new THREE.Vector3().crossVectors(axis, e), pts = [];
    for (let i = 0; i < 180; i++) {
      const t = i / 90 * Math.PI, p = axis.clone().multiplyScalar(Math.cos(a)).addScaledVector(e, Math.sin(a) * Math.cos(t)).addScaledVector(q, Math.sin(a) * Math.sin(t));
      pts.push(p.multiplyScalar(1.0002 + ground(...whereIs(p))));
    }
    ring.geometry.dispose();
    ring.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    touch();
  }
  // The craft itself, standing where it came down. In its true size nobody could see it from so high up.
  const craft = { group: null, sun: null, list: null, loaded: new Map(), at: null };
  async function standCraft(n) {
    if (craft.group) craft.group.visible = false;
    craft.at = null; touch();
    const studio = window.__antariksha?.scene?.studio?.();
    if (!n?.site || !n.model || !n.v || !n.landed || !studio?.loadCraft) return;
    try {
      craft.list ||= (await (await fetch("/api/openspace/models")).json()).models;
      const asset = craft.list.find((m) => m.name === n.model);
      if (!asset) return;
      if (!craft.loaded.has(asset.id)) craft.loaded.set(asset.id, studio.loadCraft(asset).then((model) => {
        const stand = new THREE.Group(), box = new THREE.Box3().setFromObject(model);
        model.position.y -= box.min.y; stand.add(model); stand.visible = false; scene.add(stand);
        return stand;
      }));
      const stand = await craft.loaded.get(asset.id);
      if (state.selected !== n) return;
      if (!craft.sun) { craft.sun = new THREE.DirectionalLight(0xffffff, 3); scene.add(craft.sun, craft.sun.target, craft.sky = new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 0.9)); }
      craft.group = stand; craft.at = n; stand.visible = true;
      stand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.v);
      touch();
    } catch { craft.list = null; }                       // the dot stays
  }
  function placeCraft() {
    if (!craft.at) return;
    const n = craft.at, d = camera.position.distanceTo(n.v), size = d * 0.11;
    craft.group.visible = n.v.dot(camera.position) > 1;
    craft.group.position.copy(n.v).multiplyScalar(1 + ground(n.lat, n.lon));
    craft.group.scale.setScalar(size);
    // by day the real Sun lights it; at night a lamp does, or it would be a black shape
    const day = n.v.dot(sunDir) > 0.02;
    craft.sun.position.copy(craft.group.position).add(day ? sunDir : camera.position.clone().normalize());
    craft.sun.target.position.copy(craft.group.position);
    craft.sun.intensity = day ? 3 : 1.1;
  }

  function select(n) {
    state.selected = n;
    standCraft(n);
    drawRing(); renderCard();
    panel.querySelectorAll("[data-name], [data-site]").forEach((b) => b.classList.toggle("is-sel", Boolean(n) && b.dataset.on === state.world && n === (b.dataset.site ? state.sites[b.dataset.site] : state.names[b.dataset.name])));
  }
  function visit(n) {
    if (!n.v) return announce?.(`Nobody knows exactly where ${n.name} came down.`);
    if (n.site) return flyTo({ lat: n.lat, lon: n.lon, range: state.world === "moon" ? 0.05 : nearest() * 2, tilt: state.world === "moon" ? 45 : 0 });
    const range = clamp(n.km / km() * 2.1, nearest() * 2, homeRange());
    flyTo({ lat: n.lat, lon: n.lon, range, tilt: range < 0.5 && state.world === "moon" ? 45 : 0 });
  }

  async function loadNames(world) {
    if (!nameCache.has(world)) {
      const r = await fetch(`/api/worlds/names?world=${world}`), d = await r.json();
      if (!r.ok) throw new Error(d.error || "The names could not be read.");
      d.names.forEach((n) => { n.v = place(n.lat, n.lon); });
      d.sites.forEach((s) => { s.site = true; s.v = s.lat == null ? null : place(s.lat, s.lon); });
      nameCache.set(world, d);
    }
    return nameCache.get(world);
  }
  async function go(world, index = null, site = null) {
    if (!ALL[world]) return;
    if (world !== state.world) {
      state.world = world; state.names = []; state.sites = []; state.selected = null; state.type = "";
      $("[data-world]").value = world;
      $("#studioWorldsTitle").textContent = ALL[world].name;
      ring.visible = false;
      const day = turns(world) && noon(world, clock.t);      // begin where it is morning, with the edge of the night in view
      Object.assign(cam, { lat: day ? clamp(day.lat, -30, 30) : 0, lon: day ? wrap(day.lon - 35) : 0, range: homeRange(), tilt: 0, heading: 0 });
      flight = far = null; glide.x = glide.y = 0; setTilt(0);
      dress();
      renderCard();
      try {
        const d = await loadNames(world);
        if (state.world !== world) return;
        state.names = d.names; state.sites = d.sites;
      } catch (err) { announce?.(err.message); }
      renderTypes();
    }
    renderList();
    const n = site != null ? state.sites[site] : index == null ? null : state.names[index];
    if (n?.site && !shownSites().includes(n)) { state.type = ""; $("[data-type]").value = ""; }   // another country was chosen before
    if (n) { select(n); visit(n); }
    touch();
  }
  let plainBall = null;
  function dress() {
    const w = ALL[state.world], u = base.material.uniforms;
    plainBall ||= base.geometry;
    base.geometry = plainBall;
    u.hasSlope.value = u.hasMask.value = 0;
    u.hasMap.value = 0;
    if (w.map) {
      let t = textures.get(w.map);
      const ready = () => { if (ALL[state.world].map === w.map && !(state.world === "moon" && state.sharp && moonmap.colour)) { u.map.value = t; u.left.value = (-180 - w.left) / 360; u.hasMap.value = 1; } touch(); };
      if (!t) {
        t = new THREE.TextureLoader().load(w.map, () => { t.loaded = true; ready(); }, undefined, () => { textures.delete(w.map); announce?.(`The map of ${w.name} is missing.`); });
        t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        textures.set(w.map, t);
      } else if (t.loaded) ready();
    }
    for (const c of moonmap.cells.values()) c.mesh.visible = false;
    if (state.world === "moon") { dressMoon(); startMoon(); }
    panel.querySelector('[data-toggle="sharp"]').hidden = state.world !== "moon";
    $("[data-note]").textContent = [!w.map && "No map of this world yet: a plain ball with lines every 15°.", w.odd && "Drawn as a ball; its real shape is irregular.", w.note,
      state.world === "moon" && "Colour and heights: NASA's Scientific Visualization Studio, LRO. Relief is not exaggerated."].filter(Boolean).join(" ");
    hud();
  }
  let hudWas = "";
  function hud() {
    let text = "";
    if (state.world === "moon" && state.sharp) {
      if (moonmap.error) text = `${moonmap.error} The softer map is shown.`;
      else if (moonmap.whole) text = "Reading NASA's Moon map…";
      else if (moonmap.jobs.size) text = `Sharpening: ${Math.max(moonmap.left || 0, moonmap.jobs.size)} strips to go${state.moon?.complete ? "" : ", read from NASA (about 5 MB each, then kept)"}`;
    }
    if (!text && state.real && !turns(state.world)) text = "How it turns is not in the tables, so the light comes from the side.";
    else if (!text && state.real && place(cam.lat, cam.lon).dot(sunDir) < -0.05) text = "It is night here now. Switch off Real sunlight to light it up.";
    if (text !== hudWas) $("[data-hud]").textContent = hudWas = text;
  }

  // ── lists ──
  const row = (n, i, world, sel) => `<li><button type="button" data-name="${i}" data-on="${world}" class="${sel ? "is-sel" : ""}"><i></i><b>${esc(n.name)}</b><small>${world !== state.world || state.query ? `${ALL[world].name} · ` : ""}${esc(n.type)}${n.km ? ` · ${fmtKm(n.km)}` : ""}</small></button></li>`;
  const siteRow = (s, i, world, sel) => `<li><button type="button" data-site="${i}" data-on="${world}" class="${sel ? "is-sel" : ""}"><i></i><b>${esc(s.name)}</b><small>${world !== state.world || state.query ? `${ALL[world].name} · ` : ""}${esc(s.country)} · ${s.how.toLowerCase()} ${s.date.slice(0, 4)}</small></button></li>`;
  function renderTypes() {
    const counts = new Map();
    for (const n of state.names) counts.set(n.type, (counts.get(n.type) || 0) + 1);
    $("[data-type]").innerHTML = `${landingTypes()}<optgroup label="Names"><option value="" selected>All ${state.names.length.toLocaleString()} names</option>${[...counts].sort((a, b) => b[1] - a[1]).map(([t, c]) => `<option value="${esc(t)}">${esc(t)} (${c.toLocaleString()})</option>`).join("")}</optgroup>`;
  }
  function landingTypes() {
    if (!state.sites.length) return "";
    const by = new Map();
    for (const s of state.sites) by.set(s.country, (by.get(s.country) || 0) + 1);
    return `<optgroup label="Landings and impacts"><option value="@">Every country (${state.sites.length})</option>${[...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => `<option value="@${esc(c)}">${esc(c)} (${n})</option>`).join("")}</optgroup>`;
  }
  let asked = 0;
  async function renderList() {
    const q = state.query.trim(), list = $("[data-list]"), mine = ++asked;
    $("[data-type]").hidden = Boolean(q);
    if (!q) {
      if (state.type[0] === "@") {
        const land = state.type.slice(1);
        list.innerHTML = state.sites.map((s, i) => (!land || s.country === land ? siteRow(s, i, state.world, s === state.selected) : "")).join("");
        return;
      }
      const rows = [];
      state.names.forEach((n, i) => { if (rows.length < 300 && (!state.type || n.type === state.type)) rows.push(row(n, i, state.world, n === state.selected)); });
      list.innerHTML = rows.join("");
      return;
    }
    try {
      const d = await (await fetch(`/api/worlds/search?q=${encodeURIComponent(q)}`)).json();
      if (mine !== asked) return;
      list.innerHTML = d.landings.filter((s) => ALL[s.world]).map((s) => siteRow(s, s.site, s.world, false)).join("") + d.hits.filter((h) => ALL[h.world]).map((h) => row(h, h.index, h.world, false)).join("");
      if (!list.innerHTML) list.innerHTML = `<li><p class="studio-note">Nothing matches on any of the ${Object.keys(ALL).length} worlds.</p></li>`;
    } catch { if (mine === asked) list.innerHTML = `<li><p class="studio-note">The search did not answer. Is Antariksha still running?</p></li>`; }
  }
  function renderCard() {
    const card = $("[data-card]"), n = state.selected;
    card.hidden = !n;
    if (!n) return;
    if (n.site) {
      card.innerHTML = `<header><div><h3>${esc(n.name)}</h3><small>${esc(n.country)} · ${esc(n.how.toLowerCase())}</small></div><button type="button" class="studio-close" data-deselect aria-label="Clear selection">×</button></header>
        <dl><dt>Date</dt><dd>${esc(n.date)}</dd><dt>Place</dt><dd>${n.v ? fmtAt(n.lat, n.lon) : "not known"}${n.place ? ` · ${esc(n.place)}` : ""}</dd>${n.crew.length ? `<dt>Crew</dt><dd>${n.crew.map(esc).join(", ")}</dd>` : ""}
        <dt>Note</dt><dd>${esc(n.note)}</dd></dl>
        ${n.parts.length ? `<details class="studio-worlds-parts"><summary>${n.parts.length} more ${n.parts.length === 1 ? "piece" : "pieces"} in the catalogue</summary><ul>${n.parts.map((p) => `<li>${esc(p.name)}${p.country !== n.country ? ` (${esc(p.country)})` : ""}<small>${esc(p.note)}</small></li>`).join("")}</ul></details>` : ""}
        ${n.v ? `<div class="studio-actions"><button type="button" class="studio-btn" data-visit>Fly there</button>${n.model && n.landed ? `<button type="button" class="studio-btn" data-craft>Look at it in 3D</button>` : ""}${GROUND[n.name] ? `<button type="button" class="studio-btn" data-ground="${GROUND[n.name]}">Stand on the ground there</button>` : ""}</div>` : ""}
        ${n.model && n.landed ? `<p class="studio-note">The 3D craft on the ground is drawn thousands of times larger than it is, so that you can see it. Which way it faces is not measured.</p>` : ""}
        <p class="studio-note">Data from GCAT (J. McDowell, planet4589.org/space/gcat), CC BY 4.0. Its name there: ${esc(n.catalogName)}.</p>`;
      return;
    }
    card.innerHTML = `<header><div><h3>${esc(n.name)}</h3><small>${esc(n.type)} on ${ALL[state.world].name}</small></div><button type="button" class="studio-close" data-deselect aria-label="Clear selection">×</button></header>
      <dl>${n.km ? `<dt>Diameter</dt><dd>${fmtKm(n.km)}</dd>` : ""}<dt>Place</dt><dd>${fmtAt(n.lat, n.lon)}</dd>${n.origin ? `<dt>Named after</dt><dd>${esc(n.origin)}</dd>` : ""}${n.year ? `<dt>Approved</dt><dd>${n.year}</dd>` : ""}</dl>
      <div class="studio-actions"><button type="button" class="studio-btn" data-visit>Fly there</button>${state.world === "moon" && DARK.has(n.name) ? `<button type="button" class="studio-btn" data-ground="southpole|${n.name.toLowerCase().replace(/ /g, "")}">Go down into it</button>` : ""}${/^https:\/\/planetarynames\.wr\.usgs\.gov\//.test(n.link || "") ? `<a class="studio-btn" href="${esc(n.link)}" target="_blank" rel="noopener">IAU page</a>` : ""}</div>`;
  }

  // ── events ──
  panel.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeOverlay(panel);
    if (t.dataset.site) return go(t.dataset.on, null, Number(t.dataset.site));
    if (t.dataset.name) return go(t.dataset.on, Number(t.dataset.name));
    if (t.hasAttribute("data-deselect")) return select(null);
    if (t.dataset.ground) return window.__antarikshaStudio.ground.open(...t.dataset.ground.split("|"));
    if (t.hasAttribute("data-craft")) return lookAtCraft(state.selected);
    if (t.hasAttribute("data-visit")) return visit(state.selected);
    if (t.hasAttribute("data-home")) return flyTo({ lat: 0, lon: cam.lon, range: homeRange() });
    if (t.dataset.toggle) {
      const k = t.dataset.toggle;
      state[k] = !state[k];
      t.classList.toggle("is-on", state[k]); t.setAttribute("aria-pressed", String(state[k]));
      if (k === "sharp") dress();
      if (k === "turn") localStorage.setItem(TURNING, state.turn ? "1" : "0");
      if (k === "real") $("[data-height]").hidden = state.real;
      touch();
    }
  });
  { const t = panel.querySelector('[data-toggle="turn"]'); t.classList.toggle("is-on", state.turn); t.setAttribute("aria-pressed", String(state.turn)); }
  /** From the landing site to the gallery "Spacecraft in 3D". */
  async function lookAtCraft(n) {
    try {
      craft.list ||= (await (await fetch("/api/openspace/models")).json()).models;
      const asset = craft.list.find((m) => m.name === n.model);
      if (!asset) return announce?.(`The 3D model of ${n.name} is not on this PC.`);
      const place = state.world;
      closeOverlay(panel);
      const A = window.__antariksha;
      A.setAtlasMode("models", false);
      A.scene.setModelPlace(place);
      for (let i = 0; i < 40 && !A.loadModel(asset.id); i++) await new Promise((r) => setTimeout(r, 150));      // the gallery reads its list first
    } catch { announce?.("The 3D model could not be opened."); }
  }
  let typing = 0;
  $("[data-search]").addEventListener("input", (e) => { state.query = e.target.value; clearTimeout(typing); typing = setTimeout(renderList, 160); });
  $("[data-type]").addEventListener("change", (e) => { state.type = e.target.value; if (state.type[0] === "@" && !state.landings) panel.querySelector('[data-toggle="landings"]').click(); renderList(); touch(); });
  $("[data-world]").addEventListener("change", (e) => go(e.target.value));
  $("[data-sun]").addEventListener("input", (e) => { state.sun = Number(e.target.value); touch(); });
  $("[data-tilt]").addEventListener("input", (e) => { flight = null; setTilt(Number(e.target.value)); });

  // ── frame: draws only when something changed ──
  const skyTurn = new THREE.Quaternion();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    stepFlight(now); drift(now);
    if (coming.length) addCell(coming.shift());                    // one strip a picture, so that none of them comes late
    if (state.real && state.world && sunNow() && sunWas.distanceToSquared(sunDir) > 1e-7) { sunWas.copy(sunDir); dirty = true; }
    if (scaleWas !== glass.scale) { scaleWas = glass.scale; resize(); }
    if (state.world && (dirty || glass.moved())) {
      dirty = false;
      placeCamera();
      placeCraft();
      const sky = window.__antariksha?.scene?.studio?.();
      renderer.autoClear = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = sky?.exposure ?? 1;
      const turn = stand(state.world, steady(state.world, clock.t, clock.rate), skyTurn) || undefined;      // the stars that are really behind it now
      sky?.drawSky?.(renderer, camera, { figures: false, turn });
      renderer.autoClear = false; renderer.clearDepth(); renderer.toneMapping = THREE.NoToneMapping;
      renderer.render(scene, camera);
      lens.draw();
      drawLabels(); hud();
      $("[data-tilt]").value = cam.tilt;
    } else if (moved && now - moved > 220) { moved = 0; wantCells(); }
    else if (moonmap.pause && now > moonmap.pause) { moonmap.pause = 0; wantCells(); }
  }
  new MutationObserver(() => { if (!panel.classList.contains("is-open")) { cancelAnimationFrame(raf); raf = 0; } }).observe(panel, { attributes: true, attributeFilter: ["class"] });

  return {
    element: panel,
    cam, state, moonmap,
    zoom(f) { flight = null; far = clamp((far ?? cam.range) * f, nearest(), homeRange() * 1.6); touch(); },
    fit: () => flyTo({ lat: 0, lon: cam.lon, range: homeRange() }),
    async open(world, index, site) {
      initThree();
      openOverlay(panel, $("[data-search]"));
      resize();
      if (!raf) raf = requestAnimationFrame(frame);
      try { state.moon = (await (await fetch("/api/worlds")).json()).moon; } catch { /* the Moon keeps its softer map */ }
      const chosen = window.__antariksha?.scene?.studio?.().selectedId;
      await go(world || state.world || (ALL[chosen] ? chosen : "moon"), index, site);
    },
  };
}
