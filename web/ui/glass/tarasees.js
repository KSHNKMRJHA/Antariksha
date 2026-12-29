// What Tara sees and what her hands reach: the catalogue with every place and option, the window in front with its
// buttons and words, and a way to press one of them. Nothing here knows a certain window, so a new one works by itself.
import { known, options, here, run } from "/ui/glass/shell.js";
import { clock } from "/ui/glass/clock.js";
import { riseLines } from "/ui/glass/place.js";
import { panchang } from "/instruments.js";
import { helio, moonKm } from "/ui/glass/turn.js";

const A = () => window.__antariksha, tidy = (t) => String(t || "").replace(/\s+/g, " ").trim();
const KEYS = /^(opt|place|uni|btn|in|tab):/;

/** Every entry of the catalogue, with the values that an option can take. */
export function controls() {
  const out = {};
  for (const [k] of known.lines()) {
    if (!KEYS.test(k)) continue; const x = known.find(k); if (!x) continue;
    const also = (x.alt || []).filter((w) => /^[a-z0-9 ]+$/.test(w) && w !== x.fn).slice(0, 2).join(", ");      // its Hindi names, for orders in Hindi
    const deva = (x.alt || []).filter((w) => /[\u0900-\u097f]/.test(w)).slice(0, 2).join(", ");
    if (!k.startsWith("opt:")) { out[k] = { n: x.n, h: tidy(x.tell || x.s).slice(0, 90), a: also, d: deva }; continue; }
    const o = options.get(k.slice(4)), h = o.home; let list = []; try { list = (o.o || []).map(([v, w]) => [v, tidy(w)]); } catch { /* voices that are still loading */ }
    out[k] = { n: h.up ? `${h.up.n}: ${o.n.toLowerCase()}` : o.n, w: `${h.where}, ${h.sec}`, h: tidy(o.tell || o.h).slice(0, 90), a: also, d: deva, t: o.t, o: list, lo: o.min, hi: o.max };
  }
  return out;
}

// ── the window in front ───────────────────────────────────
const shown = (n) => { const r = n.getBoundingClientRect(); return r.width > 1 && r.height > 1 && (!n.checkVisibility || n.checkVisibility({ opacityProperty: true, visibilityProperty: true })); };
const onScreen = (n) => { const r = n.getBoundingClientRect(); return r.right > 8 && r.bottom > 8 && r.left < innerWidth - 8 && r.top < innerHeight - 8; };
const WINDOWS = "[role=dialog],dialog[open],aside#card,.studio-wow-hud", HERS = ".chatwin,.taracard,#callpill";
const level = (n) => Number(getComputedStyle(n).zIndex) || 0;
function front() {
  const all = [...document.querySelectorAll(WINDOWS)].filter((n) => !n.closest(HERS) && shown(n) && onScreen(n) && !n.classList.contains("gs-min") && !n.classList.contains("out") && !n.closest("[inert],[aria-hidden=true]"));
  return all.filter((n) => !all.some((m) => m !== n && m.contains(n))).sort((a, b) => level(b) - level(a))[0] || null;
}
const label = (n) => tidy(n.getAttribute("aria-label") || n.innerText || n.title || n.dataset.tip || n.placeholder || n.closest("label")?.innerText || n.id && document.querySelector(`label[for="${CSS.escape(n.id)}"]`)?.innerText).slice(0, 70);
/** "Follow it step by step" stands under every mission: then the heading above it is part of its name. */
function under(n, w) { for (let a = n.parentElement; a && a !== w; a = a.parentElement) { const h = a.querySelector("h2,h3,h4,b,strong"); if (h && tidy(h.innerText)) return tidy(h.innerText).slice(0, 40); } return ""; }
const SMALL = /^(make small|close\b.*|›|‹|×)$/i;
const VIEWS = { solar: "Solar System", satellites: "Earth and its satellites", universe: "Universe, stars and galaxies", models: "Spacecraft in 3D" };
let last = [];
function items(w) {
  last = []; const out = [], had = new Set();
  for (const n of w.querySelectorAll("button,input,select,textarea,summary,[role=slider],[role=switch],a[href]")) {
    if (n.disabled || !shown(n) || n.type === "hidden" || n.type === "password" || n.type === "file") continue; const name = label(n); if (!name || SMALL.test(name)) continue;
    let t = "", o = [], now = null; const kind = n.getAttribute("role");
    if (n.tagName === "SELECT") { t = "sel"; o = [...n.options].map((x) => tidy(x.textContent)); now = tidy(n.selectedOptions[0]?.textContent); }
    else if (kind === "slider" || n.type === "range") { t = "sl"; const lo = Number(n.min || n.getAttribute("aria-valuemin") || 0), hi = Number(n.max || n.getAttribute("aria-valuemax") || 100); now = `${Math.round(100 * (Number(n.value || n.getAttribute("aria-valuenow") || lo) - lo) / (hi - lo || 1))}%`; }
    else if (kind === "switch" || n.type === "checkbox" || n.hasAttribute("aria-pressed") && !n.closest("[role=group],[role=tablist]")) { t = "sw"; now = n.checked || n.getAttribute("aria-checked") === "true" || n.getAttribute("aria-pressed") === "true" ? "on" : "off"; }
    else if (n.tagName === "INPUT" && !["button", "submit", "radio"].includes(n.type) || n.tagName === "TEXTAREA") { t = "text"; now = tidy(n.value).slice(0, 40); }
    else if (kind === "tab" && n.getAttribute("aria-selected") === "true" || n.getAttribute("aria-pressed") === "true") now = "chosen";
    const mark = `${name}|${t}`; let full = name; if (had.has(mark)) { const h = under(n, w); if (!h || had.has(`${h}: ${mark}`)) continue; full = `${h}: ${name}`; had.add(`${h}: ${mark}`); } had.add(mark);
    out.push({ r: last.length, n: full, t, o, now }); last.push(n); if (out.length >= 400) break;
  }
  return out;
}
/** What goes to Tara with a question. It stays on this PC. */
export function screen() {
  const w = front(), h = here(), day = clock.date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), now = {};
  for (const x of options.all) { const v = options.now(x.id); if (["string", "number", "boolean"].includes(typeof v)) now[x.id] = v; }
  const title = w && tidy(w.querySelector("h1,h2,h3")?.innerText || w.getAttribute("aria-label")).slice(0, 80);
  const view = `View: ${h.view || VIEWS[A().getMode()] || A().getMode()}. ${h.picked ? `Picked: ${h.picked}. ` : ""}The clock shows ${day}${clock.live ? ", real time" : clock.playing ? `, running at ${clock.name() || `${clock.rate}x`}` : ", standing still"}.`;
  return { view, now, front: w ? { title: title || "Window", text: tidy(w.innerText).slice(0, 2500), items: items(w) } : null };
}

// ── what the page works out itself ────────────────────────
const TITHI = "प्रतिपदा द्वितीया तृतीया चतुर्थी पंचमी षष्ठी सप्तमी अष्टमी नवमी दशमी एकादशी द्वादशी त्रयोदशी चतुर्दशी".split(" ");
const NAKSHATRA = "अश्विनी,भरणी,कृत्तिका,रोहिणी,मृगशिरा,आर्द्रा,पुनर्वसु,पुष्य,आश्लेषा,मघा,पूर्वा फाल्गुनी,उत्तरा फाल्गुनी,हस्त,चित्रा,स्वाति,विशाखा,अनुराधा,ज्येष्ठा,मूल,पूर्वाषाढ़ा,उत्तराषाढ़ा,श्रवण,धनिष्ठा,शतभिषा,पूर्वा भाद्रपद,उत्तरा भाद्रपद,रेवती".split(",");
const VARA = { Sun: "रविवार, Sunday", Mon: "सोमवार, Monday", Tue: "मंगलवार, Tuesday", Wed: "बुधवार, Wednesday", Thu: "गुरुवार, Thursday", Fri: "शुक्रवार, Friday", Sat: "शनिवार, Saturday" };
/** The next moment when the Moon stands so many degrees ahead of the Sun. The count of days in the window goes by the mean month and can miss by a day. */
export function phase(deg, t) {
  const ahead = (x) => { const m = moonKm(x), e = helio("earth", x); return (Math.atan2(m[1], m[0]) - Math.atan2(-e[1], -e[0])) * 180 / Math.PI; }, turn = (a) => ((a % 360) + 360) % 360, MONTH = 29.530588 * 864e5;
  let x = t + turn(deg - ahead(t)) / 360 * MONTH; for (let n = 0; n < 6; n++) x += (turn(deg - ahead(x) + 180) - 180) / 360 * MONTH; return x;
}
/** The Hindu calendar as Tara reads it: a small model spells a name right only if it can copy it, and counts days badly. */
export function calendarRows(p, t) {
  const day = (x) => new Date(x).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), i = p.tithiIndex;
  return [...p.rows.map(([k, v]) => {
    if (k === "Tithi") v += ` = ${i === 14 ? "पूर्णिमा" : i === 29 ? "अमावस्या" : TITHI[i % 15]}`;
    if (k === "Paksha") v += i < 15 ? " = शुक्ल पक्ष" : " = कृष्ण पक्ष";
    if (k.startsWith("Nakshatra")) v += ` = ${NAKSHATRA[p.nakIndex]}`;
    if (k.startsWith("Vara")) v += ` = ${VARA[v.match(/\((\w+)\)/)?.[1]] || ""}`;
    if (k.startsWith("Next Purnima")) return `Next Purnima (full moon): ${day(phase(180, t))}; next Amavasya (new moon): ${day(phase(0, t))}`;
    return `${k}: ${v}`;
  }), "This is only the calendar. It does not tell if a day or an hour is lucky: for a muhurat ask a pandit or a local panchang."];
}
/** One line for each sheet: its name, what it is good for, and its rows. Tara can use a new one at once. */
const SHEETS = {
  rise_and_set: ["when the Sun, Moon and planets rise and set here today, and where they stand now", () => riseLines(clock.t)],
  hindu_calendar: ["panchang of the day: tithi, paksha, nakshatra, rashi, yoga, next full and new moon, phase of the Moon", () => { const p = panchang(); return p && calendarRows(p, clock.t); }],
};
let sheetsOf = "", ready = {};
export function sheets() {
  const o = A().getObserver(), mark = `${Math.floor(clock.t / 6e5)}|${o.lat}|${o.lon}`; if (mark === sheetsOf) return ready; sheetsOf = mark; ready = {};
  for (const [k, [about, rows]] of Object.entries(SHEETS)) { try { const r = rows(); if (r) ready[k] = { about, rows: r }; } catch { /* a sheet that can't be worked out is left out */ } }
  return ready;
}

// ── pressing ──────────────────────────────────────────────
const fire = (n, ...types) => types.forEach((t) => n.dispatchEvent(new Event(t, { bubbles: true })));
/** Uses a button of the last ``screen()``. Gives what it does now, or "" when it is gone. */
export function press(r, value) {
  const n = last[r]; if (!n?.isConnected) return ""; const name = label(n);
  if (n.tagName === "SELECT") { const o = [...n.options].find((x) => tidy(x.textContent) === value); if (!o) return ""; n.value = o.value; fire(n, "input", "change"); return `${name}: ${value}.`; }
  if (n.type === "range") { const lo = Number(n.min || 0), hi = Number(n.max || 100), at = (Number(n.value) - lo) / (hi - lo), to = value === "up" ? at + 0.2 : value === "down" ? at - 0.2 : parseFloat(value) / 100; n.value = lo + (hi - lo) * Math.min(1, Math.max(0, to || 0)); fire(n, "input", "change"); return `${name}: ${Math.round(100 * (Number(n.value) - lo) / (hi - lo))}%.`; }
  if (n.getAttribute("role") === "slider") { const x = options.get(n.dataset.id); if (!x) return ""; const at = Number(options.now(x.id)), wide = x.max - x.min, to = value === "up" ? at + wide * 0.2 : value === "down" ? at - wide * 0.2 : x.min + wide * parseFloat(value) / 100; options.set(x.id, Number(Math.min(x.max, Math.max(x.min, to)).toFixed(3))); return `${name}: ${options.word(x.id, options.now(x.id))}.`; }
  if (n.getAttribute("role") === "switch" || n.type === "checkbox" || value === "on" || value === "off") {
    const on = n.checked || n.getAttribute("aria-checked") === "true" || n.getAttribute("aria-pressed") === "true"; if (value && (value === "on") === Boolean(on)) return `${name} is ${value} already.`; n.click(); return `${name}: ${value || (on ? "off" : "on")}.`;
  }
  if (n.matches("input,textarea")) { n.focus(); n.value = value; fire(n, "input", "change"); n.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); return `${name}: ${value}.`; }
  n.click(); return `${name}.`;
}
/** Opens an entry of the catalogue by its key. */
export function start(key) { const x = known.find(key); if (!x) return ""; if (key.startsWith("opt:") && options.get(key.slice(4))?.t === "btn") run(options.get(key.slice(4)).run); else x.run(); return x.n; }
