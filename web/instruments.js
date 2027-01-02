// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Instruments (claude edition)
// One home for every meter & calculator: distance/light-time, sky geometry
// from Earth, world comparison, orbital mechanics, unit conversion.
// Uses the live epoch's positions (DE430/Kepler) via window.__antariksha.
// Every table can be copied or exported as CSV with provenance.
// ═══════════════════════════════════════════════════════════════════════════

const AU_KM = 149597870.7;
const C_KMS = 299792.458;
const G = 6.6743e-11;
const GM_SUN = 1.32712440018e20; // m^3 s^-2
const SOLAR_CONSTANT = 1361; // W m^-2 at 1 AU
const LY_KM = 9.4607304725808e12;
const PC_KM = 3.0856775814913673e13;
const DEG = 180 / Math.PI;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const app = () => window.__antariksha;

const fmt = {
  n(v, d = 3) {
    if (!Number.isFinite(v)) return "—";
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e9 || a < 1e-3)) return v.toExponential(d);
    return v.toLocaleString(undefined, { maximumFractionDigits: d });
  },
  duration(seconds) {
    if (!Number.isFinite(seconds)) return "—";
    const s = Math.abs(seconds);
    if (s < 60) return `${s.toFixed(2)} s`;
    if (s < 3600) return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
    if (s < 86400 * 365.25 * 2) return `${(s / 86400).toLocaleString(undefined, { maximumFractionDigits: 1 })} days`;
    return `${(s / (86400 * 365.25)).toLocaleString(undefined, { maximumFractionDigits: 2 })} years`;
  },
  angle(deg) {
    if (!Number.isFinite(deg)) return "—";
    if (deg >= 1) return `${deg.toFixed(3)}°`;
    if (deg * 60 >= 1) return `${(deg * 60).toFixed(2)}′`;
    return `${(deg * 3600).toFixed(2)}″`;
  },
};

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (v) => Math.hypot(v.x, v.y, v.z);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const angleBetween = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b) / (len(a) * len(b))))) * DEG;

function bodies() {
  return (app()?.getObjects?.() || []).filter((b) => b && b.id);
}
function positions() {
  return app()?.getPositions?.() || new Map();
}
function pos(id) {
  return id === "sun" ? { x: 0, y: 0, z: 0 } : positions().get(id);
}
function body(id) {
  return bodies().find((b) => b.id === id);
}
function epochLabel() {
  const e = app()?.getEpoch?.();
  return e ? `${e.toISOString().slice(0, 16).replace("T", " ")} UTC` : "current epoch";
}
function provenance() {
  return [
    ["# Antariksha"],
    [`# epoch: ${epochLabel()}`],
    [`# ephemeris: ${app()?.getModel?.() === "kepler" ? "Keplerian elements" : "JPL DE430 SPICE (Kepler fallback for small bodies)"}`],
    ["# frame: heliocentric J2000 ecliptic; distances geometric (no light-time correction)"],
    [`# exported: ${new Date().toISOString()}`],
  ];
}

// ── Tool definitions ───────────────────────────────────────────────────────
const TOOLS = [
  { id: "distance", name: "Distance", glyph: "" },
  { id: "sky", name: "Sky view", glyph: "" },
  { id: "worlds", name: "Worlds", glyph: "" },
  { id: "orbits", name: "Orbits", glyph: "" },
  { id: "units", name: "Units", glyph: "" },
  { id: "events", name: "Events", glyph: "" },
  { id: "almanac", name: "Almanac 1850–2150", glyph: "" },
  { id: "panchang", name: "Panchang", glyph: "" },
];

// ── Panchang (Indian luni-solar calendar elements) ─────────────────────────
// Positions are J2000-ecliptic; Lahiri (Chitrapaksha) ayanamsa at J2000 = 23.853°.
// Because the J2000 frame does not precess, sidereal longitude = λ(J2000) − 23.853°.
const AYANAMSA_J2000 = 23.853;
const NAKSHATRAS = ["Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishtha", "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"];
const RASHIS = ["Mesha", "Vrishabha", "Mithuna", "Karka", "Simha", "Kanya", "Tula", "Vrishchika", "Dhanu", "Makara", "Kumbha", "Meena"];
const TITHIS = ["Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami", "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi"];
const YOGAS = ["Vishkambha", "Priti", "Ayushman", "Saubhagya", "Shobhana", "Atiganda", "Sukarma", "Dhriti", "Shula", "Ganda", "Vriddhi", "Dhruva", "Vyaghata", "Harshana", "Vajra", "Siddhi", "Vyatipata", "Variyana", "Parigha", "Shiva", "Siddha", "Sadhya", "Shubha", "Shukla", "Brahma", "Indra", "Vaidhriti"];
const KARANAS = ["Bava", "Balava", "Kaulava", "Taitila", "Garaja", "Vanija", "Vishti"];
const VARAS = ["Ravivara (Sun)", "Somavara (Mon)", "Mangalavara (Tue)", "Budhavara (Wed)", "Guruvara (Thu)", "Shukravara (Fri)", "Shanivara (Sat)"];
const norm360 = (d) => ((d % 360) + 360) % 360;
const lon = (v) => norm360(Math.atan2(v.y, v.x) * DEG);

export function panchang() {
  const earth = pos("earth"), moon = pos("moon");
  if (!earth || !moon) return null;
  const sunTrop = lon({ x: -earth.x, y: -earth.y });
  const moonTrop = lon(sub(moon, earth));
  const elong = norm360(moonTrop - sunTrop);
  const sunSid = norm360(sunTrop - AYANAMSA_J2000), moonSid = norm360(moonTrop - AYANAMSA_J2000);
  const t = Math.floor(elong / 12);
  const paksha = t < 15 ? "Shukla (waxing)" : "Krishna (waning)";
  const tithi = t === 14 ? "Purnima (full moon)" : t === 29 ? "Amavasya (new moon)" : TITHIS[t % 15];
  const nIdx = Math.floor(moonSid / (360 / 27));
  const pada = Math.floor((moonSid % (360 / 27)) / (360 / 108)) + 1;
  const yoga = YOGAS[Math.floor(norm360(sunSid + moonSid) / (360 / 27))];
  const k = Math.floor(elong / 6);
  const karana = k === 0 ? "Kimstughna" : k >= 57 ? ["Shakuni", "Chatushpada", "Naga"][k - 57] : KARANAS[(k - 1) % 7];
  const obs = app()?.getObserver?.() || { lon: 0 };
  const epoch = app()?.getEpoch?.() || new Date();
  const localSolar = new Date(epoch.getTime() + (obs.lon / 15) * 3600e3);
  const illum = (1 - Math.cos(elong / DEG)) / 2;
  const synodic = 29.530589;
  const toFull = norm360(180 - elong) / 360 * synodic, toNew = norm360(360 - elong) / 360 * synodic;
  return {
    elong, sunSid, moonSid, tithiIndex: t, nakIndex: nIdx,
    rows: [
      ["Tithi", `${tithi} · ${t + 1}/30`],
      ["Paksha", paksha],
      ["Nakshatra (Moon)", `${NAKSHATRAS[nIdx]} · pada ${pada}`],
      ["Moon rashi (sidereal)", `${RASHIS[Math.floor(moonSid / 30)]} ${(moonSid % 30).toFixed(2)}°`],
      ["Sun rashi (solar month)", `${RASHIS[Math.floor(sunSid / 30)]} ${(sunSid % 30).toFixed(2)}°`],
      ["Yoga", yoga],
      ["Karana", karana],
      ["Vara (local mean time)", VARAS[localSolar.getUTCDay()]],
      ["Moon illuminated", `${(illum * 100).toFixed(1)} %`],
      ["Next Purnima / Amavasya", `in ${toFull.toFixed(1)} d / ${toNew.toFixed(1)} d (mean)`],
      ["Ayanamsa", `Lahiri, ${AYANAMSA_J2000}° at J2000 (J2000 frame, no precession needed)`],
    ],
  };
}

// ── Events (async: computed by the engine, cached per day + site) ───────────
const eventsCache = { key: "", eclipses: null, galilean: null, error: "", loading: false };
let rerender = () => {};
function loadEvents() {
  const epoch = app()?.getEpoch?.() || new Date();
  const obs = app()?.getObserver?.() || { lat: 0, lon: 0 };
  const key = `${epoch.toISOString().slice(0, 10)}|${obs.lat.toFixed(2)}|${obs.lon.toFixed(2)}`;
  if (eventsCache.key === key || eventsCache.loading) return;
  eventsCache.loading = true;
  const from = epoch.toISOString();
  const q = (path, params) => window.__antarikshaLink.ask(`${path}?${new URLSearchParams(params)}`).then((r) => r.json());
  Promise.all([
    q("/api/events/eclipses", { from: new Date(+epoch - 864e5).toISOString(), clock: new Date(+epoch).toISOString(), years: "6", lat: String(obs.lat), lon: String(obs.lon) }),
    q("/api/events/galilean", { from, days: "3" }),
  ]).then(([ecl, gal]) => {
    eventsCache.eclipses = ecl.error ? null : ecl;
    eventsCache.galilean = gal.error ? null : gal;
    eventsCache.error = ecl.error || gal.error || "";
  }).catch((err) => { eventsCache.error = String(err); })
    .finally(() => { eventsCache.key = key; eventsCache.loading = false; rerender(); });
}
// ── Almanac: every event in the DE430 window (1850–2150), served in pages ────
const ALMANAC_TYPES = [["solar", "Solar eclipses"], ["lunar", "Lunar eclipses"], ["transit", "Transits"], ["conjunction", "Conjunctions"], ["opposition", "Oppositions"]];
const almanac = { key: "", data: null, error: "", loading: false, building: null };
function almanacParams(extra = {}) {
  const obs = app()?.getObserver?.() || { lat: 0, lon: 0 };
  const types = ALMANAC_TYPES.map(([t]) => t).filter((t) => state.alTypes.includes(t));
  const p = { fromYear: String(state.alY0), toYear: String(state.alY1), types: types.join(","), limit: "100", offset: String(state.alPage * 100), ...extra };
  if (state.alTotal) p.kinds = "total,annular,hybrid,mercury,venus,great,venus-jupiter,mars,jupiter,saturn,uranus,neptune";
  if (state.alLocal) { p.lat = String(obs.lat); p.lon = String(obs.lon); }
  return p;
}
function loadAlmanac() {
  const params = almanacParams();
  const key = JSON.stringify(params);
  if (almanac.key === key || almanac.loading) return;
  almanac.loading = true;
  window.__antarikshaLink.ask(`/api/events/catalog?${new URLSearchParams(params)}`).then((r) => r.json()).then((d) => {
    if (d.building) {
      almanac.building = d.year || 1850;
      setTimeout(() => { almanac.key = ""; rerender(); }, 2500);
      return;
    }
    almanac.building = null;
    almanac.data = d.error ? null : d;
    almanac.error = d.error || "";
    almanac.key = key;
  }).catch((err) => { almanac.error = String(err); almanac.key = key; })
    .finally(() => { almanac.loading = false; rerender(); });
}
function almanacDetail(e) {
  if (e.type === "solar") return `${e.kind}${e.greatestEclipse ? ` · greatest ${e.greatestEclipse.latDeg}°, ${e.greatestEclipse.lonDeg}°` : ""}${e.greatestEclipse?.pathWidthKm ? ` · path ${e.greatestEclipse.pathWidthKm} km` : ""}`;
  if (e.type === "lunar") return `${e.kind}${e.umbralMagnitude != null ? ` · umbral mag ${e.umbralMagnitude}` : ""}`;
  if (e.type === "transit") return `${e.durationHours} h · ${e.separationArcsec}″ from Sun's centre`;
  if (e.type === "opposition") return `${e.distanceAu} AU · ${e.diameterArcsec}″${e.highlight ? " · perihelic (closest)" : ""}`;
  if (e.type === "conjunction") return `${e.separationDeg}° apart · ${e.elongationDeg}° from the Sun`;
  return "";
}
function almanacLocal(e) {
  const l = e.local;
  if (!l) return "";
  if (e.type === "solar" || e.type === "lunar") return eclipseLocal(e);
  return l.sunAltitudeDeg != null ? (l.sunAltitudeDeg < -6 ? "Night at your site" : l.sunAltitudeDeg > 0 ? "Daytime at your site" : "Twilight") : "";
}
const ALMANAC_FOCUS = { mercury: "mercury", venus: "venus", mars: "mars", jupiter: "jupiter", saturn: "saturn", uranus: "uranus", neptune: "neptune", great: "jupiter", "venus-jupiter": "venus" };

const two = (n) => String(n).padStart(2, "0"), MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** The clock of this PC, as on the bar below. Files that are saved keep UTC. */
const local = (iso) => { const d = new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso.replace(" ", "T")}Z`); return `${two(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`; };
const when = (iso) => iso ? iso.replace("T", " ").slice(0, 16) + " UTC" : "—";
function eclipseLocal(e) {
  const l = e.local;
  if (!l) return "";
  if (e.type === "lunar") return l.visible ? `Visible, Moon ${Math.round(l.moonAltitudeDeg)}° up` : "Moon below the horizon at the maximum";
  if (!l.kind) return l.reason === "Sun below the horizon" ? "Not visible, the Sun is down" : "Not visible from your place";
  const much = `${l.kind[0].toUpperCase()}${l.kind.slice(1)}, ${(l.obscuration * 100).toFixed(0)}% covered`;
  if (l.at) return `${much} at ${l.at}`;
  return l.visible ? `${much}, Sun ${Math.round(l.sunAltitudeDeg)}° up` : "Not visible, the Sun is down";
}

function bodyOptions(selected, { includeSun = true } = {}) {
  return bodies()
    .filter((b) => includeSun || b.id !== "sun")
    .map((b) => `<option value="${esc(b.id)}"${b.id === selected ? " selected" : ""}>${esc(b.name)}</option>`)
    .join("");
}

function table(headers, rows) {
  return `<table class="studio-table"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<${i === 0 ? "th scope=row" : "td"}>${esc(c)}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`).join("")}</tbody></table>`;
}

const state = { alY0: 1850, alY1: 2150, alTypes: ["solar", "lunar", "transit", "conjunction"], alTotal: false, alLocal: false, alPage: 0, tool: "distance", from: "earth", to: "mars", target: "jupiter", weight: 70, age: 30, a: 5.2, hFrom: "earth", hTo: "mars", unitValue: 1, unitFrom: "au", magDiff: 5 };
let lastExport = { headers: [], rows: [] };

const RENDER = {
  events() {
    loadEvents();
    const obs = app()?.getObserver?.();
    const site = obs ? `${esc(obs.name || "Custom")} (${obs.lat.toFixed(2)}°, ${obs.lon.toFixed(2)}°)` : "observer";
    if (eventsCache.loading && !eventsCache.eclipses) return `<p class="studio-note">Computing eclipses and Jupiter-moon events with DE430…</p>`;
    if (eventsCache.error && !eventsCache.eclipses) return `<p class="studio-note">Events unavailable: ${esc(eventsCache.error)}</p>`;
    const ecl = eventsCache.eclipses?.events || [];
    const gal = eventsCache.galilean?.events || [];
    const at = +(app()?.getEpoch?.() || Date.now()), running = (e) => e.begins && Date.parse(e.begins) <= at && at < Date.parse(e.ends);   // the list starts a day earlier, so "now" is judged here
    const eclRows = ecl.map((e) => [running(e) ? `Now, until ${local(e.ends).slice(-5)}` : local(e.maximum), `${e.type === "solar" ? "Solar" : "Lunar"} ${e.kind}`, eclipseLocal(e)]);
    lastExport = {
      headers: ["Maximum (UTC)", "Type", "Kind", "Magnitude/gamma", "Greatest eclipse / sub-lunar point", `Local (${obs?.name || "site"})`],
      rows: ecl.map((e) => [e.maximum, e.type, e.kind, e.type === "lunar" ? e.umbralMagnitude : e.gamma,
        e.type === "solar" ? `${e.greatestEclipse.latDeg}, ${e.greatestEclipse.lonDeg}` : `${e.subLunarPoint.latDeg}, ${e.subLunarPoint.lonDeg}`, eclipseLocal(e)]),
    };
    return `
      <h3 class="studio-subhead">Eclipses · next 6 years · seen from ${site}</h3>
      <table class="studio-table studio-events"><thead><tr><th>Date, your clock</th><th>Eclipse</th><th>From your site</th><th></th></tr></thead><tbody>
      ${eclRows.map((r, i) => `<tr${Math.abs(Date.parse(ecl[i].maximum) - state.went) < 6e4 ? ' aria-current="true"' : ""} class="${ecl[i].local?.visible ? "is-visible" : ""}"><th scope="row">${esc(r[0])}</th><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td><button type="button" class="studio-chip" data-goto="${esc(ecl[i].maximum)}" data-focus="${ecl[i].type === "solar" ? "earth" : "moon"}" title="Set time to maximum eclipse">Go</button></td></tr>`).join("")}
      </tbody></table>
      <p class="studio-note">Worked out from the JPL positions, right to about a minute. Highlighted rows can be seen from your place. Change it in Settings, Your place. For every event from 1850 to 2150 open <button type="button" class="studio-chip" data-tool="almanac">Almanac</button>.</p>
      <h3 class="studio-subhead">Jupiter's moons · next 3 days</h3>
      ${gal.length ? `<table class="studio-table studio-events"><thead><tr><th>Your clock</th><th>Moon</th><th>Event</th><th></th></tr></thead><tbody>
      ${gal.map((g) => `<tr><th scope="row">${esc(local(g.utc))}</th><td>${esc(g.moon)}</td><td>${esc(g.event)} ${g.phase === "start" ? "begins" : "ends"}${g.jupiterElongationDeg < 15 ? " · near Sun" : ""}</td><td><button type="button" class="studio-chip" data-goto="${esc(g.utc)}" data-focus="jupiter" title="Jump there">Go</button></td></tr>`).join("")}
      </tbody></table>` : `<p class="studio-note">None of Jupiter's four big moons does anything in this time.</p>`}
      <p class="studio-note">Transit = moon crosses Jupiter's disc · Shadow transit = its shadow does · Occultation = hidden behind Jupiter · Eclipse = in Jupiter's shadow.</p>`;
  },

  almanac() {
    loadAlmanac();
    const d = almanac.data;
    const centuries = [[1850, 1899], [1900, 1949], [1950, 1999], [2000, 2049], [2050, 2099], [2100, 2150], [1850, 2150]];
    const head = `
      <div class="studio-almanac-filters">
        <div class="studio-actions" role="group" aria-label="Event types">${ALMANAC_TYPES.map(([t, n]) => `<button type="button" class="studio-chip" data-al-type="${t}" aria-pressed="${state.alTypes.includes(t)}">${n}${d?.counts?.[t] ? ` <small>${d.counts[t].toLocaleString()}</small>` : ""}</button>`).join("")}</div>
        <div class="studio-actions">
          <label class="studio-inline">From <input class="studio-input" type="number" min="1850" max="2150" data-k="alY0" value="${state.alY0}"></label>
          <label class="studio-inline">to <input class="studio-input" type="number" min="1850" max="2150" data-k="alY1" value="${state.alY1}"></label>
          ${centuries.map(([a, b]) => `<button type="button" class="studio-chip" data-al-range="${a}-${b}" aria-pressed="${state.alY0 === a && state.alY1 === b}">${a === 1850 && b === 2150 ? "All 300 years" : `${a}–${b}`}</button>`).join("")}
        </div>
        <div class="studio-actions">
          <button type="button" class="studio-chip" data-al-total aria-pressed="${state.alTotal}">Only the big ones (total/annular, transits, great conjunctions)</button>
          <button type="button" class="studio-chip" data-al-local aria-pressed="${state.alLocal}">Visibility from my site</button>
        </div>
      </div>`;
    if (almanac.building) return `${head}<p class="studio-note">Building the 1850–2150 almanac with DE430 (one time, cached on disk): reached ${almanac.building}…</p>`;
    if (!d && almanac.loading) return `${head}<p class="studio-note">Loading…</p>`;
    if (!d) return `${head}<p class="studio-note">Almanac unavailable${almanac.error ? `: ${esc(almanac.error)}` : ""}.</p>`;
    const rows = d.events;
    lastExport = {
      headers: ["Maximum (UTC)", "Event", "Details", "Local"],
      rows: rows.map((e) => [e.maximum, e.title || `${e.type} ${e.kind}`, almanacDetail(e), almanacLocal(e)]),
    };
    const pages = Math.max(1, Math.ceil(d.total / 100));
    return `${head}
      <h3 class="studio-subhead">${d.total.toLocaleString()} events · ${state.alY0}–${state.alY1} · page ${state.alPage + 1} of ${pages}</h3>
      <table class="studio-table studio-events"><thead><tr><th>Date, your clock</th><th>Event</th><th>Details</th>${state.alLocal ? "<th>From your site</th>" : ""}<th></th></tr></thead><tbody>
      ${rows.map((e) => `<tr class="${e.local?.visible ? "is-visible" : ""}${e.highlight || e.kind === "total" || e.type === "transit" || e.kind === "great" ? " is-star" : ""}"><th scope="row">${esc(local(e.maximum))}</th><td>${esc(e.title || e.type)}</td><td>${esc(almanacDetail(e))}</td>${state.alLocal ? `<td>${esc(almanacLocal(e))}</td>` : ""}<td><button type="button" class="studio-chip" data-goto="${esc(e.maximum)}" ${ALMANAC_FOCUS[e.kind] ? `data-focus="${ALMANAC_FOCUS[e.kind]}"` : e.type === "solar" || e.type === "lunar" ? `data-focus="moon"` : ""} title="Set the atlas clock to this moment">Go</button></td></tr>`).join("")}
      </tbody></table>
      <div class="studio-actions">
        <button type="button" class="studio-btn" data-al-page="-1" ${state.alPage === 0 ? "disabled" : ""}>‹ Earlier</button>
        <button type="button" class="studio-btn" data-al-page="1" ${state.alPage >= pages - 1 ? "disabled" : ""}>Later ›</button>
        <button type="button" class="studio-btn" data-al-export>Export all ${d.total.toLocaleString()} as CSV</button>
      </div>
      <p class="studio-note">${esc(d.model)}. Eclipses, transits of Mercury and Venus, oppositions of Mars–Neptune, Jupiter–Saturn great conjunctions and close Venus–Jupiter pairings over the full DE430 window. Times ±1–2 min.</p>`;
  },

  panchang() {
    const p = panchang();
    if (!p) return `<p class="studio-note">Needs Earth and Moon positions at this epoch.</p>`;
    lastExport = { headers: ["Element", "Value"], rows: p.rows };
    const ring = Array.from({ length: 27 }, (_, i) => {
      const a0 = (i * 360) / 27 - 90, a1 = ((i + 1) * 360) / 27 - 90;
      const r = 92, r2 = 70, f = (a, rr) => `${(110 + rr * Math.cos(a / DEG)).toFixed(1)},${(110 + rr * Math.sin(a / DEG)).toFixed(1)}`;
      return `<path d="M${f(a0, r2)} L${f(a0, r)} A${r},${r} 0 0 1 ${f(a1, r)} L${f(a1, r2)} A${r2},${r2} 0 0 0 ${f(a0, r2)}Z" class="${i === p.nakIndex ? "is-now" : ""}"><title>${NAKSHATRAS[i]}</title></path>`;
    }).join("");
    const mark = (deg, cls, label) => { const a = deg - 90; return `<g class="${cls}"><circle cx="${110 + 81 * Math.cos(a / DEG)}" cy="${110 + 81 * Math.sin(a / DEG)}" r="7"/><text x="${110 + 52 * Math.cos(a / DEG)}" y="${114 + 52 * Math.sin(a / DEG)}" text-anchor="middle">${label}</text></g>`; };
    return `
      <figure class="studio-panchang"><svg viewBox="0 0 220 220" role="img" aria-label="Nakshatra wheel with the Sun and Moon">
        <g class="ring">${ring}</g>${mark(p.sunSid, "sun", "Sun")}${mark(p.moonSid, "moon", "Moon")}
        <text x="110" y="106" text-anchor="middle" class="big">${esc(p.rows[0][1].split(" · ")[0])}</text>
        <text x="110" y="124" text-anchor="middle">${esc(NAKSHATRAS[p.nakIndex])}</text>
      </svg><figcaption>27 nakshatras of 13°20′ on the sidereal ecliptic</figcaption></figure>
      ${table(["Element", "Value"], p.rows)}
      <p class="studio-note">Geocentric and computed for this instant. Traditional panchangs fix the day at local sunrise, so check a local almanac for ritual timing.</p>`;
  },

  distance() {
    const a = pos(state.from), b = pos(state.to);
    let rows = [];
    if (a && b && state.from !== state.to) {
      const au = len(sub(a, b));
      const km = au * AU_KM;
      const lt = km / C_KMS;
      rows = [
        ["Distance", `${fmt.n(au, 6)} AU`],
        ["", `${fmt.n(km, 0)} km`],
        ["", `${fmt.n(km / LY_KM, 9)} light-years`],
        ["Light / radio one-way", fmt.duration(lt)],
        ["Radio round trip (ping)", fmt.duration(lt * 2)],
        ["At 100 km/h (car)", fmt.duration(km / (100 / 3600))],
        ["At 900 km/h (airliner)", fmt.duration(km / (900 / 3600))],
        ["At 17 km/s (Voyager 1)", fmt.duration(km / 17)],
        ["At 191 km/s (Parker Solar Probe peak)", fmt.duration(km / 191)],
      ];
      const tb = body(state.to);
      if (tb?.radiusKm) rows.push([`Angular size of ${tb.name} from ${body(state.from)?.name}`, fmt.angle(2 * Math.atan(tb.radiusKm / km) * DEG)]);
    }
    lastExport = { headers: ["Quantity", "Value"], rows };
    return `
      <div class="studio-row"><span>From</span><select class="studio-input" data-k="from">${bodyOptions(state.from)}</select></div>
      <div class="studio-row"><span>To</span><select class="studio-input" data-k="to">${bodyOptions(state.to)}</select></div>
      ${rows.length ? table(["Quantity", "Value"], rows) : `<p class="studio-footnote">Choose two different objects. Positions come from the current epoch.</p>`}
      <p class="studio-footnote">Straight-line geometric distance at ${esc(epochLabel())}. Travel times ignore orbital mechanics; see Orbits for real transfers.</p>`;
  },

  sky() {
    const earth = pos("earth"), t = pos(state.target), tb = body(state.target);
    let rows = [];
    if (earth && t && tb && state.target !== "earth") {
      const geo = sub(t, earth); // Earth -> target
      const dAU = len(geo);
      const sunToTarget = len(t);
      const elong = angleBetween(geo, sub({ x: 0, y: 0, z: 0 }, earth));
      const phase = state.target === "sun" ? 0 : angleBetween(sub(earth, t), sub({ x: 0, y: 0, z: 0 }, t));
      const illum = (1 + Math.cos(phase / DEG)) / 2;
      rows = [
        ["Distance from Earth", `${fmt.n(dAU, 6)} AU · ${fmt.n(dAU * AU_KM, 0)} km`],
        ["Light-time to Earth", fmt.duration((dAU * AU_KM) / C_KMS)],
        ["Apparent diameter", tb.radiusKm ? fmt.angle(2 * Math.atan(tb.radiusKm / (dAU * AU_KM)) * DEG) : "—"],
        ["Elongation from Sun", state.target === "sun" ? "—" : `${elong.toFixed(2)}° ${elong < 15 ? "(too close to Sun to observe)" : elong > 165 ? "(near opposition: best viewing)" : ""}`],
        ["Phase angle (Sun–object–Earth)", state.target === "sun" ? "—" : `${phase.toFixed(2)}°`],
        ["Illuminated fraction", state.target === "sun" ? "100%" : `${(illum * 100).toFixed(1)}%`],
        ["Distance from Sun", `${fmt.n(sunToTarget, 6)} AU`],
        ["Sunlight intensity there", state.target === "sun" ? "—" : `${fmt.n(SOLAR_CONSTANT / (sunToTarget * sunToTarget), 2)} W/m² (${fmt.n(100 / (sunToTarget * sunToTarget), 2)}% of Earth's)`],
        ["Sunlight travel time there", state.target === "sun" ? "—" : fmt.duration((sunToTarget * AU_KM) / C_KMS)],
      ];
    }
    lastExport = { headers: ["Quantity", "Value"], rows };
    return `
      <div class="studio-row"><span>Object</span><select class="studio-input" data-k="target">${bodyOptions(state.target)}</select></div>
      ${rows.length ? table(["As seen from Earth", "Value"], rows) : `<p class="studio-footnote">Apply an epoch to compute geometry.</p>`}
      <p class="studio-footnote">Geocentric geometry from heliocentric vectors (no light-time or aberration correction). Accurate to well under a degree.</p>`;
  },

  worlds() {
    const list = bodies().filter((b) => b.massKg && b.radiusKm);
    const earth = body("earth");
    const rows = list.map((b) => {
      const R = b.radiusKm * 1000;
      const g = b.gravity || (G * b.massKg) / (R * R);
      const vesc = Math.sqrt((2 * G * b.massKg) / R) / 1000;
      const density = b.massKg / ((4 / 3) * Math.PI * R ** 3) / 1000;
      const weight = (state.weight * g) / 9.80665;
      const age = b.yearDays > 0 ? (state.age * 365.256) / b.yearDays : NaN;
      return [b.name, `${fmt.n(g, 2)} m/s²`, `${fmt.n(weight, 1)} kg`, Number.isFinite(age) ? fmt.n(age, 2) : "—", `${fmt.n(vesc, 2)} km/s`, `${fmt.n(density, 2)} g/cm³`, b.dayHours ? `${fmt.n(Math.abs(b.dayHours), 1)} h${b.dayHours < 0 ? " (retro)" : ""}` : "—", earth ? `${fmt.n(b.radiusKm / earth.radiusKm, 3)}×` : "—"];
    });
    const headers = ["World", "Surface gravity", `Your ${state.weight} kg feels like`, `Your age (${state.age} Earth yr)`, "Escape velocity", "Mean density", "Day length", "Size vs Earth"];
    lastExport = { headers, rows };
    return `
      <div class="studio-row"><label for="insW">Your mass (kg)</label><input id="insW" class="studio-input studio-num" type="number" min="1" max="500" step="1" value="${state.weight}" data-k="weight"></div>
      <div class="studio-row"><label for="insA">Your age (Earth years)</label><input id="insA" class="studio-input studio-num" type="number" min="1" max="150" step="1" value="${state.age}" data-k="age"></div>
      <div class="studio-table-wrap">${table(headers, rows)}</div>
      <p class="studio-footnote">"Feels like" = the scale reading in Earth kilograms. Gas giants have no solid surface; values are at the 1-bar level.</p>`;
  },

  orbits() {
    const a = Number(state.a);
    const T = Math.sqrt(a ** 3); // years, around the Sun
    const vcirc = Math.sqrt(GM_SUN / (a * AU_KM * 1000)) / 1000;
    const kepler = [
      ["Semi-major axis", `${fmt.n(a, 4)} AU`],
      ["Orbital period (Kepler III)", `${fmt.n(T, 4)} years · ${fmt.n(T * 365.256, 1)} days`],
      ["Circular orbital speed", `${fmt.n(vcirc, 3)} km/s`],
      ["Solar escape speed there", `${fmt.n(vcirc * Math.SQRT2, 3)} km/s`],
    ];
    const A = body(state.hFrom), B = body(state.hTo);
    let hohmann = [];
    if (A?.distanceAu && B?.distanceAu && A.id !== B.id) {
      const r1 = A.distanceAu * AU_KM * 1000, r2 = B.distanceAu * AU_KM * 1000;
      const at = (r1 + r2) / 2;
      const v1 = Math.sqrt(GM_SUN / r1), v2 = Math.sqrt(GM_SUN / r2);
      const dv1 = Math.abs(Math.sqrt(GM_SUN / r1) * (Math.sqrt((2 * r2) / (r1 + r2)) - 1));
      const dv2 = Math.abs(Math.sqrt(GM_SUN / r2) * (1 - Math.sqrt((2 * r1) / (r1 + r2))));
      const tTransfer = Math.PI * Math.sqrt(at ** 3 / GM_SUN);
      const T1 = 2 * Math.PI * Math.sqrt(r1 ** 3 / GM_SUN), T2 = 2 * Math.PI * Math.sqrt(r2 ** 3 / GM_SUN);
      const synodic = Math.abs(1 / (1 / T1 - 1 / T2));
      const phase = (Math.PI - (2 * Math.PI * tTransfer) / T2) * DEG;
      let current = "—";
      const pa = pos(A.id), pb = pos(B.id);
      if (pa && pb) {
        let d = (Math.atan2(pb.y, pb.x) - Math.atan2(pa.y, pa.x)) * DEG;
        d = ((d % 360) + 540) % 360 - 180;
        current = `${d.toFixed(1)}° (launch when ≈ ${(((phase % 360) + 540) % 360 - 180).toFixed(1)}°)`;
      }
      hohmann = [
        ["Departure burn Δv₁ (heliocentric)", `${fmt.n(dv1 / 1000, 3)} km/s`],
        ["Arrival burn Δv₂ (heliocentric)", `${fmt.n(dv2 / 1000, 3)} km/s`],
        ["Total Δv (Sun-centred, excl. planet gravity wells)", `${fmt.n((dv1 + dv2) / 1000, 3)} km/s`],
        ["Transfer time", fmt.duration(tTransfer)],
        ["Launch-window repeat (synodic period)", fmt.duration(synodic)],
        ["Required phase angle (target ahead)", `${phase.toFixed(1)}°`],
        ["Current phase angle", current],
        ["Orbital speeds", `${A.name} ${fmt.n(v1 / 1000, 2)} km/s · ${B.name} ${fmt.n(v2 / 1000, 2)} km/s`],
      ];
    }
    lastExport = { headers: ["Quantity", "Value"], rows: [...kepler, ...hohmann.map(([k, v]) => [`Hohmann ${A?.name}→${B?.name}: ${k}`, v])] };
    return `
      <h3 class="studio-subhead">Kepler's third law · around the Sun</h3>
      <div class="studio-row"><label for="insAu">Semi-major axis (AU)</label><input id="insAu" class="studio-input studio-num" type="number" min="0.01" max="100000" step="0.1" value="${a}" data-k="a"></div>
      ${table(["Quantity", "Value"], kepler)}
      <h3 class="studio-subhead">Hohmann transfer planner</h3>
      <div class="studio-row"><span>From</span><select class="studio-input" data-k="hFrom">${bodyOptions(state.hFrom, { includeSun: false })}</select></div>
      <div class="studio-row"><span>To</span><select class="studio-input" data-k="hTo">${bodyOptions(state.hTo, { includeSun: false })}</select></div>
      ${hohmann.length ? table(["Quantity", "Value"], hohmann) : `<p class="studio-footnote">Pick two different bodies.</p>`}
      <p class="studio-footnote">Ideal coplanar circular orbits at mean distance. Real missions add planetary escape/capture and gravity assists.</p>`;
  },

  units() {
    const units = {
      m: ["metres", 1e-3], km: ["kilometres", 1], re: ["Earth radii", 6371.0], rj: ["Jupiter radii", 69911], rs: ["Solar radii", 695700],
      ls: ["light-seconds", C_KMS], lm: ["light-minutes", C_KMS * 60], au: ["astronomical units", AU_KM], ly: ["light-years", LY_KM],
      pc: ["parsecs", PC_KM], kpc: ["kiloparsecs", PC_KM * 1e3], mpc: ["megaparsecs", PC_KM * 1e6],
    };
    const km = Number(state.unitValue) * units[state.unitFrom][1];
    const rows = Object.entries(units).map(([, [name, f]]) => [name, fmt.n(km / f, 6)]);
    const ratio = 10 ** (0.4 * Number(state.magDiff));
    lastExport = { headers: ["Unit", "Value"], rows: [...rows, [`Δ${state.magDiff} magnitudes brightness ratio`, fmt.n(ratio, 4)]] };
    return `
      <h3 class="studio-subhead">Distance converter</h3>
      <div class="studio-row"><input class="studio-input studio-num" type="number" step="any" value="${state.unitValue}" data-k="unitValue" aria-label="Value">
        <select class="studio-input" data-k="unitFrom" aria-label="Unit">${Object.entries(units).map(([k, [n]]) => `<option value="${k}"${k === state.unitFrom ? " selected" : ""}>${n}</option>`).join("")}</select></div>
      ${table(["Unit", "Value"], rows)}
      <h3 class="studio-subhead">Magnitude ↔ brightness</h3>
      <div class="studio-row"><label for="insMag">Magnitude difference</label><input id="insMag" class="studio-input studio-num" type="number" step="0.1" value="${state.magDiff}" data-k="magDiff"></div>
      ${table(["Quantity", "Value"], [["Brightness ratio", `${fmt.n(ratio, 4)}×`], ["Rule of thumb", "5 magnitudes = 100× brightness"]])}`;
  },
};

// ── Panel ──────────────────────────────────────────────────────────────────
export function createInstruments({ openOverlay, closeOverlay, announce }) {
  const panel = document.createElement("aside");
  panel.className = "studio-instruments studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "studioInstrumentsTitle");
  panel.setAttribute("tabindex", "-1");
  panel.setAttribute("inert", "");
  panel.innerHTML = `
    <header class="studio-sheet-head">
      <span class="studio-ins-emblem" aria-hidden="true"></span>
      <div><span class="studio-kicker">Observatory instruments</span><h2 id="studioInstrumentsTitle">Compare and measure</h2></div>
      <button type="button" class="studio-close" data-close aria-label="Close instruments">×</button>
    </header>
    <nav class="studio-tabs" role="tablist" aria-label="Instrument">${TOOLS.map((t) => `<button type="button" role="tab" data-tool="${t.id}" aria-selected="false"><span aria-hidden="true">${t.glyph}</span>${t.name}</button>`).join("")}</nav>
    <div class="studio-sheet-body" data-body role="tabpanel"></div>
    <footer class="studio-ins-foot">
      <span data-epoch></span>
      <span class="studio-actions" style="margin:0">
        <button type="button" class="studio-btn" data-copy>Copy</button>
        <button type="button" class="studio-btn is-primary" data-export>Save as table</button>
      </span>
    </footer>`;
  document.body.append(panel);
  const bodyEl = panel.querySelector("[data-body]");
  rerender = () => { if (panel.classList.contains("is-open") && (state.tool === "events" || state.tool === "almanac")) render(); };

  const TITLE = { events: "Eclipses and events", panchang: "Panchang", almanac: "Almanac, 1850 to 2150" };
  function render() {
    const title = TITLE[state.tool] || "Compare and measure"; panel.querySelector("h2").textContent = title; if (panel._gs) panel._gs.title = title;
    panel.querySelectorAll("[data-tool]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tool === state.tool)));
    const focusedKey = document.activeElement?.dataset?.k;
    bodyEl.innerHTML = RENDER[state.tool]();
    panel.querySelector("[data-epoch]").textContent = epochLabel();
    if (focusedKey) bodyEl.querySelector(`[data-k="${focusedKey}"]`)?.focus();
  }

  panel.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeOverlay(panel);
    if (t.dataset.tool) { state.tool = t.dataset.tool; return render(); }
    if (t.dataset.alType) {
      const ty = t.dataset.alType;
      state.alTypes = state.alTypes.includes(ty) ? state.alTypes.filter((x) => x !== ty) : [...state.alTypes, ty];
      state.alPage = 0;
      return render();
    }
    if (t.dataset.alRange) { [state.alY0, state.alY1] = t.dataset.alRange.split("-").map(Number); state.alPage = 0; return render(); }
    if (t.hasAttribute("data-al-total")) { state.alTotal = !state.alTotal; state.alPage = 0; return render(); }
    if (t.hasAttribute("data-al-local")) { state.alLocal = !state.alLocal; return render(); }
    if (t.dataset.alPage) { state.alPage = Math.max(0, state.alPage + Number(t.dataset.alPage)); return render(); }
    if (t.hasAttribute("data-al-export")) {
      (async () => {
        const all = [];
        for (let off = 0; ; off += 1000) {
          const r = await fetch(`/api/events/catalog?${new URLSearchParams(almanacParams({ limit: "1000", offset: String(off), lat: "", lon: "" }))}`);
          const d = await r.json();
          all.push(...(d.events || []));
          if (!d.events?.length || all.length >= d.total) break;
        }
        exportCsv(`almanac-${state.alY0}-${state.alY1}`, ["Maximum (UTC)", "Type", "Kind", "Event", "Details"], all.map((e) => [e.maximum, e.type, e.kind || "", e.title || "", almanacDetail(e)]));
        announce(`Exported ${all.length.toLocaleString()} events`);
      })();
      return;
    }
    if (t.dataset.goto) {
      state.went = Date.parse(t.dataset.goto);
      app()?.setEpoch?.(new Date(t.dataset.goto));
      if (t.dataset.focus) app()?.selectObject?.(t.dataset.focus);
      announce(`Time set to ${local(t.dataset.goto)}`);
      return;
    }
    if (t.hasAttribute("data-copy")) {
      const text = [lastExport.headers, ...lastExport.rows].map((r) => r.join("\t")).join("\n");
      navigator.clipboard?.writeText(`${text}\n(${epochLabel()})`).then(() => announce("Copied to clipboard"), () => announce("Clipboard unavailable"));
      return;
    }
    if (t.hasAttribute("data-export")) return exportCsv(`instruments-${state.tool}`, lastExport.headers, lastExport.rows);
  });
  const onField = (e) => {
    const k = e.target.dataset?.k;
    if (!k) return;
    state[k] = e.target.type === "number" ? Number(e.target.value) : e.target.value;
    if (k === "alY0" || k === "alY1") { state[k] = Math.min(2150, Math.max(1850, state[k] || 1850)); state.alPage = 0; if (e.type !== "change") return; }
    if (e.type === "change" || e.target.type === "number") render();
  };
  panel.addEventListener("change", onField);
  panel.addEventListener("input", (e) => { if (e.target.type === "number") onField(e); });
  window.addEventListener("antariksha:positions", () => { if (panel.classList.contains("is-open")) render(); });

  return {
    element: panel,
    open(tool) {
      if (tool && RENDER[tool]) state.tool = tool;
      render();
      openOverlay(panel, panel.querySelector(".studio-close"));
    },
  };
}

// ── CSV export with provenance ─────────────────────────────────────────────
export function exportCsv(name, headers, rows) {
  const q = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [...provenance().map((r) => r.join("")), headers.map(q).join(","), ...rows.map((r) => r.map(q).join(","))];
  downloadText(`antariksha-${name}-${new Date().toISOString().slice(0, 10)}.csv`, lines.join("\r\n"), "text/csv");
}

export function downloadText(filename, text, type = "text/plain") {
  const blob = new Blob(["\ufeff", text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export { provenance, epochLabel };
