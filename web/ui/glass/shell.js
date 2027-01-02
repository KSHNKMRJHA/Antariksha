// The screen of the Studio: the rail with five windows, the bar on top, time, camera, one card on the
// right and windows that can be moved and made small. Every button and option comes from catalog.js.
// The program underneath (app.js, studio.js) keeps doing the work; its old panels are not shown any
// more, and what was in them has moved into the cards and windows here.
import { spring, step, roll, calm, rubber } from "/ui/glass/motion.js";
import { glass } from "/ui/glass/lens.js";
import { wholeScreen, fillWith } from "/ui/glass/edge.js";
import { clock, frame as clockFrame, RATES, LO, HI } from "/ui/glass/clock.js";
import { TABS, PLACES, VIEW, SETTINGS, KEYS, CAME } from "/ui/glass/catalog.js";
import { GROUND_PLACES } from "/ground.js";
import { DEEP_PICTURES } from "/pictures.js";
import * as film from "/ui/glass/record.js";
import { filterCard, feeds, canSee } from "/ui/glass/satellites.js";
import { dashboard } from "/ui/glass/dash.js";
import { maps } from "/ui/glass/maps.js";
import { live as liveWin, web } from "/ui/glass/live.js";
import { downloads } from "/ui/glass/store.js";
import { setupPlace, askPlace, rise, direction, placeName } from "/ui/glass/place.js";
import { tara, taraMenu, startTara, taraPages, taraBusy, fold, otherNames, byMeaning, wantsTara } from "/ui/glass/tara.js";

const $ = (s, n = document) => n.querySelector(s), $$ = (s, n = document) => [...n.querySelectorAll(s)], byId = (id) => document.getElementById(id);
const root = document.documentElement, A = () => window.__antariksha, S = () => window.__antarikshaStudio;
const el = (html, into) => { const t = document.createElement("template"); t.innerHTML = html.trim(); const n = t.content.firstElementChild; into?.append(n); return n; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const small = () => innerWidth <= 760, calmed = () => root.dataset.reduceMotion === "on" || calm.matches, tick = (n = 6) => { try { navigator.vibrate?.(n); } catch { /* no motor */ } };
const say = (t) => toast(t);
// Focus for the keyboard. What opens by a key takes the focus and gives it back when it closes; the mouse changes nothing.
let keyAt = -1e9; addEventListener("keydown", () => { keyAt = performance.now(); }, true); addEventListener("pointerdown", () => { keyAt = -1e9; }, true);
const byKey = () => performance.now() - keyAt < 1500, typingNow = () => document.activeElement?.matches?.("input:not([type=range]),textarea,[contenteditable]");
const from = new Map(), focusOn = (n) => { n.tabIndex = -1; n.focus({ preventScroll: true }); };
const keepFrom = (k) => { const a = document.activeElement; if (a && a !== document.body) from.set(k, a); };
const giveBack = (k, n) => { const a = from.get(k); from.delete(k); if (!byKey() || (document.activeElement !== document.body && !n?.contains(document.activeElement))) return; const to = a?.isConnected && a.checkVisibility({ visibilityProperty: true }) ? a : $("#rail .nav.cur > button"); to?.focus({ preventScroll: true }); };

const ic = {
  small: '<path d="M10 4v6H4M14 4v6h6M10 20v-6H4M14 20v-6h6"/>',
  worlds: '<circle cx="12" cy="12" r="4.6"/><path class="a-spin" d="M16.4 10.2c2.9-.4 4.9 0 5.2 1 .5 1.5-3.4 4-8.7 5.5s-10 1.5-10.500 0c-.3-1 1.300-2.500 4-3.900"/>',
  sky: '<path class="a-draw" d="m4 17 5-8 6 4 5-8"/><circle cx="4" cy="17" r="1.3"/><circle cx="9" cy="9" r="1.3"/><circle cx="15" cy="13" r="1.3"/><circle cx="20" cy="5" r="1.3"/>',
  universe: '<g class="a-spin"><circle cx="12" cy="12" r="1.6"/><path d="M12 7.5c4-1.5 8 1 7.5 5M12 16.5c-4 1.5-8-1-7.500-5M16.500 12c1 4-2 7.500-6 7.500M7.500 12c-1-4 2-7.500 6-7.500"/></g>',
  history: '<circle cx="12" cy="12" r="8.500"/><path class="a-spin" d="M12 7v5l3.500 2"/>', library: '<path class="a-lift" d="M7 5h10M5.500 8.500h13"/><rect x="4" y="12" width="16" height="8" rx="2.500"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path class="a-spin" d="M12 4v2.500M12 17.500V20M4 12h2.500M17.500 12H20M6.300 6.300l1.800 1.800M15.900 15.900l1.800 1.800M6.300 17.700l1.800-1.800M15.900 8.100l1.800-1.800"/>',
  view: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', cam: '<rect x="4" y="7" width="16" height="12" rx="3"/><circle cx="12" cy="13" r="3"/><path d="m9 7 1.200-2h3.600L15 7"/>', more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>',
  prev: '<path d="m14 7-5 5 5 5"/>', next: '<path d="m10 7 5 5-5 5"/>', down: '<path d="m7 10 5 5 5-5"/>', play: '<path d="M8 6v12l10-6z" fill="currentColor"/>', pause: '<path d="M9 6v12M15 6v12" stroke-width="2.600"/>', line: '<path d="M3 15h18M5 15v-3M9 15V8M13 15v-3M17 15V6"/>',
  free: '<path d="M12 3v18M3 12h18M12 3 9.500 5.500M12 3l2.500 2.500M12 21l-2.500-2.500M12 21l2.500-2.500M3 12l2.500-2.500M3 12l2.500 2.500M21 12l-2.500-2.500M21 12l-2.500 2.500"/>', plus: '<path d="M12 6v12M6 12h12"/>', minus: '<path d="M6 12h12"/>', home: '<circle cx="12" cy="12" r="2.200"/><circle cx="12" cy="12" r="8"/><path d="M19.500 9.500h.01" stroke-width="4"/>',
  x: '<path d="m7 7 10 10M17 7 7 17"/>', min: '<path d="M7 14h10"/>', star: '<path d="m12 4 2.400 5 5.500.7-4 3.800 1 5.500-4.900-2.700L7.100 19l1-5.500-4-3.800 5.500-.7z"/>', go: '<path d="M5 12h13M13 7l5 5-5 5"/>', voice: '<path d="M5 10v4h3l4 3V7L8 10zM15.500 9.500a4 4 0 0 1 0 5M18 7a8 8 0 0 1 0 10"/>',
  save: '<path d="M7 4h10v16l-5-4-5 4z"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', hide: '<path d="M4 12c3-5 13-5 16 0-3 5-13 5-16 0zM5 19 19 5"/>', get: '<path d="M12 5v10M8 11.500l4 4 4-4M5 19h14"/>', help: '<path d="M9 9.500a3 3 0 1 1 4 2.800c-.8.300-1 .8-1 1.700M12 17.500h.01"/><circle cx="12" cy="12" r="8.500"/>', exit: '<path d="M12 4v8M7.500 7a7 7 0 1 0 9 0"/>',
  list: '<path d="M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01"/>', check: '<path d="m6 12.500 4 4 8-9"/>', file: '<path d="M7 4h7l4 4v12H7zM14 4v4h4"/>', ruler: '<path d="M4 9h16v6H4zM8 9v2.500M12 9v3.500M16 9v2.500"/>', key: '<rect x="3" y="7" width="18" height="11" rx="3"/><path d="M7 11h.01M11 11h.01M15 11h.01M8 14.500h8"/>',
  tara: '<path class="a-spin" d="M12 3.500c.900 5.200 3.300 7.600 8.500 8.500-5.200.900-7.600 3.300-8.500 8.500-.900-5.200-3.300-7.600-8.500-8.500 5.200-.900 7.600-3.300 8.500-8.500z"/>',
  chat: '<path d="M7 5h10a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-5l-4 3.500V16H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z"/>', phone: '<path d="M6 4h3l1.500 4-2 1.500a11 11 0 0 0 5 5l1.500-2 4 1.500v3a2 2 0 0 1-2.200 2A16 16 0 0 1 4 6.200 2 2 0 0 1 6 4z"/>',
  mic: '<rect x="9" y="3.500" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  bin: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>', find: '<circle cx="11" cy="11" r="6"/><path d="m15.6 15.6 4.4 4.400"/>', craft: '<path d="M10 8h4v8h-4zM10 12H4M20 12h-6M4 9v6M7 9v6M17 9v6M20 9v6M12 8V5"/>', rec: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.500" fill="currentColor"/>',
};
const I = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ic[d] || ic.go}</svg>`;
const LOGO = '<svg viewBox="56 56 400 400" aria-hidden="true"><circle cx="256" cy="256" r="200" fill="#2C5A9A"/><circle cx="256" cy="323" r="133" fill="#5C93D1"/><circle cx="256" cy="367.560" r="88.450" fill="#B5D5F3"/><circle cx="256" cy="397.180" r="58.820" fill="#FFC457"/></svg>';
export { $, I, el, esc, clamp, roll };

// ── the frame of the screen ───────────────────────────────
const gs = el(`<div id="gs">
  <nav id="rail" data-glass="0" aria-label="Windows of the Studio"></nav>
  <header id="top">
    <div id="crumb" data-glass="0" role="navigation" aria-label="Where you are"></div>
    <button id="find" class="press" data-glass="0" data-key="Ctrl K">${I("find")}<span>Search planets, stars, options</span><kbd>Ctrl K</kbd></button>
    <button id="view" class="pill press" data-glass="0" data-tip="What you see in space">${I("view")}<span>View</span></button>
    <button id="sats" class="pill press" data-glass="0" data-tip="Choose satellites by country, purpose, orbit or name">${I("list")}<span>Filter</span></button>
    <button id="shot" class="round press" data-glass="0" data-tip="Save a picture" data-key="C" aria-label="Save a picture">${I("cam")}</button>
    <button id="more" class="round press" data-glass="0" data-tip="More" aria-label="More">${I("more")}</button>
    <button id="big" class="round press" data-glass="0" data-tip="Full screen" data-key="F" aria-label="Full screen">${I("full")}</button>
    <button id="leave" class="round press" data-glass="0" data-tip="Save and close" data-key="Ctrl Q" aria-label="Save and close">${I("exit")}</button>
  </header>
  <div id="strip" data-glass="1" role="group" aria-label="Timeline">
    <div class="sline"><b id="sdate"></b><span id="sword"></span><button class="x" data-tip="Close the timeline" aria-label="Close the timeline">${I("x")}</button></div>
    <div id="whole" role="slider" tabindex="0" aria-label="Date, 1850 to 2150" aria-valuemin="1850" aria-valuemax="2150"></div>
    <div id="fine" role="slider" tabindex="0" aria-label="Date, close up"></div>
  </div>
  <div id="time" data-glass="0" role="group" aria-label="Time">
    <button class="press" id="prev" data-tip="One day back" data-key="[" aria-label="One day back">${I("prev")}</button>
    <button class="press" id="play" data-key="Space"></button>
    <button class="press" id="next" data-tip="One day on" data-key="]" aria-label="One day on">${I("next")}</button>
    <button class="press" id="date" data-tip="Set the date" aria-label="Set the date"><span></span></button>
    <button class="press" id="speed" data-tip="How fast time runs"></button>
    <button class="press" id="now" data-tip="Back to this moment" data-key="N">Now</button>
    <button class="press" id="line" data-tip="Timeline, 1850 to 2150" aria-label="Timeline" aria-expanded="false">${I("line")}</button>
  </div>
  <div id="cams" data-glass="0" role="group" aria-label="Camera">
    <button class="press" id="free" data-tip="Free camera" data-key="O" aria-label="Free camera" aria-pressed="false">${I("free")}</button>
    <button class="press" id="in" data-tip="Closer" data-key="+" aria-label="Closer">${I("plus")}</button>
    <button class="press" id="out" data-tip="Further away" data-key="&minus;" aria-label="Further away">${I("minus")}</button>
    <button class="press" id="home" data-tip="Whole view" data-key="Home" aria-label="Whole view">${I("home")}</button>
  </div>
  <button id="tara" class="press" data-glass="0" data-tip="Tara: chat, call and more" aria-label="Tara" aria-haspopup="menu">${I("tara")}</button>
  <aside id="card" data-glass="1" aria-label="Details"></aside>
  <div id="wins"></div>
  <div id="chips"></div>
</div>`, document.body);
const over = el('<div id="gsover"></div>', document.body);   // above every window and every full screen part
const searchN = el(`<div id="search" data-glass="2" role="dialog" aria-label="Search"><label>${I("find")}<input id="q" role="combobox" aria-expanded="true" aria-controls="hits" aria-autocomplete="list" placeholder="Search planets, stars, options" autocomplete="off" enterkeyhint="go" spellcheck="false"><kbd>Esc</kbd></label><div id="hits" role="listbox"></div></div>`, over);
const tipN = el('<div id="tip" data-glass="2" role="tooltip"></div>', over);
const noteN = el('<div id="note" data-glass="2" role="status"></div>', over);
document.body.classList.add("gs-on");
// the brand's window title and the program's own messages use this screen's message line
let toastT;
export function toast(text, label, f) { noteN.innerHTML = `<span>${esc(text)}</span>`; if (label) el(`<button>${esc(label)}</button>`, noteN).onclick = () => { noteN.classList.remove("on"); f(); }; noteN.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => noteN.classList.remove("on"), label ? 12000 : 3400); }
const oldToast = byId("toast");
new MutationObserver(() => { const t = oldToast.textContent.trim(); if (t && oldToast.classList.contains("show")) toast(t); }).observe(oldToast, { attributes: true, childList: true });

// ── rail ──────────────────────────────────────────────────
let tab = "worlds"; const trail = [];
const rail = $("#rail");
rail.innerHTML = `<button class="brand" aria-label="Antariksha: open the menu">${LOGO}<span>Antariksha</span></button>`;
TABS.forEach(([id, n, d], i) => {
  const b = el(`<div class="nav" data-nav="${id}"><button data-tip="${n}" data-key="${i + 1}" aria-label="${n}. ${d}">${I(id)}<span>${n}</span><kbd>${i + 1}</kbd></button><div class="fold"><div></div></div></div>`, rail);
  for (const p of PLACES[id]) el(`<button tabindex="-1">${esc(p.n)}</button>`, $(".fold div", b)).onclick = () => { shutRail(); run(p.run); };
  b.firstElementChild.onclick = () => small() ? sheetOf(id) : rail.classList.contains("open") && b.classList.contains("show") && tab === id ? shutRail() : (openTab(id), openRail(id));
});
el('<div class="gap"></div>', rail);
const setNav = el(`<div class="nav"><button data-tip="Settings" data-key="Ctrl ," aria-label="Settings">${I("gear")}<span>Settings</span><kbd>Ctrl ,</kbd></button></div>`, rail); setNav.firstElementChild.onclick = () => { shutRail(); settings(); };
const openRail = (id) => { rail.classList.add("open"); $$(".nav", rail).forEach((x) => { const on = x.dataset.nav === id; x.classList.toggle("show", on); $$(".fold button", x).forEach((b) => { b.tabIndex = on ? 0 : -1; }); }); hideTip(); };
const shutRail = () => { if (!rail.classList.contains("open")) return false; rail.classList.remove("open"); $$(".fold button", rail).forEach((b) => { b.tabIndex = -1; }); return true; };
rail.firstElementChild.onclick = () => rail.classList.contains("open") ? shutRail() : openRail(tab);
addEventListener("pointerdown", (e) => { if (!e.target.closest?.("#rail")) shutRail(); }, true);
/** On a narrow window the places of a tab come as a sheet from below. */
function sheetOf(id) {
  openTab(id, { still: true });
  const [, n, d] = TABS.find((t) => t[0] === id);
  show("places:" + id, `${head(n, d)}<div class="list">${PLACES[id].map((p, i) => `<button class="li" data-p="${i}"><span>${esc(p.n)}${p.h ? `<small>${esc(p.h)}</small>` : ""}</span></button>`).join("")}</div>`, (c) => $$("[data-p]", c).forEach((b) => { b.onclick = () => { closeCard(); run(PLACES[id][b.dataset.p].run); }; }));
}
const MODE = { worlds: "solar", sky: "satellites", universe: "universe" };
export function openTab(id, { still, back } = {}) {
  if (id !== tab && !back) { trail.push(tab); if (trail.length > 12) trail.shift(); }
  const changed = id !== tab; setTab(id); closeMenu(); search(false); tick();
  if (id === "history") { if (!still) run("act:cosmos"); return; }
  endShows(); S()?.closeAll?.();
  if (!(id === "sky" && A().getMode() === "solar") && MODE[id] && A().getMode() !== MODE[id]) { closeCard(); A().setAtlasMode(MODE[id], true); }
  else if (changed && !still) closeCard();
}
function setTab(id) {
  tab = id;
  $$(".nav", rail).forEach((n) => { const on = n.dataset.nav === id, b = n.firstElementChild; n.classList.toggle("cur", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); b.classList.remove("pop"); if (on) { void b.offsetWidth; b.classList.add("pop"); } });
  crumbs();
}

// ── one way to start anything by its name in catalog.js ───
/** The zoom journey and the light end when you go somewhere else. Gives true when one was running. */
function endShows() { const w = S()?.wow, on = w?.journeyActive || w?.lightActive; if (w?.journeyActive) w.stopJourney(false); if (w?.lightActive) w.stopLight(); return Boolean(on); }
const GOES = /^(uni:|act:(home|explorer|missions|worlds|models|satellites|galaxy|cosmos|gallery|isro|deepzoom|ground)$)/;
export function run(cmd) {
  if (!cmd) return; if (GOES.test(cmd)) endShows();
  const [kind, x] = cmd.split(":"), st = S(), ov = (id, f) => { setTab(id); f(); };
  closeMenu(); search(false);
  if (kind === "win") return win(x);
  if (kind === "tara") return tara(x);
  if (kind === "live") return liveWin(x);
  if (kind === "web") return web(x);
  if (kind === "tool") { setTab("sky"); return st.instruments.open(x); }
  if (kind === "uni") { st.closeAll(); closeCard(); setTab("universe"); const same = A().getMode() === "universe"; byId("universeDataset").value = x; if (same) A().loadUniverse(x); else A().setAtlasMode("universe", true); return crumbs(); }
  const act = {
    home, explorer: () => ov("worlds", () => st.explorer.open()), missions: () => { if (A().getMode() !== "solar") A().setAtlasMode("solar", true); ov("worlds", () => st.missions.open()); }, worlds: () => ov("worlds", () => st.worlds.open()),
    models: () => { st.closeAll(); setTab("worlds"); if (A().getMode() !== "models") A().setAtlasMode("models", true); modelsCard(); },
    instruments: () => { setTab("worlds"); st.instruments.open(); }, satellites: earth, satfilter: () => { earth(); filterCard(); }, spacenow: () => ov("sky", () => st.spacenow.open()),
    galaxy: () => ov("universe", () => st.runAction("galaxy")), journey: () => ov("universe", () => st.runAction("journey")), light: () => { if (A().getMode() !== "solar") A().setAtlasMode("solar", true); st.runAction("light"); },
    cosmos: () => ov("history", () => st.cosmos.open()), gallery: () => ov("library", () => dispatchEvent(new CustomEvent("antariksha:gallery", { detail: { today: true } }))),
    ground: () => ov("worlds", () => st.ground.open()), isro: () => ov("library", () => st.pictures.open("isro")), deepzoom: () => ov("library", () => st.pictures.open("deep")),
    "voice-try": () => window.__antarikshaVoice?.options.preview(), "voice-place": () => { window.__antarikshaVoice?.resetPosition(); toast("The voice card is back in its place"); },
    record, update: () => window.__antarikshaUpdates?.open({ check: true }), "update-history": () => window.__antarikshaUpdates?.open(), "file-check": () => window.__antarikshaFileCheck?.open({ run: true }), tour,
    reset: askReset,
  }[x];
  return act ? act() : st.runAction(x);
}
export function home() { endShows(); S()?.closeAll?.(); closeCard(); if (tab !== "worlds" && !MODE[tab]) setTab("worlds"); if (A().getMode() === "models") A().setAtlasMode("solar", true); byId("viewHome").click(); crumbs(); }
export function freeCamera() { byId("freeCamera").click(); setTimeout(crumbs, 30); }
/** Earth with its satellites. */
function earth() { closeCard(); S().closeAll(); setTab("sky"); if (A().getMode() !== "satellites") A().setAtlasMode("satellites", true); }
/** Turns towards a world as it stands in the sky of the Earth, among the real stars. */
function faceWorld(id) {
  const was = A().getMode() === "satellites"; earth();
  setTimeout(() => { const d = direction(id, clock.t), s = A().scene; for (const w of open.values()) if (!w.chip) minimise(w); s.focusSkyDirection(s.skyDirectionForRaDec(d.ra, d.dec), "", true); }, was ? 0 : 1900);
}
function record() {
  if (film.recording()) return film.stop();
  const began = film.start($("#sceneCanvas canvas"), (r) => {
    clearInterval(recT); byId("recpill")?.remove(); byId("recordToggle").classList.remove("recording"); lap = null;
    if (r.error) return toast(r.error);
    r.downloads ? toast("The film is saved in your downloads") : toast(`The film is saved, ${(r.bytes / 1e6).toFixed(1)} MB`, "Show it", () => fetch("/api/studio/open-captures", { method: "POST" }));
  });
  if (!began) return toast("A film can't be recorded here");
  byId("recordToggle").classList.add("recording");
  const pill = el(`<button id="recpill" class="press" aria-label="Stop the recording"><i></i><span>Stop</span><output>0:00</output></button>`, document.body);
  pill.onclick = () => { film.stop(); pill.disabled = true; $("span", pill).textContent = "Saving"; };
  lap = () => { const s = film.seconds(), o = $("output", pill); if (film.recording()) o.textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, "0")}`; else pill.disabled || (pill.disabled = true, $("span", pill).textContent = "Saving"); };
  recT = setInterval(() => lap?.(), 300);
  toast("Recording. The panels are not in the film. F9 stops it");
}
let recT = 0, lap = null;
byId("recordToggle").addEventListener("click", record);

// ── where you are ─────────────────────────────────────────
let picked = null;   // what the card on the right is about: {name, id, kind}
function crumbs() {
  const mode = A()?.getMode?.(), n = $("#crumb"), free = byId("freeCamera")?.getAttribute("aria-pressed") === "true";
  const c = tab === "history" ? [["Cosmic History", () => run("act:cosmos")]] : tab === "library" && !picked ? [["Library", () => openRail("library")]]
    : [mode === "universe" ? ["Universe", home] : mode === "satellites" ? ["Earth", home] : mode === "models" ? ["Spacecraft in 3D", modelsCard] : ["Solar System", home]];
  if (mode === "universe" && tab === "universe") { const o = byId("universeDataset")?.selectedOptions?.[0]; if (o) c.push([o.textContent.split("(")[0].trim(), () => win("catalogues")]); }
  const full = { moons: ["Moon explorer", () => {}], names: ["Place names", () => {}], guide: ["Spacecraft missions", () => run("act:missions")] }[root.dataset.full]; if (full) c.push(full);
  else if (picked) c.push([picked.name, () => cardOf !== "object" && objectCard()]); else if (free) c.push(["Free camera", () => {}]);
  if (small()) while (c.length > 2) c.shift();
  const key = c.map((x) => x[0]).join("|"); $("#free").setAttribute("aria-pressed", free);
  if (n._k === key) return; const old = (n._k || "").split("|"); n._k = key; n.innerHTML = "";
  c.forEach(([t, f], i) => { if (i) el("<i>›</i>", n); el(`<button class="${old.includes(t) ? "" : "in"}">${esc(t)}</button>`, n).onclick = f; });
}

// ── menus grow out of what was clicked ────────────────────
let menus = [];
export function menu(items, x, y, { title, touch, checked } = {}) {
  dispatchEvent(new Event("antariksha:stir")); closeMenu(); hideTip(); keepFrom("menu"); const m = el(`<div class="menu ${touch ? "touch" : ""}" data-glass="2" role="menu">${title ? `<h3>${esc(title)}</h3>` : ""}</div>`, over);
  for (const [i, t, f, key, val] of items) { if (i === "-") { el('<div class="gap"></div>', m); continue; } if (i === "=") { el(`<h3>${esc(t)}</h3>`, m); continue; } const on = checked !== undefined && String(val) === String(checked); el(`<button role="${checked !== undefined ? "menuitemradio" : "menuitem"}" ${on ? 'aria-checked="true"' : ""}>${i ? I(i) : ""}<span>${esc(t)}</span>${key ? `<kbd class="end">${key}</kbd>` : on ? `<span class="end">${I("check")}</span>` : ""}</button>`, m).onclick = () => { closeMenu(); tick(); f(); }; }
  const k = parseFloat(getComputedStyle(m).zoom) || 1, W = innerWidth / k, H = innerHeight / k; x /= k; y /= k;      // larger text enlarges the menu and its place
  const w = m.offsetWidth, h = m.offsetHeight, l = clamp(x + w > W - 10 ? x - w : x, 10, W - w - 10), t = clamp(y + h > H - 10 ? y - h : y, 10, Math.max(10, H - h - 10));
  m.style.cssText = `left:${l}px;top:${t}px;transform-origin:${x - l}px ${y - t}px`; menus.push(m); (m.querySelector("[aria-checked=true]") || m.querySelector("button"))?.focus({ preventScroll: true }); m.querySelector("[aria-checked=true]")?.scrollIntoView({ block: "center" });
  m.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const b = $$("button", m); b[(b.indexOf(document.activeElement) + d + b.length) % b.length].focus(); };
  return m;
}
export function closeMenu() { if (!menus.length) return false; giveBack("menu", menus.at(-1)); menus.forEach((m) => { m.classList.add("out"); setTimeout(() => m.remove(), 160); }); menus = []; return true; }
addEventListener("pointerdown", (e) => { if (menus.length && !e.target.closest?.(".menu")) closeMenu(); if (searchN.classList.contains("on") && !e.target.closest?.("#search,#find")) search(false); }, true);
const below = (n, items, o) => { const r = n.getBoundingClientRect(); menu(items, r.right, r.bottom + 8, o); };
/** The browser's own lists (white, square) are shown as the same glass menu as everything else. */
function askList(s) {
  const items = [], r = s.getBoundingClientRect(); s.focus({ preventScroll: true });
  for (const o of s.querySelectorAll("optgroup,option")) o.matches("optgroup") ? items.push(["=", o.label]) : o.hidden || o.disabled || items.push(["", o.textContent.trim(), () => { if (s.value === o.value) return; s.value = o.value; for (const k of ["input", "change"]) s.dispatchEvent(new Event(k, { bubbles: true })); }, "", o.value]);
  const m = menu(items, r.left, r.bottom + 6, { checked: s.value }); m.style.minWidth = `${Math.round(r.width)}px`; m.classList.add("long");
}
const isList = (e) => { const s = e.target.closest?.("select"); return s && !s.multiple && s.size < 2 && !s.disabled ? s : null; };
addEventListener("mousedown", (e) => { const s = isList(e); if (s && !e.button) { e.preventDefault(); askList(s); } }, true);
addEventListener("keydown", (e) => { const s = isList(e); if (s && (e.key === " " || e.key === "Enter" || (e.altKey && e.key === "ArrowDown"))) { e.preventDefault(); e.stopPropagation(); askList(s); } }, true);
export const pickOne = (n, items, now, f) => { const r = n.getBoundingClientRect(); menu(items.map(([v, t]) => ["", t, () => f(v), "", v]), r.right, r.bottom + 6, { checked: now }); };

$("#view").onclick = () => cardOf === "view" ? closeCard() : viewCard(); $("#shot").onclick = () => S().runAction("capture"); $("#find").onclick = () => search(true); taraMenu($("#tara"));
$("#more").onclick = () => below($("#more"), [["save", "Save this view", keepView], ["get", "Save positions as a table", () => run("act:export-positions-csv")], ["rec", film.recording() ? "Stop the film" : "Record a film", record, "F9"], ...(small() ? [["full", "Full screen", full, "F"]] : []), ["hide", "Hide the controls", () => hideUi(true), "H"], ["-"],
  ...(small() ? [["gear", "Settings", () => settings()], ["cam", "Save a picture", () => S().runAction("capture")]] : []), ["help", "Show me around", tour, "F2"], ["key", "Keys", () => win("keys"), "?"], ["get", "Check for updates", () => run("act:update")], ["help", "About Antariksha", () => win("about")], ...(small() ? [["exit", "Save and close", () => setTimeout(() => S().exit(), 0), "Ctrl Q"]] : [])]);
// the camera buttons work for whatever picture is in front: space, the Moon explorer, a globe, a mission
const front = () => ({ moons: S().explorer, names: S().worlds, guide: S().missions?.guide })[root.dataset.full];
export const closer = (f) => { const v = front(); v ? v.zoom(f) : byId(f < 1 ? "zoomIn" : "zoomOut").click(); };
$("#free").onclick = freeCamera; $("#in").onclick = () => closer(0.75); $("#out").onclick = () => closer(1.33); $("#home").onclick = () => front() ? front().fit() : home();
const full = () => byId("fullscreenButton").click();
$("#big").onclick = full; $("#leave").onclick = () => setTimeout(() => S().exit($("#leave")), 0); $("#sats").onclick = () => cardOf === "satellites" ? closeCard() : filterCard();
/** The button says it when satellites are left out: one look at space is enough. */
function filterSign() { const on = Object.values(A().getSatelliteFilter()).some(Boolean), n = (A().getRecords() || []).length, all = A().getSatelliteTotal(), b = $("#sats"); if (A().getMode() !== "satellites") return; b.classList.toggle("left", on); $("span", b).textContent = on && all ? `${n.toLocaleString("en-US")} of ${all.toLocaleString("en-US")}` : "Filter"; b.setAttribute("aria-label", "Filter"); b.setAttribute("aria-description", on && all ? `${n} of ${all} satellites shown` : ""); }
addEventListener("antariksha:satellites", filterSign);
const fullSign = () => { const on = wholeScreen(), b = $("#big"); if (b.dataset.on === String(on)) return; b.dataset.on = on; b.innerHTML = I(on ? "small" : "full"); b.dataset.tip = on ? "Leave full screen" : "Full screen"; b.setAttribute("aria-label", b.dataset.tip); };
addEventListener("fullscreenchange", fullSign); addEventListener("resize", fullSign); matchMedia("(display-mode: fullscreen)").addEventListener("change", fullSign); fullSign();
let shy = false, shyAt = 0;
const hideUi = (on) => { shy = on; root.classList.toggle("gs-hidden", on); if (on) { shyAt = performance.now(); closeMenu(); toast("Controls hidden. Press H or click to bring them back"); } };
addEventListener("pointerup", () => { if (shy && performance.now() - shyAt > 500) hideUi(false); }, true);
const keepView = () => S().saveBookmark();

// ── tooltips ──────────────────────────────────────────────
let tipT, tipB; const hideTip = () => { clearTimeout(tipT); tipN.classList.remove("on"); };
addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse") return; const b = e.target.closest?.("[data-tip]"); if (b === tipB) return; tipB = b; const warm = tipN.classList.contains("on"); hideTip(); if (!b || (rail.classList.contains("open") && b.closest("#rail"))) return;
  tipT = setTimeout(() => { tipN.innerHTML = `<span>${esc(b.dataset.tip)}</span>${b.dataset.key ? `<kbd>${b.dataset.key}</kbd>` : ""}`; const r = b.getBoundingClientRect(), side = b.closest("#rail") && !small(), w = tipN.offsetWidth, h = tipN.offsetHeight; tipN.style.transform = `translate(${side ? r.right + 14 : clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8)}px,${side ? r.top + r.height / 2 - h / 2 : r.top > innerHeight / 2 ? r.top - h - 10 : r.bottom + 10}px)`; tipN.classList.add("on"); }, warm ? 40 : 480);
});
addEventListener("pointerdown", () => { hideTip(); tipB = null; }, true);

// ── the card on the right: a spring that follows the pointer and keeps its speed ─
const cardN = $("#card"); let cardOf = null, live = null; const cx = spring(1, 230, 1, place);
function place() { const s = small(); cardN.style.transform = calmed() ? "" : s ? `translateY(${cx.x * (cardN.offsetHeight + 90)}px)` : `translateX(${cx.x * 410}px)`; cardN.style.opacity = calmed() ? 1 - cx.x : 1; cardN.style.visibility = cx.x > 0.985 ? "hidden" : "visible"; }
const X = (tip = "Close") => `<button class="x" data-close aria-label="${tip}" data-tip="${tip}" data-key="Esc">${I("x")}</button>`;
export const head = (t, p, pre = "") => `<div class="head">${pre}<div><h2>${esc(t)}</h2>${p ? `<p>${esc(p)}</p>` : ""}</div>${X()}</div>`;
export function show(kind, html, bind) {
  const was = cardOf, inside = cardN.contains(document.activeElement), key = byKey() && !typingNow(); if (!was) keepFrom("card"); cardOf = kind; live = null; keepNodes(cardN);
  cardN.innerHTML = `<div class="grip"></div><div class="body">${html}</div>`; $("[data-close]", cardN)?.addEventListener("click", letGo); bind?.(cardN); cx.go(0); if (key && (was !== kind || inside)) { cardN.style.visibility = "visible"; focusOn($("h2", cardN) || cardN); }
  if (was && was !== kind) cardN.lastElementChild.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.16,1,.3,1)" });
  $("#view").setAttribute("aria-expanded", kind === "view");
}
function closeCard() { if (!cardOf) return false; cardOf = null; live = null; giveBack("card", cardN); cx.go(1); $("#view").setAttribute("aria-expanded", false); return true; }
const letGo = () => { const k = cardOf; if (!closeCard()) return false; if (k === "object") { picked = null; A().closeDetails(); crumbs(); } return true; };
let grab;
cardN.addEventListener("pointerdown", (e) => { if (e.target.closest(".grip") || (e.target.closest(".head") && !e.target.closest("button"))) { grab = { x: e.clientX, y: e.clientY, t: performance.now(), v: 0 }; cardN.setPointerCapture(e.pointerId); } });
cardN.addEventListener("pointermove", (e) => { if (!grab) return; const s = small(), d = s ? (e.clientY - grab.y) / (cardN.offsetHeight + 90) : (e.clientX - grab.x) / 410, now = performance.now(), x = d < 0 ? d * 0.12 : d; grab.v = (x - cx.x) / Math.max(0.004, (now - grab.t) / 1000); grab.t = now; cx.set(x); });
const drop = () => { if (!grab) return; const v = grab.v; grab = null; if (cx.x + v * 0.12 > 0.4) { letGo(); cx.go(1, v); } else cx.go(0, v); };
cardN.addEventListener("pointerup", drop); cardN.addEventListener("pointercancel", drop);

// Parts of the program that live in a card or window go back to their shelf before it is emptied.
const shelf = el('<div id="gsshelf" hidden></div>', document.body);
const keepNodes = (n) => $$("[data-kept]", n).forEach((k) => shelf.append(k));
export const take = (into, ...nodes) => nodes.forEach((n) => { if (typeof n === "string") n = byId(n); if (!n) return; n.dataset.kept = ""; n.hidden = false; into.append(n); });

const AU = 149597870.7;
/** The texts of the encyclopedia use long dashes; a comma reads more easily. */
function plain(n) { for (let w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), t; (t = w.nextNode());) if (/\S\s*—\s*\S/.test(t.data)) t.data = t.data.replace(/\s*—\s*/g, ", "); }
function objectCard() {
  if (!picked) return; const p = picked, content = byId("detailContent");
  show("object", `<div class="head"><div class="globe" style="${p.pic || ""}"></div><div><h2>${esc(p.name)}</h2><p>${esc(p.kind || "")}</p></div>${X()}</div>
    ${p.id && p.id !== "sun" && A().getMode() === "solar" ? `<dl class="facts"><div><dt>From the Sun</dt><dd id="f-sun"></dd></div>${p.id === "earth" ? "" : `<div><dt>From Earth</dt><dd id="f-earth"></dd></div><div><dt>Light takes</dt><dd id="f-light"></dd></div>`}<div><dt>Date</dt><dd id="f-date"></dd></div></dl>` : ""}
    <div class="btns"><button class="btn main press" data-fly>${I("go")}Go there</button><button class="btn sq press" data-star aria-label="Save this view" data-tip="Save this view">${I("star")}</button><button class="btn sq press" data-say aria-label="Read aloud" data-tip="Read aloud" data-key="A">${I("voice")}</button>${p.id ? `<button class="btn sq press" data-more aria-label="More" data-tip="More">${I("more")}</button>` : ""}</div>${canSee(p.sat) ? `<div class="btns"><button class="btn press" data-sees>${I("cam")}See what it sees</button></div>` : ""}<div class="detail"></div>`, (n) => {
    $("[data-sees]", n)?.addEventListener("click", () => feeds(canSee(p.sat)));
    take($(".detail", n), content); content.scrollTop = 0; plain(content);
    $("[data-fly]", n).onclick = () => A().goTo(); $("[data-fly]", n).hidden = !A().canGo(); $("[data-star]", n).onclick = keepView;
    $("[data-say]", n).onclick = () => { const v = window.__antarikshaVoice; if (!v) return; if (v.on) v.setOn(false, true); else v.setOn(true, true); };
    $("[data-more]", n)?.addEventListener("click", (e) => { const r = e.currentTarget.getBoundingClientRect(); bodyMenu(p, r.right, r.bottom + 6); });
  });
  live = () => {
    const pos = A().getPositions(), b = pos.get(p.id), e = pos.get("earth"), s = byId("f-sun"); if (!b || !s) return;
    const d = Math.hypot(b.x, b.y, b.z) * AU, far = (k) => k >= 1e9 ? `${(k / 1e9).toFixed(3)} billion km` : `${(k / 1e6).toFixed(1)} million km`; roll(s, far(d)); $("#f-date").textContent = short(clock.date);
    if (byId("f-earth") && e) { const k = Math.hypot(b.x - e.x, b.y - e.y, b.z - e.z) * AU, m = k / 299792.458 / 60; roll(byId("f-earth"), k < 2e6 ? `${Math.round(k).toLocaleString("en-US")} km` : far(k)); roll(byId("f-light"), m < 1 ? `${(m * 60).toFixed(1)} s` : m < 60 ? `${m.toFixed(1)} min` : `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, "0")} min`); }
  }; live();
}
const MOONS = { earth: 1, mars: 1, jupiter: 1, saturn: 1, uranus: 1, neptune: 1, pluto: 1 };
const bodyMenu = (p, x, y, touch) => menu([["go", "Go there", () => { A().selectObject(p.id); }], ["star", "Save this view", keepView], ["ruler", "Measure from here", () => { const f = byId("distanceFrom"); if (f) { f.value = p.id; f.dispatchEvent(new Event("change", { bubbles: true })); } S().instruments.open("distance"); }], ...(MOONS[p.id] ? [["worlds", "Its moons", () => S().explorer.open(p.id)]] : []), ["list", "Place names on it", () => S().worlds.open(p.id)], ["cam", "Save a picture", () => S().runAction("capture"), "C"]], x, y, { title: p.name, touch });
addEventListener("antariksha:select", (e) => {
  const d = e.detail || {}; if (d.kind === "moon" || !d.name) return;
  const o = d.id && A().getObjects().find((x) => x.id === d.id), src = o?.imageUrl;
  picked = { name: d.name, id: d.id, sat: d.satellite ? d.point?.id : null, kind: d.kind === "body" ? o?.kind || d.category : d.typeLabel || (d.kind === "card" ? (byId("detailContent").querySelector(".detail-type")?.textContent || "").toLowerCase().replace(/^./, (c) => c.toUpperCase()) : d.kind), pic: src ? `background-image:url('${esc(src)}')` : d.kind === "point" && !d.satellite ? "background:radial-gradient(#fff 8%,#9fc4ff66 22%,transparent 62%)" : o ? `background:radial-gradient(circle at 34% 30%,#fff6,transparent 60%),${o.color || "#888"}` : "background:radial-gradient(#fff 6%,#9fc4ff44 24%,transparent 62%)" };
  // app.js fills the text after it tells about the choice, for points and cards before: both are ready in a moment
  setTimeout(() => { objectCard(); crumbs(); }, 0);
});
/** What the sky can't show at the date of the clock is said once, not at every step of the time. */
let gapWas = "";
addEventListener("antariksha:satellites", (e) => {
  const { all, hidden } = e.detail, n = (x) => x.toLocaleString("en-US"), gap = !hidden ? "" : hidden.old && !all ? "none" : hidden.old ? "some" : hidden.future ? "future" : "";
  if (gap === gapWas) return; gapWas = gap; if (!gap) return;
  toast(gap === "none" ? "No satellites for this date. Their orbits are known only for the weeks around today." : gap === "some" ? `${n(hidden.old)} satellites are not shown. Their orbits are too old for this date.` : `${n(hidden.future)} satellites are not shown. They were launched later.`, "Back to today", () => clock.now());
});
addEventListener("antariksha:deselect", () => { picked = null; if (cardOf === "object") closeCard(); crumbs(); });

// ── options: one row for each, drawn from catalog.js ──────
const ALL = [], KEEP = "antariksha.view.v1", first = {};
for (const [where, list] of [["View", VIEW], ["Settings", SETTINGS]]) for (const [sec, rows] of list) for (const r of rows) for (const x of [r, ...(r.more || [])]) { Object.defineProperty(x, "home", { value: { where, sec, up: x === r ? null : r } }); ALL.push(x); }
const opt = (id) => ALL.find((x) => x.id === id), stored = () => { try { return JSON.parse(localStorage.getItem(KEEP)) || {}; } catch { return {}; } }, kept = stored();
const val = (x) => { try { return x.get(); } catch { return undefined; } };
const name = (x, v) => x.o?.find((o) => String(o[0]) === String(v))?.[1] ?? "";
const frac = (x) => clamp((Number(val(x)) - x.min) / (x.max - x.min) || 0, 0, 1);
function control(x) {
  const v = val(x);
  if (x.t === "sl") return `<output>${x.f ? x.f(Number(v)) : v}</output><div class="slide" role="slider" tabindex="0" aria-label="${esc(x.n)}" aria-valuemin="${x.min}" aria-valuemax="${x.max}" aria-valuenow="${v}" aria-valuetext="${esc(x.f ? x.f(Number(v)) : v)}" data-id="${x.id}" style="--v:${frac(x)}"></div>`;
  if (x.t === "seg") return `<div class="seg" role="group" aria-label="${esc(x.n)}">${x.o.map(([k, n]) => `<button data-id="${x.id}" data-v="${k}" aria-pressed="${String(v) === String(k)}">${esc(n)}</button>`).join("")}</div>`;
  if (x.t === "sel") return `<button class="sel press" data-sel="${x.id}" aria-label="${esc(x.n)}" aria-description="${esc(name(x, v))}" aria-haspopup="menu"><span>${esc(name(x, v))}</span>${I("down")}</button>`;
  if (x.t === "swatch") return `<div class="swatches" role="group" aria-label="${esc(x.n)}">${x.o.map(([k, n, a, b]) => `<button data-id="${x.id}" data-v="${k}" aria-pressed="${v === k}" style="--a:${a};--b:${b}"><i></i>${esc(n)}</button>`).join("")}</div>`;
  if (x.t === "num") return `<input class="field" type="number" step="0.0001" min="${x.min}" max="${x.max}" value="${v}" data-num="${x.id}" aria-label="${esc(x.n)}">`;
  return x.t === "btn" ? `<button class="btn press" data-btn="${x.id}">${esc(x.b)}</button>` : "";
}
function rowsHtml(rows, all) {
  const mode = A().getMode();
  return rows.map((x) => {
    if (x.t === "node") return `<div data-node="${x.id}"></div>`;
    const off = !all && x.on && !x.on.includes(mode), lab = `<span>${esc(x.n)}${x.h ? `<small>${esc(x.h)}</small>` : ""}${x.live ? `<small data-live="${x.id}"></small>` : ""}</span>`; if (off) return "";
    if (x.t !== "sw") return `<div class="row ${x.t === "swatch" ? "wide" : ""}" data-row="${x.id}">${lab}${control(x)}</div>`;
    const b = `<button class="row tap" role="switch" data-row="${x.id}" data-id="${x.id}" aria-checked="${Boolean(val(x))}">${lab}<span class="switch"></span></button>`;
    return x.more ? `<div class="withsub">${b}<button class="x" data-open="${x.id}" aria-label="More for ${esc(x.n)}" aria-expanded="false">${I("down")}</button></div><div class="sub" data-sub="${x.id}"><div>${rowsHtml(x.more, true)}</div></div>` : b;
  }).join("");
}
function bindRows(n) {
  $$("[role=switch][data-id]", n).forEach((b) => { b.onclick = () => put(opt(b.dataset.id), b.getAttribute("aria-checked") !== "true"); });
  $$(".seg [data-id],.swatches [data-id]", n).forEach((b) => { const x = opt(b.dataset.id); b.onclick = () => put(x, x.o.find((o) => String(o[0]) === b.dataset.v)[0]); });
  $$("[data-sel]", n).forEach((b) => { const x = opt(b.dataset.sel); b.onclick = () => pickOne(b, x.o, val(x), (v) => put(x, v)); });
  $$("[data-btn]", n).forEach((b) => { b.onclick = () => run(opt(b.dataset.btn).run); });
  $$("[data-num]", n).forEach((b) => { b.onchange = () => put(opt(b.dataset.num), clamp(Number(b.value) || 0, Number(b.min), Number(b.max))); });
  $$("[data-open]", n).forEach((b) => { b.onclick = () => { const on = $(`[data-sub="${b.dataset.open}"]`, n).classList.toggle("open"); b.setAttribute("aria-expanded", on); }; });
  $$(".slide[data-id]", n).forEach((s) => { const x = opt(s.dataset.id); slider(s, (f) => { const raw = x.min + f * (x.max - x.min); put(x, Number((Math.round(raw / x.step) * x.step).toFixed(4))); }, { step: x.step / (x.max - x.min) }); });
  $$("[data-node]", n).forEach((d) => { const k = opt(d.dataset.node).node(); if (k) take(d, k); });
}
/** A bar that follows the pointer from the first touch. */
export function slider(n, on, { end, inset = 8, step = 0.02 } = {}) {
  const f = (e) => { const r = n.getBoundingClientRect(); on(clamp((e.clientX - r.left - inset) / (r.width - 2 * inset), 0, 1), e); };
  n.addEventListener("pointerdown", (e) => { if (e.button) return; e.stopPropagation(); n.setPointerCapture(e.pointerId); n._drag = true; f(e); });
  n.addEventListener("pointermove", (e) => n._drag && f(e));
  for (const k of ["pointerup", "pointercancel"]) n.addEventListener(k, () => { if (n._drag) { n._drag = false; end?.(); } });
  n.addEventListener("keydown", (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5, Home: -1e9, End: 1e9 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); on(clamp((parseFloat(n.style.getPropertyValue("--v")) || 0) + d * step, 0, 1), e); end?.(); } });
}
const keepHere = (part) => { Object.assign(kept, part); try { localStorage.setItem(KEEP, JSON.stringify({ ...stored(), ...part })); } catch { /* full */ } };   // stored(): another window may have changed other ones
/** Daylight, the colour of the sky and its picture change each other, so all three are kept as they really are. */
const SKY3 = ["day", "skytone", "skymap"], keepSky = () => keepHere(Object.fromEntries(SKY3.map((k) => [k, val(opt(k))])));
function put(x, v, quiet) {
  if (!quiet) dispatchEvent(new CustomEvent("antariksha:option", { detail: { id: x.id, value: v, t: x.t } }));
  if (x.keep) keepHere({ [x.id]: v });
  Promise.resolve(x.set(v)).then(refresh); if (SKY3.includes(x.id)) keepSky(); refresh(); if (typeof v !== "number") tick();
}
/** Bring every row on the screen in line with the real values; one option can change another. */
function refresh() {
  $$("[data-id]", document.body).forEach((b) => {
    const x = opt(b.dataset.id); if (!x) return; const v = val(x);
    if (b.matches(".slide")) { b.style.setProperty("--v", frac(x)); b.setAttribute("aria-valuenow", v); b.setAttribute("aria-valuetext", x.f ? x.f(Number(v)) : v); const o = b.previousElementSibling; if (o?.matches("output")) o.textContent = x.f ? x.f(Number(v)) : v; } else if (b.dataset.v !== undefined) b.setAttribute("aria-pressed", String(v) === b.dataset.v); else b.setAttribute("aria-checked", Boolean(v));
  });
  $$("[data-sel] span").forEach((s) => { const x = opt(s.parentNode.dataset.sel); if (x) { s.textContent = name(x, val(x)); s.parentNode.setAttribute("aria-description", s.textContent); } });
  $$("[data-num]").forEach((b) => { if (b !== document.activeElement) b.value = val(opt(b.dataset.num)); });
  root.classList.toggle("day", document.body.dataset.theme === "day"); glass.day = document.body.dataset.theme === "day"; root.classList.toggle("ui-small", S().prefs.uiSize < 1); if (sized !== S().prefs.uiSize) { sized = S().prefs.uiSize; fitAll(); }
}
/** For Tara: the options by their name in catalog.js, their values now, and a change that can be undone. */
export const options = {
  get: opt, now: (id) => { const x = opt(id); return x && val(x); }, word: (id, v) => { const x = opt(id); return x.t === "sw" ? (v ? "on" : "off") : x.t === "sl" ? (x.f ? x.f(v) : String(v)) : name(x, v); },
  set: (id, v) => { const x = opt(id); if (x && String(val(x)) !== String(v)) put(x, v, true); },
  kept: () => ({ ...kept }), all: ALL,
};
/** Puts the options back to how they came. Place, saved views and what Tara knows are not touched. Gives the way back. */
async function resetAll() {
  // set() runs twice in the way back: one option can switch another one on
  const voice = window.__antarikshaVoice, was = { prefs: { ...S().prefs }, orbits: structuredClone(A().getOrbits()), kept: { ...kept }, came: {} };
  const set = (values) => { for (const [id, v] of Object.entries(values)) { const x = opt(id); if (String(val(x)) !== String(v)) x.set(v); } };
  const keep = (to) => { for (const k of Object.keys(kept)) delete kept[k]; Object.assign(kept, to); localStorage.setItem(KEEP, JSON.stringify(kept)); dispatchEvent(new Event("antariksha:options")); };
  for (const id of Object.keys(CAME)) was.came[id] = val(opt(id));
  S().runAction("reset"); if (window.__antarikshaTara?.tuned) S().setPref("quality", window.__antarikshaTara.tuned);
  A().putOrbits(); set(CAME); keep(Object.fromEntries(["place", "lat", "lon"].filter((k) => k in kept).map((k) => [k, kept[k]]))); was.voice = await voice?.options.putAll(); refresh(); redraw();
  return async () => { S().putPrefs(was.prefs); A().putOrbits(was.orbits); set(was.came); set(was.came); keep(was.kept); await voice?.options.putAll(was.voice); refresh(); redraw(); };
}
function askReset() {
  const b = frameWin("reset", "Put all settings back?", `<p class="lead">Colours, sizes, names, orbits, sky, picture, sound and voice go back to how they came.</p>
    <p class="lead">This stays: your place${placeName() ? ` (${esc(placeName())})` : ""}, saved views, pictures, films, downloads and what Tara remembers.</p>
    <div class="btns"><button class="btn press" data-no>Cancel</button><button class="btn main press" data-yes>Put back</button></div>`, 460, "gear");
  $("[data-no]", b).onclick = () => closeWin("reset"); $("[data-no]", b).focus({ preventScroll: true });
  $("[data-yes]", b).onclick = async () => { closeWin("reset"); const undo = await resetAll(); toast("The settings are back to how they came", "Undo", async () => { await undo(); toast("Your settings are as before"); }); };
}
let viewTab = 0;
const tabsHtml = (names, on) => `<div class="tabs" role="tablist">${names.map((n, i) => `<button role="tab" aria-selected="${i === on}">${esc(n)}</button>`).join("")}</div>`;
export function viewCard(flash) {
  if (flash) viewTab = VIEW.findIndex(([, r]) => r.some((x) => x.id === flash || x.more?.some((m) => m.id === flash)));
  const draw = () => { const r = $(".rows", cardN), h = rowsHtml(VIEW[viewTab][1], flash); r.innerHTML = h || '<p class="lead">Nothing here for this view.</p>'; bindRows(r); $$(".tabs button", cardN).forEach((b, i) => b.setAttribute("aria-selected", i === viewTab)); };
  show("view", `${head("View", "What you see in space")}${tabsHtml(VIEW.map((v) => v[0]), viewTab)}<div class="rows"></div>`, (n) => { $$(".tabs button", n).forEach((b, i) => { b.onclick = () => { viewTab = i; draw(); $(".rows", n).animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], 200); }; }); });
  draw(); if (flash) light(cardN, flash);
}
function light(n, id) { const up = opt(id)?.home.up; if (up) $(`[data-open="${up.id}"]`, n)?.click(); const r = $(`[data-row="${id}"]`, n); if (r) { setTimeout(() => r.scrollIntoView({ block: "center", behavior: calmed() ? "auto" : "smooth" }), 60); r.classList.add("flash"); setTimeout(() => r.classList.remove("flash"), 1700); } }

// ── windows ───────────────────────────────────────────────
let z = 120; const open = new Map();
/** Anything with a bar on top can be moved by it, made small into a button, and brought back. */
function movable(o, bar) {
  const n = o.n; let g;
  bar.addEventListener("pointerdown", (e) => { if (e.target.closest("button,input,select,a") || small()) return; const r = n.getBoundingClientRect(), k = zoom(n); g = { x: e.clientX - r.left, y: e.clientY - r.top, k, w: r.width }; bar.setPointerCapture(e.pointerId); });
  bar.addEventListener("pointermove", (e) => { if (!g) return; Object.assign(n.style, { left: clamp(e.clientX - g.x, 92, innerWidth - 120) / g.k + "px", top: clamp(e.clientY - g.y, 6, innerHeight - 60) / g.k + "px", right: "auto", bottom: "auto", margin: 0 }); });
  for (const k of ["pointerup", "pointercancel"]) bar.addEventListener(k, () => { if (g) { wants(o); o.moved = true; } g = null; });
  bar.addEventListener("dblclick", (e) => { if (!e.target.closest("button")) minimise(o); });
  n.addEventListener("pointerdown", () => { n.style.zIndex = ++z; });
}
/** Keeps a window on the screen. It goes back to its own place when there is room again. */
function fit(o) {
  const n = o.n; if (o.chip || !n.offsetWidth || !o.want) return;
  if (small()) { Object.assign(n.style, { maxWidth: "", top: "70px", maxHeight: `${innerHeight - 230}px` }); return; }      // as frameWin does it
  const k = zoom(n), W = innerWidth / k, H = innerHeight / k, foot = o.moved ? 12 : 84, low = n.style.bottom && n.style.bottom !== "auto"; if (low) wants(o);      // it was put there, not by frameWin
  n.style.maxWidth = W - 24 + "px"; n.style.left = Math.max(12, Math.min(o.want.x, W - n.offsetWidth - 12)) + "px"; if (low) return;
  n.style.maxHeight = "none"; const tall = Math.min(n.offsetHeight, 420), T = Math.max(12, Math.min(o.want.y, H - foot - tall));
  n.style.top = T + "px"; n.style.maxHeight = `${Math.max(160, H - T - (H < 560 ? 12 : foot))}px`;
}
const wants = (o) => { o.want = { x: parseFloat(o.n.style.left) || 12, y: parseFloat(o.n.style.top) || 12 }; };
let fitT, sized; const fitAll = () => { cancelAnimationFrame(fitT); fitT = requestAnimationFrame(() => open.forEach(fit)); };
const zoom = (n) => n.offsetWidth ? n.getBoundingClientRect().width / n.offsetWidth : 1;
function minimise(o) {
  o.chip?.remove(); o.chip = el(`<button class="press" data-glass="0" data-tip="${esc(o.title)}" aria-label="Open ${esc(o.title)} again">${I(o.icon || "full")}</button>`, $("#chips")); o.chip.onclick = () => restore(o); o.chip.hidden = o.id === "tara";      // her chat goes into her own button
  const a = o.n.getBoundingClientRect(), b = (o.chip.hidden ? $("#tara") : o.chip).getBoundingClientRect(), k = zoom(o.n);
  o.n.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${(b.left - a.left) / k}px,${(b.top - a.top) / k}px) scale(${b.width / a.width})`, transformOrigin: "0 0", opacity: 0 }], { duration: calmed() ? 1 : 280, easing: "cubic-bezier(.16,1,.3,1)" }).onfinish = () => o.n.classList.add("gs-min");
}
function restore(o) { o.chip?.remove(); o.chip = null; o.n.classList.remove("gs-min"); fit(o); o.n.style.zIndex = ++z; o.n.animate([{ transform: "scale(.86)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: calmed() ? 1 : 260, easing: "cubic-bezier(.16,1,.3,1)" }); }
export function frameWin(id, title, html, w = 620, icon) {
  let o = open.get(id); const key = byKey() && (!typingNow() || o?.n.contains(document.activeElement)); if (!o) keepFrom(id);
  if (o) { if (o.chip) restore(o); keepNodes(o.n); $(".body", o.n).innerHTML = html; } else {
    const n = el(`<section class="win" data-glass="1" style="--w:${w}px" role="dialog" aria-label="${esc(title)}"><div class="bar"><h2>${esc(title)}</h2><button class="x" data-tip="Make small" aria-label="Make small">${I("min")}</button>${X()}</div><div class="body">${html}</div></section>`, $("#wins")); o = { id, n, title, icon }; open.set(id, o);
    const k = open.size - 1, z0 = parseFloat(getComputedStyle(n).zoom) || 1, W = innerWidth / z0, H = innerHeight / z0, L = small() ? 12 : Math.max(100, (W - n.offsetWidth) / 2 + k * 26), T = small() ? 70 : clamp((H - n.offsetHeight) / 2 - 20 + k * 26, 76, 96 + k * 26); n.style.left = Math.min(L, W - n.offsetWidth - 12) + "px"; n.style.top = T + "px"; n.style.maxHeight = `${H - T - (small() ? 160 : 84)}px`;
    const [mi, cl] = $$(".bar .x", n); mi.onclick = () => minimise(o); cl.onclick = () => closeWin(id); movable(o, $(".bar", n)); wants(o);
  }
  o.n.style.zIndex = ++z; o.at = z; if (key) focusOn(o.n); return $(".body", o.n);
}
/** Runs when the window is closed, by whatever way. */
export function whenClosed(id, f) { const o = open.get(id); if (o) o.closed = f; }
/** Puts a window away into its small button. */
export function shrink(id) { const o = open.get(id); if (o && !o.chip) minimise(o); }
export function closeWin(id) { const o = open.get(id); if (!o) return false; open.delete(id); giveBack(id, o.n); keepNodes(o.n); o.chip?.remove(); o.n.classList.add("out"); setTimeout(() => o.n.remove(), 190); o.closed?.(); return true; }
/** Closes what a command of the catalogue opened, or without one what lies in front. Tara's own window stays. */
export function closeRun(cmd) {
  const [kind, x] = (cmd || "").split(":");
  if (kind === "win" && closeWin(x)) return true;
  if (!cmd) { if (closeCard()) return true; const o = [...open.values()].filter((w) => !w.chip && w.id !== "tara").sort((a, b) => b.n.style.zIndex - a.n.style.zIndex)[0]; if (o) return closeWin(o.id); }
  if (kind === "win") return false;
  const stood = S().overlays.size > 0; S().closeAll(); closeCard(); if (!cmd) return stood; if (A().getMode() !== "solar") { A().setAtlasMode("solar", true); setTab("worlds"); crumbs(); } return true;
}
const topWin = () => [...open.values()].filter((o) => !o.chip).sort((a, b) => b.n.style.zIndex - a.n.style.zIndex)[0];
const redraw = () => { if (open.has("settings") && !taraBusy()) settings(); if (cardOf === "view") viewCard(); };

const row = (label, inner) => `<div class="row"><span>${label}</span>${inner}</div>`;
export function win(id) {
  hideTip();
  if (id === "keys") return frameWin(id, "Keys", `<div class="keys">${KEYS.map(([k, t]) => `<kbd>${k}</kbd><span>${t}</span>`).join("")}</div>`, 640, "key");
  if (id === "about") {
    const b = frameWin(id, "About Antariksha", `<div class="head"><div style="width:72px">${LOGO}</div><div><h2>Antariksha</h2><p>Space in 3D, free for everyone. Version <span data-v></span></p></div></div><p class="lead">Antariksha works from the data on this PC: planets and spacecraft from the JPL files, star distances from ESA's Gaia and Hipparcos, and every number with its source.</p><div class="credits">${S().credits.replaceAll("↗", "")}</div>`, 600, "help");
    fetch("/api/studio/info").then((r) => r.json()).then((d) => { const v = $("[data-v]", b); if (v) v.textContent = d.version === "dev" ? "for testing" : d.version || ""; }).catch(() => {}); return b;
  }
  if (id === "sources") { const d = byId("dataLibrary"), b = frameWin(id, "Sources and data", '<p class="lead">Everything the Studio knows is on this PC. Search it here.</p>', 760, "file"); take(b, ...["dataLibrarySummary", "dataLibrarySearch", "dataLibraryGroups"]); quiet = d; byId("libraryButton").click(); return b; }
  if (id === "list") {
    if (A().getMode() !== "solar") A().setAtlasMode("solar", true); setTab("worlds");
    const b = frameWin(id, "List of all worlds", '<div class="old"></div>', 640, "list"); const s = byId("searchInput"); s.classList.add("field"); take($(".old", b), s, "v2ScopeBar", "filters", "objectGrid"); return b;
  }
  if (id === "rise") return rise();
  if (id === "feeds") return feeds();
  if (id === "clouds") return feeds("india-now");
  if (id === "dashboard" || id === "maps") { setTab("sky"); if (A().getMode() !== "satellites") earth(); return id === "maps" ? maps() : dashboard(); }
  if (id === "station") {
    const go = () => A().selectSatellite("25544"), seen = () => A().getMode() === "satellites" && (A().getRecords() || []).some((r) => r.id === "25544");
    if (A().getMode() !== "satellites") earth(); if (seen()) return go();
    A().setSatelliteGroup(""); const on = () => { if (seen()) { removeEventListener("antariksha:satellites", on); go(); } }; addEventListener("antariksha:satellites", on); return;
  }
  if (id === "downloads") return downloads();
  if (id === "place") return askPlace();
  if (id === "satellites") return run("act:satfilter");
  if (id === "catalogues") {
    if (A().getMode() !== "universe") openTab("universe");
    const sel = byId("universeDataset"), b = frameWin(id, "All catalogues", `<div class="grid">${$$("optgroup", sel).map((g) => `<div><h3>${esc(g.label)}</h3>${$$("option", g).map((o) => `<button class="li" data-c="${o.value}" aria-pressed="${o.value === A().getUniverseCatalog()}">${esc(o.textContent)}</button>`).join("")}</div>`).join("")}</div><div class="old forms"></div>`, 860, "universe");
    const s = byId("searchInput"); s.classList.add("field"); take($(".old", b), s, "universeObjectWrap", "loadMoreCatalog");
    $$("[data-c]", b).forEach((x) => { x.onclick = () => { run("uni:" + x.dataset.c); $$("[data-c]", b).forEach((y) => y.setAttribute("aria-pressed", y === x)); }; }); return b;
  }
  if (id === "constellations") {
    const b = frameWin(id, "Constellations", '<input class="field" placeholder="Search the 88 constellations" aria-label="Search the constellations"><div class="pics"></div>', 700, "sky"), f = $("input", b);
    if (!A().getLayer("constellations")) put(opt("figures"), true);
    const draw = () => { const w = f.value.trim().toLowerCase(), c = A().getCards().filter((c) => c.category?.toLowerCase() === "constellation" && `${c.name} ${c.subtitle}`.toLowerCase().includes(w)).sort((p, r) => p.name.localeCompare(r.name)); $(".pics", b).innerHTML = c.map((c) => `<button data-card="${esc(c.id)}">${c.imageUrl ? `<img src="${esc(c.imageUrl)}" alt="" loading="lazy">` : ""}<span>${esc(c.name)}</span></button>`).join("") || '<p class="lead">No constellation with that name.</p>'; };
    f.oninput = draw; draw(); $(".pics", b).onclick = (e) => { const c = e.target.closest("[data-card]"); if (!c) return;
      const far = !["solar", "satellites"].includes(A().getMode()); if (far) A().setAtlasMode("solar", true);
      small() ? closeWin(id) : minimise(open.get(id)); setTimeout(() => A().selectCard(c.dataset.card), far ? 1900 : 0); }; return b;
  }
  if (id === "saved") {
    const list = S().bookmarks, b = frameWin(id, "Saved views", `${list.length ? list.map((v) => `<div class="withsub"><button class="li" data-v="${esc(v.id)}">${I("save")}<span>${esc(v.name)}</span></button><button class="x" data-d="${esc(v.id)}" aria-label="Remove ${esc(v.name)}" data-tip="Remove">${I("bin")}</button></div>`).join("") : '<p class="lead">Nothing saved yet. A view keeps the place, the object and the date.</p>'}<div class="btns"><button class="btn main press" data-add>${I("plus")}Save this view</button></div>`, 480, "save");
    $$("[data-v]", b).forEach((n) => { n.onclick = () => S().applyBookmark(n.dataset.v); }); $$("[data-d]", b).forEach((n) => { n.onclick = async () => { await S().deleteBookmark(n.dataset.d); win("saved"); }; }); $("[data-add]", b).onclick = async () => { await S().saveBookmark(); win("saved"); }; return b;
  }
  if (id === "date") return dateWin();
  if (id === "tara") return tara();
}
// the two old dialogs open as windows here
let quiet = null;
byId("dataLibrary").showModal = function () { if (quiet === this) { quiet = null; return; } win("sources"); };
byId("aboutDialog").showModal = () => win("about");
let setNow = 0;
export function settings(flash) {
  if (flash) setNow = Math.max(0, SETTINGS.findIndex(([, r]) => r.some((x) => x.id === flash)));
  const b = frameWin("settings", "Settings", `<div class="split" style="min-height:min(440px,60vh)"><div class="side" role="tablist">${SETTINGS.map(([n]) => `<button role="tab">${esc(n)}</button>`).join("")}</div><div class="rows"></div></div>`, 800, "gear");
  const plainRows = (r) => { r.innerHTML = rowsHtml(SETTINGS[setNow][1], true); bindRows(r); };
  const draw = () => { const r = $(".rows", b); keepNodes(r); if (SETTINGS[setNow][0] === "Tara") taraPages(r, plainRows); else plainRows(r); $$(".side button", b).forEach((x, i) => x.setAttribute("aria-selected", i === setNow)); r.scrollTop = 0; };
  $$(".side button", b).forEach((x, i) => { x.onclick = () => { setNow = i; draw(); }; }); draw(); if (flash) light(b, flash);
}
setInterval(() => $$("[data-live]").forEach((n) => { n.textContent = opt(n.dataset.live).live() || ""; }), 700);
/** One box of a window over the whole screen, and back. */
export function whole(n) { try { fillWith(n); } catch { toast("This can't be made bigger"); } }
/** A question with one line to fill in. */
export function ask(title, label, value = "", yes = "Save", most = 60) {
  return new Promise((done) => {
    const b = frameWin("ask", title, `<form><label class="lead">${esc(label)}<input class="field" value="${esc(value)}" maxlength="${most}"></label><div class="btns"><button type="button" class="btn press" data-no>Cancel</button><button class="btn main press">${esc(yes)}</button></div></form>`, 420, "save"), i = $("input", b); let said = null;
    open.get("ask").closed = () => done(said); i.focus(); i.select(); $("[data-no]", b).onclick = () => closeWin("ask"); $("form", b).onsubmit = (e) => { e.preventDefault(); said = i.value.trim() || null; closeWin("ask"); };
  });
}

// ── spacecraft and small worlds in 3D ─────────────────────
function modelsCard() {
  show("models", `${head("Spacecraft in 3D", "Drag to turn, wheel to come closer")}<div class="btns step"><button class="btn sq press" data-s="-1" aria-label="The one before">${I("prev")}</button><div class="cur"><b></b><small></small></div><button class="btn sq press" data-s="1" aria-label="The next one">${I("next")}</button></div>${rowsHtml([opt("mplace"), opt("mturn")])}<input class="field" placeholder="Voyager, Juno, Hubble" aria-label="Search the 3D models"><div class="list"></div>`, (n) => {
    const f = $("input", n), models = () => [...(A().getModels() || [])].sort((a, b) => (a.group || "").localeCompare(b.group || "") || a.name.localeCompare(b.name)), cur = () => byId("modelAsset")?.value;
    const draw = () => {
      const w = f.value.trim().toLowerCase(), by = new Map(); for (const m of models()) if (!w || `${m.name} ${m.group}`.toLowerCase().includes(w)) (by.get(m.group) || by.set(m.group, []).get(m.group)).push(m);
      $(".list", n).innerHTML = [...by].map(([g, l]) => `<h3>${esc(g || "Models")}</h3>${l.map((m) => `<button class="li" data-m="${esc(m.id)}" aria-pressed="${m.id === cur()}"><span>${esc(m.name)}</span><small>${(m.bytes / 1e6).toFixed(1)} MB</small></button>`).join("")}`).join("") || `<p class="lead">${models().length ? "No model with that name." : "Reading the list of models…"}</p>`;
      const m = models().find((x) => x.id === cur()); $(".cur b", n).textContent = m?.name || "Pick one"; $(".cur small", n).textContent = m ? /LOADING/i.test(byId("modelStageStatus")?.textContent || "") ? "Loading…" : m.group || "" : "";
    };
    bindRows(n); f.oninput = draw; $(".list", n).onclick = (e) => { const b = e.target.closest("[data-m]"); if (b) { A().loadModel(b.dataset.m); draw(); } };
    $$("[data-s]", n).forEach((b) => { b.onclick = () => { const l = models(), i = l.findIndex((m) => m.id === cur()); A().loadModel(l[(i + Number(b.dataset.s) + l.length) % l.length].id); draw(); }; });
    draw(); let len = -1, id = null, st = ""; live = () => { const s = byId("modelStageStatus")?.textContent; if (models().length !== len || cur() !== id || s !== st) { len = models().length; id = cur(); st = s; draw(); } };
  });
}

// ── time ──────────────────────────────────────────────────
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), two = (n) => String(n).padStart(2, "0"), DAY = 864e5, YEAR = 365.2425 * DAY;
export const short = (d) => `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const dateText = (d) => `${two(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}`;
function paintTime() {
  const d = clock.date, fast = clock.playing && Math.abs(clock.rate) > 6e4; roll($("#date span"), `${dateText(d)}  ${fast ? "\u2007\u2007 \u2007\u2007" : `${two(d.getHours())}:${two(d.getMinutes())}`}`); const said = `${dateText(d)}${fast ? "" : ` ${two(d.getHours())}:${two(d.getMinutes())}`}`; if ($("#date").getAttribute("aria-description") !== said) $("#date").setAttribute("aria-description", said);
  $("#now").classList.toggle("is", clock.live); if (stripOn) { roll($("#sdate"), dateText(d)); if (!fineGrab) center = clock.t; strips(); } live?.();
}
function paintPlay() { const p = $("#play"), t = clock.playing ? "Stop time" : "Let time run"; p.innerHTML = I(clock.playing ? "pause" : "play"); p.setAttribute("aria-label", t); p.dataset.tip = t; $("#speed").textContent = clock.name(); }
clock.watch((w) => { if (w !== "time") paintPlay(); paintTime(); });
$("#play").onclick = () => clock.toggle(); $("#prev").onclick = () => clock.set(clock.t - DAY); $("#next").onclick = () => clock.set(clock.t + DAY); $("#now").onclick = () => clock.now();
const speedMenu = (n) => { const r = n.getBoundingClientRect(); menu(RATES.map(([v, t]) => ["", t, () => clock.play(v), "", v]), r.left, r.top - 8, { title: "How fast time runs", checked: clock.rate }); };
$("#speed").onclick = (e) => speedMenu(e.currentTarget); $("#date").onclick = () => win("date");
function dateWin() {
  const d = clock.date, b = frameWin("date", "Date and time", `<form class="btns wrap"><input class="field" type="date" min="1850-01-01" max="2150-12-31" value="${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}" aria-label="Date"><input class="field" type="time" value="${two(d.getHours())}:${two(d.getMinutes())}" aria-label="Time"><button class="btn main press">Go to this date</button><button type="button" class="btn press" data-now>Now</button></form>${row("Speed", `<button class="sel press" data-sp><span>${clock.name()}</span>${I("down")}</button>`)}<button class="li" data-ev><span>Eclipses and events</span><small>jump to one</small></button><button class="li" data-ln><span>Timeline</span><small>1850 to 2150</small></button>`, 430, "history");
  $("form", b).onsubmit = (e) => { e.preventDefault(); const [x, y] = $$("input", b), t = Date.parse(`${x.value}T${y.value || "12:00"}`); if (t) clock.set(t); }; $("[data-now]", b).onclick = () => clock.now(); $("[data-sp]", b).onclick = (e) => speedMenu(e.currentTarget); $("[data-ev]", b).onclick = () => run("tool:events"); $("[data-ln]", b).onclick = () => timeline(true); return b;
}
// The timeline. Above: all 300 years, the handle goes where the pointer goes, from one end to the other
// in one drag. Below: the days around the date, pulled like a tape. The wheel makes that part wider.
let stripOn = false, span = 4 * YEAR, center = clock.t, fineGrab = null, events = [];
const years = $("#whole"), fine = $("#fine");
function timeline(on = !stripOn) { stripOn = on; root.classList.toggle("line", on); $("#line").setAttribute("aria-expanded", on); $("#line").setAttribute("aria-pressed", on); if (on) { drawWhole(); paintTime(); if (!events.length) loadEvents(); } }
$("#line").onclick = () => timeline(); $("#strip .x").onclick = () => timeline(false);
const KIND = { solar: "Solar eclipse", lunar: "Lunar eclipse", transit: "Transit", conjunction: "Conjunction", opposition: "Opposition" };
async function loadEvents() {
  try {
    const d = await (await fetch("/api/events/catalog?fromYear=1850&toYear=2150&types=solar,transit,conjunction&kinds=total,annular,hybrid,mercury,venus,great&limit=1000")).json(); if (d.building) return void setTimeout(loadEvents, 6000);
    events = (d.events || []).map((e) => ({ t: Date.parse(e.maximum), n: e.title || e.name || `${e.kind ? e.kind[0].toUpperCase() + e.kind.slice(1) + " " : ""}${(KIND[e.type] || e.type).toLowerCase()}`, k: e.type })).filter((e) => e.t); if (stripOn) drawWhole(); again();
  } catch { /* the line works without marks */ }
}
function drawWhole() { const w = years.clientWidth, x = (t) => 16 + (t - LO) / (HI - LO) * (w - 32); let s = `<path d="M16 24H${w - 16}" class="base"/>`; for (let y = 1850; y <= 2150; y += 10) { const p = x(Date.UTC(y, 0, 1)), big = y % 50 === 0; s += `<path d="M${p} ${big ? 17 : 20}V24"/>`; if (big) s += `<text x="${clamp(p, 22, w - 22)}" y="42" text-anchor="middle">${y}</text>`; } const n = Date.now(); s += `<circle cx="${x(n)}" cy="24" r="3" class="today"/>`; years.innerHTML = `<svg>${s}</svg><i class="knob"></i>`; strips(); }
function strips() {
  const w = years.clientWidth; if (!w) return; $(".knob", years).style.transform = `translateX(${16 + (clock.t - LO) / (HI - LO) * (w - 32)}px)`; years.setAttribute("aria-valuenow", clock.date.getUTCFullYear()); years.setAttribute("aria-valuetext", dateText(clock.date));
  const W = fine.clientWidth, x = (t) => W / 2 + (t - center) / span * W, a = center - span / 2, b = center + span / 2; let s = ""; const put2 = (t, big, label) => { const p = x(t).toFixed(1); s += `<path d="M${p} ${big ? 20 : 25}V32"/>`; if (label) s += `<text x="${p}" y="48" text-anchor="middle">${label}</text>`; };
  if (span > 2.5 * YEAR) { const st = span > 60 * YEAR ? 10 : span > 14 * YEAR ? 5 : 1; for (let y = new Date(a).getUTCFullYear(); y <= new Date(b).getUTCFullYear() + 1; y++) { const big = y % st === 0; if (big || span < 60 * YEAR) put2(Date.UTC(y, 0, 1), big, big ? y : ""); } }
  else if (span > 70 * DAY) { const st = span > 1.2 * YEAR ? 3 : 1; for (let d = new Date(Date.UTC(new Date(a).getUTCFullYear(), new Date(a).getUTCMonth(), 1)); +d <= b; d.setUTCMonth(d.getUTCMonth() + 1)) { const m = d.getUTCMonth(), big = m % st === 0; put2(+d, big, big ? m ? MON[m] : d.getUTCFullYear() : ""); } }
  else { const st = span > 30 * DAY ? 7 : span > 10 * DAY ? 2 : 1; for (let t = Math.ceil(a / DAY) * DAY; t <= b; t += DAY) { const d = new Date(t), big = Math.round(t / DAY) % st === 0; put2(t, big, big ? `${d.getUTCDate()} ${MON[d.getUTCMonth()]}` : ""); } }
  let near = null; for (const e of events) if (e.t > a && e.t < b) { const p = x(e.t); s += `<circle cx="${p}" cy="12" r="4.500" class="ev" data-t="${e.t}"><title>${esc(e.n)}, ${short(new Date(e.t))}</title></circle>`; if (Math.abs(e.t - clock.t) < span / 60 && (!near || Math.abs(e.t - clock.t) < Math.abs(near.t - clock.t))) near = e; }
  fine.innerHTML = `<svg>${s}<path d="M${W / 2} 4V34" class="mid"/></svg>`; $("#sword").textContent = near ? near.n : ""; }
slider(years, (f) => clock.drag(LO + f * (HI - LO)), { end: () => clock.release(), inset: 16 });
years.addEventListener("keydown", (e) => { const d = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.stopImmediatePropagation(); e.preventDefault(); clock.set(clock.t + d * YEAR, { quiet: true }); } if (e.key === "Home" || e.key === "End") { e.stopPropagation(); e.preventDefault(); clock.set(e.key === "Home" ? LO : HI, { quiet: true }); } }, true);
fine.addEventListener("pointerdown", (e) => { if (e.button) return; fineGrab = { x: e.clientX, t: clock.t, ev: e.target.dataset?.t, k: zoom(fine) }; fine.setPointerCapture(e.pointerId); });
fine.addEventListener("pointermove", (e) => { if (!fineGrab) return; const dx = (e.clientX - fineGrab.x) / fineGrab.k; if (Math.abs(dx) > 3) fineGrab.ev = null; else if (fineGrab.ev) return; let t = clamp(fineGrab.t - dx / fine.clientWidth * span, LO, HI); const n = events.find((v) => Math.abs(v.t - t) < span / 260); if (n) { if (fineGrab.near !== n) tick(5); t = n.t; } fineGrab.near = n; center = t; clock.drag(t); });
for (const k of ["pointerup", "pointercancel"]) fine.addEventListener(k, () => { if (!fineGrab) return; const ev = fineGrab.ev; fineGrab = null; if (ev) clock.set(Number(ev), { quiet: true }); else clock.release(); });
fine.addEventListener("wheel", (e) => { e.preventDefault(); span = clamp(span * Math.exp(e.deltaY * 0.0016), 4 * DAY, 200 * YEAR); strips(); }, { passive: false });
fine.addEventListener("keydown", (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); clock.set(clock.t + d * Math.max(DAY, span / 60), { quiet: true }); } });

// ── search: objects, places, every option, old names, dates ─
const q = byId("q"), hits = byId("hits"), G = ["In space", "Windows and tools", "Options", "Dates", "By meaning", "Tara"]; let list = [], cur = 0, INDEX = null, missions = [], thinking = 0;
function index() {
  const I2 = [], byName = new Map(A().getCards().map((c) => [c.name.toLowerCase(), `card:${c.id}`])), cardKey = (n) => byName.get(n.toLowerCase());
  A().getObjects().forEach((b) => I2.push({ n: b.name, s: b.kind, g: 0, k: cardKey(b.name), pic: b.imageUrl, i: "worlds", run: () => { S().closeAll(); if (A().getMode() !== "solar") A().setAtlasMode("solar", true); setTab("worlds"); setTimeout(() => A().selectObject(b.id), 60); } }));
  const have = new Set(I2.map((x) => x.n.toLowerCase()));
  A().getCards().filter((c) => !have.has(c.name.toLowerCase())).forEach((c) => I2.push({ n: c.name, s: (c.subtitle || c.category || "").replace(/_/g, " "), was: (c.category || "").replace(/_/g, " "), g: 0, k: `card:${c.id}`, pic: c.imageUrl, i: "star", run: () => { S().closeAll(); const far = A().scene?.skyMapHidden && /constellation|zodiac/i.test(c.category || ""); if (far || A().getMode() === "models") A().setAtlasMode("solar", true); setTimeout(() => A().selectCard(c.id), far ? 1900 : 0); } }));
  A().getCards().forEach((c) => have.add(c.name.toLowerCase()));
  (window.__moonNames || []).forEach((m) => { if (!have.has(m.name.toLowerCase())) I2.push({ n: m.name, s: `Moon of ${m.of}`, g: 0, k: `moon:${m.name}`, i: "worlds", run: () => S().explorer.open(m.sys) }); });
  for (const m of missions) I2.push({ n: m.name, s: "Spacecraft, fly along", g: 0, k: `mission:${m.id}`, i: "craft", run: () => S().missions.follow(m.id) });
  for (const [id, n, d] of TABS) { I2.push({ n, s: d, g: 1, k: `tab:${id}`, i: id, run: () => openTab(id) }); for (const p of PLACES[id]) I2.push({ n: p.n, s: p.h || `In ${n}`, tell: p.tell, was: p.was || p.find, old: p.was ? 1 : 0, key: p.key, g: 1, k: `place:${p.run}`, i: id, run: () => run(p.run) }); }
  const inWin = (tab, n, s, find, go, i = tab) => I2.push({ n, s, was: find, g: 1, k: `in:${n}`, i, run: () => { setTab(tab); go(S()); } });
  inWin("sky", "Aurora now, northern and southern lights", "Space right now", "aurora borealis, australis, polar lights, dhruviya jyoti, where to see the aurora tonight", (s) => s.spacenow.open("aurora"));
  inWin("sky", "The Sun today", "Space right now", "picture of the Sun now, corona, sunspots, flames, SDO", (s) => s.spacenow.open("sun"));
  inWin("sky", "Solar wind now", "Space right now", "geomagnetic storm, Kp, speed of the solar wind", (s) => s.spacenow.open("wind"));
  inWin("sky", "Asteroids passing Earth", "Space right now", "close approach, flyby this week, near Earth", (s) => s.spacenow.open("asteroids"));
  inWin("sky", "Fireballs", "Space right now", "bolide, meteor explosions on the globe", (s) => s.spacenow.open("fireballs"));
  inWin("sky", "Asteroids we are watching", "Space right now", "risk list, Sentry, Torino scale, impact, chance of hitting Earth, Bennu, Apophis", (s) => s.spacenow.open("risk"));
  for (const [site, place, n] of GROUND_PLACES) inWin("worlds", n, "The Moon's ground, in 3D", "landing site, dark crater, south pole, permanent shadow", (s) => s.ground.open(site, place));
  for (const [id, n] of [["chandrayaan3", "Chandrayaan-3"], ["mangalyaan", "Mangalyaan, Mars Orbiter Mission"], ["aditya", "Aditya-L1"]]) inWin("library", `Photos: ${n}`, "Photos from ISRO", "gallery", (s) => s.pictures.open("isro", id));
  for (const [id, n] of DEEP_PICTURES) inWin("library", `Picture: ${n}`, "Space telescopes, up close", "deep zoom Roman Webb Hubble", (s) => s.pictures.open("deep", id));
  for (const x of ALL) { const h = x.home; I2.push({ n: h.up ? `${h.up.n}: ${x.n.toLowerCase()}` : x.n, s: `${h.where}, ${h.sec}`, was: [x.was, x.id === "place" ? "" : (x.o || []).map((o) => o[1]).join(", ")].filter(Boolean).join(", "), old: 1, key: x.key, g: 2, k: `opt:${x.id}`, i: h.where === "View" ? "view" : "gear", run: () => h.where === "View" ? viewCard(x.id) : settings(x.id) }); }
  $$("#universeDataset option").forEach((o) => I2.push({ n: o.textContent, s: "Catalogue in Universe", g: 1, k: `uni:${o.value}`, i: "universe", run: () => run("uni:" + o.value) }));
  const today = Date.now(), wait = (e) => (e.t >= today ? e.t - today : 1e14 - e.t);   // the next ones first, then the past
  [...events].sort((a, b) => wait(a) - wait(b)).forEach((e) => I2.push({ n: e.n, s: short(new Date(e.t)), was: "eclipse", g: 3, i: "line", run: () => { timeline(true); clock.set(e.t); } }));
  [["View", "view", () => viewCard(), "", "Options, layers"], ["Free camera", "free", freeCamera, "O"], ["Save a picture", "cam", () => S().runAction("capture"), "C", "Snapshot"], ["Timeline", "line", () => timeline(true), "", "Time scrubber, time-lapse"], ["Date and time", "history", () => win("date"), "", "Epoch, ephemeris"], ["Full screen", "full", full, "F"], ["Hide the controls", "hide", () => hideUi(true), "H", "Panels"], ["Settings", "gear", () => settings(), "Ctrl ,", "All settings, preferences, options, settings kholo, सेटिंग्स"], ["Save and close", "exit", () => setTimeout(() => S().exit(), 0), "Ctrl Q", "Safe exit, close the application, close the program, quit the app, program band karo, application band karo"]].forEach(([n, i, f, key, was]) => I2.push({ n, k: `btn:${i}`, i, key, s: "Button on the screen", was, old: 1, g: 1, run: () => f() }));
  for (const x of I2) { x.alt = (otherNames[x.k] || []).map(fold); x.fn = fold(x.n); }
  return I2;
}
/** Where the person is, in the words of the line on top. */
export const here = () => ({ view: $$("#crumb button").map((n) => n.textContent.trim()).filter(Boolean).join(", "), picked: picked?.name || "" });
/** What search knows, for Tara: an entry by its key, and the lines that only this page knows. */
export const known = { find: (k) => (INDEX ||= index()).find((x) => x.k === k), lines: () => (INDEX ||= index()).filter((x) => x.k && !/^(card|mission):/.test(x.k)).map((x) => [x.k, [x.n, x.s, x.was, ...(otherNames[x.k] || [])].filter(Boolean).join(", ").slice(0, 480)]), again: () => again() };
/** New things to find arrived: search again when someone is waiting for them. */
function again() { INDEX = null; if (searchN.classList.contains("on") && q.value) look(q.value); }
async function moonNames() { fetch("/api/missions").then((r) => r.json()).then((d) => { missions = (d.missions || []).map((m) => ({ id: m.id, name: m.name })); again(); }).catch(() => {}); try { const d = await (await fetch("/api/moons?elements=1")).json(); window.__moonNames = Object.entries(d.systems).flatMap(([sys, s]) => s.moons.map((m) => ({ name: m.name, sys, of: sys[0].toUpperCase() + sys.slice(1) }))); again(); } catch { /* without the moons */ } }
/** A whole date as people write it: 22 July 2028, July 22 2028, 22/07/2028, 22.7.2028, 2028-07-22. Day before month. Null when there is no such day. */
function readDate(t) {
  const w = t.replace(/[०-९]/g, (c) => c.charCodeAt(0) - 2406).replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/,/g, " ").replace(/\s+/g, " ").trim(), m3 = (s) => MON.findIndex((x) => s.length > 2 && s.startsWith(x.toLowerCase()));
  let a = w.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/), d = a && [a[1], a[2] - 1, a[3]];
  if (!d && (a = w.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/))) d = [a[3], a[2] - 1, a[1]];
  if (!d && (a = w.match(/^(\d{1,2})[- ]([a-z]+)[- ](\d{4})$/))) d = [a[3], m3(a[2]), a[1]];
  if (!d && (a = w.match(/^([a-z]+) (\d{1,2}) (\d{4})$/))) d = [a[3], m3(a[1]), a[2]];
  if (!d) return null; const [y, m, n] = d.map(Number), at = new Date(y, m, n, 12);
  return m >= 0 && at.getMonth() === m && at.getDate() === n && +at >= LO && +at <= HI ? at : null;
}
/** Steps between two words: a letter wrong, missing, too many, or two changed over. More than max is not counted. */
function steps(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return 9; let p = [], r = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) { n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] !== b[j - 1])); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n[j] = Math.min(n[j], p[j - 2] + 1); } if (Math.min(...n) > max) return 9; p = r; r = n; }
  return r[b.length];
}
const near = (w) => { if (w.length < 4) return []; const max = w.length < 6 ? 1 : 2; return INDEX.map((x) => [x, x.fn ? Math.min(steps(w, x.fn, max), ...x.alt.map((a) => steps(w, a, max))) : 9]).filter((a) => a[1] <= max).sort((a, b) => a[1] - b[1] || a[0].g - b[0].g).filter((a, _, all) => a[1] === all[0][1]).slice(0, 5).map(([x]) => ({ ...x, s: `Did you mean this? ${x.s}` })); };
function look(t, fresh) {
  t = t.trim().toLowerCase(); let r; INDEX ||= index();
  if (!t) r = ["Jupiter", "Moon explorer", "Spacecraft missions", "Constellations", "Eclipses and events", "NASA picture of the day", "Glass", "Quality"].map((n) => INDEX.find((x) => x.n === n)).filter(Boolean);
  else {
    const words = t.split(/\s+/), ft = fold(t), sc = (x) => { const n = x.n.toLowerCase(), h = `${n} ${x.s} ${x.was || ""}`.toLowerCase(); return n === t ? -1 : ft && (x.fn === ft || x.alt.includes(ft)) ? -0.5 : n.startsWith(t) ? 0 : n.includes(t) ? 1 : ft.length > 1 && x.alt.some((a) => a.startsWith(ft)) ? 1.5 : (x.was || "").toLowerCase().includes(t) ? 2 : words.every((w) => h.includes(w)) ? 3 : 9; };
    r = INDEX.map((x) => [x, sc(x)]).filter((a) => a[1] < 9).sort((a, b) => a[1] - b[1] || a[0].g - b[0].g || a[0].n.length - b[0].n.length).slice(0, 40).map((a) => a[0]);
    const day = readDate(t); if (day) r.unshift({ n: `Go to ${dateText(day)}`, s: "Date", g: 3, i: "line", run: () => clock.set(+day) });
    if (!r.length) r = near(ft);
    const y = !day && t.match(/^(1[89]\d\d|20\d\d|21[0-4]\d)(-\d\d?)?(-\d\d?)?$/), at = y && Date.UTC(+y[1], y[2] ? -y[2] - 1 : clock.date.getUTCMonth(), y[3] ? -y[3] : clock.date.getUTCDate(), 12); if (y) r.unshift({ n: `Go to ${short(new Date(at))}`, s: "Date", g: 3, i: "line", run: () => clock.set(at) });
    const seen = []; r.forEach((x) => { if (!seen.includes(x.g)) seen.push(x.g); }); r = seen.flatMap((g) => r.filter((x) => x.g === g).slice(0, 14));
  }
  const known_ = new Set(r.map((x) => x.k)), had = r, turn = ++thinking;
  const asked = t && wantsTara(t) ? [{ n: `Ask Tara: ${q.value.trim()}`, s: "In your own words", g: 5, i: "tara", run: () => tara("ask", q.value.trim()) }] : [];
  // nothing carries this name: a request comes first, otherwise what is meant
  const row = (more) => (had.length || !window.__antarikshaTara?.mind.ask ? [...had, ...more, ...asked] : [...asked, ...more]);
  paint(row([]), t, fresh, 0);
  if (t.length > 3) byMeaning(t).then((keys) => {
    if (turn !== thinking) return; const now = list[cur], more = keys.filter((k) => !known_.has(k)).map(known.find).filter(Boolean).slice(0, 6).map((x) => ({ ...x, g: 4, key: null, old: 0 }));
    if (more.length) { const next = row(more); paint(next, t, false, cur ? Math.max(0, next.indexOf(now)) : 0); }
  });
}
function paint(r, t, fresh, at) {
  list = r; cur = at; hits.innerHTML = r.length ? "" : `<p class="none">Nothing called “${esc(t)}”. Try a planet, a year such as 1969, or a word such as sound.</p>`; let g = -1;
  r.forEach((x, i) => {
    if (t && x.g !== g) { g = x.g; el(`<h3>${G[g]}</h3>`, hits); }
    const was = t && x.old && x.was && !x.n.toLowerCase().includes(t) && x.was.split(",").map((w) => w.trim()).find((w) => w.toLowerCase().includes(t));
    const b = el(`<button class="hit ${fresh && i < 12 ? "in" : ""} ${i === cur ? "on" : ""}" role="option" id="hit-${i}" aria-selected="${i === cur}" tabindex="-1" style="--n:${i}"><i ${x.pic ? `style="background-image:url('${esc(x.pic)}')"` : ""}>${x.pic ? "" : I(x.i)}</i><span>${esc(x.n)}<small>${esc(x.s)}${was ? `. Was: ${esc(was)}` : ""}</small></span>${x.key ? `<kbd>${x.key}</kbd>` : ""}</button>`, hits); b.onclick = () => choose(i); b.onpointermove = () => { if (cur !== i) { cur = i; mark(); } };
  }); if (!at) hits.scrollTop = 0; tellHit();
}
const tellHit = () => (list[cur] ? q.setAttribute("aria-activedescendant", `hit-${cur}`) : q.removeAttribute("aria-activedescendant"));
const mark = () => { $$(".hit", hits).forEach((h, i) => { h.classList.toggle("on", i === cur); h.setAttribute("aria-selected", i === cur); }); tellHit(); }, choose = (i) => { const x = list[i]; if (!x) return; search(false); x.run(); };
export function search(on) { if (on === searchN.classList.contains("on")) return false; searchN.classList.toggle("on", on); if (on) { dispatchEvent(new Event("antariksha:stir")); closeMenu(); keepFrom("search"); hideTip(); shutRail(); q.value = ""; look("", true); if (!events.length) loadEvents(); q.focus({ preventScroll: true }); } else { q.blur(); giveBack("search", searchN); } return true; }
q.oninput = () => look(q.value); q.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); cur = clamp(cur + d, 0, list.length - 1); mark(); $$(".hit", hits)[cur]?.scrollIntoView({ block: "nearest" }); } else if (e.key === "Enter") { e.preventDefault(); choose(cur); } };      // otherwise the same key presses the button that gets the focus back

// ── the panels of the program, as windows ─────────────────
const PANELS = [[".studio-instruments", "Compare and measure", "ruler", ".studio-sheet-head"], [".studio-missions:not(.studio-spacenow)", "Spacecraft missions", "craft", ".studio-sheet-head"], [".studio-spacenow", "Space right now", "sky", ".studio-sheet-head"], [".gal:not(.pics,.ground)", "NASA picture of the day", "library", ".gal-head"], [".pics", "Pictures", "library", ".gal-head"], [".ground", "The Moon's ground", "worlds", ".gal-head"], [".studio-updates", "Updates", "get", "header"], [".studio-filecheck", "The program's files", "check", "header"]];
function adopt() {
  for (const [sel, title, icon, bar] of PANELS) {
    const n = $(sel); if (!n || n._gs) continue; const h = $(bar, n) || n.firstElementChild, o = { id: sel, n, title, icon }; n._gs = o; n.classList.add("gs-panel"); n.dataset.glass = "1"; h.classList.add("gs-bar"); movable(o, h);
    const close = $("[data-close],.studio-close", h) || h.lastElementChild; close?.before(el(`<button type="button" class="x" data-tip="Make small" aria-label="Make small">${I("min")}</button>`)); close?.previousElementSibling && (close.previousElementSibling.onclick = () => minimise(o));
    new MutationObserver(() => { const on = n.classList.contains("is-open"); if (on === o.on) return; o.on = on; if (on) { if (o.chip) { o.chip.remove(); o.chip = null; } n.classList.remove("gs-min"); n.style.zIndex = ++z; if (small()) closeCard(); } else { o.chip?.remove(); o.chip = null; n.classList.remove("gs-min"); } }).observe(n, { attributes: true, attributeFilter: ["class"] });
  }
  for (const s of [".studio-explorer-head", ".studio-explorer-side", ".studio-explorer-foot", ".studio-guide-side", ".studio-guide-bar"]) $$(s).forEach((n) => { n.dataset.glass ??= "1"; });
  for (const s of [".vo-card", ".studio-exit-pop", ".studio-wow-hud", ".up-pill", ".ux-transport-hud"]) $$(s).forEach((n) => { n.dataset.glass ??= s === ".studio-exit-pop" ? "2" : "1"; });
}

// ── show me around ────────────────────────────────────────
const TOUR = [["#rail", "Five windows", "Worlds, Sky, Universe, History and Library. Click one to see what is inside."], ["#find", "Search finds everything", "Planets, stars, dates and every option. The old names work too."], ["#view", "View", "All that you can switch on or off in space, in one card."], ["#time", "Time", "Stop it, let it run at any speed, or pull the timeline from 1850 to 2150."], ["#cams", "Camera", "Free camera, closer, further away, and the years view."]]; let tn = -1, ring, talk;
export function tour() { endTour(); endShows(); if (tab !== "worlds" || A().getMode() !== "solar") openTab("worlds"); closeCard(); [...open.keys()].forEach(closeWin); tn = -1; ring = el('<div id="ring"></div>', over); talk = el('<div id="talk" data-glass="2" role="dialog" aria-label="Show me around"></div>', over); nextTour(); }
function nextTour() { if (++tn >= TOUR.length) return endTour(); const [s, h, p] = TOUR[tn], r = $(s).getBoundingClientRect(), side = r.width < 100 && !small(); ring.style.cssText = `left:${r.left - 6}px;top:${r.top - 6}px;width:${r.width + 12}px;height:${r.height + 12}px`; talk.innerHTML = `<h3>${h}</h3><p>${p}</p><div class="btns"><button class="btn press">Skip</button><button class="btn main press">${tn === TOUR.length - 1 ? "Done" : `Next, ${tn + 1} of ${TOUR.length}`}</button></div>`; talk.style.left = clamp(side ? r.right + 24 : r.left + r.width / 2 - 150, 12, innerWidth - 312) + "px"; talk.style.top = clamp(r.top > innerHeight / 2 ? r.top - talk.offsetHeight - 22 : side ? r.top + 40 : r.bottom + 22, 12, innerHeight - talk.offsetHeight - 12) + "px"; const [a, b] = $$("button", talk); a.onclick = endTour; b.onclick = nextTour; b.focus({ preventScroll: true }); }
function endTour() { if (!ring) return false; ring.remove(); talk.remove(); ring = talk = null; try { localStorage.setItem("antariksha.studio.tourSeen", "1"); } catch { /* private */ } return true; }

// ── back, one step at a time; keys ────────────────────────
/** Gives true when it had something to close. */
function back() {
  if (shy) { hideUi(false); return true; } if (endTour() || closeMenu() || search(false) || shutRail()) return true;
  if (S().overlays.size) return false;                       // studio.js closes the program's own panels, one level at a time
  const w = topWin(); if (w) return closeWin(w.id); if (endShows()) return true; if (letGo()) return true;
  if (picked) { A().closeDetails(); return true; } if (byId("freeCamera")?.getAttribute("aria-pressed") === "true") { freeCamera(); return true; }
  if (stripOn) { timeline(false); return true; } if (trail.length) { openTab(trail.pop(), { back: true }); return true; } home(); return true;
}
addEventListener("keydown", (e) => {
  const t = e.target, typing = t.matches?.("input:not([type=range]),textarea,select,[contenteditable]"), k = e.key, ctrl = e.ctrlKey || e.metaKey, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (k === "F9") { stop(); return record(); }
  if (k === "Escape") { if (back()) stop(); return; } if ((ctrl && k.toLowerCase() === "k") || (!typing && k === "/")) { stop(); return search(true); }
  const num = /^Digit[1-5]$/.test(e.code) ? Number(e.code.slice(5)) : 0; if (num && !ctrl && !e.shiftKey && (e.altKey || !typing)) { stop(); return openTab(TABS[num - 1][0]); }
  if (typing || ctrl || e.altKey || document.body.classList.contains("studio-overlay-open")) return;
  const f = { q: () => tara(), h: () => hideUi(!shy), l: () => { const x = opt("names"), v = !val(x); put(x, v); toast(v ? "Names on" : "Names off"); }, "+": () => closer(0.75), "=": () => closer(0.75), "-": () => closer(1.33) }[k.length === 1 ? k.toLowerCase() : k]; if (f) { stop(); f(); }
}, true);

// ── right click and long press on the 3D picture ──────────
const holder = byId("sceneCanvas"); let press;
function context(x, y, touch) {
  const l = document.elementsFromPoint(x, y).find((n) => n.closest?.(".world-label"))?.closest(".world-label"), o = l && A().getObjects().find((b) => b.id === l.dataset.id); tick(12);
  if (o) return bodyMenu({ id: o.id, name: o.name }, x, y, touch);
  menu([["view", "What you see", () => viewCard()], ["save", "Save this view", keepView], ["cam", "Save a picture", () => S().runAction("capture"), "C"], ["home", "Whole view", home, "Home"], ["free", "Free camera", freeCamera, "O"], ["hide", "Hide the controls", () => hideUi(true), "H"]], x, y, { touch });
}
const world = byId("experience"); let rdown = null;
world.addEventListener("contextmenu", (e) => { e.preventDefault(); if (rdown && Math.hypot(e.clientX - rdown.x, e.clientY - rdown.y) < 5) context(e.clientX, e.clientY); });   // a right drag moves the camera
world.addEventListener("pointerdown", (e) => { rdown = { x: e.clientX, y: e.clientY }; clearTimeout(press); if (e.pointerType !== "mouse" && e.isPrimary) press = setTimeout(() => context(rdown.x, rdown.y, true), 520); else press = 0; }, true);
addEventListener("pointermove", (e) => { if (press && rdown && Math.hypot(e.clientX - rdown.x, e.clientY - rdown.y) > 9) { clearTimeout(press); press = 0; } }, true);
for (const k of ["pointerup", "pointercancel"]) addEventListener(k, () => { clearTimeout(press); press = 0; }, true);
// controls step back while space is moved
let calmT; const exploring = (on) => { clearTimeout(calmT); if (on) { root.classList.add("exploring"); calmT = setTimeout(() => root.classList.remove("exploring"), 900); } };
holder?.addEventListener("pointermove", (e) => { if (e.buttons && rdown && Math.hypot(e.clientX - rdown.x, e.clientY - rdown.y) > 8) exploring(true); }, { passive: true }); holder?.addEventListener("wheel", () => exploring(true), { passive: true });

// ── the loop ──────────────────────────────────────────────
let last = performance.now(), lookAt = 0, modeWas = null, shown = -1;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt); if (glass.pictures !== shown) { shown = glass.pictures; clockFrame(now); }
  if (now - lookAt > 300 && A()?.getMode) {
    lookAt = now; const m = A().getMode(), full = [...(S()?.overlays || [])].find((n) => n.matches(".studio-explorer,.studio-cosmos,.studio-guide"));
    if (m !== modeWas) { modeWas = m; root.dataset.mode = m; dispatchEvent(new CustomEvent("antariksha:mode", { detail: m })); if (m === "models") modelsCard(); else if (cardOf === "models") closeCard(); if (cardOf === "view") viewCard(); const want = { solar: "worlds", satellites: "sky", universe: "universe", models: "worlds" }[m]; if (!S()?.overlays?.size && tab !== want) setTab(want); if (m !== "satellites" && cardOf === "satellites") closeCard(); }
    if (full && !root.classList.contains("gs-full")) { closeCard(); timeline(false); } root.classList.toggle("gs-full", Boolean(full)); root.dataset.full = full ? full.matches(".studio-cosmos") ? "cosmos" : full.matches(".studio-guide") ? "guide" : full.matches(".studio-worlds") ? "names" : "moons" : ""; if (root.dataset.full === "cosmos") root.classList.remove("lens"); crumbs(); adopt(); if (cardOf === "models") live?.();
  }
  requestAnimationFrame(loop);
}
window.__antarikshaShell = { tara, ask, tour, home, search: (on) => search(on), settings: () => open.has("settings") ? closeWin("settings") : settings(), keys: () => win("keys"), freeCamera, win, run, openTab, toast, viewCard, clock, menu, pickOne, slider, I, lookAt: faceWorld };

/** One part of the start. When it fails the others still come. */
const part = (name, f) => { try { f(); } catch (e) { console.error(`Start of ${name} failed:`, e); } };
(function start() {
  if (!A()?.scene || !S()?.prefs || !byId("renderMode")) return setTimeout(start, 60);
  for (const x of [opt("day"), ...ALL]) if (x.keep) { first[x.id] = val(x); if (kept[x.id] !== undefined && kept[x.id] !== first[x.id] && !(x.id === "drift" && kept.drift && S().prefs.reduceMotion)) part(`option ${x.id}`, () => x.set(kept[x.id])); }
  setTab("worlds"); place(); paintPlay(); clock.now(); refresh(); part("your place", setupPlace); part("Tara", startTara); setTimeout(moonNames, 4000);
  new MutationObserver(refresh).observe(document.body, { attributes: true, attributeFilter: ["data-theme"] });
  addEventListener("resize", () => { place(); fitAll(); if (stripOn) drawWhole(); }); requestAnimationFrame(loop); root.dataset.shell = "ready";
})();
