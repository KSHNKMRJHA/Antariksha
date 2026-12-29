// The clock of the Studio. Time runs without steps: positions for a stretch ahead come from the
// JPL files in one answer (/api/track) and every picture is drawn between two of them. Moons run on
// along their own orbits (/api/moons), satellites on theirs, and both are set right again by the
// server every so often. When time stops, every number on the screen is worked out anew for that moment.
export const LO = Date.UTC(1850, 0, 1), HI = Date.UTC(2150, 11, 31);
export const RATES = [
  [1, "Real time"], [60, "1 minute a second"], [600, "10 minutes a second"], [3600, "1 hour a second"], [21600, "6 hours a second"],
  [86400, "1 day a second"], [604800, "1 week a second"], [2592000, "1 month a second"], [31557600, "1 year a second"], [315576000, "10 years a second"],
  [-3600, "1 hour back a second"], [-86400, "1 day back a second"], [-2592000, "1 month back a second"], [-31557600, "1 year back a second"],
];
const link = window.__antarikshaLink, app = () => window.__antariksha, scene = () => app()?.scene;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), DAY = 864e5;

let t = Date.now(), rate = 1, playing = true, dragging = false, live = true;   // live: follows the real clock
let last = 0, syncedAt = 0, syncT = 0;
const watchers = new Set();
const tell = (what) => watchers.forEach((f) => f(what));

// ── the stretch ahead ─────────────────────────────────────
let chunks = [], asking = 0, wantAt = null, gen = 0, took = 0.2;
const model = () => app()?.getModel?.() || "spice";
const range = () => model() === "kepler" ? [LO, Date.UTC(2050, 11, 31)] : [LO, HI];   // the quick formulas are made for 1800 to 2050
const stepFor = () => clamp(Math.abs(rate) * 0.25, 3600, (Math.abs(rate) > 1e8 ? 16 : 4) * 86400);   // seconds; four days still draw Mercury's orbit smoothly; at ten years a second it goes round 41 times a second
async function ask(start, step, count) {
  asking++;
  const g = gen, key = model();
  try {
    const d = await (await link.ask(`/api/track?start=${Math.round(start)}&step=${step}&count=${count}&model=${key}`)).json();
    if (g !== gen || !d.samples) return null;
    d.index = new Map(d.ids.map((id, i) => [id, i * 3]));
    return d;
  } catch { return null; } finally { asking--; }
}
const holds = (c) => c.times[0] <= t && t <= c.times.at(-1);
async function lookAhead() {
  if (asking || link.gone || app()?.getMode?.() !== "solar") return;
  const step = stepFor(), dir = Math.sign(rate) || 1, end = (c) => (dir > 0 ? c.times.at(-1) : c.times[0]), [first, final] = range();
  chunks = chunks.filter((c) => (end(c) - t) * dir >= 0);   // what lies behind the clock goes, what lies ahead stays
  const inside = (c, x) => c.times[0] <= x && x <= c.times.at(-1) && (end(c) - x) * dir > 0;
  let edge = t, next;   // the end of the unbroken stretch from here on
  while ((next = chunks.find((c) => inside(c, edge)))) edge = end(next);
  if (edge === t) { const soon = t + rate * 1000 * took; if (soon > first && soon < final) edge = soon; }   // nothing here yet: begin where the clock will be when the answer comes
  else if (Math.abs(edge - t) / 1000 / Math.max(1, Math.abs(rate)) > 2.5) return;
  if (dir > 0 ? edge >= final : edge <= first) return;   // the files end here
  const count = clamp(Math.ceil(Math.abs(rate) * 10 / step) + 4, 6, 200), from = dir > 0 ? edge - step * 2000 : edge - step * 1000 * (count - 2);
  const began = performance.now(), c = await ask(from, step, count);
  took = Math.min(1, (performance.now() - began) / 1000);
  if (c) chunks = [...chunks, c].slice(-40);
}
const out = [];
function between(c) {
  const T = c.times, n = T.length, s = (t - T[0]) / (T[1] - T[0] || 1), i = clamp(Math.floor(s), 0, n - 2), f = clamp((t - T[i]) / (T[i + 1] - T[i] || 1), 0, 1);
  const a = c.samples[Math.max(0, i - 1)], b = c.samples[i], d = c.samples[i + 1], e = c.samples[Math.min(n - 1, i + 2)];
  const edge0 = i === 0, edge1 = i + 2 > n - 1;
  for (let k = 0; k < b.length; k++) {   // Catmull-Rom: passes through every sample and keeps its speed
    const m0 = edge0 ? d[k] - b[k] : (d[k] - a[k]) / 2, m1 = edge1 ? d[k] - b[k] : (e[k] - b[k]) / 2, f2 = f * f, f3 = f2 * f;
    out[k] = (2 * f3 - 3 * f2 + 1) * b[k] + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * d[k] + (f3 - f2) * m1;
  }
  return out;
}
function place(ids, v) {
  const old = app().getPositions?.() || new Map();
  app().setPositions(ids.map((id, i) => { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; return { ...(old.get(id) || {}), id, x, y, z, distanceAu: Math.hypot(x, y, z) }; }), new Date(t));
}

// ── moons ─────────────────────────────────────────────────
let moons = null, moonAsk = false;
async function askMoons(at = t) {
  if (moonAsk || link.gone || window.__antarikshaStudio?.prefs?.moonEphemeris === false) return;
  moonAsk = true;
  try {
    const d = await (await link.ask(`/api/moons?epoch=${encodeURIComponent(new Date(at).toISOString())}&elements=1`)).json();
    if (d.systems) moons = { at, systems: d.systems };
  } catch { /* the moons keep their last places */ } finally { moonAsk = false; }
}
const TAU = Math.PI * 2;
function trueAnomaly(M, e) { let E = M + e * Math.sin(M); for (let i = 6; i--;) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)); }
/** Every moon at the moment t, turned along its own orbit from its last known place. */
function moonsNow() {
  if (!moons || !scene()?.setMoonEphemeris) return;
  const dt = (t - moons.at) / 1000, res = {};
  for (const [id, sys] of Object.entries(moons.systems)) {
    res[id] = { moons: sys.moons.filter((m) => m.major !== false && m.elements).map((m) => {
      const { e, m0Deg, periodDays } = m.elements, M0 = (m0Deg * Math.PI) / 180, turn = trueAnomaly((M0 + (TAU * dt) / (periodDays * 86400)) % TAU, e) - trueAnomaly(M0, e);
      const [x, y, z] = m.positionKm, [vx, vy, vz] = m.velocityKmS;
      let nx = y * vz - z * vy, ny = z * vx - x * vz, nz = x * vy - y * vx; const h = Math.hypot(nx, ny, nz) || 1; nx /= h; ny /= h; nz /= h;
      const c = Math.cos(turn), s = Math.sin(turn), spin = (a, b, d) => { const k = (nx * a + ny * b + nz * d) * (1 - c); return [a * c + (ny * d - nz * b) * s + nx * k, b * c + (nz * a - nx * d) * s + ny * k, d * c + (nx * b - ny * a) * s + nz * k]; };
      return { id: m.id, positionKm: spin(x, y, z), velocityKmS: spin(vx, vy, vz) };
    }) };
  }
  scene().setMoonEphemeris(res);
}

// ── satellites ────────────────────────────────────────────
let satAsked = 0;
function satellites(now) {
  const rec = app().getRecords?.();
  if (!rec?.length || !rec.epoch) return;
  const dt = (t - rec.epoch) / 1000;
  scene()?.advanceSatellites?.(dt);
  // SGP4 again after an hour in real time, or every few seconds of a fast clock
  if (Math.abs(dt) > Math.max(3600, Math.abs(rate) * 8) && now - satAsked > 6000) { satAsked = now; app().syncEpoch(new Date(t)); }
}

// ── running ───────────────────────────────────────────────
let lastPlace = 0, lastSay = 0, lastEvent = 0, drawnAt = NaN;
export function frame(now) {
  const dt = Math.min(0.5, (now - last) / 1000 || 0);
  last = now;
  if (!app()?.scene) return;
  if (playing && !dragging) {
    t = live && rate === 1 ? Date.now() : t + dt * 1000 * rate;
    const [first, final] = range();
    if (t <= first || t >= final) { t = clamp(t, first, final); setPlaying(false); }
  }
  const mode = app().getMode?.(), moved = t !== drawnAt, slow = Math.abs(rate) < 60 && !dragging;
  if (mode === "solar" && moved && (!slow || now - lastPlace > 1000)) {
    lastPlace = now;
    if (!dragging) lookAhead();
    const c = chunks.findLast(holds);
    if (c) { place(c.ids, between(c)); drawnAt = t; }
    if (moons) moonsNow();
    const drift = moons ? Math.abs(t - moons.at) / 1000 : Infinity;
    if (!dragging && drift > Math.max(43200, Math.abs(rate) * 3)) askMoons(t + rate * 300);
  } else if (mode === "satellites") { satellites(now); drawnAt = t; }
  if (moved && now - lastSay > 200) { lastSay = now; tell("time"); }
  if (moved && !slow && now - lastEvent > 400) { lastEvent = now; window.dispatchEvent(new CustomEvent("antariksha:positions", { detail: { epoch: new Date(t).toISOString(), running: true } })); }
  if (playing && slow && now - syncedAt > 60000 && mode === "solar") sync();
}
/** Work out everything on the cards for this moment. */
function sync(soon = 0) {
  clearTimeout(syncT);
  syncT = setTimeout(() => { syncedAt = performance.now(); app()?.syncEpoch?.(new Date(t)); }, soon);
}
function setPlaying(on) { if (playing === on) return; playing = on; if (!on) sync(30); tell("play"); }

export const clock = {
  get t() { return t; }, get date() { return new Date(t); }, get rate() { return rate; }, get playing() { return playing; }, get live() { return live && playing && rate === 1; }, get dragging() { return dragging; },
  name: () => RATES.find((r) => r[0] === rate)?.[1] || "",
  toggle() { if (!playing && live) live = Math.abs(Date.now() - t) < 5000; setPlaying(!playing); },
  play(r) { if (r !== undefined && r !== rate) { rate = r; gen++; chunks = []; if (r !== 1) live = false; } setPlaying(true); tell("rate"); },
  set(ms, { quiet } = {}) { t = clamp(ms, ...range()); live = Math.abs(t - Date.now()) < 2000; gen++; chunks = []; moons = null; drawnAt = NaN; sync(20); askMoons(); tell(quiet ? "time" : "jump"); },
  now() { rate = 1; live = true; clock.set(Date.now(), { quiet: true }); live = true; setPlaying(true); tell("rate"); },
  /** A drag along the timeline: planets follow the pointer, the numbers come when it is let go. */
  drag(ms) {
    if (!dragging) { dragging = true; gen++; chunks = []; if (!moons) askMoons(); }
    t = clamp(ms, ...range()); live = false; drawnAt = NaN; wantAt = t; tell("time"); chase();
  },
  release() { if (!dragging) return; dragging = false; wantAt = null; clock.set(t, { quiet: true }); },
  watch(f) { watchers.add(f); return () => watchers.delete(f); },
};
// while dragging: always one question on its way, for the newest place of the pointer
let chasing = false;
async function chase() {
  if (chasing || app()?.getMode?.() !== "solar") return;
  chasing = true;
  while (dragging && wantAt != null) {
    const at = wantAt; wantAt = null;
    const c = await ask(at, 60, 1);
    if (link.gone) break;
    if (c && dragging) { place(c.ids, c.samples[0]); moonsNow(); }
  }
  chasing = false;
}
window.__antarikshaClock = clock;
