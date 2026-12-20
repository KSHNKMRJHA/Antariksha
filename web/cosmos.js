// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Cosmic History: from the Big Bang to the far future
// (claude edition)
//
// Physics: flat ΛCDM, Planck 2018 (H0 67.66, Ωm 0.3111, ΩΛ 0.6889, Ωr 9.1e-5).
// The scale factor a(t) comes from integrating the Friedmann equation
// t(a) = ∫ da / (a H(a)); radiation-era start is analytic, the far future is the
// de Sitter limit a ∝ exp(H0 √ΩΛ t). Temperature T = 2.7255 K / a, z = 1/a − 1.
// Inflation (10⁻³⁶–10⁻³² s) is drawn as theory, not measurement.
//
// Visual: a comoving "cosmic web" of points; clustering grows with the linear
// growth factor (≈ a in the matter era), the plasma glows with the black-body
// colour of T until recombination, the real Planck CMB map appears at 380,000 yr,
// first stars switch on, galaxies age blue → gold → red, the far-future fades
// to black holes and darkness. Era cards link into the atlas's real data.
//
// Playback (2026-12-19): each era is one chapter of a timeline τ in seconds.
// "Documentary" pace takes chapter lengths from the content pack
// (packs/cosmos.json, stretched to fit recorded narration); "Quick" is the
// original speed rule solved per era. media.js plays the chapter video under the
// star field, narration, captions, music and sound effects.
//
// Languages and controls (2026-12-19, round 7):
//   Screen language (docUiLang) is its own choice, separate from narration (docLang)
//   and captions (docCapLang: "audio" = same as narration). Screen text loads from
//   packs/i18n/cosmos/<code>.json (24 languages); English is built in below and any
//   missing key falls back to it. Numbers and units come from Intl (ui/i18n.js).
//   ⚙ opens the settings sheet: language search, narration, captions, text size.
//   Safe exit (top bar, studio.js) keeps the position in prefs.cosmosResume; the next open resumes it.
//   The 3D motion (rotation, twinkle, pointer parallax) follows the studio motion
//   store (transport.js), so a double press of Space freezes it with the clock.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from "three";
import { createDirector, loadPack, parseSource, fileSource, pickVoice, speechAvailable } from "./media.js";
import { icon, swapHtml, swap, pulse, expandFrom, collapseTo, stagger, edgeNudge, frecency, reflowGlides, reduced, clamp } from "./ui/ux.js";
import { LANGUAGES, langInfo, isRtl, isLatin, hasLanguage, systemLanguage, loadLocale, nf, unitWord, bigYears } from "./ui/i18n.js";
import { motion } from "./transport.js";
import { addCompanionAttributes, companionUniforms, companionTarget, stepCompanion, COMPANION_HEAD } from "./ui/cosmos-companion.js";

const app = () => window.__antariksha;
const YEAR = 3.15576e7;
const H0 = (67.66 / 3.0856775814913673e19);         // s^-1
const OM = 0.3111, OL = 0.6889, OR = 9.1e-5, TCMB = 2.7255;
const HL = H0 * Math.sqrt(OL);
const LOG_T0 = -43, LOG_T1 = Math.log10(1e106 * YEAR); // scrubber range (seconds, log10)
const T_NOW = 13.787e9 * YEAR;
const LOG_NOW = Math.log10(T_NOW);

// ── Friedmann table: log10 t  ->  log10 a ─────────────────────────────────
const TABLE = (() => {
  const rows = [];
  const H = (a) => H0 * Math.sqrt(OR / a ** 4 + OM / a ** 3 + OL);
  let la = -30, a = 10 ** la;
  let t = (a * a) / (2 * H0 * Math.sqrt(OR));      // radiation era, analytic
  rows.push([Math.log10(t), la]);
  const dla = 0.004;
  while (la < 4) {
    const a1 = 10 ** (la + dla);
    // dt = ∫ dln a / H ; trapezoid in ln a
    t += ((1 / H(a) + 1 / H(a1)) / 2) * dla * Math.LN10;
    la += dla; a = a1;
    rows.push([Math.log10(t), la]);
  }
  return rows;
})();
function logA(logT) {
  const t0 = TABLE[0][0], tEnd = TABLE[TABLE.length - 1][0];
  if (logT >= tEnd) return TABLE[TABLE.length - 1][1] + (HL * (10 ** logT - 10 ** tEnd)) / Math.LN10;
  if (logT <= -32) {
    // before the end of inflation: illustrative growth by 10^26 between 1e-36 s and 1e-32 s
    const aEnd = interp(-32);
    if (logT >= -36) return aEnd - 26 * ((-32 - logT) / 4);
    return aEnd - 26;
  }
  if (logT <= t0) return TABLE[0][1] + 0.5 * (logT - t0);
  return interp(logT);
  function interp(lt) {
    let lo = 0, hi = TABLE.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; TABLE[m][0] < lt ? (lo = m) : (hi = m); }
    const [x0, y0] = TABLE[lo], [x1, y1] = TABLE[hi];
    return y0 + ((y1 - y0) * (lt - x0)) / (x1 - x0 || 1);
  }
}
const LOG_A_NOW = logA(LOG_NOW);

// ── Eras (ids match the chapters of packs/cosmos.json and packs/i18n/cosmos/*.json) ──
// English text here is the built-in source; keep it identical to packs/i18n/cosmos/en.json.
const E = (yr) => Math.log10(yr * YEAR);
const ERAS = [
  { id: "planck", t: -43, icon: "✺", name: "Planck epoch", text: "The first 10⁻⁴³ s. Gravity and quantum physics merge; known physics stops here." },
  { id: "inflation", t: -36, icon: "⇱", name: "Inflation", text: "In about 10⁻³² s space expands by ~10²⁶, smoothing the universe and stretching quantum ripples into the seeds of galaxies. (Theory, strongly supported by the CMB.)" },
  { id: "quark-gluon-plasma", t: -12, icon: "◍", name: "Quark–gluon plasma", text: "A trillion-kelvin soup of quarks and gluons. The Higgs field has given particles mass." },
  { id: "hadrons", t: -6, icon: "⚛", name: "Protons & neutrons", text: "Quarks bind into hadrons. Matter beats antimatter by about one part in a billion, and that tiny excess is why anything exists." },
  { id: "neutrinos", t: 0, icon: "ν", name: "Neutrinos decouple", text: "At one second the universe becomes transparent to neutrinos, leaving a cosmic neutrino background." },
  { id: "nucleosynthesis", t: 1.3, icon: "He", name: "First nuclei", text: "Big Bang nucleosynthesis (10 s to 20 min): about 75% hydrogen, 25% helium and a trace of lithium, exactly what we measure today." },
  { id: "matter-era", t: E(4.7e4), icon: "⚖", name: "Matter takes over", text: "About 47,000 years: matter's density overtakes radiation and gravity can begin to gather dark matter." },
  { id: "cmb", t: E(3.8e5), icon: "◎", name: "First light: the CMB", text: "At 380,000 years and 3,000 K, electrons join nuclei and light runs free. That light, stretched 1,100×, is the cosmic microwave background, shown here as the real Planck map.", atlas: "cmb" },
  { id: "dark-ages", t: E(1e6), icon: "◌", name: "Dark ages", text: "No stars yet. Neutral hydrogen fills space while dark-matter clumps grow under gravity." },
  { id: "cosmic-dawn", t: E(1.5e8), icon: "✦", name: "Cosmic dawn", text: "100–200 million years: the first stars ignite in the densest knots. They are huge, hot, short-lived, and made only of hydrogen and helium." },
  { id: "reionization", t: E(5e8), icon: "☼", name: "Reionization", text: "Starlight and early quasars re-ionize the hydrogen; the universe becomes transparent to ultraviolet. JWST sees galaxies from this time." },
  { id: "quasars", t: E(1.5e9), icon: "✸", name: "Quasars & young galaxies", text: "Black holes of billions of suns power quasars. Galaxies merge and grow along the cosmic web.", atlas: "quasars" },
  { id: "cosmic-noon", t: E(3.5e9), icon: "✹", name: "Cosmic noon", text: "Star formation peaks (redshift ~2). Most of today's stars are born around now." },
  { id: "milky-way-disc", t: E(5e9), icon: "⊛", name: "The Milky Way's disc", text: "Our galaxy's thin spiral disc settles; its oldest stars are already over 13 billion years old.", atlas: "milkyway" },
  { id: "dark-energy", t: E(7.7e9), icon: "⇢", name: "Dark energy wins", text: "Expansion stops slowing and starts accelerating, driven by dark energy (discovered 1998, Nobel 2011)." },
  { id: "sun-earth", t: E(9.2e9), icon: "☉", name: "Sun and Earth form", text: "4.57 billion years ago a gas cloud collapses into the Sun and its planets.", atlas: "solar" },
  { id: "life", t: E(1e10), icon: "✿", name: "Life on Earth", text: "Microbial life appears within a few hundred million years; complex life only in the last 600 million." },
  { id: "today", t: E(13.787e9), icon: "◉", name: "Today", text: "13.787 billion years after the Big Bang. The light we see from the cosmic web spans most of that history.", atlas: "web" },
  { id: "milkomeda", t: E(13.787e9 + 4.5e9), icon: "⚭", name: "Milky Way meets Andromeda", text: "In roughly 4–10 billion years the two galaxies may merge into 'Milkomeda' (recent studies give about even odds within 10 billion years).", atlas: "local" },
  { id: "red-giant", t: E(13.787e9 + 5e9), icon: "⬤", name: "The Sun becomes a red giant", text: "The Sun swells, probably engulfing Mercury and Venus, then shrinks to a white dwarf about 7.6 billion years from now." },
  { id: "alone", t: E(1.5e11), icon: "◐", name: "Alone in the dark", text: "Accelerating expansion carries every galaxy beyond the Local Group out of sight. Astronomers then would never see the cosmic web." },
  { id: "last-stars", t: E(1e14), icon: "✧", name: "The last stars", text: "Around 100 trillion years, gas runs out and the last red dwarfs fade. The Degenerate Era begins: white dwarfs, neutron stars, black holes." },
  { id: "black-hole-era", t: E(1e40), icon: "●", name: "Black-hole era", text: "If protons decay (unproven, >10³⁴ years), only black holes remain, slowly evaporating by Hawking radiation." },
  { id: "heat-death", t: E(1e100), icon: "·", name: "Heat death", text: "Even supermassive black holes evaporate by ~10¹⁰⁰ years. What remains is a cold, dilute, nearly featureless universe, as far as physics can see." },
];
const N_CH = ERAS.length;
const eraEnd = (i) => (i + 1 < N_CH ? ERAS[i + 1].t : LOG_T1);
const span = (i) => eraEnd(i) - ERAS[i].t;

// ── Chapter timing ────────────────────────────────────────────────────────
// Quick pace: the original rule (speed = clamp(gap to the next era / 2.5, 0.25, 6)
// decades per second, 2 after the last era) integrated in closed form per era.
function classicDur(i) {
  const S = span(i);
  if (i === N_CH - 1) return S / 2;
  const gB = Math.min(S, 15);
  return (S > 15 ? (S - 15) / 6 : 0) + (gB > 0.625 ? 2.5 * Math.log(gB / 0.625) : 0) + 4 * Math.min(S, 0.625);
}
function classicX(i, s) {           // decades into era i after s seconds
  const S = span(i);
  if (i === N_CH - 1) return Math.min(S, 2 * s);
  const tA = S > 15 ? (S - 15) / 6 : 0;
  if (s <= tA) return 6 * s;
  const gB = Math.min(S, 15);
  const tB = gB > 0.625 ? 2.5 * Math.log(gB / 0.625) : 0;
  if (s <= tA + tB) return S - gB * Math.exp(-(s - tA) / 2.5);
  return Math.min(S, S - Math.min(S, 0.625) + 0.25 * (s - tA - tB));
}
function classicS(i, x) {           // seconds to reach x decades into era i
  const S = span(i);
  if (i === N_CH - 1) return x / 2;
  const g = S - x;
  const tA = S > 15 ? (S - 15) / 6 : 0;
  if (g >= 15) return x / 6;
  const gB = Math.min(S, 15);
  const tB = gB > 0.625 ? 2.5 * Math.log(gB / 0.625) : 0;
  if (g >= 0.625) return tA + 2.5 * Math.log(gB / g);
  return tA + tB + (Math.min(S, 0.625) - g) / 0.25;
}
// Documentary pace: log t moves through the era with the chapter's ease ([f, f⁻¹]).
// "hold" stays on the era's moment for most of the chapter ("Today" is about now).
const EASE = {
  linear: [(u) => u, (x) => x],
  in: [(u) => u * u, (x) => Math.sqrt(x)],
  out: [(u) => 1 - (1 - u) ** 2, (x) => 1 - Math.sqrt(1 - x)],
  inout: [(u) => u * u * (3 - 2 * u), (x) => 0.5 - Math.sin(Math.asin(1 - 2 * x) / 3)],
  hold: [(u) => (u < 0.8 ? 0 : ((u - 0.8) / 0.2) ** 2), (x) => (x <= 0 ? 0 : 0.8 + 0.2 * Math.sqrt(x))],
};
const DEFAULT_DUR = 15;

// Slider mapping: piecewise-log so each chapter gets fair room —
// first second 20 %, to the CMB 15 %, CMB → today 35 %, today → last stars 15 %, beyond 15 %.
const KNOTS_T = [LOG_T0, 0, Math.log10(3.8e5 * YEAR), LOG_NOW, Math.log10(1e14 * YEAR), LOG_T1];
const KNOTS_F = [0, 0.2, 0.35, 0.7, 0.85, 1];
const NK = KNOTS_T.length - 1;
function fracOf(lt) {
  for (let i = 0; i < NK; i++) if (lt <= KNOTS_T[i + 1] || i === NK - 1) return KNOTS_F[i] + (KNOTS_F[i + 1] - KNOTS_F[i]) * Math.min(1, Math.max(0, (lt - KNOTS_T[i]) / (KNOTS_T[i + 1] - KNOTS_T[i])));
  return 1;
}
function logTOf(f) {
  for (let i = 0; i < NK; i++) if (f <= KNOTS_F[i + 1] || i === NK - 1) return KNOTS_T[i] + (KNOTS_T[i + 1] - KNOTS_T[i]) * Math.min(1, Math.max(0, (f - KNOTS_F[i]) / (KNOTS_F[i + 1] - KNOTS_F[i])));
  return LOG_T1;
}
const pct = (lt) => (fracOf(lt) * 100).toFixed(2);
const AXIS_T = [LOG_T0, 0, Math.log10(3.8e5 * YEAR), Math.log10(1e9 * YEAR), LOG_NOW, Math.log10(1e14 * YEAR), LOG_T1];

// Black-body colour (Tanner Helland fit) for 1,000–40,000 K; hotter -> blue-white.
function blackbody(T) {
  const t = Math.min(40000, Math.max(1000, T)) / 100;
  let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * (t - 60) ** -0.1332; g = 288.12 * (t - 60) ** -0.0755; b = 255; }
  return [r, g, b].map((v) => Math.min(255, Math.max(0, v)) / 255);
}

// ── Screen text ───────────────────────────────────────────────────────────
// English is built in (the same keys as packs/i18n/cosmos/en.json); other languages
// load from packs/i18n/cosmos/<code>.json, and a key a file lacks falls back to this.
const UI_EN = {
  kicker: "Cosmic history · ΛCDM, Planck 2018", play: "Play history", pause: "Pause", again: "Play again",
  atlas: "See it in the atlas", journey: "Cosmic zoom journey", since: "Since the Big Bang", fromNow: "Time from now",
  now: "13.79 billion years · now", temp: "Temperature", scale: "Scale factor a", z: "Redshift z",
  video: "Video", stars: "Stars", documentary: "Documentary", quick: "Quick", today: "today", gyr30: "30 Gyr",
  eras: "Eras", settings: "Settings", close: "Close",
  screenLang: "Screen language", screenLangNote: "Titles, era cards and controls. Narration and captions have their own settings below.",
  search: "Search languages", suggested: "Suggested", allLangs: "All languages", noMatch: "No language matches",
  narration: "Narration", off: "Off", captions: "Captions", sameAsNarration: "Same as narration", music: "Music",
  previewVoice: "Preview voice", previewVoiceNote: "System speech when a chapter has no recording",
  display: "Display", textSize: "Text size", dim: "Dim controls while playing",
  reset: "Reset", cancel: "Cancel", save: "Save",
  resumed: "Resumed where you saved", continuing: "Continuing where you left off", startOver: "Start over",
  holdToConfirm: "Hold to confirm", draft: "Machine-drafted translation. Corrections are welcome.",
  motionPaused: "3D motion frozen",
};
const AXIS_EN = ["Big Bang", "1 second", "380,000 yr · CMB", "1 Gyr", "today · 13.8 Gyr", "last stars", "10<sup>106</sup> yr"];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Locale strings may carry <sup> (axis labels) and nothing else. */
const supHtml = (s) => esc(s).replace(/&lt;(\/?)sup&gt;/g, "<$1sup>");
/** Left-to-right isolate: keeps "10^-36.0" in order inside right-to-left text (a no-op elsewhere). */
const iso = (s, lang) => (isRtl(lang) ? `\u2066${s}\u2069` : s);
/** Latin and Cyrillic take letter-spacing and upper-case labels; other scripts must not. */
const scriptOf = (lang) => (isLatin(lang) || lang === "ru" ? "latin" : "other");

function fmtTime(logT, lang = "en") {
  const s = 10 ** logT;
  if (lang === "hi") {
    if (s < 1e-3) return `10^${logT.toFixed(1)} सेकंड`;
    if (s < 60) return `${s.toPrecision(3)} सेकंड`;
    if (s < 3600) return `${(s / 60).toFixed(1)} मिनट`;
    if (s < YEAR) return `${(s / 86400).toFixed(1)} दिन`;
    const y = s / YEAR;
    if (y < 1e5) return `${nf("en-IN").format(Math.round(y))} वर्ष`;
    if (y < 1e7) return `${(y / 1e5).toFixed(y < 1e6 ? 1 : 0)} लाख वर्ष`;
    if (y < 1e9) return `${(y / 1e7).toFixed(y < 1e8 ? 1 : 0)} करोड़ वर्ष`;
    if (y < 1e12) return `${(y / 1e9).toFixed(y < 1e11 ? 2 : 0)} अरब वर्ष`;
    return `10^${Math.log10(y).toFixed(1)} वर्ष`;
  }
  if (lang === "en") {
    if (s < 1e-3) return `10^${logT.toFixed(1)} s`;
    if (s < 60) return `${s.toPrecision(3)} s`;
    if (s < 3600) return `${(s / 60).toFixed(1)} min`;
    if (s < YEAR) return `${(s / 86400).toFixed(1)} days`;
    const y = s / YEAR;
    if (y < 1e6) return `${nf("en").format(Math.round(y))} years`;
    if (y < 1e9) return `${(y / 1e6).toFixed(y < 1e7 ? 1 : 0)} million years`;
    if (y < 1e12) return `${(y / 1e9).toFixed(y < 1e11 ? 2 : 0)} billion years`;
    return `10^${Math.log10(y).toFixed(1)} years`;
  }
  // every other language: Intl writes the unit and the large-number word (CLDR data)
  const pow = (v, unit) => `${iso(`10^${v.toFixed(1)}`, lang)} ${unitWord(lang, unit)}`;
  const unit = (u, v, digits = 1) => nf(lang, { style: "unit", unit: u, unitDisplay: "long", maximumFractionDigits: digits }).format(v);
  if (s < 1e-3) return pow(logT, "second");
  if (s < 60) return nf(lang, { style: "unit", unit: "second", unitDisplay: "long", maximumSignificantDigits: 3 }).format(s);
  if (s < 3600) return unit("minute", s / 60);
  if (s < YEAR) return unit("day", s / 86400);
  const y = s / YEAR;
  if (y < 1e6) return unit("year", Math.round(y), 0);
  if (y < 1e15) return bigYears(lang, y);
  return pow(Math.log10(y), "year");
}
const fmtSci = (log, lang = "en") => (Math.abs(log) < 4
  ? nf(lang, { maximumSignificantDigits: 3 }).format(10 ** log)
  : iso(`10^${Math.abs(log) >= 100 ? Math.round(log) : log.toFixed(1)}`, lang));
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The most vivid colour of a chapter palette: the era's tint for its icon. */
function vivid(palette) {
  let best = null, score = 0.12;
  for (const c of palette || []) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
    if (!m) continue;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    const sat = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
    const sc = sat * (1 - Math.abs(l - 0.6) * 1.2);          // saturated and fairly light reads on the dark panel
    if (sc > score) { score = sc; best = `#${m[1]}`; }
  }
  return best;
}

// Settings the in-panel sheet edits (Cancel restores them; Reset returns them to the defaults).
const SHEET_KEYS = ["docUiLang", "docLang", "docVoice", "docTts", "docMusic", "docCaptions", "docCapLang", "docTextScale", "docStage"];
const DOC_FALLBACK = { docUiLang: "en", docLang: "en", docVoice: true, docTts: false, docMusic: true, docCaptions: true, docCapLang: "audio", docTextScale: 1, docStage: true };
const DEFAULT_ON = new Set(["docVoice", "docCaptions", "docMusic", "docStage"]);
const TEXT_SIZES = [0.9, 1, 1.15, 1.3];

/**
 * @param {{ openOverlay, closeOverlay, announce, onJourney,
 *           getPrefs?: () => object, setPref?: (key: string, value: any) => void, defaults?: object }} opts
 *   getPrefs/setPref connect the panel to the studio settings (docUiLang, docLang, docPace, …);
 *   defaults are the studio defaults (used by Reset in the settings sheet).
 */
export function createCosmos({ openOverlay, closeOverlay, announce, onJourney, getPrefs = () => ({}), setPref = () => {}, defaults = {} }) {
  const panel = document.createElement("section");
  panel.className = "studio-cosmos studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "studioCosmosTitle");
  panel.setAttribute("tabindex", "-1");
  panel.setAttribute("inert", "");
  panel.lang = "en";
  panel.dataset.script = "latin";
  const ticks = (() => {
    let last = -9;
    return ERAS.map((e, i) => {
      const x = fracOf(e.t) * 100;
      if (x - last < 2.2 || (Math.abs(x - 70) < 2.5 && e.id !== "today")) return "";
      last = x;
      return `<i data-i="${i}" style="left:${x.toFixed(2)}%" title="${esc(e.name)}">${e.icon}</i>`;
    }).join("");
  })();
  const sizeBtns = TEXT_SIZES.map((v) => `<button type="button" data-text-scale="${v}" aria-pressed="${v === 1}"><span style="font-size:${(11 + (v - 0.9) * 11).toFixed(1)}px">A</span></button>`).join("");
  panel.innerHTML = `
    <div class="studio-cosmos-view" data-view><div class="studio-cosmos-plasma" data-plasma></div></div>
    <header class="studio-cosmos-head" data-head>
      <div class="studio-cosmos-title"><span class="studio-kicker" data-ui="kicker">${esc(UI_EN.kicker)}</span><h2 id="studioCosmosTitle" data-era>Big Bang</h2><p data-text></p></div>
      <dl class="studio-cosmos-facts" data-facts></dl>
      <div class="studio-cosmos-headbtns">
        <button type="button" class="studio-icon-btn" data-settings aria-haspopup="dialog" aria-expanded="false" aria-label="Settings" title="Settings">${icon("gear")}</button>
        <button type="button" class="studio-close" data-close aria-label="Close" title="Close">${icon("close")}</button>
      </div>
    </header>
    <aside class="studio-cosmos-eras" data-eras aria-label="Eras">${ERAS.map((e, i) => `<button type="button" data-era-i="${i}"><span aria-hidden="true">${e.icon}</span><em>${esc(e.name)}</em></button>`).join("")}</aside>
    <p class="studio-cosmos-captions" data-captions aria-hidden="true"></p>
    <footer class="studio-cosmos-foot" data-foot>
      <div class="studio-cosmos-resume" data-resume role="status" hidden>${icon("check")}<span data-resume-text></span><b data-resume-era></b><button type="button" class="studio-btn is-mini" data-start-over>${icon("replay")}<span data-ui="startOver">Start over</span></button></div>
      <div class="studio-cosmos-media" role="toolbar" aria-label="Documentary" data-media>
        <span class="studio-cosmos-clock" data-clock title="Documentary time">0:00 / 0:00</span>
        <button type="button" class="studio-chip" data-lang-chip aria-haspopup="dialog" aria-label="Screen language" title="Screen language">${icon("globe")}<span data-lang-name>English</span></button>
        <div class="studio-seg is-mini" role="group" aria-label="Narration" data-nar-seg></div>
        <button type="button" class="studio-chip" data-toggle="docCaptions" aria-pressed="true" title="Captions">${icon("captions")}<span>CC</span></button>
        <label class="studio-cosmos-level" title="Background video opacity"><span data-ui="video">Video</span><input type="range" min="0" max="1" step="0.05" data-level="docVideoOpacity" aria-label="Background video opacity"></label>
        <label class="studio-cosmos-level" title="Star animation opacity"><span data-ui="stars">Stars</span><input type="range" min="0" max="1" step="0.05" data-level="docStarOpacity" aria-label="Star animation opacity"></label>
        <div class="studio-seg is-mini" role="group" aria-label="Pace">
          <button type="button" data-pace="documentary" aria-pressed="true" title="Chapter lengths follow the narration (about 10 minutes)" data-ui="documentary">Documentary</button><button type="button" data-pace="quick" aria-pressed="false" title="The original fast sweep (about 2 minutes, no narration)" data-ui="quick">Quick</button>
        </div>
        <button type="button" class="studio-chip is-icon" data-more aria-expanded="false" aria-label="Media sources" title="Media sources">${icon("more")}</button>
        <div class="studio-cosmos-pop studio-surface" data-pop hidden>
          <b>Media sources</b>
          <p class="studio-footnote" data-status>Looking for media…</p>
          <p class="studio-footnote" data-voice-note></p>
          <span class="studio-kicker">Background video</span>
          <div class="studio-actions">
            <button type="button" class="studio-btn" data-bg-file>${icon("folder")}Choose file…</button>
            <button type="button" class="studio-btn" data-bg-link>${icon("link")}Paste link…</button>
            <button type="button" class="studio-btn" data-bg-clear hidden>Use chapter videos</button>
          </div>
          <input type="file" accept="video/*,.mkv,.mov,.m4v" data-bg-input hidden>
          <p class="studio-footnote" data-bg-note></p>
          <div class="studio-actions"><button type="button" class="studio-btn" data-rescan>${icon("refresh")}Rescan media folder</button></div>
          <p class="studio-footnote" data-folder></p>
        </div>
      </div>
      <div class="studio-cosmos-actions">
        <button type="button" class="studio-btn is-primary ux-progress-line" data-play data-ux="magnetic" aria-pressed="false">${swapHtml(["play", "pause", "replay"], "play")}<span data-play-label>Play history</span></button>
        <button type="button" class="studio-btn" data-atlas hidden>${icon("external")}<span data-ui="atlas">See it in the atlas</span></button>
        <button type="button" class="studio-btn" data-journey>${icon("zoom")}<span data-ui="journey">Cosmic zoom journey</span></button>
        <button type="button" class="studio-chip studio-cosmos-frozen" data-frozen hidden>${icon("freeze")}<span data-ui="motionPaused">3D motion frozen</span><kbd>Space</kbd></button>
        <svg class="studio-cosmos-chart" data-chart viewBox="0 0 220 60" role="img" aria-label="Scale factor of the universe over time"></svg>
      </div>
      <div class="studio-cosmos-scrub" dir="ltr">
        <input type="range" min="0" max="10000" step="1" value="0" data-scrub aria-label="Time since the Big Bang (logarithmic)">
        <div class="studio-cosmos-ticks" data-ticks aria-hidden="true">${ticks}</div>
        <div class="studio-cosmos-scale" data-scale aria-hidden="true">${AXIS_T.map((lt, i) => `<span style="left:${pct(lt)}%">${AXIS_EN[i]}</span>`).join("")}</div>
      </div>
    </footer>
    <div class="studio-cosmos-scrim" data-scrim hidden></div>
    <div class="studio-cosmos-sheet studio-surface" data-sheet role="dialog" aria-modal="true" aria-labelledby="studioCosmosSheetTitle" tabindex="-1" data-space-native hidden>
      <div class="studio-cosmos-sheet-head">
        <span class="studio-cosmos-sheet-icon" aria-hidden="true">${icon("sliders")}</span>
        <h3 id="studioCosmosSheetTitle" data-ui="settings">Settings</h3>
        <button type="button" class="studio-close" data-sheet-cancel aria-label="Close" title="Close">${icon("close")}</button>
      </div>
      <div class="studio-cosmos-sheet-body ux-fade-edges" data-ux-rubber>
        <section class="studio-cosmos-sec" aria-labelledby="studioCosmosSecLang">
          <h4 id="studioCosmosSecLang">${icon("globe")}<span data-ui="screenLang">Screen language</span></h4>
          <p class="studio-cosmos-note" data-ui="screenLangNote">${esc(UI_EN.screenLangNote)}</p>
          <label class="ux-search" style="--ux-search-w: 100%">${icon("search")}<input type="search" data-lang-search autocomplete="off" spellcheck="false" placeholder="Search languages" aria-label="Search languages"></label>
          <div class="studio-cosmos-langs ux-fade-edges" data-lang-list role="listbox" aria-labelledby="studioCosmosSecLang" data-ux-rubber></div>
          <p class="studio-cosmos-note is-draft" data-draft hidden></p>
        </section>
        <section class="studio-cosmos-sec" aria-labelledby="studioCosmosSecAudio">
          <h4 id="studioCosmosSecAudio">${icon("voice")}<span data-ui="narration">Narration</span></h4>
          <div class="studio-row is-stack"><div class="studio-seg is-mini" role="group" aria-label="Narration" data-sheet-nar></div></div>
          <div class="studio-row"><span><span data-ui="previewVoice">Preview voice</span><small data-ui="previewVoiceNote">${esc(UI_EN.previewVoiceNote)}</small></span><button type="button" class="studio-switch" role="switch" data-sheet-switch="docTts" aria-labelledby="studioCosmosTts"></button></div>
          <div class="studio-row"><span data-ui="music" id="studioCosmosMusic">Music</span><button type="button" class="studio-switch" role="switch" data-sheet-switch="docMusic" aria-labelledby="studioCosmosMusic"></button></div>
          <div class="studio-row is-stack"><span data-ui="captions">Captions</span><div class="studio-seg is-mini is-wrap" role="group" aria-label="Captions" data-sheet-cap></div></div>
        </section>
        <section class="studio-cosmos-sec" aria-labelledby="studioCosmosSecDisplay">
          <h4 id="studioCosmosSecDisplay">${icon("text")}<span data-ui="display">Display</span></h4>
          <div class="studio-row"><span data-ui="textSize">Text size</span><div class="studio-seg is-mini" role="group" aria-label="Text size" data-sheet-text>${sizeBtns}</div></div>
          <div class="studio-row"><span data-ui="dim" id="studioCosmosDim">Dim controls while playing</span><button type="button" class="studio-switch" role="switch" data-sheet-switch="docStage" aria-labelledby="studioCosmosDim"></button></div>
        </section>
      </div>
      <footer class="studio-cosmos-sheet-foot">
        <button type="button" class="studio-btn" data-sheet-reset data-ux-hold="900" data-ux-hold-hint="Hold to confirm">${icon("refresh")}<span data-ui="reset">Reset</span></button>
        <span class="studio-cosmos-sheet-gap"></span>
        <button type="button" class="studio-btn" data-sheet-cancel><span data-ui="cancel">Cancel</span></button>
        <button type="button" class="studio-btn is-primary" data-sheet-save>${icon("check")}<span data-ui="save">Save</span></button>
      </footer>
    </div>`;
  // the preview-voice switch is named by its first line
  panel.querySelector('[data-ui="previewVoice"]').id = "studioCosmosTts";
  document.body.append(panel);
  const $ = (s) => panel.querySelector(s);
  const view = $("[data-view]");
  const plasmaEl = $("[data-plasma]");
  const sheet = $("[data-sheet]");
  const playBtn = $("[data-play]");
  const state = { tau: 0, logT: LOG_T0, playing: false, era: -1, headKey: null, seek: true };
  const eraColor = [];
  let director = null, packChapters = null, packPromise = null;

  // ── languages: screen text (docUiLang) · narration (docLang) · captions (docCapLang) ──
  let loc = null, locLang = "en", wantLang = "en", locGen = 0;
  const t = (k) => loc?.ui?.[k] || UI_EN[k] || k;
  const eraTitle = (i) => loc?.eras?.[ERAS[i].id]?.title || (locLang !== "en" && director?.title(i, locLang)) || ERAS[i].name;
  const eraText = (i) => loc?.eras?.[ERAS[i].id]?.text || (locLang !== "en" && director?.summary(i, locLang)) || ERAS[i].text;
  const narLangs = () => (director?.narrationLangs?.length ? director.narrationLangs : ["en", "hi"]);
  const capLangs = () => (director ? director.captionLangs : narLangs());
  const narLang = () => {
    const p = getPrefs() || {};
    return director ? director.narrationLanguage(p) : narLangs().includes(p.docLang) ? p.docLang : "en";
  };
  const isOn = (k) => { const v = (getPrefs() || {})[k]; return DEFAULT_ON.has(k) ? v !== false : !!v; };
  const uiLangPref = () => { const c = getPrefs()?.docUiLang; return hasLanguage(c) ? c : "en"; };

  async function setLocale(code) {
    const want = hasLanguage(code) ? code : "en";
    if (want === wantLang) return;
    wantLang = want;
    const g = ++locGen;
    const data = want === "en" ? null : await loadLocale("cosmos", want);
    if (g !== locGen) return;
    if (want !== "en" && !data) console.warn(`[cosmos] no screen text for "${want}"; showing English`);
    loc = data;
    locLang = data ? want : "en";
    applyLocale();
  }

  // ── chapter timeline ──
  const tl = { pace: "documentary", durs: [], starts: [], total: 0 };
  function setTimeline(pace, durs) {
    tl.pace = pace;
    tl.durs = durs.map((d) => Math.max(0.05, Number(d) || DEFAULT_DUR));
    tl.starts = [0];
    for (const d of tl.durs) tl.starts.push(tl.starts[tl.starts.length - 1] + d);
    tl.total = tl.starts[N_CH];
  }
  setTimeline("documentary", ERAS.map(() => DEFAULT_DUR));
  const easeOf = (i) => (EASE[packChapters?.[i]?.ease] ? packChapters[i].ease : "linear");
  function chapterAt(tau) {
    let lo = 0, hi = N_CH - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tl.starts[m] <= tau) lo = m; else hi = m - 1; }
    return lo;
  }
  function logTAt(tau) {
    const i = chapterAt(tau);
    const local = Math.max(0, tau - tl.starts[i]);
    if (tl.pace === "quick") return ERAS[i].t + classicX(i, local);
    return ERAS[i].t + span(i) * EASE[easeOf(i)][0](Math.min(1, local / tl.durs[i]));
  }
  function tauOf(lt) {
    let i = 0;
    for (let k = 0; k < N_CH; k++) if (lt >= ERAS[k].t - 1e-9) i = k;
    const x = Math.max(0, Math.min(span(i), lt - ERAS[i].t));
    if (tl.pace === "quick") return tl.starts[i] + Math.min(tl.durs[i], classicS(i, x));
    return tl.starts[i] + tl.durs[i] * EASE[easeOf(i)][1](x / span(i));
  }
  function setTau(t) {
    state.tau = Math.max(0, Math.min(tl.total, t));
    state.logT = state.tau >= tl.total ? LOG_T1 : logTAt(state.tau);
    state.seek = true;
  }
  // Quick pace is too fast for narration: the director then plays only pictures, music and effects.
  const effPrefs = (pace = tl.pace) => {
    const p = getPrefs() || {};
    return pace === "quick" ? { ...p, docVoice: false, docTts: false, docCaptions: false } : p;
  };
  let recomputeGen = 0;
  async function recompute() {
    const g = ++recomputeGen;
    const pace = getPrefs()?.docPace === "quick" ? "quick" : "documentary";
    let durs;
    if (pace === "quick") durs = ERAS.map((_, i) => classicDur(i));
    else if (director) durs = await director.plannedDurations(narLang(), effPrefs("documentary"));
    else durs = ERAS.map((_, i) => Number(packChapters?.[i]?.duration) || DEFAULT_DUR);
    if (g !== recomputeGen) return;
    const atEnd = state.tau > 0 && state.tau >= tl.total - 1e-6;
    const lt = state.logT;
    setTimeline(pace, durs);
    setTau(atEnd ? tl.total : tauOf(lt));
    updatePlayButton();
  }

  function ensureDirector() {
    if (!packPromise) packPromise = (async () => {
      const pack = await loadPack("cosmos");
      if (!pack?.chapters?.length) return null;
      const byId = new Map(pack.chapters.map((c) => [c.id, c]));
      packChapters = ERAS.map((e) => byId.get(e.id) || { id: e.id, duration: DEFAULT_DUR, title: {}, narration: {}, shots: [] });
      director = createDirector({ host: view, captionsEl: $("[data-captions]"), pack: { ...pack, chapters: packChapters }, getPrefs: () => effPrefs() });
      await director.scan();
      state.headKey = null;
      tintEras();
      renderNarButtons();
      labelEras();
      updateStatus();
      syncBar();
      return director;
    })().catch((err) => { console.warn("[cosmos] documentary pack:", err); return null; });
    return packPromise;
  }

  // ── 3D scene ──
  let renderer, scene, camera, points, cmb, raf = 0, last = 0;
  let motionT = 0;                                   // the twinkle clock; stands still while 3D motion is frozen
  const par = { x: 0, y: 0, tx: 0, ty: 0 };          // pointer parallax (target and eased)
  const N = 60000;

  function init() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    view.prepend(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(55, 1, 0.01, 100);
    camera.position.set(0, 0.6, 3.2);
    camera.lookAt(0, 0, 0);
    // comoving positions: uniform vs clustered on a web of halos and filaments
    // a ball, not a cube, so no straight box edges show at any angle
    const ball = (R) => { let x, y, z; do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; } while (x * x + y * y + z * z > 1); return [x * R, y * R, z * R]; };
    const halos = Array.from({ length: 240 }, () => new THREE.Vector3(...ball(1.45)));
    const uni = new Float32Array(N * 3), web = new Float32Array(N * 3), rnd = new Float32Array(N);
    const g = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    for (let i = 0; i < N; i++) {
      uni.set(ball(1.5), i * 3);
      const h = halos[(Math.random() * halos.length) | 0];
      let p;
      if (Math.random() < 0.55) {
        p = h.clone().add(new THREE.Vector3(g(), g(), g()).multiplyScalar(0.05 + Math.random() * 0.05));
      } else {
        // filament to a near neighbour
        const o = halos.reduce((best, c) => (c !== h && (!best || c.distanceToSquared(h) < best.distanceToSquared(h)) && Math.random() < 0.6 ? c : best), null) || h;
        p = h.clone().lerp(o, Math.random()).add(new THREE.Vector3(g(), g(), g()).multiplyScalar(0.025));
      }
      web.set([p.x, p.y, p.z], i * 3);
      rnd[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(uni, 3));
    geo.setAttribute("aWeb", new THREE.BufferAttribute(web, 3));
    geo.setAttribute("aRnd", new THREE.BufferAttribute(rnd, 1));
    addCompanionAttributes(THREE, geo, N);                // chapter shapes: galaxy, merger, disc, sky
    points = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uMix: { value: 0 }, uScale: { value: 1 }, uLight: { value: 0 }, uGas: { value: 0 }, uWarm: { value: 0 }, uFade: { value: 0 }, uBH: { value: 0 }, uPR: { value: renderer.getPixelRatio() }, uTime: { value: 0 }, uCalm: { value: 0 }, ...companionUniforms() },
      vertexShader: `
        attribute vec3 aWeb; attribute float aRnd;
        uniform float uMix, uScale, uLight, uGas, uWarm, uFade, uBH, uPR, uTime, uCalm;
        varying vec3 vC; varying float vA;
        ${COMPANION_HEAD}
        void main(){
          float cw = cW();
          vec3 p = mix(mix(position, aWeb, uMix) * uScale, cPos(), cw);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float star = step(1.0 - uLight, aRnd);                       // switched on progressively
          vec3 young = vec3(0.62, 0.75, 1.0), mid = vec3(1.0, 0.86, 0.62), old = vec3(1.0, 0.45, 0.32);
          vec3 c = mix(mix(young, mid, clamp(uWarm * 2.0, 0.0, 1.0)), old, clamp(uWarm * 2.0 - 1.0, 0.0, 1.0));
          float survive = step(uFade, aRnd);                           // far future: most light gone
          float bh = uBH * step(0.996, aRnd);
          vC = mix(vec3(0.35, 0.4, 0.5) * uGas, c * (0.6 + 0.8 * aRnd), star) * survive + vec3(0.55, 0.35, 1.0) * bh;
          vA = max(uGas * 0.5, star * survive) + bh;
          vA *= mix(1.0, 0.16 + 0.3 * step(0.97, aRnd), uCalm);          // under a video the web is a faint backdrop, not a white blob
          vC = mix(vC, cCol(aRnd) * (0.6 + 0.8 * aRnd), cw);           // the chapter's shape takes over
          vA = mix(vA, cAlpha(aRnd), cw);
          star = max(star, step(0.5, cw));
          float tw = 0.85 + 0.15 * sin(uTime * 3.0 + aRnd * 60.0);
          gl_PointSize = uPR * (star > 0.5 ? (1.6 + 2.4 * aRnd) * tw : 1.3) * (300.0 / -mv.z) * 0.012 + uPR * 0.6;
        }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q); if (d > 0.5) discard; gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.0, d)); }`,
    }));
    scene.add(points);
    const tex = new THREE.TextureLoader().load("/data/openspace-0.22.1/sync/http/digitaluniverse_backgroundradiation_textures/2/cmb4k.jpg");
    tex.colorSpace = THREE.SRGBColorSpace;
    cmb = new THREE.Mesh(new THREE.SphereGeometry(6, 64, 48), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false }));
    scene.add(cmb);
    new ResizeObserver(resize).observe(view);
    resize();
    drawChart();
  }
  function resize() {
    if (!renderer) return;
    const w = Math.max(1, view.clientWidth), h = Math.max(1, view.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // Replays a one-shot CSS animation class (title wipe, text hand-off) and drops it afterwards.
  function replay(el, cls) {
    if (reduced()) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    el.addEventListener("animationend", function done(e) { if (e.target !== el) return; el.classList.remove(cls); el.removeEventListener("animationend", done); });
  }

  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let lastFacts = "";
  function apply() {
    const lt = state.logT, la = logA(lt);
    const T = TCMB / 10 ** la;
    const yr = 10 ** lt / YEAR;
    const u = points.material.uniforms;
    // clustering grows with the linear growth factor (∝ a from matter-radiation equality)
    u.uMix.value = sm(Math.log10(1 / 3400), Math.log10(0.5), la);
    // visual scale: log-compressed expansion; the far future drifts out of view
    u.uScale.value = Math.max(0.02, 0.25 + 0.75 * sm(-30, LOG_A_NOW, la)) * (la > LOG_A_NOW ? 1 + Math.min(4, (la - LOG_A_NOW) * 0.35) : 1);
    u.uGas.value = sm(3.5e5, 8e5, yr) * (1 - sm(1e14, 1e15, yr));
    u.uLight.value = sm(8e7, 3.5e9, yr) * 0.92;
    u.uWarm.value = sm(5e9, 5e13, yr);
    u.uFade.value = sm(5e10, 1e14, yr) * 0.985 + sm(1e14, 1e16, yr) * 0.015;
    u.uBH.value = sm(1e15, 1e17, yr) * (1 - sm(1e98, 1e100, yr));
    // plasma glow until recombination (opaque, black-body colour of T)
    const [r, g, b] = blackbody(T);
    const plasma = 1 - sm(3.0e5, 4.2e5, yr);
    plasmaEl.style.background = `radial-gradient(ellipse at 50% 45%, rgb(${r * 255} ${g * 255} ${b * 255} / ${plasma}), rgb(${r * 200} ${g * 160} ${b * 140} / ${plasma * 0.9}))`;
    // under a chapter video the video carries the Planck map itself (a second, live copy doubled it)
    cmb.material.opacity = sm(2.5e5, 3.8e5, yr) * (1 - sm(6e5, 3e6, yr)) * 0.7 * (1 - points.material.uniforms.uCalm.value);
    // era card, in the screen language
    let era = 0;
    for (let i = 0; i < N_CH; i++) if (lt >= ERAS[i].t - 1e-9) era = i;
    const lang = locLang;
    if (`${era}|${lang}` !== state.headKey) {
      const changed = era !== state.era;
      state.era = era;
      state.headKey = `${era}|${lang}`;
      const e = ERAS[era], title = eraTitle(era);
      const h = $("[data-era]"), text = $("[data-text]"), head = $("[data-head]");
      h.innerHTML = `<span class="studio-cosmos-glyph" aria-hidden="true">${e.icon}</span><span>${esc(title)}</span>`;
      text.textContent = eraText(era);
      if (eraColor[era]) head.style.setProperty("--era-c", eraColor[era]); else head.style.removeProperty("--era-c");
      panel.querySelectorAll("[data-era-i]").forEach((btn, i) => {
        btn.classList.toggle("is-now", i === era);
        if (i === era) btn.setAttribute("aria-current", "step"); else btn.removeAttribute("aria-current");
      });
      const atlasBtn = $("[data-atlas]");
      atlasBtn.hidden = !e.atlas;
      atlasBtn.dataset.target = e.atlas || "";
      if (changed) {
        replay(h, "ux-reveal");                    // the title wipes in along the reading direction
        replay(text, "ux-handoff");
        announce?.(title);
        if (state.playing) panel.querySelector(`[data-era-i="${era}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
    const future = lt > LOG_NOW + 1e-4;
    const isNow = Math.abs(lt - LOG_NOW) <= 1e-4;
    const when = future ? `+${fmtTime(Math.log10(10 ** lt - T_NOW), lang)}` : isNow ? t("now") : fmtTime(lt, lang);
    const temp = `${T > 1e4 || T < 0.01 ? fmtSci(Math.log10(T), lang) : nf(lang, { maximumSignificantDigits: 3 }).format(T)} K`;
    const facts = `<div><dt>${esc(future ? t("fromNow") : t("since"))}</dt><dd>${esc(when)}</dd></div>`
      + `<div><dt>${esc(t("temp"))}</dt><dd>${esc(temp)}</dd></div>`
      + `<div><dt>${esc(t("scale"))}</dt><dd>${esc(fmtSci(la, lang))}</dd></div>`
      + `<div><dt>${esc(t("z"))}</dt><dd>${la < 0 ? esc(fmtSci(-la, lang)) : "—"}</dd></div>`;
    if (facts !== lastFacts) { $("[data-facts]").innerHTML = facts; lastFacts = facts; }
    const sv = String(Math.round(fracOf(lt) * 10000));
    const scrub = $("[data-scrub]");
    if (scrub.value !== sv) scrub.value = sv;
    const marker = $("[data-chart] .now");
    if (marker) { const [x, y] = chartXY(lt); marker.setAttribute("cx", x); marker.setAttribute("cy", y); }
  }

  // a(t) chart over 0-30 Gyr (linear), showing deceleration then acceleration
  const chartXY = (lt) => { const gyr = 10 ** lt / YEAR / 1e9; const a = 10 ** logA(lt); return [10 + Math.min(1, gyr / 30) * 200, 54 - Math.min(1, a / 4) * 48]; };
  function drawChart() {
    let d = "";
    for (let gyr = 0.05; gyr <= 30; gyr += 0.25) { const [x, y] = chartXY(Math.log10(gyr * 1e9 * YEAR)); d += `${d ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`; }
    const [nx] = chartXY(LOG_NOW);
    $("[data-chart]").innerHTML = `<path d="${d}" class="curve"/><line x1="${nx}" x2="${nx}" y1="6" y2="54" class="today"/><text x="${nx + 3}" y="12" data-ui="today">${esc(t("today"))}</text><text x="10" y="59">0</text><text x="218" y="59" text-anchor="end" data-ui="gyr30">${esc(t("gyr30"))}</text><text x="12" y="12">a(t)</text><circle class="now" r="3" cx="10" cy="54"/>`;
  }

  // ── frame: clock → media → scene ──
  const mix = { stars: 1, plasma: 1, snap: true, starsOut: "", plasmaOut: "" };
  let clockText = "", lastProgress = -1;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const real = last ? (now - last) / 1000 : 0;
    const dt = Math.min(0.1, real);                  // animation step
    last = now;
    if (state.playing) {
      // The documentary clock follows real time; while a recorded narration plays it follows the
      // voice (catching up after slow frames), and it holds while the voice lags or still speaks.
      const m = director?.masterTau;
      if (!state.seek && m != null && m > state.tau) state.tau = Math.min(m, tl.total);
      if (!director?.wantsHold) state.tau += Math.min(0.5, real);
      if (state.tau >= tl.total) { state.tau = tl.total; setPlaying(false); finished(); }
    }
    state.logT = state.tau >= tl.total ? LOG_T1 : logTAt(state.tau);
    const i = chapterAt(state.tau);
    director?.sync({ i, local: Math.min(tl.durs[i], state.tau - tl.starts[i]), dur: tl.durs[i], tau: state.tau, dt, playing: state.playing, seek: state.seek, starts: tl.starts });
    // the live layer takes the shape of the chapter's own subject, so it agrees with the video
    // star field and plasma fade back while a chapter video shows (per-chapter look × the sliders)
    const look = director ? director.sceneLook(i) : { stars: Math.min(1, getPrefs()?.docStarOpacity ?? 1), plasma: 1 };
    // with a video the points become a quiet backdrop for the video's subject; without one they are the web
    const cTarget = companionTarget(ERAS[i].id, state.tau - tl.starts[i], tl.durs[i]);
    if (!look.videoOn) cTarget.shape = [0, 0, 0, 0];
    stepCompanion(points.material.uniforms, cTarget, dt, state.seek);
    state.seek = false;
    const k = mix.snap ? 1 : 1 - Math.exp(-dt / 0.45);
    mix.snap = false;
    mix.stars += (look.stars - mix.stars) * k;
    mix.plasma += (look.plasma - mix.plasma) * k;
    const uc = points.material.uniforms.uCalm;
    uc.value += ((look.videoOn ? 1 : 0) - uc.value) * k;
    const so = mix.stars.toFixed(3), po = mix.plasma.toFixed(3);
    if (so !== mix.starsOut) { renderer.domElement.style.opacity = so; mix.starsOut = so; }
    if (po !== mix.plasmaOut) { plasmaEl.style.opacity = po; mix.plasmaOut = po; }
    // 3D motion: slow rotation, twinkle and a little pointer parallax, all held while frozen
    if (!motion.frozen) {
      motionT += dt;
      points.rotation.y += dt * 0.03;
      const still = reduced();
      const kp = 1 - Math.exp(-dt / 0.7);
      par.x += ((still ? 0 : par.tx) - par.x) * kp;
      par.y += ((still ? 0 : par.ty) - par.y) * kp;
      camera.position.set(par.x * 0.22, 0.6 - par.y * 0.12, 3.2);
      camera.lookAt(0, 0, 0);
    }
    points.material.uniforms.uTime.value = motionT;
    apply();
    const ct = `${fmtClock(state.tau)} / ${fmtClock(tl.total)}`;
    if (ct !== clockText) { $("[data-clock]").textContent = ct; clockText = ct; }
    const pr = tl.total ? Math.min(1, state.tau / tl.total) : 0;
    if (Math.abs(pr - lastProgress) > 0.0015 || (pr === 0) !== (lastProgress === 0)) { playBtn.style.setProperty("--ux-p", pr.toFixed(4)); lastProgress = pr; }
    renderer.render(scene, camera);
  }

  function updatePlayButton() {
    const atEnd = !state.playing && state.tau > 0 && state.tau >= tl.total - 0.01;
    swap(playBtn, state.playing ? "pause" : atEnd ? "replay" : "play");
    const label = t(state.playing ? "pause" : atEnd ? "again" : "play");
    const span = playBtn.querySelector("[data-play-label]");
    if (span.textContent !== label) span.textContent = label;
    playBtn.setAttribute("aria-pressed", String(state.playing));
  }
  function dispatchDoc() {
    const s = director?.status();
    window.dispatchEvent(new CustomEvent("antariksha:documentary", { detail: { playing: state.playing, music: !!(s && getPrefs()?.docMusic !== false && s.music > 0) } }));
  }
  function setPlaying(on) {
    if (on && state.tau >= tl.total - 0.01) setTau(0);
    if (on && motion.frozen) motion.set(false, "play");      // Play means everything moves again
    if (on !== state.playing) {
      state.playing = on;
      state.seek = true;
      if (!on) director?.pause();
      panel.dataset.playing = String(on);
      if (on) showResume(null);
      dispatchDoc();
    }
    updatePlayButton();
    wake();
  }
  function seekChapter(i) {
    if (i < 0 || i >= N_CH) {
      // rubber band past the first or last chapter
      const dir = i < 0 ? 1 : -1;
      edgeNudge($("[data-eras]"), dir, 8);
      edgeNudge($("[data-scrub]"), dir, 8);
      return;
    }
    setTau(tl.starts[i] + 1e-6);
    updatePlayButton();
  }
  // The documentary reached its end: a saved position is no longer needed.
  function finished() { if (getPrefs()?.cosmosResume) setPref("cosmosResume", null); }

  // ── resume chip ──
  let resumeTimer = 0;
  function fillResume() {
    const box = $("[data-resume]");
    $("[data-resume-text]").textContent = t(box.dataset.kind || "resumed");
    $("[data-resume-era]").textContent = eraTitle(chapterAt(state.tau));
  }
  function showResume(kind) {
    const box = $("[data-resume]");
    clearTimeout(resumeTimer);
    if (!kind) { box.hidden = true; return; }
    box.dataset.kind = kind;
    fillResume();
    box.hidden = false;
    resumeTimer = setTimeout(() => { box.hidden = true; }, 9000);
  }
  function startOver() {
    setTau(0);
    if (getPrefs()?.cosmosResume) setPref("cosmosResume", null);
    showResume(null);
    updatePlayButton();
    playBtn.focus({ preventScroll: true });
  }

  // ── the place to resume (saved by the app's Safe exit) ──
  let visited = false;                              // only a session that opened the panel changes the saved place
  function savePlace() {
    if (!visited) return false;
    if (state.playing) setPlaying(false);
    if (state.tau > 0.5 && state.tau < tl.total - 0.01) {
      setPref("cosmosResume", { tau: state.tau, logT: state.logT, chapter: ERAS[chapterAt(state.tau)].id, pace: tl.pace, savedAt: Date.now() });
      return true;
    }
    if (getPrefs()?.cosmosResume) setPref("cosmosResume", null);   // at the very start or end there is nothing to resume
    return false;
  }

  // ── media bar ──
  function tintEras() {
    ERAS.forEach((_, i) => { eraColor[i] = vivid(packChapters?.[i]?.palette); });
    panel.querySelectorAll("[data-era-i]").forEach((b, i) => { if (eraColor[i]) b.style.setProperty("--era-c", eraColor[i]); });
    panel.querySelectorAll("[data-ticks] i").forEach((tk) => { const c = eraColor[Number(tk.dataset.i)]; if (c) tk.style.setProperty("--era-c", c); });
  }
  function labelEras() {
    panel.querySelectorAll("[data-era-i]").forEach((b, i) => {
      const em = b.querySelector("em"), v = eraTitle(i);
      if (em.textContent !== v) em.textContent = v;
    });
    panel.querySelectorAll("[data-ticks] i").forEach((tk) => { tk.title = eraTitle(Number(tk.dataset.i)); });
  }
  // Narration and caption choices: Off plus every language the pack narrates.
  let narKey = "";
  const narLabel = (code) => (code === "en" ? "EN" : hasLanguage(code) ? langInfo(code).name : code.toUpperCase());
  function setSeg(host, html) {                     // keeps the gliding pill (ui/ux.js) in place
    const pill = host.querySelector(":scope > .ux-glide");
    host.innerHTML = html;
    if (pill) host.prepend(pill);
  }
  function renderNarButtons() {
    const langs = narLangs(), caps = capLangs();
    const key = `${langs.join(",")}|${caps.join(",")}|${locLang}`;
    if (key === narKey) return;
    narKey = key;
    const btn = (attr, v, label, lang) => `<button type="button" data-${attr}="${v}" aria-pressed="false"${lang ? ` lang="${lang}"` : ""}>${esc(label)}</button>`;
    const nar = btn("nar", "off", t("off")) + langs.map((l) => btn("nar", l, narLabel(l), l)).join("");
    setSeg($("[data-nar-seg]"), nar);
    setSeg($("[data-sheet-nar]"), nar);
    setSeg($("[data-sheet-cap]"), btn("cap", "off", t("off")) + btn("cap", "audio", t("sameAsNarration")) + caps.map((l) => btn("cap", l, narLabel(l), l)).join(""));
  }
  function syncBar() {
    const p = getPrefs() || {};
    const quick = p.docPace === "quick";
    const nl = narLang();
    const voiceOn = p.docVoice !== false;
    panel.querySelectorAll("[data-nar]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.nar === "off" ? !voiceOn : voiceOn && b.dataset.nar === nl));
      b.disabled = quick;
    });
    const capSel = p.docCaptions === false ? "off" : p.docCapLang && p.docCapLang !== "audio" && capLangs().includes(p.docCapLang) ? p.docCapLang : "audio";
    panel.querySelectorAll("[data-cap]").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.cap === capSel)); b.disabled = quick; });
    const scale = Number(p.docTextScale) || 1;
    const size = TEXT_SIZES.reduce((a, v) => (Math.abs(v - scale) < Math.abs(a - scale) ? v : a), 1);
    panel.querySelectorAll("[data-text-scale]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.textScale) === size)));
    panel.querySelectorAll("[data-pace]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.pace === "quick") === quick)));
    panel.querySelectorAll("[data-toggle]").forEach((b) => { b.setAttribute("aria-pressed", String(p[b.dataset.toggle] !== false)); b.disabled = quick; });
    panel.querySelectorAll("[data-sheet-switch]").forEach((b) => b.setAttribute("aria-checked", String(isOn(b.dataset.sheetSwitch))));
    panel.querySelectorAll("[data-level]").forEach((r) => { const v = String(p[r.dataset.level] ?? 1); if (r.value !== v) r.value = v; });
    const chip = $("[data-lang-name]"), name = langInfo(locLang).name;
    if (chip.textContent !== name) chip.textContent = name;
    chip.lang = locLang;
    panel.style.setProperty("--cosmos-text", String(scale));
    updatePlayButton();
  }
  // Everything that shows screen text, re-run when the screen language changes.
  function applyLocale() {
    const dir = isRtl(locLang) ? "rtl" : "ltr";
    panel.lang = locLang;
    panel.dataset.script = scriptOf(locLang);
    for (const n of [$("[data-head]"), $("[data-eras]"), sheet, $("[data-resume]")]) n.dir = dir;
    panel.querySelectorAll("[data-ui]").forEach((n) => { const v = t(n.dataset.ui); if (n.textContent !== v) n.textContent = v; });
    const name = (sel, key) => { const n = $(sel); n.setAttribute("aria-label", t(key)); n.title = t(key); };
    name("[data-settings]", "settings");
    name("[data-close]", "close");
    name("[data-sheet] .studio-close", "close");
    name("[data-lang-chip]", "screenLang");
    $("[data-eras]").setAttribute("aria-label", t("eras"));
    $("[data-media]").setAttribute("aria-label", t("documentary"));
    for (const [sel, key] of [["[data-nar-seg]", "narration"], ["[data-sheet-nar]", "narration"], ["[data-sheet-cap]", "captions"], ["[data-sheet-text]", "textSize"]]) $(sel).setAttribute("aria-label", t(key));
    const search = $("[data-lang-search]");
    search.placeholder = t("search");
    search.setAttribute("aria-label", t("search"));
    $("[data-sheet-reset]").dataset.uxHoldHint = t("holdToConfirm");
    panel.querySelectorAll("[data-text-scale]").forEach((b) => b.setAttribute("aria-label", `${t("textSize")} ${nf(locLang, { style: "percent" }).format(Number(b.dataset.textScale))}`));
    const axis = Array.isArray(loc?.axis) && loc.axis.length === AXIS_EN.length ? loc.axis : AXIS_EN;
    $("[data-scale]").querySelectorAll("span").forEach((s, i) => { s.innerHTML = supHtml(axis[i]); });
    const draft = $("[data-draft]");
    draft.hidden = loc?.status !== "draft";
    draft.textContent = t("draft");
    renderNarButtons();
    labelEras();
    refreshLangList();
    state.headKey = null;
    lastFacts = "";
    if (!$("[data-resume]").hidden) fillResume();
    syncBar();
    reflowGlides(panel);        // new labels or a right-to-left flip move buttons inside same-size groups
  }
  function updateStatus() {
    const box = $("[data-status]"), folder = $("[data-folder]");
    const s = director?.status();
    if (!s) { box.textContent = packPromise ? "The documentary pack (packs/cosmos.json) could not be loaded." : "Looking for media…"; folder.textContent = ""; return; }
    const n = s.chapters;
    const voice = Object.entries(s.voice || {}).map(([l, c]) => `${l.toUpperCase()} ${c}/${n}`).join(", ") || "none";
    box.textContent = s.root == null
      ? "Media folder unavailable (static hosting): narration text and captions only."
      : `Videos ${s.video}/${n}; voice ${voice}; music ${s.music}/${s.acts}; effects ${s.sfx}/${s.sfxTotal}; caption files ${Object.entries(s.captions || {}).map(([l, c]) => `${l.toUpperCase()} ${c}/${n}`).join(", ") || "none"}.`;
    const sep = s.root?.includes("\\") ? "\\" : "/";
    folder.textContent = s.root ? `Folder: ${s.root}${sep}${s.folder}. File names and prompts are in SCRIPT.md there.` : "";
    dispatchDoc();
  }
  function updateVoiceNote() {
    const lang = narLang();
    const note = $("[data-voice-note]");
    if (!speechAvailable()) { note.textContent = "This browser has no speech engine: use recorded narration files."; return; }
    const v = pickVoice(lang);
    const name = langInfo(lang).english;
    note.textContent = v
      ? `Preview voice (${name}): ${v.name}. Recordings in voice/${lang}/ always take priority.`
      : lang === "en"
        ? "No English voice is available here; record voice/en/ files instead."
        : `No ${name} voice is available here. Edge offers online voices when connected; or add one in Windows Settings → Time & language → Speech, or record voice/${lang}/ files.`;
  }
  if (typeof speechSynthesis !== "undefined") speechSynthesis.addEventListener?.("voiceschanged", () => { if (!$("[data-pop]").hidden) updateVoiceNote(); });
  function syncBgUi() {
    const o = director?.override;
    $("[data-bg-clear]").hidden = !o;
    $("[data-bg-note]").textContent = o
      ? `Custom background: ${o.name}. It loops under every chapter.`
      : "Chapter videos come from media/cosmos/video/. A custom video loops under every chapter instead.";
  }
  function openPop() {
    $("[data-pop]").hidden = false;
    $("[data-more]").setAttribute("aria-expanded", "true");
    updateStatus(); updateVoiceNote(); syncBgUi(); syncBar();
    wake();
  }
  function closePop() {
    const pop = $("[data-pop]");
    if (pop.hidden) return false;
    pop.hidden = true;
    $("[data-more]").setAttribute("aria-expanded", "false");
    return true;
  }
  async function setBackground(src) {
    await ensureDirector();
    if (!director) { announce?.("Documentary media is unavailable."); return false; }
    if (src && src.kind !== "video") {
      const msg = src.kind === "youtube" || src.kind === "vimeo"
        ? "YouTube and Vimeo videos must stay visible and unobscured, so they can't play under the animation. Open the link in the Media panel (P) instead."
        : src.kind === "audio" ? "That is an audio file: use the music bed in the Media panel (P) for background music."
          : "That link is not a video file. Use a direct .mp4 or .webm link, or a file inside the media folder.";
      $("[data-bg-note]").textContent = msg;
      announce?.(msg);
      return false;
    }
    director.setOverride(src);
    state.seek = true;
    syncBgUi();
    announce?.(src ? `Background video: ${src.name}` : "Background: chapter videos");
    return true;
  }
  async function rescan() {
    await ensureDirector();
    if (!director) return updateStatus();
    $("[data-status]").textContent = "Scanning…";
    await director.scan();
    renderNarButtons();                              // new caption files add caption choices
    updateStatus();
    syncBar();
    await recompute();
  }

  // ── settings sheet: changes apply at once (a live preview); Cancel or Esc restores ──
  let sheetSnap = null, sheetFrom = null;
  const sheetOpen = () => panel.classList.contains("is-sheet");
  const stageNodes = () => [$("[data-head]"), $("[data-eras]"), $("[data-foot]")];
  function langRow(l, cur) {
    return `<button type="button" role="option" class="studio-cosmos-lang" data-ui-lang="${l.code}" aria-selected="${l.code === cur}" lang="${l.code}" dir="${l.dir === "rtl" ? "rtl" : "ltr"}"><b>${esc(l.name)}</b><small lang="en" dir="ltr">${esc(l.english)}</small>${icon("check")}</button>`;
  }
  // Suggested first (current, the system language, then the most used), then all 24; search narrows both.
  function renderLangList() {
    const q = $("[data-lang-search]").value.trim().toLowerCase();
    const cur = uiLangPref();
    const hit = (l) => !q || l.code === q || l.name.toLowerCase().includes(q) || l.english.toLowerCase().includes(q);
    let html = "";
    if (!q) {
      const sugg = [...new Set([cur, systemLanguage(), ...frecency.top("cosmos-lang", 4, 0.3)])].filter(hasLanguage).slice(0, 4);
      html += `<div role="group" aria-labelledby="studioCosmosSugg"><span class="studio-cosmos-group" id="studioCosmosSugg" data-ui="suggested">${esc(t("suggested"))}</span>${sugg.map((c) => langRow(langInfo(c), cur)).join("")}</div>`;
    }
    const all = LANGUAGES.filter(hit);
    html += `<div role="group" aria-labelledby="studioCosmosAll"><span class="studio-cosmos-group" id="studioCosmosAll" data-ui="allLangs"${q ? " hidden" : ""}>${esc(t("allLangs"))}</span>${all.map((l) => langRow(l, cur)).join("")}</div>`;
    if (!all.length) html += `<p class="studio-cosmos-note" data-ui="noMatch">${esc(t("noMatch"))}</p>`;
    $("[data-lang-list]").innerHTML = html;
  }
  function refreshLangList() {
    const cur = uiLangPref();
    panel.querySelectorAll("[data-ui-lang]").forEach((o) => o.setAttribute("aria-selected", String(o.dataset.uiLang === cur)));
  }
  function openSheet(source, section) {
    if (sheetOpen()) { if (section === "lang") $("[data-lang-search]").focus(); return; }
    closePop();
    const p = getPrefs() || {};
    sheetSnap = Object.fromEntries(SHEET_KEYS.map((k) => [k, p[k]]));
    sheetFrom = source || $("[data-settings]");
    const search = $("[data-lang-search]");
    search.value = "";
    search.closest(".ux-search").classList.remove("is-filled");
    renderLangList();
    panel.classList.add("is-sheet");
    panel.classList.toggle("is-staged", false);
    for (const n of stageNodes()) n.inert = true;     // stage the focus: only the sheet takes input
    $("[data-scrim]").hidden = false;
    sheet.hidden = false;
    $("[data-settings]").setAttribute("aria-expanded", "true");
    syncBar();
    expandFrom(sheet, sheetFrom);                     // the sheet grows out of the control that opened it
    stagger(sheet.querySelectorAll(".studio-cosmos-sec"), { step: 45, max: 160 });
    requestAnimationFrame(() => {
      if (section === "lang") search.focus();
      else (sheet.querySelector('[data-lang-list] [aria-selected="true"]') || sheet).focus({ preventScroll: true });
    });
  }
  function closeSheet(save) {
    if (!sheetOpen()) return false;
    const p = getPrefs() || {};
    if (!save && sheetSnap) for (const k of SHEET_KEYS) if (p[k] !== sheetSnap[k]) setPref(k, sheetSnap[k]);
    if (save && sheetSnap && p.docUiLang && sheetSnap.docUiLang !== p.docUiLang) frecency.bump("cosmos-lang", p.docUiLang);
    sheetSnap = null;
    panel.classList.remove("is-sheet");
    for (const n of stageNodes()) n.inert = false;
    $("[data-scrim]").hidden = true;
    $("[data-settings]").setAttribute("aria-expanded", "false");
    const from = sheetFrom;
    sheetFrom = null;
    const visible = panel.classList.contains("is-open");
    (visible ? collapseTo(sheet, from) : Promise.resolve()).then(() => { if (!sheetOpen()) sheet.hidden = true; });
    if (visible && from?.isConnected) {
      from.focus({ preventScroll: true });
      if (save) pulse(from, "ok");
    }
    wake();
    return true;
  }
  function resetSheet() {
    const p = getPrefs() || {};
    for (const k of SHEET_KEYS) {
      const v = k in defaults ? defaults[k] : DOC_FALLBACK[k];
      if (p[k] !== v) setPref(k, v);
    }
    const search = $("[data-lang-search]");
    search.value = "";
    search.closest(".ux-search").classList.remove("is-filled");
    renderLangList();
    announce?.(t("reset"));
  }
  function chooseLanguage(code) {
    if (!hasLanguage(code)) return;
    setPref("docUiLang", code);
    refreshLangList();                                // instant feedback; the text follows when its file loads
  }
  function setNarration(v) {
    if (v === "off") return setPref("docVoice", false);
    if (getPrefs()?.docVoice === false) setPref("docVoice", true);
    setPref("docLang", v);
  }
  function setCaptions(v) {
    if (v === "off") return setPref("docCaptions", false);
    if (getPrefs()?.docCaptions === false) setPref("docCaptions", true);
    setPref("docCapLang", v);
  }

  // ── staging: controls dim while the documentary plays and the pointer rests ──
  let idleTimer = 0;
  function wake() {
    clearTimeout(idleTimer);
    panel.classList.toggle("is-staged", false);
    if (!state.playing || !panel.classList.contains("is-open") || sheetOpen() || !$("[data-pop]").hidden || getPrefs()?.docStage === false) return;
    idleTimer = setTimeout(() => { if (state.playing && !sheetOpen()) panel.classList.add("is-staged"); }, 3200);
  }
  panel.addEventListener("pointermove", (e) => {
    const r = panel.getBoundingClientRect();
    par.tx = clamp(((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2, -1, 1);
    par.ty = clamp(((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2, -1, 1);
    wake();
  }, { passive: true });
  panel.addEventListener("pointerdown", wake, { passive: true });
  panel.addEventListener("focusin", wake);

  // ── 3D motion freeze (Space double press, see transport.js) ──
  function syncFrozen() {
    const chip = $("[data-frozen]");
    const on = motion.frozen && panel.classList.contains("is-open");
    if (chip.hidden === on) chip.hidden = !on;
  }
  motion.subscribe(syncFrozen);

  let lastSig = "";
  function refreshPrefs() {
    const p = getPrefs() || {};
    setLocale(p.docUiLang);
    syncBar();
    const sig = [p.docLang, p.docPace, p.docVoice, p.docTts].join("|");
    if (sig !== lastSig) {
      lastSig = sig;
      if (panel.classList.contains("is-open")) recompute();
      if (!$("[data-pop]").hidden) updateVoiceNote();
    }
    if (p.docStage === false) panel.classList.toggle("is-staged", false);
    dispatchDoc();
  }

  async function goAtlas(target) {
    closeOverlay(panel);
    const a = app();
    if (target === "cmb") {
      a.setAtlasMode("universe", false);
      const sky = document.getElementById("skyBackground");
      if (sky) { sky.value = "planck"; sky.dispatchEvent(new Event("change", { bubbles: true })); }
      else a.scene?.setSkyBackground?.("planck");
      announce?.("The real Planck cosmic microwave background, all around you");
    } else if (target === "solar") { a.setAtlasMode("solar", true); setTimeout(() => a.selectObject("sun"), 600); }
    else {
      const cat = { quasars: "quasars", milkyway: "milky-way", web: "sloan-dss", local: "nearby-galaxies" }[target];
      const sel = document.getElementById("universeDataset");
      if (a.getMode?.() !== "universe") { if (sel) sel.value = cat; a.setAtlasMode("universe", false); }
      else await a.loadUniverse(cat);
    }
  }

  panel.addEventListener("click", (e) => {
    if (e.target.closest("[data-scrim]")) return closeSheet(true);      // a click outside keeps the changes
    if (!e.target.closest("[data-pop], [data-more]")) closePop();
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (b.hasAttribute("data-close")) return closeOverlay(panel);
    if (b.hasAttribute("data-settings")) return sheetOpen() ? closeSheet(true) : openSheet(b);
    if (b.hasAttribute("data-lang-chip")) return openSheet(b, "lang");
    if (b.hasAttribute("data-play")) return setPlaying(!state.playing);
    if (d.eraI) return seekChapter(Number(d.eraI));   // keeps playing if it was
    if (b.hasAttribute("data-atlas")) return goAtlas(d.target);
    if (b.hasAttribute("data-journey")) { closeOverlay(panel); return onJourney?.(); }
    if (b.hasAttribute("data-start-over")) return startOver();
    if (b.hasAttribute("data-frozen")) return motion.set(false, "chip");
    if (d.nar) return setNarration(d.nar);
    if (d.cap) return setCaptions(d.cap);
    if (d.uiLang) return chooseLanguage(d.uiLang);
    if (d.textScale) return setPref("docTextScale", Number(d.textScale));
    if (d.sheetSwitch) return setPref(d.sheetSwitch, !isOn(d.sheetSwitch));
    if (b.hasAttribute("data-sheet-save")) return closeSheet(true);
    if (b.hasAttribute("data-sheet-cancel")) return closeSheet(false);
    if (b.hasAttribute("data-sheet-reset")) return resetSheet();     // reached only after the hold completes
    if (d.pace) return setPref("docPace", d.pace);
    if (d.toggle) return setPref(d.toggle, getPrefs()?.[d.toggle] === false);
    if (b.hasAttribute("data-more")) return $("[data-pop]").hidden ? openPop() : closePop();
    if (b.hasAttribute("data-bg-file")) return $("[data-bg-input]").click();
    if (b.hasAttribute("data-bg-link")) {
      const v = window.prompt("Video link (.mp4 / .webm), or a path inside the media folder such as library/nebula.mp4:", "");
      return v ? setBackground(parseSource(v)) : undefined;
    }
    if (b.hasAttribute("data-bg-clear")) return setBackground(null);
    if (b.hasAttribute("data-rescan")) return rescan();
  });
  $("[data-bg-input]").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const src = fileSource(f);
    if (src) setBackground(src); else announce?.("That file is not a video this browser can play.");
  });
  panel.addEventListener("input", (e) => {
    const key = e.target.dataset?.level;
    if (key) return setPref(key, Number(e.target.value));
    if (e.target.matches("[data-lang-search]")) {
      e.target.closest(".ux-search").classList.toggle("is-filled", !!e.target.value);
      renderLangList();
    }
  });
  // Scrubbing pauses while the thumb moves and resumes on release.
  let scrubResume = false;
  $("[data-scrub]").addEventListener("input", (e) => {
    if (state.playing) { scrubResume = true; setPlaying(false); }
    setTau(tauOf(logTOf(Number(e.target.value) / 10000)));
    updatePlayButton();
  });
  $("[data-scrub]").addEventListener("change", () => { if (scrubResume) { scrubResume = false; setPlaying(true); } });
  // ← → step through chapters (← goes to the start of this chapter first). Space is the
  // studio transport (transport.js), so it works wherever focus is in the panel.
  panel.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    if (sheetOpen() || e.target.closest?.("input, select, textarea, [data-pop]")) return;
    e.preventDefault();
    const i = chapterAt(state.tau);
    if (e.key === "ArrowRight") seekChapter(i + 1);
    else seekChapter(state.tau - tl.starts[i] > 2 ? i : i - 1);
  });
  // The language list: arrows move between languages, and from the search field into the list.
  sheet.addEventListener("keydown", (e) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const inSearch = e.target.matches?.("[data-lang-search]");
    if (!inSearch && !e.target.closest?.("[data-lang-list]")) return;
    const opts = [...panel.querySelectorAll("[data-lang-list] [role='option']")];
    if (!opts.length) return;
    if (inSearch && (e.key === "Home" || e.key === "End")) return;   // caret keys in the text field
    e.preventDefault();
    let k = opts.indexOf(e.target);
    if (e.key === "Home") k = 0;
    else if (e.key === "End") k = opts.length - 1;
    else if (inSearch) k = e.key === "ArrowDown" ? 0 : opts.length - 1;
    else k += e.key === "ArrowDown" ? 1 : -1;
    if (k < 0) return $("[data-lang-search]").focus();
    if (k >= opts.length) return edgeNudge(opts[opts.length - 1], 1, 4);
    opts[k].focus();
  });
  // Runs on every class change of the panel, so it must not write the class attribute when nothing
  // changes: classList.remove/add of an absent/present token still queue a mutation record, which
  // would call this again forever. toggle(name, false) writes only when the class is there.
  new MutationObserver(() => {
    if (panel.classList.contains("is-open")) return;
    cancelAnimationFrame(raf); raf = 0; last = 0;
    if (state.playing) setPlaying(false);
    director?.stop();
    closePop();
    closeSheet(true);                                 // closed from elsewhere: keep what was chosen
    clearTimeout(idleTimer);
    panel.classList.toggle("is-staged", false);
    syncFrozen();
  }).observe(panel, { attributes: true, attributeFilter: ["class"] });

  renderNarButtons();
  applyLocale();

  return {
    element: panel,
    /**
     * Opens Cosmic History. { fresh: true } starts from the Big Bang and forgets a saved place;
     * otherwise it continues this session's position, or resumes the one Safe exit stored.
     */
    open(opts) {
      const fresh = !!(opts && typeof opts === "object" && opts.fresh);
      visited = true;
      init();
      openOverlay(panel, playBtn);
      resize();
      const p = getPrefs() || {};
      const saved = p.cosmosResume;
      let note = null;
      if (fresh) {
        setTau(0);
        if (saved) setPref("cosmosResume", null);
      } else if (state.tau > 0.5 && state.tau < tl.total - 0.01) {
        note = "continuing";
      } else if (saved && Number.isFinite(saved.logT) && saved.logT > LOG_T0 + 1e-6 && saved.logT < LOG_T1) {
        setTau(tauOf(saved.logT));
        state.logT = saved.logT;                        // recompute() re-times this on the real timeline
        note = "resumed";
      } else setTau(0);
      mix.snap = true;
      if (!raf) raf = requestAnimationFrame(frame);
      refreshPrefs();
      syncFrozen();
      showResume(note);
      stagger(panel.querySelectorAll("[data-era-i]"), { step: 12, max: 220, cls: "ux-stagger-x" });
      ensureDirector().then(() => recompute());
    },
    // transport (Space) — see transport.js
    togglePlay() { setPlaying(!state.playing); },
    get playing() { return state.playing; },
    /** Called by the studio whenever preferences change. */
    refreshPrefs,
    /** Safe exit: remember the documentary position for the next launch (if the panel was used). */
    savePlace,
    /** Escape: clear the language search, else cancel the settings sheet, else close the media popover. True if it did. */
    dismiss() {
      const search = $("[data-lang-search]");
      if (sheetOpen()) {
        if (document.activeElement === search && search.value) {
          search.value = "";
          search.closest(".ux-search").classList.remove("is-filled");
          renderLangList();
          return true;
        }
        return closeSheet(false);
      }
      return closePop();
    },
    /** Opens the settings sheet ("lang" focuses the language search). */
    openSettings(section) { if (panel.classList.contains("is-open")) openSheet($("[data-settings]"), section); },
    /** Media panel: play a video source under every chapter (null = chapter videos). */
    setBackgroundOverride: setBackground,
    mediaStatus: () => director?.status() || null,
    mediaStatusAsync: async () => { await ensureDirector(); return director?.status() || null; },
    rescanMedia: rescan,
    // for tests / deep links
    setLogTime(lt) { setTau(tauOf(lt)); },
    timeline: () => ({ pace: tl.pace, total: tl.total, durs: [...tl.durs], starts: [...tl.starts], tau: state.tau, logT: state.logT, chapter: chapterAt(state.tau) }),
    locale: () => ({ lang: locLang, wanted: wantLang, status: loc?.status || "source", dir: isRtl(locLang) ? "rtl" : "ltr" }),
    eras: ERAS,
  };
}
