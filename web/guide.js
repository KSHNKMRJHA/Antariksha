// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Mission guide
//
// Tells one mission step by step. The Solar System view draws planets thousands of
// times too large, so a path that ends at the Moon or Mars is lost inside their
// globes. Here each step is centred on the body that matters in it and all distances
// are true. A body too small to see is drawn larger, and the view says how much.
// Data: /api/missions/guide (engine/guide.py), kilometres, ecliptic axes.
//
// WebGL draws the globes; paths, names and marks are drawn over them in 2D with the
// same camera, so that they stay sharp and on top.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three";
import { createLens, glass } from "/ui/glass/lens.js";
import { stand, sunward } from "/ui/glass/turn.js";
import { icon } from "/ui/ux.js";
import { createTeller } from "/ui/mission-voice.js";

const MAPS = "/data/openspace-0.22.1/sync/http/";
const J2000_UNIX = 946727935.816;
const FOV = 35, FOCAL = 1 / Math.tan(FOV * Math.PI / 360);
const INK = "#eef2ff", QUIET = "#9aa6c4";
const LOOK = {
  sun: ["sun_textures/4/sun.jpg", "#ffd27a", 11], mercury: ["userinterface_maps/1/mercury.jpg", "#a99f95", 6], venus: ["venus_textures/2/venus.jpg", "#e6cf9c", 6.5],
  earth: ["earth_textures/3/earth_bluemarble.jpg", "#5b9bff", 7], moon: ["userinterface_maps/1/moon.jpg", "#c9ccd6", 5.5], mars: ["userinterface_maps/1/mars.jpg", "#e07a52", 6.5],
  jupiter: ["userinterface_maps/1/jupiter.jpg", "#d8b48c", 8], saturn: ["saturn_textures/4/saturn.jpg", "#e3cc96", 7.5], uranus: ["uranus_textures/1/uranus.jpg", "#9fe0e6", 7],
  neptune: ["neptune_textures/1/neptune.jpg", "#5c86ff", 7], pluto: ["userinterface_maps/1/pluto.jpg", "#d2b79c", 5.5],
};
const SMALL = [null, "#c8b89c", 3.5];
const EMPTY = new Set(["l1", "l2"]);   // points in space, nothing to draw there
// Missions with a 3D model of their spacecraft on this PC (names from /api/openspace/models)
const CRAFT = { voyager1: "Voyager", voyager2: "Voyager", pioneer10: "Pioneer 10/11", pioneer11: "Pioneer 10/11", newhorizons: "New Horizons", juno: "Juno", dawn: "Dawn", rosetta: "Rosetta", messenger: "MESSENGER", osirisrex: "OSIRIS-REx", juice: "JUICE", bepicolombo: "BepiColombo", perseverance: "Perseverance", solarorbiter: "Solar Orbiter", soho: "SOHO", stereoa: "STEREO", artemis1: "Artemis I", artemis2: "Orion (Artemis II)" };
const CRAFT_SIZE = 74;   // pixels
// Mission seconds in one second. 0: every step takes as long as its text needs.
const PACES = [[0, "In step with the story"], [60, "1 minute a second"], [600, "10 minutes a second"], [3600, "1 hour a second"], [21600, "6 hours a second"], [86400, "1 day a second"], [604800, "1 week a second"], [2592000, "1 month a second"], [31557600, "1 year a second"]];
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)");

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dateOf = (et) => new Date((et + J2000_UNIX) * 1000);
// two minutes on: a step that starts at midnight must not show the day before (leap seconds)
const day = (et, year = true, locale = "en-GB") => dateOf(et + 120).toLocaleDateString(locale, { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
const the = (name) => (name === "Sun" || name === "Moon" ? `the ${name}` : name);

/** Index of the last row at or before et. */
function rowAt(rows, et) {
  let lo = 0, hi = rows.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; rows[m][0] <= et ? (lo = m) : (hi = m); }
  return lo;
}
/** On the straight line between two rows, as the path is drawn. */
function along(rows, et) {
  const i = rowAt(rows, et), a = rows[i], b = rows[i + 1] || a, f = clamp((et - a[0]) / (b[0] - a[0] || 1), 0, 1);
  return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * f);
}
/** Planets and moons: a curve through four evenly spaced rows. */
function curve(rows, et) {
  if (rows.length < 4) return along(rows, et);
  const i = clamp(rowAt(rows, et), 1, rows.length - 3), p = rows.slice(i - 1, i + 3), f = (et - p[1][0]) / (p[2][0] - p[1][0]);
  const w = [-f * (f - 1) * (f - 2) / 6, (f + 1) * (f - 1) * (f - 2) / 2, -(f + 1) * f * (f - 2) / 2, (f + 1) * f * (f - 1) / 6];
  return [1, 2, 3].map((k) => w[0] * p[0][k] + w[1] * p[1][k] + w[2] * p[2][k] + w[3] * p[3][k]);
}

export function kmText(km) {
  if (km >= 1e9) return `${(km / 1e9).toFixed(km < 1e10 ? 2 : 1)} billion km`;
  if (km >= 1e6) return `${(km / 1e6).toFixed(km < 1e7 ? 2 : km < 1e8 ? 1 : 0)} million km`;
  const n = km < 1000 ? Math.round(km) : km < 1e5 ? Math.round(km / 10) * 10 : Math.round(km / 1000) * 1000;
  return `${n.toLocaleString("en-US")} km`;
}
function spanText(seconds, units) {
  const h = seconds / 3600, d = h / 24, say = (n, word) => (units ? `${n} ${units[word]}` : `${n} ${word}${n === 1 ? "" : "s"}`);
  if (h < 1) return say(Math.max(1, Math.round(h * 60)), "minute");
  if (h < 36) return say(Math.round(h), "hour");
  if (d < 60) return say(Math.round(d), "day");
  return d < 730 ? say(Math.round(d / 30.44), "month") : say(Math.round(d / 365.25), "year");
}

export function createGuide({ openOverlay, closeOverlay, announce, showInAtlas, missions }) {
  const root = document.createElement("section");
  root.className = "studio-guide";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "studioGuideTitle");
  root.setAttribute("tabindex", "-1");
  root.setAttribute("inert", "");
  root.innerHTML = `
    <div class="studio-guide-stage" data-stage>
      <div data-globes></div>
      <canvas data-ink role="img" aria-label="The path of the spacecraft in this step. Drag to turn, scroll to zoom."></canvas>
      <p class="studio-guide-center" data-center></p>
      <ul class="studio-guide-key" data-key aria-label="What the lines mean"></ul>
      <p class="studio-guide-scale" data-scale></p>
      <p class="studio-guide-wait" data-wait role="status"></p>
    </div>
    <aside class="studio-guide-side">
      <header><button type="button" class="studio-btn" data-mission="-1" aria-label="The mission before"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m14 7-5 5 5 5"/></svg></button><button type="button" class="studio-guide-pick" data-pick aria-haspopup="menu" title="Choose another mission"><h2 id="studioGuideTitle" data-name></h2><span data-agency></span></button><button type="button" class="studio-btn" data-mission="1" aria-label="The next mission"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m10 7 5 5-5 5"/></svg></button><button type="button" class="studio-close" data-close aria-label="Close the mission">×</button></header>
      <div class="studio-guide-now" aria-live="polite"><small data-when></small><h3 data-title></h3><p data-text></p><small class="studio-guide-mute" data-mute role="status" hidden></small></div>
      <dl class="studio-guide-facts" data-facts></dl>
      <p class="studio-guide-next" data-next></p>
      <ol class="studio-guide-steps" data-steps></ol>
      <footer><button type="button" class="studio-btn" data-atlas>Show this day among the planets</button><small data-source></small></footer>
    </aside>
    <div class="studio-guide-bar">
      <div class="studio-guide-line"><div data-marks aria-hidden="true"></div><input type="range" min="0" step="0.001" data-line aria-label="Place in the mission"></div>
      <div class="studio-guide-keys">
        <button type="button" class="studio-btn" data-move="-1" aria-label="Step before"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m14 7-5 5 5 5"/></svg></button>
        <button type="button" class="studio-btn is-primary" data-play></button>
        <button type="button" class="studio-btn" data-move="1" aria-label="Next step"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m10 7 5 5-5 5"/></svg></button>
        <output data-clock></output>
        <button type="button" class="studio-btn" data-pace aria-haspopup="menu" title="How fast the mission runs"></button>
        <button type="button" class="studio-btn" data-voice aria-haspopup="menu" title="The language of the voice (A turns it off and on)"></button>
        <button type="button" class="studio-btn" data-reset hidden>Whole step</button>
      </div>
    </div>`;
  document.body.append(root);
  const $ = (s) => root.querySelector(s);
  const ink = $("[data-ink]"), g = ink.getContext("2d"), stage = $("[data-stage]");

  const cache = new Map();
  let lens = null, craft = null, pace = 0, scaleWas = 0;
  let data = null, at = 0, part = 0, playing = false, frame = 0, before = 0, asked = 0;
  let view = null, goal = null, moved = false, size = [0, 0], fade = 0, dirty = true;

  // ── Globes ────────────────────────────────────────────────────────────────
  let gl = null;
  const globes = new Map();
  function startGl() {
    if (gl) return;
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      gl = { renderer, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(FOV, 1, 0.0004, 4000), ball: new THREE.SphereGeometry(1, 96, 64) };
      gl.camera.up.set(0, 0, 1);
      gl.near = new THREE.Scene();                         // the spacecraft: always in front of the globes, lit from the Sun's side
      gl.sun = new THREE.DirectionalLight(0xffffff, 5);
      gl.near.add(gl.sun, gl.sun.target, new THREE.AmbientLight(0xc4cce4, 2.6));
      // paths and names are drawn in 2D and laid into the picture, so that the glass bends them too
      gl.words = new THREE.CanvasTexture(ink);
      gl.words.colorSpace = THREE.NoColorSpace; gl.words.generateMipmaps = false; gl.words.minFilter = THREE.LinearFilter;
      gl.page = new THREE.Scene();
      gl.page.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { words: { value: gl.words }, show: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: "uniform sampler2D words; uniform float show; varying vec2 at; void main() { vec4 c = texture2D(words, at); gl_FragColor = vec4(c.rgb * c.a * show, c.a * show + (1.0 - show) * (1.0 - c.a)); }" })));
      gl.page.children[0].frustumCulled = false;
      gl.old = new THREE.Scene();
      gl.old.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { map: { value: null }, show: { value: 1 }, k: { value: 1 }, was: { value: new THREE.Vector2() }, now: { value: new THREE.Vector2() } }, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
        vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: "uniform sampler2D map; uniform float show, k; uniform vec2 was, now; varying vec2 at; void main() { vec2 p = was + (at - now) / k; vec2 e = min(p, 1.0 - p); float in_ = smoothstep(0.0, 0.03, min(e.x, e.y)); gl_FragColor = vec4(texture2D(map, clamp(p, 0.0, 1.0)).rgb, show * in_); }" })));
      gl.old.children[0].frustumCulled = false;
      gl.eye = new THREE.Camera();
      lens = createLens(renderer);
      ink.style.opacity = 0;
      $("[data-globes]").append(renderer.domElement);
    } catch { gl = { failed: true }; }   // the 2D canvas draws plain discs instead
  }
  /** Reads a map away from the picture (another thread unpacks it) and hands it to the graphics card before it is needed. */
  const maps = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: "flipY" });
  function picture(file, ready) {
    maps.load(MAPS + file, (image) => {
      const t = new THREE.Texture(image);
      t.flipY = false; t.anisotropy = 4; t.needsUpdate = true;
      gl.renderer.initTexture(t); ready(t); dirty = true;
    }, undefined, () => {});
  }
  function globe(id) {
    if (globes.has(id)) return globes.get(id);
    const [map, color] = LOOK[id] || SMALL;
    const uniforms = { map: { value: null }, has: { value: 0 }, color: { value: new THREE.Color(color).convertLinearToSRGB() }, light: { value: new THREE.Vector3(1, 0, 0) }, own: { value: id === "sun" ? 1 : 0.3 }, lamps: { value: null }, hasLamps: { value: 0 } };
    const mesh = new THREE.Mesh(gl.ball, new THREE.ShaderMaterial({
      uniforms,
      vertexShader: "varying vec2 at; varying vec3 up; void main() { at = uv; up = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform sampler2D map; uniform sampler2D lamps; uniform float has, own, hasLamps; uniform vec3 color, light; varying vec2 at; varying vec3 up; void main() { vec3 c = mix(color, texture2D(map, at).rgb, has); float day = smoothstep(-0.12, 0.5, dot(normalize(up), light)); c *= min(1.15, own + 0.85 * day); if (hasLamps > 0.5) c += texture2D(lamps, at).rgb * 1.5 * (1.0 - smoothstep(-0.2, 0.05, dot(normalize(up), light))); gl_FragColor = vec4(c, 1.0); }",
    }));
    if (map) picture(map, (t) => { uniforms.map.value = t; uniforms.has.value = 1; });
    if (id === "earth") picture("earth_textures/3/earth_night.png", (t) => { uniforms.lamps.value = t; uniforms.hasLamps.value = 1; });
    if (id === "saturn") {
      // colour and density of the real rings, from the D ring to the F ring
      const dress = { hue: { value: null }, veil: { value: null }, has: { value: 0 } };
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.239, 2.27, 192), new THREE.ShaderMaterial({ uniforms: dress, transparent: true, side: THREE.DoubleSide, depthWrite: false,
        vertexShader: "varying float r; void main() { r = (length(position.xy) - 1.239) / 1.031; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform sampler2D hue, veil; uniform float has; varying float r; void main() { if (has < 1.5) discard; gl_FragColor = vec4(texture2D(hue, vec2(r, 0.5)).rgb, 1.0 - texture2D(veil, vec2(r, 0.5)).r); }" }));
      picture("saturn_textures/4/color_original_single.png", (t) => { dress.hue.value = t; dress.has.value++; });
      picture("saturn_textures/4/trans_original_single.png", (t) => { dress.veil.value = t; dress.has.value++; });
      ring.rotation.x = Math.PI / 2;
      mesh.add(ring);
    }
    gl.scene.add(mesh);
    globes.set(id, mesh);
    return mesh;
  }
  const UPRIGHT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), POLE = new THREE.Vector3(0, 0, 1), about = new THREE.Quaternion(), toSun = new THREE.Vector3();
  const unix = (et) => (et + J2000_UNIX) * 1000;
  /** Turns a globe as it stands in space at this time, so that a landing site is where it belongs. */
  function turn(mesh, id, et, spin) {
    if (stand(id, unix(et), mesh.quaternion)) mesh.quaternion.premultiply(UPRIGHT).premultiply(about.setFromAxisAngle(POLE, spin));
  }
  /** The way from a body to the Sun at this very moment, so that its day side faces the Sun. */
  function sunFrom(s, id, place, et) {
    if (s.around === "sun") return len(place) ? unit(place.map((v) => -v)) : [1, 0, 0];
    if (s.spin) return [-1, 0, 0];
    const v = sunward(id, unix(et), toSun) || sunward(s.around, unix(et), toSun);
    return v ? [v.x, -v.z, v.y] : s.light || [1, 0, 0];
  }

  /** The 3D model of this mission's spacecraft, where there is one. */
  const models = new Map();
  let modelList = null;
  function fetchCraft(id) {
    const name = CRAFT[id], studio = window.__antariksha?.scene?.studio?.();
    if (gl.failed || !name || !studio?.loadCraft) return Promise.resolve(null);
    if (!models.has(name)) models.set(name, (async () => {
      modelList ||= (await (await fetch("/api/openspace/models")).json()).models;
      const asset = modelList.find((m) => m.name === name);
      if (!asset) return null;
      const group = new THREE.Group();
      group.add(await studio.loadCraft(asset)); group.up.set(0, 0, 1);
      return group;
    })().catch(() => { models.delete(name); return null; }));       // the bright dot stays
    return models.get(name);
  }
  function wear(model) {
    if (craft) gl.near.remove(craft);
    craft = model;
    if (craft) gl.near.add(craft);
    dirty = true;
  }

  // ── Camera: a point looked at, a distance and a direction ─────────────────
  const facing = (v) => {
    const c = Math.cos(v.lift), dir = [c * Math.cos(v.yaw), c * Math.sin(v.yaw), Math.sin(v.lift)], right = [-Math.sin(v.yaw), Math.cos(v.yaw), 0];
    return { dir, right, up: cross(dir, right) };
  };
  /** The part of the window between the rail and the panel with the words, where the path has room. */
  const room = () => { const side = root.querySelector(".studio-guide-side").getBoundingClientRect(), bar = root.querySelector(".studio-guide-bar").getBoundingClientRect(), wide = size[0] > 760; return { x: wide ? 100 : 0, w: Math.max(200, (wide ? side.left : size[0]) - (wide ? 100 : 0)), y: 70, h: Math.max(160, Math.min(bar.top, wide ? 1e9 : side.top) - 70) }; };
  let free = { x: 0, y: 0, w: 1, h: 1 };
  function project(p, v = view, f = v.axes) {
    const q = sub(p, v.focus), depth = v.far - dot(q, f.dir), k = v.focal * size[1] / 2 / Math.max(depth, v.far * 1e-4);
    return { x: free.x + free.w / 2 + dot(q, f.right) * k, y: free.y + free.h / 2 - dot(q, f.up) * k, depth, k, front: depth > v.far * 1e-3 };
  }
  /** Looks across the plane that the craft moves in, a little from the side, with everything that matters in view. */
  function frameStep(s) {
    const pts = s.points.filter((_, i) => i % Math.ceil(s.points.length / 400) === 0 || i === s.points.length - 1).map((p) => p.slice(1));
    let n = [0, 0, 0];
    for (let i = 1; i < s.points.length; i++) { const c = cross(s.points[i - 1].slice(1), s.points[i].slice(1)); n = n.map((v, k) => v + c[k]); }
    n = unit(n);
    if (s.spin) n = [0, 0, 1];   // seen from the north, so that the Sun really is to the left
    const flat = Math.abs(n[2]) > 0.75;
    if (flat ? n[2] < 0 : s.light && dot(n, s.light) < 0) n = n.map((v) => -v);
    const side = flat ? [0, -1, 0] : unit(sub([0, 0, 1], n.map((v) => v * n[2]))), a = (flat ? 38 : s.near ? 2 : 14) * Math.PI / 180;
    const dir = unit(n.map((v, i) => v * Math.cos(a) + side[i] * Math.sin(a)));
    const v = { focal: s.near ? FOCAL * 5 : FOCAL, yaw: Math.atan2(dir[1], dir[0]), lift: Math.asin(clamp(dir[2], -0.999, 0.999)), focus: [0, 0, 0], far: 1 };
    const f = facing(v), keep = [...pts], r = data.bodies[s.around].radius;
    if (!s.near) for (const e of [f.right, f.up]) keep.push(e.map((x) => x * r), e.map((x) => -x * r));
    if (s.to && s.tracks[s.to]) s.tracks[s.to].forEach((p, i, all) => { if (i % Math.ceil(all.length / 60) === 0 || i === all.length - 1) keep.push(p.slice(1)); });
    const ends = (axis) => { const all = keep.map((p) => dot(p, axis)); return [Math.min(...all), Math.max(...all)]; };
    const mid = [f.right, f.up, f.dir].map((axis) => { const [lo, hi] = ends(axis); return (lo + hi) / 2; });
    v.focus = [0, 1, 2].map((i) => f.right[i] * mid[0] + f.up[i] * mid[1] + f.dir[i] * mid[2]);
    const wide = free.w / size[1], tall = free.h / size[1], fill = 0.84;
    for (const p of keep) {
      const q = sub(p, v.focus);
      v.far = Math.max(v.far, dot(q, f.dir) + Math.max(Math.abs(dot(q, f.right)) * v.focal / wide, Math.abs(dot(q, f.up)) * v.focal / tall) / fill);
    }
    return v;
  }
  // From one picture to the next the eye never stops: the view goes on zooming, the last picture grows or shrinks with it
  // round the spacecraft and gives way to the new one. "was" is what the last picture showed.
  const TRIP = 1700, REACH = 24;
  const craftNow = () => along(data.steps[at].points, timeAt());
  function where() { view.axes = facing(view); const p = project(craftNow()); return { x: p.x - free.x - free.w / 2, y: p.y - free.y - free.h / 2, k: p.k, et: timeAt(), front: p.front }; }
  function look(jump, was = null) {
    const to = frameStep(data.steps[at]);
    moved = false;
    if (jump || !view || REDUCED.matches) { view = to; goal = null; ghost = 0; fade = REDUCED.matches ? 0 : 1; dirty = true; return; }
    const from = was || where();
    const start = { yaw: was?.turned ? to.yaw : view.yaw, lift: was?.turned ? to.lift : view.lift, focal: was?.turned ? to.focal : view.focal };
    to.yaw = start.yaw + ((to.yaw - start.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    goal = { from, start, to, started: performance.now(), clock: was?.et };
    dirty = true;
  }
  /** One moment of the way: the spacecraft slides over the screen while the scale changes by the same factor every second. */
  function travel(now) {
    const f = Math.min(1, (now - goal.started) / TRIP), e = f * f * f * (f * (f * 6 - 15) + 10), { from, start, to } = goal;
    if (f >= 1) { view = to; goal = null; ghost = 0; dirty = true; return; }
    const p = craftNow();
    to.axes = facing(to);
    const end = project(p, to), k1 = end.k, k0 = clamp(from.k, k1 / REACH, k1 * REACH);
    const k = Math.exp(Math.log(k0) + (Math.log(k1) - Math.log(k0)) * e);
    const x = from.x + (end.x - free.x - free.w / 2 - from.x) * e, y = from.y + (end.y - free.y - free.h / 2 - from.y) * e;
    const v = { yaw: start.yaw + (to.yaw - start.yaw) * e, lift: start.lift + (to.lift - start.lift) * e, focal: start.focal + (to.focal - start.focal) * e };
    v.axes = facing(v);
    const deep = dot(sub(p, to.focus), to.axes.dir) * e;
    v.far = v.focal * size[1] / 2 / k + deep;
    v.focus = [0, 1, 2].map((i) => p[i] - v.axes.right[i] * x / k + v.axes.up[i] * y / k - v.axes.dir[i] * deep);
    view = v;
    if (ghost) { ghost = clamp(1 - (f - 0.06) / 0.5, 0, 1); shot.k = k / k0; shot.x1 = x; shot.y1 = y; }
    dirty = true;
  }
  let ghost = 0;
  const shot = { tex: null, k: 1, x0: 0, y0: 0, x1: 0, y1: 0 };
  /** Keeps the picture on the screen as it is, without the glass, to let it go slowly. */
  function keepPicture() {
    if (!gl || gl.failed || !view || REDUCED.matches) return null;
    shot.want = true; draw(); shot.want = false;
    const w = where();
    Object.assign(shot, { k: 1, x0: w.x, y0: w.y, x1: w.x, y1: w.y });
    ghost = 1;
    return w;
  }
  function copyPicture() {
    const { renderer } = gl, b = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!shot.tex || shot.tex.image.width !== b.x || shot.tex.image.height !== b.y) { shot.tex?.dispose(); shot.tex = new THREE.FramebufferTexture(b.x, b.y); shot.tex.minFilter = shot.tex.magFilter = THREE.LinearFilter; }
    renderer.copyFramebufferToTexture(shot.tex);
  }
  function drawGhost() {
    const [w, h] = size, cx = free.x + free.w / 2, cy = free.y + free.h / 2, u = gl.old.children[0].material.uniforms;
    u.map.value = shot.tex; u.show.value = ghost * ghost * (3 - 2 * ghost); u.k.value = shot.k;
    u.was.value.set((cx + shot.x0) / w, 1 - (cy + shot.y0) / h); u.now.value.set((cx + shot.x1) / w, 1 - (cy + shot.y1) / h);
    gl.renderer.render(gl.old, gl.eye);
  }

  // ── The drawing ───────────────────────────────────────────────────────────
  const timeAt = () => { const s = data.steps[at]; return s.start + (s.end - s.start) * part; };
  const placeOf = (s, id, et) => (id === s.around ? [0, 0, 0] : curve(s.tracks[id], et));

  /** Whether a globe stands between the eye and a point. */
  function covers(b, p) {
    const eye = view.focus.map((v, i) => v + view.axes.dir[i] * view.far), way = sub(p, eye), to = sub(b.place, eye), f = dot(way, to) / dot(way, way);
    return f > 0 && f < 1 && len(sub(to, way.map((v) => v * f))) < data.bodies[b.id].radius * 0.9985;
  }
  function drawPath(rows, from, to, style, balls, gaps) {
    g.beginPath();
    let pen = false, tail = null;
    const reach = [...(from > rows[0][0] ? [[from, ...along(rows, from)]] : []), ...rows.filter((p) => p[0] > from && p[0] < to), [to, ...along(rows, to)]];
    for (const p of reach) {
      const q = project(p.slice(1));
      const hidden = !q.front || balls.some((b) => covers(b, p.slice(1)));
      const open = tail && gaps.some(([a, b]) => tail <= a + 60 && p[0] >= b - 60);
      if (hidden) pen = false;
      else if (pen && !open) g.lineTo(q.x, q.y);
      else { g.moveTo(q.x, q.y); pen = true; }
      tail = p[0];
    }
    g.globalAlpha = style.alpha; g.lineWidth = style.width; g.strokeStyle = style.color; g.setLineDash(style.dash || []); g.lineCap = g.lineJoin = "round";
    g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
  }
  function ring(points, dash, alpha) {
    g.beginPath();
    let pen = false;
    for (const p of points) { const q = project(p); if (!q.front) { pen = false; continue; } pen ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); pen = true; }
    g.globalAlpha = alpha; g.lineWidth = 1.2; g.strokeStyle = QUIET; g.setLineDash(dash); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  }

  function draw() {
    const [w, h] = size, s = data.steps[at], et = timeAt(), spin = s.spin ? spinAt(s, et) : 0;
    const dpr = glass.pixelRatio(w, h);
    if (ink.width !== Math.round(w * dpr) || ink.height !== Math.round(h * dpr)) { ink.width = Math.round(w * dpr); ink.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    view.axes = facing(view);

    // globes, at least as large as a dot that can be seen
    const shown = [s.around, ...Object.keys(s.tracks)].map((id) => {
      const place = placeOf(s, id, et), q = project(place), true_ = data.bodies[id].radius * q.k, r = EMPTY.has(id) ? 0 : Math.max((LOOK[id] || SMALL)[2], true_);
      return { id, place, ...q, r, grown: r && r / true_, away: !q.front || q.x < -r || q.x > w + r || q.y < -r || q.y > h + r };
    });
    if (gl && !gl.failed) {
      const { renderer, scene, camera } = gl, buffer = renderer.getSize(new THREE.Vector2());
      if (buffer.x !== w || buffer.y !== h || renderer.getPixelRatio() !== dpr) { renderer.setPixelRatio(dpr); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
      for (const mesh of globes.values()) mesh.visible = false;
      for (const b of shown) {
        if (EMPTY.has(b.id) || b.away) continue;
        const mesh = globe(b.id);
        mesh.visible = true;
        mesh.position.set(...sub(b.place, view.focus).map((v) => v / view.far));
        mesh.scale.setScalar(data.bodies[b.id].radius * b.grown / view.far);
        turn(mesh, b.id, et, spin);
        const light = sunFrom(s, b.id, b.place, et);
        mesh.material.uniforms.light.value.set(...light);
        if (b.id !== "sun") mesh.material.uniforms.own.value = clamp(1.05 - b.r / 40, 0.09, 0.85);   // a dot-sized globe has no dark side
      }
      camera.fov = 2 * Math.atan(1 / view.focal) * 180 / Math.PI;
      camera.setViewOffset(w, h, w / 2 - free.x - free.w / 2, h / 2 - free.y - free.h / 2, w, h);
      camera.position.set(...view.axes.dir);
      camera.lookAt(0, 0, 0);
    } else for (const b of shown) if (b.r && !b.away) { g.fillStyle = (LOOK[b.id] || SMALL)[1]; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill(); }

    // orbits, then the path. A globe hides what is behind it only when it has its true size
    for (const [id, points] of Object.entries(s.rings)) ring(points, id === "moon" ? [2, 5] : [], id === "moon" ? 0.75 : 0.4);
    const solid = shown.filter((b) => b.grown && b.grown < 1.2);
    for (let i = at - 1; i >= 0 && data.steps[i].around === s.around && data.steps[i].spin === s.spin; i--) {
      if (data.steps[i].loops < 6) drawPath(data.steps[i].points, data.steps[i].start, data.steps[i].end, { color: data.color, alpha: 0.28, width: 1.3 }, solid, data.steps[i].gaps);
    }
    const many = s.loops > 3, tail = Math.max(s.start, et - (s.end - s.start) * (s.loops > 1.5 ? 0.9 / s.loops : 0.3));
    if (part < 1) drawPath(s.points, et, s.end, { color: "#fff", alpha: many ? 0.16 : 0.5, width: 1.3, dash: many ? [] : [3, 6] }, solid, s.gaps);
    if (part > 0) {
      drawPath(s.points, s.start, et, { color: data.color, alpha: many ? 0.32 : 0.75, width: many ? 1.4 : 2.2 }, solid, s.gaps);
      drawPath(s.points, tail, et, { color: data.color, alpha: 1, width: 3 }, solid, s.gaps);
    }

    // names: the craft first, then the goal, then the rest; a name that finds no room is left out
    const taken = shown.filter((b) => !b.away).map((b) => [b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r].map((v, i) => (b.r > 60 ? (v + [b.x, b.y][i % 2] * 2) / 3 : v)));
    let seen = false;
    const inGap = s.gaps.some(([a, b]) => et > a && et < b);
    const place = along(s.points, et), c = project(place), ahead = project(along(s.points, Math.min(s.end, et + (s.end - s.start) / 400 / Math.max(1, s.loops / 4))));
    const back = project(along(s.points, Math.max(s.start, et - (s.end - s.start) / 400)));
    const behind = solid.some((b) => covers(b, place));
    if (!inGap && c.front) {
      let ax = ahead.x - c.x, ay = ahead.y - c.y;
      if (Math.hypot(ax, ay) < 0.05) { ax = c.x - back.x; ay = c.y - back.y; }
      const l = Math.hypot(ax, ay);
      taken.push([c.x - 9, c.y - 9, c.x + 9, c.y + 9]);
      g.globalAlpha = behind ? 0.4 : 1;
      const halo = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, 20);
      halo.addColorStop(0, data.color); halo.addColorStop(1, "transparent");
      g.globalAlpha *= 0.6; g.fillStyle = halo; g.beginPath(); g.arc(c.x, c.y, 20, 0, 7); g.fill();
      g.globalAlpha = behind ? 0.4 : 1;
      seen = !behind;
      if (!craft || behind) { g.fillStyle = "#fff"; g.strokeStyle = data.color; g.lineWidth = 2.5; g.beginPath(); g.arc(c.x, c.y, 4.5, 0, 7); g.fill(); g.stroke(); }
      if (l > 0.05) {
        const [ux, uy] = [ax / l, ay / l], out = craft && !behind ? CRAFT_SIZE * 0.62 : 19, [tx, ty] = [c.x + ux * out, c.y + uy * out];
        g.fillStyle = "#fff"; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx - ux * 9 - uy * 5, ty - uy * 9 + ux * 5); g.lineTo(tx - ux * 9 + uy * 5, ty - uy * 9 - ux * 5); g.fill();
      }
      g.globalAlpha = 1;
      name(short(data.name), c.x, c.y, craft && !behind ? CRAFT_SIZE * 0.42 : 12, taken, { color: data.color, strong: true, note: behind ? `behind ${the(data.bodies[solid[0].id].name)}` : "" });
    }
    // where the goal will be when the craft gets there
    const target = s.goal && s.to !== s.around && !EMPTY.has(s.to) ? shown.find((b) => b.id === s.to) : null;
    if (target) {
      const q = project(placeOf(s, s.to, s.end));
      if (q.front && Math.hypot(q.x - target.x, q.y - target.y) > target.r + 26) {
        const r = Math.max(target.r, 6) + 3;
        g.strokeStyle = INK; g.lineWidth = 1.3; g.setLineDash([3, 3]); g.beginPath(); g.arc(q.x, q.y, r, 0, 7); g.stroke(); g.setLineDash([]);
        taken.push([q.x - r, q.y - r, q.x + r, q.y + r]);
        name(`${the(data.bodies[s.to].name).replace(/^t/, "T")} on ${day(s.end, false)}`, q.x, q.y, r, taken, { color: QUIET });
      }
    }
    for (const b of [...shown].sort((a, z) => (z.id === s.to) - (a.id === s.to) || z.r - a.r)) {
      const label = data.bodies[b.id].name;
      if (EMPTY.has(b.id) && !b.away) {
        g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.moveTo(b.x - 6, b.y); g.lineTo(b.x + 6, b.y); g.moveTo(b.x, b.y - 6); g.lineTo(b.x, b.y + 6); g.stroke();
        name(label, b.x, b.y, 8, taken, {});
      } else if (!b.away) name(label, b.x, b.y, b.r, taken, { note: b.id === s.to && s.goal ? "the goal" : "", strong: b.id === s.around });
      else pointTo(b, label, len(sub(b.place, [0, 0, 0])), taken);
    }
    drawScale(shown.filter((b) => b.grown > 1.5 && !b.away), h);
    if (!gl || gl.failed) { ink.style.opacity = 1 - fade; return; }
    // the picture, from back to front: sky, globes, spacecraft, words, glass
    const { renderer, scene, camera } = gl, studio = window.__antariksha?.scene?.studio?.();
    renderer.autoClear = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = studio?.exposure ?? 1;
    if (studio?.drawSky) studio.drawSky(renderer, camera, { turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -spin)) });
    else renderer.clear();
    renderer.autoClear = false; renderer.clearDepth(); renderer.toneMapping = THREE.NoToneMapping;
    renderer.render(scene, camera);
    if (craft && seen) {
      const at = sub(place, view.focus).map((v) => v / view.far), toLight = sunFrom(s, s.around, place, et);
      craft.position.set(...at); craft.scale.setScalar(CRAFT_SIZE / c.k / view.far);
      craft.rotation.set(Math.PI / 2 - 0.35, performance.now() / 9000 % (Math.PI * 2), 0, "ZXY");
      gl.sun.position.set(...toLight).multiplyScalar(10); gl.sun.position.add(craft.position); gl.sun.target.position.copy(craft.position);
      renderer.clearDepth(); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
      renderer.render(gl.near, camera);
      renderer.toneMapping = THREE.NoToneMapping;
    }
    if (gl.words.image.width !== gl.wide || gl.words.image.height !== gl.high) { gl.words.dispose(); gl.wide = ink.width; gl.high = ink.height; }
    gl.words.needsUpdate = true; gl.page.children[0].material.uniforms.show.value = 1 - fade;
    renderer.render(gl.page, gl.eye);
    if (shot.want) copyPicture();
    if (ghost > 0 && !shot.want) drawGhost();
    renderer.autoClear = true;
    lens.draw();
  }

  // The view of an L1 or L2 mission turns with Earth; the globe's own turn has to follow it.
  const spinAt = (s, et) => { const d = et / 86400, m = (357.529 + 0.98560028 * d) * Math.PI / 180, sun = (280.46 + 0.98564736 * d) * Math.PI / 180 + (1.915 * Math.sin(m) + 0.02 * Math.sin(2 * m)) * Math.PI / 180; return Math.PI - sun; };
  const short = (n) => n.replace(/ \(.*\)$/, "");

  function name(label, x, y, r, taken, { color = INK, strong = false, note = "" }) {
    g.font = `${strong ? 600 : 500} ${strong ? 17 : 15}px Anek, "Segoe UI", system-ui, sans-serif`;
    const text = note ? `${label} · ${note}` : label, wide = g.measureText(text).width + 12, high = 23, gap = Math.min(r, 400) + 5, d = gap * 0.7;
    if (r > 60) { x = clamp(x, wide, size[0] - wide); }
    const spots = [[x - wide / 2, y + gap], [x - wide / 2, y - gap - high], [x + gap, y - high / 2], [x - gap - wide, y - high / 2], [x + d, y - d - high], [x + d, y + d], [x - d - wide, y - d - high], [x - d - wide, y + d], [x - wide / 2, y + gap + 20], [x - wide / 2, y - gap - high - 20]];
    if (strong && color !== INK) spots.unshift(...spots.splice(4, 4));
    if (r > 60) spots.push([x - wide / 2, y - high / 2]);
    const panes = glass.rects, free = spots.find(([a, b]) => !panes.some((t) => a < t.right && a + wide > t.left && b < t.bottom && b + high > t.top) && a > 4 && b > 40 && a + wide < size[0] - 4 && b + high < size[1] - 48 && !taken.some((t) => a < t[2] && a + wide > t[0] && b < t[3] && b + high > t[1]));
    if (!free) return;
    const [a, b] = free;
    taken.push([a, b, a + wide, b + high]);
    g.strokeStyle = "rgb(4 6 14 / 0.85)"; g.lineWidth = 4; g.lineJoin = "round"; g.textBaseline = "middle"; g.strokeText(text, a + 6, b + high / 2 + 0.5);
    g.fillStyle = color; g.textBaseline = "middle"; g.fillText(text, a + 6, b + high / 2 + 0.5);
  }
  /** A body outside the view: an arrow at the edge that points to it. */
  function pointTo(b, label, km, taken) {
    const f = view.axes, q = sub(b.place, view.focus);
    let ux = dot(q, f.right), uy = -dot(q, f.up);
    const l = Math.hypot(ux, uy) || 1;
    ux /= l; uy /= l;
    // kept clear of the scale and the buttons at the bottom
    const m = 46, k = Math.min((free.w / 2 - m) / Math.max(1e-6, Math.abs(ux)), (free.h / 2 - m) / Math.max(1e-6, Math.abs(uy))), x = free.x + free.w / 2 + ux * k, y = free.y + free.h / 2 + uy * k;
    g.strokeStyle = g.fillStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - ux * 14, y - uy * 14); g.lineTo(x + ux * 10, y + uy * 10); g.stroke();
    g.beginPath(); g.moveTo(x + ux * 18, y + uy * 18); g.lineTo(x + ux * 8 - uy * 5, y + uy * 8 + ux * 5); g.lineTo(x + ux * 8 + uy * 5, y + uy * 8 - ux * 5); g.fill();
    taken.push([x - 16, y - 16, x + 16, y + 16]);
    name(label, x - ux * 14, y - uy * 14, 14, taken, { note: `${kmText(km)} that way` });
  }
  let scaleText = "";
  function drawScale(grown, h) {
    const times = (v) => (v > 1000 ? `${Number(v.toPrecision(1)).toLocaleString("en-US")}` : v > 20 ? Math.round(v / 5) * 5 : Math.round(v));
    const text = !grown.length ? "Distances and sizes are true."
      : grown.length > 2 || grown.some((b) => b.grown > 300) ? "Distances are true. The globes are drawn much larger than they are, so that you can see them."
        : `Distances are true. ${grown.map((b) => `${the(data.bodies[b.id].name)} is drawn ${times(b.grown)} times larger`).join(", ").replace(/^t/, "T")}, so that you can see it.`.replace(/(,.*), so that you can see it/, "$1, so that you can see them") + (craft ? " The spacecraft is a model, drawn large; which way it faces is not measured." : "");
    const note = $("[data-scale]");
    if (text !== scaleText) note.textContent = scaleText = text;
    // the line stands above the words, however many lines they need
    const k = view.focal * size[1] / 2 / view.far, raw = 130 / k, ten = 10 ** Math.floor(Math.log10(raw)), nice = [5, 2, 1].find((n) => n * ten <= raw) * ten, x = free.x + 14, y = note.getBoundingClientRect().top - 14;
    g.strokeStyle = g.fillStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x, y); g.lineTo(x + nice * k, y); g.lineTo(x + nice * k, y - 5); g.stroke();
    g.font = '500 15px Anek, "Segoe UI", system-ui, sans-serif'; g.textBaseline = "alphabetic"; g.fillText(nice < 1 ? `${Math.round(nice * 1000)} m` : nice >= 1e9 ? `${(nice / 1e9).toLocaleString("en-US")} billion km` : nice >= 1e6 ? `${(nice / 1e6).toLocaleString("en-US")} million km` : `${nice.toLocaleString("en-US")} km`, x, y - 10);
  }

  // ── Words ─────────────────────────────────────────────────────────────────
  const WORDS = { locale: "en-GB", step: "Step {n} of {of}", range: "{a} to {b}", next: "Next", later: "{title}, {span} later", end: "End", last: "This is the last step." };
  const fill = (text, by) => text.replace(/\{(\w+)\}/g, (_, k) => by[k]);
  const titleOf = (i) => story?.steps[i].title || data.steps[i].title;
  function tell() {
    const s = data.steps[at], next = data.steps[at + 1], far = data.bodies[s.around].name, w = story?.ui || WORDS, on = (et, year) => day(et, year, w.locale);
    $("[data-when]").textContent = `${fill(w.step, { n: at + 1, of: data.steps.length })} · ${on(s.start) === on(s.end) ? on(s.start) : fill(w.range, { a: on(s.start, dateOf(s.start).getUTCFullYear() !== dateOf(s.end).getUTCFullYear()), b: on(s.end) })}`;
    $("[data-title]").textContent = titleOf(at);
    writeStory();
    $("[data-center]").textContent = s.spin ? "Earth in the middle, the Sun always to the left: the view turns with Earth" : `View centred on ${the(far)}`;
    const wait = next ? next.start - s.end : 0;
    $("[data-next]").innerHTML = `<b>${next ? w.next : w.end}</b> <span></span>`;
    $("[data-next] span").textContent = !next ? w.last : wait > 5400 ? fill(w.later, { title: titleOf(at + 1), span: spanText(wait, w.units) }) : titleOf(at + 1);
    const orbits = Object.keys(s.rings).map((b) => data.bodies[b].name);
    $("[data-key]").innerHTML = `<li><i class="is-flown"></i>flown</li><li><i class="is-ahead"></i>${s.plan ? "still to come (a plan)" : "still to come"}</li>${orbits.length ? `<li><i class="${orbits[0] === "Moon" ? "is-moon" : "is-orbit"}"></i>${orbits.length > 1 ? "orbits" : `orbit of ${the(orbits[0])}`}</li>` : ""}`;
    root.querySelectorAll("[data-step]").forEach((b, i) => { b.classList.toggle("is-done", i < at); b.removeAttribute("aria-current"); if (i === at) { b.setAttribute("aria-current", "step"); const list = b.closest("ol"); list.scrollTop = clamp(list.scrollTop, b.offsetTop + b.offsetHeight - list.offsetTop - list.clientHeight, b.offsetTop - list.offsetTop); } });
  }

  // ── The voice ─────────────────────────────────────────────────────────────
  // It tells the whole story of a step; the picture keeps to it (mission-voice.js). Without it the short text is shown.
  let story = null, lit = -1, rest = 0;
  const teller = createTeller({ onChange: () => light(), onStop: () => setPlaying(false) });
  function writeStory() {
    const box = $("[data-text]"), list = story?.steps[at].list;
    root.querySelector(".studio-guide-now").setAttribute("aria-live", list ? "off" : "polite");   // not two voices at once
    box.classList.toggle("is-story", Boolean(list));
    if (story) box.lang = $("[data-title]").lang = story.lang; else { box.removeAttribute("lang"); $("[data-title]").removeAttribute("lang"); }
    lit = -1;
    if (!list) { box.textContent = data.steps[at].text; return; }
    box.replaceChildren(...list.flatMap((x, i) => {
      const n = document.createElement("span");
      n.dataset.say = i; n.textContent = `${x.text} `;
      if (!i || !x.first) return [n];
      const gap = document.createElement("i");
      return [gap, n];
    }));
    box.scrollTop = 0;
  }
  /** Lights up the sentence that is spoken and keeps it in view. */
  function light() {
    const mute = $("[data-mute]"), name = story && { hi: "Hindi", en: "English" }[story.lang];
    mute.hidden = !story || !teller.trouble;
    if (!mute.hidden) mute.textContent = teller.trouble === "none" ? `This computer has no ${name} voice, so the words light up instead. Windows: Settings, Time & language, Speech, Add voices.` : "The voice did not start, so the words light up instead.";
    if (!story || teller.sentence === lit) return;
    const box = $("[data-text]"), n = box.querySelector(`[data-say="${teller.sentence}"]`);
    box.querySelector(".is-said")?.classList.remove("is-said");
    lit = teller.sentence;
    if (!n) return;
    n.classList.add("is-said");
    const pane = box.scrollHeight > box.clientHeight + 2 ? box : root.querySelector(".studio-guide-side"), a = n.getBoundingClientRect(), b = pane.getBoundingClientRect();
    if (a.top < b.top + 8 || a.bottom > b.bottom - 40) pane.scrollBy({ top: (a.top - b.top - 24) / (pane.offsetWidth ? b.width / pane.offsetWidth : 1), behavior: REDUCED.matches ? "auto" : "smooth" });
  }
  function showVoice() { $("[data-voice]").innerHTML = `${icon(teller.choice === "off" ? "mute" : "voice")}${teller.label}`; $("[data-voice]").setAttribute("aria-label", `Voice: ${teller.label}`); }
  function useStory(next) {
    story = next;
    teller.use(story);
    root.querySelectorAll("[data-step] span").forEach((n, i) => { n.textContent = titleOf(i); });
  }
  async function setVoice(choice) {
    teller.choose(choice);
    showVoice();
    if (!data) return;
    const told = data, next = await teller.load(data.id, data.steps);
    if (told !== data || choice !== teller.choice) return;
    useStory(next);
    tell(); showPace();
    speak(300);
  }
  /** From the place that the picture is at. */
  function speak(wait) { rest = 0; teller.seek(at, part); light(); if (playing) teller.play(wait); }

  function tick() {
    const s = data.steps[at], et = timeAt(), place = along(s.points, et), facts = [];
    const gap = s.gaps.some(([a, b]) => et > a && et < b);
    const height = (id) => Math.max(0, len(sub(place, placeOf(s, id, et))) - data.bodies[id].radius);
    if (gap) facts.push(["Position", "no good data for this time"]);
    else {
      const up = height(s.around);
      facts.push([s.around === "sun" ? "From the Sun" : `Above ${the(data.bodies[s.around].name)}`, kmText(up)]);
      if (s.to && s.to !== s.around) { const left = height(s.to); facts.push([`To ${EMPTY.has(s.to) ? s.to.toUpperCase() : the(data.bodies[s.to].name)}`, left < 20000 && data.bodies[s.to].radius < 600 && !EMPTY.has(s.to) ? "side by side" : kmText(left)]); }
    }
    const html = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    if ($("[data-facts]").innerHTML !== html) $("[data-facts]").innerHTML = html;
    const fine = (s.end - s.start) < 86400 * 90;
    const shownAt = goal?.clock !== undefined && goal.clock < et ? et - (et - goal.clock) * (1 - Math.min(1, (performance.now() - goal.started) / TRIP)) ** 3 : et;
    $("[data-clock]").textContent = dateOf(shownAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", ...(fine ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "UTC" }) + (fine ? " UTC" : "");
    const line = $("[data-line]");
    if (document.activeElement !== line || playing) line.value = at + Math.min(0.999, part);
    line.setAttribute("aria-valuetext", `Step ${at + 1}, ${day(et)}`);
    line.style.setProperty("--done", `${(at + part) / data.steps.length * 100}%`);
  }
  function setPlaying(on) {
    playing = on;
    if (on) teller.play(200); else teller.pause();
    $("[data-play]").innerHTML = on ? `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>Pause` : `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6v12l10-6z" fill="currentColor"/></svg>Play`;
  }
  function go(step, start = 0, jump = false) {
    const old = data.steps[at], next = data.steps[clamp(step, 0, data.steps.length - 1)];
    // the same surroundings and no jump in time: the view only moves on. Otherwise the last picture gives way to the new one
    const turned = next.around !== old.around || next.spin !== old.spin, far = turned || Math.abs(next.start + (next.end - next.start) * start - timeAt()) > (old.end - old.start) * 0.02;
    const was = jump || next === old ? null : far ? keepPicture() : null;
    at = clamp(step, 0, data.steps.length - 1);
    part = clamp(start, 0, 1);
   
    const s = data.steps[at];
    if (s !== old || jump) { look(jump, was && { ...was, turned }); tell(); showPace(); }
    dirty = true;
    tick();
    speak(s !== old ? TRIP * 0.7 : 350);
  }

  // ── The clock of the guide ────────────────────────────────────────────────
  let drawn = 0;
  function loop(now) {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - before) / 1000);
    before = now;
    if (!data) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (w !== size[0] || h !== size[1]) { if (!w || !h) return; size = [w, h]; free = room(); if (!moved && !goal) look(true); dirty = true; }
    if (scaleWas !== glass.scale) { scaleWas = glass.scale; dirty = true; }
    if (goal) { travel(now); tick(); }
    else if (ghost) { ghost = Math.max(0, ghost - dt * 4); dirty = true; }
    if (fade) { fade = Math.max(0, fade - dt * 2.2); dirty = true; }
    if (playing) {
      if (part < 1) {
        const left = teller.where() - part;      // the picture keeps to the voice, gently, and never goes back
        part = Math.min(1, part + (pace ? dt * pace / (data.steps[at].end - data.steps[at].start) : story ? Math.max(0, left) * (1 - Math.exp(-6 * dt)) : dt / data.steps[at].seconds));
        if (story && !pace && teller.done && 1 - part < 0.002) part = 1;
        dirty = true; tick();
      } else if (teller.done && (rest += dt) > (story ? 0.9 : 0)) at + 1 < data.steps.length ? go(at + 1) : setPlaying(false);
    }
    if (dirty || (craft && now - drawn > 32) || glass.moved()) { dirty = false; drawn = now; draw(); }
    $("[data-reset]").hidden = !moved;
  }

  let current = "", slow = 0;
  /** How fast it runs; in step with the story the real pace of this step is worked out. */
  function showPace() {
    const s = data.steps[at], per = (s.end - s.start) / s.seconds;
    $("[data-pace]").innerHTML = pace ? PACES.find((p) => p[0] === pace)[1] : `With the story${story ? "" : `<small>${spanText(per)} a second</small>`}`;
  }
  function pickPace(e) { window.__antarikshaShell?.pickOne(e, PACES, pace, (v) => { pace = v; showPace(); setPlaying(true); }); }
  function pickMission(e) { window.__antarikshaShell?.pickOne(e, missions().filter((m) => m.steps?.length).map((m) => [m.id, m.name]), current, (id) => open(id)); }
  function nextMission(by) { const l = missions().filter((m) => m.steps?.length), i = l.findIndex((m) => m.id === current); if (l.length) open(l[(i + by + l.length) % l.length].id); }

  async function open(id, step = 0) {
    const ask = ++asked, running = data && root.classList.contains("is-open");
    startGl();
    window.__antarikshaVoice?.hush();
    showVoice();
    current = id;
    dispatchEvent(new CustomEvent("antariksha:mission", { detail: { id, name: missions().find((m) => m.id === id)?.name || id } }));
    clearTimeout(slow); root.classList.remove("is-next");
    if (running) slow = setTimeout(() => { if (ask === asked) { root.classList.add("is-next"); $("[data-wait]").textContent = "Getting the next mission ready…"; } }, 600);   // the mission on the screen goes on until the next one is ready
    else {
      data = null; view = null; goal = null; ghost = 0; size = [0, 0];
      root.classList.add("is-waiting");
      $("[data-wait]").textContent = "Reading the path…";
      openOverlay(root, root);
      cancelAnimationFrame(frame);
      before = performance.now();
      frame = requestAnimationFrame(loop);
    }
    let told = cache.get(id);
    if (!told) {
      try {
        const r = await fetch(`/api/missions/guide?id=${encodeURIComponent(id)}`);
        told = await r.json();
        if (!r.ok) throw new Error(told.error);
        for (const s of told.steps) {
          let angle = 0;
          for (let i = 1; i < s.points.length; i++) { const a = s.points[i - 1].slice(1), b = s.points[i].slice(1); angle += Math.atan2(len(cross(a, b)), dot(a, b)); }
          s.loops = angle / (2 * Math.PI);
          // a goal is only what the craft gets near to at the end of the step
          const last = s.points[s.points.length - 1].slice(1);
          s.goal = s.goal && s.to !== s.around && len(sub(last, placeOf(s, s.to, s.end))) < 0.35 * Math.max(...s.points.map((p) => len(p.slice(1))));
          s.seconds = Math.max(12, s.text.split(" ").length / 2.6);   // long enough to read the text
        }
        cache.set(id, told);
      } catch (error) {
        if (ask === asked) $("[data-wait]").textContent = `This path could not be read: ${error.message}`;
        return;
      }
    }
    // the maps and the spacecraft are made ready first, so that nothing stops once the mission runs
    if (gl && !gl.failed) for (const b of new Set(told.steps.flatMap((s) => [s.around, ...Object.keys(s.tracks)]))) if (!EMPTY.has(b)) globe(b).visible = false;
    const model = fetchCraft(id), ready = await Promise.race([model, new Promise((ok) => setTimeout(() => ok(undefined), 2500))]);
    clearTimeout(slow); root.classList.remove("is-next");
    if (ask !== asked || !root.classList.contains("is-open")) return;
    const words = await teller.load(id, told.steps);
    if (ask !== asked || !root.classList.contains("is-open")) return;
    const last = running && data ? keepPicture() : null;
    if (gl && !gl.failed) { wear(ready || null); if (ready === undefined) model.then((m) => { if (m && ask === asked && data === told) wear(m); }); }
    data = told;
    // a mission can lack a step whose data is not on this computer
    at = Math.max(0, data.steps.findIndex((s) => s.index >= step));
    root.classList.remove("is-waiting");
    root.style.setProperty("--mc", data.color);
    showPace();
    $("[data-agency]").textContent = data.agency || "Spacecraft";
    $("[data-name]").textContent = data.name;
    $("[data-source]").textContent = `Path: ${data.source}.`;
    $("[data-steps]").innerHTML = data.steps.map((s, i) => `<li><button type="button" data-step="${i}"><i aria-hidden="true">${i + 1}</i><span></span><small>${day(s.start)}</small></button></li>`).join("");
    useStory(words);
    $("[data-marks]").innerHTML = data.steps.map((s, i) => `<i><span>${i === 0 || data.steps.length < 7 || i % 2 === 0 ? dateOf(s.start + 120).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : ""}</span></i>`).join("");
    $("[data-line]").max = data.steps.length - 0.001;
    size = [stage.clientWidth || 800, stage.clientHeight || 500]; free = room();
    if (last) for (const n of root.querySelectorAll(".studio-guide-pick,.studio-guide-now,.studio-guide-facts,.studio-guide-next,.studio-guide-steps")) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" });
    if (last) { part = 0; look(false, { ...last, k: frameStepK(), turned: true, et: undefined }); tell(); showPace(); tick(); speak(TRIP * 0.7); }
    else go(at, 0, true);
    setPlaying(!REDUCED.matches);
    announce?.(`${data.name}: ${titleOf(at)}`);
  }
  /** A new mission begins a little further out than its first picture, so that it comes nearer while the old one goes. */
  function frameStepK() { const v = frameStep(data.steps[at]); v.axes = facing(v); return project(along(data.steps[at].points, data.steps[at].start), v).k / 1.8; }
  function stop() { cancelAnimationFrame(frame); setPlaying(false); asked++; }
  // whatever closes the overlay (button, Escape, another window) also stops the drawing
  new MutationObserver(() => { if (!root.classList.contains("is-open")) stop(); }).observe(root, { attributes: true, attributeFilter: ["class"] });

  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) return closeOverlay(root);
    if (b.hasAttribute("data-pick")) return pickMission(b);
    if (b.hasAttribute("data-voice")) return window.__antarikshaShell?.pickOne(b, teller.choices, teller.choice, setVoice);
    if (b.dataset.mission) return nextMission(Number(b.dataset.mission));
    if (!data) return;
    if (b.dataset.step) return go(Number(b.dataset.step));
    if (b.dataset.move) return move(Number(b.dataset.move));
    if (b.hasAttribute("data-play")) return toggle();
    if (b.hasAttribute("data-pace")) return pickPace(b);
    if (b.hasAttribute("data-reset")) return look(false);
    if (b.hasAttribute("data-atlas")) { const [id, when] = [data.id, dateOf(timeAt())]; closeOverlay(root); showInAtlas(id, when); }
  });
  // a click on a sentence: the story goes on from there
  $("[data-text]").addEventListener("click", (e) => {
    const n = e.target.closest("[data-say]");
    if (!n || !story || getSelection().toString()) return;
    teller.jump(Number(n.dataset.say));
    part = teller.where(); rest = 0; dirty = true;
    light(); tick(); setPlaying(true);
  });
  const toggle = () => { if (!playing && part >= 1 && teller.done) at + 1 < data.steps.length ? go(at + 1) : go(0); setPlaying(!playing); };
  // "back" first goes to the start of this step, like a music player
  const move = (by) => go(by < 0 && part > 0.2 ? at : at + by);
  function zoom(f) { goal = null; view.far = clamp(view.far * f, 1, 1e11); moved = true; dirty = true; }
  $("[data-line]").addEventListener("input", (e) => { if (!data) return; const v = Number(e.target.value); go(Math.floor(v), v % 1); });
  root.addEventListener("keydown", (e) => {
    if (!data || e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input")) return;
    const act = { ArrowLeft: () => move(-1), ArrowRight: () => move(1), "+": () => zoom(0.8), "=": () => zoom(0.8), "-": () => zoom(1.25), " ": e.target.matches("button") ? null : toggle, a: e.repeat ? null : () => setVoice(teller.other) }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (act) { e.preventDefault(); e.stopPropagation(); act(); }
  });
  let held = null;
  const fingers = new Map();
  ink.addEventListener("pointerdown", (e) => { ink.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); held = null; });
  ink.addEventListener("pointermove", (e) => {
    const last = fingers.get(e.pointerId);
    if (!last || !view) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (held) zoom(held / gap);
      held = gap;
      return;
    }
    goal = null; moved = true; dirty = true;
    view.yaw -= (e.clientX - last[0]) * 0.006;
    view.lift = clamp(view.lift + (e.clientY - last[1]) * 0.006, -1.55, 1.55);
  });
  for (const t of ["pointerup", "pointercancel"]) ink.addEventListener(t, (e) => { fingers.delete(e.pointerId); held = null; });
  ink.addEventListener("wheel", (e) => { e.preventDefault(); if (view) zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016)); }, { passive: false });

  return { element: root, open, toggle: () => data && toggle(), get playing() { return playing; }, zoom, fit: () => data && look(false), go: (step, where) => data && go(step, where, true), pause: () => setPlaying(false), get ready() { return Boolean(data); }, get step() { return at; } };
}
