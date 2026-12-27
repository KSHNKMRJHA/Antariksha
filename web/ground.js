// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — the Moon's ground, close up
//
// Real heights as land you can stand on: the landing places of Chandrayaan-3 and
// Chang'e-6 with the photos of NASA's Lunar Reconnaissance Orbiter laid over them,
// and the lunar south pole, where the Sun only grazes the crater rims. There the
// light is that of the Studio's own time: the shadows are worked out from the
// heights. "Lights on" shows the floors that the Sun never reaches.
// Data: data/ground/ (tools/fetch_ground.py). Lengths are metres; x east, y up, -z north on the map.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three";
import { DeepShaderMaterial } from "/ui/glass/depth.js";
import { clock } from "/ui/glass/clock.js";
import { axes, moonKm, noon } from "/ui/glass/turn.js";

const MOON = 1737400, CELLS = 64, RAD = Math.PI / 180;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const length = (m) => m >= 10000 ? `${Math.round(m / 1000)} km` : m >= 1000 ? `${+(m / 1000).toFixed(1)} km` : m >= 10 ? `${Math.round(m)} m` : `${+m.toFixed(1)} m`;

/** For the search: the ground, the place on it, the name. */
export const GROUND_PLACES = [["chandrayaan3", "vikram", "Chandrayaan-3 landing site, Shiv Shakti point"], ["change6", "change6", "Chang'e-6 landing site"],
  ...["Shackleton", "Shoemaker", "Haworth", "Faustini", "de Gerlache", "Sverdrup", "Slater"].map((n) => ["southpole", n.toLowerCase().replace(" ", ""), `Dark crater ${n}`])];

/** Heights as tools/fetch_ground.py packs them: differences along each row, byte planes, zlib. */
export async function readHeights(url, w, h) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("The heights of this place are not on this computer.");
  const b = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()), n = w * h, out = new Uint32Array(n);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0, sum = 0; x < w; x++, i++) out[i] = sum = (sum + (b[i] | b[i + n] << 8 | b[i + 2 * n] << 16 | b[i + 3 * n] << 24)) | 0;
    if (y % 600 === 599) await new Promise((ok) => setTimeout(ok));
  }
  return new Float32Array(out.buffer);
}

const SAMPLE = `
  precision highp float; precision highp sampler2D;
  uniform sampler2D nearH, farH; uniform vec4 nearBox, farBox;   // x of the west edge, y of the north edge, 1 / width, 1 / height
  uniform vec2 origin;
  vec2 on(vec4 box, vec2 p) { return vec2((p.x - box.x) * box.z, (box.y - p.y) * box.w); }
  float inside(vec2 u) { vec2 e = min(u, 1.0 - u); return clamp(min(e.x, e.y) * 40.0, 0.0, 1.0); }
  /** Height at a place of the map, metres, already bent down with the curve of the Moon. */
  float ground(vec2 p) {
    vec2 u = on(nearBox, p); float k = inside(u), h = 0.0;
    if (k > 0.0) h = texture2D(nearH, u).r;
    if (k < 1.0) h = mix(texture2D(farH, on(farBox, p)).r, h, k);
    vec2 d = p - origin; return h - dot(d, d) / ${(2 * MOON).toFixed(1)};
  }`;
const VERTEX = `${SAMPLE}
  uniform vec3 patchAt; uniform float base; varying vec2 vMap; varying vec3 vEye;
  void main() {
    vec2 p = patchAt.xy + position.xy * patchAt.z;
    float h = ground(p) - position.z * patchAt.z * 1.5;   // z = 1: the skirt that hides the gaps between patches
    vec3 at = vec3(p.x - origin.x, h - base, origin.y - p.y);
    vMap = p; vEye = cameraPosition - at;
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }`;
const FRAGMENT = `${SAMPLE}
  uniform sampler2D photo, wide, dark; uniform vec4 photoBox, wideBox, darkBox;
  uniform vec3 sun; uniform vec2 levels; uniform float cell, hasPhoto, lamp, mark, tint; uniform vec2 span;
  varying vec2 vMap; varying vec3 vEye;
  vec3 slope(vec2 p, float e) { return normalize(vec3(ground(p - vec2(e, 0.0)) - ground(p + vec2(e, 0.0)), 2.0 * e, ground(p + vec2(0.0, e)) - ground(p - vec2(0.0, e)))); }
  /** How much of the Sun's disc stands above the land, seen from here. */
  float sunlight(vec2 p, float h) {
    vec2 way = vec2(sun.x, -sun.z); float flat_ = length(way);
    if (sun.y > 0.5) return 1.0;
    way /= flat_; float rise = sun.y / flat_, open = 1.0, t = cell * (1.0 + 0.5 * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453));
    for (int i = 0; i < 110; i++) {
      vec2 q = p + way * t; vec2 u = on(farBox, q);
      if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) break;
      float over = (h + rise * t - ground(q)) / t;           // the angle between the Sun's middle and the land in front
      open = min(open, clamp(over / 0.0093 + 0.5, 0.0, 1.0));  // the disc is 0.53 degrees wide
      if (open <= 0.0) break;
      t += max(cell * 0.8, t * 0.075);
    }
    return open;
  }
  vec3 heat(float x) { return clamp(vec3(1.9 * x - 0.35, 0.18 + 0.95 * x - 0.25 * x * x, 0.62 - 0.9 * x + 1.15 * x * x), 0.0, 1.0); }
  void main() {
    vec2 f = on(farBox, vMap);
    if (f.x < 0.0 || f.y < 0.0 || f.x > 1.0 || f.y > 1.0 || texture2D(farH, f).g < 0.999) discard;
    float e = max(cell, 0.7 * max(length(dFdx(vMap)), length(dFdy(vMap)))), h = ground(vMap);
    vec3 n = slope(vMap, e), eye = normalize(vEye), c;
    float seen = max(dot(n, eye), 0.05);
    if (hasPhoto > 0.5) {
      float k = inside(on(photoBox, vMap)); vec2 w = on(wideBox, vMap);
      float g = k > 0.0 ? texture2D(photo, on(photoBox, vMap)).r : 0.0;
      if (k < 1.0) g = mix(w.x < 0.0 || w.y < 0.0 || w.x > 1.0 || w.y > 1.0 ? 0.35 : texture2D(wide, w).r, g, k);
      c = vec3(1.0, 0.985, 0.96) * pow(clamp((g - levels.x) / (levels.y - levels.x), 0.0, 1.0), 0.85);
    } else {
      float up = max(dot(n, sun), 0.0), day = up > 0.0 ? sunlight(vMap, h + cell * 0.02) : 0.0;
      float sunny = day * 1.55 * up / (up + 0.55 * seen + 0.02);
      float even = 0.16 + 0.62 * max(dot(n, normalize(vec3(-0.55, 0.62, -0.55))), 0.0);
      c = vec3(1.0, 0.975, 0.93) * (sunny + 0.012) + vec3(0.72, 0.83, 1.0) * even * lamp;
      if (mark > 0.5) { vec2 u = on(darkBox, vMap); if (inside(u) > 0.0) c = mix(c, vec3(0.16, 0.38, 0.95) * (0.35 + 0.9 * even), 0.62 * texture2D(dark, u).r); }
    }
    if (tint > 0.5) { float even = 0.45 + 0.75 * max(dot(n, normalize(vec3(-0.55, 0.62, -0.55))), 0.0); vec2 d = vMap - origin; c = heat(clamp((h + dot(d, d) / ${(2 * MOON).toFixed(1)} - span.x) / (span.y - span.x), 0.0, 1.0)) * even; }
    gl_FragColor = vec4(c, 1.0);
  }`;

export function createGround({ openOverlay, closeOverlay, announce }) {
  const panel = document.createElement("section");
  panel.className = "ground gal studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "The Moon's ground");
  panel.setAttribute("inert", "");
  panel.tabIndex = -1;
  panel.innerHTML = `
    <header class="gal-head">
      <div class="gal-titles"><h2>The Moon's ground</h2></div>
      <div class="gal-tools" role="tablist" data-sites></div>
      <button type="button" class="studio-close" data-close aria-label="Close">×</button>
    </header>
    <div class="gal-detail is-open">
      <div class="gal-stage" data-stage tabindex="0" role="application" aria-label="Land in 3D. Drag to turn, wheel or plus and minus to go closer, arrow keys to move over the land.">
        <div class="ground-names" data-names></div>
        <div class="gal-spin" data-spin hidden></div>
        <span class="gal-zoom" data-how></span>
        <div class="gal-stagebar"><button type="button" data-z="out" aria-label="Further away">−</button><button type="button" data-z="all">From above</button><button type="button" data-z="stand">Stand here</button><button type="button" data-z="in" aria-label="Closer">+</button></div>
      </div>
      <aside class="gal-info" data-info></aside>
    </div>`;
  document.body.append(panel);
  const $ = (s) => panel.querySelector(s), stage = $("[data-stage]");
  const state = { list: null, site: null, place: null, lamp: false, mark: false, tint: false, note: "" };
  const eye = { x: 0, y: 0, far: 1, turn: 0, tilt: 0.9 };         // looks at x, y on the map from this distance; tilt 0 = straight down
  let renderer = null, scene, camera, mesh, land = null, flight = null, dirty = true, loop = 0, loading = 0, sunAt = 0;
  const U = {}, patches = [], frustum = new THREE.Frustum(), ball = new THREE.Sphere(), M = new THREE.Matrix4();

  // ── the 3D side, made at the first opening ──────────────────────────────
  function begin() {
    renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    renderer.setClearColor(0x000000);
    stage.prepend(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(50, 1, 0.5, 2e6);
    renderer.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); state.note = "The graphics card stopped this view. Close the window and open it again."; info(); });
    renderer.domElement.addEventListener("webglcontextrestored", () => { dirty = true; });
    for (const k of ["nearH", "farH", "photo", "wide", "dark"]) U[k] = { value: null };
    for (const k of ["nearBox", "farBox", "photoBox", "wideBox", "darkBox"]) U[k] = { value: new THREE.Vector4() };
    Object.assign(U, { origin: { value: new THREE.Vector2() }, span: { value: new THREE.Vector2() }, levels: { value: new THREE.Vector2(0, 1) }, sun: { value: new THREE.Vector3(0, 1, 0) }, base: { value: 0 }, cell: { value: 1 }, hasPhoto: { value: 0 }, lamp: { value: 0 }, mark: { value: 0 }, tint: { value: 0 } });
    // one patch of 64 by 64 cells with a skirt round it; the shader lays it on the land
    const at = [], index = [], side = CELLS + 3;
    for (let y = -1; y <= CELLS + 1; y++) for (let x = -1; x <= CELLS + 1; x++) at.push(clamp(x, 0, CELLS), -clamp(y, 0, CELLS), x < 0 || y < 0 || x > CELLS || y > CELLS ? 1 : 0);
    for (let y = 0; y < side - 1; y++) for (let x = 0; x < side - 1; x++) { const a = y * side + x; index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1); }
    mesh = new THREE.BufferGeometry();
    mesh.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    mesh.setIndex(index);
    sunDisc = disc("#fff6df", "rgba(255,240,205,0)", 0.27 * 9, "Sun");
    earthDisc = disc("#9cc7ff", "rgba(80,140,255,0)", 0.95 * 2.2, "Earth");
  }
  let sunDisc, earthDisc;
  /** A light in the sky. wide: half of its width in degrees, with the glow round it. */
  function disc(core, rim, wide, name) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64), solid = name === "Sun" ? 0.11 : 0.45;
    r.addColorStop(0, core); r.addColorStop(solid, core); r.addColorStop(solid + 0.03, name === "Sun" ? "rgba(255,240,205,.35)" : rim); r.addColorStop(1, rim);
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    s.userData = { name, wide };
    scene.add(s);
    return s;
  }
  function patch() {
    const at = { value: new THREE.Vector3() }, m = new THREE.Mesh(mesh, new DeepShaderMaterial({ uniforms: { ...U, patchAt: at }, vertexShader: VERTEX, fragmentShader: FRAGMENT, extensions: { derivatives: true } }));
    m.material.side = THREE.DoubleSide;
    m.frustumCulled = false;
    m.userData.at = at.value;
    scene.add(m);
    patches.push(m);
    return m;
  }

  // ── loading a place ─────────────────────────────────────────────────────
  const boxOf = (l) => [l.x, l.y, 1 / (l.w * l.step), 1 / (l.h * l.step)];
  /** Continues the land over cells without a height, so that no triangle at the edge stands up like a tower. */
  function fill(d, w) {
    for (let y = 0, whole = -1; y < d.length / w; y++) {
      const a = y * w;
      let from = 0;
      while (from < w && d[a + from] !== d[a + from]) from++;
      if (from === w) { if (whole >= 0) d.copyWithin(a, whole, whole + w); continue; }
      d.fill(d[a + from], a, a + from);
      for (let x = from + 1; x < w; x++) if (d[a + x] !== d[a + x]) d[a + x] = d[a + x - 1];
      if (whole < 0) for (let k = 0; k < y; k++) d.copyWithin(k * w, a, a + w);
      whole = a;
    }
    return d;
  }
  function floats(data, l, two) {
    let d = data;
    if (two) {                                   // the wider land has holes: the second number says where there is land
      d = new Float32Array(l.w * l.h * 2);
      const full = fill(Float32Array.from(data), l.w);
      for (let i = 0; i < data.length; i++) { d[2 * i] = full[i]; d[2 * i + 1] = data[i] === data[i] ? 1 : 0; }
    }
    const t = new THREE.DataTexture(d, l.w, l.h, two ? THREE.RGFormat : THREE.RedFormat, THREE.FloatType);
    t.internalFormat = two ? "RG32F" : "R32F";
    if (renderer.extensions.has("OES_texture_float_linear")) t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }
  /** A height made from two photos has faults at the edge of the photos: towers and holes. There the averaged land stands in. */
  function mend(near, n, far, f) {
    for (let y = 0, i = 0; y < n.h; y++) {
      const r = Math.floor((f.y - n.y + (y + 0.5) * n.step) / f.step) * f.w;
      for (let x = 0; x < n.w; x++, i++) {
        const v = far[r + Math.floor((n.x - f.x + (x + 0.5) * n.step) / f.step)];
        if (!(Math.abs(near[i] - v) <= f.step)) near[i] = v;
      }
    }
    fill(near, n.w);
  }
  async function image(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("The photo of this place is not on this computer.");
    const t = new THREE.Texture(await createImageBitmap(await r.blob(), { colorSpaceConversion: "none" }));
    t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  }
  async function visit(id, placeId) {
    const site = state.list.find((s) => s.id === id) || state.list[0], mine = ++loading;
    if (!renderer) begin();
    if (state.site?.id === site.id && land) { select(placeId ?? site.places[0]?.id, Boolean(placeId)); return wake(); }
    state.site = site; state.place = null; state.note = ""; state.tint = state.lamp = state.mark = false;
    $("[data-spin]").hidden = false;
    land = null; dirty = true;
    tabs(); info();
    try {
      const dir = `/data/ground/${site.id}/`, facts = await (await fetch(`${dir}grid.json`)).json();
      const [near, far, photo, wide, dark] = await Promise.all([readHeights(dir + facts.near.file, facts.near.w, facts.near.h), readHeights(dir + facts.far.file, facts.far.w, facts.far.h),
        facts.photo && image(dir + facts.photo.file), facts.wide && image(dir + facts.wide.file), facts.dark && image(dir + facts.dark.file)]);
      if (mine !== loading) return;
      for (const k of ["nearH", "farH", "photo", "wide", "dark"]) { U[k].value?.image?.close?.(); U[k].value?.dispose(); }
      if (facts.photo) mend(near, facts.near, far, facts.far);
      U.nearH.value = floats(near, facts.near); U.farH.value = floats(far, facts.far, true);
      U.photo.value = photo || null; U.wide.value = wide || null; U.dark.value = dark || null;
      for (const k of ["near", "far", "photo", "wide", "dark"]) if (facts[k]) U[`${k}Box`].value.set(...boxOf(facts[k]));
      land = { facts, near, far };
      const [ox, oy] = facts.lander || [0, 0];
      U.origin.value.set(ox, oy);
      U.cell.value = facts.near.step; U.hasPhoto.value = photo ? 1 : 0; U.levels.value.set(...(facts.levels || [0, 1]));
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < near.length; i += 7) { const v = near[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      U.span.value.set(lo, hi);
      U.base.value = heightAt(ox, oy) || 0;
      site.places.forEach((p) => { [p.x, p.y] = p.lat === undefined ? facts.lander : polar(p.lat, p.lon); });
      const wideView = Math.min(facts.near.w * facts.near.step * 0.8, 1.6e5);
      Object.assign(eye, { x: ox, y: oy, far: wideView, turn: 0, tilt: 0.75 });
      select(placeId ?? site.places[0]?.id, Boolean(placeId));
    } catch (e) {
      if (mine !== loading) return;
      state.note = e.message; info();
    }
    $("[data-spin]").hidden = true;
    wake();
  }
  const polar = (lat, lon) => { const r = 2 * MOON * Math.tan((90 + lat) * RAD / 2); return [r * Math.sin(lon * RAD), r * Math.cos(lon * RAD)]; };

  /** The height that was measured, metres above the mean Moon; null where nothing was. */
  function heightAt(x, y) {
    for (const k of ["near", "far"]) {
      const l = land?.facts[k], c = l && (x - l.x) / l.step - 0.5, r = l && (l.y - y) / l.step - 0.5;
      if (!l || c < 0 || r < 0 || c >= l.w - 1 || r >= l.h - 1) continue;
      const i = Math.floor(r) * l.w + Math.floor(c), u = c % 1, v = r % 1, d = land[k];
      const h = (d[i] * (1 - u) + d[i + 1] * u) * (1 - v) + (d[i + l.w] * (1 - u) + d[i + l.w + 1] * u) * v;
      if (h === h) return h;
    }
    return null;
  }
  /** The same height in the 3D picture. */
  function top(x, y) { const dx = x - U.origin.value.x, dy = y - U.origin.value.y; return (heightAt(x, y) ?? U.base.value) - U.base.value - (dx * dx + dy * dy) / (2 * MOON); }
  const spot = (x, y, up = 0, out = new THREE.Vector3()) => out.set(x - U.origin.value.x, top(x, y) + up, U.origin.value.y - y);

  // ── light ───────────────────────────────────────────────────────────────
  function sky(ms) {
    const s = state.site, d = land.facts.lander ? s : { lat: -90, lon: 0 };
    const local = (lat, lon) => {
      const la = d.lat * RAD, lo = (lon - d.lon) * RAD, b = lat * RAD;
      return new THREE.Vector3(Math.cos(b) * Math.sin(lo), Math.sin(la) * Math.sin(b) + Math.cos(la) * Math.cos(b) * Math.cos(lo), -(Math.cos(la) * Math.sin(b) - Math.sin(la) * Math.cos(b) * Math.cos(lo)));
    };
    const n = noon("moon", ms), a = axes("moon", ms), m = moonKm(ms), r = Math.hypot(...m), e = m.map((v) => -v / r), dot = (v) => v[0] * e[0] + v[1] * e[1] + v[2] * e[2];
    const [p, o] = [a.north, a.zero], east = [p[1] * o[2] - p[2] * o[1], p[2] * o[0] - p[0] * o[2], p[0] * o[1] - p[1] * o[0]];
    return { sun: local(n.lat, n.lon), earth: local(Math.asin(dot(p)) / RAD, Math.atan2(dot(east), dot(o)) / RAD) };
  }
  function lights() {
    const { sun, earth } = sky(sunAt = clock.t);
    U.sun.value.copy(sun);
    for (const [s, v] of [[sunDisc, sun], [earthDisc, earth]]) { s.userData.way = v; s.visible = !U.hasPhoto.value; }
    dirty = true;
    const box = $("[data-sun]");
    if (box) box.textContent = sunText(state.place, sky(sunAt).sun);
  }
  /** Where the Sun stands above a place near the pole. */
  function sunText(p, sun) {
    if (!p) return "";
    const flat = spot(p.x, p.y), up = Math.asin(clamp(sun.dot(new THREE.Vector3(flat.x, MOON, flat.z).normalize()), -1, 1)) / RAD;
    return up > 0 ? `The Sun is now ${up.toFixed(1)}° above the horizon of a flat Moon. The rims keep it from the floor.` : `The Sun is now ${(-up).toFixed(1)}° below the horizon of a flat Moon.`;
  }

  // ── what is drawn ───────────────────────────────────────────────────────
  function place() {
    const look = spot(eye.x, eye.y), flat = Math.sin(eye.tilt) * eye.far, up = Math.cos(eye.tilt) * eye.far;
    camera.position.set(look.x - Math.sin(eye.turn) * flat, look.y + up, look.z + Math.cos(eye.turn) * flat);
    const under = top(camera.position.x + U.origin.value.x, U.origin.value.y - camera.position.z) + Math.max(2, land.facts.near.step * 0.6);
    camera.position.y = Math.max(camera.position.y, under);
    camera.up.set(Math.sin(eye.turn) * Math.cos(eye.tilt), Math.sin(eye.tilt), -Math.cos(eye.turn) * Math.cos(eye.tilt));
    camera.lookAt(look);
    camera.updateMatrixWorld();
  }
  function patchwork() {
    let used = 0;
    const { near, far } = land.facts, eyeAt = camera.position, ox = U.origin.value.x, oy = U.origin.value.y;
    const deep = Math.ceil(Math.log2(Math.max(far.w, far.h) * far.step / near.step / CELLS)), root = near.step * CELLS * 2 ** deep;
    const farDeep = Math.floor(Math.log2(far.step / near.step));
    frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // patches are cut on the grid of the finer heights, so that each corner is a measured one
    const x0 = near.x - Math.ceil((near.x - far.x) / (near.step * CELLS)) * near.step * CELLS + near.step / 2, y0 = near.y + Math.ceil((far.y - near.y) / (near.step * CELLS)) * near.step * CELLS - near.step / 2;
    const walk = (x, y, size, level) => {
      if (x > far.x + far.w * far.step || y < far.y - far.h * far.step) return;
      const mx = x + size / 2, my = y - size / 2;
      ball.center.set(mx - ox, top(mx, my), oy - my); ball.radius = size * 0.75 + Math.min(6000, size * 0.4);
      if (!frustum.intersectsSphere(ball)) return;
      const gone = Math.hypot(Math.max(0, Math.abs(eyeAt.x - ball.center.x) - size / 2), Math.max(0, Math.abs(eyeAt.y - ball.center.y) - size * 0.2), Math.max(0, Math.abs(eyeAt.z - ball.center.z) - size / 2));
      const touches = x < near.x + near.w * near.step && x + size > near.x && y > near.y - near.h * near.step && y - size < near.y;
      if (level > (touches ? 0 : farDeep) && gone < size * 1.7) { const s = size / 2; walk(x, y, s, level - 1); walk(x + s, y, s, level - 1); walk(x, y - s, s, level - 1); walk(x + s, y - s, s, level - 1); return; }
      const m = patches[used] || patch();
      used++; m.visible = true;
      m.userData.at.set(x, y, size / CELLS);
    };
    walk(x0, y0, root, deep);
    for (let i = used; i < patches.length; i++) patches[i].visible = false;
  }
  /** Whether land stands between the eye and a point of the picture. */
  function behind(at) {
    const a = camera.position, d = at.clone().sub(a), far = d.length();
    d.divideScalar(far);
    for (let t = far * 0.004 + 1; t < far * 0.97 && t < 4e5; t *= 1.09) if (top(a.x + d.x * t + U.origin.value.x, U.origin.value.y - a.z - d.z * t) > a.y + d.y * t + t * 0.001) return true;
    return false;
  }
  function names() {
    const w = stage.clientWidth, h = stage.clientHeight, host = $("[data-names]"), v = new THREE.Vector3(), rows = [];
    const put = (key, name, at, on, cls = "") => {
      v.copy(at).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05 || behind(at)) return;
      rows.push([key, name, (v.x + 1) / 2 * w, (1 - v.y) / 2 * h, on, cls]);
    };
    for (const p of state.site.places) put(p.id, p.name, spot(p.x, p.y, p.km ? 0 : 2), p === state.place);
    for (const s of [sunDisc, earthDisc]) if (s.visible) put("", s.userData.name, s.position, false, "is-sky");
    // kept as they are when only their place changes, so that a click is not lost
    while (host.children.length > rows.length) host.lastChild.remove();
    rows.forEach(([key, name, x, y, on, cls], i) => {
      let b = host.children[i];
      if (!b) { b = document.createElement("button"); b.type = "button"; b.innerHTML = "<i></i><span></span>"; host.append(b); }
      b.dataset.place = key; b.className = cls + (on ? " is-on" : ""); b.tabIndex = -1;
      if (b.lastChild.textContent !== name) b.lastChild.textContent = name;
      b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
  }
  function frame(now) {
    loop = 0;
    if (!panel.classList.contains("is-open") || !land) return;
    if (flight) {
      const k = clamp((now - flight.t) / flight.long, 0, 1), e = k * k * (3 - 2 * k), far = Math.log(flight.from.far) + (Math.log(flight.to.far) - Math.log(flight.from.far)) * e;
      for (const q of ["x", "y", "turn", "tilt"]) eye[q] = flight.from[q] + (flight.to[q] - flight.from[q]) * e;
      eye.far = Math.exp(far + Math.sin(k * Math.PI) * flight.hop);
      if (k >= 1) flight = null;
      dirty = true;
    }
    if (Math.abs(clock.t - sunAt) > 6e5) lights();       // ten minutes: the Sun moves less than a tenth of a degree there
    if (dirty) {
      dirty = false;
      const w = stage.clientWidth, h = stage.clientHeight, dpr = Math.min(2, (devicePixelRatio || 1) * (stage.getBoundingClientRect().width / w || 1));
      if (w && h) {
        const size = renderer.getSize(new THREE.Vector2());
        if (size.x !== w || size.y !== h || renderer.getPixelRatio() !== dpr) { renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; }
        camera.near = Math.max(0.3, eye.far / 2000); camera.updateProjectionMatrix();
        place();
        for (const s of [sunDisc, earthDisc]) if (s.userData.way) { s.position.copy(camera.position).addScaledVector(s.userData.way, 1.2e6); s.scale.setScalar(2 * 1.2e6 * Math.tan(s.userData.wide * RAD)); }
        U.lamp.value = state.lamp ? 1 : 0; U.mark.value = state.mark ? 1 : 0; U.tint.value = state.tint ? 1 : 0;
        patchwork();
        renderer.render(scene, camera);
        names();
        $("[data-how]").textContent = `${length(eye.far)} away`;
      }
    }
    wake(false);
  }
  function wake(paint = true) { if (paint) dirty = true; if (!loop) loop = requestAnimationFrame(frame); }

  // ── moving ──────────────────────────────────────────────────────────────
  function hold() {
    const f = land.facts.far, half = eye.far * 0.05;
    eye.far = clamp(eye.far, 12, f.w * f.step * 1.5);
    eye.x = clamp(eye.x, f.x + half, f.x + f.w * f.step - half); eye.y = clamp(eye.y, f.y - f.h * f.step + half, f.y - half);
    eye.tilt = clamp(eye.tilt, 0, 1.53);
    wake();
  }
  function fly(to, long = 1600) {
    const turn = to.turn ?? eye.turn;
    const from = { ...eye, turn: turn + ((eye.turn - turn + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI };
    const target = { ...eye, ...to, turn }, way = Math.hypot(target.x - eye.x, target.y - eye.y);
    flight = { t: performance.now(), long: matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : long, from, to: target, hop: clamp(Math.log(1 + way / Math.max(from.far, target.far)), 0, 1.6) };
    wake();
  }
  /** The place of the land under a point of the picture. */
  function under(cx, cy) {
    const b = stage.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((cx - b.left) / b.width * 2 - 1, 1 - (cy - b.top) / b.height * 2), camera);
    const o = ray.ray.origin, d = ray.ray.direction, map = (t) => [o.x + d.x * t + U.origin.value.x, U.origin.value.y - o.z - d.z * t];
    for (let t = eye.far * 0.02, last = 0; t < 1e6; last = t, t *= 1.02) {
      if (o.y + d.y * t > top(...map(t))) continue;
      let a = last, z = t;
      for (let i = 0; i < 18; i++) { const m = (a + z) / 2; o.y + d.y * m > top(...map(m)) ? a = m : z = m; }
      const [x, y] = map(z);
      return heightAt(x, y) === null ? null : { x, y };
    }
    return null;
  }
  const fingers = new Map();
  let pinch = 0;
  stage.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) return; stage.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; flight = null; stage.classList.add("is-grabbing"); });
  stage.addEventListener("contextmenu", (e) => e.preventDefault());
  stage.addEventListener("pointermove", (e) => {
    const f = fingers.get(e.pointerId);
    if (!f || !land) return;
    const mid = () => { const l = [...fingers.values()]; return [l.reduce((s, q) => s + q.x, 0) / l.length, l.reduce((s, q) => s + q.y, 0) / l.length]; };
    const [ax, ay] = mid(); f.x = e.clientX; f.y = e.clientY;
    const [bx, by] = mid(), dx = bx - ax, dy = by - ay, l = [...fingers.values()];
    if (l.length > 1 || e.buttons & 2 || e.shiftKey) push(dx, dy);
    else { eye.turn -= dx * 0.006; eye.tilt -= dy * 0.005; }
    if (l.length === 2) { const gap = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y); if (pinch) eye.far *= pinch / gap; pinch = gap; }
    hold();
  });
  /** Pulls the land by so many pixels. */
  function push(dx, dy) {
    const k = eye.far * 2 * Math.tan(25 * RAD) / stage.getBoundingClientRect().height, c = Math.cos(eye.turn), s = Math.sin(eye.turn), up = dy / Math.max(0.25, Math.cos(eye.tilt));
    eye.x += (-dx * c + up * s) * k; eye.y += (dx * s + up * c) * k;
  }
  for (const k of ["pointerup", "pointercancel"]) stage.addEventListener(k, (e) => { fingers.delete(e.pointerId); pinch = 0; if (!fingers.size) stage.classList.remove("is-grabbing"); });
  stage.addEventListener("wheel", (e) => { e.preventDefault(); if (!land) return; flight = null; eye.far *= Math.exp(clamp(e.deltaY * (e.deltaMode ? 33 : 1), -240, 240) * 0.0016); hold(); }, { passive: false });
  stage.addEventListener("dblclick", (e) => {
    if (!land || e.target.closest("[data-z]")) return;
    const b = e.target.closest("[data-place]");
    if (b?.dataset.place) return select(b.dataset.place, true);
    const p = under(e.clientX, e.clientY);
    if (p) fly({ ...p, far: eye.far / 3 });
  });
  panel.addEventListener("keydown", (e) => {
    if (!land || e.target.closest("a,input") || e.ctrlKey || e.metaKey || e.altKey) return;
    const go = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (go) push(...go); else if (e.key === "+" || e.key === "=") eye.far /= 1.3; else if (e.key === "-") eye.far *= 1.3; else return;
    flight = null; hold(); e.preventDefault(); e.stopPropagation();
  });
  new ResizeObserver(() => wake()).observe(stage);

  // ── words ───────────────────────────────────────────────────────────────
  function tabs() { $("[data-sites]").innerHTML = state.list.map((s) => `<button type="button" class="gal-chip" role="tab" data-site="${s.id}" aria-selected="${s === state.site}" aria-pressed="${s === state.site}">${esc(s.title)}</button>`).join(""); }
  function select(id, go) {
    state.place = state.site.places.find((p) => p.id === id) || null;
    lights();
    info();
    const p = state.place;
    if (p && go) fly({ x: p.x, y: p.y, far: p.km ? p.km * 2600 : Math.min(eye.far, 900), tilt: p.km ? 0.85 : 1.05 });
    wake();
  }
  function info() {
    const s = state.site, p = state.place;
    const sw = (k, name, tip) => `<button type="button" class="gal-chip" data-turn="${k}" aria-pressed="${state[k]}" title="${tip}">${name}</button>`;
    $("[data-info]").innerHTML = `<span class="gal-date">${esc(p && p.name !== s.title ? s.title : "Moon")}</span><h3 class="gal-title">${esc(p?.name || s.title)}</h3>
      ${state.note ? `<p class="sn-warn">${esc(state.note)}</p>` : ""}
      <p class="gal-exp">${esc(p?.text || s.text)}</p>
      ${p && s.id === "southpole" ? `<p class="gal-meta" data-sun></p>` : ""}
      <div class="gal-tools">${s.id === "southpole" ? sw("lamp", "Lights on", "Light the floors that the Sun never reaches") + sw("mark", "Always dark", "Mark in blue every place that never sees the Sun") : ""}${sw("tint", "Colour by height", "Low ground blue, high ground red")}<button type="button" class="gal-chip" data-read="ground/${!p || p.id === "vikram" ? s.id : p.id}">Read aloud</button></div>
      ${s.places.length > 1 ? `<div class="gal-objs">${s.places.map((q) => `<span class="gal-obj"><button type="button" data-place="${q.id}">${esc(q.name)}</button></span>`).join("")}</div>` : ""}
      ${p ? `<p class="gal-exp">${esc(p.text ? s.text : "")}</p>` : ""}
      <p class="gal-meta">${esc(s.credit)}</p>`;
    if (p && land) { const box = $("[data-sun]"); if (box) box.textContent = sunText(p, U.sun.value); }
  }
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) return closeOverlay(panel);
    if (b.dataset.read) return window.__antarikshaVoice?.speakCard(b.dataset.read);
    if (b.dataset.site) return visit(b.dataset.site);
    if (!land) return;
    if (b.dataset.place) return select(b.dataset.place, !stage.contains(b));    // in the picture a click only selects
    if (b.dataset.turn) { state[b.dataset.turn] = !state[b.dataset.turn]; if (b.dataset.turn === "tint" && state.tint) state.mark = false; info(); return wake(); }
    if (b.dataset.z === "all") return fly({ x: U.origin.value.x, y: U.origin.value.y, far: land.facts.near.w * land.facts.near.step * 1.15, turn: 0, tilt: 0 });
    if (b.dataset.z === "stand") return fly({ far: Math.max(25, land.facts.near.step * 40), tilt: 1.5 }, 2200);
    if (b.dataset.z) { flight = null; eye.far *= b.dataset.z === "in" ? 0.7 : 1.4; hold(); }
  });

  return {
    element: panel,
    /** Opens the ground of a place: southpole, chandrayaan3 or change6; and a crater of it, if wanted. */
    async open(site = "southpole", at) {
      openOverlay(panel);
      if (!state.list) try { state.list = (await (await fetch("/data/ground/index.json")).json()).sites; } catch { announce?.("The Moon's ground is not installed. Open Antariksha Helper and switch it on."); return; }
      await visit(site, at);
    },
    get eye() { return eye; }, get ready() { return Boolean(land); }, wake,
  };
}
