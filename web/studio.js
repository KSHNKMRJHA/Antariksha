// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — UI layer (claude edition)
// Settings sheet · Command palette · Shortcuts · Saved views · Branded capture
// Talks to the v1.2 app only through window.__antariksha (see app.js bridge)
// and to the desktop server through /api/studio/* and /api/moons.
// ═══════════════════════════════════════════════════════════════════════════

import { createInstruments, exportCsv, downloadText, provenance, epochLabel } from "./instruments.js";
import { createExplorer } from "./explorer.js";
import { createWow } from "./wow.js";
import { createCosmos } from "./cosmos.js";
import { createMissions } from "./missions.js";
import { createSpaceNow } from "./spacenow.js";
import { createGround } from "./ground.js";
import { createPictures, DEEP_PICTURES } from "./pictures.js";
import { createWorlds } from "./worlds.js";
import { registerTransport, activeTransport, spaceIsNative, createSpaceGesture, motion } from "./transport.js";
import { initUx, icon, swapHtml, swap, frecency, createTabbar, progressButton } from "./ui/ux.js";
import { LANGUAGES } from "./ui/i18n.js";
import { glass } from "/ui/glass/lens.js";

const shell = () => window.__antarikshaShell;

// Defaults v2 (requested 2026-12-18): Deep Space, 80% UI, 45% glass, minimal 75% labels
// without subtitles, Ultra quality, exposure 2.0, true moons on.
const PREFS_VERSION = 4;
const DEFAULTS = Object.freeze({
  _v: PREFS_VERSION,
  theme: "deep",
  labelStyle: "minimal",
  labelScale: 0.75,
  labelSubtitles: false,
  uiSize: 1,
  glassMode: "full",        // full: clear glass that shows and bends the sky behind it | light: plain and saves power
  glassClear: 0.8,
  quality: "ultra",
  exposure: 1,
  reduceMotion: false,
  mic: null,                // may Tara hear: null = ask, "yes", "no" (ui/glass/mic.js)
  startFull: true,          // the window opens in full screen (read by studio_server.py and Antariksha.exe)
  zen: false,
  zenDelay: 6,
  captureWatermark: true,
  captureScale: 2,
  captureLabels: true,
  moonEphemeris: true,
  mwVolume: true,
  mwLevel: "medium",
  mwBrightness: 1,
  nakshatraRing: false,
  spheresMusic: false,
  lightOrigin: "sun",
  lightSpeed: 600,
  labelDensity: "balanced",
  // Media & documentary (2026-12-19). New keys fill in from here; no version bump needed.
  mediaVolume: 0.9,
  voiceVolume: 1,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  duckMusic: true,
  docLang: "en",
  docVoice: true,
  docTts: false,
  docCaptions: true,
  docMusic: true,
  docPace: "documentary",
  docVideoOpacity: 1,
  docStarOpacity: 1,
  skyOpacity: 0.65,
  mediaRecent: [],
  // Cosmic History, round 7 (2026-12-19): screen language apart from narration, captions language
  // ("audio" = the narration language), text size, dimming while playing, and the place Safe exit saved.
  docUiLang: "en",
  docCapLang: "audio",
  docTextScale: 1,
  docStage: true,
  cosmosResume: null,
  lastSession: null,          // written by Safe exit: { mode, objectId, epoch, cosmos, savedAt }, offered once at the next start
});

// tint: the dark between the stars, the glow of the Milky Way and how strongly both take the colour
const THEMES = [
  { id: "deep", name: "Night sky", accent: "#ffc457", glass: [0.35, 0.42, 0.62], tint: null },
  { id: "saffron", name: "Saffron", accent: "#ff9f45", glass: [0.72, 0.42, 0.22], tint: { color: "#2a1206", glow: "#ffb673", amount: 0.75 } },
  { id: "aurora", name: "Aurora", accent: "#63e0bd", glass: [0.16, 0.56, 0.52], tint: { color: "#04231f", glow: "#7dffd9", amount: 0.7 } },
  { id: "graphite", name: "Graphite", accent: "#e8eaee", glass: [0.46, 0.47, 0.5], tint: { color: "#15161a", glow: "#c9ccd4", amount: 0.8 } },
  { id: "nightvision", name: "Red light", accent: "#ff6a58", glass: [0.62, 0.14, 0.1], tint: { color: "#1c0302", glow: "#ff3a28", amount: 1 } },
];

const LABEL_STYLES = [
  { id: "pill", name: "Pill" },
  { id: "minimal", name: "Minimal" },
  { id: "bracket", name: "Reticle" },
];

// scale: pixels drawn against the pixels of the screen. gap: the least time between two pictures, ms
const QUALITY = [
  { id: "auto", name: "Automatic", scale: 1, gap: 0 },
  { id: "battery", name: "Save battery", scale: 0.6, gap: 30, plain: true },
  { id: "balanced", name: "Balanced", scale: 0.8, gap: 0 },
  { id: "high", name: "High", scale: 1, gap: 0 },
  { id: "ultra", name: "Highest", scale: 1.5, gap: 0 },
];

const MODES = [
  { id: "solar", name: "Solar System", key: "1", glyph: "" },
  { id: "universe", name: "Wider Universe", key: "2", glyph: "" },
  { id: "satellites", name: "Earth Orbit", key: "3", glyph: "" },
  { id: "models", name: "3D Models", key: "4", glyph: "" },
];

const CREATOR = {
  name: "Kishan J.",
  role: "Creator, designer & maintainer",
  linkedin: "https://www.linkedin.com/in/kshnkmrjha/",
  github: "https://github.com/KSHNKMRJHA",
  repo: "https://github.com/KSHNKMRJHA/Antariksha",
};

const CREDITS_HTML = `
  <div class="studio-credit-card">
    <img src="/brand-icon-192.png" alt="" width="44" height="44">
    <div>
      <b>${CREATOR.name}</b>
      <small>${CREATOR.role}</small>
      <span class="studio-credit-links">
        <a href="${CREATOR.linkedin}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
        <a href="${CREATOR.github}" target="_blank" rel="noopener noreferrer">GitHub @KSHNKMRJHA ↗</a>
        <a href="${CREATOR.repo}" target="_blank" rel="noopener noreferrer">Project ↗</a>
      </span>
    </div>
  </div>
  <ul class="studio-credit-list">
    <li><b>Ephemerides</b> NASA/JPL DE430 &amp; 19 satellite kernels (423 moons, irregular swarms included) via NAIF SPICE · spiceypy (MIT)</li>
    <li><b>Milky Way volume</b> NAOJ simulation via OpenSpace · ray-cast method after OpenSpace (MIT)</li>
    <li><b>Satellites</b> CelesTrak element sets · python-sgp4 (MIT)</li>
    <li><b>Maps of the Earth, fires</b> NASA GIBS and FIRMS · EUMETSAT</li>
    <li><b>Sun, lightning, space weather</b> NASA SDO · NOAA GOES and SWPC · SOHO (ESA and NASA)</li>
    <li><b>Sounds and radio</b> University of Iowa (CC BY 4.0) · SatNOGS (CC BY-SA 4.0)</li>
    <li><b>Radar and sharp pictures</b> Capella Space (CC BY 4.0) · Vantor Open Data (CC BY-NC 4.0)</li>
    <li><b>Universe</b> OpenSpace 0.22.1 (MIT) · AMNH Digital Universe catalogs</li>
    <li><b>Stars</b> ESA/Gaia/DPAC, Gaia DR4 · ESA, Hipparcos (CC BY-NC 3.0 IGO) · star names: d3-celestial, O. Frohn (BSD)</li>
    <li><b>Imagery</b> NASA, JPL, STScI, CXC public-domain media · IAU constellation boundaries (Delporte 1930)</li>
    <li><b>Pictures</b> ISRO (Chandrayaan-3, Mars Orbiter Mission) · ISRO, IUCAA, SUIT team (Aditya-L1) · ESA/Webb and ESA/Hubble, NASA, CSA, STScI (CC BY 4.0)</li>
    <li><b>The Moon's ground</b> NASA, LRO: LROC (Arizona State University, Intuitive Machines) and LOLA (Barker et al. 2023)</li>
    <li><b>Asteroids we are watching</b> NASA/JPL CNEOS, Sentry</li>
    <li><b>Rendering</b> Three.js r172 (MIT)</li>
  </ul>
  <p class="studio-footnote">Antariksha is MIT-licensed · © 2026 ${CREATOR.name} Built with open-source science &amp; AI.</p>`;

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, attrs = {}, html = "") => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    node.setAttribute(k, v === true ? "" : v);
  }
  if (html) node.innerHTML = html;
  return node;
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const app = () => window.__antariksha;
const scene = () => window.__antariksha?.scene;
const announce = (msg) => (app()?.announce ? app().announce(msg) : console.info(msg));

// ── Preferences ────────────────────────────────────────────────────────────
const link = window.__antarikshaLink;                 // ui/link.js: settings and saved views, and the way to the Studio's server
let prefs = { ...DEFAULTS, ...migrate(link.settings) };
let bookmarks = link.views;

// Saved prefs from an older defaults version are dropped once, so the new defaults take effect.
// Saves from before round 7 showed Cosmic History's screen text in the narration language: keep that.
function upgrade(p) {
  if (p.docUiLang === undefined && typeof p.docLang === "string") p.docUiLang = p.docLang;
  return p;
}
function migrate(p) {
  if (p?._v === 2) {   // before the glass layout: brightness was another scale, size and glass had other names
    const { uiScale, glassAlpha, exposure, ...rest } = p;
    p = { ...rest, _v: PREFS_VERSION };
  }
  if (p?._v === 3) p = { ...p, zen: false, _v: PREFS_VERSION };   // carried over from the old layout, it hid the bar on the left
  return p && p._v === PREFS_VERSION ? upgrade(p) : {};
}
if (link.loaded && link.settings._v !== PREFS_VERSION) link.replace({ ...migrate(link.settings), _v: PREFS_VERSION });

function setPref(key, value) {
  prefs[key] = value;
  applyPrefs();
  if (key === "moonEphemeris") refreshMoons().then(syncSheet);
  link.set(key, value);
  syncSheet();
}

/** All settings at once: for "Put all settings back" and its undo. */
function putPrefs(to) {
  prefs = { ...to };
  // only what differs from the way it came; setPref alone would send one key and leave the rest as it was on the disk
  link.replace({ ...Object.fromEntries(Object.entries(to).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(DEFAULTS[k]))), _v: PREFS_VERSION });
  setPref("theme", prefs.theme);
  refreshMoons().then(syncSheet);
}

function applyPrefs() {
  const root = document.documentElement;
  root.dataset.studioTheme = prefs.theme;
  root.dataset.labelStyle = prefs.labelStyle;
  root.dataset.labelSubtitles = prefs.labelSubtitles ? "on" : "off";
  root.dataset.reduceMotion = prefs.reduceMotion ? "on" : "off";
  root.style.setProperty("--ui-scale", String(0.9 * prefs.uiSize));
  root.style.setProperty("--ui", String(prefs.uiSize));
  root.style.setProperty("--label-scale", String(prefs.labelScale));
  const theme = THEMES.find((t) => t.id === prefs.theme) || THEMES[0];
  root.dataset.glassMode = prefs.glassMode;
  root.style.setProperty("--accent", theme.accent);
  Object.assign(glass, { mode: prefs.glassMode, clear: prefs.glassClear, tint: theme.glass });
  scene()?.setSpaceTint?.(theme.tint);
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = { saffron: "#160e0a", aurora: "#061416", graphite: "#101114", nightvision: "#140302" }[prefs.theme] || "#070914";
  applySceneQuality();
  armZen();
  wow?.applyPrefs(prefs);
  scene()?.studio?.()?.setLabelDensity?.(prefs.labelDensity);
  cosmos?.refreshPrefs?.();
}

let autoScale = 1;
let fpsNow = 0;
const quality = () => QUALITY.find((x) => x.id === prefs.quality) || QUALITY[0];

function applySceneQuality() {
  const q = quality();
  glass.frameGap = q.gap;
  scene()?.setPictureScale?.(q.id === "auto" ? autoScale : q.scale);
  scene()?.setExposure?.(prefs.exposure);
}

/** What is being drawn right now, for Settings. */
function pictureNow() {
  const c = document.querySelector("#sceneCanvas canvas");
  return c ? `${c.width} × ${c.height} pixels${fpsNow ? `, ${Math.round(fpsNow)} pictures a second` : ""}. 30 a second while nothing moves` : "";
}

// Automatic: start at the full size of the screen, go down only while the picture is slow, and come back.
(function monitorFrameRate() {
  let frames = 0, windowStart = performance.now(), good = 0, last = -1, spoilt = false;
  document.addEventListener("visibilitychange", () => { spoilt = true; });
  const tick = (now) => {
    const drawn = scene()?.studio?.().renderer.info.render.frame ?? 0;   // pictures drawn, not screen refreshes
    if (drawn !== last) { frames++; last = drawn; }
    if (glass.resting) spoilt = true;
    if (now - windowStart >= 2000) {
      const fair = !spoilt && now - windowStart < 3000;
      spoilt = false;
      fpsNow = (frames * 1000) / (now - windowStart);
      frames = 0;
      windowStart = now;
      if (fair && prefs.quality === "auto" && document.visibilityState === "visible" && scene() && !overlays.size) {
        if (fpsNow < 28 && autoScale > 0.5) { autoScale = Math.max(0.5, autoScale - 0.125); good = 0; applySceneQuality(); }
        else if (fpsNow > 55 && autoScale < 1 && ++good >= 3) { autoScale = Math.min(1, autoScale + 0.125); good = 0; applySceneQuality(); }
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();

/** What another window changed, or what the Studio says about its files and about itself. */
function heard(what) {
  if (what === "state") {
    bookmarks = link.views;
    const now = { ...DEFAULTS, ...migrate(link.settings) }, changed = Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(prefs[k]));
    if (changed.length) { prefs = now; applyPrefs(); if (changed.includes("moonEphemeris")) refreshMoons().then(syncSheet); }
    syncSheet();
  }
  if (what === "gone") tellBar("gone", "The Studio's engine has stopped. Start Antariksha again, then this window goes on by itself.");
  if (what === "back") tellBar("gone", "");
  if (what === "notices" && link.notices.length) tellBar("files", link.notices.map((n) =>
    n.lost ? `${n.lost} damaged ${n.lost === 1 ? "entry" : "entries"} in ${n.what} had to be left out.`
      : `The file with ${n.what} was damaged. ${n.back ? "The last good copy is back." : "It starts empty."} The damaged file is kept as ${n.file}.`).join(" "), () => link.noticed());
}
/** A line at the top that stays until it is read, or until what it says is over. */
function tellBar(id, text, read) {
  document.getElementById(`tell-${id}`)?.remove();
  if (!text || exiting) return;
  const bar = el("div", { class: "studio-surface", role: "alert", id: `tell-${id}` }, `<span>${esc(text)}</span>${read ? '<button type="button" class="studio-btn is-primary">OK</button>' : ""}`);
  (document.getElementById("tell") || document.body.appendChild(el("div", { id: "tell" }))).append(bar);
  if (read) bar.querySelector("button").onclick = () => { bar.remove(); read(); };
}

// ── True moon ephemerides (merged SPICE engine) ────────────────────────────
let moonFetch = null;
let moonInfo = { live: 0, total: 0, note: "" };
async function refreshMoons() {
  const s = scene();
  if (!s?.setMoonEphemeris) return;
  if (!prefs.moonEphemeris) { s.setMoonEphemeris(null); moonInfo = { ...s.moonEphemerisStatus(), note: "off" }; return; }
  const epoch = app()?.getEpoch?.();
  if (!epoch) return;
  const key = epoch.toISOString();
  if (moonFetch === key) return;
  moonFetch = key;
  try {
    const data = await fetch(`/api/moons?epoch=${encodeURIComponent(key)}`).then((r) => r.json());
    if (moonFetch !== key) return;
    if (data.error) throw new Error(data.error);
    s.setMoonEphemeris(data.systems);
    moonInfo = { ...s.moonEphemerisStatus(), note: Object.keys(data.skipped || {}).length ? "partial coverage" : "" };
  } catch (err) {
    s.setMoonEphemeris(null);
    moonInfo = { live: 0, total: 0, note: String(err.message || err) };
  } finally {
    if (moonFetch === key) moonFetch = null;
  }
}
window.addEventListener("antariksha:positions", () => { const c = window.__antarikshaClock; if (!c?.playing && !c?.dragging) refreshMoons(); });

// ── Overlay management ─────────────────────────────────────────────────────
const overlays = new Set();
let backdrop;

let openedFrom = null;
function openOverlay(node, focusTarget) {
  if (!overlays.has(node)) openedFrom = document.activeElement === document.body ? null : document.activeElement;
  for (const other of [...overlays]) if (other !== node) closeOverlay(other);
  node.classList.add("is-open");
  node.removeAttribute("inert");
  overlays.add(node);
  backdrop.classList.add("is-open");
  backdrop.classList.toggle("is-clear", node.classList.contains("studio-missions"));   // these panels change what the map shows
  document.body.classList.add("studio-overlay-open");
  syncSceneHold();
  requestAnimationFrame(() => (focusTarget || node).focus?.());
}

/** Overlays that take the whole window and have keys of their own. */
const coversAll = (n) => ["studio-cosmos", "studio-guide", "studio-explorer"].some((c) => n.classList.contains(c));

// The map stops drawing while Cosmic History or the mission guide covers it (opaque and full-window).
function syncSceneHold() {
  scene()?.studio?.()?.holdRender?.([...overlays].some(coversAll));
}

function closeOverlay(node) {
  const had = node.contains(document.activeElement), back = openedFrom;
  node.classList.remove("is-open");
  node.setAttribute("inert", "");
  overlays.delete(node);
  if (!overlays.size) {
    backdrop.classList.remove("is-open");
    document.body.classList.remove("studio-overlay-open");
    if (had && back?.isConnected) back.focus({ preventScroll: true });
  }
  syncSceneHold();
}


const closeAll = () => [...overlays].forEach(closeOverlay);

// ── Settings sheet ─────────────────────────────────────────────────────────
let sheet;
let studioVersion = "";

/** The version comes from the server (its file VERSION, which every update brings along) and shows wherever
    the program is named: the window title, the brand, Settings, the About page and exported files. */
async function showVersion() {
  try { studioVersion ||= (await (await fetch("/api/studio/info", { cache: "no-store" })).json()).version || ""; } catch { return; }
  document.title = `Antariksha Studio ${studioVersion}`.trim();
  document.querySelectorAll("[data-studio-version]").forEach((n) => { n.textContent = studioVersion; });
}

function buildSheet() {
  sheet = el("aside", { class: "studio-sheet studio-surface", role: "dialog", "aria-modal": "true", "aria-labelledby": "studioSheetTitle", tabindex: "-1", inert: true });
  sheet.innerHTML = `
    <header class="studio-sheet-head">
      <img src="/brand-icon-192.png" alt="">
      <div><span class="studio-kicker">Studio <span data-studio-version></span></span><h2 id="studioSheetTitle">Observatory settings</h2></div>
      <button type="button" class="studio-close" data-close aria-label="Close settings">${icon("close")}</button>
    </header>
    <div class="studio-sheet-body">
      <section class="studio-section" data-sheet-sec="theme">
        <span class="studio-kicker">Theme</span>
        <div class="studio-swatches" role="group" aria-label="Colour theme">
          ${THEMES.map((t) => `<button type="button" class="studio-swatch" data-theme="${t.id}" aria-pressed="false" style="--sw:${t.swatch}"><i></i>${t.name}</button>`).join("")}
        </div>
        <div class="studio-row"><span>Daylight sky</span><button type="button" class="studio-switch" role="switch" data-daylight aria-checked="false" aria-label="Daylight sky"></button></div>
      </section>

      <section class="studio-section" data-sheet-sec="interface">
        <span class="studio-kicker">Interface</span>
        <div class="studio-row studio-row-stack">
          <div class="studio-row-line"><label for="studioUiScale">Interface scale</label><output data-out="uiScale"></output></div>
          <input id="studioUiScale" class="studio-range" type="range" min="0.8" max="1.3" step="0.05" data-range="uiScale">
        </div>
        <div class="studio-row studio-row-stack">
          <div class="studio-row-line"><label for="studioGlass">Panel opacity</label><output data-out="glassAlpha"></output></div>
          <input id="studioGlass" class="studio-range" type="range" min="0.45" max="0.97" step="0.01" data-range="glassAlpha">
        </div>
        <div class="studio-row"><span>Zen mode: hide HUD when idle</span><button type="button" class="studio-switch" role="switch" data-switch="zen" aria-label="Zen mode"></button></div>
        <div class="studio-row studio-row-stack" data-zen-delay-row>
          <div class="studio-row-line"><label for="studioZenDelay">Idle delay</label><output data-out="zenDelay"></output></div>
          <input id="studioZenDelay" class="studio-range" type="range" min="2" max="30" step="1" data-range="zenDelay">
        </div>
        <div class="studio-row"><span>Reduce motion</span><button type="button" class="studio-switch" role="switch" data-switch="reduceMotion" aria-label="Reduce motion"></button></div>
      </section>

      <section class="studio-section" data-sheet-sec="labels">
        <span class="studio-kicker">Labels</span>
        <div class="studio-row"><span>Style</span>
          <div class="studio-seg" role="group" aria-label="Label style">
            ${LABEL_STYLES.map((s) => `<button type="button" data-label-style="${s.id}" aria-pressed="false">${s.name}</button>`).join("")}
          </div>
        </div>
        <div class="studio-row studio-row-stack">
          <div class="studio-row-line"><label for="studioLabelScale">Label size</label><output data-out="labelScale"></output></div>
          <input id="studioLabelScale" class="studio-range" type="range" min="0.75" max="1.5" step="0.05" data-range="labelScale">
        </div>
        <div class="studio-row"><span>Show subtitles (type · distance)</span><button type="button" class="studio-switch" role="switch" data-switch="labelSubtitles" aria-label="Show label subtitles"></button></div>
        <div class="studio-row"><span>Label density <small class="studio-muted">declutter catalogue &amp; satellite labels</small></span>
          <div class="studio-seg" role="group" aria-label="Label density">${[["minimal", "Few"], ["balanced", "Balanced"], ["all", "All"]].map(([v, n]) => `<button type="button" data-label-density="${v}" aria-pressed="false">${n}</button>`).join("")}</div></div>
        <div class="studio-row"><span>Time scrubber <small class="studio-muted">1850–2150 timeline with events</small></span><button type="button" class="studio-switch" role="switch" data-switch="scrubber" aria-label="Time scrubber"></button></div>
      </section>

      <section class="studio-section" data-sheet-sec="rendering">
        <span class="studio-kicker">Rendering</span>
        <div class="studio-row"><span>Quality</span>
          <div class="studio-seg" role="group" aria-label="Render quality">
            ${QUALITY.map((q) => `<button type="button" data-quality="${q.id}" aria-pressed="false" title="Pixel ratio cap ${q.cap}×">${q.name}</button>`).join("")}
          </div>
        </div>
        <div class="studio-row studio-row-stack">
          <div class="studio-row-line"><label for="studioExposure">Exposure</label><output data-out="exposure"></output></div>
          <input id="studioExposure" class="studio-range" type="range" min="0.5" max="2" step="0.05" data-range="exposure">
        </div>
        <div class="studio-row"><span>True moon positions <small class="studio-muted">JPL satellite kernels</small></span><button type="button" class="studio-switch" role="switch" data-switch="moonEphemeris" aria-label="True moon positions"></button></div>
        <p class="studio-footnote" data-moon-status></p>
      </section>

      <section class="studio-section" data-sheet-sec="spectacle">
        <span class="studio-kicker">Spectacle</span>
        <div class="studio-actions">
          <button type="button" class="studio-btn is-primary" data-action="journey">${icon("zoom")}Zoom journey</button>
          <button type="button" class="studio-btn" data-action="explorer">${icon("moon")}Moon explorer</button>
          <button type="button" class="studio-btn" data-action="worlds">${icon("planet")}Names on other worlds</button>
          <button type="button" class="studio-btn" data-action="light">${icon("rings")}Light-travel sphere</button>
          <button type="button" class="studio-btn" data-action="cosmos">${icon("burst")}Cosmic history</button>
          <button type="button" class="studio-btn" data-action="missions">${icon("satellite")}Spacecraft missions</button>
          <button type="button" class="studio-btn" data-action="spacenow">${icon("globe")}Space right now</button>
        </div>
        <div class="studio-row"><span>Light sphere starts at</span>
          <div class="studio-seg" role="group" aria-label="Light sphere origin">${[["sun", "Sun"], ["earth", "Earth"]].map(([v, n]) => `<button type="button" data-light-origin="${v}" aria-pressed="false">${n}</button>`).join("")}</div></div>
        <div class="studio-row"><span>Light sphere speed</span>
          <div class="studio-seg" role="group" aria-label="Light sphere speed">${[1, 60, 600, 6000].map((v) => `<button type="button" data-light-speed="${v}" aria-pressed="false">${v === 1 ? "Real" : `${v}×`}</button>`).join("")}</div></div>
        <div class="studio-row"><span>Volumetric Milky Way <small class="studio-muted">Universe → Milky Way 3D</small></span><button type="button" class="studio-switch" role="switch" data-switch="mwVolume" aria-label="Volumetric Milky Way"></button></div>
        <div class="studio-row"><span>Volume detail</span>
          <div class="studio-seg" role="group" aria-label="Milky Way volume detail">${[["low", "Low · 8 MB"], ["medium", "High · 64 MB"], ["full", "Full · 512 MB"]].map(([v, n]) => `<button type="button" data-mw-level="${v}" aria-pressed="false">${n}</button>`).join("")}</div></div>
        <div class="studio-row studio-row-stack">
          <div class="studio-row-line"><label for="studioMwBright">Galaxy brightness</label><output data-out="mwBrightness"></output></div>
          <input id="studioMwBright" class="studio-range" type="range" min="0.3" max="3" step="0.05" data-range="mwBrightness">
        </div>
        <div class="studio-row"><span>Nakshatra ring <small class="studio-muted">27 lunar mansions, sidereal</small></span><button type="button" class="studio-switch" role="switch" data-switch="nakshatraRing" aria-label="Nakshatra ring"></button></div>
        <div class="studio-row"><span>Music of the spheres <small class="studio-muted">planets play notes in time-lapse</small></span><button type="button" class="studio-switch" role="switch" data-switch="spheresMusic" aria-label="Music of the spheres"></button></div>
      </section>

      <!-- filled by web/ui/voiceover.js: voice, language, tone, speed -->
      <section class="studio-section" data-sheet-sec="voice"></section>

      <section class="studio-section" data-sheet-sec="media">
        <span class="studio-kicker">Media &amp; audio</span>
        <div class="studio-actions">
          <button type="button" class="studio-btn" data-action="cosmos">${icon("burst")}Documentary</button>
        </div>
        ${[["mediaVolume", "Master volume"], ["voiceVolume", "Narration"], ["musicVolume", "Music"], ["sfxVolume", "Sound effects"]].map(([k, n]) => `
        <div class="studio-row studio-row-stack">
          <div class="studio-row-line"><label for="studio-${k}">${n}</label><output data-out="${k}"></output></div>
          <input id="studio-${k}" class="studio-range" type="range" min="0" max="1" step="0.05" data-range="${k}">
        </div>`).join("")}
        <div class="studio-row"><span>Lower music under narration</span><button type="button" class="studio-switch" role="switch" data-switch="duckMusic" aria-label="Lower music under narration"></button></div>
        <div class="studio-row"><span>Narration language</span>
          <div class="studio-seg" role="group" aria-label="Narration language"><button type="button" data-doc-lang="en" aria-pressed="false">English</button><button type="button" data-doc-lang="hi" lang="hi" aria-pressed="false">हिन्दी</button></div></div>
        <div class="studio-row"><label for="studioDocUiLang">Cosmic History screen language <small class="studio-muted">titles and controls; set apart from narration</small></label>
          <select id="studioDocUiLang" class="studio-input" data-select="docUiLang">${LANGUAGES.map((l) => `<option value="${l.code}" lang="${l.code}">${esc(l.code === "en" ? l.name : `${l.name} (${l.english})`)}</option>`).join("")}</select></div>
        <div class="studio-row"><span>Documentary pace</span>
          <div class="studio-seg" role="group" aria-label="Documentary pace"><button type="button" data-doc-pace="documentary" aria-pressed="false">Documentary</button><button type="button" data-doc-pace="quick" aria-pressed="false">Quick</button></div></div>
        <div class="studio-row"><span>Narration</span><button type="button" class="studio-switch" role="switch" data-switch="docVoice" aria-label="Narration"></button></div>
        <div class="studio-row"><span>Captions</span><button type="button" class="studio-switch" role="switch" data-switch="docCaptions" aria-label="Captions"></button></div>
        <div class="studio-row"><span>Documentary music</span><button type="button" class="studio-switch" role="switch" data-switch="docMusic" aria-label="Documentary music"></button></div>
        <div class="studio-row"><span>Preview voice <small class="studio-muted">system speech when there is no recording</small></span><button type="button" class="studio-switch" role="switch" data-switch="docTts" aria-label="Preview voice"></button></div>
        <p class="studio-footnote" data-media-path>Media folder: checking…</p>
      </section>

      <section class="studio-section" data-sheet-sec="capture">
        <span class="studio-kicker">Capture &amp; views</span>
        <div class="studio-actions">
          <button type="button" class="studio-btn is-primary" data-action="capture">${icon("camera")}Save snapshot</button>
          <button type="button" class="studio-btn" data-action="open-captures">${icon("folder")}Open folder</button>
          <button type="button" class="studio-btn" data-action="save-view">${icon("save")}Save view</button>
        </div>
        <div class="studio-row"><span>Snapshot resolution</span>
          <div class="studio-seg" role="group" aria-label="Snapshot resolution">
            ${[1, 2, 4].map((x) => `<button type="button" data-capture-scale="${x}" aria-pressed="false">${x}×</button>`).join("")}
          </div>
        </div>
        <div class="studio-row"><span>Include labels in snapshots</span><button type="button" class="studio-switch" role="switch" data-switch="captureLabels" aria-label="Include labels in snapshots"></button></div>
        <div class="studio-row"><span>Brand watermark on snapshots</span><button type="button" class="studio-switch" role="switch" data-switch="captureWatermark" aria-label="Watermark snapshots"></button></div>
        <div class="studio-actions">
          <button type="button" class="studio-btn" data-action="export-positions-csv">Export positions CSV</button>
          <button type="button" class="studio-btn" data-action="export-positions-json">Export JSON</button>
          <button type="button" class="studio-btn" data-action="export-view">Export view</button>
        </div>
        <div data-bookmark-list></div>
      </section>

      <section class="studio-section" data-sheet-sec="engine">
        <span class="studio-kicker">Engine</span>
        <div class="studio-status" data-status><span>Checking…</span></div>
        <p class="studio-footnote" data-paths></p>
        <div class="studio-actions">
          <button type="button" class="studio-btn" data-action="tour">Guided tour</button>
          <button type="button" class="studio-btn" data-action="shortcuts">Keyboard shortcuts</button>
          <button type="button" class="studio-btn" data-action="reset" data-ux-hold="1100" data-ux-hold-hint="Hold to reset everything">${icon("refresh")}Reset to defaults</button>
        </div>
      </section>

      <section class="studio-section" data-sheet-sec="credits">
        <span class="studio-kicker">Credits</span>
        ${CREDITS_HTML}
      </section>
    </div>`;
  document.body.append(sheet);
  // tilt only on the single feature cards: swatches are small radio-like choices, and the
  // primary buttons in this scrolling sheet stay still (no magnetic pull inside a list)
  sheet.querySelectorAll(".studio-credit-card").forEach((n) => n.setAttribute("data-ux", "tilt"));
  // Section tabs: sticky, follow the scroll, shrink to icons once scrolled, grow into a menu.
  const SECTIONS = [
    ["theme", "Theme", "palette", "Colours and daylight"], ["interface", "Interface", "sliders", "Scale, glass, zen, motion"],
    ["labels", "Labels", "tag", "Style, size, density"], ["rendering", "Rendering", "cube", "Quality, exposure, moons"],
    ["spectacle", "Spectacle", "planet", "Journeys, light sphere, galaxy"], ["voice", "Voiceover", "voice", "Object voice, language, tone"],
    ["media", "Media", "music", "Volume, narration, language"],
    ["capture", "Capture", "camera", "Snapshots and saved views"], ["engine", "Engine", "chip", "Status, tour, reset"],
    ["credits", "Credits", "heart", "Who made this"],
  ];
  createTabbar({
    scroller: sheet.querySelector(".studio-sheet-body"),
    items: SECTIONS.map(([id, label, ic, desc]) => ({ id, label, icon: ic, desc, el: sheet.querySelector(`[data-sheet-sec="${id}"]`) })),
    moreLabel: "All sections",
  });

  sheet.addEventListener("change", (e) => {
    const key = e.target.dataset?.select;
    if (key) setPref(key, e.target.value);
  });
  sheet.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.matches("[data-close]")) return closeOverlay(sheet);
    if (t.dataset.theme) return setPref("theme", t.dataset.theme);
    if (t.dataset.labelStyle) return setPref("labelStyle", t.dataset.labelStyle);
    if (t.dataset.labelDensity) return setPref("labelDensity", t.dataset.labelDensity);
    if (t.dataset.quality) return setPref("quality", t.dataset.quality);
    if (t.dataset.captureScale) return setPref("captureScale", Number(t.dataset.captureScale));
    if (t.dataset.mwLevel) return setPref("mwLevel", t.dataset.mwLevel);
    if (t.dataset.lightOrigin) return setPref("lightOrigin", t.dataset.lightOrigin);
    if (t.dataset.lightSpeed) return setPref("lightSpeed", Number(t.dataset.lightSpeed));
    if (t.dataset.docLang) return setPref("docLang", t.dataset.docLang);
    if (t.dataset.docPace) return setPref("docPace", t.dataset.docPace);
    if (t.dataset.switch) return setPref(t.dataset.switch, !prefs[t.dataset.switch]);
    if (t.hasAttribute("data-daylight")) return toggleDaylight();
    if (t.dataset.bookmarkApply != null) return applyBookmark(t.dataset.bookmarkApply);
    if (t.dataset.bookmarkDelete != null) return deleteBookmark(t.dataset.bookmarkDelete);
    if (t.dataset.action) return runAction(t.dataset.action);
  });
  sheet.addEventListener("input", (e) => {
    const key = e.target.dataset?.range;
    if (key) setPref(key, Number(e.target.value));
  });
  window.dispatchEvent(new CustomEvent("antariksha:sheet-ready", { detail: sheet }));  // voiceover.js fills its section
}

function syncSheet() {
  if (!sheet) return;
  sheet.querySelectorAll("[data-theme]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.theme === prefs.theme)));
  sheet.querySelectorAll("[data-label-style]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.labelStyle === prefs.labelStyle)));
  sheet.querySelectorAll("[data-quality]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.quality === prefs.quality)));
  sheet.querySelectorAll("[data-capture-scale]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.captureScale) === prefs.captureScale)));
  sheet.querySelectorAll("[data-mw-level]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mwLevel === prefs.mwLevel)));
  sheet.querySelectorAll("[data-label-density]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.labelDensity === prefs.labelDensity)));
  sheet.querySelectorAll("[data-light-origin]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lightOrigin === prefs.lightOrigin)));
  sheet.querySelectorAll("[data-light-speed]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.lightSpeed) === prefs.lightSpeed)));
  sheet.querySelectorAll("[data-doc-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.docLang === prefs.docLang)));
  sheet.querySelectorAll("[data-doc-pace]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.docPace === prefs.docPace)));
  const ms = sheet.querySelector("[data-moon-status]");
  if (ms) ms.textContent = !prefs.moonEphemeris ? "Moons use illustrative circular motion." : moonInfo.live ? `${moonInfo.live} of ${moonInfo.total} rendered moons placed from JPL ephemerides for this epoch${moonInfo.note ? ` (${moonInfo.note})` : ""}. Orbit sizes are enlarged for visibility; directions and orbit planes are real.` : moonInfo.note ? `Unavailable: ${moonInfo.note}` : "Waiting for the first epoch…";
  sheet.querySelectorAll("[data-switch]").forEach((b) => b.setAttribute("aria-checked", String(!!prefs[b.dataset.switch])));
  sheet.querySelector("[data-daylight]").setAttribute("aria-checked", String(document.body.dataset.theme === "day"));
  sheet.querySelectorAll("[data-range]").forEach((r) => { r.value = prefs[r.dataset.range]; });
  sheet.querySelectorAll("[data-select]").forEach((s) => { const v = String(prefs[s.dataset.select] ?? ""); if (s.value !== v) s.value = v; });
  const pc = (v) => `${Math.round(v * 100)}%`;
  const fmt = { uiScale: pc, labelScale: pc, glassAlpha: pc, exposure: (v) => v.toFixed(2), zenDelay: (v) => `${v}s`, mwBrightness: pc, mediaVolume: pc, voiceVolume: pc, musicVolume: pc, sfxVolume: pc };
  sheet.querySelectorAll("[data-out]").forEach((o) => { o.textContent = prefs[o.dataset.out] === undefined ? "" : fmt[o.dataset.out](prefs[o.dataset.out]); });
  sheet.querySelector("[data-zen-delay-row]").hidden = !prefs.zen;
  const list = sheet.querySelector("[data-bookmark-list]");
  list.innerHTML = bookmarks.length
    ? bookmarks.map((b) => `<div class="studio-row"><span>${esc(b.name)}</span><span class="studio-actions" style="margin:0"><button type="button" class="studio-btn" data-bookmark-apply="${esc(b.id)}">Go</button><button type="button" class="studio-btn" data-bookmark-delete="${esc(b.id)}" data-ux-hold="700" data-ux-hold-hint="Hold to delete" aria-label="Delete view ${esc(b.name)} (press and hold)" title="Press and hold to delete">${icon("trash")}</button></span></div>`).join("")
    : `<p class="studio-footnote">No saved views yet. A view stores the workspace, selected object and epoch.</p>`;
}

async function refreshEngineStatus() {
  const box = sheet.querySelector("[data-status]");
  try {
    const info = await fetch("/api/studio/info").then((r) => r.json());
    const c = info.capabilities || {};
    const items = [["DE430 SPICE", c.de430 && c.spice], ["SGP4 satellites", c.sgp4], ["OpenSpace pack", c.openSpaceData], ["Encyclopedia", c.v2Cards], ["Sky catalog", c.skyCatalog], [`Moon systems ${(c.moonSystems || []).length}/7 · 423 moons`, (c.moonSystems || []).length > 0], ["Milky Way volume", c.milkyWayVolume], ["Eclipse & event finders", c.eventFinders], ["Almanac 1850–2150", c.almanac], [`Missions ${c.missions || 0} · craft models ${c.missionModels || 0}`, c.missions > 0], ["Media folder", c.mediaFolder], [`Python ${info.python}`, true], [`${Math.round(fpsNow)} fps · ${Math.round(glass.scale * 100)}% picture size`, fpsNow >= 28]];
    box.innerHTML = items.map(([n, ok]) => `<span class="${ok ? "is-ok" : ""}">${esc(n)}</span>`).join("");
    sheet.querySelector("[data-paths]").textContent = `${info.edition} ${info.version} · data ${info.paths?.data}`;
    sheet.querySelector("[data-media-path]").textContent = info.paths?.media
      ? `Media folder: ${info.paths.media}${c.mediaFolder ? "" : " (create it to add videos, narration and music)"} · documentary files go in cosmos/, your own clips in library/.`
      : "";
  } catch {
    box.innerHTML = `<span>Studio server offline (static mode)</span>`;
    sheet.querySelector("[data-media-path]").textContent = "";
  }
}

function openSheet() {
  if (shell()) return shell().settings();
  syncSheet();
  refreshEngineStatus();
  openOverlay(sheet, sheet.querySelector(".studio-close"));
}

// ── Shortcuts overlay ──────────────────────────────────────────────────────
let shortcuts;
const SHORTCUTS = [
  ["Command palette", ["Ctrl", "Shift", "P"]],
  ["Command palette", ["F1"]],
  ["Search objects", ["Ctrl", "K"]],
  ["Studio settings", ["Ctrl", ","]],
  ["Solar · Universe · Orbit · Models", ["1", "2", "3", "4"]],
  ["Toggle all panels", ["H"]],
  ["Zen mode", ["Z"]],
  ["Cycle theme", ["T"]],
  ["Cycle label style", ["L"]],
  ["Instruments (measure & calculate)", ["I"]],
  ["Sky events: eclipses & Jupiter's moons", ["E"]],
  ["Moon system explorer (423 moons)", ["M"]],
  ["Names on other worlds, and the sharp Moon", ["K"]],
  ["Zoom journey", ["J"]],
  ["Cosmic history: Big Bang to far future", ["B"]],
  ["Play / pause: history, moons, journey, light, screen, time-lapse", ["Space"]],
  ["Stop (or start) time and 3D motion together: press twice quickly", ["Space", "Space"]],
  ["Media: video, audio, YouTube, music bed", ["P"]],
  ["APOD gallery: 30 years of Astronomy Pictures of the Day", ["G"]],
  ["Spacecraft missions & trajectories", ["V"]],
  ["Space right now (live data)", ["W"]],
  ["Light-travel sphere", ["R"]],
  ["Music of the spheres", ["S"]],
  ["Save snapshot (hi-res)", ["C"]],
  ["Jump to now", ["N"]],
  ["Epoch ±1 day", ["[", "]"]],
  ["Reset camera", ["Home"]],
  ["Free camera", ["O"]],
  ["Full screen", ["F"]],
  ["Safe exit: save everything and close", ["Ctrl", "Q"]],
  ["This help", ["?"]],
  ["Guided tour", ["F2"]],
  ["Close / back", ["Esc"]],
];

function buildShortcuts() {
  shortcuts = el("section", { class: "studio-shortcuts studio-surface", role: "dialog", "aria-modal": "true", "aria-label": "Keyboard shortcuts", tabindex: "-1", inert: true });
  shortcuts.innerHTML = `<span class="studio-kicker">Antariksha Studio</span><h2>Keyboard shortcuts</h2>
    <div class="studio-shortcut-grid">${SHORTCUTS.map(([n, keys]) => `<div><span>${n}</span><span>${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join("")}</span></div>`).join("")}</div>`;
  document.body.append(shortcuts);
}

// ── Command palette ────────────────────────────────────────────────────────
let palette, paletteInput, paletteList;
let instruments;
let explorer;
let wow;
let cosmos, missions, spacenow, pictures, ground, worlds;
let bodies = [];

function showGalaxy() {
  if (!prefs.mwVolume) setPref("mwVolume", true);
  const sel = document.getElementById("universeDataset");
  if (app()?.getMode?.() === "universe") app().loadUniverse("milky-way");
  else { if (sel) sel.value = "milky-way"; app()?.setAtlasMode?.("universe", true); }
}
let paletteItems = [];
let activeIndex = 0;

function commands() {
  const list = [];
  for (const m of MODES) list.push({ group: "Workspace", glyph: m.glyph, title: `Go to ${m.name}`, hint: m.key, run: () => switchMode(m.id) });
  for (const b of bodies) list.push({ group: "Objects", glyph: "", title: b.name, sub: b.kind, run: () => goToBody(b.id) });
  bookmarks.forEach((b) => list.push({ group: "Saved views", glyph: "", title: b.name, sub: b.mode, run: () => applyBookmark(b.id) }));
  list.push(
    { group: "Time", glyph: "", title: "Jump to now", hint: "N", run: () => clickId("nowButton") },
    { group: "Time", glyph: "", title: "Epoch −1 day", hint: "[", run: () => clickId("dateBack") },
    { group: "Time", glyph: "", title: "Epoch +1 day", hint: "]", run: () => clickId("dateForward") },
    { group: "Time", glyph: "", title: "Play / pause time-lapse", run: () => clickId("timeLapseToggle") },
    { group: "View", glyph: "", title: "Free camera on / off", hint: "O", run: () => clickId("freeCamera") },
    { group: "View", glyph: "", title: "Reset camera", hint: "Home", run: () => clickId("viewHome") },
    { group: "View", glyph: "", title: "Toggle all panels", hint: "H", run: () => clickId("hudCollapseAll") },
    { group: "View", glyph: "", title: prefs.zen ? "Turn zen mode off" : "Turn zen mode on", hint: "Z", run: () => setPref("zen", !prefs.zen) },
    { group: "View", glyph: "", title: "Toggle full screen", hint: "F", run: () => clickId("fullscreenButton") },
    { group: "View", glyph: "", title: "Toggle daylight sky", run: toggleDaylight },
    { group: "Capture", glyph: "", title: "Save snapshot of the 3D view", hint: "C", run: captureSnapshot },
    { group: "Capture", glyph: "", title: "Start / stop video recording", run: () => clickId("recordToggle") },
    { group: "Capture", ic: "folder", title: "Open snapshots folder", run: () => runAction("open-captures") },
    { group: "Capture", glyph: "", title: "Save current view…", run: () => runAction("save-view") },
    { group: "Export", glyph: "", title: "Export positions as CSV", run: () => exportPositions("csv") },
    { group: "Export", glyph: "", title: "Export positions + moons as JSON", run: () => exportPositions("json") },
    { group: "Export", glyph: "", title: "Export current view (JSON)", run: exportView },
  );
  list.push(
    { group: "Spectacle", glyph: "", title: "Zoom journey: Earth to the cosmic web", hint: "J", run: () => wow.startJourney() },
    { group: "Spectacle", glyph: "", title: "Moon system explorer (423 moons, true scale)", hint: "M", run: () => explorer.open() },
    { group: "Spectacle", glyph: "", title: "Names on other worlds: craters, mountains and valleys of 50 worlds", hint: "K", run: () => worlds.open() },
    ...["moon", "mars", "venus", "mercury", "titan", "pluto"].map((id) => ({ group: "Spectacle", glyph: "", title: `Names on ${id === "moon" ? "the Moon" : `${id[0].toUpperCase()}${id.slice(1)}`}`, run: () => worlds.open(id) })),
    ...["jupiter", "saturn", "uranus", "neptune", "mars", "pluto", "earth"].map((id) => ({ group: "Spectacle", glyph: "", title: `Explore the moons of ${id[0].toUpperCase()}${id.slice(1)}`, run: () => explorer.open(id) })),
    { group: "Spectacle", ic: "burst", title: "Cosmic history: from the Big Bang to the far future", hint: "B", run: () => cosmos.open() },
    { group: "Spectacle", ic: "replay", title: "Cosmic history: start over from the Big Bang", run: () => cosmos.open({ fresh: true }) },
    { group: "Spectacle", ic: "globe", title: "Cosmic history: screen language (24 languages)…", run: () => { cosmos.open(); setTimeout(() => cosmos.openSettings("lang"), 120); } },
    { group: "Spectacle", ic: "satellite", title: "Spacecraft missions & real trajectories", hint: "V", run: () => missions.open() },
    { group: "Spectacle", ic: "globe", title: "Space right now: solar wind, aurora, Sun, asteroids, fireballs", hint: "W", run: () => spacenow.open() },
    { group: "Spectacle", ic: "globe", title: "Asteroids we are watching: NASA's list, chance of hitting Earth, Bennu", run: () => spacenow.open("risk") },
    { group: "Spectacle", ic: "moon", title: "Chandrayaan-3 landing site in 3D: Shiv Shakti point, Vikram", run: () => ground.open("chandrayaan3") },
    { group: "Spectacle", ic: "moon", title: "Chang'e-6 landing site in 3D, far side of the Moon", run: () => ground.open("change6") },
    { group: "Spectacle", ic: "moon", title: "Dark craters at the Moon's south pole", run: () => ground.open("southpole") },
    ...["Shackleton", "Shoemaker", "Haworth", "Faustini"].map((n) => ({ group: "Spectacle", ic: "moon", title: `${n} crater, lights on`, run: () => ground.open("southpole", n.toLowerCase()) })),
    ...[["chandrayaan3", "Chandrayaan-3"], ["mangalyaan", "Mars Orbiter Mission, Mangalyaan"], ["aditya", "Aditya-L1, the Sun in ultraviolet"]].map(([id, name]) => ({ group: "Spectacle", ic: "image", title: `Photos from ISRO: ${name}`, run: () => pictures.open("isro", id) })),
    { group: "Spectacle", ic: "image", title: "Roman, Webb and Hubble up close: deep zoom", run: () => pictures.open("deep") },
    ...DEEP_PICTURES.map(([id, title]) => ({ group: "Spectacle", ic: "image", title: `${title}, up close`, run: () => pictures.open("deep", id) })),
    ...[["mangalyaan", "Mangalyaan"], ["chandrayaan2", "Chandrayaan-2"], ["chandrayaan3", "Chandrayaan-3"], ["aditya", "Aditya-L1"], ["hayabusa2", "Hayabusa2"], ["akatsuki", "Akatsuki"], ["slim", "SLIM"], ["danuri", "Danuri"], ["hope", "Hope"], ["tianwen1", "Tianwen-1"], ["hera", "Hera"], ["marsexpress", "Mars Express"], ["euclid", "Euclid"], ["voyager1", "Voyager 1"], ["voyager2", "Voyager 2"], ["newhorizons", "New Horizons"], ["juno", "Juno"], ["pioneer10", "Pioneer 10"], ["pioneer11", "Pioneer 11"], ["dawn", "Dawn"], ["rosetta", "Rosetta"], ["messenger", "MESSENGER"], ["osirisrex", "OSIRIS-REx"], ["juice", "JUICE"], ["bepicolombo", "BepiColombo"], ["oumuamua", "1I/'Oumuamua"]]
      .map(([id, n]) => ({ group: "Missions", ic: "satellite", title: `Follow ${n} step by step`, run: () => missions.follow(id) })),
    ...[["IN", "India"], ["US", "United States"], ["CN", "China"], ["RU", "Russia"], ["JP", "Japan"], ["ESA", "European Space Agency"], ["GB", "United Kingdom"], ["FR", "France"], ["DE", "Germany"], ["IT", "Italy"], ["KR", "South Korea"], ["CA", "Canada"], ["AE", "United Arab Emirates"]]
      .map(([id, n]) => ({ group: "Satellites", ic: "satellite", title: `Satellites of ${n}`, run: () => app()?.showSatellitesOf?.(id, n) })),
    { group: "Spectacle", glyph: "", title: "Light-travel sphere from the Sun", hint: "R", run: () => wow.startLight("sun", prefs.lightSpeed) },
    { group: "Spectacle", ic: "rings", title: "Light-travel sphere from Earth (radio signal)", run: () => wow.startLight("earth", prefs.lightSpeed) },
    { group: "Spectacle", ic: "galaxy", title: "Volumetric Milky Way (go to Universe, Milky Way 3D)", run: showGalaxy },
    { group: "Spectacle", glyph: "", title: prefs.nakshatraRing ? "Hide nakshatra ring" : "Show nakshatra ring (27 lunar mansions)", run: () => setPref("nakshatraRing", !prefs.nakshatraRing) },
    { group: "Spectacle", glyph: "", title: prefs.spheresMusic ? "Music of the spheres: off" : "Music of the spheres: on", hint: "S", run: () => setPref("spheresMusic", !prefs.spheresMusic) },
  );
  list.push(
    { group: "Media", ic: "play", title: "Play / pause what is in front", hint: "Space", run: () => toggleTransport() },
    { group: "Media", ic: "freeze", title: motion.frozen ? "Let 3D motion move again" : "Freeze 3D motion (drift, rotation, twinkle)", hint: "Space ×2", run: () => { motion.toggle("palette"); showHud({ kind: "motion", time: null, frozen: motion.frozen, motionApplies: true, label: "" }); } },
    { group: "Media", ic: "burst", title: "Cosmic history documentary, English narration", run: () => { setPref("docLang", "en"); setPref("docVoice", true); setPref("docPace", "documentary"); cosmos.open({ fresh: true }); } },
    { group: "Media", ic: "burst", title: "ब्रह्मांड का इतिहास: हिन्दी डॉक्यूमेंट्री (Cosmic history, Hindi narration)", run: () => { setPref("docLang", "hi"); setPref("docVoice", true); setPref("docPace", "documentary"); cosmos.open({ fresh: true }); } },
    { group: "Media", ic: "captions", title: prefs.docCaptions ? "Documentary captions: off" : "Documentary captions: on", run: () => setPref("docCaptions", !prefs.docCaptions) },
    { group: "Media", ic: "refresh", title: "Rescan the media folder", run: () => cosmos.rescanMedia().then(() => announce("Media folder rescanned.")) },
  );
  for (const t of [["distance", "Distance & light-time", "↔"], ["sky", "Sky view from Earth (phase, elongation, size)", ""], ["worlds", "Compare worlds (weight, age, gravity)", ""], ["orbits", "Orbits & Hohmann transfer planner", "⟳"], ["units", "Unit & magnitude converter", "⇄"], ["events", "Eclipses & Jupiter-moon events (from your site)", "◑"], ["panchang", "Panchang: tithi, nakshatra, yoga, karana", "☸"]])
    list.push({ group: "Instruments", glyph: t[2], title: t[1], hint: t[0] === "distance" ? "I" : "", run: () => instruments.open(t[0]) });
  list.push({ group: "View", glyph: "", title: prefs.moonEphemeris ? "Moons: switch to illustrative motion" : "Moons: true JPL positions", run: () => setPref("moonEphemeris", !prefs.moonEphemeris) });
  for (const t of THEMES) list.push({ group: "Theme", glyph: "", title: `Theme: ${t.name}`, run: () => setPref("theme", t.id) });
  for (const s of LABEL_STYLES) list.push({ group: "Labels", glyph: "", title: `Label style: ${s.name}`, run: () => setPref("labelStyle", s.id) });
  for (const q of QUALITY) list.push({ group: "Rendering", glyph: "", title: `Quality: ${q.name}`, sub: `${q.cap}× pixel ratio`, run: () => setPref("quality", q.id) });
  list.push(
    { group: "Studio", ic: "gear", title: "Studio settings", hint: "Ctrl ,", run: openSheet },
    { group: "Studio", glyph: "", title: "Start guided tour", run: startTour },
    { group: "Studio", ic: "heart", title: "Credits", run: () => { openSheet(); setTimeout(() => sheet.querySelector(".studio-credit-card")?.scrollIntoView({ behavior: "smooth" }), 350); } },
    { group: "Studio", glyph: "", title: "Keyboard shortcuts", hint: "?", run: () => openOverlay(shortcuts) },
    { group: "Studio", glyph: "", title: "Open data library", run: () => clickId("libraryButton") },
    { group: "Studio", glyph: "", title: "About Antariksha", run: () => clickId("aboutButton") },
    { group: "Studio", ic: "power", title: "Safe exit: save settings, view and Cosmic History place, then close", hint: "Ctrl Q", run: () => openExitPop() },
  );
  // modules booted from index.html (APOD gallery…) add their own commands here
  for (const extra of window.__antarikshaPaletteExtras || []) { try { list.push(...extra()); } catch { /* a broken extra never breaks the palette */ } }
  return list;
}

function score(text, q) {
  // Subsequence fuzzy match; rewards prefix and word-start hits.
  const t = text.toLowerCase();
  if (!q) return { s: 1, hits: [] };
  let ti = 0, s = 0, prev = -2;
  const hits = [];
  for (const ch of q) {
    const idx = t.indexOf(ch, ti);
    if (idx < 0) return null;
    s += idx === prev + 1 ? 3 : 1;
    if (idx === 0 || /[\s:·-]/.test(t[idx - 1])) s += 2;
    hits.push(idx);
    prev = idx;
    ti = idx + 1;
  }
  if (t.startsWith(q)) s += 6;
  return { s: s - t.length * 0.01, hits };
}

function highlight(text, hits) {
  if (!hits.length) return esc(text);
  const set = new Set(hits);
  return [...text].map((c, i) => (set.has(i) ? `<mark>${esc(c)}</mark>` : esc(c))).join("");
}

// Frequency of use: commands people run often rank higher, and lead the list as "Frequent".
const PALETTE_ICONS = {};
function renderPalette() {
  const q = paletteInput.value.trim().toLowerCase();
  let ranked = [];
  const all = commands();
  for (const c of all) {
    const r = score(c.title, q) || (c.sub ? score(c.sub, q) && { s: 0.5, hits: [] } : null);
    if (r) ranked.push({ ...c, ...r, s: r.s + Math.min(4, frecency.score("palette", c.title)) });
  }
  if (q) ranked.sort((a, b) => b.s - a.s);
  else {
    const byTitle = new Map(all.map((c) => [c.title, c]));
    const frequent = frecency.top("palette", 5, 0.9).map((k) => byTitle.get(k)).filter(Boolean).map((c) => ({ ...c, group: "Frequent", s: 1, hits: [] }));
    ranked = [...frequent, ...ranked];
  }
  paletteItems = ranked.slice(0, 60);
  activeIndex = Math.min(activeIndex, Math.max(0, paletteItems.length - 1));
  if (!paletteItems.length) {
    paletteList.innerHTML = `<li class="studio-palette-empty">No matching command</li>`;
    return;
  }
  let html = "", lastGroup = "";
  paletteItems.forEach((c, i) => {
    if (!q && c.group !== lastGroup) { html += `<li class="studio-palette-group" role="presentation">${esc(c.group)}</li>`; lastGroup = c.group; }
    html += `<li class="studio-palette-item${i === activeIndex ? " is-active" : ""}" role="option" id="spi-${i}" data-i="${i}" aria-selected="${i === activeIndex}">
      <span class="glyph" aria-hidden="true">${c.ic || PALETTE_ICONS[c.glyph] ? icon(c.ic || PALETTE_ICONS[c.glyph]) : esc(c.glyph)}</span>
      <span><b>${highlight(c.title, c.hits)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ""}</span>
      ${c.hint ? `<kbd>${esc(c.hint)}</kbd>` : "<span></span>"}</li>`;
  });
  paletteList.innerHTML = html;
  paletteInput.setAttribute("aria-activedescendant", `spi-${activeIndex}`);
  $(`#spi-${activeIndex}`, paletteList)?.scrollIntoView({ block: "nearest" });
}

function buildPalette() {
  palette = el("section", { class: "studio-palette studio-surface", role: "dialog", "aria-modal": "true", "aria-label": "Command palette", inert: true });
  palette.innerHTML = `
    <div class="studio-palette-input">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m5 8 4 4-4 4M12 16h7" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <input type="text" placeholder="Type a command, planet, theme or saved view…" aria-label="Command" role="combobox" aria-expanded="true" aria-controls="studioPaletteList" autocomplete="off" spellcheck="false">
    </div>
    <ul class="studio-palette-list" id="studioPaletteList" role="listbox"></ul>
    <div class="studio-palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> run</span><span><kbd>Esc</kbd> close</span></div>`;
  document.body.append(palette);
  paletteInput = $("input", palette);
  paletteList = $("ul", palette);
  paletteInput.addEventListener("input", () => { activeIndex = 0; renderPalette(); });
  paletteInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); activeIndex = (activeIndex + 1) % Math.max(1, paletteItems.length); renderPalette(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); activeIndex = (activeIndex - 1 + paletteItems.length) % Math.max(1, paletteItems.length); renderPalette(); }
    else if (e.key === "Enter") { e.preventDefault(); runPaletteItem(activeIndex); }
  });
  paletteList.addEventListener("click", (e) => {
    const li = e.target.closest("[data-i]");
    if (li) runPaletteItem(Number(li.dataset.i));
  });
  paletteList.addEventListener("mousemove", (e) => {
    const li = e.target.closest("[data-i]");
    if (li && Number(li.dataset.i) !== activeIndex) { activeIndex = Number(li.dataset.i); renderPalette(); }
  });
}

function openPalette() {
  paletteInput.value = "";
  activeIndex = 0;
  renderPalette();
  openOverlay(palette, paletteInput);
}

function runPaletteItem(i) {
  const c = paletteItems[i];
  if (!c) return;
  frecency.bump("palette", c.title);
  closeOverlay(palette);
  setTimeout(() => c.run(), 30);
}

// ── Actions ────────────────────────────────────────────────────────────────
function clickId(id) { document.getElementById(id)?.click(); }

function currentMode() {
  return $(".mode-tab.is-active")?.dataset.modeTab || "solar";
}

function switchMode(id) {
  const tab = $(`[data-mode-tab="${id}"]`);
  if (tab) tab.click(); else app()?.setAtlasMode?.(id, true);
}

function goToBody(id) {
  if (currentMode() !== "solar") switchMode("solar");
  setTimeout(() => app()?.selectObject?.(id), currentMode() === "solar" ? 0 : 450);
}

function toggleDaylight() {
  const day = document.body.dataset.theme === "day";
  $(`[data-theme-choice="${day ? "night" : "day"}"]`)?.click();
  setTimeout(syncSheet, 50);
}

function cycle(list, key) {
  const i = list.findIndex((x) => x.id === prefs[key]);
  const next = list[(i + 1) % list.length];
  setPref(key, next.id);
  announce(`Colour: ${next.name}`);
}

async function runAction(action) {
  if (action === "capture") return captureSnapshot();
  if (action === "shortcuts") return shell()?.keys();
  if (action === "open-captures") {
    try { await fetch("/api/studio/open-captures", { method: "POST" }); } catch { announce("Snapshots folder is available in the desktop edition only."); }
    return;
  }
  if (action === "save-view") return saveBookmark();
  if (action === "tour") { closeAll(); return startTour(); }
  if (action === "instruments") return instruments.open();
  if (action === "journey") { closeAll(); return wow.startJourney(); }
  if (action === "explorer") return explorer.open();
  if (action === "worlds") { closeAll(); return worlds.open(); }
  if (action === "light") { closeAll(); return wow.toggleLight(prefs.lightOrigin, prefs.lightSpeed); }
  if (action === "galaxy") { closeAll(); return showGalaxy(); }
  if (action === "cosmos") { closeAll(); return cosmos.open(); }
  if (action === "missions") { closeAll(); return missions.open(); }
  if (action === "spacenow") { closeAll(); return spacenow.open(); }
  if (action === "export-positions-csv") return exportPositions("csv");
  if (action === "export-positions-json") return exportPositions("json");
  if (action === "export-view") return exportView();
  if (action === "reset") {
    // what a person did is no setting: the place in Cosmic History and the last things heard stay
    const { cosmosResume, lastSession, mediaRecent } = prefs;
    putPrefs({ ...DEFAULTS, cosmosResume, lastSession, mediaRecent });
  }
}

// ── Saved views ────────────────────────────────────────────────────────────
const savedId = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

async function saveBookmark() {
  const mode = currentMode();
  const objectId = mode === "solar" ? $(".world-card.is-selected")?.dataset.id || null : null;
  const epoch = app()?.getEpoch?.();
  const picked = app()?.getPicked?.() || null;             // a star, galaxy or satellite, with what finds it again
  const catalog = mode === "universe" ? app()?.getUniverseCatalog?.() || null : null;
  const modeName = MODES.find((m) => m.id === mode)?.name || mode;
  const objName = objectId ? bodies.find((b) => b.id === objectId)?.name : picked?.name;
  const suggested = `${objName || modeName} · ${epoch ? epoch.toISOString().slice(0, 10) : "now"}`;
  const name = await shell().ask("Save this view", "Name", suggested, "Save");
  if (!name) return;
  try {
    await link.addView({ id: savedId(), name: name.slice(0, 60), mode, objectId, catalog, picked, epoch: epoch?.toISOString() || null, theme: prefs.theme, savedAt: new Date().toISOString() });
    announce(`Saved view “${name}”`);
  } catch (err) { announce(`Not saved. ${err.message || err}`); }
}

function applyBookmark(id) {
  const b = bookmarks.find((v) => v.id === id);
  if (!b) return;
  closeAll();
  if (b.mode !== currentMode()) switchMode(b.mode);
  setTimeout(async () => {
    if (b.epoch) app()?.setEpoch?.(new Date(b.epoch));
    if (b.objectId) app()?.selectObject?.(b.objectId);
    announce(`View: ${b.name}`);
    if ((b.catalog || b.picked) && !(await app()?.showPicked?.(b.mode, b.catalog, b.picked)) && b.picked) announce(`${b.picked.name} is not in the data on this PC now.`);
  }, 450);
}

async function deleteBookmark(id) {
  try { await link.removeView(id); } catch (err) { announce(`Not removed. ${err.message || err}`); }
}

// ── Safe exit ──────────────────────────────────────────────────────────────
// One button in the top bar: save settings, this view and the Cosmic History place, stop the
// local server cleanly and close the window. The next start offers to continue from that view.
let exitPop, exitBtn, exiting = false;

function sessionSnapshot() {
  const mode = currentMode();
  const epoch = app()?.getEpoch?.();
  return {
    mode,
    objectId: mode === "solar" ? $(".world-card.is-selected")?.dataset.id || null : null,
    epoch: epoch instanceof Date && !Number.isNaN(epoch.getTime()) ? epoch.toISOString() : null,
    cosmos: !!cosmos?.element.classList.contains("is-open"),
    savedAt: new Date().toISOString(),
  };
}

function mountSafeExit() {
  const after = document.getElementById("fullscreenButton") || document.getElementById("libraryButton");
  if (!after || exitBtn) return;
  exitBtn = el("button", { type: "button", class: "glass-icon studio-exit-btn", id: "studioExitButton", "aria-label": "Safe exit: save and close (Ctrl+Q)", title: "Safe exit: save and close (Ctrl+Q)", "aria-haspopup": "dialog", "aria-expanded": "false" }, icon("power"));
  after.after(exitBtn);
  exitPop = el("div", { class: "studio-exit-pop studio-surface", role: "dialog", "aria-labelledby": "studioExitTitle", "aria-describedby": "studioExitText", hidden: true }, `
    <strong id="studioExitTitle">${icon("power")}Save and close</strong>
    <p id="studioExitText">Keeps your settings, this view and your place in Cosmic History, then closes Antariksha.</p>
    <p class="studio-exit-note" data-exit-update hidden>An update is still running. It goes on after closing, and Updates shows the result at the next start.</p>
    <p class="studio-exit-note">Next time you can go on from here. Other open windows of Antariksha close too.</p>
    <div class="studio-exit-actions">
      <button type="button" class="studio-btn" data-exit-cancel>Cancel</button>
      <button type="button" class="studio-btn is-primary" data-exit-go>${icon("power")}<span>Save and close</span></button>
    </div>`);
  document.body.append(exitPop);
  exitBtn.addEventListener("click", (e) => { e.stopPropagation(); exitPop.hidden ? openExitPop() : closeExitPop(true); });
  exitPop.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.target.closest("[data-exit-cancel]")) return closeExitPop(true);
    const go = e.target.closest("[data-exit-go]");
    if (go) safeExit(go);
  });
  document.addEventListener("click", () => { if (!exitPop.hidden && !exiting) closeExitPop(false); });
}

const exitAnchor = () => document.getElementById("leave") || document.getElementById("studioFileButton") || exitBtn;

function openExitPop() {
  if (!exitPop || exiting) return;
  const r = exitAnchor().getBoundingClientRect();
  const w = Math.min(340, innerWidth - 24);
  const left = r.width ? Math.max(12, Math.min(r.left, innerWidth - w - 12)) : (innerWidth - w) / 2;
  exitPop.style.inlineSize = `${w}px`;
  exitPop.style.left = `${left}px`;
  exitPop.style.top = `${r.height ? r.bottom + 8 : 72}px`;
  // grow out of the button that opened it (origin-aware)
  exitPop.style.transformOrigin = `${r.width ? r.left + r.width / 2 - left : w / 2}px 0`;
  exitPop.hidden = false;
  const busy = exitPop.querySelector("[data-exit-update]"); busy.hidden = true;
  fetch("/api/studio/updates").then((r) => r.json()).then((d) => { busy.hidden = !(d.job?.state === "running" && d.job.action !== "check"); }).catch(() => {});
  exitAnchor().setAttribute("aria-expanded", "true");
  requestAnimationFrame(() => exitPop.querySelector("[data-exit-go]")?.focus());
}

function closeExitPop(refocus) {
  if (!exitPop || exitPop.hidden || exiting) return;
  exitPop.hidden = true;
  exitAnchor().setAttribute("aria-expanded", "false");
  if (refocus) exitAnchor().focus();
}

async function safeExit(btn) {
  if (exiting) return;
  exiting = true;
  const prog = progressButton(btn).start(true);
  try {
    cosmos?.savePlace?.();
    try { window.speechSynthesis?.cancel(); } catch { /* no speech engine */ }
    setPref("lastSession", sessionSnapshot());
    await link.flush();                                   // on the disk now, not after the usual short wait
    link.leave();
    prog.set(0.7);
  } catch (err) {
    exiting = false;
    prog.fail(`${icon("close")}<span>Not saved</span>`);
    announce(`Could not save your settings (${err.message || err}), so the app stayed open. Try again.`);
    return;
  }
  // the pictures of the end screen have to be in memory before the server stops
  const pictures = await Promise.all(["/brand-icon-192.png", "/ui/glass/start.webp", "/ui/glass/night.webp"].map(async (src) => {
    const img = new Image();
    img.src = src;
    img.alt = "";
    return img.decode().then(() => img, () => null);
  }));
  let stopped = false;
  try {
    const r = await fetch("/api/studio/shutdown", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
    stopped = r.ok;
  } catch { stopped = false; }
  prog.set(1);
  prog.done(`${icon("check")}<span>Saved</span>`, { ms: 60000 });
  setTimeout(() => showEndScreen(stopped, pictures), 380);
}

/** How much of the Moon is lit (0 to 1) and whether it grows, good to about one percent (Meeus, Astronomical Algorithms, 48). */
export function moonLit(date) {
  const t = (date / 864e5 + 2440587.5 - 2451545) / 36525, sin = (deg) => Math.sin(deg * Math.PI / 180);
  const d = 297.8501921 + 445267.1114034 * t, sun = 357.5291092 + 35999.0502909 * t, moon = 134.9633964 + 477198.8675055 * t;
  const angle = 180 - d - 6.289 * sin(moon) + 2.1 * sin(sun) - 1.274 * sin(2 * d - moon) - 0.658 * sin(2 * d) - 0.214 * sin(2 * moon) - 0.11 * sin(d);
  return { lit: (1 + Math.cos(angle * Math.PI / 180)) / 2, grows: sin(d) > 0 };
}

function moonTonight() {
  const { lit, grows } = moonLit(new Date().setHours(21, 0, 0, 0)), part = Math.round(lit * 100);
  if (part < 2) return "New Moon tonight, so the sky is at its darkest.";
  if (part > 98) return "Full Moon tonight.";
  return `Tonight the Moon is ${part}% lit and ${grows ? "growing" : "shrinking"}.`;
}

function showEndScreen(stopped, [logo, day, night]) {
  exitPop.hidden = true;
  closeAll();
  const s = prefs.lastSession || {};
  const view = [MODES.find((m) => m.id === s.mode)?.name, s.objectId, s.epoch?.slice(0, 10)].filter(Boolean).join(" · ");
  const end = el("div", { class: "studio-end", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "studioEndTitle", tabindex: "-1" }, `
    <div class="studio-end-card">
      <h2 id="studioEndTitle">${stopped ? "See you soon" : "Your settings are saved"}</h2>
      <p class="studio-end-moon">${moonTonight()}</p>
      <p>Saved: settings${view ? `, the view (${esc(view)})` : ""}${prefs.cosmosResume ? ", your place in Cosmic History" : ""}.</p>
      <p class="studio-end-note">${stopped ? "This window closes in a moment. Click to close it now." : "Antariksha is still running in the background. Close its small text window, then this one."}</p>
    </div>`);
  if (logo) end.querySelector(".studio-end-card").prepend(logo);
  if (night) { night.className = "studio-end-sky is-night"; end.prepend(night); }
  if (day) { day.className = "studio-end-sky"; end.prepend(day); }
  document.body.append(end);
  document.body.classList.add("studio-ended");
  end.focus();
  setTimeout(() => { glass.frameGap = Infinity; }, 650);      // the sky behind it needs no more pictures
  // The desktop launcher opens the app in its own window, which the page may close itself. A click or a key does it at once.
  let left = false;
  const leave = () => {
    if (left) return;
    left = true;
    end.classList.add("is-leaving");
    setTimeout(() => { try { window.close(); } catch { /* a normal browser tab stays open */ } }, 520);
    setTimeout(() => {                                               // still here, a tab of a normal browser
      end.classList.remove("is-leaving");
      if (stopped) end.querySelector(".studio-end-note").textContent = "You can close this window now.";
    }, 1500);
  };
  setTimeout(leave, stopped ? 4200 : 9000);
  end.addEventListener("click", leave);
  end.addEventListener("keydown", leave);
}

function offerRestore() {
  const s = prefs.lastSession;
  if (!s || typeof s !== "object") return;
  setPref("lastSession", null);                                  // offered once
  const age = Date.now() - Date.parse(s.savedAt);
  if (!(age >= 0 && age < 30 * 864e5) || !MODES.some((m) => m.id === s.mode)) return;
  const name = (s.objectId && bodies.find((b) => b.id === s.objectId)?.name) || (s.objectId ? s.objectId[0].toUpperCase() + s.objectId.slice(1) : "");
  const what = [MODES.find((m) => m.id === s.mode)?.name, name, s.epoch?.slice(0, 10), s.cosmos ? "Cosmic History" : ""].filter(Boolean).join(" · ");
  const chip = el("div", { class: "studio-session-chip studio-surface", role: "status" },
    `${icon("replay")}<span>Continue where you left off: <b>${esc(what)}</b></span><button type="button" class="studio-btn is-primary" data-restore>Restore</button><button type="button" class="studio-close" data-dismiss aria-label="Dismiss">${icon("close")}</button>`);
  document.body.append(chip);
  let timer = 0;
  const hide = () => { clearTimeout(timer); chip.classList.add("is-leaving"); setTimeout(() => chip.remove(), 320); };
  const arm = () => { clearTimeout(timer); timer = setTimeout(hide, 14000); };
  chip.addEventListener("pointerenter", () => clearTimeout(timer));
  chip.addEventListener("pointerleave", arm);
  chip.addEventListener("focusin", () => clearTimeout(timer));
  chip.addEventListener("click", (e) => {
    if (e.target.closest("[data-dismiss]")) return hide();
    if (!e.target.closest("[data-restore]")) return;
    hide();
    closeAll();
    if (s.mode !== currentMode()) switchMode(s.mode);
    setTimeout(() => {
      if (s.epoch) app()?.setEpoch?.(new Date(s.epoch));
      if (s.objectId) app()?.selectObject?.(s.objectId);
      if (s.cosmos) cosmos.open();
      announce("Restored where you left off.");
    }, 450);
  });
  // count the seconds from when the 3D view is up (on a slow start the chip shows while it loads)
  const armWhenReady = () => (scene() || !chip.isConnected ? arm() : setTimeout(armWhenReady, 400));
  armWhenReady();
}

// ── Branded capture ────────────────────────────────────────────────────────
let flash;
let brandImage;

async function captureSnapshot() {
  const s = scene();
  const raw = s?.capture?.("image/png", 0.95, prefs.captureScale || 1);
  if (!raw) return announce("The 3D view is not ready to capture yet.");
  flash.classList.remove("is-firing");
  void flash.offsetWidth;
  flash.classList.add("is-firing");

  const img = await loadImage(raw);
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext("2d");
  g.fillStyle = document.body.dataset.theme === "day" ? "#cfdcee" : "#05070f";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0);
  if (prefs.captureLabels) drawLabels(g, c.width);
  if (prefs.captureWatermark) await drawWatermark(g, c.width, c.height);
  const data = c.toDataURL("image/png");
  const label = `${currentMode()}${$(".world-card.is-selected")?.dataset.id ? "-" + $(".world-card.is-selected").dataset.id : ""}`;
  try {
    const res = await fetch("/api/studio/capture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: data, label }) }).then((r) => r.json());
    if (!res.ok) throw new Error(res.error);
    announce(`Snapshot saved: ${res.file}`);
  } catch {
    const a = el("a", { href: data, download: `antariksha-${label}.png` });
    a.click();
    announce("Snapshot downloaded.");
  }
}

// Re-draws the visible DOM labels onto the snapshot at full resolution.
function drawLabels(g, canvasWidth) {
  const host = document.querySelector("#sceneCanvas canvas") || document.querySelector("#sceneCanvas");
  if (!host) return;
  const rect = host.getBoundingClientRect();
  const k = canvasWidth / rect.width;
  const nodes = document.querySelectorAll("#sceneLabels .world-label, #sceneLabels .extra-label");
  const style = document.documentElement.dataset.labelStyle || "pill";
  g.save();
  g.textBaseline = "alphabetic";
  for (const node of nodes) {
    if (node.classList.contains("is-hidden")) continue;
    const cs = getComputedStyle(node);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) < 0.05) continue;
    const r = node.getBoundingClientRect();
    if (r.right < rect.left || r.left > rect.right || r.bottom < rect.top || r.top > rect.bottom || r.width < 2) continue;
    const x = (r.left - rect.left) * k, y = (r.top - rect.top) * k, w = r.width * k, h = r.height * k;
    g.globalAlpha = Number(cs.opacity) || 1;
    if (style === "pill") {
      g.fillStyle = "rgba(10,14,28,0.84)";
      g.strokeStyle = "rgba(224,228,255,0.22)";
      g.lineWidth = 1 * k;
      g.beginPath();
      g.roundRect ? g.roundRect(x, y, w, h, 8 * k) : g.rect(x, y, w, h);
      g.fill();
      g.stroke();
    } else if (style === "bracket") {
      g.fillStyle = "rgba(8,10,20,0.42)";
      g.fillRect(x, y, w, h);
      g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--violet").trim() || "#c9b8ff";
      g.fillRect(x, y, 1 * k, h);
    }
    const dot = node.querySelector(".label-dot");
    if (dot) {
      const dr = dot.getBoundingClientRect();
      g.fillStyle = getComputedStyle(dot).backgroundColor || "#fff";
      g.beginPath();
      g.arc((dr.left + dr.width / 2 - rect.left) * k, (dr.top + dr.height / 2 - rect.top) * k, (dr.width / 2) * k, 0, Math.PI * 2);
      g.fill();
    }
    // Draw each text element at its own on-screen box so the layout matches the DOM exactly.
    const parts = [...node.querySelectorAll("b, small")];
    if (!parts.length) parts.push(node);
    for (const part of parts) {
      const pcs = getComputedStyle(part);
      if (pcs.display === "none") continue;
      const pr = part.getBoundingClientRect();
      if (pr.width < 1) continue;
      const size = parseFloat(pcs.fontSize) || 10;
      const text = (part.textContent || "").trim();
      const px = (pr.left - rect.left) * k;
      const py = (pr.top - rect.top) * k + (pr.height * 0.5 + size * 0.36) * k;
      g.font = `${pcs.fontWeight} ${size * k}px ${pcs.fontFamily}`;
      if (style === "minimal" || pcs.textShadow !== "none") { g.lineWidth = 3 * k; g.strokeStyle = "rgba(3,5,12,0.9)"; g.lineJoin = "round"; g.strokeText(text, px, py); }
      g.fillStyle = pcs.color;
      g.fillText(text, px, py);
    }
  }
  g.restore();
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = src;
  });
}

async function drawWatermark(g, w, h) {
  const scale = Math.max(1, w / 1600);
  const pad = 22 * scale;
  if (!brandImage) brandImage = await loadImage("/brand-icon-192.png").catch(() => null);
  const epoch = app()?.getEpoch?.();
  const stamp = epoch ? `${epoch.toISOString().replace("T", " ").slice(0, 16)} UTC` : "";
  g.save();
  const grad = g.createLinearGradient(0, h - 110 * scale, 0, h);
  grad.addColorStop(0, "rgba(3,5,12,0)");
  grad.addColorStop(1, "rgba(3,5,12,0.62)");
  g.fillStyle = grad;
  g.fillRect(0, h - 110 * scale, w, 110 * scale);
  const icon = 34 * scale;
  if (brandImage) g.drawImage(brandImage, pad, h - pad - icon, icon, icon);
  g.fillStyle = "#f4f4ff";
  g.font = `600 ${15 * scale}px Bahnschrift, "Segoe UI", sans-serif`;
  g.letterSpacing = `${3 * scale}px`;
  g.fillText("ANTARIKSHA", pad + icon + 12 * scale, h - pad - 18 * scale);
  g.fillStyle = "rgba(201,184,255,0.9)";
  g.font = `${10.5 * scale}px "Cascadia Mono", Consolas, monospace`;
  g.letterSpacing = `${1 * scale}px`;
  const modeName = MODES.find((m) => m.id === currentMode())?.name || "";
  g.fillText(`${modeName.toUpperCase()}  ·  ${stamp}`, pad + icon + 12 * scale, h - pad - 2 * scale);
  g.restore();
}

// ── Exports (with provenance) ──────────────────────────────────────────────
async function exportPositions(kind) {
  const map = app()?.getPositions?.();
  if (!map?.size) return announce("Apply an epoch first.");
  const objs = new Map((app()?.getObjects?.() || []).map((o) => [o.id, o]));
  const rows = [...map.values()].map((p) => [p.id, objs.get(p.id)?.name || p.id, p.x, p.y, p.z, p.distanceAu, p.method || "", p.status || ""]);
  const stamp = new Date().toISOString().slice(0, 10);
  if (kind === "csv") {
    exportCsv("positions", ["id", "name", "x_au", "y_au", "z_au", "sun_distance_au", "method", "status"], rows);
    return announce("Positions exported (CSV).");
  }
  let moonsData = null;
  try {
    const epoch = app()?.getEpoch?.();
    moonsData = await fetch(`/api/moons?epoch=${encodeURIComponent(epoch.toISOString())}`).then((r) => r.json());
  } catch { /* desktop-only */ }
  const payload = {
    generator: `Antariksha Studio ${studioVersion}`.trim(),
    provenance: provenance().map((r) => r[0].replace(/^# /, "")),
    epoch: epochLabel(),
    frame: "heliocentric J2000 ecliptic",
    units: "AU",
    observer: app()?.getObserver?.(),
    positions: [...map.values()],
    moons: moonsData && !moonsData.error ? moonsData : null,
  };
  downloadText(`antariksha-positions-${stamp}.json`, JSON.stringify(payload, null, 2), "application/json");
  announce("Positions exported (JSON).");
}

function exportView() {
  const view = {
    generator: `Antariksha Studio ${studioVersion}`.trim(),
    savedAt: new Date().toISOString(),
    mode: currentMode(),
    objectId: $(".world-card.is-selected")?.dataset.id || null,
    epoch: app()?.getEpoch?.()?.toISOString() || null,
    observer: app()?.getObserver?.(),
    prefs,
    bookmarks,
  };
  downloadText(`antariksha-view-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(view, null, 2), "application/json");
  announce("View exported.");
}

const startTour = () => { closeAll(); shell()?.tour(); };
/** At the first start the question for the place comes first; the tour waits until nothing stands open. */
function firstTour() { const placed = Boolean(localStorage.getItem("antariksha.place.v1")); let quiet = 0, asked = placed; const t = setInterval(() => { asked ||= Boolean(document.querySelector('#wins [aria-label="Where are you?"]')); quiet = asked && !overlays.size && !document.querySelector("#wins .win:not(.gs-min)") ? quiet + 1 : 0; if (quiet >= 3) { clearInterval(t); startTour(); } }, 300); }

// ── Zen mode (idle HUD fade) ───────────────────────────────────────────────
let zenTimer = 0;
function armZen() {
  clearTimeout(zenTimer);
  document.documentElement.classList.remove("studio-idle");
  if (!prefs.zen || overlays?.size) return;
  zenTimer = setTimeout(rest, prefs.zenDelay * 1000);
}
/** The controls fade, but never while a search, a menu or a control under the keyboard is in use. */
function rest() {
  if (document.querySelector("#search.on, #gsover .menu, #gs :focus-visible")) zenTimer = setTimeout(rest, 1000);
  else document.documentElement.classList.add("studio-idle");
}
window.addEventListener("antariksha:stir", armZen);   // a menu or the search was opened by a program, not by a hand
["pointermove", "pointerdown", "wheel", "keydown", "touchstart"].forEach((type) => window.addEventListener(type, armZen, { passive: true }));

// ── Keyboard ───────────────────────────────────────────────────────────────
function isTyping() {
  const a = document.activeElement;
  return a && (/INPUT|SELECT|TEXTAREA/.test(a.tagName) || a.isContentEditable);
}

// ── Transport: Space plays/pauses whatever is in front (see transport.js) ──
const topOverlay = () => [...overlays].pop() || null;
function toggleTransport() {
  const t = activeTransport(topOverlay());
  if (!t) return null;
  const before = t.playing ? !!t.playing() : null;
  t.toggle();
  const after = t.playing ? !!t.playing() : null;
  if (after != null && after !== before) announce(`${t.label} ${after ? "playing" : "paused"}`);
  return t;
}
// Space as a gesture over two clocks (transport.js): one press plays or pauses time; two quick
// presses stop or start time and 3D motion together; after a stop, single presses bring the
// 3D motion back first, then time. A small HUD shows both states for a moment.
let hud, hudTimer = 0, frozenPill, hudLive;
const spacePress = createSpaceGesture({ resolve: () => activeTransport(topOverlay()), feedback: showHud });
function mountTransportHud() {
  hud = el("div", { class: "ux-transport-hud", "aria-hidden": "true" },
    `<span class="ux-th-item" data-th="time">${swapHtml(["play", "pause"], "play")}<span><b>Time</b> <em></em></span></span>
     <i class="ux-th-sep"></i>
     <span class="ux-th-item" data-th="motion">${swapHtml(["motion", "freeze"], "motion")}<span><b>3D motion</b> <em></em></span></span>
     <small>Space ×2 both</small>`);
  frozenPill = el("button", { type: "button", class: "ux-frozen-pill", hidden: true, title: "3D motion is frozen: click or press Space to let it move" },
    `${icon("freeze")}<span>3D motion frozen</span><kbd>Space</kbd>`);
  frozenPill.addEventListener("click", () => {
    motion.set(false, "pill");
    showHud({ kind: "motion", time: null, frozen: false, motionApplies: true, label: "" });
  });
  // the HUD is the visible feedback; screen readers get the same words here (no second, visible toast)
  hudLive = el("div", { class: "sr-only", role: "status", "aria-live": "polite" });
  document.body.append(hud, frozenPill, hudLive);
  // the pill shows over the atlas only; overlays show their own (Cosmic History has an in-panel chip)
  const syncPill = () => { frozenPill.hidden = !motion.frozen || document.body.classList.contains("studio-overlay-open"); };
  motion.subscribe(syncPill);
  new MutationObserver(syncPill).observe(document.body, { attributes: true, attributeFilter: ["class"] });
}
function showHud(info) {
  if (!hud || !info) return;
  const time = hud.querySelector('[data-th="time"]'), mo = hud.querySelector('[data-th="motion"]');
  const hasTime = info.time != null;
  time.hidden = !hasTime;
  mo.hidden = !info.motionApplies;
  hud.querySelector(".ux-th-sep").hidden = !hasTime || !info.motionApplies;
  if (hasTime) {
    swap(time, info.time ? "play" : "pause");
    time.querySelector("b").textContent = info.label || "Time";
    time.querySelector("em").textContent = info.time ? "playing" : "paused";
    time.classList.toggle("is-off", !info.time);
  }
  swap(mo, info.frozen ? "freeze" : "motion");
  mo.querySelector("em").textContent = info.frozen ? "frozen" : "moving";
  mo.classList.toggle("is-off", info.frozen);
  // pulse what this press changed
  const changed = info.kind === "time" ? [time] : info.kind === "motion" ? [mo] : [time, mo];
  for (const n of [time, mo]) n.classList.remove("is-changed");
  void hud.offsetWidth;
  for (const n of changed) if (!n.hidden) n.classList.add("is-changed");
  hud.classList.add("is-on");
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => hud.classList.remove("is-on"), 1500);
  const label = info.label || "Time";
  const say = {
    time: `${label} ${info.time ? "playing" : "paused"}`,
    motion: info.frozen ? "3D motion frozen" : "3D motion moving",
    freeze: hasTime ? `${label} paused and 3D motion frozen` : "3D motion frozen",
    resume: hasTime ? `${label} playing and 3D motion moving` : "3D motion moving",
  }[info.kind];
  if (say) {
    hudLive.textContent = "";                                // cleared first, so a repeated message is read again
    setTimeout(() => { hudLive.textContent = say; }, 40);
  }
}
// The atlas follows the freeze through its own scene-motion button (the camera drift); turning that
// button back on while frozen lifts the freeze, so the two never disagree.
function syncAtlasMotion() {
  const btn = document.getElementById("motionToggle");
  if (!btn) return;
  let frozeIt = false;
  motion.subscribe((frozen) => {
    const on = btn.classList.contains("active");
    if (frozen && on) { frozeIt = true; btn.click(); }
    else if (!frozen && frozeIt) { frozeIt = false; if (!btn.classList.contains("active")) btn.click(); }
  });
  new MutationObserver(() => {
    if (motion.frozen && btn.classList.contains("active")) { frozeIt = false; motion.set(false, "atlas"); }
  }).observe(btn, { attributes: true, attributeFilter: ["class"] });
}

function registerTransports() {
  const pressed = (id) => document.getElementById(id)?.getAttribute("aria-pressed") === "true";
  registerTransport("cosmos", { label: "Cosmic history", owners: [cosmos.element], motion: true, toggle: () => cosmos.togglePlay(), playing: () => cosmos.playing });
  registerTransport("explorer", { label: "Moon explorer", owners: [explorer.element], toggle: () => explorer.togglePlay(), playing: () => explorer.playing });
  registerTransport("journey", { label: "Zoom journey", priority: 50, active: () => wow.journeyActive, toggle: () => wow.toggleJourneyPause(), playing: () => wow.journeyPlaying });
  registerTransport("light", { label: "Light sphere", priority: 40, active: () => wow.lightActive, toggle: () => wow.toggleLightPause(), playing: () => wow.lightPlaying });
  registerTransport("atlas", {
    label: "Time", priority: 0, motion: () => true,
    toggle: () => window.__antarikshaClock?.toggle(),
    playing: () => Boolean(window.__antarikshaClock?.playing),
  });
  // Hardware / system media keys follow the same rule while the app has an active media session.
  if ("mediaSession" in navigator) for (const a of ["play", "pause"]) { try { navigator.mediaSession.setActionHandler(a, () => toggleTransport()); } catch { /* unsupported action */ } }
}

window.addEventListener("keydown", (e) => {
  const k = e.key;
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && k.toLowerCase() === "p") { e.preventDefault(); return shell()?.search(true); }
  if (k === "F1") { e.preventDefault(); return shell()?.search(true); }
  if (k === "F2") { e.preventDefault(); return startTour(); }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && k.toLowerCase() === "q") { e.preventDefault(); e.stopImmediatePropagation(); return openExitPop(); }
  if (k === "Escape" && exitPop && !exitPop.hidden) { e.preventDefault(); e.stopImmediatePropagation(); return closeExitPop(true); }
  if ((e.ctrlKey || e.metaKey) && k === ",") { e.preventDefault(); return shell()?.settings(); }
  if (k === "Escape" && overlays.size) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (cosmos?.element.classList.contains("is-open") && cosmos.dismiss()) return;  // close the media popover first
    if (topOverlay()?.__dismiss?.()) return;   // a surface can step back one level first (gallery: detail -> grid)
    return closeAll();
  }
  // Space: play/pause (twice quickly: time and 3D motion together), unless the focused control
  // uses Space itself (typing, switches, menus). With nothing to play, Space can still lift a freeze.
  if (k === " " && !e.ctrlKey && !e.metaKey && !e.altKey && !spaceIsNative(e.target)) {
    if (activeTransport(topOverlay()) || (motion.frozen && !overlays.size)) {
      e.preventDefault(); e.stopImmediatePropagation();   // also stops a focused button from "clicking"
      if (!e.repeat) spacePress();
      return;
    }
  }
  if ([...overlays].some(coversAll) || isTyping() || e.ctrlKey || e.metaKey || e.altKey) return;
  const lower = k.toLowerCase();
  if (k === "?") return shell()?.keys();
  if (lower === "z") { setPref("zen", !prefs.zen); return announce(prefs.zen ? "The controls hide when you stop moving" : "The controls stay on the screen"); }
  if (lower === "t") return cycle(THEMES, "theme");
  if (lower === "c") return captureSnapshot();
  if (lower === "i") return instruments.open();
  if (lower === "e") return instruments.open("events");
  if (lower === "m") return explorer.open();
  if (lower === "k") return worlds.open();
  if (lower === "b") return cosmos.open();
  if (lower === "v") return missions.open();
  if (lower === "w") return spacenow.open();
  if (lower === "j") return wow.journeyActive ? wow.stopJourney(true) : wow.startJourney();
  if (lower === "r") return wow.toggleLight(prefs.lightOrigin, prefs.lightSpeed);
  if (lower === "s") { setPref("spheresMusic", !prefs.spheresMusic); return announce(prefs.spheresMusic ? "Music of the spheres on: play the time-lapse to hear the planets" : "Music of the spheres off"); }
  if (lower === "n") return window.__antarikshaClock?.now();
  if (lower === "f") return clickId("fullscreenButton");
  if (lower === "o") return shell()?.freeCamera();
  if (k === "[") return window.__antarikshaClock?.set(window.__antarikshaClock.t - 864e5);
  if (k === "]") return window.__antarikshaClock?.set(window.__antarikshaClock.t + 864e5);
  if (k === "Home") return shell()?.home();
}, true);

// ── Menus that drop from a top-bar button ─────────────────────────────────
function mountMenu(btn, menu, onPick, onOpen) {
  document.body.append(menu);
  const items = () => [...menu.querySelectorAll("[data-menu]")];
  const close = (refocus) => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); if (refocus) btn.focus(); };
  btn.addEventListener("click", () => {
    if (!menu.hidden) return close();
    const r = btn.getBoundingClientRect();
    menu.style.top = `${r.bottom + 8}px`;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 270))}px`;
    menu.style.maxBlockSize = `${innerHeight - r.bottom - 16}px`;
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    onOpen?.();
    items()[0]?.focus({ preventScroll: true });
  });
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("[data-menu]");
    if (!b) return;
    // the item may open something anchored to the button; let this click finish closing things first
    close();
    setTimeout(() => onPick(b.dataset.menu));
  });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); return close(true); }
    const list = items(), at = list.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); e.stopPropagation();
    list.at(to % list.length)?.focus();
  });
  document.addEventListener("click", (e) => { if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) close(); });
}

// The File menu: saving, updates, settings and exit, next to the brand where desktop apps have it.
// The buttons it replaces stay in the page, out of sight, because other code opens things through them.
const IN_FILE_MENU = ["studioSettingsButton", "libraryButton", "aboutButton", "studioExitButton"];

function mountFileMenu() {
  const brand = document.querySelector(".hud-top > .brand");
  if (!brand) return;
  const btn = el("button", { type: "button", class: "studio-file-btn", id: "studioFileButton", title: "File: save and export, updates, settings, exit", "aria-haspopup": "menu", "aria-expanded": "false" }, "File");
  const item = ([a, ic, n, k]) => `<button type="button" role="menuitem" data-menu="${a}">${icon(ic)}<span>${n}</span>${k ? `<kbd>${k}</kbd>` : ""}</button>`;
  const group = (name, list) => `<div role="group" aria-label="${name}"><h3 aria-hidden="true">${name}</h3>${list.map(item).join("")}</div>`;
  const menu = el("div", { class: "studio-menu studio-surface studio-file-menu", role: "menu", "aria-label": "File", hidden: true },
    group("Save and open", [["capture", "camera", "Save snapshot", "C"], ["save-view", "save", "Save this view…"], ["open-captures", "folder", "Snapshots folder"], ["library", "layers", "Data library"]])
    + group("Export", [["export-positions-csv", "download", "Positions (CSV)"], ["export-view", "download", "Current view (JSON)"]])
    + group("Updates", [["update-check", "refresh", "Check for updates…"], ["update-history", "clock", "Update history and roll back"], ["file-check", "check", "Verify program files"]])
    + group("Studio", [["settings", "gear", "Settings", "Ctrl ,"], ["shortcuts", "keyboard", "Keyboard shortcuts", "?"], ["about", "info", "About Antariksha"], ["exit", "power", "Save and exit", "Ctrl Q"]]));
  const own = {
    library: () => clickId("libraryButton"), about: () => clickId("aboutButton"), settings: openSheet, exit: openExitPop,
    "update-check": () => window.__antarikshaUpdates?.open({ check: true }), "update-history": () => window.__antarikshaUpdates?.open(),
    "file-check": () => window.__antarikshaFileCheck?.open({ run: true }),
  };
  // what the last check found, read from the server's own record: nothing is asked online here
  const showFound = async () => {
    try {
      const found = (await (await fetch("/api/studio/updates", { cache: "no-store" })).json()).state?.sources?.studio;
      menu.querySelector(".studio-menu-tag")?.remove();
      if (found?.status === "update") menu.querySelector('[data-menu="update-check"]').insertAdjacentHTML("beforeend", `<em class="studio-menu-tag">${esc(found.latest || "new")}</em>`);
    } catch { /* the panel itself reports a problem */ }
  };
  mountMenu(btn, menu, (a) => (own[a] ? own[a]() : runAction(a)), showFound);
  const left = el("div", { class: "studio-top-left" });
  brand.before(left);
  left.append(brand, btn);
  for (const id of IN_FILE_MENU) document.getElementById(id)?.classList.add("is-in-file-menu");
}

// ── Top-bar entry points & branding ────────────────────────────────────────
function mountTopBar() {
  const anchor = document.getElementById("libraryButton");
  if (!anchor) return;
  const cmd = el("button", { type: "button", class: "top-pill studio-top-btn", id: "studioPaletteButton", title: "Command palette (Ctrl+Shift+P)" },
    `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="m5 8 4 4-4 4M12 16h7" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Commands</span><span class="studio-kbd-hint"><kbd>F1</kbd></span>`);
  const gear = el("button", { type: "button", class: "top-pill studio-top-btn", id: "studioSettingsButton", title: "Studio settings (Ctrl+,)" },
    `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2" stroke-linecap="round"/></svg><span>Studio</span>`);
  const ins = el("button", { type: "button", class: "top-pill studio-top-btn", id: "studioInstrumentsButton", title: "Instruments: distance, sky geometry, worlds, orbits, units (I)" },
    `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M4 20 20 4M7 20l-3-3M11 16l-2-2M15 12l-2-2M19 8l-2-2" stroke-linecap="round"/></svg><span>Instruments</span>`);
  const wowBtn = el("button", { type: "button", class: "top-pill studio-top-btn", id: "studioWowButton", title: "Spectacle: cosmic journey, moon explorer, light sphere, galaxy", "aria-haspopup": "menu", "aria-expanded": "false" },
    `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z" stroke-linejoin="round"/><path d="M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/></svg><span>Explore</span>`);
  const menu = el("div", { class: "studio-menu studio-surface", role: "menu", "aria-label": "Spectacle", hidden: true },
    [["cosmos", "burst", "Cosmic history (Big Bang)", "B"], ["journey", "zoom", "Zoom journey", "J"], ["explorer", "moon", "Moon system explorer", "M"], ["worlds", "planet", "Names on other worlds", "K"], ["spacenow", "globe", "Space right now", "W"], ["missions", "satellite", "Spacecraft missions", "V"], ["light", "rings", "Light-travel sphere", "R"], ["galaxy", "galaxy", "Volumetric Milky Way", ""], ["media", "media", "Media: video & audio", "P"], ["events", "eclipse", "Events 1850–2150", "E"], ["panchang", "wheel", "Panchang today", ""]]
      .map(([a, ic, n, k]) => `<button type="button" role="menuitem" data-menu="${a}">${icon(ic)}${n}${k ? `<kbd>${k}</kbd>` : ""}</button>`).join(""));
  mountMenu(wowBtn, menu, (a) => (a === "events" || a === "panchang" ? instruments.open(a) : runAction(a)));
  cmd.addEventListener("click", openPalette);
  gear.addEventListener("click", openSheet);
  ins.addEventListener("click", () => instruments.open());
  anchor.before(wowBtn, ins, cmd, gear);
  mountSafeExit();
  mountFileMenu();

  // Creator credit in the About dialog.
  const about = document.getElementById("aboutDialog");
  if (about && !about.querySelector(".studio-credit-card")) {
    const block = el("div", { class: "studio-about-credits" }, CREDITS_HTML);
    about.querySelector(".dialog-link")?.before(block);
  }

  const wordmark = $(".brand-wordmark");
  if (wordmark && !wordmark.querySelector(".studio-edition-tag")) wordmark.insertAdjacentHTML("beforeend", `<span class="studio-edition-tag">STUDIO <span data-studio-version></span></span>`);
  showVersion();
}

// ── Workspaces: Moons and Cosmos next to the four atlas modes ─────────────────
function mountWorkspaceTabs() {
  const last = document.querySelector('[data-mode-tab="models"]');
  if (!last || document.querySelector("[data-studio-tab]")) return;
  const mk = (id, ic, name, title, open, overlay) => {
    const b = el("button", { type: "button", class: "mode-tab studio-mode-extra", "data-studio-tab": id, role: "tab", "aria-selected": "false", title },
      `${icon(ic)} <span>${name}</span>`);
    b.addEventListener("click", open);
    // reflect the overlay state on the tab
    new MutationObserver(() => {
      const on = overlay().classList.contains("is-open");
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
    }).observe(overlay(), { attributes: true, attributeFilter: ["class"] });
    return b;
  };
  last.after(
    mk("moons", "moon", "Moons", "Moon exploration: 423 moons of 7 worlds, true orbits (M)", () => explorer.open(), () => explorer.element || document.querySelector(".studio-explorer")),
    mk("cosmos", "burst", "Cosmos", "Cosmic exploration: from the Big Bang to the far future (B)", () => cosmos.open(), () => cosmos.element),
  );
}

// ── 3D Models: grouped, searchable model picker with ‹ › stepping ─────────────
function mountModelPicker() {
  if (document.querySelector(".studio-model-picker")) return;
  // Floating bar under the top bar, shown in the 3D Models workspace (the v1.2 chooser sat in a collapsed window).
  const wrap = el("div", { class: "studio-model-picker studio-surface", role: "toolbar", "aria-label": "3D model chooser", hidden: true },
    `<span class="studio-kicker">3D model</span>
     <button type="button" class="studio-icon-btn" data-step="-1" aria-label="Previous model" title="Previous model">‹</button>
     <button type="button" class="studio-model-current" data-open aria-haspopup="listbox" aria-expanded="false"><span data-name>Choose a model</span><span aria-hidden="true"></span></button>
     <button type="button" class="studio-icon-btn" data-step="1" aria-label="Next model" title="Next model">›</button>
     <small class="studio-model-meta" data-meta></small>
     <div class="studio-model-pop studio-surface" data-pop hidden>
       <input type="search" class="studio-input" data-q placeholder="Search models… (Voyager, Juno, ISS…)" aria-label="Search 3D models">
       <div class="studio-model-list" data-list role="listbox" aria-label="3D models"></div>
     </div>`);
  document.body.append(wrap);
  setInterval(() => {
    const want = app()?.getMode?.() === "models" && !document.body.classList.contains("studio-cinematic");
    if (want === wrap.hidden) wrap.hidden = !want;
  }, 400);
  const q = (sel) => wrap.querySelector(sel);
  const models = () => [...(app()?.getModels?.() || [])].sort((a, b) => (a.group || "").localeCompare(b.group || "") || a.name.localeCompare(b.name));
  const current = () => document.getElementById("modelAsset")?.value;
  
  function draw() {
    const term = q("[data-q]").value.trim().toLowerCase();
    const groups = new Map();
    for (const m of models()) {
      if (term && !`${m.name} ${m.group} ${m.format}`.toLowerCase().includes(term)) continue;
      (groups.get(m.group || "Models") || groups.set(m.group || "Models", []).get(m.group || "Models")).push(m);
    }
    q("[data-list]").innerHTML = [...groups].map(([g, items]) => `<div class="studio-model-group">${esc(g)} <small>${items.length}</small></div>` +
      items.map((m) => `<button type="button" role="option" aria-selected="${m.id === current()}" data-id="${esc(m.id)}"><b>${esc(m.name)}</b><small>${esc(m.format)} · ${(m.bytes / 1e6).toFixed(1)} MB</small></button>`).join("")).join("")
      || `<p class="studio-note">No model matches.</p>`;
  }
  function label() {
    const m = models().find((x) => x.id === current());
    q("[data-name]").textContent = m ? m.name : "Choose a model";
    const status = document.getElementById("modelStageStatus")?.textContent || "";
    q("[data-meta]").textContent = m ? `${m.format} · ${(m.bytes / 1e6).toFixed(1)} MB${/LOADING/i.test(status) ? ` · ${status.toLowerCase()}` : ""}` : "";
  }
  const close = () => { q("[data-pop]").hidden = true; q("[data-open]").setAttribute("aria-expanded", "false"); };
  wrap.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-open")) {
      const pop = q("[data-pop]");
      pop.hidden = !pop.hidden;
      b.setAttribute("aria-expanded", String(!pop.hidden));
      if (!pop.hidden) { draw(); q("[data-q]").focus(); }
      return;
    }
    if (b.dataset.step) {
      const list = models();
      const i = list.findIndex((m) => m.id === current());
      const next = list[(i + Number(b.dataset.step) + list.length) % list.length];
      if (next) app().loadModel(next.id);
      return;
    }
    if (b.dataset.id) { app().loadModel(b.dataset.id); close(); }
  });
  q("[data-q]").addEventListener("input", draw);
  wrap.addEventListener("keydown", (e) => { if (e.key === "Escape" && !q("[data-pop]").hidden) { e.stopPropagation(); close(); q("[data-open]").focus(); } });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) close(); });
  window.addEventListener("antariksha:model-selected", label);
  document.getElementById("modelAsset")?.addEventListener("change", label);
  setInterval(() => { if (app()?.getMode?.() === "models") label(); }, 1500);
}

// ── Boot ───────────────────────────────────────────────────────────────────
function boot() {
  backdrop = el("div", { class: "studio-backdrop", "aria-hidden": "true" });
  flash = el("div", { class: "studio-flash", "aria-hidden": "true" });
  document.body.append(backdrop, flash);
  backdrop.addEventListener("click", closeAll);
  buildSheet();
  buildPalette();
  buildShortcuts();
  instruments = createInstruments({ openOverlay, closeOverlay, announce });
  explorer = createExplorer({ openOverlay, closeOverlay, announce });
  wow = createWow({ announce });
  cosmos = createCosmos({ openOverlay, closeOverlay, announce, onJourney: () => wow.startJourney(), getPrefs: () => prefs, setPref, defaults: DEFAULTS });
  missions = createMissions({ openOverlay, closeOverlay, announce });
  spacenow = createSpaceNow({ openOverlay, closeOverlay, announce, missions });
  pictures = createPictures({ openOverlay, closeOverlay, announce });
  ground = createGround({ openOverlay, closeOverlay, announce });
  worlds = createWorlds({ openOverlay, closeOverlay, announce });
  registerTransports();
  mountTransportHud();
  // automation / deep links (tests, future plugins)
  window.__antarikshaStudio = { ...(window.__antarikshaStudio || {}), cosmos, worlds, toggleTransport, spacePress, motion, openOverlay, closeOverlay,
    // what the glass shell (ui/glass/shell.js) builds on
    instruments, explorer, wow, missions, spacenow, pictures, ground, overlays, closeAll, runAction, setPref, saveBookmark, applyBookmark, deleteBookmark, pictureNow, refreshMoons, putPrefs,
    exit: openExitPop, credits: CREDITS_HTML, get prefs() { return prefs; }, get bookmarks() { return bookmarks; }, DEFAULTS, sheet };
  mountTopBar();
  mountWorkspaceTabs();
  mountModelPicker();
  applyPrefs();
  syncSheet();
  initUx();                   // interaction kit: gliding pills, hold to confirm, pop-ins, tilt, magnetic, rubber band
  link.watch(heard);
  if (link.notices.length) heard("notices");
  offerRestore();
  fetch("/api/catalog").then((r) => r.json()).then((d) => { bodies = d.objects || []; }).catch(() => {});
  // Scene is created asynchronously by app.js; re-apply quality once it exists.
  let tries = 0;
  const waitScene = setInterval(() => {
    if (scene()?.setPictureScale || ++tries > 120) {
      clearInterval(waitScene);
      syncAtlasMotion();
      applyPrefs();
      refreshMoons();
      wow.applyPrefs(prefs);
      if (!localStorage.getItem("antariksha.studio.tourSeen")) firstTour();
    }
  }, 250);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
