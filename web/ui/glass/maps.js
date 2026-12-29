// Maps of the Earth, measured by satellites and laid on the globe: rain, sea temperature, ice, dust and more,
// with a time slider, their colour key and the fires and lightning of the last hours as points of light.
import * as THREE from "three";
import { $, I, esc, frameWin, slider, toast } from "/ui/glass/shell.js";
import { DeepShaderMaterial } from "/ui/glass/depth.js";
import { fetchTo } from "/ui/glass/store.js";

const A = () => window.__antariksha, studio = () => A().scene.studio();
const STRENGTH = "antariksha.mapStrength";
const answer = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };   // an error must not be kept as the list
let list = null, now = "", times = [], at = 0, turn = 0, playing = false, strength = Number(localStorage.getItem(STRENGTH)) || 0.85;
let globe = null; const textures = new Map(), points = new Map();
export const catalogue = async () => (list ??= await answer("/api/feeds"));

export const readAloud = (key) => `<button class="btn press" data-read="${key}">${I("voice")}<span>Read aloud</span></button>`;
export const bindRead = (b) => b.querySelectorAll("[data-read]").forEach((n) => { n.onclick = () => window.__antarikshaVoice?.speakCard(n.dataset.read); });
/** A window that belongs beside the Earth opens on the left, below the search line, and leaves the globe free. */
export function beside(win) {
  if (win.dataset.beside || innerWidth <= 760) return; win.dataset.beside = "1"; const z = parseFloat(getComputedStyle(win).zoom) || 1;
  Object.assign(win.style, { left: 104 / z + "px", top: 76 / z + "px", maxHeight: innerHeight / z - 92 / z + "px" });
  if (roomy) return; roomy = true; const cam = studio().camera; let was = "";
  // the Earth moves into the middle of the free part of the screen, and back when the window is closed or made small
  const off = studio().addFrameHook(() => {
    const wins = [...document.querySelectorAll(".win[data-beside]:not(.out)")], near = innerWidth > 1000 && A().getMode() === "satellites" ? wins.map((w) => (w.classList.contains("gs-min") ? null : w.getBoundingClientRect())).filter((r) => r?.width && r.left < innerWidth * 0.3) : [];
    const card = document.getElementById("card")?.getBoundingClientRect(), left = Math.max(0, ...near.map((r) => r.right)), right = near.length && card?.width && card.left > left + 200 && card.left < innerWidth ? card.left : innerWidth;
    const shift = near.length ? Math.round((innerWidth - left - right) / 2) : 0, now = `${shift} ${innerWidth} ${innerHeight}`;
    if (now !== was) { was = now; if (shift) cam.setViewOffset(innerWidth, innerHeight, shift, 0, innerWidth, innerHeight); else cam.clearViewOffset(); }
    if (!wins.length) { roomy = false; off(); }
  });
}
let roomy = false;
const toEarth = () => { if (A().getMode() !== "satellites") A().setAtlasMode("satellites", true); };

// ── on the globe ──────────────────────────────────────────
/** The Earth is made a moment after its view opens. */
async function earth() { toEarth(); for (let i = 0; i < 80; i++) { const g = studio().earthGroup; if (g && A().getMode() === "satellites") return g; await new Promise((r) => setTimeout(r, 100)); } throw new Error("The Earth did not appear."); }
const texture = (id, time) => {
  const key = `${id}@${time}`;
  if (!textures.has(key)) {
    textures.set(key, new Promise((ok, no) => new THREE.TextureLoader().load(`/api/feeds/map?map=${id}&time=${encodeURIComponent(time)}`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; ok(t); }, undefined, () => { textures.delete(key); no(new Error("This map could not be fetched. Try another day.")); })));
    while (textures.size > 10) { const [old, t] = [...textures].find(([k]) => k !== key && k !== globe?.userData.key) || []; if (!old) break; textures.delete(old); t.then((x) => x.dispose(), () => {}); }
  }
  return textures.get(key);
};
async function lay(id, time) {
  const mine = ++turn, group = await earth(), map = await texture(id, time);
  if (mine !== turn) return false;
  if (!globe) {
    globe = new THREE.Mesh(new THREE.SphereGeometry(studio().earthRadius + 0.021, 128, 96), new DeepShaderMaterial({
      uniforms: { map: { value: null }, strength: { value: strength } }, transparent: true, depthWrite: false,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      // the colours stand for numbers, so night does not darken them
      fragmentShader: "uniform sampler2D map; uniform float strength; varying vec2 vUv; void main() { vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb, c.a * strength); }",
    }));
    globe.renderOrder = 7; globe.frustumCulled = false;
  }
  globe.material.uniforms.map.value = map; globe.userData.key = `${id}@${time}`; if (globe.parent !== group) group.add(globe);
  return true;
}
function lift() { turn++; now = ""; playing = false; globe?.removeFromParent(); }

const POINTS = {
  fires: { url: "/api/feeds/fires", size: "1.6 + 1.1 * log2(1.0 + aValue / 8.0)", colour: "mix(vec3(1.0, 0.36, 0.08), vec3(1.0, 0.86, 0.45), clamp(log2(1.0 + aValue) / 8.0, 0.0, 1.0))", light: "1.0 - 0.55 * clamp(aAge / 24.0, 0.0, 1.0)" },
  // the last minutes again and again, each flash at its own moment
  lightning: { url: "/api/feeds/lightning", size: "3.0 + 0.9 * log2(1.0 + aValue / 60.0)", colour: "vec3(0.72, 0.84, 1.0)", light: "0.16 + 0.84 * exp(-mod(uTime + aAge, 180.0) * 0.55)" },
};
const b64 = (s) => new Float32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
async function scatter(id) {
  const kind = POINTS[id], d = await (await fetch(kind.url)).json(); if (!d.count) throw new Error(d.error || "Nothing was seen in the last hours.");
  const group = await earth(), r = studio().earthRadius + 0.024, raw = b64(d.points), n = raw.length / 4, place = new Float32Array(n * 3), value = new Float32Array(n), age = new Float32Array(n), k = Math.PI / 180;
  for (let i = 0; i < n; i++) { const la = raw[i * 4] * k, lo = raw[i * 4 + 1] * k; place.set([r * Math.cos(la) * Math.cos(lo), r * Math.sin(la), -r * Math.cos(la) * Math.sin(lo)], i * 3); value[i] = raw[i * 4 + 2]; age[i] = raw[i * 4 + 3]; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(place, 3)); g.setAttribute("aValue", new THREE.BufferAttribute(value, 1)); g.setAttribute("aAge", new THREE.BufferAttribute(age, 1));
  const m = new DeepShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: Math.min(devicePixelRatio || 1, 2) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime, uScale; attribute float aValue, aAge; varying vec3 vC; varying float vL;
      void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = uScale * clamp((${kind.size}) * 5.0 / max(-p.z, 0.4), 1.2, 26.0); vC = ${kind.colour}; vL = ${kind.light}; }`,
    fragmentShader: "varying vec3 vC; varying float vL; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; gl_FragColor = vec4(vC, vL * (1.0 - d * d)); }",
  });
  const mesh = new THREE.Points(g, m); mesh.renderOrder = 8; mesh.frustumCulled = false; group.add(mesh);
  const start = performance.now(), off = id === "lightning" ? studio().addFrameHook(() => { m.uniforms.uTime.value = (performance.now() - start) / 1000 * 6; }) : null;
  points.get(id)?.off(); points.set(id, { count: d.count, newest: d.newest, off: () => { off?.(); mesh.removeFromParent(); g.dispose(); m.dispose(); } });
}
const clearPoints = (id) => { points.get(id)?.off(); points.delete(id); };

// ── the window ────────────────────────────────────────────
const when = (t) => new Date(t.length === 10 ? `${t}T12:00:00Z` : t).toLocaleString("en-GB", t.length === 10 ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
export async function maps(which) {
  toEarth();
  const b = frameWin("maps", "Maps of the Earth", '<p class="lead">Fetching the list…</p>', 430, "worlds"), box = b.closest(".win");
  beside(box); let c;
  try { c = await catalogue(); } catch { b.innerHTML = '<p class="lead">The Studio did not answer. Start it again.</p>'; return; }
  if (!b.isConnected) return;
  b.innerHTML = `<p class="lead">What satellites measured, on the globe. One map at a time; fires and lightning go with any of them.</p>
    <div class="rows"><button class="row tap" role="switch" data-p="fires"><span>Fires of the last day<small data-n>Every hot spot that two satellites saw</small></span><i class="switch"></i></button>
    <button class="row tap" role="switch" data-p="lightning"><span>Lightning over the Americas<small data-n>The last 3 minutes, six times as fast</small></span><i class="switch"></i></button></div>
    <div class="now" hidden><h3 data-name></h3><p class="lead" data-about></p><img class="legend" alt="Colour key" hidden>
      <div class="btns step"><button class="btn sq press" data-s="-1" aria-label="Earlier">${I("prev")}</button><button class="btn sq press" data-play aria-label="Play">${I("play")}</button><div class="slide" role="slider" tabindex="0" aria-label="Time of the map"></div><button class="btn sq press" data-s="1" aria-label="Later">${I("next")}</button></div>
      <p class="note" data-when aria-live="polite"></p>
      <div class="row"><span>How strong</span><div class="slide" data-strong role="slider" tabindex="0" aria-label="How strong the map is"></div></div>
      <div class="btns wrap"><button class="btn press" data-save>${I("get")}<span>Save the map</span></button><button class="btn press" data-read>${I("voice")}<span>Read aloud</span></button><button class="btn press" data-off>Take it off</button></div></div>
    <div class="list">${c.maps.map((m) => `<button class="li" data-m="${m.id}"><span>${esc(m.name)}<small>${esc(m.about)}</small></span></button>`).join("")}</div>`;
  const panel = $(".now", b), bar = $(".step .slide", b), note = $("[data-when]", b), play = $("[data-play]", b), strong = $("[data-strong]", b), here = () => b.isConnected && panel.isConnected;
  const face = () => {
    b.querySelectorAll("[data-m]").forEach((n) => n.setAttribute("aria-pressed", n.dataset.m === now));
    b.querySelectorAll("[data-p]").forEach((n) => { const p = points.get(n.dataset.p); n.setAttribute("aria-checked", Boolean(p)); if (p) $("[data-n]", n).textContent = `${p.count.toLocaleString("en-US")} ${n.dataset.p === "fires" ? "hot spots" : "flashes"}, the newest ${when(p.newest)}`; });
    panel.hidden = !now; const m = c.maps.find((x) => x.id === now); if (!m) return;
    $("[data-name]", b).textContent = m.name; $("[data-about]", b).textContent = m.about; $("[data-read]", b).dataset.read = `map/${m.id}`;
    const key = $(".legend", b); key.hidden = !m.legend; if (m.legend) key.src = `/api/feeds/legend?map=${m.id}`; strong.style.setProperty("--v", strength);
  };
  const go = async (n) => {
    at = Math.max(0, Math.min(times.length - 1, n)); bar.style.setProperty("--v", times.length > 1 ? at / (times.length - 1) : 1);
    const m = c.maps.find((x) => x.id === now), t = times[at]; if (!m || !t) return false; note.textContent = `${when(t)}. Fetching the map…`;
    try { const laid = await lay(m.id, t); if (laid && here()) note.textContent = `${when(t)}. Data: ${m.credit}.`; return laid; } catch (e) { if (here()) note.textContent = `${when(t)}. ${e.message}`; return playing; }
  };
  const choose = async (id) => {
    stop(); now = id; times = []; face(); note.textContent = "Fetching the list of days…"; panel.scrollIntoView({ block: "nearest" });
    let d; try { d = await (await fetch(`/api/feeds/times?map=${id}`)).json(); } catch { d = { times: [] }; }
    if (now !== id) return; times = d.times || []; if (!times.length) { note.textContent = d.error || "No list of days came. Check the internet connection."; return; }
    go(times.length - 1);
  };
  const stop = () => { playing = false; play.innerHTML = I("play"); };
  play.onclick = async () => {
    if (playing) return stop(); playing = true; play.innerHTML = I("pause"); if (at >= times.length - 1) at = -1;
    while (playing && here() && now) { const t0 = performance.now(), n = at + 1 >= times.length ? 0 : at + 1; if (times[n + 1]) texture(now, times[n + 1]).catch(() => {}); if (await go(n) === false) break; await new Promise((r) => setTimeout(r, Math.max(60, 450 - (performance.now() - t0)))); }
    if (here()) stop();
  };
  let wait; b.querySelectorAll("[data-s]").forEach((n) => { n.onclick = () => { stop(); go(at + Number(n.dataset.s)); }; });
  slider(bar, (f) => { stop(); at = Math.round(f * (times.length - 1)); bar.style.setProperty("--v", times.length > 1 ? at / (times.length - 1) : 1); if (times[at]) note.textContent = when(times[at]); clearTimeout(wait); wait = setTimeout(() => go(at), 260); });
  slider(strong, (f) => { strength = Math.max(0.15, f); strong.style.setProperty("--v", strength); if (globe) globe.material.uniforms.strength.value = strength; localStorage.setItem(STRENGTH, strength); });
  $("[data-off]", b).onclick = () => { lift(); face(); };
  $("[data-save]", b).onclick = (e) => fetchTo(`map:${now}@${times[at]}`, e.currentTarget);
  bindRead(b);
  b.querySelectorAll("[data-m]").forEach((n) => { n.onclick = () => (now === n.dataset.m ? (lift(), face()) : choose(n.dataset.m)); });
  b.querySelectorAll("[data-p]").forEach((n) => { n.onclick = async () => {
    const id = n.dataset.p; if (points.has(id)) { clearPoints(id); return face(); }
    $("[data-n]", n).textContent = "Fetching…"; n.disabled = true;
    try { await scatter(id); } catch (e) { toast(e.message); $("[data-n]", n).textContent = "Nothing came. Press to try again."; } n.disabled = false; if (here()) face();
  }; });
  const kept = globe?.parent ? now : ""; if (!kept) now = ""; face();
  if (kept) { bar.style.setProperty("--v", times.length > 1 ? at / (times.length - 1) : 1); note.textContent = times[at] ? when(times[at]) : ""; }
  if (which && which !== now) choose(which);
}
/** What lies on the globe stays when the window is closed; this takes everything away. */
export const clearMaps = () => { lift(); [...points.keys()].forEach(clearPoints); };
export const hasMaps = () => Boolean(globe?.parent || points.size);
