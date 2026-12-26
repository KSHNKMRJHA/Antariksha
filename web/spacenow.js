// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Space right now
//
// Live data from NOAA, NASA and JPL through the Studio's own server
// (engine/live.py): solar wind, aurora, the Sun, asteroid flybys, fireballs and
// the Earth. Nothing is asked online until this panel is opened. Aurora,
// fireballs and yesterday's clouds can also be laid on the 3D Earth, which is
// then turned to its true position for the atlas date.
// ═══════════════════════════════════════════════════════════════════════════
import { DeepShaderMaterial } from "/ui/glass/depth.js";
const app = () => window.__antariksha;
const studio = () => app()?.scene?.studio?.();
const HOUR = 3600e3, DAY = 24 * HOUR;
const REFRESH_MS = 5 * 60e3;
const PARTS = ["wind", "aurora", "sun", "asteroids", "risk", "fireballs", "earth"];
const SVG = "http://www.w3.org/2000/svg";
// How far the atlas date may be from the data before a layer is hidden.
const LAYERS = {
  aurora: { name: "Aurora", span: 3 * HOUR },
  clouds: { name: "Yesterday's clouds", span: 2 * DAY },
  fireballs: { name: "Fireballs", span: Infinity },
};
const OBLIQUITY = 23.4392911 * Math.PI / 180;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (v, digits = 0) => Number(v).toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const when = (t, opts = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) => new Date(t).toLocaleString("en-GB", opts);
const dayOf = (t) => when(t, { day: "numeric", month: "short", year: "numeric" });
const picture = (id) => `/api/live/picture?id=${encodeURIComponent(id)}`;

function ago(t) {
  const min = Math.round((Date.now() - new Date(t)) / 60e3);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return `${Math.round(min / 1440)} days ago`;
}

/** How far the Earth has turned, in radians, from the J2000 equinox that the atlas uses (sidereal angle less precession). */
export function siderealAngle(date) {
  const days = date.getTime() / DAY + 2440587.5 - 2451545.0;
  return ((280.46061837 + (360.98564736629 - 1.2812 / 36525) * days) % 360) * Math.PI / 180;
}

function svg(tag, attrs, parent) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent?.append(n);
  return n;
}

// ── small charts ──────────────────────────────────────────────────────────
const W = 344, H = 96, PAD = { l: 34, r: 8, t: 8, b: 18 };

function niceTicks(lo, hi) {
  const rough = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

function frame(host, label) {
  host.replaceChildren();
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": label, tabindex: 0 }, host);
  const tip = document.createElement("div");
  tip.className = "sn-tip"; tip.hidden = true;
  host.append(tip);
  const show = (x, value, text) => {
    tip.replaceChildren(Object.assign(document.createElement("b"), { textContent: value }), Object.assign(document.createElement("span"), { textContent: text }));
    tip.hidden = false;
    const w = host.clientWidth, half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(w - half, x / W * w))}px`;
  };
  return { s, show, hide: () => { tip.hidden = true; } };
}

function timeAxis(s, t0, t1, x, step) {
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) {
    const label = step >= DAY ? when(t, { day: "numeric", month: "short" }) : when(t, { hour: "2-digit", minute: "2-digit" });
    if (x(t) > PAD.l + 12 && x(t) < W - 26) svg("text", { x: x(t), y: H - 4, class: "sn-axis", "text-anchor": "middle" }, s).textContent = label;
  }
}

function lineChart(host, rows, { label, unit, digits = 0, zero = false }) {
  const pts = rows.map(([t, v]) => [Date.parse(t), v]);
  if (pts.length < 2) { host.textContent = ""; return; }
  const { s, show, hide } = frame(host, `${label}, last 24 hours`);
  let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  if (zero) { lo = Math.min(lo, -5); hi = Math.max(hi, 5); }
  const room = Math.max((hi - lo) * 0.08, 0.5); lo -= room; hi += room;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const x = (t) => PAD.l + (t - t0) / (t1 - t0) * (W - PAD.l - PAD.r);
  const y = (v) => PAD.t + (hi - v) / (hi - lo) * (H - PAD.t - PAD.b);
  for (const v of niceTicks(lo, hi)) {
    svg("line", { x1: PAD.l, x2: W - PAD.r, y1: y(v), y2: y(v), class: zero && v === 0 ? "sn-grid is-zero" : "sn-grid" }, s);
    svg("text", { x: PAD.l - 5, y: y(v) + 3, class: "sn-axis", "text-anchor": "end" }, s).textContent = fmt(v, v % 1 ? 1 : 0);
  }
  timeAxis(s, t0, t1, x, 6 * HOUR);
  // a gap of more than 10 minutes in the measurements stays a gap in the line
  const d = pts.map(([t, v], i) => `${!i || t - pts[i - 1][0] > 600e3 ? "M" : "L"}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  svg("path", { d, class: "sn-line" }, s);
  const last = pts[pts.length - 1];
  svg("circle", { cx: x(last[0]), cy: y(last[1]), r: 4, class: "sn-dot" }, s);
  const cross = svg("line", { y1: PAD.t, y2: H - PAD.b, class: "sn-cross", visibility: "hidden" }, s);
  let at = pts.length - 1;
  const point = (i) => {
    at = Math.max(0, Math.min(pts.length - 1, i));
    const [t, v] = pts[at];
    cross.setAttribute("x1", x(t)); cross.setAttribute("x2", x(t)); cross.setAttribute("visibility", "visible");
    show(x(t), `${fmt(v, digits)} ${unit}`, when(t));
  };
  const leave = () => { cross.setAttribute("visibility", "hidden"); hide(); };
  s.addEventListener("pointermove", (e) => {
    const r = s.getBoundingClientRect(), t = t0 + ((e.clientX - r.left) / r.width * W - PAD.l) / (W - PAD.l - PAD.r) * (t1 - t0);
    let a = 0, b = pts.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; pts[m][0] <= t ? (a = m) : (b = m); }
    point(t - pts[a][0] < pts[b][0] - t ? a : b);
  });
  s.addEventListener("pointerleave", leave);
  s.addEventListener("blur", leave);
  s.addEventListener("focus", () => point(pts.length - 1));
  s.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -15, ArrowRight: 15 }[e.key];
    if (step) { e.preventDefault(); e.stopPropagation(); point(at + step); }
  });
}

const stormName = (kp) => (kp >= 5 ? `G${Math.min(5, Math.floor(kp + 1 / 3) - 4)} storm` : kp >= 4 ? "active" : "quiet");

function kpChart(host, rows) {
  const now = Date.now();
  const list = rows.map((r) => ({ ...r, ms: Date.parse(r.t) })).filter((r) => r.ms > now - 1.5 * DAY);
  if (!list.length) { host.textContent = ""; return; }
  const { s, show, hide } = frame(host, "Kp index every 3 hours: the last day and the forecast");
  const t0 = list[0].ms, t1 = list[list.length - 1].ms + 3 * HOUR;
  const x = (t) => PAD.l + (t - t0) / (t1 - t0) * (W - PAD.l - PAD.r);
  const y = (v) => PAD.t + (9 - v) / 9 * (H - PAD.t - PAD.b);
  for (const v of [0, 3, 6, 9]) {
    svg("line", { x1: PAD.l, x2: W - PAD.r, y1: y(v), y2: y(v), class: "sn-grid" }, s);
    svg("text", { x: PAD.l - 5, y: y(v) + 3, class: "sn-axis", "text-anchor": "end" }, s).textContent = v;
  }
  svg("line", { x1: PAD.l, x2: W - PAD.r, y1: y(5), y2: y(5), class: "sn-limit" }, s);
  svg("text", { x: W - PAD.r, y: y(5) - 4, class: "sn-axis", "text-anchor": "end" }, s).textContent = "Storm from 5";
  timeAxis(s, t0, t1, x, DAY);
  for (const r of list) {
    const a = x(r.ms) + 1, w = Math.max(2, x(r.ms + 3 * HOUR) - x(r.ms) - 2), top = Math.min(y(r.kp), y(0) - 1.5), k = Math.min(3, w / 2, y(0) - top);
    const bar = svg("g", { class: `sn-bar${r.seen ? "" : " is-forecast"}${r.kp >= 5 ? " is-storm" : ""}` }, s);
    svg("path", { d: `M${a} ${y(0)}V${top + k}q0 ${-k} ${k} ${-k}h${w - 2 * k}q${k} 0 ${k} ${k}V${y(0)}z` }, bar);
    svg("rect", { x: a - 1, y: PAD.t, width: w + 2, height: H - PAD.t - PAD.b, fill: "transparent" }, bar);
    bar.addEventListener("pointerenter", () => show(a + w / 2, `Kp ${fmt(r.kp, 1)} · ${stormName(r.kp)}`, `${when(r.ms)}${r.seen ? "" : ", forecast"}`));
    bar.addEventListener("pointerleave", hide);
  }
}

// ── panel ─────────────────────────────────────────────────────────────────
const chanceText = (p) => (p >= 0.01 ? `${fmt(p * 100, 1)}%` : p ? `1 in ${Number((1 / p).toPrecision(2)).toLocaleString("en")}` : "none");

export function createSpaceNow({ openOverlay, closeOverlay, announce, missions }) {
  const state = { riskAll: false, risk: null,  parts: {}, layers: new Set(), sun: "0171", earth: -1, timer: null, all: false, meshes: null, hook: null, held: null, hidden: new Set() };
  const panel = document.createElement("section");
  panel.className = "studio-missions studio-spacenow studio-surface";
  for (const [k, v] of Object.entries({ role: "dialog", "aria-modal": "false", "aria-labelledby": "studioSpaceNowTitle", tabindex: "-1", inert: "" })) panel.setAttribute(k, v);
  panel.innerHTML = `
    <header class="studio-sheet-head">
      <div><span class="studio-kicker">Live from NOAA, NASA &amp; JPL</span><h2 id="studioSpaceNowTitle">Space right now</h2></div>
      <button type="button" class="studio-close" data-close aria-label="Close Space right now">×</button>
    </header>
    <div class="studio-missions-tools" data-layers role="group" aria-label="Show on the 3D Earth">
      ${Object.entries(LAYERS).map(([id, l]) => `<button type="button" class="studio-chip" data-layer="${id}" aria-pressed="false">${l.name}</button>`).join("")}
    </div>
    <div class="studio-missions-list">${PARTS.map((p) => `<article class="studio-mission sn-card" data-part="${p}"></article>`).join("")}
      <p class="studio-note">Times are in your local time. The pictures and numbers are the agencies' own, unchanged.</p></div>`;
  document.body.append(panel);
  const card = (p) => panel.querySelector(`[data-part="${p}"]`);

  const TITLES = { wind: "Solar wind", aurora: "Aurora", sun: "The Sun today", asteroids: "Asteroids passing Earth", risk: "Asteroids we are watching", fireballs: "Fireballs", earth: "Earth today" };
  const SOURCE = {
    wind: ["NOAA Space Weather Prediction Center", [["wind", "wind"], ["mag", "magnetic field"], ["kp", "Kp"]]],
    aurora: ["NOAA SWPC, OVATION model", [["aurora", "raw data"]]],
    sun: ["NASA/SDO and the AIA, EVE, and HMI science teams; NOAA SWPC", [["regions", "sunspot data"]]],
    asteroids: ["NASA/JPL Close Approach Data", [["asteroids", "raw data"]]],
    risk: ["NASA/JPL CNEOS Sentry; orbits: JPL Horizons", [["risk", "raw data"]]],
    fireballs: ["NASA/JPL Fireball Data, from US government sensors", [["fireballs", "raw data"]]],
    earth: ["NASA EPIC team; clouds on the globe: NASA GIBS, VIIRS on NOAA-20", [["earth", "raw data"]]],
  };

  function draw(p) {
    const el = card(p), r = state.parts[p];
    const note = !r ? `<p>Loading…</p>`
      : r.error ? `<p class="sn-warn">${esc(r.error)}${r.data ? ` Showing the last data, from ${esc(when(r.fetched))}.` : ""}</p>` : "";
    const foot = r?.data ? `<small class="sn-source">${esc(SOURCE[p][0])} · fetched ${ago(r.fetched)} · ${SOURCE[p][1].map(([f, n]) => `<a href="/api/live/raw?name=${f}" target="_blank" rel="noopener">${n}</a>`).join(" · ")}</small>` : "";
    el.innerHTML = `<h3>${TITLES[p]}</h3>${note}<div class="sn-body"></div>${foot}`;
    if (r?.data) BODY[p](el.querySelector(".sn-body"), r.data);
  }

  const stat = (label, value, unit, note = "") => `<div class="sn-stat"><small>${label}</small><b>${value}<i>${unit}</i></b>${note ? `<small>${note}</small>` : ""}</div>`;
  const lastOf = (rows) => rows?.[rows.length - 1]?.[1];

  const BODY = {
    wind(el, d) {
      const speed = lastOf(d.speed), density = lastOf(d.density), bz = lastOf(d.bz);
      const storm = d.scales?.G?.level || 0;
      const flags = [["G", "Geomagnetic storm"], ["R", "Radio blackout"], ["S", "Radiation storm"]].filter(([k]) => d.scales?.[k]?.level > 0)
        .map(([k, n]) => `<span class="sn-flag">${n} ${k}${d.scales[k].level}, ${esc(d.scales[k].text)}</span>`).join("");
      el.innerHTML = `<p>${storm ? "A geomagnetic storm is going on: aurora may be seen farther from the poles." : "No geomagnetic storm right now."} Measured by ${esc({ SOLAR1: "NOAA's SOLAR-1", DSCOVR: "NOAA's DSCOVR", ACE: "NASA's ACE", IMAP: "NASA's IMAP" }[d.craft] || d.craft || "a spacecraft")}, 1.5 million km in front of Earth.</p>${flags}
        <div class="sn-stats">${speed == null ? "" : stat("Speed", fmt(speed), "km/s")}${density == null ? "" : stat("Density", fmt(density, 1), "/cm³")}${bz == null ? "" : stat("Bz", fmt(bz, 1), "nT", bz <= -5 ? "south: opens Earth's shield" : bz < 0 ? "slightly south" : "north: shield closed")}</div>
        <h4>Speed, km/s</h4><div class="sn-chart" data-c="speed"></div>
        <h4>Magnetic field Bz, nT <span>below zero feeds the aurora</span></h4><div class="sn-chart" data-c="bz"></div>
        <h4>Kp index <span><i class="sn-key"></i>measured <i class="sn-key is-forecast"></i>forecast</span></h4><div class="sn-chart" data-c="kp"></div>
        <details><summary>Show as table</summary><div data-c="table"></div></details>`;
      const c = (n) => el.querySelector(`[data-c="${n}"]`);
      lineChart(c("speed"), d.speed || [], { label: "Solar wind speed", unit: "km/s" });
      lineChart(c("bz"), d.bz || [], { label: "Magnetic field Bz", unit: "nT", digits: 1, zero: true });
      kpChart(c("kp"), d.kp || []);
      const hourly = (rows) => new Map((rows || []).filter(([t]) => t.slice(14, 16) === "00").map(([t, v]) => [t, v]));
      const sp = hourly(d.speed), b = hourly(d.bz), times = [...new Set([...sp.keys(), ...b.keys()])].sort().reverse();
      c("table").innerHTML = `<table><thead><tr><th>Time</th><th>km/s</th><th>Bz nT</th></tr></thead><tbody>${times.map((t) => `<tr><td>${when(t)}</td><td>${sp.has(t) ? fmt(sp.get(t)) : "–"}</td><td>${b.has(t) ? fmt(b.get(t), 1) : "–"}</td></tr>`).join("")}</tbody></table>
        <table><thead><tr><th>From</th><th>Kp</th><th></th></tr></thead><tbody>${(d.kp || []).filter((r) => Date.parse(r.t) > Date.now() - 1.5 * DAY).map((r) => `<tr><td>${when(r.t)}</td><td>${fmt(r.kp, 1)}</td><td>${r.seen ? "measured" : "forecast"}</td></tr>`).join("")}</tbody></table>`;
    },
    aurora(el, d) {
      el.innerHTML = `<div class="sn-stats">${stat("Best chance, north", d.north, "%")}${stat("Best chance, south", d.south, "%")}</div>
        <p>Chance of aurora overhead, forecast for ${when(d.forecast)}. It needs a dark, clear sky.</p>
        <button type="button" class="studio-btn" data-fly="aurora">Show it on the 3D Earth</button>`;
    },
    sun(el, d) {
      const total = d.regions.length;
      el.innerHTML = `<div class="studio-mission-dates">${d.views.map((v) => `<button type="button" class="studio-chip" data-sun="${v.id}" aria-pressed="${v.id === state.sun}">${esc(v.name)}</button>`).join("")}</div>
        <a class="sn-photo" href="${picture(`sun-${state.sun}`)}" target="_blank" rel="noopener"><img src="${picture(`sun-${state.sun}`)}" alt="The Sun today: ${esc(d.views.find((v) => v.id === state.sun)?.name)}" loading="lazy"></a>
        <p>${d.now ? `X-ray level now: <b>${esc(d.now.class)}</b>. ` : ""}${d.flare?.class ? `Last flare: <b>${esc(d.flare.class)}</b>, ${when(d.flare.time)}. ` : ""}${total} numbered sunspot region${total === 1 ? "" : "s"}${total ? `: ${d.regions.map((r) => `${r.region}${r.location ? ` (${esc(r.location)})` : ""}`).join(", ")}` : ""}.</p>`;
    },
    asteroids(el, d) {
      const now = Date.now(), next = d.list.filter((a) => Date.parse(a.time) > now - DAY);
      if (!next.length) { el.innerHTML = `<p>No known asteroid passes within 19.5 Moon distances in the next 60 days.</p>`; return; }
      const near = next.reduce((a, b) => (b.km < a.km ? b : a));
      const size = (a) => (a.sizeM ? `${fmt(a.sizeM)} m` : a.guessM ? `about ${fmt(a.guessM[0])}–${fmt(a.guessM[1])} m` : "size unknown");
      const rows = state.all ? next : next.slice(0, 6);
      el.innerHTML = `<p>${next.length} known asteroid${next.length === 1 ? "" : "s"} within 19.5 Moon distances until ${dayOf(now + 60 * DAY)}. The closest is <b>${esc(near.name)}</b> at ${fmt(near.moons, 1)} Moon distances on ${dayOf(near.time)}. New ones are found every day.</p>
        <ul class="sn-list">${rows.map((a) => `<li${Date.parse(a.time) < now ? ` class="is-past"` : ""}><b>${esc(a.name)}</b><span>${when(a.time)}</span><i class="sn-reach" aria-hidden="true"><u style="inline-size:${Math.min(100, a.moons / 19.5 * 100).toFixed(1)}%"></u></i><span>${fmt(a.moons, 1)} Moon distances</span><small>${size(a)} · ${fmt(a.kms, 1)} km/s</small></li>`).join("")}</ul>
        ${next.length > 6 ? `<button type="button" class="studio-chip" data-all>${state.all ? "Show fewer" : `Show all ${next.length}`}</button>` : ""}`;
    },
    risk(el, d) {
      const raised = d.list.filter((r) => r.torino), rows = state.riskAll ? d.list : d.list.slice(0, 6);
      const size = (r) => (r.sizeM ? (r.sizeM < 1000 ? `about ${fmt(r.sizeM)} m wide` : `about ${fmt(r.sizeM / 1000, 1)} km wide`) : "size unknown");
      el.innerHTML = `<p>${raised.length
        ? `<b>${raised.map((r) => `${esc(r.name)} is at ${r.torino}`).join(", ")}</b> on the Torino scale, which runs from 0 to 10. Most asteroids that rise above 0 go back to 0 once they have been seen for longer.`
        : `<b>None of them is above 0 on the Torino scale</b>, which runs from 0 to 10. That means no reason to worry.`}</p>
        <p>JPL works out the paths of ${fmt(d.total)} known asteroids that can't yet be ruled out completely over the next hundred years or more. Most are small and were seen for only a few days, so nobody knows their path well. New sightings usually take them off the list.</p>
        <ul class="sn-list is-risk">${rows.map((r) => `<li><b>${esc(r.name)}</b><span>${r.torino == null ? "More than 100 years away" : `Torino ${r.torino}`}</span><small>${size(r)} · chance ${chanceText(r.chance)}, over ${r.dates === 1 ? "one date" : `${fmt(r.dates)} dates`} ${r.first === r.last ? `in ${esc(r.first)}` : `from ${esc(r.first)} to ${esc(r.last)}`} · last seen ${esc(when(r.seen, { month: "short", year: "numeric" }))}</small>
          <div class="sn-actions"><button type="button" class="studio-chip" data-orbit="${esc(r.des)}" aria-pressed="${state.risk?.des === r.des}">${state.risk?.des === r.des ? "Hide its orbit" : "Show its orbit"}</button><button type="button" class="studio-chip" data-dates="${esc(r.des)}" aria-expanded="false">Dates</button></div><div class="sn-dates" hidden></div></li>`).join("")}</ul>
        ${d.list.length > 6 ? `<button type="button" class="studio-chip" data-risk-all>${state.riskAll ? "Show fewer" : `Show the first ${d.list.length}`}</button>` : ""}<button type="button" class="studio-chip" data-read="space/risk">Read aloud</button>
        <details><summary>How to read this</summary><p>The Torino scale puts the chance and the size together in one number for everybody. It only covers the next hundred years, so asteroids with later dates have no number. The list is sorted by that number first, then by the Palermo scale that experts use. A chance of 1 in 1,000 means that 999 of 1,000 possible paths miss Earth.</p></details>`;
    },
    fireballs(el, d) {
      const top = d.list.reduce((a, b) => ((b.kt || 0) > (a?.kt || 0) ? b : a), null);
      el.innerHTML = `<p>Bright meteors seen from space. The strongest of the last ${d.list.length} with a known place released ${top ? `${fmt(top.kt, 1)} kilotons on ${dayOf(top.time)}` : "little energy"}.</p>
        <ul class="sn-list is-fireballs">${d.list.slice(0, 5).map((f, i) => `<li><button type="button" class="studio-chip" data-fireball="${i}">${dayOf(f.time)}</button><span>${fmt(Math.abs(f.lat), 1)}° ${f.lat < 0 ? "S" : "N"}, ${fmt(Math.abs(f.lon), 1)}° ${f.lon < 0 ? "W" : "E"}</span><small>${f.kt == null ? "" : `${f.kt} kt`}${f.kms == null ? "" : ` · ${f.kms} km/s`}</small></li>`).join("")}</ul>`;
    },
    earth(el, d) {
      if (!d.pictures.length) { el.innerHTML = `<p>No picture is available.</p>`; return; }
      const n = d.pictures.length, i = (state.earth + n) % n, p = d.pictures[i];
      el.innerHTML = `<a class="sn-photo" href="${picture(`earth-${p.id}`)}" target="_blank" rel="noopener"><img src="${picture(`earth-${p.id}`)}" alt="The whole Earth, ${when(p.time)}"></a>
        <div class="sn-step"><button type="button" class="studio-chip" data-earth="-1" aria-label="Earlier picture">‹</button><span>${when(p.time, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} · ${i + 1} of ${n}</span><button type="button" class="studio-chip" data-earth="1" aria-label="Later picture">›</button></div>
        <p>The newest set from NASA's EPIC camera, 1.5 million km away. The pictures arrive a day or two late.</p>`;
    },
  };

  async function load(p) {
    let reply;
    try {
      const r = await fetch(`/api/live?part=${p}`, { cache: "no-store" });
      reply = await r.json();
      if (!r.ok) throw new Error(reply.error);
    } catch {
      reply = { data: state.parts[p]?.data || null, fetched: state.parts[p]?.fetched, error: "The Studio's server did not answer." };
    }
    const same = JSON.stringify(state.parts[p]) === JSON.stringify(reply);
    state.parts[p] = reply;
    if (!same || !card(p).firstChild) draw(p);
    if (p === "aurora" || p === "fireballs") rebuild(p);
    return reply;
  }
  const isOpen = () => panel.classList.contains("is-open");
  function refresh() {
    const loaded = Promise.all(PARTS.filter((p) => isOpen() || state.layers.has(p)).map(load));
    schedule();
    return loaded;
  }
  function schedule() {
    clearTimeout(state.timer);
    state.timer = setTimeout(() => { if (isOpen() || state.layers.size) refresh(); }, REFRESH_MS);
  }

  // ── on the 3D Earth ─────────────────────────────────────────────────────
  // The globe's own axes: longitude 0 on +x, the north pole on +y, 90° east on −z.
  const onGlobe = (THREE, lat, lon, r) => {
    const a = lat * Math.PI / 180, o = lon * Math.PI / 180;
    return new THREE.Vector3(r * Math.cos(a) * Math.cos(o), r * Math.sin(a), -r * Math.cos(a) * Math.sin(o));
  };
  const trueTurn = (THREE, date) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -OBLIQUITY)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), siderealAngle(date)));

  function auroraTexture(THREE, grid) {
    const bytes = Uint8Array.from(atob(grid), (c) => c.charCodeAt(0));
    const c = document.createElement("canvas");
    c.width = 360; c.height = 181;
    const g = c.getContext("2d"), img = g.createImageData(360, 181);
    for (let row = 0; row < 181; row++) for (let x = 0; x < 360; x++) {
      const v = bytes[row * 360 + (x + 180) % 360] / 100, o = (row * 360 + x) * 4;   // the map starts at 180° W
      const hot = Math.max(0, v - 0.45) / 0.55;
      img.data[o] = 60 + 190 * hot; img.data[o + 1] = 255 - 130 * hot; img.data[o + 2] = 140 + 40 * hot;
      img.data[o + 3] = v < 0.03 ? 0 : Math.min(235, 40 + 420 * v);
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    return t;
  }

  function build(id, earth) {
    const { THREE } = studio(), r = earth.geometry.parameters.radius;
    const group = new THREE.Group();
    group.name = `studio-live-${id}`;
    if (id === "aurora") {
      const grid = state.parts.aurora?.data?.grid;
      if (!grid) return null;
      const map = auroraTexture(THREE, grid);
      // two thin shells give the light some height
      for (const [k, opacity] of [[1.024, 0.95], [1.036, 0.4]]) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r * k, 96, 64), new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        m.renderOrder = 6;
        group.add(m);
      }
    } else if (id === "clouds") {
      const day = state.parts.earth?.data?.globeDay;
      if (!day) return null;
      const map = new THREE.TextureLoader().load(picture(`globe-${day}`), undefined, undefined, () => announce?.("Yesterday's clouds could not be loaded."));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      // the photo on the day side; at night it fades out, so the city lights of the globe stay
      const m = new THREE.Mesh(new THREE.SphereGeometry(r * 1.004, 96, 64), new DeepShaderMaterial({
        uniforms: { map: { value: map } }, transparent: true, depthWrite: false,
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vP;
          void main() { vUv = uv; vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }`,
        fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
          void main() { float sun = dot(normalize(vN), normalize(-vP)); vec3 c = texture2D(map, vUv).rgb;
            gl_FragColor = vec4(c * (0.35 + 0.95 * max(sun, 0.0)), smoothstep(-0.15, 0.1, sun)); }`,
      }));
      m.renderOrder = 5;
      group.add(m);
    } else {
      const list = state.parts.fireballs?.data?.list;
      if (!list) return null;
      const mat = new THREE.MeshBasicMaterial({ color: 0xffa24a, transparent: true, opacity: 0.9, toneMapped: false });
      for (const f of list) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r * Math.min(0.05, 0.012 + 0.008 * Math.cbrt(f.kt || 0.1)), 12, 8), mat);
        m.position.copy(onGlobe(THREE, f.lat, f.lon, r * 1.02));
        group.add(m);
      }
    }
    return group;
  }

  function drop(id) {
    const g = state.meshes?.get(id);
    if (!g) return;
    g.removeFromParent();
    g.traverse((m) => { m.geometry?.dispose(); (m.material?.map || m.material?.uniforms?.map?.value)?.dispose(); m.material?.dispose(); });
    state.meshes.delete(id);
  }
  function rebuild(id) { if (state.layers.has(id)) { drop(id); tick(); } }

  function tick() {
    const S = studio(), earth = S?.meshFor("earth");
    if (!earth) return;
    if (!state.layers.size) return;
    const date = app().getEpoch(), away = Math.abs(date - Date.now());
    if (state.held !== earth) { state.held = earth; state.before = earth.rotation.clone(); }
    earth.quaternion.copy(trueTurn(S.THREE, date));
    for (const id of state.layers) {
      let g = state.meshes.get(id);
      if (!g) { g = build(id, earth); if (!g) continue; state.meshes.set(id, g); }
      if (g.parent !== earth) earth.add(g);            // the scene makes a new Earth when the date changes
      g.visible = away <= LAYERS[id].span;
      if (!g.visible && !state.hidden.has(id)) { state.hidden.add(id); announce?.(`${LAYERS[id].name}: hidden, because the atlas date is not today`); }
      if (g.visible) state.hidden.delete(id);
    }
    // the drawn cloud layer would cover the real clouds
    const real = state.meshes.get("clouds")?.visible;
    for (const c of earth.children) if (c.userData.isCloudLayer && (real || c.userData.liveHidden)) { c.visible = !real; c.userData.liveHidden = Boolean(real); }
  }

  async function setLayer(id, on) {
    if (on === state.layers.has(id)) return;
    if (on) {
      state.layers.add(id);
      state.meshes ??= new Map();
      state.hook ??= studio()?.addFrameHook(tick);
      const part = id === "clouds" ? "earth" : id;
      if (!state.parts[part]) await load(part);
      schedule();
    } else {
      state.layers.delete(id);
      drop(id);
      if (id === "clouds") state.held?.children.forEach((c) => { if (c.userData.liveHidden) { c.visible = true; c.userData.liveHidden = false; } });
      if (!state.layers.size) { state.hook?.(); state.hook = null; if (state.held) state.held.rotation.copy(state.before); state.held = null; }
    }
    panel.querySelector(`[data-layer="${id}"]`).setAttribute("aria-pressed", String(state.layers.has(id)));
  }

  // ── asteroids on the watch list ─────────────────────────────────────────
  async function showDates(b) {
    const box = b.closest("li").querySelector(".sn-dates"), open = box.hidden;
    box.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
    if (!open || box.firstChild) return;
    box.innerHTML = `<p>Loading…</p>`;
    let d;
    try { d = await (await fetch(`/api/live/risk?des=${encodeURIComponent(b.dataset.dates)}`)).json(); } catch { d = { error: "The Studio's server did not answer." }; }
    if (d.removed) { box.innerHTML = `<p>JPL took it off the list on ${esc(dayOf(d.removed))}: new sightings ruled out a hit.</p>`; return; }
    if (!d.dates?.length) { box.innerHTML = `<p class="sn-warn">${esc(d.error || "JPL has no dates for it at the moment.")}</p>`; return; }
    const day = (t) => { const [y, m, dd] = t.split("-"); return `${parseInt(dd, 10)} ${new Date(Date.UTC(2000, m - 1, 1)).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} ${y}`; };
    box.innerHTML = `<table><thead><tr><th>Date (UTC)</th><th>Chance</th></tr></thead><tbody>${d.dates.slice(0, 5).map((r) => `<tr><td>${esc(day(r.date))}</td><td>${chanceText(r.chance)}</td></tr>`).join("")}</tbody></table>
      <p>${d.dates.length > 5 ? `The five likeliest of ${fmt(d.dates.length)} dates. ` : ""}${d.observations ? `Worked out from ${fmt(d.observations)} sightings.` : ""}</p>`;
  }
  async function showOrbit(des) {
    if (state.risk) missions?.dropPath("risk");
    const same = state.risk?.des === des;
    state.risk = null;
    if (!same) {
      const r = state.parts.risk.data.list.find((x) => x.des === des);
      announce?.(`Asking JPL for the orbit of ${r.name}`);
      let d;
      try { d = await (await fetch(`/api/live/risk-path?des=${encodeURIComponent(des)}`)).json(); } catch { d = {}; }
      if (!d.points?.length) { announce?.(d.error || `JPL gave no orbit for ${r.name}`); draw("risk"); return; }
      state.risk = { des };
      closeOverlay(panel);
      missions.drawPath({ id: "risk", name: r.name, color: "#ffb86b", points: d.points, note: "asteroid" });
      announce?.(`${r.name}: its way round the Sun, from JPL Horizons. The planets are drawn far larger than they are.`);
    }
    draw("risk");
  }

  /** Go to the 3D Earth at this moment, above a place. The panel closes, because it blurs the view behind it. */
  function flyAbove(lat, lon) {
    closeOverlay(panel);
    if (app().getMode?.() !== "solar") app().setAtlasMode("solar", false);
    if (Math.abs(app().getEpoch() - Date.now()) > 60e3) app().setEpoch(new Date());
    setTimeout(() => {
      const S = studio(), earth = S?.meshFor("earth");
      if (!earth) return;
      const r = earth.geometry.parameters.radius;
      const out = onGlobe(S.THREE, lat, lon, r * 4.2).applyQuaternion(trueTurn(S.THREE, app().getEpoch()));
      S.setLimits(0.002, 1400);
      S.flyTo(earth.position.clone().add(out), earth.position.clone(), 1800);
    }, 700);
  }
  /** The longitude where it is midnight now, and where it is noon. */
  const midnight = () => { const d = new Date(); return ((540 - (d.getUTCHours() + d.getUTCMinutes() / 60) * 15) % 360) - 180; };
  const noon = () => (midnight() + 360) % 360 - 180;

  panel.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) return closeOverlay(panel);
    if (b.dataset.layer) {
      const id = b.dataset.layer, on = !state.layers.has(id);
      await setLayer(id, on);
      if (on) id === "aurora" ? flyAbove(58, midnight()) : flyAbove(15, noon());
      return;
    }
    if (b.dataset.fly) { await setLayer("aurora", true); return flyAbove(58, midnight()); }
    if (b.dataset.sun) { state.sun = b.dataset.sun; return draw("sun"); }
    if (b.dataset.earth) { state.earth += Number(b.dataset.earth); return draw("earth"); }
    if (b.dataset.read) return window.__antarikshaVoice?.speakCard(b.dataset.read);
    if (b.hasAttribute("data-risk-all")) { state.riskAll = !state.riskAll; return draw("risk"); }
    if (b.dataset.dates) return showDates(b);
    if (b.dataset.orbit) return showOrbit(b.dataset.orbit);
    if (b.hasAttribute("data-all")) { state.all = !state.all; return draw("asteroids"); }
    if (b.dataset.fireball) {
      const f = state.parts.fireballs.data.list[Number(b.dataset.fireball)];
      await setLayer("fireballs", true);
      flyAbove(f.lat, f.lon);
    }
  });
  panel.addEventListener("error", (e) => {
    if (e.target.matches?.(".sn-photo img")) e.target.closest(".sn-photo").outerHTML = `<p class="sn-warn">This picture could not be loaded. Check the internet connection.</p>`;
  }, true);

  PARTS.forEach(draw);
  const api = {
    element: panel,
    async open(part) {
      openOverlay(panel);
      const show = () => part && panel.classList.contains("is-open") && card(part)?.scrollIntoView({ block: "start" });
      const loaded = refresh();
      show();
      await loaded;   // the cards above it have grown meanwhile
      show();
    },
    setLayer,
    get layers() { return [...state.layers]; },
  };
  window.__antarikshaSpaceNow = api;
  return api;
}
