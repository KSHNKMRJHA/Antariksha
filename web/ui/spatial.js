// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Spatial Glass behaviours (claude edition, 2026-12-19)
//
// Pairs with ui/spatial.css. Two jobs:
//  1. Light and depth. One key light follows the pointer: each glass surface
//     gets its local light position (--sg-lx/--sg-ly), the rim angle (--sg-la),
//     the inset-rim offset for scrolling windows (--sg-ox/--sg-oy) and a "lit"
//     state when the pointer is over it. The root gets --sg-px/--sg-py (−1..1)
//     for the parallax planes. All of it is lerped in one rAF loop that sleeps
//     when the pointer is still.
//  2. The v1.2 HUD gets the interaction kit (ui/ux.js) without markup changes:
//     edge windows expand out of their orb and fold back into it, segmented
//     controls glide, orbs and small chrome are magnetic, checkboxes are squash
//     switches (CSS), long-running buttons turn into progress, lists hand off
//     from a skeleton with a stagger, dialogs rise in (CSS), the filter dock
//     pops from its button, windows rubber-band at their scroll ends.
// Module-owned surfaces (studio.js, cosmos.js, mediahub.js…) already opt into
// the kit themselves; this file does not touch their markup.
// ═══════════════════════════════════════════════════════════════════════════

import { glide, magnetic, watchPop, rubberScroll, stagger, pulse, reduced, clamp } from "./ux.js";

const CSS_HREF = "/ui/spatial.css";
if (typeof document !== "undefined" && !document.querySelector(`link[href="${CSS_HREF}"]`)) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = CSS_HREF;
  document.head.append(link);   // after ux.css (ux.js is imported first, so its link is already in)
}

const SURFACES = [
  ".hud-top", ".hud-window:not(.is-collapsed)", ".edge-orb", ".top-pill", ".glass-icon", ".timeline",
  ".studio-surface:not(.studio-cosmos)", ".studio-sheet.is-open", ".studio-palette", ".studio-shortcuts",
  ".studio-menu", ".studio-exit-pop", ".about-dialog[open]", ".data-library[open]", ".toast.show", ".ux-transport-hud.is-on",
].join(",");

// ── 1. Key light + parallax ────────────────────────────────────────────────
const root = document.documentElement;
let target = null;                 // last pointer position (viewport px), null = idle light
let cur = { x: innerWidth * 0.3, y: -innerHeight * 0.2 };
let par = { x: 0, y: 0 };
let raf = 0, lastMove = 0, lastLight = 0, surfaces = [], surfacesDirty = true, lastCollect = 0;

const DEFAULT_LIGHT = () => ({ x: innerWidth * 0.3, y: -innerHeight * 0.2 });   // above, left: the usual UI key light

function collect() {
  // closed studio panels stay in the DOM at opacity 0: skip anything not actually shown
  surfaces = [...document.querySelectorAll(SURFACES)].filter((el) => (el.checkVisibility
    ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    : el.getClientRects().length > 0));
  surfacesDirty = false;
  lastCollect = performance.now();
}

// Parallax planes: [selector, px of travel at the viewport edge]. Negative = moves against
// the pointer (nearer than the sky), positive = with it (the far star layer).
const PLANES = [[".hud-shell > .hud-top", -4], [".hud-shell > .edge-rail", -4], [".hud-shell > .hud-body", -4],
  [".studio-palette", -7], [".studio-shortcuts", -7], [".scene-stars", 6]];
let planeEls = [];
const setIf = (el, key, val) => {             // write only on change: each write invalidates style
  const c = el.__sgv || (el.__sgv = {});
  if (c[key] !== val) { c[key] = val; el.style.setProperty(key, val); }
};

function frame(now) {
  raf = 0;
  if (surfacesDirty || now - lastCollect > 500) {   // class-driven opens (sheets, toasts) are picked up here
    collect();
    planeEls = PLANES.flatMap(([sel, d]) => [...document.querySelectorAll(sel)].map((el) => [el, d]));
  }
  const still = reduced();
  const goal = !still && target ? target : DEFAULT_LIGHT();
  // slow in, slow out: an exponential follow reads as a soft, heavy light
  const k = still ? 1 : 0.18;
  cur.x += (goal.x - cur.x) * k;
  cur.y += (goal.y - cur.y) * k;
  const pgx = !still && target ? (target.x / innerWidth) * 2 - 1 : 0;
  const pgy = !still && target ? (target.y / innerHeight) * 2 - 1 : 0;
  par.x += (pgx - par.x) * 0.08;
  par.y += (pgy - par.y) * 0.08;

  for (const [el, d] of planeEls) {
    const v = still ? "" : `${(par.x * d).toFixed(1)}px ${(par.y * d).toFixed(1)}px`;
    if (el.__sgt !== v) { el.__sgt = v; el.style.translate = v; }
  }
  const settled = Math.abs(goal.x - cur.x) < 0.5 && Math.abs(goal.y - cur.y) < 0.5 && Math.abs(pgx - par.x) < 0.002 && Math.abs(pgy - par.y) < 0.002;
  if (!settled || now - lastMove < 120) raf = requestAnimationFrame(frame);
  // The light is re-aimed at ~30 fps (plenty for a soft light; each aim restyles the
  // surfaces), except for the last frame so it always lands where the pointer stopped.
  if (raf && now - lastLight < 32) return;
  if (root.dataset.sgLite === "on") return;   // Battery quality: static light, no per-frame restyles
  lastLight = now;
  // read every rect first, then write (no forced style recalcs between surfaces)
  const rects = surfaces.map((el) => (el.isConnected ? el.getBoundingClientRect() : null));
  surfaces.forEach((el, i) => {
    const r = rects[i];
    if (!r) { surfacesDirty = true; return; }
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
    const lx = clamp(((cur.x - r.left) / Math.max(1, r.width)) * 100, -40, 140);
    const ly = clamp(((cur.y - r.top) / Math.max(1, r.height)) * 100, -60, 160);
    const dx = r.left + r.width / 2 - cur.x, dy = r.top + r.height / 2 - cur.y;
    const len = Math.hypot(dx, dy) || 1;
    // the rim gradient runs from the lit edge (facing the light) toward the far edge
    setIf(el, "--sg-lx", `${Math.round(lx / 2) * 2}%`);
    setIf(el, "--sg-ly", `${Math.round(ly / 2) * 2}%`);
    // --sg-la is inherited (the ::after rim reads it), so every change restyles the surface's
    // subtree: quantise to 8° steps, which still reads as a smooth sweep of light
    setIf(el, "--sg-la", `${Math.round((Math.atan2(dx, -dy) * 180) / Math.PI / 8) * 8}deg`);
    setIf(el, "--sg-ox", (dx / len).toFixed(1));
    setIf(el, "--sg-oy", (dy / len).toFixed(1));
    const inside = !!target && target.x >= r.left && target.x <= r.right && target.y >= r.top && target.y <= r.bottom;
    if (el.classList.contains("sg-lit") !== inside) el.classList.toggle("sg-lit", inside);
  });
}
const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

addEventListener("pointermove", (e) => {
  if (e.pointerType === "touch") return;
  target = { x: e.clientX, y: e.clientY };
  lastMove = performance.now();
  kick();
}, { passive: true });
document.addEventListener("pointerleave", () => { target = null; kick(); });
addEventListener("blur", () => { target = null; kick(); });
addEventListener("resize", () => { surfacesDirty = true; kick(); });

// ── 2. Edge windows expand from their orb (the same element, not a new one) ─
let booting = true;
setTimeout(() => { booting = false; }, 900);   // windows restored at start-up just appear

const orbFor = (win) => document.querySelector(`[data-orb-trigger="${win.dataset.window}"]`);

// .hud-shell is scaled with `zoom` (the UI scale setting): transform px inside it are
// zoomed too, so screen-space deltas are divided by it. The edge windows set their own
// transform-origin per edge; the morph needs the centre.
const zoomOf = (el) => parseFloat(getComputedStyle(el.closest(".hud-shell") || document.body).zoom) || 1;

function morphOpen(win) {
  surfacesDirty = true; kick();
  if (booting || reduced()) return;
  const orb = orbFor(win);
  const to = win.getBoundingClientRect();
  if (!orb || !to.width) return;
  const from = orb.getBoundingClientRect();
  const sx = from.width / to.width, sy = from.height / to.height;
  const z = zoomOf(win);
  const dx = (from.left + from.width / 2 - (to.left + to.width / 2)) / z;
  const dy = (from.top + from.height / 2 - (to.top + to.height / 2)) / z;
  // stagger the content in after the glass has opened (staging, then follow-through)
  [...win.children].forEach((c, i) => c.style.setProperty("--sg-i", String(Math.min(i, 8))));
  win.classList.add("sg-morph");
  win.getAnimations?.().forEach((a) => { if (a.id === "sg-morph") a.cancel(); });
  const a = win.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, transformOrigin: "50% 50%", borderRadius: "999px", opacity: 0.4, filter: "blur(6px)" },
    { opacity: 1, filter: "blur(0)", offset: 0.45 },
    { transform: "none", transformOrigin: "50% 50%", borderRadius: "var(--sg-r-1)", opacity: 1, filter: "blur(0)" },
  ], { duration: 460, easing: "cubic-bezier(0.22, 1.12, 0.36, 1)" });
  a.id = "sg-morph";
  a.finished.then(() => win.classList.remove("sg-morph"), () => win.classList.remove("sg-morph"));
}

function morphClose(win) {
  surfacesDirty = true; kick();
  if (booting || reduced()) return;
  const orb = orbFor(win);
  if (!orb || !orb.getClientRects().length) return;
  win.classList.add("sg-closing");
  const to = win.getBoundingClientRect();
  if (!to.width) { win.classList.remove("sg-closing"); return; }
  const from = orb.getBoundingClientRect();
  const sx = from.width / to.width, sy = from.height / to.height;
  const z = zoomOf(win);
  const dx = (from.left + from.width / 2 - (to.left + to.width / 2)) / z;
  const dy = (from.top + from.height / 2 - (to.top + to.height / 2)) / z;
  // exits are quicker than entrances and accelerate away (slow in)
  const a = win.animate([
    { transform: "none", transformOrigin: "50% 50%", opacity: 1, filter: "blur(0)" },
    { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, transformOrigin: "50% 50%", borderRadius: "999px", opacity: 0, filter: "blur(6px)" },
  ], { duration: 260, easing: "cubic-bezier(0.55, 0, 1, 0.45)" });
  a.id = "sg-morph";
  const end = () => {
    win.classList.remove("sg-closing");
    // the bead receives the window: a small bump confirms where it went
    if (win.classList.contains("is-collapsed")) orb.querySelector(".orb-sphere")?.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.18)" }, { transform: "scale(1)" }],
      { duration: 380, easing: "cubic-bezier(0.34, 1.45, 0.64, 1)" });
  };
  a.finished.then(end, end);
}

function watchWindow(win) {
  if (win.__sg) return;
  win.__sg = true;
  let open = !win.classList.contains("is-collapsed");
  new MutationObserver(() => {
    const now = !win.classList.contains("is-collapsed");
    if (now === open) return;
    open = now;
    (now ? morphOpen : morphClose)(win);
  }).observe(win, { attributes: true, attributeFilter: ["class"] });
  rubberScroll(win, { max: 22 });
}

// ── 3. Long actions become progress (Doherty: feedback inside 100 ms) ──────
// The v1.2 app reports its work on #dataStatus ("top-live loading" → ready/partial).
// Day steps and "Now" are excluded on purpose: they are stepped rapidly, and a pulse per
// click is noise. They still get the instant press squash from spatial.css.
const PROGRESS_BUTTONS = ["#travelButton", "#recalculateButton", "#loadModelAsset", "#spacecraftModels", "#loadMoreCatalog"];
function progressOnStatus(btn) {
  if (btn.__sgProg) return;
  btn.__sgProg = true;
  btn.classList.add("ux-progress");
  btn.addEventListener("click", () => {
    if (btn.classList.contains("is-busy")) return;          // repeated clicks don't stack observers
    const status = document.getElementById("dataStatus");
    btn.classList.add("is-busy", "is-indeterminate");
    btn.setAttribute("aria-busy", "true");
    let sawLoading = false, done = false;
    const finish = (ok = true) => {
      if (done) return;
      done = true;
      mo?.disconnect();
      clearTimeout(quick); clearTimeout(cap);
      btn.classList.remove("is-busy", "is-indeterminate");
      btn.removeAttribute("aria-busy");
      pulse(btn, ok ? "ok" : "danger");
    };
    const mo = status && new MutationObserver(() => {
      if (status.classList.contains("loading")) sawLoading = true;
      else if (sawLoading) finish(!status.classList.contains("partial"));
    });
    mo?.observe(status, { attributes: true, attributeFilter: ["class"] });
    // an instant action never shows a bar: just confirm it
    // an instant action shows no bar and no pulse: the scene change is the confirmation
    const quick = setTimeout(() => {
      if (sawLoading || status?.classList.contains("loading")) { sawLoading = true; return; }
      done = true; mo?.disconnect(); clearTimeout(cap);
      btn.classList.remove("is-busy", "is-indeterminate"); btn.removeAttribute("aria-busy");
    }, 380);
    const cap = setTimeout(() => finish(!status?.classList.contains("loading") && !status?.classList.contains("partial")), 15000);
  });
}

// ── 4. Lists: skeleton (CSS :empty) → content hand-off with a short stagger ──
// No pointer tilt here: these are dense scrolling rows, and tilt belongs on single
// feature cards (credits, spotlight), not on lists (Fitts: rows must stay put).
function watchList(list) {
  if (!list || list.__sg) return;
  list.__sg = true;
  let wasEmpty = !list.children.length;
  new MutationObserver((recs) => {
    const added = recs.flatMap((r) => [...r.addedNodes]).filter((n) => n.nodeType === 1);
    if (wasEmpty && added.length) stagger(added.slice(0, 14), { step: 26, max: 300 });
    wasEmpty = !list.children.length;
  }).observe(list, { childList: true });
}

// ── 5. Range sliders show their fill ────────────────────────────────────────
function fillRange(input) {
  const min = +input.min || 0, max = +input.max || 100;
  input.style.setProperty("--sg-fill", `${(((+input.value - min) / (max - min || 1)) * 100).toFixed(1)}%`);
}

// ── 6. Dialogs: light them while open ─────────────────────────────────────
function watchDialog(d) {
  if (d.__sg) return;
  d.__sg = true;
  new MutationObserver(() => {
    surfacesDirty = true; kick();   // the rise-in is CSS (sg-dialog-in), which keeps the dialog's centering
  }).observe(d, { attributes: true, attributeFilter: ["open"] });
}

// ── 7. Battery quality drops the backdrop blur (the main GPU cost of glass) ─
function syncLite() {
  try {
    const p = JSON.parse(localStorage.getItem("antariksha.studio.prefs") || "{}");
    root.dataset.sgLite = p.quality === "battery" ? "on" : "off";
  } catch { /* private mode: keep glass */ }
}

// ── Boot ───────────────────────────────────────────────────────────────────
function enhanceHud(scope = document) {
  const q = (sel) => (scope.matches?.(sel) ? [scope] : []).concat([...(scope.querySelectorAll?.(sel) || [])]);
  q(".segmented-control, .segmented-mini").forEach(glide);   // not #v2ScopeBar: app.js rewrites its innerHTML
  q(".edge-orb").forEach((el) => magnetic(el, { pull: 0.18, reach: 16, max: 3 }));   // short reach: the orbs are stacked
  q("#filterDock").forEach(watchPop);   // origin-aware: opens from the Filter button
  q(".top-pill, .glass-icon, .orb-minimize, .dialog-close").forEach((el) => magnetic(el, { pull: 0.22, reach: 24, max: 3 }));
  q(".hud-window[data-window]").forEach(watchWindow);
  q("dialog").forEach(watchDialog);
  q(".hud-window input[type='range']").forEach((r) => { if (!r.__sg) { r.__sg = true; fillRange(r); r.addEventListener("input", () => fillRange(r)); } });
  q("#objectGrid, #dataLibraryGroups").forEach(watchList);
  q(".data-library-groups").forEach((el) => rubberScroll(el));
  for (const sel of PROGRESS_BUTTONS) q(sel).forEach(progressOnStatus);
}

export function initSpatial() {
  if (root.dataset.sg === "on") return;
  root.dataset.sg = "on";
  syncLite();
  enhanceHud(document);
  // studio.js applyPrefs() always rewrites <html> style/theme, so prefs from the sheet, the
  // palette, the server and a reset all pass through here
  new MutationObserver(syncLite).observe(root, { attributes: true, attributeFilter: ["style", "data-studio-theme"] });
  // modules build their panels lazily: re-collect surfaces and enhance new HUD parts
  new MutationObserver((recs) => {
    surfacesDirty = true;
    for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1) enhanceHud(n);
    kick();
  }).observe(document.body, { childList: true, subtree: false });
  // Open/close of panels is picked up by the frame loop's periodic re-collect (500 ms) and by
  // the observers above; no subtree attribute observer (explorer labels toggle `hidden` per frame).
  kick();
}
