// Antariksha Studio — touch behaviour that goes with ui/touch.css (docs/DESIGN-SYSTEM.md §1).
//
// On a phone in portrait (the "sheet" layout) HUD windows open as bottom sheets, so:
//   1. only one window is open at a time: opening one folds the others back into their orbs;
//   2. a sheet can be dragged down by its chrome (the grab handle) to fold it away;
//   3. tapping the 3D view while a sheet is open folds it (the sky is the "outside").
// The 3D view's own gestures (one finger orbits, pinch zooms, two fingers pan) come from
// three.js OrbitControls in scene.js and need nothing here.
//
// Observers: one attribute observer per HUD window (class only) — never a subtree observer on
// body (see §8 Performance).

const SHEET = matchMedia("(max-width: 640px)");
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches
  || document.documentElement.dataset.motion === "reduced";

const openWindows = () => [...document.querySelectorAll(".hud-window[data-window]:not(.is-collapsed)")];

/** Fold a window back into its orb through the window's own minimize button (keeps app state right). */
function fold(win) {
  const btn = win.querySelector(`[data-orb-min="${win.dataset.window}"]`)
    || document.querySelector(`[data-orb-trigger="${win.dataset.window}"][aria-expanded="true"]`);
  btn?.click();
}

function syncSheetFlag() {
  document.documentElement.classList.toggle("tl-sheet-open", SHEET.matches && openWindows().length > 0);
}

function onWindowChange(win) {
  syncSheetFlag();
  if (!SHEET.matches || win.classList.contains("is-collapsed")) return;
  for (const other of openWindows()) if (other !== win) fold(other);
  win.scrollTop = 0;
}

function dragToFold(win) {
  const chrome = win.querySelector(":scope > .window-chrome");
  if (!chrome || chrome.__tl) return;
  chrome.__tl = true;
  let y0 = 0, dy = 0, id = null, t0 = 0;
  chrome.addEventListener("pointerdown", (e) => {
    if (!SHEET.matches || e.target.closest("button, input, select, a")) return;
    id = e.pointerId; y0 = e.clientY; dy = 0; t0 = performance.now();
    chrome.setPointerCapture(id);
    win.style.transition = "none";
  });
  chrome.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    dy = Math.max(0, e.clientY - y0);
    win.style.translate = `0 ${dy}px`;
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;   // a flick folds too
    win.style.transition = reduced() ? "none" : "translate 200ms var(--sg-ease, ease-out)";
    if (dy > Math.min(140, win.offsetHeight * 0.3) || (fast && dy > 24)) {
      win.style.translate = "";
      fold(win);
    } else {
      win.style.translate = "";
    }
    setTimeout(() => { win.style.transition = ""; }, 220);
  };
  chrome.addEventListener("pointerup", end);
  chrome.addEventListener("pointercancel", end);
}

function watch(win) {
  if (win.__tlWatch) return;
  win.__tlWatch = true;
  dragToFold(win);
  new MutationObserver(() => onWindowChange(win)).observe(win, { attributes: true, attributeFilter: ["class"] });
}

/** A tap (not a drag) on the 3D view folds an open sheet. */
function tapSkyToFold() {
  const canvas = document.getElementById("sceneCanvas");
  if (!canvas) return;
  let x0 = 0, y0 = 0, t0 = 0;
  canvas.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); }, { passive: true });
  canvas.addEventListener("pointerup", (e) => {
    if (!SHEET.matches || e.pointerType === "mouse") return;
    const still = Math.hypot(e.clientX - x0, e.clientY - y0) < 8 && performance.now() - t0 < 300;
    if (still) openWindows().forEach(fold);
  }, { passive: true });
}

export function initTouch() {
  const root = document.documentElement;
  if (root.dataset.touchUi === "on") return;
  root.dataset.touchUi = "on";
  const coarse = matchMedia("(pointer: coarse)");
  const mark = () => root.classList.toggle("is-touch", coarse.matches);
  mark();
  coarse.addEventListener?.("change", mark);
  document.querySelectorAll(".hud-window[data-window]").forEach(watch);
  // going from landscape to portrait with several windows open: keep the last one
  SHEET.addEventListener?.("change", () => {
    if (!SHEET.matches) return;
    openWindows().slice(0, -1).forEach(fold);
  });
  SHEET.addEventListener?.("change", syncSheetFlag);
  syncSheetFlag();
  tapSkyToFold();
}
