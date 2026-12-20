// ═══════════════════════════════════════════════════════════════════════════
// Cosmic History — companion shapes for the live star layer (2026-12-19)
//
// The live point cloud is normally the comoving cosmic web. In chapters whose
// video tells a nearer story (the Milky Way, the Sun's birth, Earth, Andromeda,
// the black hole) the same points re-form into a shape that tells that story too,
// so the live layer and the video never show two different subjects at once:
//   disc  — a barred two-armed spiral (Milky Way)
//   pair  — two spirals falling together and merging (Milky Way + Andromeda)
//   ring  — a flat Keplerian disc with gaps (protoplanetary disc, accretion disc)
//   sky   — a sparse, distant star sphere (backdrop for Earth and the red giant)
// Shapes sit a little left of centre, like the subject in the rendered videos.
// Round 3 (from Kishan's screenshots): a shape drawn over the video's own subject
// never lines up with the video's camera, so it reads as a second, wrong copy.
// Where the video shows the subject (Milky Way, Sun's birth, Andromeda, the black
// hole) the live layer is now only a distant sky that gives depth; the web and
// shapes are kept for chapters without a video subject to compete with.
// ═══════════════════════════════════════════════════════════════════════════

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

function spiral(out, i, scale) {
  if (Math.random() < 0.16) {                       // bulge and bar
    const bar = Math.random() < 0.5;
    const x = gauss() * (bar ? 0.16 : 0.07), z = gauss() * (bar ? 0.05 : 0.07), y = gauss() * 0.04;
    const a = 0.45, c = Math.cos(a), s = Math.sin(a);
    out.set([(c * x - s * z) * scale, y * scale, (s * x + c * z) * scale], i * 3);
    return;
  }
  const r = Math.min(1.25, 0.12 + -Math.log(1 - Math.random() * 0.97) * 0.32);
  const arm = Math.random() < 0.8 ? (Math.random() < 0.5 ? 0 : Math.PI) : Math.random() * Math.PI * 2;
  const th = arm + Math.log(r / 0.12) / Math.tan(0.28) + gauss() * 0.22 * (0.5 + r);
  const h = gauss() * (0.012 + 0.02 * r);
  out.set([Math.cos(th) * r * scale, h * scale, Math.sin(th) * r * scale], i * 3);
}

/** Adds the four companion shapes to the point geometry. */
export function addCompanionAttributes(THREE, geo, N) {
  const disc = new Float32Array(N * 3), pair = new Float32Array(N * 3), ring = new Float32Array(N * 3), sky = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    spiral(disc, i, 1.15);
    spiral(pair, i, 1.0);
    // ring: inner edge 0.14, gaps like a young planetary system
    let r;
    do { r = 0.14 + Math.random() * 1.15; } while ((Math.abs(r - 0.55) < 0.05 || Math.abs(r - 0.92) < 0.04) && Math.random() < 0.85);
    const th = Math.random() * Math.PI * 2;
    ring.set([Math.cos(th) * r, gauss() * 0.01 * (0.4 + r), Math.sin(th) * r], i * 3);
    // sky: a sphere far behind the subject
    const u = Math.random() * 2 - 1, ph = Math.random() * Math.PI * 2, R = 4.5 + Math.random() * 1.2, q = Math.sqrt(1 - u * u);
    sky.set([q * Math.cos(ph) * R, u * R, q * Math.sin(ph) * R], i * 3);
  }
  geo.setAttribute("aDisc", new THREE.BufferAttribute(disc, 3));
  geo.setAttribute("aPair", new THREE.BufferAttribute(pair, 3));
  geo.setAttribute("aRing", new THREE.BufferAttribute(ring, 3));
  geo.setAttribute("aSky", new THREE.BufferAttribute(sky, 3));
}

export const companionUniforms = () => ({ uShape: { value: [0, 0, 0, 0] }, uMerge: { value: 0 }, uSpin: { value: 0 }, uShift: { value: 0 } });

// GLSL pieces spliced into the star layer's vertex shader
export const COMPANION_HEAD = `
attribute vec3 aDisc, aPair, aRing, aSky;
uniform vec4 uShape; uniform float uMerge, uSpin, uShift;
vec3 cSpin(vec3 q, float a){ float c = cos(a), s = sin(a); return vec3(c*q.x + s*q.z, q.y, -s*q.x + c*q.z); }
float cW(){ return clamp(uShape.x + uShape.y + uShape.z + uShape.w, 0.0, 1.0); }
vec3 cPos(){
  float rD = length(aDisc.xz), rP = length(aPair.xz), rR = length(aRing.xz);
  vec3 disc = cSpin(aDisc, uSpin * 0.5 / (0.25 + rD));
  disc = vec3(disc.x, disc.y * 0.92 - disc.z * 0.39, disc.y * 0.39 + disc.z * 0.92);   // tipped toward the camera, as in the video
  vec3 ring = cSpin(aRing, uSpin * 0.9 / pow(rR + 0.06, 1.5));
  vec3 la = cSpin(aPair, uSpin * 0.45 / (0.2 + rP));
  float side = step(0.5, fract(aRing.x * 91.7 + aRing.z * 37.3));
  vec3 lb = vec3(la.x, la.y * 0.5 - la.z * 0.866, la.y * 0.866 + la.z * 0.5);       // Andromeda tilted 60°
  vec3 cA = mix(vec3(-0.7, -0.05, 0.1), vec3(-0.03, 0.0, 0.0), uMerge);
  vec3 cB = mix(vec3(1.0, 0.45, -0.6), vec3(0.03, 0.0, 0.0), uMerge);
  float tail = uMerge * (1.0 - uMerge) * 4.0 * smoothstep(0.5, 1.0, rP);              // tidal tails mid-merger
  vec3 pair = mix(cA + la * 0.7 + vec3(-tail * 0.5, tail * 0.2, 0.0), cB + lb * 0.85 + vec3(tail * 0.5, -tail * 0.2, 0.0), side);
  pair = mix(pair, pair * mix(1.0, 0.45, smoothstep(0.75, 1.0, uMerge)), smoothstep(0.75, 1.0, uMerge));  // relaxes into one elliptical
  float s = max(uShape.x + uShape.y + uShape.z + uShape.w, 1e-4);
  return (disc * uShape.x + pair * uShape.y + ring * uShape.z + aSky * uShape.w) / s + vec3(uShift, 0.0, 0.0);
}
vec3 cCol(float rnd){
  float rD = length(aDisc.xz), rR = length(aRing.xz);
  vec3 disc = mix(vec3(1.0, 0.84, 0.6), vec3(0.62, 0.76, 1.0), smoothstep(0.08, 0.45, rD));
  vec3 ring = mix(vec3(1.0, 0.92, 0.75), vec3(1.0, 0.45, 0.18), smoothstep(0.15, 1.2, rR));
  vec3 sky = mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.85, 1.0), rnd);
  float s = max(uShape.x + uShape.y + uShape.z + uShape.w, 1e-4);
  return (disc * (uShape.x + uShape.y) + ring * uShape.z + sky * uShape.w) / s;
}
float cAlpha(float rnd){
  float s = max(uShape.x + uShape.y + uShape.z + uShape.w, 1e-4);
  return ((uShape.x + uShape.y + uShape.z) * (0.18 + 0.4 * rnd) + uShape.w * step(0.93, rnd) * 0.7) / s;
}`;

// what each chapter's live layer shows; p = progress through the chapter (0..1)
const TARGETS = {
  "cosmic-dawn": () => ({ sky: 1, spin: 0 }),
  reionization: () => ({ sky: 1, spin: 0 }),
  quasars: () => ({ sky: 1, spin: 0 }),
  "cosmic-noon": () => ({ sky: 1, spin: 0 }),
  "milky-way-disc": () => ({ sky: 1, spin: 0 }),
  "dark-energy": () => ({ sky: 1, spin: 0 }),
  "sun-earth": () => ({ sky: 1, spin: 0 }),
  life: () => ({ sky: 1, spin: 0 }),
  today: () => ({ sky: 1, spin: 0 }),
  milkomeda: () => ({ sky: 1, spin: 0 }),
  "red-giant": () => ({ sky: 1, spin: 0 }),
  alone: () => ({ sky: 1, spin: 0 }),
  "last-stars": () => ({ sky: 1, spin: 0 }),
  "black-hole-era": () => ({ sky: 1, spin: 0 }),
  "heat-death": (p) => ({ sky: 1 - sm(0.1, 0.7, p), spin: 0 }),
};

/** Target state for chapter `id` at `local` seconds into a chapter of `dur` seconds. */
export function companionTarget(id, local, dur) {
  const f = TARGETS[id];
  const t = f ? f(dur > 0 ? Math.min(1, Math.max(0, local / dur)) : 0) : {};
  const shape = [t.disc || 0, t.pair || 0, t.ring || 0, t.sky || 0];
  return { shape, merge: t.merge ?? 0, spin: t.spin ?? 0, shift: shape.some((x) => x > 0) ? -0.2 : 0 };
}

/** Eases the uniforms toward the target; `snap` jumps straight there (after a seek). */
export function stepCompanion(u, target, dt, snap) {
  const k = snap ? 1 : 1 - Math.exp(-dt / 0.9);
  const s = u.uShape.value;
  for (let j = 0; j < 4; j++) s[j] += (target.shape[j] - s[j]) * k;
  u.uMerge.value += (target.merge - u.uMerge.value) * (snap ? 1 : 1 - Math.exp(-dt / 0.4));
  u.uShift.value += (target.shift - u.uShift.value) * k;
  u._spinRate = (u._spinRate ?? 0) + (target.spin - (u._spinRate ?? 0)) * k;
  u.uSpin.value += u._spinRate * dt;
}
