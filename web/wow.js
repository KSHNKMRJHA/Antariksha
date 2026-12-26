// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — "wow" layer (claude edition)
// Built on the live atlas through scene.studio(); nothing in scene.js is forked.
//
//  1. Volumetric Milky Way  – ray-marched RGBA volume (OpenSpace / NAOJ data,
//     MIT-licensed method re-implemented for WebGL2; physically front-to-back:
//     emission + dust extinction, so dust lanes silhouette the bulge edge-on).
//  2. Light-travel sphere   – a shell expanding from the Sun (or Earth) at the
//     speed of light, announcing each world it reaches.
//  3. Cosmic zoom journey   – one continuous story from Earth to the cosmic web
//     with a powers-of-ten ruler.
//  4. Nakshatra ring        – the 27 lunar mansions on the sidereal ecliptic.
//  5. Music of the spheres  – planets pluck notes as they cross nakshatra
//     boundaries during time-lapse (pitch from orbital period).
// ═══════════════════════════════════════════════════════════════════════════
import { pluck, audioReady, pentatonic, silence } from "./sonify.js";
import { DeepShaderMaterial } from "/ui/glass/depth.js";

const app = () => window.__antariksha;
const studio = () => app()?.scene?.studio?.();
const C_AU_PER_S = 299792.458 / 149597870.7;
const NAKSHATRAS = ["Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha", "Magha", "P. Phalguni", "U. Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula", "P. Ashadha", "U. Ashadha", "Shravana", "Dhanishtha", "Shatabhisha", "P. Bhadrapada", "U. Bhadrapada", "Revati"];
const AYANAMSA_J2000 = 23.853;
const PLANETS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"];
const PERIOD_DAYS = { mercury: 87.97, venus: 224.7, earth: 365.256, mars: 686.98, jupiter: 4332.6, saturn: 10759, uranus: 30687, neptune: 60190 };
const NAMES = { mercury: "Mercury", venus: "Venus", earth: "Earth", mars: "Mars", jupiter: "Jupiter", saturn: "Saturn", uranus: "Uranus", neptune: "Neptune", pluto: "Pluto", ceres: "Ceres", eris: "Eris", sedna: "Sedna" };

function fmtLight(seconds) {
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
  return `${Math.floor(seconds / 3600)} h ${Math.round((seconds % 3600) / 60)} min`;
}

export function createWow({ announce }) {
  const hud = document.createElement("div");
  hud.className = "studio-wow-hud";
  hud.setAttribute("role", "status");
  hud.setAttribute("aria-live", "polite");
  hud.hidden = true;
  document.body.append(hud);

  // ── 1. Volumetric Milky Way ───────────────────────────────────────────────
  const volume = { mesh: null, level: null, loading: false, enabled: false, wanted: "low", brightness: 1 };

  function volumeShader(THREE) {
    return new DeepShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
      uniforms: {
        vol: { value: null }, camLocal: { value: new THREE.Vector3() }, scaleKpc: { value: new THREE.Vector3(38.9, 4.86, 38.9) },
        stepKpc: { value: 0.05 }, emission: { value: 6.4 }, absorption: { value: 5.1 }, brightness: { value: 1 },
      },
      vertexShader: `out vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float; precision highp sampler3D;
        uniform sampler3D vol; uniform vec3 camLocal; uniform vec3 scaleKpc;
        uniform float stepKpc, emission, absorption, brightness;
        in vec3 vPos; out vec4 outColor;
        vec2 hitBox(vec3 o, vec3 d){ vec3 inv = 1.0 / d; vec3 t0 = (-0.5 - o) * inv, t1 = (0.5 - o) * inv;
          vec3 tn = min(t0, t1), tf = max(t0, t1); return vec2(max(max(tn.x, tn.y), tn.z), min(min(tf.x, tf.y), tf.z)); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 o = camLocal; vec3 d = normalize(vPos - camLocal);
          vec2 t = hitBox(o, d); t.x = max(t.x, 0.0);
          if (t.x >= t.y) discard;
          float L = t.y - t.x; float kpcPerUnit = length(d * scaleKpc);
          float n = clamp(L * kpcPerUnit / stepKpc, 12.0, 420.0); float dt = L / n; float ds = dt * kpcPerUnit;
          float tt = t.x + dt * hash(gl_FragCoord.xy);
          vec3 col = vec3(0.0); vec3 T = vec3(1.0);
          const vec3 DUST_TINT = vec3(0.3, 0.54, 0.85);   // OpenSpace's absorption tint
          for (int i = 0; i < 420; i++) {
            if (float(i) >= n) break;
            vec3 p = o + d * tt; tt += dt;
            vec2 q = p.xz * 2.0;
            if (dot(q, q) > 0.7) continue;                 // outside the disc: empty in the data
            vec4 s = texture(vol, vec3(p.x + 0.5, 0.5 - p.z, p.y + 0.5));
            s *= s;                                        // data is square-root encoded
            float dust = pow(clamp(s.a, 0.0, 1.0), 0.7);
            col += T * s.rgb * ds * emission;
            T *= exp(-DUST_TINT * dust * ds * absorption);
            if (max(T.r, max(T.g, T.b)) < 0.01) break;
          }
          float trans = dot(T, vec3(0.3333));
          // OpenSpace multipliers (250 emission / 200 absorption per box unit) expressed per kpc,
          // then a soft exposure curve and sRGB encoding (ShaderMaterial skips three's output pass).
          vec3 mapped = 1.0 - exp(-col * 1.8 * brightness);
          outColor = vec4(pow(mapped, vec3(1.0 / 1.9)), trans);
        }`,
    });
  }

  async function loadVolume(level) {
    const S = studio();
    if (!S || volume.loading) return;
    volume.loading = true;
    const { THREE } = S;
    const sizes = { low: "8 MB", medium: "64 MB", full: "512 MB" };
    announce(`Loading Milky Way volume (${level}, ${sizes[level]})…`);
    try {
      const r = await fetch(`/api/milkyway/volume?level=${level}`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
      const dims = (r.headers.get("X-Volume-Dims") || "").split(",").map(Number);
      const data = new Uint8Array(await r.arrayBuffer());
      const tex = new THREE.Data3DTexture(data, dims[0], dims[1], dims[2]);
      tex.format = THREE.RGBAFormat;
      tex.type = THREE.UnsignedByteType;
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.unpackAlignment = 1;
      tex.needsUpdate = true;
      if (!volume.mesh) {
        volume.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), volumeShader(THREE));
        volume.mesh.scale.set(38.9, 4.86, 38.9);       // 1.2e21 m x 0.15e21 m (OpenSpace asset)
        volume.mesh.position.set(8, 0, 0);              // galactic centre, 8 kpc from the Sun
        volume.mesh.rotation.y = 1.3159;                // 75.4°: OpenSpace's rotation reduced to the disc plane (bar at l≈+30°)
        volume.mesh.renderOrder = 20;
        volume.mesh.frustumCulled = false;
        volume.mesh.userData.studioVolume = true;
        S.scene.add(volume.mesh);
      } else {
        volume.mesh.material.uniforms.vol.value?.dispose();
      }
      volume.mesh.material.uniforms.vol.value = tex;
      volume.level = level;
      announce(`Volumetric Milky Way ready · ${dims.join("×")} voxels`);
    } catch (err) {
      announce(`Milky Way volume unavailable: ${err.message}`);
      volume.enabled = false;
    } finally {
      volume.loading = false;
    }
  }

  function volumeFrame() {
    const S = studio();
    if (!S) return;
    const show = volume.enabled && S.atlasMode === "universe" && S.universeCatalog === "milky-way";
    if (show && volume.level !== volume.wanted && !volume.loading) loadVolume(volume.wanted);
    if (volume.mesh) {
      volume.mesh.visible = show && Boolean(volume.mesh.material.uniforms.vol.value);
      if (volume.mesh.visible) {
        volume.mesh.updateMatrixWorld();
        volume.mesh.worldToLocal(volume.mesh.material.uniforms.camLocal.value.copy(S.camera.position));
        volume.mesh.material.uniforms.brightness.value = volume.brightness;
      }
    }
    // the flat 2D disc is replaced by the volume while it is shown
    const hideDisc = Boolean(volume.mesh?.visible);
    S.universeGroup?.children.forEach((c) => { if (c.userData.milkyWayDisk) c.material.opacity = hideDisc ? 0 : c.material.userData?.baseOpacity ?? c.material.opacity; });
  }

  // ── 2. Light-travel sphere ────────────────────────────────────────────────
  const light = { mesh: null, origin: "sun", speed: 600, startedAt: 0, radiusAu: 0, reached: new Set(), order: [], active: false, paused: false, pausedAt: 0 };

  function startLight(origin = light.origin, speed = light.speed) {
    const S = studio();
    if (!S) return;
    if (S.atlasMode !== "solar") app()?.setAtlasMode?.("solar", false);
    const { THREE } = S;
    if (!light.mesh) {
      light.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new DeepShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { color: { value: new THREE.Color(0xffe2a8) }, fade: { value: 1 } },
        vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `uniform vec3 color; uniform float fade; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); gl_FragColor = vec4(color * (0.04 + 1.25 * f) * fade, 1.0); }`,
      }));
      light.mesh.renderOrder = 15;
      S.worldGroup.add(light.mesh);
    }
    light.origin = origin;
    light.speed = speed;
    light.startedAt = performance.now();
    light.reached = new Set();
    light.order = [];
    light.active = true;
    light.paused = false;
    light.mesh.visible = true;
    // Built once; lightFrame only updates the text, so the buttons stay clickable while it runs.
    hud.className = "studio-wow-hud";
    hud.innerHTML = `<b data-l-title></b><span data-l-time></span><small data-l-order></small>
      <button type="button" data-wow-pause aria-label="Pause light sphere" title="Pause (Space)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg></button><button type="button" data-wow-stop aria-label="Stop light sphere">×</button>`;
    hud.hidden = false;
    announce(`Light leaves ${origin === "sun" ? "the Sun" : "Earth"} · ${speed === 1 ? "real speed" : `${speed}× light speed`}`);
  }

  function stopLight() {
    light.active = false;
    light.paused = false;
    if (light.mesh) light.mesh.visible = false;
    if (!journey.active) hud.hidden = true;
  }

  // Pause keeps the sphere where it is; resuming shifts the start so no light-time is skipped.
  function toggleLightPause() {
    if (!light.active) return;
    const now = performance.now();
    if (light.paused) { light.startedAt += now - light.pausedAt; light.paused = false; }
    else { light.pausedAt = now; light.paused = true; }
    const b = hud.querySelector("[data-wow-pause]");
    if (b) { b.innerHTML = light.paused ? `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6v12l10-6z" fill="currentColor"/></svg>` : `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>`; b.setAttribute("aria-label", light.paused ? "Resume light sphere" : "Pause light sphere"); }
    lightFrame(now);   // show the state at once, not on the next frame
  }

  const setText = (sel, text) => { const n = hud.querySelector(sel); if (n && n.textContent !== text) n.textContent = text; };
  function lightFrame(now) {
    if (!light.active) return;
    const S = studio();
    if (!S || S.atlasMode !== "solar") return stopLight();
    const seconds = (((light.paused ? light.pausedAt : now) - light.startedAt) / 1000) * light.speed;
    const r = seconds * C_AU_PER_S;
    const pos = app()?.getPositions?.() || new Map();
    const o = light.origin === "earth" ? pos.get("earth") : { x: 0, y: 0, z: 0 };
    if (!o) return;
    light.mesh.position.set(o.x, o.z, -o.y);
    light.mesh.scale.setScalar(Math.max(1e-4, r));
    light.mesh.material.uniforms.fade.value = r > 45 ? Math.max(0, 1 - (r - 45) / 10) : 1;
    let last = null;
    for (const [id, p] of pos) {
      if (!NAMES[id] || id === light.origin || light.reached.has(id)) continue;
      const d = Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z);
      if (d <= r) { light.reached.add(id); light.order.push([d, id]); light.order.sort((a, b) => a[0] - b[0]); last = `${NAMES[id]} after ${fmtLight(d / C_AU_PER_S)}`; }
    }
    if (last) announce(`Light reached ${last}`);
    if (!hud.querySelector("[data-l-time]")) return;  // the journey took the HUD over
    setText("[data-l-title]", light.origin === "sun" ? "Sunlight" : "Signal from Earth");
    setText("[data-l-time]", `${fmtLight(seconds)} · ${r.toFixed(r < 1 ? 3 : 1)} AU${light.paused ? " · paused" : ""}`);
    setText("[data-l-order]", light.order.map(([, id]) => NAMES[id]).join(", ") || "leaving…");
    if (r > 55) stopLight();
  }

  // ── 3. Cosmic zoom journey ────────────────────────────────────────────────
  const journey = { active: false, step: -1, timer: 0, gen: 0, loading: false, waiting: false };
  const STEPS = [
    { log: 4.1, title: "Home", text: "Earth · 12,742 km across", run: (S) => { app().setAtlasMode("solar", false); app().selectObject("earth"); } },
    { log: 5.6, title: "Earth & Moon", text: "The Moon orbits 384,400 km away · 1.3 light-seconds", run: (S) => orbitOut(S, "earth", 0.35) },
    { log: 8.4, title: "Inner Solar System", text: "Sunlight takes 8 min 20 s to reach us · 1 AU = 149.6 million km", run: (S) => frame(S, 0, 3.2, 0.9) },
    { log: 9.7, title: "The planets", text: "Neptune is 4.2 light-hours from the Sun", run: (S) => frame(S, 0, 72, 0.7) },
    { log: 11.3, title: "Kuiper belt and beyond", text: "Icy worlds to 50 AU; the Oort cloud reaches ~100,000 AU", run: (S) => frame(S, 0, 1300, 0.55) },
    { log: 17.4, title: "The Milky Way", text: "26,000 light-years to the galactic centre · 100–400 billion stars", run: () => toUniverse("milky-way", { pos: [-14, 26, 30], target: [8, 0, 0] }) },
    { log: 19.4, title: "Local Group", text: "Andromeda is 2.5 million light-years away", run: () => toUniverse("nearby-galaxies") },
    { log: 21.5, title: "Galaxy clusters", text: "Virgo cluster · 54 million light-years · ~1,500 galaxies", run: () => toUniverse("galaxy-clusters") },
    { log: 23.2, title: "The cosmic web", text: "Sloan Digital Sky Survey · galaxies out to billions of light-years", run: () => toUniverse("sloan-dss") },
  ];
  function orbitOut(S, id, dist) {
    const m = S.meshFor(id);
    if (!m) return;
    const c = m.getWorldPosition(new S.THREE.Vector3());
    S.flyTo(c.clone().add(new S.THREE.Vector3(dist * 0.6, dist * 0.45, dist)), c, 2600);
  }
  function frame(S, cx, dist, tilt) {
    const target = new S.THREE.Vector3(cx, 0, 0);
    S.setLimits(0.002, Math.max(1400, dist * 3));
    S.flyTo(new S.THREE.Vector3(dist * 0.15, dist * tilt, dist), target, 3200);
  }
  // Stable universe steps: switch catalog, WAIT until it is drawn (setUniverse resets the
  // camera when the data lands), then do the arrival flight. A generation token drops stale
  // steps when the user skips ahead faster than catalogs load.
  function waitForCatalog(catalog, gen, timeout = 45000) {
    const t0 = performance.now();
    return new Promise((resolve) => {
      const tick = () => {
        if (gen !== journey.gen) return resolve(false);
        const status = document.getElementById("dataStatus");
        const ready = app().getUniverseCatalog?.() === catalog && status && !status.classList.contains("loading");
        if (ready) return resolve(true);
        if (performance.now() - t0 > timeout) return resolve(false);
        setTimeout(tick, 120);
      };
      tick();
    });
  }
  async function toUniverse(catalog, view) {
    const gen = journey.gen;
    const sel = document.getElementById("universeDataset");
    if (app().getMode?.() !== "universe") {
      if (sel) sel.value = catalog;
      app().setAtlasMode("universe", false);
    } else if (app().getUniverseCatalog?.() !== catalog) {
      app().loadUniverse(catalog);
    }
    journey.loading = true;
    renderJourney();
    const ok = await waitForCatalog(catalog, gen);
    if (gen !== journey.gen) return;
    journey.loading = false;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const S = studio();
    if (S && ok) {
      const { THREE } = S;
      let pos, target;
      if (view) { pos = new THREE.Vector3(...view.pos); target = new THREE.Vector3(...view.target); }
      else { target = S.controls.target.clone(); pos = S.camera.position.clone(); }
      // arrive from closer in, then pull back: reads as "zooming out" to the next scale
      S.camera.position.copy(target.clone().add(pos.clone().sub(target).multiplyScalar(0.3)));
      S.controls.target.copy(target);
      S.controls.update();
      S.flyTo(pos, target, 3800);
    }
    renderJourney();
    if (journey.active && journey.waiting) { journey.waiting = false; schedule(); }
  }

  function renderJourney() {
    const s = STEPS[journey.step];
    const pct = ((s.log - 3) / (24 - 3)) * 100;
    hud.hidden = false;
    hud.className = "studio-wow-hud is-journey";
    hud.innerHTML = `<span class="studio-kicker">Zoom journey · ${journey.step + 1} / ${STEPS.length}${journey.loading ? ", loading" : ""}</span><b>${s.title}</b><span>${s.text}</span>
      <div class="studio-ruler" aria-hidden="true"><i style="left:${pct}%"></i>${[4, 8, 12, 16, 20, 24].map((k) => `<em style="left:${((k - 3) / 21) * 100}%">10<sup>${k}</sup> km</em>`).join("")}</div>
      <div class="studio-actions"><button type="button" class="studio-btn" data-journey="prev">‹</button><button type="button" class="studio-btn" data-journey="pause">${journey.timer ? `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>` : `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6v12l10-6z" fill="currentColor"/></svg>`}</button><button type="button" class="studio-btn" data-journey="next">›</button><button type="button" class="studio-btn" data-journey="stop">Back home</button></div>`;
  }
  function goStep(i) {
    journey.step = Math.max(0, Math.min(STEPS.length - 1, i));
    journey.gen++;
    journey.loading = false;
    const S = studio();
    try { STEPS[journey.step].run(S); } catch (err) { console.warn("[journey]", err); }
    renderJourney();
  }
  function schedule() {
    clearTimeout(journey.timer);
    // while a catalogue loads, hold the clock; toUniverse() restarts it once drawn
    if (journey.loading) { journey.waiting = true; journey.timer = 1; return; }
    journey.timer = setTimeout(() => {
      if (!journey.active) return;
      if (journey.step >= STEPS.length - 1) { journey.timer = 0; renderJourney(); return; }
      goStep(journey.step + 1);
      schedule();
    }, journey.step >= 5 ? 9000 : 6500);
  }
  function startJourney() {
    stopLight();
    journey.active = true;
    document.body.classList.add("studio-cinematic");
    goStep(0);
    schedule();
    announce("Zoom journey, from Earth to the cosmic web");
  }
  function stopJourney(home = true) {
    journey.active = false;
    document.body.classList.remove("studio-cinematic");
    clearTimeout(journey.timer);
    journey.timer = 0;
    journey.gen++;
    journey.loading = journey.waiting = false;
    hud.hidden = true;
    hud.className = "studio-wow-hud";
    if (home) { app()?.setAtlasMode?.("solar", true); setTimeout(() => app()?.selectObject?.("earth"), 600); }
  }
  // Pause/resume (button and Space). Playing at the last step starts again from Home.
  function toggleJourneyPause() {
    if (!journey.active) return;
    if (journey.timer) { clearTimeout(journey.timer); journey.timer = 0; journey.waiting = false; }
    else { if (journey.step >= STEPS.length - 1) goStep(0); schedule(); }
    renderJourney();
  }
  hud.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-wow-stop")) return stopLight();
    if (b.hasAttribute("data-wow-pause")) return toggleLightPause();
    const a = b.dataset.journey;
    if (a === "next") { goStep(journey.step + 1); schedule(); }
    if (a === "prev") { goStep(journey.step - 1); schedule(); }
    if (a === "pause") toggleJourneyPause();
    if (a === "stop") stopJourney(true);
  });

  // ── 4. Nakshatra ring ─────────────────────────────────────────────────────
  let ring = null;
  function buildRing(S) {
    const { THREE } = S;
    const g = new THREE.Group();
    g.userData.studioNakshatra = true;
    const R = 56;
    const lineMat = new THREE.LineBasicMaterial({ color: 0xffb45c, transparent: true, opacity: 0.55, depthWrite: false });
    const circle = [];
    for (let i = 0; i <= 270; i++) { const a = (i / 270) * Math.PI * 2; circle.push(new THREE.Vector3(Math.cos(a) * R, 0, -Math.sin(a) * R)); }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(circle), lineMat));
    const ticks = [];
    for (let k = 0; k < 27; k++) {
      const lam = ((k * 360) / 27 + AYANAMSA_J2000) * (Math.PI / 180);   // sidereal 0 = λ(J2000) 23.853°
      ticks.push(new THREE.Vector3(Math.cos(lam) * (R - 2.2), 0, -Math.sin(lam) * (R - 2.2)), new THREE.Vector3(Math.cos(lam) * (R + 2.2), 0, -Math.sin(lam) * (R + 2.2)));
      const mid = lam + Math.PI / 27;
      const c = document.createElement("canvas");
      c.width = 512; c.height = 96;
      const x = c.getContext("2d");
      x.font = "600 46px Bahnschrift, 'Segoe UI', sans-serif";
      x.textAlign = "center"; x.textBaseline = "middle";
      x.fillStyle = k === 0 ? "#ffd27a" : "rgba(255,196,120,0.92)";
      x.fillText(`${k + 1}·${NAKSHATRAS[k]}`, 256, 48);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9 }));
      sp.position.set(Math.cos(mid) * (R + 6), 0.6, -Math.sin(mid) * (R + 6));
      sp.scale.set(10.5, 1.97, 1);
      g.add(sp);
    }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), lineMat));
    return g;
  }
  function setNakshatraRing(on) {
    const S = studio();
    if (!S) return;
    if (on && !ring) { ring = buildRing(S); S.worldGroup.add(ring); }
    if (ring) ring.visible = on;
  }

  // ── 5. Music of the spheres ───────────────────────────────────────────────
  let music = false;
  const lastSlot = new Map();
  // windows that cover the map have sounds of their own, and no switch for this one
  const covered = () => Boolean(document.querySelector(":is(.studio-explorer, .studio-cosmos, .studio-guide).is-open"));
  window.addEventListener("antariksha:positions", () => {
    if (!music) return;
    const pos = app()?.getPositions?.();
    if (!pos) return;
    for (const id of PLANETS) {
      const p = pos.get(id);
      if (!p) continue;
      const lam = (((Math.atan2(p.y, p.x) * 180) / Math.PI - AYANAMSA_J2000) % 360 + 360) % 360;
      const slot = Math.floor(lam / (360 / 27));
      const prev = lastSlot.get(id);
      lastSlot.set(id, slot);
      if (prev === undefined || prev === slot || covered()) continue;
      // outer planets lower: pitch from orbital period (Kepler), folded to a pentatonic scale
      const semis = Math.round(-6 * Math.log2(PERIOD_DAYS[id] / 365.256)) + 12;
      pluck(pentatonic(semis), id === "earth" ? 0.26 : 0.2, Math.cos((lam * Math.PI) / 180) * 0.7, 2.2);
    }
  });
  function setMusic(on) {
    if (music === on) return;            // called for every setting that changes
    music = on;
    lastSlot.clear();
    if (on) audioReady(); else silence();
  }

  // ── frame hook ────────────────────────────────────────────────────────────
  let hooked = false;
  function hook() {
    const S = studio();
    if (!S || hooked) return Boolean(S);
    S.addFrameHook((now) => { volumeFrame(); lightFrame(now); if (ring) ring.visible = ring.userData.wanted !== false && S.atlasMode === "solar"; });
    hooked = true;
    return true;
  }

  return {
    hook,
    applyPrefs(p) {
      if (!hook()) return;
      volume.enabled = Boolean(p.mwVolume);
      volume.wanted = p.mwLevel || "low";
      volume.brightness = p.mwBrightness ?? 1;
      setNakshatraRing(Boolean(p.nakshatraRing));
      if (ring) ring.userData.wanted = Boolean(p.nakshatraRing);
      setMusic(Boolean(p.spheresMusic));
    },
    startLight, stopLight, toggleLight(origin, speed) { light.active ? stopLight() : startLight(origin, speed); },
    get lightActive() { return light.active; },
    toggleLightPause, get lightPlaying() { return light.active && !light.paused; },
    startJourney, stopJourney, get journeyActive() { return journey.active; },
    toggleJourneyPause, get journeyPlaying() { return journey.active && !!journey.timer; },
    volumeStatus: () => ({ enabled: volume.enabled, level: volume.level, loading: volume.loading, visible: Boolean(volume.mesh?.visible) }),
  };
}
