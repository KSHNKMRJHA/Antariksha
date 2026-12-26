// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Spacecraft missions (claude edition)
//
// Trajectories from real SPICE kernels / JPL Horizons tables (downloaded with
// tools/fetch_missions.py), drawn in the Solar System view in true AU. Each
// mission shows its full path, a bright "flown so far" segment up to the
// atlas date and a marker where the spacecraft is at that date. Planets are far
// too large in that view, so the flight itself is told by the mission guide
// (guide.js): one step at a time, seen from the body that matters in it.
// ═══════════════════════════════════════════════════════════════════════════
import { createCloseup } from "./closeup.js";
import { createGuide, kmText } from "./guide.js";

const app = () => window.__antariksha;
const studio = () => app()?.scene?.studio?.();
const studioApi = () => window.__antarikshaStudio;
const J2000_UNIX = 946727935.816;            // 2000-01-01T11:58:55.816 UTC (TDB epoch J2000, ±1 s)
const etOf = (date) => date.getTime() / 1000 - J2000_UNIX;
const dateOf = (et) => new Date((et + J2000_UNIX) * 1000);
// Earth-centred missions (Apollo, Artemis) ride along with Earth. The globe is drawn ~17x larger
// than the Moon's real distance, so the cislunar view is magnified x33 (craft and Moon alike).
const CISLUNAR = 33;
// Missions with an album in data/isro/.
const PHOTOS = new Set(["chandrayaan3", "mangalyaan", "aditya"]);

export function createMissions({ openOverlay, closeOverlay, announce }) {
  const state = { list: [], on: new Set(JSON.parse(localStorage.getItem("antariksha.studio.missions") || "[]")), data: new Map(), guests: new Set(), group: null, hook: null };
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
  const guide = createGuide({ openOverlay, closeOverlay, announce, showInAtlas, missions: () => state.list });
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
        <h3><i aria-hidden="true"></i>${m.name}</h3>
        ${m.agency ? `<small>${m.agency}</small>` : ""}
        <p>${m.blurb}</p>
        ${m.steps?.length ? `<button type="button" class="studio-btn is-primary studio-mission-watch" data-guide="${m.id}|0" ><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6v12l10-6z" fill="currentColor"/></svg>Follow it step by step</button>
        <div class="studio-mission-dates">${m.steps.map((s, i) => `<button type="button" class="studio-chip" data-guide="${m.id}|${i}">${s.title} <span>${s.date.slice(0, 4)}</span></button>`).join("")}</div>` : ""}
        ${PHOTOS.has(m.id) ? `<button type="button" class="studio-chip" data-photos="${m.id}">Photos from ISRO</button>` : ""}
        ${m.id === "chandrayaan3" ? `<button type="button" class="studio-chip" data-ground>Landing site in 3D</button>` : ""}
        <div class="studio-mission-atlas"><label class="studio-mission-toggle"><input type="checkbox" data-toggle="${m.id}" ${state.on.has(m.id) ? "checked" : ""}>Path in the Solar System view</label>
          ${state.on.has(m.id) && d?.points?.length ? `<button type="button" class="studio-chip" data-fly="${m.id}">Find ${m.id === "didymos" ? "the asteroids" : "spacecraft"}</button>` : ""}</div>
        ${span && state.on.has(m.id) ? `<small>${span}${where ? ` · at the atlas date: ${where}` : ""}</small>` : ""}
        ${d?.center === "earth" && state.on.has(m.id) ? `<small>Earth is drawn far too large in that view, so the path and its Moon are drawn ${CISLUNAR} times larger too. The step by step view shows the true distances.</small>` : ""}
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
    if (d.center === "earth") return `${kmText(r * 149597870.7)} from Earth`;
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
      const own = S.meshFor("moon")?.material?.map;   // the same picture as the atlas's own Moon
      if (own) { moonDot.material.map = own; moonDot.material.color.set(0xffffff); }
      root.add(moonDot);
      d.obj.moonDot = moonDot;
    }
    state.group.add(root);
  }

  // What is drawn: the missions that are on, and paths that other panels asked for.
  const drawnIds = () => [...state.on, ...state.guests];
  let lastEt = null;
  function update(force = false) {
    const S = studio();
    if (!S || !state.group) return;
    state.group.visible = S.atlasMode === "solar" && (state.master || state.guests.size > 0);
    for (const id of state.on) { const root = state.data.get(id)?.obj?.root; if (root) root.visible = state.master; }
    // One Moon at a time: while a path to the Moon is on, the atlas's Moon (drawn beside Earth) steps back.
    const drawn = (id) => state.data.get(id)?.obj;
    S.setMoonCallout?.(!(state.group.visible && state.master && [...state.on].some((id) => drawn(id)?.moonDot?.visible)));
    if (!state.master && !state.guests.size) { if (lastEt !== "off") { lastEt = "off"; S.setExtraLabels?.("mission", []); } return; }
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
    let moonNamed = false;
    for (const id of state.master ? drawnIds() : state.guests) {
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
        if (m && !moonNamed) {
          moonNamed = true;
          labels.push({ key: "mission:moon", name: `Moon · path drawn ×${CISLUNAR}`, type: "on the path's scale", position: d.obj.moonDot.position.clone().add(d.obj.root.position), priority: 1, keepR: 14 });
        }
      }
      if (p) {
        d.obj.marker.position.set(p[0] * k, p[2] * k, -p[1] * k);
        const r = Math.hypot(...p);
        const type = d.center === "earth" ? `${Math.round(r * 149597870.7).toLocaleString()} km from Earth · view ×${CISLUNAR}` : `${r.toFixed(r > 2 ? 1 : 3)} AU from the Sun · ${d.note || "spacecraft"}`;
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
    if (b.hasAttribute("data-ground")) return studioApi().ground.open("chandrayaan3", "vikram");
    if (b.dataset.photos) return studioApi().pictures.open("isro", b.dataset.photos);
    if (b.dataset.guide) { const [id, step] = b.dataset.guide.split("|"); guide.open(id, Number(step)); }
  });

  /** From the guide back to the atlas: the same mission on the same day. */
  function showInAtlas(id, when) {
    app().setEpoch(when);
    wake();
    state.on.add(id);
    save();
    show(id, true);
  }

  /** A path that is no mission, such as an asteroid's: drawn until it is dropped, and not remembered. */
  function drawPath(d) {
    const S = studio();
    if (!S) return;
    ensureGroup(S);
    dropPath(d.id);
    state.data.set(d.id, { center: "sun", gaps: [], ...d });
    state.guests.add(d.id);
    build(S, state.data.get(d.id));
    update(true);
    if (app().getMode?.() !== "solar") app().setAtlasMode("solar", false);
    // from above, with the whole path and the orbit of Earth in view
    const { THREE } = S, r = 2.1 * Math.max(1.1, ...d.points.map((p) => Math.hypot(p[1], p[2], p[3])));
    S.setLimits(0.002, Math.max(1400, r * 6));
    S.flyTo(new THREE.Vector3(r * 0.15, r * 0.9, r * 0.55), new THREE.Vector3(), 2400);
  }
  function dropPath(id) {
    const root = state.data.get(id)?.obj?.root;
    if (root) { state.group.remove(root); root.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); }
    state.data.delete(id);
    if (state.guests.delete(id)) update(true);
  }

  function setOn(id, on, focus = false) {
    if (!state.list.some((m) => m.id === id)) return;
    if (on) { wake(); if (!state.on.has(id)) { state.on.add(id); save(); show(id, focus); } else notify(); }
    else if (state.on.has(id)) { state.on.delete(id); save(); hide(id); }
    if (panel.classList.contains("is-open")) render();
  }

  const api = {
    element: panel,
    open() { openOverlay(panel, $("[data-q]")); render(); },
    guide,
    drawPath,
    dropPath,
    follow(id, step = 0) { guide.open(id, step); },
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
