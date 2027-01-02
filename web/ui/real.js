/* What is real and what is drawn: the small sums that several pictures share (scene.js, explorer.js, app.js). */

/** How bright the cities of the Earth are at a moment: dark before electric street lamps, the picture of 2012 to 2016 from then on.
    Between them nobody has measured the whole Earth, so this is a smooth guess. */
export function cityLights(t) {
  const year = 1970 + t / 31556952000;
  return Math.pow(Math.min(1, Math.max(0, (year - 1880) / 134)), 1.6);
}

const MONTHS = "January February March April May June July August September October November December".split(" ");
/** The nights of each meteor shower: first, last and best day, as the International Meteor Organization gives them. */
const NIGHTS = {
  quadrantids: [[12, 28], [1, 12], [1, 3]], lyrids: [[4, 14], [4, 30], [4, 22]], "eta-aquariids": [[4, 19], [5, 28], [5, 6]],
  "delta-aquariids": [[7, 12], [8, 23], [7, 30]], perseids: [[7, 17], [8, 24], [8, 12]], orionids: [[10, 2], [11, 7], [10, 21]],
  leonids: [[11, 6], [11, 30], [11, 17]], "puppid-velids": [[12, 1], [12, 15], [12, 7]], geminids: [[12, 4], [12, 20], [12, 14]], ursids: [[12, 17], [12, 26], [12, 22]],
};
const said = ([m, d]) => `${d} ${MONTHS[m - 1]}`;
export function showerAt(id, t) {
  const [from, to, best] = NIGHTS[id], d = new Date(t), n = (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), a = from[0] * 100 + from[1], b = to[0] * 100 + to[1];
  const active = a <= b ? n >= a && n <= b : n >= a || n <= b;
  return { active, text: active ? `Falling now, most around ${said(best)}` : `Not on this date. It falls ${said(from)} to ${said(to)}` };
}

/* ---------- the planets of another star ---------- */
const asked = new Map();
export function exoSystem(name) {
  if (!asked.has(name)) asked.set(name, fetch(`/api/exoplanets/system?name=${encodeURIComponent(name)}`).then((r) => r.ok ? r.json() : null).then((s) => s?.planets?.length ? s : null).catch(() => { asked.delete(name); return null; }));
  return asked.get(name);
}
/** Where water could be liquid on a world like the Earth, in AU (Kopparapu and others 2014, the careful limits). */
export function greenZone(star) {
  const { temperature: T, radius: R } = star || {};
  if (!T || !R || T < 2400 || T > 7200) return null;
  const light = R * R * (T / 5772) ** 4, t = Math.max(2600, T) - 5780, at = (s, a, b, c, d) => Math.sqrt(light / (s + a * t + b * t ** 2 + c * t ** 3 + d * t ** 4));
  return [at(1.107, 1.332e-4, 1.58e-8, -8.308e-12, -1.931e-15), at(0.356, 6.171e-5, 1.698e-9, -3.198e-12, -5.575e-16)];
}
/** How the system fits into a picture of this size: true to scale when that is possible, else the far orbits are drawn closer. */
export function exoLayout(system, size) {
  const known = system.planets.filter((p) => p.au), zone = greenZone(system.star), out = size * 0.9, inner = size * 0.26;
  if (!known.length) return { scale: "unknown", reach: null, zone: null, planets: system.planets };
  const last = Math.max(...known.map((p) => p.au * (1 + p.eccentricity))), first = Math.min(...known.map((p) => p.au * (1 - p.eccentricity)));
  const edge = Math.max(last, zone ? Math.min(zone[1], last * 2.5) : 0), low = first / edge, power = low >= inner / out ? 1 : Math.log(inner / out) / Math.log(low);
  const reach = (au) => out * Math.pow(au / edge, power);
  return { scale: power === 1 ? "true" : "squeezed", reach, zone: zone && zone[0] < edge ? [reach(zone[0]), Math.min(out * 1.08, reach(zone[1]))] : null, planets: system.planets };
}
/** Where a planet stands on its ellipse: distance (AU) and angle, from its mean anomaly (Kepler's equation). */
export function onEllipse(p, M) {
  const e = p.eccentricity; let E = M + e * Math.sin(M);
  for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return [p.au * (1 - e * Math.cos(E)), 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)) + (p.periastron || 0) * Math.PI / 180];
}
