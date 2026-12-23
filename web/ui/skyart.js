// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — constellation art plates (claude edition, 2026-12-21)
//
// Controls for the 85 OpenSpace constellation drawings (scene.js draws them).
//   Layers drawer › Constellation modes › "Sky artwork plates" gains:
//     brightness slider, mode (All · Zodiac · Focus only) and a focus chip.
//   Clicking a constellation name focuses its plate: it brightens, loads the
//   2048 px original, and the others dim (or hide in "Focus only").
//   Palette: "Sky art: show / hide", "Sky art: zodiac only", "Sky art: clear focus".
// Settings persist in localStorage ("antariksha.skyart").
// Images: data/openspace-0.22.1/sync/http/constellation_images/4 (originals),
//         data/constellation_art/512 (light copies, tools/constellation_art.py).
// ═══════════════════════════════════════════════════════════════════════════
const KEY = "antariksha.skyart";
const MODES = [["all", "All"], ["zodiac", "Zodiac"], ["focus", "Focus only"]];
const scene = () => window.__antariksha?.scene;
let state = { on: false, opacity: 0.35, mode: "all" };
let row, chip, lastFocus;

function load() {
  try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { /* keep defaults */ }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } }

function apply() {
  const s = scene();
  if (!s?.setConstellationOptions) return false;
  s.setConstellationOptions({ artOpacity: state.opacity, artMode: state.mode });
  return true;
}

function setOn(on) {
  const box = document.getElementById("constellationArtwork");
  if (!box) return;
  if (box.checked !== on) { box.checked = on; box.dispatchEvent(new Event("change", { bubbles: true })); }
  state.on = on; save(); render();
}

function css() {
  const s = document.createElement("style");
  s.textContent = `
  .skyart-row{grid-column:1/-1;display:grid;grid-template-columns:auto 1fr auto;gap:6px 10px;align-items:center;padding:6px 10px 8px;border:1px solid var(--line,rgb(255 255 255/.1));border-radius:10px;font-size:11.5px;opacity:.92}
  .skyart-row[hidden]{display:none}
  .skyart-row input[type=range]{width:100%}
  .skyart-modes{grid-column:1/-1;display:flex;gap:4px}
  .skyart-modes button{flex:1;font:inherit;font-size:11px;color:inherit;background:rgb(255 255 255/.05);border:1px solid var(--line,rgb(255 255 255/.12));border-radius:7px;padding:3px 6px;cursor:pointer}
  .skyart-modes button[aria-pressed=true]{background:rgb(155 140 255/.22);border-color:rgb(155 140 255/.5)}
  .skyart-chip{grid-column:1/-1;display:flex;align-items:center;gap:6px;font-size:11px;opacity:.85}
  .skyart-chip[hidden]{display:none}
  .skyart-chip button{font:inherit;font-size:11px;color:inherit;background:none;border:0;cursor:pointer;opacity:.7;padding:0 4px}
  .skyart-chip button:hover{opacity:1}
  .skyart-credit{grid-column:1/-1;font-size:10px;opacity:.55}`;
  document.head.appendChild(s);
}

function build() {
  const box = document.getElementById("constellationArtwork");
  const label = box?.closest(".layer-option");
  if (!label || row) return;
  row = document.createElement("div");
  row.className = "skyart-row";
  row.innerHTML = `
    <span>Brightness</span><input type="range" min="0.05" max="1" step="0.01" aria-label="Sky art brightness"><output></output>
    <div class="skyart-modes" role="group" aria-label="Which plates">${MODES.map(([id, t]) => `<button type="button" data-mode="${id}">${t}</button>`).join("")}</div>
    <div class="skyart-chip" hidden>Focus: <b></b><button type="button" title="Clear focus" aria-label="Clear focus"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></div>
    <div class="skyart-credit">Art: OpenSpace / AMNH (J. Hedberg), CC BY. Click a constellation name to focus it.</div>`;
  label.parentElement.appendChild(row);   // full-width row under the toggles
  const range = row.querySelector("input"), out = row.querySelector("output");
  range.addEventListener("input", () => { state.opacity = Number(range.value); out.textContent = `${Math.round(state.opacity * 100)}%`; apply(); save(); });
  row.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { state.mode = b.dataset.mode; apply(); save(); render(); }));
  chip = row.querySelector(".skyart-chip");
  chip.querySelector("button").addEventListener("click", () => scene()?.setConstellationArtFocus?.(null));
  box.addEventListener("change", () => { state.on = box.checked; save(); render(); });
  render();
}

function render() {
  if (!row) return;
  row.hidden = !state.on;
  const range = row.querySelector("input");
  range.value = String(state.opacity);
  row.querySelector("output").textContent = `${Math.round(state.opacity * 100)}%`;
  row.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode)));
}

// The focus is set inside scene.js (label clicks); mirror it in the chip.
function watchFocus() {
  const info = scene()?.getConstellationArt?.();
  const focus = info?.focus || null;
  if (chip && focus !== lastFocus) {
    lastFocus = focus;
    chip.hidden = !focus;
    if (focus) chip.querySelector("b").textContent = info.focusName || focus;
  }
}

export function initSkyArt() {
  load(); css();
  const start = () => {
    build();
    if (!apply()) return setTimeout(start, 400);
    if (state.on) setOn(true);
    setInterval(watchFocus, 500);
  };
  start();
  (window.__antarikshaPaletteExtras ||= []).push(() => [
    { group: "Sky", ic: "galaxy", title: state.on ? "Sky art: hide constellation drawings" : "Sky art: show constellation drawings", run: () => setOn(!state.on) },
    { group: "Sky", ic: "galaxy", title: "Sky art: zodiac only", run: () => { state.mode = "zodiac"; setOn(true); apply(); save(); render(); } },
    { group: "Sky", ic: "galaxy", title: "Sky art: clear focus", run: () => scene()?.setConstellationArtFocus?.(null) },
  ]);
  window.__antarikshaSkyArt = { get state() { return { ...state }; }, setOn, info: () => scene()?.getConstellationArt?.() };
}
