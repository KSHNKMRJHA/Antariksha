// The satellite dashboard, beside the Earth in 3D: every group of CelesTrak, how many of a group are in
// sunlight now, a flat map with day and night, a list to sort and search, and the numbers of the one you pick.
// All of it is read from the 3D view itself, so both always show the same moment and the same places.
import * as THREE from "three";
import { $, I, esc, frameWin, menu, pickOne, run } from "/ui/glass/shell.js";
import { fetchTo } from "/ui/glass/store.js";
import { beside } from "/ui/glass/maps.js";
import { canSee, feeds } from "/ui/glass/satellites.js";

const A = () => window.__antariksha, num = (n) => Math.round(n).toLocaleString("en-US"), KM = 6371;
const studio = () => A().scene.studio();
const SORTS = [["name", "Name"], ["high", "Highest first"], ["low", "Lowest first"], ["new", "Newest first"], ["light", "In sunlight first"], ["dark", "In shadow first"]];
const LIGHTS = [["", "All"], ["light", "In sunlight"], ["dark", "In shadow"]];
let sections = null, picked = null, sort = "name", only = "", paper = null;
const groupOf = (id) => sections?.flatMap((s) => s.groups).find((g) => g.id === id);

addEventListener("antariksha:select", (e) => { const d = e.detail || {}; if (d.satellite) picked = d.point?.id || null; });

/** Where each satellite is on the map, how high, and whether the Sun reaches it. */
const sun = new THREE.Vector3(), turned = new THREE.Quaternion();
function look() {
  const s = studio(), { records, at } = s.satellitePlaces(), group = s.earthGroup; if (!group || !at || at.length !== records.length * 3) return null;
  sun.copy(s.earthSun).applyQuaternion(group.getWorldQuaternion(turned).invert()).normalize();
  const n = records.length, R = s.earthRadius, out = { records, n, lat: new Float32Array(n), lon: new Float32Array(n), km: new Float32Array(n), lit: new Uint8Array(n), sunny: 0, sunLat: Math.asin(sun.y), sunLon: Math.atan2(-sun.z, sun.x) };
  for (let i = 0; i < n; i++) {
    const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2], r = Math.hypot(x, y, z), d = x * sun.x + y * sun.y + z * sun.z;
    out.lat[i] = Math.asin(y / r); out.lon[i] = Math.atan2(-z, x); out.km[i] = (r / R - 1) * KM;
    // the shadow of the Earth is a tube behind it, as in the 3D view
    out.sunny += out.lit[i] = d >= 0 || r * r - d * d > R * R ? 1 : 0;
  }
  return out;
}

const land = new Image(); land.src = "/data/openspace-0.22.1/sync/http/earth_textures/2/earth_bluemarble.jpg"; land.onload = () => { paper = null; };
function ground(w, h) {
  if (paper?.width === w && paper.height === h) return paper;
  paper = Object.assign(document.createElement("canvas"), { width: w, height: h }); const c = paper.getContext("2d");
  c.fillStyle = "#10202f"; c.fillRect(0, 0, w, h); if (land.complete && land.naturalWidth) { c.globalAlpha = 0.8; c.drawImage(land, 0, 0, w, h); c.globalAlpha = 1; }
  c.strokeStyle = "rgba(255,255,255,.1)"; c.lineWidth = 1; for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(0, h * i / 6); c.lineTo(w, h * i / 6); c.moveTo(w * i / 6, 0); c.lineTo(w * i / 6, h); c.stroke(); }
  return paper;
}
function drawMap(cv, v) {
  const w = cv.width, h = cv.height, c = cv.getContext("2d"), X = (lo) => (lo / (2 * Math.PI) + 0.5) * w, Y = (la) => (0.5 - la / Math.PI) * h;
  c.drawImage(ground(w, h), 0, 0);
  // night: everywhere the Sun is below the horizon
  c.beginPath(); const t = Math.abs(v.sunLat) < 1e-3 ? 1e-3 : v.sunLat, pole = t > 0 ? h : 0; c.moveTo(0, pole);
  for (let x = 0; x <= w; x += 4) c.lineTo(x, Y(Math.atan(-Math.cos((x / w - 0.5) * 2 * Math.PI - v.sunLon) / Math.tan(t))));
  c.lineTo(w, pole); c.closePath(); c.fillStyle = "rgba(2,5,16,.62)"; c.fill();
  c.beginPath(); c.arc(X(v.sunLon), Y(v.sunLat), w / 110, 0, 7); c.fillStyle = "#ffd257"; c.fill(); c.strokeStyle = "rgba(255,210,87,.4)"; c.lineWidth = w / 130; c.stroke();
  const r = v.n > 4000 ? w / 900 : v.n > 600 ? w / 520 : v.n > 80 ? w / 320 : w / 220;
  for (const lit of [0, 1]) { c.fillStyle = lit ? "#ffe9ae" : "#7f9fe0"; c.beginPath(); for (let i = 0; i < v.n; i++) if (v.lit[i] === lit) { const x = X(v.lon[i]), y = Y(v.lat[i]); c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); } c.fill(); }
  const i = picked ? v.records.findIndex((s) => s.id === picked) : -1;
  if (i >= 0) { const x = X(v.lon[i]), y = Y(v.lat[i]); c.strokeStyle = "#fff"; c.lineWidth = w / 420; c.beginPath(); c.arc(x, y, w / 75, 0, 7); c.stroke(); }
}

const place = (la, lo) => `${Math.abs(la).toFixed(1)}° ${la < 0 ? "S" : "N"}, ${Math.abs(lo).toFixed(1)}° ${lo < 0 ? "W" : "E"}`;
export async function dashboard(gid) {
  if (A().getMode() !== "satellites") A().setAtlasMode("satellites", true);
  const b = frameWin("dashboard", "Satellite dashboard", '<p class="lead">Fetching the groups…</p>', 520, "sky"), box = b.closest(".win"); box.classList.add("dash"); beside(box);
  try { sections = (await (await fetch("/api/feeds/groups")).json()).sections; if (!sections) throw 0; } catch { b.innerHTML = '<p class="lead">The Studio did not answer. Start it again.</p>'; return; }
  if (!b.isConnected) return;
  b.innerHTML = `<div class="btns step"><button class="btn sq press" data-s="-1" aria-label="The group before">${I("prev")}</button><button class="btn press" data-group aria-haspopup="menu"><span></span>${I("down")}</button><button class="btn sq press" data-s="1" aria-label="The next group">${I("next")}</button><button class="btn sq press" data-more aria-label="More for this group" data-tip="More">${I("more")}</button></div>
    <p class="lead" data-about></p>
    <div class="btns wrap" data-left hidden><span class="lead"></span><button class="btn press" data-all>Show all</button></div>
    <div class="tiles"><div><b data-n>–</b><small>Satellites</small></div><button data-only="light" aria-pressed="false"><b data-sunny>–</b><small>In sunlight</small></button><button data-only="dark" aria-pressed="false"><b data-dark>–</b><small>In Earth's shadow</small></button><div><b data-high>–</b><small>km, their usual height</small></div></div>
    <canvas class="flat" width="960" height="480" aria-label="Map of the Earth with day, night and the satellites of this group"></canvas>
    <div class="one" hidden></div>
    <div class="btns wrap"><input class="field" placeholder="Name or number in this group" aria-label="Search in this group"><button class="sel" data-sort></button><button class="sel" data-light></button></div>
    <div class="scroll"><table class="rise sats"><thead><tr><th>Name</th><th>Height</th><th>Speed</th><th>Now</th></tr></thead><tbody></tbody></table></div>`;
  const cv = $("canvas", b), body = $("tbody", b), one = $(".one", b), find = $(".field", b), text = (sel, t) => { const n = $(sel, b); if (n.textContent !== t) n.textContent = t; };
  let shown = 60, seen = null, listed = 0, wait;
  const here = () => b.isConnected && cv.isConnected, group = () => A().getSatelliteGroup() || "active";

  function face() {
    const g = groupOf(group()); $("[data-group] span", b).textContent = g?.name || "All that work"; text("[data-about]", g?.about || "");
    const f = A().getSatelliteFilter(), on = Object.values(f).some(Boolean); $("[data-left]", b).hidden = !on; if (on) text("[data-left] span", `Your filter leaves ${num((A().getRecords() || []).length)} of ${num(A().getSatelliteTotal())}.`); if (find !== document.activeElement) find.value = f.q || "";
    $("[data-sort]", b).innerHTML = `${esc(SORTS.find((s) => s[0] === sort)[1])}${I("down")}`; $("[data-light]", b).innerHTML = `${esc(LIGHTS.find((s) => s[0] === only)[1])}${I("down")}`; $("[data-light]", b).classList.toggle("on", Boolean(only));
    b.querySelectorAll("[data-only]").forEach((n) => n.setAttribute("aria-pressed", n.dataset.only === only));
  }
  async function choose(id) {
    picked = null; shown = 60; find.value = ""; body.innerHTML = '<tr><td colspan="4">Reading the list…</td></tr>'; seen = null;
    A().setSatelliteGroup(id === "active" ? "" : id); face();
    // a list older than a day is fetched again, behind the scenes
    try { const d = await (await fetch("/api/feeds/groups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) })).json(); if (d.changed && here() && group() === id) A().setSatelliteGroup(id); } catch { /* the list that came with the Studio stays */ }
  }
  function table(v) {
    const dir = { name: (i, j) => v.records[i].name.localeCompare(v.records[j].name), high: (i, j) => v.km[j] - v.km[i], low: (i, j) => v.km[i] - v.km[j], new: (i, j) => (v.records[j].launched || "").localeCompare(v.records[i].launched || ""), light: (i, j) => v.lit[j] - v.lit[i], dark: (i, j) => v.lit[i] - v.lit[j] }[sort];
    const all = []; for (let i = 0; i < v.n; i++) if (!only || Boolean(v.lit[i]) === (only === "light")) all.push(i); all.sort(dir);
    body.innerHTML = all.slice(0, shown).map((i) => { const s = v.records[i]; return `<tr data-id="${esc(s.id)}" tabindex="0" aria-selected="${s.id === picked}"><th>${esc(s.name)}<small>${esc(s.owner || "")}</small></th><td>${num(v.km[i])} km</td><td>${Number(s.speedKmS).toFixed(1)} km/s</td><td class="${v.lit[i] ? "lit" : "dim"}">${v.lit[i] ? "Sunlight" : "Shadow"}</td></tr>`; }).join("") + (all.length > shown ? `<tr><td colspan="4"><button class="btn press" data-next>Show ${num(Math.min(200, all.length - shown))} more of ${num(all.length)}</button></td></tr>` : all.length ? "" : '<tr><td colspan="4">None right now.</td></tr>');
    listed = performance.now();
  }
  let oneOf = null;
  function single(v) {
    const i = picked ? v.records.findIndex((s) => s.id === picked) : -1; one.hidden = i < 0; if (i < 0) { oneOf = null; return; } const s = v.records[i];
    if (oneOf !== s.id) {
      oneOf = s.id;
      one.innerHTML = `<h3>${esc(s.name)}</h3><dl class="facts"><div><dt>Over</dt><dd data-w="over"></dd></div><div><dt>Height</dt><dd data-w="high"></dd></div><div><dt>Now</dt><dd data-w="lit"></dd></div><div><dt>Once around</dt><dd>${s.periodMinutes >= 120 ? `${(s.periodMinutes / 60).toFixed(1)} h` : `${Number(s.periodMinutes).toFixed(1)} min`}</dd></div><div><dt>Tilt of the orbit</dt><dd>${Number(s.inclinationDeg).toFixed(1)}°</dd></div><div><dt>Lowest, highest</dt><dd>${num(s.perigeeKm)}, ${num(s.apogeeKm)} km</dd></div>${s.launched ? `<div><dt>Launched</dt><dd>${esc(new Date(s.launched + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }))}</dd></div>` : ""}<div><dt>Orbit measured</dt><dd>${num(s.ageHours)} h ago</dd></div></dl>
        <div class="btns wrap"><button class="btn main press" data-fly>${I("go")}Show in 3D</button>${canSee(s.id) ? `<button class="btn press" data-sees>${I("cam")}See what it sees</button>` : ""}<button class="btn press" data-radio>${I("voice")}Its radio</button><button class="btn press" data-orbit>${I("get")}<span>Save its orbit</span></button></div>`;
      $("[data-fly]", one).onclick = () => A().selectSatellite(s.id); $("[data-sees]", one)?.addEventListener("click", () => feeds(canSee(s.id)));
      $("[data-radio]", one).onclick = () => run(`live:radio-${s.id}`); $("[data-orbit]", one).onclick = (e) => fetchTo(`orbit:${s.id}`, e.currentTarget);
    }
    const put = (k, t) => { const n = $(`[data-w=${k}]`, one); if (n.textContent !== t) n.textContent = t; };
    put("over", place(v.lat[i] * 180 / Math.PI, v.lon[i] * 180 / Math.PI)); put("high", `${num(v.km[i])} km`); put("lit", v.lit[i] ? "In sunlight" : "In Earth's shadow");
  }
  function beat() {
    if (!here()) return clearInterval(clock); if (document.hidden || A().getMode() !== "satellites" || !cv.offsetParent) return;
    const v = look(); if (!v) return; const fresh = !seen || seen.records !== v.records; seen = v;
    text("[data-n]", num(v.n)); text("[data-sunny]", num(v.sunny)); text("[data-dark]", num(v.n - v.sunny)); text("[data-high]", v.n ? num(Float32Array.from(v.km).sort()[v.n >> 1]) : "–");
    drawMap(cv, v); single(v);
    if (fresh) face();
    // the list keeps its order while someone reads it; the numbers are renewed every few seconds
    if (fresh || (performance.now() - listed > 5000 && !$(".scroll", b).matches(":hover") && !body.contains(document.activeElement))) table(v);
  }
  const again = () => { if (seen) table(seen); face(); };
  const clock = setInterval(beat, 500);

  const flat = () => sections.flatMap((s) => s.groups);
  $("[data-group]", b).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(sections.flatMap((s) => [["=", s.title], ...s.groups.map((g) => ["", g.count === null ? g.name : `${g.name}  ${num(g.count)}`, () => choose(g.id), "", g.id])]), r.left, r.bottom + 6, { checked: group() }); };
  b.querySelectorAll("[data-s]").forEach((n) => { n.onclick = () => { const l = flat(), i = l.findIndex((g) => g.id === group()); choose(l[(i + Number(n.dataset.s) + l.length) % l.length].id); }; });
  $("[data-more]", b).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(), g = groupOf(group()); menu([["get", "Save the orbits of this group, CSV", () => fetchTo(`group:${g.id}`)], ["voice", "Read aloud", () => window.__antarikshaVoice?.speakCard("satellites/dashboard")], ["list", "Choose by country or purpose", () => run("act:satfilter")], ["worlds", "Maps of the Earth", () => run("win:maps")]], r.right, r.bottom + 6, { title: g.name }); };
  $("[data-all]", b).onclick = () => { find.value = ""; A().setSatelliteFilter({ country: "", use: "", orbit: "", user: "", since: "", q: "" }); };
  $("[data-sort]", b).onclick = (e) => pickOne(e.currentTarget, SORTS, sort, (v) => { sort = v; shown = 60; again(); });
  const light = (v) => { only = v; shown = 60; again(); };
  $("[data-light]", b).onclick = (e) => pickOne(e.currentTarget, LIGHTS, only, light);
  b.querySelectorAll("[data-only]").forEach((n) => { n.onclick = () => light(only === n.dataset.only ? "" : n.dataset.only); });
  find.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { shown = 60; document.getElementById("searchInput").value = find.value; A().setSatelliteFilter({ q: find.value }); }, 200); };
  const pick = (id) => { picked = id; oneOf = null; if (seen) { single(seen); again(); } A().selectSatellite(id); };
  body.onclick = (e) => { if (e.target.closest("[data-next]")) { shown += 200; return again(); } const r = e.target.closest("tr[data-id]"); if (r) { pick(r.dataset.id); one.scrollIntoView({ block: "nearest" }); } };
  body.onkeydown = (e) => { const r = e.target.closest("tr[data-id]"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pick(r.dataset.id); } };
  cv.onclick = (e) => {
    if (!seen) return; const r = cv.getBoundingClientRect(), lo = ((e.clientX - r.left) / r.width - 0.5) * 2 * Math.PI, la = (0.5 - (e.clientY - r.top) / r.height) * Math.PI; let best = -1, near = 0.09;
    for (let i = 0; i < seen.n; i++) { const d = Math.hypot(seen.lat[i] - la, seen.lon[i] - lo); if (d < near) { near = d; best = i; } } if (best >= 0) pick(seen.records[best].id);
  };
  face(); if (gid && gid !== group()) choose(gid); else beat();
}
