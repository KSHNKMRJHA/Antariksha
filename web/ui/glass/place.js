// Your place on Earth: asked once at the first start and kept, and what rises and sets there.
import { $, I, frameWin, closeWin, toast, pickOne } from "/ui/glass/shell.js";
import { glass } from "/ui/glass/lens.js";
import { clock } from "/ui/glass/clock.js";
import { helio, moonKm } from "/ui/glass/turn.js";

const A = () => window.__antariksha, byId = (id) => document.getElementById(id), KEY = "antariksha.place.v1";
const list = () => [...byId("observerPreset").options].filter((o) => o.value !== "custom").map((o) => [o.value, o.textContent.split("·").slice(0, -1).join(",").replace(/\s+,/g, ",").trim()]);
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
/** The program follows the place that was chosen, today and at every later start. */
export function usePlace({ lat, lon, name }) {
  const preset = byId("observerPreset"), hit = [...preset.options].find((o) => { const [a, b] = o.value.split(",").map(Number); return Math.abs(a - lat) < 0.01 && Math.abs(b - lon) < 0.01; });
  if (hit) { preset.value = hit.value; preset.dispatchEvent(new Event("change", { bubbles: true })); }
  else { byId("observerLat").value = lat; byId("observerLon").value = lon; byId("observerLon").dispatchEvent(new Event("change", { bubbles: true })); }
  keep(name);
}
function keep(name) {
  const o = A().getObserver();
  glass.home = { lat: o.lat, lon: o.lon };
  try { localStorage.setItem(KEY, JSON.stringify({ lat: o.lat, lon: o.lon, name: name || o.name })); } catch { /* private window */ }
}
/** The name of the place that was chosen, "" before that. */
export const placeName = () => read()?.name || "";
/** The city that the clock of this PC points to; India's clock has no city of its own. */
function guess() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "", all = list(), city = zone.split("/").pop().replace(/_/g, " ");
  if (/Calcutta|Kolkata/.test(zone)) return all[0];
  return all.find(([, n]) => n.includes(city)) || null;
}
export function setupPlace() {
  const had = read(), g = had ? null : guess();
  if (g) { const p = byId("observerPreset"), [lat, lon] = g[0].split(",").map(Number); p.value = g[0]; p.dispatchEvent(new Event("change", { bubbles: true })); glass.home = { lat, lon }; }      // before "keep" listens: a guess is not kept as an answer
  for (const id of ["observerPreset", "observerLat", "observerLon"]) byId(id).addEventListener("change", () => setTimeout(keep, 30));
  if (had) return usePlace(had);
  setTimeout(askPlace, 1200);
}
export function askPlace() {
  const g = guess(), all = list();
  let now = g || all[0];
  const b = frameWin("place", "Where are you?", `<p class="lead">Day and night, rising times and eclipses then fit your place. It stays on this PC, and you can change it in Settings.</p>
    <div class="row"><span>City</span><button class="sel press" data-city><span></span>${I("down")}</button></div>
    <div class="row two"><label>Latitude<input class="field" type="number" step="0.01" min="-89.5" max="89.5"></label><label>Longitude<input class="field" type="number" step="0.01" min="-180" max="180"></label></div>
    <div class="btns"><button class="btn main press" data-yes>${I("check")}Use this place</button></div>`, 460, "home");
  const [lat, lon] = b.querySelectorAll("input"), name = $("[data-city] span", b);
  const paint = () => { [lat.value, lon.value] = now[0].split(","); name.textContent = now[1]; };
  $("[data-city]", b).onclick = (e) => pickOne(e.currentTarget, all, now[0], (v) => { now = all.find((x) => x[0] === v); paint(); });
  lat.oninput = lon.oninput = () => { name.textContent = "Other place"; };
  $("[data-yes]", b).onclick = () => { usePlace({ lat: Number(lat.value) || 0, lon: Number(lon.value) || 0, name: name.textContent }); closeWin("place"); toast(`Your place: ${name.textContent}`); };
  paint();
}

// ── when does it rise ─────────────────────────────────────
const RAD = Math.PI / 180, TILT = 23.4392911 * RAD, AU = 149597870.7;
/** Right ascension and declination as seen from the middle of the Earth, in degrees. */
export function direction(id, t) {
  const e = helio("earth", t), v = id === "moon" ? moonKm(t).map((k) => k / AU) : id === "sun" ? e.map((k) => -k) : helio(id, t).map((k, i) => k - e[i]);
  const y = v[1] * Math.cos(TILT) - v[2] * Math.sin(TILT), z = v[1] * Math.sin(TILT) + v[2] * Math.cos(TILT);
  return { ra: ((Math.atan2(y, v[0]) / RAD) + 360) % 360, dec: Math.atan2(z, Math.hypot(v[0], y)) / RAD };
}
const WORLDS = [["sun", "Sun"], ["moon", "Moon"], ["mercury", "Mercury"], ["venus", "Venus"], ["mars", "Mars"], ["jupiter", "Jupiter"], ["saturn", "Saturn"], ["uranus", "Uranus"], ["neptune", "Neptune"]];
/** Height above the horizon and compass direction, degrees. */
export function heightOf({ ra, dec }, t, { lat, lon }) {
  const d = t / 864e5 + 2440587.5 - 2451545, years = d / 365.25;
  // the sky's grid turns slowly (precession): from the year 2000 to the date
  ra += (46.12 + 20.04 * Math.sin(ra * RAD) * Math.tan(dec * RAD)) / 3600 * years; dec += 20.04 * Math.cos(ra * RAD) / 3600 * years;
  const h = (280.46061837 + 360.98564736629 * d + lon - ra) * RAD, f = lat * RAD, k = dec * RAD;
  const s = Math.sin(f) * Math.sin(k) + Math.cos(f) * Math.cos(k) * Math.cos(h);
  return { up: Math.asin(s) / RAD, way: ((Math.atan2(-Math.cos(k) * Math.sin(h), Math.sin(k) * Math.cos(f) - Math.cos(k) * Math.sin(f) * Math.cos(h)) / RAD) + 360) % 360 };
}
/** Rising, highest and setting on the local day of t, found by stepping through it. */
function dayOf(id, t, home) {
  const start = new Date(t); start.setHours(0, 0, 0, 0);
  const limit = id === "sun" ? -0.833 : id === "moon" ? 0.125 : -0.567, h = (x) => heightOf(direction(id, x), x, home).up - limit, out = { rise: null, set: null, top: null, high: -99 }, STEP = 6e5;
  const cross = (a, b) => { for (let i = 0; i < 14; i++) { const m = (a + b) / 2; (h(a) < 0) === (h(m) < 0) ? a = m : b = m; } return (a + b) / 2; };
  for (let a = +start, was = h(a), x = a + STEP; x <= +start + 864e5; x += STEP) { const now = h(x); if (was < 0 && now >= 0) out.rise ??= cross(x - STEP, x); if (was >= 0 && now < 0) out.set ??= cross(x - STEP, x); if (now > out.high) { out.high = now; out.top = x; } was = now; }
  return out;
}
const WAYS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"], hour = (t) => (t ? new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "none");
/** The same for the card of a world, so that the card and this window never say two things. null: not one of these worlds. */
window.__antarikshaDayOf = (id, t) => {
  if (!WORLDS.some(([w]) => w === id)) return null;
  const o = A().getObserver(), d = dayOf(id, t, { lat: o.lat, lon: o.lon });
  const none = d.rise || d.set ? "not this day" : d.high > 0 ? "up all day" : "below all day";
  return { rise: d.rise ? hour(d.rise) : none, top: hour(d.top), set: d.set ? hour(d.set) : none, high: Math.round(d.high), day: new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) };
};
/** The same as lines of words, for Tara. */
export function riseLines(t) {
  const o = A().getObserver(), home = { lat: o.lat, lon: o.lon };
  return [`${read() ? "" : "The user has not set a place yet, so these times are only for "}${o.name || "the place set in the Studio"}, ${new Date(t).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, by the clock of this PC`, ...WORLDS.map(([id, n]) => { const d = dayOf(id, t, home), now = heightOf(direction(id, t), t, home); return `${n}: rises ${hour(d.rise)}, highest ${hour(d.top)}, sets ${hour(d.set)}, now ${now.up > 0 ? `${Math.round(now.up)}° up in the ${WAYS[Math.round(now.way / 45) % 8]}` : "below the horizon"}`; })];
}
export function rise() {
  const o = A().getObserver(), saved = read(), home = { lat: o.lat, lon: o.lon };
  const b = frameWin("rise", "When does it rise?", `<p class="lead"></p><table class="rise"><thead><tr><th></th><th>Rises</th><th>Highest</th><th>Sets</th><th>Now</th><th></th></tr></thead><tbody>${WORLDS.map(([id, n]) => `<tr data-w="${id}"><th>${n}</th><td></td><td></td><td></td><td></td><td><button class="btn press">See it</button></td></tr>`).join("")}</tbody></table><div class="btns"><button class="btn press" data-place>${I("home")}Another place</button><button class="btn press" data-date>${I("history")}Another date</button></div>`, 660, "history");
  let drawn = "";
  const draw = () => {
    if (!b.isConnected || !$(".rise", b)) return clearInterval(timer);
    const t = clock.t, day = new Date(t).toDateString(), full = day !== drawn;
    if (full) { drawn = day; $(".lead", b).textContent = `${saved?.name || o.name}, ${new Date(t).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}. Times of the clock on this PC.`; }
    for (const [id] of WORLDS) {
      const c = b.querySelectorAll(`[data-w=${id}] td`), now = heightOf(direction(id, t), t, home);
      if (full) { const d = dayOf(id, t, home); c[0].textContent = hour(d.rise); c[1].textContent = hour(d.top); c[2].textContent = hour(d.set); }
      c[3].textContent = now.up > 0 ? `${Math.round(now.up)}° up, ${WAYS[Math.round(now.way / 45) % 8]}` : "below the horizon";
    }
  };
  const timer = setInterval(draw, 1000); draw();
  b.querySelectorAll("[data-w] button").forEach((x) => { x.onclick = () => window.__antarikshaShell.lookAt(x.closest("[data-w]").dataset.w); });
  $("[data-place]", b).onclick = askPlace; $("[data-date]", b).onclick = () => window.__antarikshaShell.win("date");
}
