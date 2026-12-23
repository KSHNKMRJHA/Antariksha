// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Spacecraft missions (claude edition)
//
// Trajectories from real SPICE kernels / JPL Horizons tables (downloaded with
// tools/fetch_missions.py), drawn in the Solar System view in true AU. Each
// mission shows its full path, a bright "flown so far" segment up to the
// atlas date, a marker where the spacecraft is at that date, and key-date
// chips that jump the clock to flybys.
// ═══════════════════════════════════════════════════════════════════════════
import { createCloseup } from "./closeup.js";

const app = () => window.__antariksha;
const studio = () => app()?.scene?.studio?.();
const J2000_UNIX = 946727935.816;            // 2000-01-01T11:58:55.816 UTC (TDB epoch J2000, ±1 s)
const etOf = (date) => date.getTime() / 1000 - J2000_UNIX;
const dateOf = (et) => new Date((et + J2000_UNIX) * 1000);
// Earth-centred missions (Apollo, Artemis) ride along with Earth. The globe is drawn ~17x larger
// than the Moon's real distance, so the cislunar view is magnified x33 (craft and Moon alike).
const CISLUNAR = 33;

// Milestones: date, label, body to frame (atlas id) — public mission timelines.
// A date may carry a time of day; without one the clock goes to noon UTC.
const KEY_DATES = {
  mangalyaan: [["2013-11-05", "Launch", "earth"], ["2013-12-01", "Leaves Earth", "earth"], ["2014-09-24", "Mars orbit", "mars"]],
  chandrayaan2: [["2019-07-22", "Launch", "earth"], ["2019-08-20", "Lunar orbit", "earth"], ["2019-09-06", "Vikram landing attempt", "earth"]],
  chandrayaan3: [["2023-07-14", "Launch", "earth"], ["2023-08-05T15:00:00Z", "Lunar orbit", "earth"], ["2023-08-23", "Vikram lands", "earth"]],
  aditya: [["2023-09-02", "Launch", "earth"], ["2024-01-06", "Reaches L1", "earth"]],
  hayabusa2: [["2014-12-03", "Launch", "earth"], ["2018-06-27", "Arrives at Ryugu", "sun"], ["2019-02-22", "First sample", "sun"], ["2020-12-05", "Sample returns", "earth"], ["2026-07-05", "Torifune flyby", "sun"]],
  akatsuki: [["2010-05-21", "Launch", "earth"], ["2010-12-07", "Misses Venus orbit", "venus"], ["2015-12-07", "Venus orbit", "venus"]],
  slim: [["2023-09-07", "Launch", "earth"], ["2023-12-25", "Lunar orbit", "earth"], ["2024-01-19", "Lands on the Moon", "earth"]],
  danuri: [["2022-08-05", "Launch", "earth"], ["2022-12-27", "Lunar orbit", "earth"]],
  hope: [["2020-07-20", "Launch", "earth"], ["2021-02-09T16:00:00Z", "Mars orbit", "mars"]],
  tianwen1: [["2020-07-23T12:05:00Z", "Launch", "earth"], ["2021-02-10T10:00:00Z", "Arrives at Mars", "mars"]],
  hera: [["2024-10-07T17:00:00Z", "Launch", "earth"], ["2025-03-12", "Mars flyby", "mars"], ["2026-11-04", "Arrives at Didymos", "sun"]],
  didymos: [["2022-09-26T23:14:00Z", "DART hits Dimorphos", "sun"]],
  voyager1: [["1977-09-05", "Launch", "earth"], ["1979-03-05", "Jupiter flyby", "jupiter"], ["1980-11-12", "Saturn & Titan", "saturn"], ["1990-02-14", "Pale Blue Dot", "earth"], ["2012-08-25", "Interstellar space", "sun"]],
  voyager2: [["1977-08-20", "Launch", "earth"], ["1979-07-09", "Jupiter", "jupiter"], ["1981-08-25", "Saturn", "saturn"], ["1986-01-24", "Uranus", "uranus"], ["1989-08-25", "Neptune", "neptune"], ["2018-11-05", "Interstellar space", "sun"]],
  pioneer10: [["1972-03-03", "Launch", "earth"], ["1973-12-04", "Jupiter", "jupiter"]],
  pioneer11: [["1973-04-06", "Launch", "earth"], ["1974-12-03", "Jupiter", "jupiter"], ["1979-09-01", "Saturn", "saturn"]],
  newhorizons: [["2006-01-19", "Launch", "earth"], ["2007-02-28", "Jupiter gravity assist", "jupiter"], ["2015-07-14", "Pluto flyby", "pluto"], ["2019-01-01", "Arrokoth", "sun"]],
  juno: [["2011-08-05", "Launch", "earth"], ["2013-10-09", "Earth flyby", "earth"], ["2016-07-05", "Jupiter orbit insertion", "jupiter"]],
  dawn: [["2007-09-27T14:00:00Z", "Launch", "earth"], ["2009-02-18", "Mars flyby", "mars"], ["2011-07-16", "Vesta orbit", "vesta"], ["2015-03-06", "Ceres orbit", "ceres"]],
  rosetta: [["2004-03-02", "Launch", "earth"], ["2014-08-06", "Arrives at 67P", "sun"], ["2014-11-12", "Philae lands", "sun"], ["2016-09-30", "Grand finale", "sun"]],
  messenger: [["2004-08-03", "Launch", "earth"], ["2008-01-14", "Mercury flyby 1", "mercury"], ["2011-03-18", "Mercury orbit", "mercury"], ["2015-04-30", "Impact", "mercury"]],
  osirisrex: [["2016-09-08T23:30:00Z", "Launch", "earth"], ["2018-12-03", "Arrives at Bennu", "sun"], ["2020-10-20", "Sample grab (TAG)", "sun"], ["2023-09-24", "Sample returns", "earth"]],
  juice: [["2023-04-14", "Launch", "earth"], ["2024-08-20", "Moon–Earth flyby", "earth"], ["2025-08-31", "Venus flyby", "venus"], ["2031-07-01", "Jupiter arrival", "jupiter"]],
  bepicolombo: [["2018-10-20", "Launch", "earth"], ["2021-10-01", "Mercury flyby 1", "mercury"], ["2025-01-08", "Mercury flyby 6", "mercury"], ["2026-11-01", "Mercury orbit", "mercury"]],
  perseverance: [["2020-07-30", "Launch", "earth"], ["2021-02-18", "Jezero landing", "mars"]],
  solarorbiter: [["2020-02-10", "Launch", "earth"], ["2022-03-26", "First close perihelion", "sun"]],
  apollo8: [["1968-12-24", "Lunar orbit · Earthrise", "earth"]],
  apollo11: [["1969-07-20", "Eagle lands", "earth"]],
  apollo15: [["1971-07-30", "Lunar orbit", "earth"]],
  artemis2: [["2026-04-02", "Launch", "earth"], ["2026-04-06", "Lunar flyby", "earth"]],
  artemis1: [["2022-11-16", "Launch", "earth"], ["2022-11-21", "Lunar flyby", "earth"], ["2022-12-11", "Splashdown", "earth"]],
  oumuamua: [["2017-09-09", "Perihelion", "sun"], ["2017-10-19", "Discovered", "earth"]],
  borisov: [["2019-08-30", "Discovered", "earth"], ["2019-12-08", "Perihelion", "sun"]],
  atlas3i: [["2025-07-01", "Discovered", "earth"], ["2025-10-29", "Perihelion", "sun"]],
};

export function createMissions({ openOverlay, closeOverlay, announce }) {
  const state = { list: [], on: new Set(JSON.parse(localStorage.getItem("antariksha.studio.missions") || "[]")), data: new Map(), group: null, hook: null };
  const panel = document.createElement("section");
  panel.className = "studio-missions studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "false");
  panel.setAttribute("aria-labelledby", "studioMissionsTitle");
  panel.setAttribute("tabindex", "-1");
  panel.setAttribute("inert", "");
  panel.innerHTML = `
    <header class="studio-sheet-head">
      <div><span class="studio-kicker">Real trajectories · SPICE &amp; JPL Horizons</span><h2 id="studioMissionsTitle">Spacecraft missions</h2></div>
      <button type="button" class="studio-close" data-close aria-label="Close missions">×</button>
    </header>
    <div class="studio-missions-tools">
      <input type="search" class="studio-input" data-q placeholder="Filter missions…" aria-label="Filter missions">
      <button type="button" class="studio-btn" data-all>Show all</button>
      <button type="button" class="studio-btn" data-none>Hide all</button>
    </div>
    <div class="studio-missions-list" data-list role="list"><p class="studio-note">Loading missions…</p></div>`;
  document.body.append(panel);
  const $ = (s) => panel.querySelector(s);
  // Master "all trajectories" switch, shared with the Options menu (app.js owns the same key).
  const TRAJ_KEY = "antariksha.trajectoryPrefs.v1";
  state.master = (() => { try { return JSON.parse(localStorage.getItem(TRAJ_KEY) || "null")?.all !== false; } catch { return true; } })();
  const notify = () => window.dispatchEvent(new CustomEvent("antariksha:missions", { detail: { master: state.master } }));
  const save = () => { localStorage.setItem("antariksha.studio.missions", JSON.stringify([...state.on])); notify(); };
  // Turning a trajectory on while everything is switched off brings the master switch back on.
  const wake = () => {
    if (state.master) return;
    state.master = true;
    try { const p = JSON.parse(localStorage.getItem(TRAJ_KEY) || "{}") || {}; p.all = true; localStorage.setItem(TRAJ_KEY, JSON.stringify(p)); } catch {}
  };

  async function loadList() {
    try {
      const r = await fetch("/api/missions");
      state.list = (await r.json()).missions || [];
    } catch { state.list = []; }
    render();
    notify();
    for (const id of state.on) if (state.list.some((m) => m.id === id)) show(id, false);
  }

  function render() {
    const q = $("[data-q]").value.trim().toLowerCase();
    if (!state.list.length) {
      $("[data-list]").innerHTML = `<p class="studio-note">No mission data found. Run <code>python tools/fetch_missions.py</code> to download trajectories (about 2.8 GB) into <code>claude/missions/</code>.</p>`;
      return;
    }
    const epoch = app()?.getEpoch?.() || new Date();
    $("[data-list]").innerHTML = state.list.filter((m) => !q || `${m.name} ${m.agency || ""} ${m.blurb}`.toLowerCase().includes(q)).map((m) => {
      const d = state.data.get(m.id);
      const span = d?.start ? `${d.start.slice(0, 10)} → ${d.end.slice(0, 10)}` : "";
      const where = d ? whereAt(d, epoch) : null;
      return `<article class="studio-mission${state.on.has(m.id) ? " is-on" : ""}" role="listitem" style="--mc:${m.color}">
        <label class="studio-mission-toggle"><input type="checkbox" data-toggle="${m.id}" ${state.on.has(m.id) ? "checked" : ""}><i aria-hidden="true"></i><b>${m.name}</b></label>
        ${m.agency ? `<small>${m.agency}</small>` : ""}
        <p>${m.blurb}</p>
        ${span ? `<small>${span}${where ? ` · at the atlas date: ${where}` : ""}</small>` : ""}
        <div class="studio-mission-dates">${(KEY_DATES[m.id] || []).map(([date, label, body]) => `<button type="button" class="studio-chip" data-jump="${m.id}|${date}|${body}">${label} <span>${date.slice(0, 4)}</span></button>`).join("")}
          ${d?.points?.length ? `<button type="button" class="studio-chip" data-fly="${m.id}">◎ Find ${m.id === "didymos" ? "the asteroids" : "spacecraft"}</button>` : ""}</div>
        ${m.closeup && state.on.has(m.id) ? `<div data-closeup="${m.id}"></div>` : ""}
      </article>`;
    }).join("") || `<p class="studio-note">No mission matches.</p>`;
    mountCloseups();
  }

  // The close view keeps its turn, zoom and data while the list around it is drawn again.
  const closeups = new Map();
  function mountCloseups() {
    panel.querySelectorAll("[data-closeup]").forEach((slot) => {
      const m = state.list.find((x) => x.id === slot.dataset.closeup);
      if (!closeups.has(m.id)) closeups.set(m.id, createCloseup({ id: m.id, name: m.name, color: m.color, getEt: () => etOf(app()?.getEpoch?.() || new Date()), goTo: (t) => app().setEpoch(new Date(t)) }));
      slot.append(closeups.get(m.id));
    });
  }

  function whereAt(d, date) {
    const p = interp(d, etOf(date));
    if (!p) return null;
    const r = Math.hypot(p[0], p[1], p[2]);
    return r > 2 ? `${r.toFixed(1)} AU from the Sun · ${(r * 499.005 / 3600).toFixed(1)} light-hours` : `${r.toFixed(3)} AU from the Sun`;
  }
  // Where the source's positions are wrong (engine/missions.py GAPS) the path stays open and the craft is hidden.
  const inGap = (d, et) => (d.gaps || []).some(([a, b]) => et > a && et < b);
  function pairs(d) {
    const out = [];
    for (let i = 1; i < d.points.length; i++) {
      const [a, b] = [d.points[i - 1][0], d.points[i][0]];
      if (!(d.gaps || []).some(([from, to]) => a <= from && b >= to)) out.push(i - 1, i);
    }
    return out;
  }
  function interp(d, et) {
    const pts = d.points;
    if (!pts?.length || et < pts[0][0] || et > pts[pts.length - 1][0] || inGap(d, et)) return null;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; pts[m][0] <= et ? (lo = m) : (hi = m); }
    const a = pts[lo], b = pts[hi], f = (et - a[0]) / Math.max(1, b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
  }

  function ensureGroup(S) {
    if (state.group) return state.group;
    const { THREE } = S;
    state.group = new THREE.Group();
    state.group.name = "studio-missions";
    S.worldGroup.add(state.group);
    state.hook = S.addFrameHook(() => update());
    window.addEventListener("antariksha:positions", () => { update(true); if (panel.classList.contains("is-open")) render(); });
    return state.group;
  }

  async function show(id, focus = true) {
    const S = studio();
    if (!S) return setTimeout(() => show(id, focus), 500);
    ensureGroup(S);
    let d = state.data.get(id);
    if (!d) {
      try {
        const r = await fetch(`/api/missions/trajectory?id=${encodeURIComponent(id)}`);
        d = await r.json();
        if (!r.ok || !d.points?.length) throw new Error(d.error || "No trajectory points");
      } catch (err) { announce?.(`${id}: ${err.message}`); state.on.delete(id); save(); render(); return; }
      state.data.set(id, d);
    }
    if (!state.on.has(id)) return;   // toggled off while loading
    build(S, d);
    update(true);
    render();
    if (focus) flyToCraft(id);
  }

  function build(S, d) {
    const { THREE } = S;
    if (d.obj) return state.group.add(d.obj.root);
    const color = new THREE.Color(d.color);
    const geo = d.center === "earth";
    const k = geo ? CISLUNAR : 1;
    const pos = new Float32Array(d.points.length * 3);
    d.points.forEach(([, x, y, z], i) => pos.set([x * k, z * k, -y * k], i * 3));
    const full = new THREE.BufferGeometry();
    full.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const index = pairs(d);
    full.setIndex(index);
    const ghost = new THREE.LineSegments(full, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
    const flown = new THREE.LineSegments(full.clone(), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }));
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const g = canvas.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "#fff"); grad.addColorStop(0.25, d.color); grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false, transparent: true, toneMapped: false, sizeAttenuation: false }));
    marker.scale.setScalar(0.022);
    const root = new THREE.Group();
    root.add(ghost, flown, marker);
    root.userData.mission = d.id;
    d.obj = { root, flown, marker, k, index };
    if (geo && d.moon?.length) {
      const dashes = new THREE.LineDashedMaterial({ color: 0x9aa3b8, dashSize: 0.004, gapSize: 0.003, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });
      const at = ([x, y, z]) => new THREE.Vector3(x * k, z * k, -y * k);
      for (let i = 0; i < index.length;) {
        const run = [at(d.moon[index[i]])];
        do { run.push(at(d.moon[index[i + 1]])); i += 2; } while (index[i] === index[i - 1]);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(run), dashes);
        line.computeLineDistances();
        root.add(line);
      }
      const moonDot = new THREE.Mesh(new THREE.SphereGeometry(0.0056, 24, 16), new THREE.MeshBasicMaterial({ color: 0xc9ccd6, toneMapped: false }));
      root.add(moonDot);
      d.obj.moonDot = moonDot;
    }
    state.group.add(root);
  }

  let lastEt = null;
  function update(force = false) {
    const S = studio();
    if (!S || !state.group) return;
    state.group.visible = S.atlasMode === "solar" && state.master;
    if (!state.master) { if (lastEt !== "off") { lastEt = "off"; S.setExtraLabels?.("mission", []); } return; }
    // Earth-centred missions follow the Earth globe
    const earth = S.meshFor("earth");
    for (const id of state.on) {
      const d = state.data.get(id);
      if (d?.obj && d.center === "earth" && earth) d.obj.root.position.copy(earth.position);
    }
    const et = etOf(app()?.getEpoch?.() || new Date());
    if (!force && et === lastEt) return;
    lastEt = et;
    const labels = [];
    for (const id of state.on) {
      const d = state.data.get(id);
      if (!d?.obj) continue;
      const pts = d.points;
      const { index } = d.obj;
      let n = 0;
      while (n < index.length && pts[index[n + 1]][0] <= et) n += 2;
      d.obj.flown.geometry.setDrawRange(0, n);
      const p = interp(d, et);
      const k = d.obj.k;
      d.obj.marker.visible = Boolean(p);
      if (d.obj.moonDot) {
        const m = interpMoon(d, et);
        d.obj.moonDot.visible = Boolean(m);
        if (m) d.obj.moonDot.position.set(m[0] * k, m[2] * k, -m[1] * k);
      }
      if (p) {
        d.obj.marker.position.set(p[0] * k, p[2] * k, -p[1] * k);
        const r = Math.hypot(...p);
        const type = d.center === "earth" ? `${Math.round(r * 149597870.7).toLocaleString()} km from Earth · view ×${CISLUNAR}` : `${r.toFixed(r > 2 ? 1 : 3)} AU · spacecraft`;
        labels.push({ key: `mission:${id}`, name: d.name, type, position: d.obj.marker.position.clone().add(d.obj.root.position), priority: 2, keepR: 6, onClick: () => flyToCraft(id) });
      }
    }
    S.setExtraLabels?.("mission", labels);
  }

  function interpMoon(d, et) {
    const pts = d.points, m = d.moon;
    if (!m?.length || et < pts[0][0] || et > pts[pts.length - 1][0] || inGap(d, et)) return null;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; pts[mid][0] <= et ? (lo = mid) : (hi = mid); }
    const f = (et - pts[lo][0]) / Math.max(1, pts[hi][0] - pts[lo][0]);
    return [0, 1, 2].map((i) => m[lo][i] + (m[hi][i] - m[lo][i]) * f);
  }

  function hide(id) {
    const d = state.data.get(id);
    if (d?.obj) state.group?.remove(d.obj.root);
    update(true);
  }

  function flyToCraft(id) {
    const S = studio();
    const d = state.data.get(id);
    if (!S || !d) return;
    if (app().getMode?.() !== "solar") app().setAtlasMode("solar", false);
    let p = interp(d, etOf(app().getEpoch()));
    if (!p) {
      // outside coverage: jump the clock to the middle of the mission
      const mid = d.points[Math.floor(d.points.length / 2)];
      app().setEpoch(dateOf(mid[0]));
      p = [mid[1], mid[2], mid[3]];
      announce?.(`${d.name}: clock moved to ${dateOf(mid[0]).toISOString().slice(0, 10)}`);
    }
    const { THREE } = S;
    if (d.center === "earth") {
      const earth = S.meshFor("earth");
      const c = earth ? earth.position.clone() : new THREE.Vector3();
      // far enough back for the whole path: the Moon missions need 0.16, those that go on to L1 more
      const r = Math.max(0.16, 1.7 * CISLUNAR * Math.max(...d.points.map((q) => Math.hypot(q[1], q[2], q[3]))));
      S.setLimits(0.002, 1400);
      S.flyTo(c.clone().add(new THREE.Vector3(r * 0.4, r * 0.7, r)), c, 2400);
      return;
    }
    const target = new THREE.Vector3(p[0], p[2], -p[1]);
    const r = Math.max(0.6, Math.hypot(...p) * 0.6);
    S.setLimits(0.002, Math.max(1400, r * 6));
    S.flyTo(target.clone().add(new THREE.Vector3(r * 0.3, r * 0.55, r)), target, 2400);
  }

  panel.addEventListener("change", (e) => {
    const id = e.target.dataset.toggle;
    if (!id) return;
    if (e.target.checked) { wake(); state.on.add(id); save(); show(id, true); }
    else { state.on.delete(id); save(); hide(id); render(); }
  });
  panel.addEventListener("input", (e) => { if (e.target.matches("[data-q]")) render(); });
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) return closeOverlay(panel);
    if (b.hasAttribute("data-all")) { wake(); state.list.forEach((m) => state.on.add(m.id)); save(); state.list.forEach((m) => show(m.id, false)); return; }
    if (b.hasAttribute("data-none")) { [...state.on].forEach((id) => { state.on.delete(id); hide(id); }); save(); return render(); }
    if (b.dataset.fly) return flyToCraft(b.dataset.fly);
    if (b.dataset.jump) {
      const [id, date, body] = b.dataset.jump.split("|");
      if (!state.on.has(id)) { wake(); state.on.add(id); save(); show(id, false); }
      if (app().getMode?.() !== "solar") app().setAtlasMode("solar", false);
      app().setEpoch(new Date(date.includes("T") ? date : `${date}T12:00:00Z`));
      setTimeout(() => { if (body) app().selectObject(body); }, 700);
      announce?.(`${date.slice(0, 10)}: ${b.textContent.trim()}`);
    }
  });

  function setOn(id, on, focus = false) {
    if (!state.list.some((m) => m.id === id)) return;
    if (on) { wake(); if (!state.on.has(id)) { state.on.add(id); save(); show(id, focus); } else notify(); }
    else if (state.on.has(id)) { state.on.delete(id); save(); hide(id); }
    if (panel.classList.contains("is-open")) render();
  }

  const api = {
    element: panel,
    open() { openOverlay(panel, $("[data-q]")); render(); },
    show(id) { wake(); state.on.add(id); save(); show(id, true); },
    get count() { return state.list.length; },
    // ── Options-menu controls ──
    get list() { return state.list.map(({ id, name, color }) => ({ id, name, color })); },
    get onCount() { return state.list.filter((m) => state.on.has(m.id)).length; },
    get master() { return state.master; },
    isOn: (id) => state.on.has(id),
    setOn,
    setAll(on) {
      if (on) { wake(); state.list.forEach((m) => state.on.add(m.id)); save(); state.list.forEach((m) => show(m.id, false)); }
      else { [...state.on].forEach((id) => { state.on.delete(id); hide(id); }); save(); }
      if (panel.classList.contains("is-open")) render();
    },
    setMaster(on) {
      on = Boolean(on);
      if (on === state.master) return;
      state.master = on;
      lastEt = null;
      update(true);
      notify();
    },
  };
  window.__antarikshaMissions = api;
  loadList();
  return api;
}
