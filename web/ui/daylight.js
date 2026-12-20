// Daylight atlas: the 3D half of the day theme (the CSS half is daylight.css).
//
// The scene was built for a black sky. Rather than fork scene.js, this module watches
// body[data-theme] and, while it is "day", restyles the live scene through
// window.__antariksha.scene.studio():
//   - lines (orbits, constellations, grids, trajectories) become darker, stronger ink
//     in their own hue, with normal blending;
//   - star and catalogue points subtract light instead of adding it, so stars print
//     as dark dots; faint background stars are hidden;
//   - belt particles become a muted brown-grey;
//   - the sky is a soft vertical gradient instead of a flat blue, at exposure 1.0;
//   - the Sun gets a fixed-size warm disc with a ring, so it is never lost;
//   - star and constellation names that sit on a close-up of the selected body hide.
// Every original value is saved on the material and restored when night returns.
// Objects the scene creates later are picked up by a once-a-second sweep.
// Plan: docs/daylight-plan/DAYLIGHT_PLAN.md

const isDay = () => document.body?.dataset.theme === "day";
const studio = () => window.__antariksha?.scene?.studio?.() || null;

let S = null;
let THREE = null;
let active = false;
const touched = new Set();          // materials we changed: restored at night
const sizeBackups = new Map();      // geometry -> original aSize array
let skyTexture = null;
let sunMarker = null;
let sweepTimer = 0;
let unhookFrame = null;
let lastOcclusion = 0;

/* ── helpers ──────────────────────────────────────────────────────────── */
function layerOf(obj) {
  for (let o = obj; o; o = o.parent) if (o.userData?.layer) return o.userData.layer;
  return "";
}
function isStarObject(obj) {
  for (let o = obj; o; o = o.parent) if (o.userData?.skyStars) return true;
  return false;
}
function hsl(color) { const t = { h: 0, s: 0, l: 0 }; color.getHSL(t); return t; }

function save(mat, extra = {}) {
  if (mat.userData.__night) return;
  mat.userData.__night = {
    color: mat.color ? mat.color.getHex() : null,
    opacity: mat.opacity,
    blending: mat.blending,
    blendEquation: mat.blendEquation,
    blendSrc: mat.blendSrc,
    blendDst: mat.blendDst,
    uOpacity: mat.uniforms?.uOpacity ? mat.uniforms.uOpacity.value : null,
    ...extra,
  };
  touched.add(mat);
}

/* ── per-kind day styles ───────────────────────────────────────────────── */
function styleLine(obj, mat) {
  if (!mat.color) return;
  save(mat);
  const n = mat.userData.__night;
  const base = new THREE.Color(n.color);
  const { h, s } = hsl(base);
  const layer = layerOf(obj);
  let out, opacity;
  if (layer === "orbits") {
    // each orbit keeps its planet's hue, as a strong mid-dark ink
    const grey = s < 0.12;
    out = grey ? new THREE.Color(0x4a5878) : new THREE.Color().setHSL(h, Math.max(0.5, Math.min(0.85, s)), 0.4);
    if (obj.userData?.orbitBody === "earth") out = new THREE.Color(0x1f5fbf);
    opacity = Math.min(0.85, Math.max(0.55, n.opacity * 1.6));
  } else if (layer === "constellations" || layer === "eclipticBand") {
    const warm = s > 0.3 && h > 0.06 && h < 0.2;            // the zodiac gold
    out = new THREE.Color(warm ? 0x8a5a12 : 0x2f3f78);
    opacity = Math.min(0.5, Math.max(0.22, n.opacity * 0.75));
  } else if (layer === "satelliteOrbits") {
    // thousands of orbits around the globe: a light blue mesh, not a dark cage
    out = new THREE.Color(0x3a6fb0);
    opacity = Math.min(0.22, n.opacity * 0.6);
  } else {
    out = s < 0.12 ? new THREE.Color(0x45536f) : new THREE.Color().setHSL(h, Math.max(0.45, Math.min(0.8, s)), 0.36);
    opacity = Math.min(0.8, Math.max(0.25, n.opacity * 1.3));
  }
  mat.color.copy(out);
  mat.opacity = opacity;
  mat.blending = THREE.NormalBlending;
  mat.needsUpdate = true;
}

const PRINT_LAYERS = new Set(["starfield", "catalogPoints", "satellitePoints"]);
function stylePoints(obj, mat) {
  // light-emitting point shaders: subtract their light, so a star prints as a dark dot
  if (mat.blending === THREE.AdditiveBlending && (isStarObject(obj) || PRINT_LAYERS.has(layerOf(obj)))) {
    save(mat);
    mat.blending = THREE.CustomBlending;
    mat.blendEquation = THREE.ReverseSubtractEquation;
    mat.blendSrc = THREE.SrcAlphaFactor;
    mat.blendDst = THREE.OneFactor;
    if (mat.uniforms?.uOpacity) mat.uniforms.uOpacity.value = mat.userData.__night.uOpacity * 0.8;
    mat.needsUpdate = true;
    // hide the faint background stars: they read as dust on a bright sky
    const geo = obj.geometry, attr = geo?.getAttribute?.("aSize");
    if (attr && (isStarObject(obj) || layerOf(obj) === "starfield") && !sizeBackups.has(geo)) {
      sizeBackups.set(geo, attr.array.slice());
      const cut = isStarObject(obj) ? 2.6 : 2.9;
      for (let i = 0; i < attr.count; i++) if (attr.array[i] < cut) attr.array[i] = 0;
      attr.needsUpdate = true;
    }
    return;
  }
  // belts and clouds (plain PointsMaterial): muted brown-grey
  if (mat.isPointsMaterial && mat.blending === THREE.NormalBlending) {
    save(mat);
    mat.color.setRGB(0.62, 0.5, 0.42);
    mat.opacity = Math.min(0.55, mat.userData.__night.opacity * 1.1);
    mat.needsUpdate = true;
  }
}

function styleStage(mat) {
  // the 3D Models stage disc was a dark platform: in daylight a pale plinth
  save(mat);
  mat.color.setHex(0xe9f0f9);
  mat.opacity = 0.7;
  mat.needsUpdate = true;
}

const BELT_LAYERS = new Set(["asteroidBelt", "trojans", "kuiperBelt"]);
function styleRocks(mat) {
  // belt rocks are lilac-grey for night; on a bright sky that reads purple: warm stone instead
  save(mat);
  mat.color.setRGB(0.86, 0.76, 0.64);
  mat.needsUpdate = true;
}

function styleObject(obj) {
  const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
  for (const mat of mats) {
    if (!mat || mat.userData.__day) continue;
    if (obj.isLine && (mat.isLineBasicMaterial || mat.isLineDashedMaterial)) styleLine(obj, mat);
    else if (obj.isMesh && obj.userData?.modelStageBase && mat.isMeshBasicMaterial) styleStage(mat);
    else if (obj.isInstancedMesh && mat.isMeshStandardMaterial && BELT_LAYERS.has(layerOf(obj))) styleRocks(mat);
    else if (obj.isPoints) stylePoints(obj, mat);
    mat.userData.__day = true;
  }
}

function sweep() {
  if (!active || !S) return;
  S.scene.traverse(styleObject);
  applySky();
  ensureSunMarker();
}

/* ── sky ──────────────────────────────────────────────────────────────── */
function gradientTexture() {
  const c = document.createElement("canvas");
  c.width = 4; c.height = 512;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#dbe9f7");
  grad.addColorStop(0.55, "#c4dcf2");
  grad.addColorStop(1, "#a9c9ea");
  g.fillStyle = grad; g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function applySky() {
  if (!S.scene) return;
  if (!skyTexture) skyTexture = gradientTexture();
  if (S.scene.background !== skyTexture) {
    S.scene.background = skyTexture;
    if (S.renderer) S.renderer.toneMappingExposure = 1.0;
  }
}

/* ── the Sun: a fixed-size warm disc with a ring ───────────────────────── */
function sunTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const halo = g.createRadialGradient(64, 64, 18, 64, 64, 62);
  halo.addColorStop(0, "rgba(255,170,60,0.55)");
  halo.addColorStop(1, "rgba(255,170,60,0)");
  g.fillStyle = halo; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
  const disc = g.createRadialGradient(56, 56, 2, 64, 64, 22);
  disc.addColorStop(0, "#fff3c4"); disc.addColorStop(0.6, "#ffc14d"); disc.addColorStop(1, "#e88a12");
  g.fillStyle = disc; g.beginPath(); g.arc(64, 64, 22, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(176,96,10,0.85)"; g.lineWidth = 2.5;
  g.beginPath(); g.arc(64, 64, 32, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function ensureSunMarker() {
  const group = S.meshFor?.("sun");
  if (!group) return;
  if (!sunMarker) {
    sunMarker = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTexture(), transparent: true, depthWrite: false, sizeAttenuation: false, toneMapped: false }));
    sunMarker.scale.set(0.034, 0.034, 1);
    sunMarker.renderOrder = 5;
    sunMarker.userData.daylightMarker = true;
  }
  if (sunMarker.parent !== group) group.add(sunMarker);
  sunMarker.visible = S.atlasMode === "solar";
}

/* ── names over a close-up planet ─────────────────────────────────────── */
function occlude(now) {
  if (now - lastOcclusion < 100) return;
  lastOcclusion = now;
  const labels = document.querySelectorAll(".extra-label");
  const id = S.selectedId;
  const target = id ? S.meshFor?.(id) : null;
  let cx = 0, cy = 0, r = 0;
  if (target && S.camera && S.renderer) {
    const box = new THREE.Box3().setFromObject(target);
    if (!box.isEmpty()) {
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const rect = S.renderer.domElement.getBoundingClientRect();
      const c = sphere.center.clone().project(S.camera);
      const up = new THREE.Vector3().setFromMatrixColumn(S.camera.matrixWorld, 1).multiplyScalar(sphere.radius);
      const e = sphere.center.clone().add(up).project(S.camera);
      if (c.z < 1) {
        cx = rect.left + (c.x + 1) / 2 * rect.width;
        cy = rect.top + (1 - c.y) / 2 * rect.height;
        r = Math.hypot((e.x - c.x) / 2 * rect.width, (e.y - c.y) / 2 * rect.height);
      }
    }
  }
  for (const el of labels) {
    let hide = false;
    if (r > 30) {
      const b = el.getBoundingClientRect();
      hide = Math.hypot(b.left + b.width / 2 - cx, b.top + b.height / 2 - cy) < r * 1.04;
    }
    el.classList.toggle("day-occluded", hide);
  }
}

/* ── on / off ─────────────────────────────────────────────────────────── */
function enable() {
  S = studio();
  if (!S?.scene) return false;
  THREE = S.THREE;
  active = true;
  sweep();
  clearInterval(sweepTimer);
  sweepTimer = setInterval(sweep, 1000);
  unhookFrame?.();
  unhookFrame = S.addFrameHook?.((t) => occlude(typeof t === "number" ? t : performance.now())) || null;
  return true;
}

function disable() {
  active = false;
  clearInterval(sweepTimer);
  unhookFrame?.(); unhookFrame = null;
  for (const mat of touched) {
    const n = mat.userData.__night;
    if (!n) continue;
    if (n.color !== null && mat.color) mat.color.setHex(n.color);
    mat.opacity = n.opacity;
    mat.blending = n.blending;
    mat.blendEquation = n.blendEquation;
    mat.blendSrc = n.blendSrc;
    mat.blendDst = n.blendDst;
    if (n.uOpacity !== null && mat.uniforms?.uOpacity) mat.uniforms.uOpacity.value = n.uOpacity;
    delete mat.userData.__night;
    mat.needsUpdate = true;
  }
  touched.clear();
  S?.scene?.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) if (m?.userData) delete m.userData.__day;
  });
  for (const [geo, arr] of sizeBackups) {
    const attr = geo.getAttribute?.("aSize");
    if (attr && attr.array.length === arr.length) { attr.array.set(arr); attr.needsUpdate = true; }
  }
  sizeBackups.clear();
  if (sunMarker) sunMarker.parent?.remove(sunMarker);
  document.querySelectorAll(".day-occluded").forEach((el) => el.classList.remove("day-occluded"));
  // the scene's own sky (flat colour + exposure) comes back through setSkyMood
  if (S?.scene?.background === skyTexture) {
    const mood = document.querySelector("#skyMood")?.value;
    window.__antariksha?.scene?.setSkyMood?.(mood && mood !== "daylight" ? mood : "night");
  }
}

function sync() {
  const want = isDay();
  if (want && !active) { if (!enable()) setTimeout(sync, 500); }
  else if (!want && active) disable();
}

export function initDaylight() {
  // Only reads <body>'s attribute; never writes to it (observer loops hang the page).
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["data-theme"] });
  sync();
  window.__antarikshaDaylight = { get active() { return active; }, sweep, sync };
}
