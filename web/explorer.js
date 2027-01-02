// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Moon System Explorer (claude edition)
// Every moon in the JPL satellite kernels (423, irregular swarms included),
// drawn at TRUE scale around its planet, or on a compressed log scale.
// • positions: SPICE states from /api/moons (set=all, elements=1)
// • motion between syncs: two-body Kepler propagation of the osculating
//   elements, re-synced from SPICE every 20 simulated days
// • colour = family: regular · irregular prograde · irregular retrograde
// • families chart: semi-major axis vs inclination (the classic plot that
//   reveals the Himalia, Carme, Ananke, Pasiphae… collisional families)
// • sound: each large regular moon plucks a note as it passes the Sun-line, so the
//   1:2:4 Laplace resonance of Io, Europa and Ganymede becomes audible
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ringTransparency } from "./scene.js";
import { WORLD_MAPS } from "./worlds.js";
import { pluck, audioReady, pentatonic, silence } from "./sonify.js";
import { createLens, glass } from "/ui/glass/lens.js";
import { clock } from "/ui/glass/clock.js";
import { cityLights } from "/ui/real.js";
import { stand, steady, sunward, turns } from "/ui/glass/turn.js";
import { exportCsv } from "./instruments.js";
import { DeepShaderMaterial } from "/ui/glass/depth.js";

const OS = "/data/openspace-0.22.1/sync/http";
const SYSTEMS = [
  { id: "earth", name: "Earth", glyph: "", tex: `${OS}/earth_textures/2/earth_bluemarble.jpg` },
  { id: "mars", name: "Mars", glyph: "", tex: `${OS}/mars_textures/3/mars.png` },
  { id: "jupiter", name: "Jupiter", glyph: "", tex: `${OS}/userinterface_maps/1/jupiter.jpg` },
  { id: "saturn", name: "Saturn", glyph: "", tex: `${OS}/saturn_textures/4/saturn.jpg`, rings: [1.239, 2.27] },
  { id: "uranus", name: "Uranus", glyph: "", tex: `${OS}/uranus_textures/1/uranus.jpg`, rings: [1.64, 2.01], faintRings: true },
  { id: "neptune", name: "Neptune", glyph: "", tex: `${OS}/neptune_textures/1/neptune.jpg` },
  { id: "pluto", name: "Pluto", glyph: "", tex: `${OS}/userinterface_maps/1/pluto.jpg` },
];
const RING_TEX = { color: `${OS}/saturn_textures/4/color_original_single.png`, alpha: `${OS}/saturn_textures/4/trans_original_single.png` };
const EARTH_NIGHT = `${OS}/earth_textures/3/earth_night.png`;
const FAMILY = {
  regular: { name: "Close in", color: "#9fd8ff" },
  "irregular-pro": { name: "Far out, forwards", color: "#ffc46b" },
  "irregular-retro": { name: "Far out, backwards", color: "#ff6f9f" },
};
const GM_SUN = 132712440018; // km^3 s^-2
const KM_AU = 149597870.7;
const DAY = 86400e3;
const D2R = Math.PI / 180;
const BALL = new THREE.SphereGeometry(1, 48, 32);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const app = () => window.__antariksha;
const familyOf = (m) => (m.elements?.group === "regular" ? "regular" : m.elements?.retrograde ? "irregular-retro" : "irregular-pro");
// Moons that play a note: regular, and at least 5% as wide as the system's largest moon. Without the
// size limit Metis, Adrastea, Amalthea and Thebe ring many times a second and bury Io, Europa and Ganymede.
const isVoiced = (m, largestKm) => m.major && familyOf(m) === "regular" && (m.radiusKm || 0) >= largestKm * 0.05;
const fmtKm = (km) => (km >= 1e6 ? `${(km / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 })} million km` : `${Math.round(km).toLocaleString()} km`);
const fmtDays = (d) => (d == null ? "—" : d < 2 ? `${(d * 24).toFixed(1)} h` : d < 800 ? `${d.toFixed(2)} days` : `${(d / 365.25).toFixed(2)} years`);

// ecliptic (x,y,z) -> scene (x, z, -y), same convention as the main atlas
const toScene = (x, y, z, out) => out.set(x, z, -y);

function keplerPosition(el, dtSec, out) {
  const a = el.aKm, e = el.e;
  const n = (2 * Math.PI) / (el.periodDays * 86400);
  let M = el.m0Deg * D2R + n * dtSec;
  M = ((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  let E = e < 0.8 ? M : Math.PI;
  for (let k = 0; k < 12; k++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-10) break;
  }
  return orbitPoint(el, E, out);
}

function orbitPoint(el, E, out) {
  const a = el.aKm, e = el.e;
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  const r = a * (1 - e * Math.cos(E));
  const O = el.nodeDeg * D2R, w = el.argpDeg * D2R, i = el.iDeg * D2R;
  const u = w + nu;
  const x = r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * Math.cos(i));
  const y = r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * Math.cos(i));
  const z = r * Math.sin(u) * Math.sin(i);
  out[0] = x; out[1] = y; out[2] = z;
  return out;
}

export function createExplorer({ openOverlay, closeOverlay, announce }) {
  const panel = document.createElement("section");
  panel.className = "studio-explorer studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "studioExplorerTitle");
  panel.setAttribute("tabindex", "-1");
  panel.setAttribute("inert", "");
  panel.innerHTML = `
    <header class="studio-explorer-head">
      <div><span class="studio-kicker">Moon system explorer · JPL satellite kernels</span><h2 id="studioExplorerTitle">Moons</h2></div>
      <nav class="studio-tabs" role="tablist" aria-label="Planet system">${SYSTEMS.map((s) => `<button type="button" role="tab" data-sys="${s.id}" aria-selected="false"><span aria-hidden="true">${s.glyph}</span>${s.name}<small data-count="${s.id}"></small></button>`).join("")}</nav>
      <button type="button" class="studio-close" data-close aria-label="Close moon explorer">×</button>
    </header>
    <div class="studio-explorer-main">
      <div class="studio-explorer-view" data-view><div class="studio-explorer-labels" data-labels aria-hidden="true"></div>
        <div class="studio-explorer-hud" data-hud></div>
        <div class="studio-explorer-scalebar" data-scalebar aria-hidden="true"><i></i><span></span></div>
      </div>
      <aside class="studio-explorer-side">
        <div class="studio-explorer-stats" data-stats></div>
        <div class="studio-explorer-filters" role="group" aria-label="Families">${Object.entries(FAMILY).map(([k, f]) => `<button type="button" class="studio-chip is-on" data-fam="${k}" aria-pressed="true"><i style="background:${f.color}"></i>${f.name}</button>`).join("")}</div>
        <svg class="studio-families" data-chart viewBox="0 0 320 170" role="img" aria-label="Families chart: distance against inclination"></svg>
        <input class="studio-input" type="search" data-search placeholder="Search the moons" aria-label="Search moons">
        <ol class="studio-explorer-list" data-list></ol>
        <div class="studio-explorer-card" data-card hidden></div>
      </aside>
    </div>
    <footer class="studio-explorer-foot">
      <div class="studio-seg" role="group" aria-label="Scale"><button type="button" data-scale="true" aria-pressed="true">True distances</button><button type="button" data-scale="log" aria-pressed="false">Pulled together</button></div>
      <button type="button" class="studio-chip" data-toggle="turn" aria-pressed="false" title="The view goes around slowly until you touch it">Turn by itself</button>
      <button type="button" class="studio-chip is-on" data-toggle="orbits" aria-pressed="true">Orbits</button>
      <button type="button" class="studio-chip" data-toggle="allLabels" aria-pressed="false">All names</button>
      <button type="button" class="studio-chip is-on" data-toggle="hill" aria-pressed="true">Edge of its pull</button>
      <button type="button" class="studio-chip" data-toggle="sound" aria-pressed="false" title="Each large regular moon plucks a note when it passes the Sun-line">Play notes</button>
      <button type="button" class="studio-btn" data-fit>All moons</button>
      <button type="button" class="studio-btn" data-csv>Save table</button>
    </footer>`;
  document.body.append(panel);
  const $ = (sel) => panel.querySelector(sel);
  const view = $("[data-view]"), labelsEl = $("[data-labels]");

  const state = {
    system: "jupiter", data: null, moons: [], t0: 0, simTime: Date.now(), playing: false, rate: 2,
    scale: "true", families: new Set(Object.keys(FAMILY)), orbits: true, allLabels: false, hill: true, sound: false,
    selected: null, query: "", loading: false, lastSync: 0, counts: {},
  };

  // ── three.js ──
  let moonBalls, lens, renderer, scene, camera, controls, sunLight, planetGroup, orbitLines, moonPoints, hillRing, selRing, sunArrow;
  let raf = 0, lastFrame = 0;
  const loader = new THREE.TextureLoader();
  const texCache = new Map();
  const tex = (url, srgb = true) => {
    if (!texCache.has(url)) { const t = loader.load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; texCache.set(url, t); }
    return texCache.get(url);
  };

  /** The map of a world with longitude 0 in the middle; some of the files begin at another one. */
  function turned(w) {
    if (w.left === -180) return tex(w.map);
    const key = w.map + "|turned";
    if (!texCache.has(key)) loader.load(w.map, (t) => { t.wrapS = THREE.RepeatWrapping; t.offset.x = (-180 - w.left) / 360; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; texCache.set(key, t); moonBalls?.children.forEach((b) => { if (WORLD_MAPS[b.userData.id] === w) { b.material.map = t; b.material.needsUpdate = true; } }); });
    return texCache.get(key) || null;
  }

  function initThree() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true });
    lens = createLens(renderer, { sun: sunOnScreen });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    view.prepend(renderer.domElement);
    renderer.domElement.setAttribute("aria-label", "3D moon system. Drag to orbit, scroll to zoom, click a moon to inspect it, double-click to fly to it.");
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, 1, 0.01, 1e7);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    scene.add(new THREE.AmbientLight(0x8090b8, 0.07));
    sunLight = new THREE.DirectionalLight(0xfff2dd, 4);
    scene.add(sunLight, sunLight.target);
    // the sky behind comes from the main picture (drawSky)
    selRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }));
    selRing.renderOrder = 10;
    selRing.visible = false;
    scene.add(selRing);
    new ResizeObserver(resize).observe(view);
    renderer.domElement.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; if (visit) visit.flight = null; });
    renderer.domElement.addEventListener("wheel", () => { if (visit) visit.flight = null; }, { passive: true });
    renderer.domElement.addEventListener("pointerup", onPick);
  }
  let downAt = [0, 0];
  let firstTap = null;                 // a second click at once flies to the moon the first one chose
  let moonRead = false;                // the voice reads the card of a moon chosen here
  let visit = null;                    // the moon the camera turns around: { moon, last, flight }

  function resize() {
    if (!renderer) return;
    const w = Math.max(1, view.clientWidth), h = Math.max(1, view.clientHeight);
    renderer.setPixelRatio(glass.pixelRatio(w, h));
    if (moonPoints) moonPoints.material.uniforms.pr.value = renderer.getPixelRatio();
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // distance mapping in planet radii
  const mapR = (d) => (state.scale === "true" || d <= 1 ? d : 1 + 7 * Math.log10(d));
  const tmp = [0, 0, 0];
  const v3 = new THREE.Vector3();
  function placeKm(x, y, z, out) {
    const R = state.data.planetRadiusKm;
    const d = Math.hypot(x, y, z) / R;
    const k = d > 0 ? mapR(d) / d / R : 0;
    return toScene(x * k, y * k, z * k, out);
  }

  /** The Earth by day, and on its night side the lights of the cities. */
  const lamps = { value: 1.5 }, sunSeen = { value: new THREE.Vector3() };          // where the Sun is, as the camera sees it
  function earthMaterial(sys) {
    const m = new THREE.MeshStandardMaterial({ map: tex(sys.tex), roughness: 0.85, emissive: 0xffffff, emissiveMap: tex(EARTH_NIGHT) });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.sunSeen = sunSeen; shader.uniforms.lamps = lamps;
      shader.fragmentShader = "uniform vec3 sunSeen; uniform float lamps;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance *= lamps * (1.0 - smoothstep(-0.16, 0.06, dot(normalize(vNormal), sunSeen)));");
    };
    return m;
  }

  function buildSystem() {
    const sys = SYSTEMS.find((s) => s.id === state.system);
    if (planetGroup) { scene.remove(planetGroup); planetGroup.traverse((o) => { o.geometry?.dispose(); }); }
    planetGroup = new THREE.Group();
    const planet = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), state.system === "earth" ? earthMaterial(sys) : new THREE.MeshStandardMaterial({ map: tex(sys.tex), roughness: 0.92 }));
    planetGroup.add(planet);
    if (sys.rings) {
      const [r0, r1] = sys.rings;
      const geo = new THREE.RingGeometry(r0, r1, 192, 1);
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getY(i)); uv.setXY(i, (r - r0) / (r1 - r0), 0.5); }
      const mat = sys.faintRings
        ? new THREE.MeshBasicMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
        : new THREE.MeshStandardMaterial({ map: tex(RING_TEX.color), alphaMap: tex(RING_TEX.alpha, false), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 1 });
      if (!sys.faintRings) ringTransparency(mat);
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      planetGroup.add(ring);
    }
    scene.add(planetGroup);
    buildOrbits();
    buildHill();
    buildSunArrow();
    arrive();
  }

  function visibleMoons() {
    return state.moons.filter((m) => m.elements?.aKm && state.families.has(familyOf(m)));
  }

  function buildOrbits() {
    if (orbitLines) { scene.remove(orbitLines); orbitLines.geometry.dispose(); }
    if (moonPoints) { scene.remove(moonPoints); moonPoints.geometry.dispose(); }
    const list = visibleMoons();
    const SEG = 160;
    const pos = new Float32Array(list.length * SEG * 2 * 3);
    const col = new Float32Array(list.length * SEG * 2 * 3);
    const c = new THREE.Color();
    let o = 0;
    for (const m of list) {
      c.set(FAMILY[familyOf(m)].color);
      const dim = m === state.selected ? 1 : m.major ? 0.7 : 0.38;
      let prev = null;
      for (let s = 0; s <= SEG; s++) {
        orbitPoint(m.elements, (s / SEG) * Math.PI * 2, tmp);
        placeKm(tmp[0], tmp[1], tmp[2], v3);
        if (prev) {
          pos.set([prev.x, prev.y, prev.z, v3.x, v3.y, v3.z], o * 3);
          col.set([c.r * dim, c.g * dim, c.b * dim, c.r * dim, c.g * dim, c.b * dim], o * 3);
          o += 2;
        }
        prev = (prev || new THREE.Vector3()).copy(v3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos.subarray(0, o * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(col.subarray(0, o * 3), 3));
    orbitLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
    orbitLines.visible = state.orbits;
    scene.add(orbitLines);

    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(list.length * 3), 3));
    const pc = new Float32Array(list.length * 3), ps = new Float32Array(list.length);
    list.forEach((m, i) => { c.set(FAMILY[familyOf(m)].color); pc.set([c.r, c.g, c.b], i * 3); ps[i] = m.major ? 9 : 4.5; });
    pg.setAttribute("color", new THREE.BufferAttribute(pc, 3));
    pg.setAttribute("size", new THREE.BufferAttribute(ps, 1));
    moonPoints = new THREE.Points(pg, new DeepShaderMaterial({
      transparent: true, depthWrite: false, vertexColors: true,
      uniforms: { pr: { value: renderer.getPixelRatio() } },
      vertexShader: `attribute float size; varying vec3 vC; uniform float pr; void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=size*pr; }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 p=gl_PointCoord-.5; float d=length(p); if(d>.5) discard; float a=smoothstep(.5,.18,d); gl_FragColor=vec4(vC*(1.15-d),a); }`,
    }));
    moonPoints.userData.list = list;
    if (moonBalls) { scene.remove(moonBalls); moonBalls.children.forEach((b) => b.material.dispose()); }
    moonBalls = new THREE.Group();
    for (const m of list) if (m.radiusKm > 100) {          // at its true size, with its own map where there is one
      const w = WORLD_MAPS[m.name.toLowerCase()], ball = new THREE.Mesh(BALL, new THREE.MeshStandardMaterial({ map: w?.map ? turned(w) : null, color: w?.map ? 0xffffff : 0x9a9aa0, roughness: 0.95 }));
      ball.scale.setScalar(m.radiusKm / state.data.planetRadiusKm); ball.userData.moon = m; ball.userData.id = m.name.toLowerCase(); moonBalls.add(ball);
    }
    scene.add(moonBalls);
    moonPoints.renderOrder = 5;
    scene.add(moonPoints);
    renderList();
    renderChart();
  }

  function hillRadiusKm() {
    const hp = app()?.getPositions?.()?.get(state.system);
    const aAu = hp ? Math.hypot(hp.x, hp.y, hp.z) : null;
    if (!aAu) return null;
    return aAu * KM_AU * Math.cbrt(state.data.gm / (3 * GM_SUN));
  }

  function buildHill() {
    if (hillRing) { scene.remove(hillRing); hillRing.geometry.dispose(); }
    const rh = hillRadiusKm();
    if (!rh) return;
    const pts = [];
    for (let i = 0; i <= 256; i++) { const a = (i / 256) * Math.PI * 2; placeKm(Math.cos(a) * rh, Math.sin(a) * rh, 0, v3); pts.push(v3.clone()); }
    hillRing = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0x8fa3d6, dashSize: 6, gapSize: 4, transparent: true, opacity: 0.55 }));
    hillRing.computeLineDistances();
    hillRing.visible = state.hill;
    hillRing.userData.radiusKm = rh;
    scene.add(hillRing);
  }

  const sunIs = new THREE.Vector3(1, 0, 0);
  /** Towards the Sun, at the moment of the clock. */
  const sunDirection = () => sunward(state.system, state.simTime, sunIs) || sunIs;

  function buildSunArrow() {
    if (sunArrow) scene.remove(sunArrow);
    const dir = sunDirection();
    sunLight.position.copy(dir).multiplyScalar(1000);
    sunArrow = new THREE.ArrowHelper(dir, new THREE.Vector3(), 3.2, 0xffd27a, 0.5, 0.28);
    scene.add(sunArrow);
  }

  function extentR() {
    const list = visibleMoons();
    if (!list.length) return 4;
    const ds = list.map((m) => mapR((m.elements.aKm * (1 + m.elements.e)) / state.data.planetRadiusKm)).sort((a, b) => a - b);
    return ds[Math.floor(ds.length * 0.96)] || ds[ds.length - 1];
  }

  /** The first look: the planet large enough to see its day and night, its big moons around it. "All moons" goes further out. */
  function arrive() {
    const large = visibleMoons().filter((m) => m.major).map((m) => mapR(m.elements.aKm / state.data.planetRadiusKm)).sort((a, b) => a - b);
    fit(Math.min(extentR(), 5, large.length ? large[large.length >> 1] : 5));
    controls.maxDistance = Math.max(controls.maxDistance, extentR() * 48); camera.far = controls.maxDistance * 10; camera.updateProjectionMatrix();
    const home = state.system === "earth" && glass.home;
    if (!home) return;
    // the Earth is seen from above the place where you live
    const lat = Math.max(-50, Math.min(50, home.lat)) * Math.PI / 180, lon = home.lon * Math.PI / 180, far = camera.position.length();
    camera.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)).multiplyScalar(far).applyQuaternion(stand("earth", clock.t, new THREE.Quaternion()));
  }

  function fit(target) {
    visit = null;
    const ext = target ?? extentR();
    const dist = Math.max(4, ext * 2.4);
    // from the day side, a little beside the Sun, so that both day and night are in the picture
    const dir = sunDirection().clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.9).setY(0.5).normalize();
    camera.position.copy(dir.multiplyScalar(dist));
    controls.target.set(0, 0, 0);
    camera.near = Math.max(0.005, dist / 1e5);
    camera.far = dist * 200;
    camera.updateProjectionMatrix();
    controls.minDistance = 0.002;
    controls.maxDistance = dist * 20;
  }

  // ── data ──
  async function load(system, epoch) {
    state.loading = true;
    renderHud("Reading the orbits…");
    const params = new URLSearchParams({ systems: system, set: "all", elements: "1", epoch: new Date(epoch).toISOString() });
    try {
      const r = await fetch(`/api/moons?${params}`);
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || r.statusText);
      const sys = d.systems[system];
      if (!sys) throw new Error(d.skipped?.[system] || "No data for this system at this epoch");
      const keepSel = state.selected?.naif;
      state.data = sys;
      state.moons = sys.moons.filter((m) => m.elements);
      state.t0 = Date.parse(d.epoch);
      state.lastSync = state.t0;
      state.counts[system] = sys.moonCount;
      state.selected = state.moons.find((m) => m.naif === keepSel) || null;
      if (visit) visit.moon = state.moons.find((m) => m.naif === visit.moon.naif) || visit.moon;
      return true;
    } catch (err) {
      renderHud(`Unavailable: ${esc(err.message)}`);
      return false;
    } finally {
      state.loading = false;
    }
  }

  /** The notes of the moons, on or off; the button always shows what can be heard. */
  function setSound(on) {
    state.sound = on;
    prevPhase.clear();
    const b = $('[data-toggle="sound"]');
    b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on));
    if (!on) return silence();
    window.__antarikshaVoice?.hush();
    audioReady();
    if (!state.playing) clock.play(DAY / 1000);
    announce?.("Resonance sound on: each large regular moon plays a note as it passes the Sun-line");
  }

  async function switchSystem(id) {
    if (id !== state.system) { setSound(false); if (moonRead) { moonRead = false; window.__antarikshaVoice?.hush(); } }   // the sound belongs to the planet that was left
    state.system = id;
    state.selected = null;
    panel.querySelectorAll("[data-sys]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.sys === id)));
    $("#studioExplorerTitle").textContent = `${SYSTEMS.find((s) => s.id === id).name} system`;
    if (await load(id, state.simTime)) { buildSystem(); renderCard(); }
    updateCounts();
    // the count widens the tab: in a narrow window keep all of the chosen one in sight
    if (state.system === id) panel.querySelector(`[data-sys="${id}"]`).scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function updateCounts() {
    for (const [k, n] of Object.entries(state.counts)) { const el = panel.querySelector(`[data-count="${k}"]`); if (el) el.textContent = n; }
  }

  // ── frame ──
  const prevPhase = new Map();             // where each moon stood, for its note
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    if (!state.data) return;
    if (scaleWas !== glass.scale) { scaleWas = glass.scale; resize(); }
    state.simTime = clock.t; state.playing = clock.playing && Math.abs(clock.rate) > 60;
    // resync from SPICE every 20 simulated days (irregular orbits are perturbed by the Sun)
    if (!state.loading && Math.abs(state.simTime - state.lastSync) > 20 * DAY) {
      state.lastSync = state.simTime;
      load(state.system, state.simTime).then((ok) => { if (ok) { buildOrbits(); } });
    }
    const list = moonPoints?.userData.list || [];
    const attr = moonPoints?.geometry.getAttribute("position");
    const dtSec = (state.simTime - state.t0) / 1000;
    const sunDir = sunDirection();
    const largestKm = list.reduce((r, m) => Math.max(r, m.radiusKm || 0), 0);
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      keplerPosition(m.elements, dtSec, tmp);
      placeKm(tmp[0], tmp[1], tmp[2], v3);
      attr.setXYZ(i, v3.x, v3.y, v3.z);
      m._scene = m._scene || new THREE.Vector3();
      m._scene.copy(v3);
      if (state.sound && state.playing && isVoiced(m, largestKm)) {
        const ph = Math.atan2(v3.clone().cross(sunDir).y, v3.dot(sunDir));
        const pp = prevPhase.get(m.naif);
        // the sign flips at the Sun-line and on the far side; the size of the step rules out the far side.
        // Prograde moons cross from + to −, retrograde ones (Triton) from − to +
        if (pp !== undefined && (pp < 0) !== (ph < 0) && Math.abs(ph - pp) < 1.5) {
          // shorter period -> higher note (Kepler: pitch ∝ orbital frequency, folded into a pentatonic scale)
          const f = pentatonic(Math.round(12 * Math.log2(7 / Math.cbrt(m.elements.periodDays))));
          pluck(Math.min(1760, Math.max(110, f)), 0.22, Math.max(-0.8, Math.min(0.8, v3.x / (Math.abs(v3.z) + Math.abs(v3.x) + 1e-6))));
        }
        prevPhase.set(m.naif, ph);
      }
    }
    if (attr) attr.needsUpdate = true;
    // every world with the side to the Sun and to its planet that it has at this moment
    const spin = (id) => steady(id, state.simTime, clock.rate);
    stand(state.system, spin(state.system), planetGroup.quaternion);
    moonBalls?.children.forEach((b) => {
      const at = b.userData.moon._scene, id = b.userData.id;
      if (!at) return;
      b.position.copy(at);
      if (turns(id)) stand(id, spin(id), b.quaternion); else b.rotation.y = Math.atan2(at.z, -at.x);     // the same side to the planet
    });
    sunLight.position.copy(sunDir).multiplyScalar(1000);
    lamps.value = 1.5 * cityLights(state.simTime);
    sunSeen.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
    sunArrow?.setDirection(sunDir);
    if (state.selected?._scene) {
      selRing.visible = true;
      selRing.position.copy(state.selected._scene);
      selRing.quaternion.copy(camera.quaternion);
      selRing.scale.setScalar(camera.position.distanceTo(state.selected._scene) * 0.022);
    } else selRing.visible = false;
    controls.minDistance = visit ? 0.002 : 1.3;
    followVisit(now);
    controls.autoRotate = Boolean(state.turn); controls.autoRotateSpeed = 0.7;
    controls.update(dt);
    const sky = app()?.scene?.studio?.();
    renderer.toneMappingExposure = sky?.exposure ?? 1;
    renderer.autoClear = true;
    sky?.drawSky?.(renderer, camera);
    renderer.autoClear = false; renderer.clearDepth();
    renderer.render(scene, camera);
    renderer.autoClear = true;
    lens.draw();
    updateLabels(list);
    updateScaleBar();
  }

  let scaleWas = 0;
  function sunOnScreen(out) {
    v3.copy(sunDirection()).multiplyScalar(1e5).add(camera.position).project(camera);
    return v3.z < 1 ? out.set(v3.x * 0.5 + 0.5, v3.y * 0.5 + 0.5) : out.set(0.5 - v3.x * 4, 0.5 - v3.y * 4);
  }

  const labelPool = [];
  function updateLabels(list) {
    const w = view.clientWidth, h = view.clientHeight;
    const show = list.filter((m) => m._scene && (state.allLabels || m.major || m === state.selected)).slice(0, state.allLabels ? 160 : 40);
    const taken = [];
    let n = 0;
    for (const m of show) {
      v3.copy(m._scene).project(camera);
      if (v3.z > 1) continue;
      const x = (v3.x * 0.5 + 0.5) * w, y = (-v3.y * 0.5 + 0.5) * h;
      if (x < 0 || y < 0 || x > w || y > h || glass.rects.some((r) => x + 8 < r.right && x + 90 > r.left && y - 10 < r.bottom && y + 12 > r.top)) continue;
      if (m !== state.selected && taken.some(([tx, ty]) => Math.abs(tx - x) < 70 && Math.abs(ty - y) < 14)) continue;
      taken.push([x, y]);
      const el = labelPool[n] || labelsEl.appendChild(document.createElement("span"));
      labelPool[n++] = el;
      el.textContent = m.name;
      el.className = `${m === state.selected ? "is-sel " : ""}fam-${familyOf(m)}`;
      el.style.transform = `translate(${x + 8}px, ${y - 8}px)`;
      el.hidden = false;
    }
    for (let i = n; i < labelPool.length; i++) labelPool[i].hidden = true;
  }

  let tall = 0;                                  // the height of the view, asked only when it changes: asking stops the browser
  new ResizeObserver(() => { tall = view.clientHeight; }).observe(view);
  function updateScaleBar() {
    const bar = $("[data-scalebar]");
    if (state.scale !== "true") { bar.hidden = true; return; }
    bar.hidden = false;
    const dist = camera.position.distanceTo(controls.target);
    const worldPerPx = (2 * dist * Math.tan((camera.fov * D2R) / 2)) / (tall || view.clientHeight);
    const km = worldPerPx * 120 * state.data.planetRadiusKm;
    const nice = 10 ** Math.floor(Math.log10(km));
    const step = [1, 2, 5].map((k) => k * nice).filter((v) => v <= km).pop() || nice;
    const long = `${((step / km) * 120).toFixed(1)}px`, words = fmtKm(step);
    if (bar.dataset.now === long + words) return;
    bar.dataset.now = long + words;
    bar.querySelector("i").style.width = long;
    bar.querySelector("span").textContent = words;
  }

  function onPick(e) {
    if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    const tapped = firstTap;
    firstTap = null;
    if (tapped && e.timeStamp - tapped.at < 420 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 12) return goTo(tapped.moon);
    const r = renderer.domElement.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    let best = null, bd = 14;
    for (const m of moonPoints?.userData.list || []) {
      if (!m._scene) continue;
      v3.copy(m._scene).project(camera);
      if (v3.z > 1) continue;
      const d = Math.hypot((v3.x * 0.5 + 0.5) * r.width - px, (-v3.y * 0.5 + 0.5) * r.height - py);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return;
    firstTap = { at: e.timeStamp, x: e.clientX, y: e.clientY, moon: best };
    select(best);
  }

  /** Fly to a moon, then stay with it as it moves. */
  function goTo(m) {
    if (!m?._scene) return;
    const offset = camera.position.clone().sub(controls.target);
    const to = m.radiusKm > 100 && state.scale === "true" ? m.radiusKm / state.data.planetRadiusKm * 7 : Math.max(1.5, Math.min(offset.length(), m._scene.length() * 0.5));
    visit = { moon: m, last: m._scene.clone(), flight: { started: performance.now(), target: controls.target.clone(), direction: offset.clone().normalize(), from: offset.length(), to } };
  }

  function followVisit(now) {
    if (!visit?.moon._scene) return;
    const at = visit.moon._scene, f = visit.flight;
    if (f) {
      const t = Math.min(1, Math.max(0, (now - f.started) / 850)), ease = t * t * (3 - 2 * t);
      controls.target.lerpVectors(f.target, at, ease);
      camera.position.copy(controls.target).addScaledVector(f.direction, f.from * (f.to / f.from) ** ease);
      if (t >= 1) visit.flight = null;
    } else {
      const step = at.clone().sub(visit.last);
      controls.target.add(step);
      camera.position.add(step);
    }
    visit.last.copy(at);
  }

  function select(m, fly = false) {
    state.selected = m;
    buildOrbits();
    renderCard();
    if (fly) goTo(m);
    announce?.(`${m.name} selected`);
    moonRead = true;
    // voiceover (web/ui/voiceover.js) listens for this; explorer stays independent of it
    window.dispatchEvent(new CustomEvent("antariksha:select", { detail: { kind: "moon", name: m.name, planet: SYSTEMS.find((s) => s.id === state.system)?.name || "", radiusKm: m.radiusKm || null, aKm: m.elements ? Math.round(m.elements.aKm) : null, periodDays: m.elements ? Math.round(m.elements.periodDays * 10) / 10 : null, retrograde: Boolean(m.elements?.retrograde), irregular: familyOf(m) !== "regular" } }));
  }

  // ── side panel ──
  function renderHud(msg) { $("[data-hud]").innerHTML = msg ? `<span>${msg}</span>` : ""; }

  function renderList() {
    const q = state.query.toLowerCase();
    const list = visibleMoons().filter((m) => !q || m.name.toLowerCase().includes(q) || String(m.naif).includes(q))
      .sort((a, b) => a.elements.aKm - b.elements.aKm);
    $("[data-list]").innerHTML = list.slice(0, 400).map((m) => `<li><button type="button" data-moon="${m.naif}" class="${m === state.selected ? "is-sel" : ""}"><i style="background:${FAMILY[familyOf(m)].color}"></i><b>${esc(m.name)}</b><small>${fmtKm(m.elements.aKm)} · ${fmtDays(m.elements.periodDays)}</small></button></li>`).join("");
    const all = state.moons;
    const fam = (k) => all.filter((m) => familyOf(m) === k).length;
    const rh = hillRadiusKm();
    $("[data-stats]").innerHTML = `
      <div><b>${state.data.moonCount}</b><span>moons</span></div>
      <div><b>${fam("regular")}</b><span>close in</span></div>
      <div><b>${fam("irregular-pro")}</b><span>far out, forwards</span></div>
      <div><b>${fam("irregular-retro")}</b><span>far out, backwards</span></div>
      <p>${rh ? `Moons can hold on up to ${fmtKm(rh)} from the planet. ` : ""}Orbits from the JPL files ${esc(state.data.kernels.join(", "))}.</p>`;
    renderHud(state.data.moons.length < state.data.moonCount ? `${state.data.moonCount - state.data.moons.length} moons have no known position on this date` : "");
  }

  function renderChart() {
    const svg = $("[data-chart]");
    const list = visibleMoons();
    if (!list.length) { svg.innerHTML = ""; return; }
    const R = state.data.planetRadiusKm;
    const xs = list.map((m) => Math.log10(m.elements.aKm / R));
    const x0 = Math.floor(Math.min(...xs)), x1 = Math.ceil(Math.max(...xs));
    const X = (m) => 34 + ((Math.log10(m.elements.aKm / R) - x0) / Math.max(1e-6, x1 - x0)) * 276;
    const incl = (m) => (familyOf(m) === "regular" ? m.elements.incEquatorDeg : m.elements.iDeg);
    const Y = (m) => 10 + (incl(m) / 180) * 136;
    let ticks = "";
    for (let k = x0; k <= x1; k++) { const x = 34 + ((k - x0) / Math.max(1e-6, x1 - x0)) * 276; ticks += `<line x1="${x}" y1="10" x2="${x}" y2="146" class="grid"/><text x="${x}" y="160" text-anchor="middle">${10 ** k}</text>`; }
    for (const d of [0, 90, 180]) { const y = 10 + (d / 180) * 136; ticks += `<line x1="34" y1="${y}" x2="310" y2="${y}" class="grid${d === 90 ? " mid" : ""}"/><text x="30" y="${y + 3}" text-anchor="end">${d}°</text>`; }
    svg.innerHTML = `${ticks}<text x="172" y="169" text-anchor="middle" class="axis">distance, in radii of the planet</text>
      <text x="8" y="78" class="axis" transform="rotate(-90 8 78)" text-anchor="middle">tilt</text>
      ${list.map((m) => `<circle data-moon="${m.naif}" cx="${X(m).toFixed(1)}" cy="${Y(m).toFixed(1)}" r="${m === state.selected ? 4.5 : m.major ? 3 : 2}" fill="${FAMILY[familyOf(m)].color}" class="${m === state.selected ? "is-sel" : ""}"><title>${esc(m.name)} · ${incl(m).toFixed(1)}°</title></circle>`).join("")}`;
  }

  function renderCard() {
    const card = $("[data-card]");
    const m = state.selected;
    if (!m) { card.hidden = true; return; }
    const el = m.elements, R = state.data.planetRadiusKm;
    card.hidden = false;
    card.innerHTML = `<header><i style="background:${FAMILY[familyOf(m)].color}"></i><div><h3>${esc(m.name)}</h3><small>${FAMILY[familyOf(m)].name}</small></div><button type="button" class="studio-close" data-deselect aria-label="Clear selection">×</button></header>
      <dl>
        <dt>Distance now</dt><dd>${fmtKm(m.distanceKm)} · ${(m.distanceKm / R).toFixed(1)} R</dd>
        <dt>Speed</dt><dd>${m.speedKmS.toFixed(3)} km/s</dd>
        <dt>Mean distance</dt><dd>${fmtKm(el.aKm)}</dd>
        <dt>Once around</dt><dd>${fmtDays(el.periodDays)}${el.retrograde ? ", backwards" : ""}</dd>
        <dt>How stretched (0 is a circle)</dt><dd>${el.e.toFixed(4)}</dd>
        <dt>Tilt of the orbit</dt><dd>${el.incEquatorDeg.toFixed(2)}° to equator · ${el.iDeg.toFixed(2)}° to ecliptic</dd>
        ${m.radiusKm ? `<dt>Mean radius</dt><dd>${m.radiusKm.toLocaleString()} km</dd>` : ""}
      </dl>
      <p class="studio-note">The orbit fits this date. The Sun slowly changes the orbits of the far moons, so it is read again every 20 days.</p>`;
  }

  // ── events ──
  panel.addEventListener("click", (e) => {
    const t = e.target.closest("button, circle");
    if (!t) return;
    if (t.hasAttribute("data-close")) return close();
    if (t.dataset.sys) return switchSystem(t.dataset.sys);
    if (t.dataset.moon) { const m = state.moons.find((x) => String(x.naif) === t.dataset.moon); if (m) select(m, t.tagName === "BUTTON"); return; }
    if (t.hasAttribute("data-deselect")) { state.selected = null; buildOrbits(); return renderCard(); }
    if (t.dataset.fam) {
      const on = !state.families.has(t.dataset.fam);
      on ? state.families.add(t.dataset.fam) : state.families.delete(t.dataset.fam);
      t.classList.toggle("is-on", on); t.setAttribute("aria-pressed", String(on));
      return buildOrbits();
    }
    if (t.dataset.scale) {
      state.scale = t.dataset.scale;
      panel.querySelectorAll("[data-scale]").forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
      buildOrbits(); buildHill(); return fit();
    }
    if (t.dataset.toggle) {
      const k = t.dataset.toggle;
      if (k === "sound") return setSound(!state.sound);
      state[k] = !state[k];
      t.classList.toggle("is-on", state[k]); t.setAttribute("aria-pressed", String(state[k]));
      if (k === "orbits" && orbitLines) orbitLines.visible = state.orbits;
      if (k === "hill" && hillRing) hillRing.visible = state.hill;
      return;
    }
    if (t.hasAttribute("data-fit")) return fit();
    if (t.hasAttribute("data-csv")) {
      const rows = state.moons.map((m) => [m.name, m.naif, familyOf(m), m.distanceKm, m.speedKmS, m.elements.aKm, m.elements.e, m.elements.iDeg, m.elements.incEquatorDeg, m.elements.periodDays, ...m.positionKm]);
      return exportCsv(`moons-${state.system}`, ["Name", "NAIF", "Family", "Distance km", "Speed km/s", "a km", "e", "i ecliptic deg", "i equator deg", "Period days", "x km", "y km", "z km"], rows);
    }
  });
  $("[data-search]").addEventListener("input", (e) => { state.query = e.target.value; renderList(); });

  function close() {
    closeOverlay(panel);
  }
  // stop rendering when hidden
  new MutationObserver(() => {
    if (panel.classList.contains("is-open")) return;
    cancelAnimationFrame(raf); raf = 0; lastFrame = 0;
    if (state.sound) setSound(false);
    if (moonRead) { moonRead = false; window.__antarikshaVoice?.hush(); }
  }).observe(panel, { attributes: true, attributeFilter: ["class"] });

  return {
    element: panel,
    zoom(f) { camera.position.sub(controls.target).multiplyScalar(f).clampLength(controls.minDistance, controls.maxDistance).add(controls.target); },
    fit: () => fit(),
    // transport (Space) — see transport.js
    togglePlay: () => clock.toggle(),
    get playing() { return state.playing; },
    async open(system, moon) {
      initThree();
      const sel = app()?.scene?.studio?.().selectedId;
      const target = system || (SYSTEMS.some((s) => s.id === sel) ? sel : state.system);
      openOverlay(panel, panel.querySelector(`[data-sys="${target}"]`));
      resize();
      state.simTime = clock.t;
      if (!raf) raf = requestAnimationFrame(frame);
      await switchSystem(target);
      const m = moon && state.moons.find((x) => x.name.toLowerCase() === moon.toLowerCase());
      if (m) select(m, true);
      return !moon || Boolean(m);
    },
  };
}
