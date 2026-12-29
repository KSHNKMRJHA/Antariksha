// The glass. Every panel and button marked data-glass is drawn as a piece of clear glass inside the
// 3D picture itself: planets, orbits and stars run on behind it, bent at its edge and lit by the Sun.
// The page element on top holds only the words. data-glass="0": bars and buttons, "1": cards and
// windows, "2": what opens on top of them.
//
// A lens belongs to one WebGL picture and is drawn right after it. Light glass (Settings) is plain CSS.
import * as THREE from "three";

export const glass = {
  mode: "full",          // full | light
  clear: 0.8,            // 0 frosted … 1 clear
  tint: [0.35, 0.42, 0.62],
  day: false,
  film: null,            // while a film is recorded: gets each picture before the glass is drawn on it
  scale: 1,              // picture size against the screen's own, set by Quality
  panes: [],
  filming: false,        // full picture rate while a film is recorded
  resting: false,        // nobody is doing anything: about 30 pictures a second
  pictures: 0,           // counts the pictures of the main view
  stirred: 0,            // when something last moved on the screen
  /** Boxes in the window that names in the 3D picture have to stay clear of. */
  rects: [],
  pixelRatio(w = innerWidth, h = innerHeight) {
    const wanted = (devicePixelRatio || 1) * glass.scale;
    return Math.max(0.5, Math.min(wanted, 3, Math.sqrt(16e6 / Math.max(1, w * h))));
  },
};
window.__glass = glass;
/** For pictures that are only drawn when something changed: has a panel moved since the last one? */
let drawnAs = "";
const signature = () => glass.panes.map((p) => `${p.x | 0},${p.y | 0},${p.w | 0},${p.h | 0},${(p.alpha * 50) | 0}`).join() + glass.mode + glass.clear + glass.tint + glass.day;
glass.moved = () => { measure(performance.now()); return signature() !== drawnAs; };

let scanned = 0;
const order = (a, b) => a.top - b.top || a.z - b.z || a.n - b.n;
const zOf = (el) => { const z = parseInt(getComputedStyle(el).zIndex, 10); return Number.isFinite(z) ? z : 0; };

function scan() {
  const list = [];
  document.querySelectorAll("[data-glass]").forEach((el, n) => {
    if (!el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) { el.classList.remove("over", "under"); return; }
    let top = 0;                      // the outermost box with a height of its own decides what lies on what
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) top = zOf(a) || top;
    list.push({ el, n, level: Number(el.dataset.glass) || 0, top: top || zOf(el), z: zOf(el), radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 });
  });
  glass.panes = list.sort(order);
}
function measure(now) {
  if (now - scanned > 120) { scanned = now; scan(); }
  const zoomOf = (el, r) => (el.offsetWidth ? r.width / el.offsetWidth : 1);
  for (const p of glass.panes) {
    const r = p.el.getBoundingClientRect();
    p.x = r.left; p.y = r.top; p.w = r.width; p.h = r.height;
    p.alpha = r.width ? Number(getComputedStyle(p.el).opacity) : 0;
    p.r = Math.min(p.radius * zoomOf(p.el, r), r.width / 2, r.height / 2);
  }
  const seen = glass.panes.filter((p) => p.alpha > 0.02 && p.w > 4 && p.h > 4 && p.x < innerWidth && p.y < innerHeight && p.x + p.w > 0 && p.y + p.h > 0);
  // A window on top of another pane: the lower one steps back, so the glass stays clear and no words
  // shine through. Menus, tips and search are small and come and go: they blur what is below instead.
  const small = new Set(), back = new Set();
  seen.forEach((p, i) => {
    for (const q of seen.slice(0, i)) {
      if (p.el.contains(q.el) || q.el.contains(p.el) || Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) <= 10 || Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) <= 10) continue;
      if (p.el.id === "search" || (p.top < 9000 && p.el.matches(".win,.gs-panel,#card,#rail.open"))) back.add(q.el); else small.add(p.el);
    }
  });
  for (const p of glass.panes) { p.el.classList.toggle("over", small.has(p.el)); p.el.classList.toggle("under", back.has(p.el)); }
  glass.rects = seen.map((p) => ({ left: p.x - 4, right: p.x + p.w + 4, top: p.y - 4, bottom: p.y + p.h + 4 }));
  return seen;
}

const SCREEN = "varying vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const DOWN = `uniform sampler2D map; uniform vec2 px; varying vec2 at;
void main() { gl_FragColor = (texture2D(map, at) * 4.0 + texture2D(map, at + px) + texture2D(map, at - px) + texture2D(map, at + vec2(px.x, -px.y)) + texture2D(map, at - vec2(px.x, -px.y))) / 8.0; }`;
const UP = `uniform sampler2D map; uniform vec2 px; varying vec2 at;
void main() { gl_FragColor = (texture2D(map, at + vec2(-px.x * 2.0, 0.0)) + texture2D(map, at + vec2(px.x * 2.0, 0.0)) + texture2D(map, at + vec2(0.0, px.y * 2.0)) + texture2D(map, at - vec2(0.0, px.y * 2.0))
  + 2.0 * (texture2D(map, at + px) + texture2D(map, at - px) + texture2D(map, at + vec2(px.x, -px.y)) + texture2D(map, at - vec2(px.x, -px.y)))) / 12.0; }`;
const PANE = `
uniform sampler2D sharp, soft; uniform vec2 res, mid, halfSize, sun; uniform vec3 tint; uniform float s, radius, level, alpha, clearness, day;
const float N = 2.4;
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; vec2 m = max(q, 0.0); return min(max(q.x, q.y), 0.0) + pow(pow(m.x, N) + pow(m.y, N), 1.0 / N) - r; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 p = gl_FragCoord.xy - mid;
  float d = box(p, halfSize, radius) / s;
  float shade = (level < 0.5 ? 0.16 : 0.34) * exp(-pow(max(0.0, box(p + vec2(0.0, 7.0 * s), halfSize, radius) / s), 2.0) / 150.0);
  if (d > 26.0) discard;
  float inside = clamp(0.5 - d * s, 0.0, 1.0);
  if (inside <= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, shade * alpha * (1.0 - 0.6 * day)); return; }
  vec2 q = max(abs(p) - halfSize + radius, 0.0), n;
  if (q.x > 0.0 && q.y > 0.0) n = normalize(pow(q, vec2(N - 1.0)) * sign(p));
  else { vec2 g = abs(p) - halfSize; n = g.x > g.y ? vec2(sign(p.x), 0.0) : vec2(0.0, sign(p.y)); }
  float card = min(level, 1.0);
  float edge = clamp(1.0 + d / mix(17.0, 13.0, card), 0.0, 1.0);
  vec2 bend = n * edge * edge * mix(34.0, 20.0, card) * s;
  vec2 a = (gl_FragCoord.xy - bend) / res, r = (gl_FragCoord.xy - bend * 1.06) / res, b = (gl_FragCoord.xy - bend * 0.94) / res;
  vec3 hard = vec3(texture2D(sharp, r).r, texture2D(sharp, a).g, texture2D(sharp, b).b);
  vec3 mild = texture2D(soft, a).rgb;
  float frost = mix(mix(0.75, 0.0, clearness), mix(1.0, 0.05, clearness), card);
  vec3 c = mix(hard, mild, clamp(frost + 0.35 * edge * edge, 0.0, 1.0));
  c = mix(vec3(luma(c)), c, 1.34);
  // bright things stay visible but never brighter than the words on top
  float cap = mix(mix(0.42, 0.72, clearness), mix(0.28, 0.36, clearness), card), l = luma(c);
  c *= mix(min(1.0, (cap + mix(0.18, 0.04, card) * (1.0 - exp(-max(0.0, l - cap) * 2.0))) / max(l, 1e-3)), 1.0, day);
  float body = mix(mix(0.42, 0.06, clearness), mix(0.62, 0.15, clearness), card) + 0.08 * max(0.0, level - 1.0);
  vec3 night = tint * (0.17 + 0.05 * card);
  c = mix(c, mix(night, vec3(0.95, 0.97, 1.0), day), mix(body, 0.45 + 0.4 * body, day));
  float top = clamp(p.y / halfSize.y, -1.0, 1.0);
  c += vec3(0.030, 0.034, 0.045) * (0.55 + 0.45 * top) + vec3(0.075) * exp(d / 7.0);
  vec2 light = normalize(sun - gl_FragCoord.xy + vec2(0.01));
  float facing = dot(n, light) * 0.5 + 0.5;
  float rim = smoothstep(-1.9, -0.9, d) * inside;
  c += rim * (vec3(1.0, 0.875, 0.66) * (0.15 + 0.62 * pow(facing, 1.8)) + vec3(0.42, 0.56, 0.85) * 0.34 * pow(1.0 - facing, 2.2));
  gl_FragColor = vec4(c * inside, inside + shade * (1.0 - inside)) * alpha;
}`;

export function createLens(renderer, { sun } = {}) {
  const camera = new THREE.Camera(), scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const make = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: SCREEN, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = make(DOWN, { map: { value: null }, px: { value: new THREE.Vector2() } });
  const up = make(UP, { map: { value: null }, px: { value: new THREE.Vector2() } });
  const u = { sharp: { value: null }, soft: { value: null }, res: { value: new THREE.Vector2() }, mid: { value: new THREE.Vector2() }, halfSize: { value: new THREE.Vector2() }, sun: { value: new THREE.Vector2() }, tint: { value: new THREE.Vector3() }, s: { value: 1 }, radius: { value: 0 }, level: { value: 0 }, alpha: { value: 1 }, clearness: { value: 1 }, day: { value: 0 } };
  // the quad covers the pane and the shadow around it, nothing else
  const pane = make(PANE, u, {
    vertexShader: "uniform vec2 res, mid, halfSize; uniform float s; void main() { gl_Position = vec4((mid + position.xy * (halfSize + 27.0 * s)) / res * 2.0 - 1.0, 0.0, 1.0); }",
    transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const size = new THREE.Vector2(), full = { w: 0, h: 0, tex: null, steps: [] }, where = new THREE.Vector2();
  function fit() {
    renderer.getDrawingBufferSize(size);
    if (full.w === size.x && full.h === size.y) return;
    full.tex?.dispose(); full.steps.forEach((t) => t.dispose());
    full.w = size.x; full.h = size.y;
    full.tex = new THREE.FramebufferTexture(size.x, size.y);
    full.tex.minFilter = full.tex.magFilter = THREE.LinearFilter;
    full.steps = [2, 4, 8].map((k) => new THREE.WebGLRenderTarget(Math.max(1, size.x / k | 0), Math.max(1, size.y / k | 0), { depthBuffer: false }));
  }
  const pass = (material, map, w, h, target) => {
    material.uniforms.map.value = map; material.uniforms.px.value.set(1 / w, 1 / h);
    quad.material = material; renderer.setRenderTarget(target); renderer.render(scene, camera);
  };
  return {
    draw() {
      const canvas = renderer.domElement, frame = canvas.getBoundingClientRect();
      glass.film?.(canvas);
      if (!frame.width) return;
      const list = measure(performance.now()), was = drawnAs; drawnAs = signature(); if (drawnAs !== was) glass.stirred = performance.now();
      const shows = glass.mode === "full";
      document.documentElement.classList.toggle("lens", shows);
      if (!shows || !list.length) return;
      fit();
      const auto = renderer.autoClear, k = full.w / frame.width;
      renderer.autoClear = false;
      renderer.copyFramebufferToTexture(full.tex);
      const [a, b, c] = full.steps;
      pass(down, full.tex, full.w, full.h, a); pass(down, a.texture, a.width, a.height, b); pass(down, b.texture, b.width, b.height, c);
      pass(up, c.texture, c.width * 2, c.height * 2, b); pass(up, b.texture, b.width * 2, b.height * 2, a);
      renderer.setRenderTarget(null);
      quad.material = pane;
      u.sharp.value = full.tex; u.soft.value = a.texture; u.res.value.set(full.w, full.h);
      const at = sun?.(where);
      at ? u.sun.value.set(at.x * full.w, at.y * full.h) : u.sun.value.set(full.w * 0.3, full.h * 1.6);
      u.tint.value.fromArray(glass.tint); u.clearness.value = glass.clear; u.day.value = glass.day ? 1 : 0;
      for (const p of list) {
        const z = p.w / (p.el.offsetWidth || p.w);
        u.s.value = k * Math.min(1.4, Math.max(0.6, z));
        u.mid.value.set((p.x - frame.left + p.w / 2) * k, full.h - (p.y - frame.top + p.h / 2) * k);
        u.halfSize.value.set(p.w / 2 * k, p.h / 2 * k);
        u.radius.value = p.r * k; u.level.value = p.level; u.alpha.value = p.alpha;
        renderer.render(scene, camera);
      }
      renderer.autoClear = auto;
    },
    dispose() { full.tex?.dispose(); full.steps.forEach((t) => t.dispose()); down.dispose(); up.dispose(); pane.dispose(); },
  };
}
