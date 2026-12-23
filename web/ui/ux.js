// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — interaction kit (claude edition, 2026-12-19)
//
// Small, dependency-free behaviours the studio modules opt into. Markup stays
// each module's own; this file adds motion and feedback only, and skips every
// movement under Reduce motion (the studio setting or the OS preference).
//
// Automatic (initUx() + enhance()):
//   .studio-seg / .mode-tabs / .studio-tabs / [data-ux-glide]  a pill glides to the
//       pressed or selected item, timed by distance
//   .studio-menu / .studio-cosmos-pop / .studio-model-pop / [data-ux-pop]
//       pop in from the control that opened them (origin-aware)
//   [data-ux-hold="ms"]  press and hold to confirm: the click only reaches the
//       module once the fill completes (pointer, Enter or Space)
//   [data-ux~="magnetic"]  leans toward the pointer (a larger effective target)
//   [data-ux~="tilt"]      tilts toward the pointer with a specular glint
//   .studio-sheet / .studio-media  push the HUD and the 3D view back as they open
//   long scroll areas      rubber-band at their ends
// Helpers: icon, swap, pulse, progressButton, skeleton, handoff, stagger,
//   rubberBand, expandFrom, collapseTo, flyArc, velocityTilt, createTabbar, frecency
// ═══════════════════════════════════════════════════════════════════════════

const CSS_HREF = "/ui/ux.css";
if (typeof document !== "undefined" && !document.querySelector(`link[href="${CSS_HREF}"]`)) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = CSS_HREF;
  document.head.append(link);
}

const mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
/** True when motion should be skipped (studio "Reduce motion" or the OS setting). */
export const reduced = () => document.documentElement.dataset.reduceMotion === "on" || !!mq?.matches;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_INOUT = "cubic-bezier(0.65, 0, 0.35, 1)";
const SPRING = "cubic-bezier(0.34, 1.45, 0.64, 1)";

// ── Icons: one 24-unit grid, round caps, stroke set in CSS to match the text ──
const dot = (x, y, r = 1.35) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const ICONS = {
  play: `<path d="M8 5.8v12.4a.8.8 0 0 0 1.2.7l9.9-6.2a.8.8 0 0 0 0-1.4L9.2 5.1A.8.8 0 0 0 8 5.8z" fill="currentColor" stroke="none"/>`,
  pause: `<rect x="6.6" y="5.5" width="3.7" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="13.7" y="5.5" width="3.7" height="13" rx="1" fill="currentColor" stroke="none"/>`,
  replay: `<path d="M4.6 12a7.4 7.4 0 1 0 2.2-5.3"/><path d="M4.6 4.6v3.9h3.9"/>`,
  gear: `<circle cx="12" cy="12" r="3"/><path d="M12 3.6v2.2M12 18.2v2.2M3.6 12h2.2M18.2 12h2.2M6.1 6.1l1.6 1.6M16.3 16.3l1.6 1.6M6.1 17.9l1.6-1.6M16.3 7.7l1.6-1.6"/><circle cx="12" cy="12" r="6.2"/>`,
  save: `<path d="M7.2 4.5h9.6a1 1 0 0 1 1 1v14l-5.8-3.5-5.8 3.5v-14a1 1 0 0 1 1-1z"/>`,
  exit: `<path d="M10 4.5H5.6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1H10"/><path d="M14.5 8l4 4-4 4M18.5 12H9.5"/>`,
  globe: `<circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8M12 3.6c2.5 2.3 3.7 5.1 3.7 8.4s-1.2 6.1-3.7 8.4c-2.5-2.3-3.7-5.1-3.7-8.4S9.5 5.9 12 3.6z"/>`,
  captions: `<rect x="3.5" y="5.5" width="17" height="13" rx="2.6"/><path d="M10.6 10.3a2.1 2.1 0 1 0 0 3.4M17 10.3a2.1 2.1 0 1 0 0 3.4"/>`,
  voice: `<path d="M4.5 9.6h2.9l4.1-3.5v11.8l-4.1-3.5H4.5z"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6M17.9 6.7a7.5 7.5 0 0 1 0 10.6"/>`,
  mute: `<path d="M4.5 9.6h2.9l4.1-3.5v11.8l-4.1-3.5H4.5z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>`,
  freeze: `<path d="M12 3.4v17.2M4.6 7.7l14.8 8.6M4.6 16.3l14.8-8.6"/><path d="M9.6 4.9 12 6.8l2.4-1.9M9.6 19.1 12 17.2l2.4 1.9"/>`,
  power: `<path d="M12 3.5v8"/><path d="M7.1 6.6a7.5 7.5 0 1 0 9.8 0"/>`,
  motion: `<ellipse cx="12" cy="12" rx="8.6" ry="3.5" transform="rotate(-22 12 12)"/><circle cx="12" cy="12" r="2.3"/>${dot(19.3, 9.1, 1.25)}`,
  clock: `<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3 2"/>`,
  search: `<circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.6 4.6"/>`,
  check: `<path d="m5 12.6 4.3 4.3L19 7.2"/>`,
  close: `<path d="M6.6 6.6l10.8 10.8M17.4 6.6 6.6 17.4"/>`,
  more: `${dot(6, 12)}${dot(12, 12)}${dot(18, 12)}`,
  grid: `<rect x="4.5" y="4.5" width="6" height="6" rx="1.6"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.6"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.6"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.6"/>`,
  burst: `<circle cx="12" cy="12" r="2.4"/><path d="M12 3.2v3M12 17.8v3M3.2 12h3M17.8 12h3M5.8 5.8l2.1 2.1M16.1 16.1l2.1 2.1M5.8 18.2l2.1-2.1M16.1 7.9l2.1-2.1"/>`,
  zoom: `<circle cx="10.6" cy="10.6" r="6"/><path d="m15.1 15.1 4.9 4.9M8 10.6h5.2"/>`,
  moon: `<path d="M18.8 14.6A7.4 7.4 0 1 1 9.4 5.2a5.9 5.9 0 0 0 9.4 9.4z"/>`,
  satellite: `<path d="m9.2 12.4 3.2-3.2 2.4 2.4-3.2 3.2z"/><path d="m4.4 9.6 3.3-3.3 2.7 2.7-3.3 3.3zM13.6 18.8l3.3-3.3 2.7 2.7-3.3 3.3z"/><path d="M14.3 9.7l2.1-2.1"/>`,
  rings: `<circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="12" r="5.6"/><circle cx="12" cy="12" r="8.9" stroke-dasharray="2 2.4"/>`,
  galaxy: `<path d="M12.2 12.3c.2-1.4 1.9-2 2.9-1 1.4 1.4.4 4-1.6 4.4-2.9.6-5.2-1.9-4.6-4.8.8-3.8 5.4-5.4 8.6-3.2 4 2.8 3.4 8.8-1 11"/><path d="M11.8 11.7c-.2 1.4-1.9 2-2.9 1-1.4-1.4-.4-4 1.6-4.4"/>`,
  media: `<rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="M10.4 9.4v5.2l4.4-2.6z" fill="currentColor" stroke="none"/>`,
  eclipse: `<circle cx="12" cy="12" r="8.4"/><path d="M12 3.6a8.4 8.4 0 0 1 0 16.8z" fill="currentColor" stroke="none"/>`,
  wheel: `<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="1.9"/><path d="M12 3.6v6.5M12 13.9v6.5M3.6 12h6.5M13.9 12h6.5M6.1 6.1l4.5 4.5M13.4 13.4l4.5 4.5M6.1 17.9l4.5-4.5M13.4 10.6l4.5-4.5"/>`,
  palette: `<path d="M12 3.6a8.4 8.4 0 1 0 0 16.8c1.2 0 1.8-.9 1.4-2-.5-1.2.4-2.4 1.7-2.4h1.9a3.4 3.4 0 0 0 3.4-3.4c0-5-3.8-9-8.4-9z"/>${dot(8, 10.6, 1.1)}${dot(11.4, 7.5, 1.1)}${dot(15.4, 8.9, 1.1)}`,
  sliders: `<path d="M4 7.5h9.5M17.5 7.5H20M4 16.5h3.5M11.5 16.5H20"/><circle cx="15.5" cy="7.5" r="2"/><circle cx="9.5" cy="16.5" r="2"/>`,
  tag: `<path d="M3.6 12.1V5a1.4 1.4 0 0 1 1.4-1.4h7.1l8.3 8.3-8.5 8.5z"/>${dot(8, 8, 1.3)}`,
  cube: `<path d="M12 3.5 19.4 7.7v8.6L12 20.5l-7.4-4.2V7.7z"/><path d="M4.6 7.7 12 12l7.4-4.3M12 12v8.5"/>`,
  planet: `<circle cx="12" cy="12" r="4.8"/><path d="M5.1 15.4C3.4 17 2.9 18.5 3.6 19.2c1.5 1.5 6.9-.9 11.6-5.6S22 3.5 20.5 2.1c-.7-.7-2.2-.2-3.8 1.5"/>`,
  music: `<path d="M9 17.4V6.1l10-2v11.3"/><circle cx="6.6" cy="17.4" r="2.4"/><circle cx="16.6" cy="15.4" r="2.4"/>`,
  camera: `<rect x="3.5" y="7" width="17" height="12" rx="2.6"/><path d="M8.6 7l1.5-2.4h3.8L15.4 7"/><circle cx="12" cy="13" r="3.2"/>`,
  chip: `<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3"/>`,
  heart: `<path d="M12 19.4s-7.4-4.5-7.4-9.9A4 4 0 0 1 12 7.3a4 4 0 0 1 7.4 2.2c0 5.4-7.4 9.9-7.4 9.9z"/>`,
  text: `<path d="M3.8 18 8.4 6h1.1L14 18M5.5 14h6.9M15 18l2.9-7.6h.6L21.4 18M15.9 15.6h4.6"/>`,
  layers: `<path d="m12 4 8.5 4.6L12 13.2 3.5 8.6z"/><path d="m3.5 12.4 8.5 4.6 8.5-4.6M3.5 16.2 12 20.8l8.5-4.6"/>`,
  folder: `<path d="M3.6 7.4a1.6 1.6 0 0 1 1.6-1.6h4.2l2 2h7.4a1.6 1.6 0 0 1 1.6 1.6v8.2a1.6 1.6 0 0 1-1.6 1.6H5.2a1.6 1.6 0 0 1-1.6-1.6z"/>`,
  link: `<path d="M10 14a3.6 3.6 0 0 0 5.1 0l3-3A3.6 3.6 0 0 0 13 6l-1 1"/><path d="M14 10a3.6 3.6 0 0 0-5.1 0l-3 3A3.6 3.6 0 0 0 11 18l1-1"/>`,
  refresh: `<path d="M19.4 12a7.4 7.4 0 0 1-12.8 5.1M4.6 12a7.4 7.4 0 0 1 12.8-5.1"/><path d="M17.6 3.6v3.6H14M6.4 20.4v-3.6H10"/>`,
  download: `<path d="M12 4v10.5M7.6 10.4 12 14.8l4.4-4.4M5 19.5h14"/>`,
  info: `<circle cx="12" cy="12" r="8.4"/><path d="M12 11.2v4.6M12 8.1h.01"/>`,
  keyboard: `<rect x="3" y="6.5" width="18" height="11" rx="2.4"/><path d="M6.8 10.2h.01M10.3 10.2h.01M13.7 10.2h.01M17.2 10.2h.01M8.2 14h7.6"/>`,
  chevronL: `<path d="m14.5 6-6 6 6 6"/>`,
  chevronR: `<path d="m9.5 6 6 6-6 6"/>`,
  external: `<path d="M13.5 5.5h5v5M18.5 5.5 11 13"/><path d="M17.5 13.5v4a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 17.5V8.5A1.5 1.5 0 0 1 7 7h4"/>`,
  trash: `<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>`,
  stop: `<rect x="6.6" y="6.6" width="10.8" height="10.8" rx="1.8" fill="currentColor" stroke="none"/>`,
  expand: `<path d="M4.5 9.5v-5h5M14.5 4.5h5v5M19.5 14.5v5h-5M9.5 19.5h-5v-5"/>`,
  dot: `${dot(12, 12, 2.4)}`,
};
/** Inline SVG icon. opts.k names it inside a .ux-swap; opts.on marks the visible one. */
export function icon(name, { k, on } = {}) {
  return `<svg class="ux-icon${on ? " is-on" : ""}"${k ? ` data-k="${k}"` : ""} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ICONS.dot}</svg>`;
}
/** A blurred-crossfade icon stack (keys = icon names); show one with swap(). */
export const swapHtml = (keys, on = keys[0]) => `<span class="ux-swap" aria-hidden="true">${keys.map((k) => icon(k, { k, on: k === on })).join("")}</span>`;
export function swap(el, key) {
  const s = el?.matches?.(".ux-swap") ? el : el?.querySelector?.(".ux-swap");
  if (!s) return;
  for (const c of s.children) c.classList.toggle("is-on", c.dataset.k === key);
}

// ── Feedback ───────────────────────────────────────────────────────────────
/** Pulse to confirm: a ring and a short scale bump. tone: "ok" | "danger" | undefined (accent). */
export function pulse(el, tone) {
  if (!el?.isConnected) return;
  el.classList.remove("ux-pulse", "is-ok", "is-danger");
  void el.offsetWidth;
  el.classList.add("ux-pulse");
  if (tone) el.classList.add(`is-${tone}`);
  const done = (e) => { if (e.target !== el) return; el.classList.remove("ux-pulse", "is-ok", "is-danger"); el.removeEventListener("animationend", done); };
  el.addEventListener("animationend", done);
}

/** Button → progress → result. Returns { start(indeterminate), set(p), done(html), fail(html), reset() }. */
export function progressButton(btn) {
  btn.classList.add("ux-progress");
  let saved = null, timer = 0;
  const api = {
    start(indeterminate = false) {
      clearTimeout(timer);
      if (saved == null) saved = btn.innerHTML;
      btn.classList.remove("is-done");
      btn.classList.add("is-busy");
      btn.classList.toggle("is-indeterminate", indeterminate);
      btn.style.setProperty("--ux-p", "0.06");
      btn.setAttribute("aria-busy", "true");
      return api;
    },
    set(p) { btn.classList.remove("is-indeterminate"); btn.style.setProperty("--ux-p", String(clamp(p, 0, 1))); return api; },
    done(html, { ms = 1500, tone = "ok" } = {}) {
      btn.classList.remove("is-busy", "is-indeterminate");
      btn.classList.add("is-done");
      btn.removeAttribute("aria-busy");
      if (html) btn.innerHTML = html;
      pulse(btn, tone);
      timer = setTimeout(api.reset, ms);
      return api;
    },
    fail(html) { return api.done(html, { tone: "danger", ms: 2200 }); },
    reset() {
      clearTimeout(timer);
      btn.classList.remove("is-busy", "is-indeterminate", "is-done");
      btn.style.removeProperty("--ux-p");
      btn.removeAttribute("aria-busy");
      if (saved != null) btn.innerHTML = saved;
      saved = null;
      return api;
    },
  };
  return api;
}

/** Skeleton placeholder rows (kind "line" for text lines). */
export const skeleton = (rows = 3, kind = "row") => `<div class="ux-skel" aria-hidden="true">${Array.from({ length: rows }, () => `<i${kind === "line" ? ' class="is-line"' : ""}></i>`).join("")}</div>`;
/** Replace a skeleton with content: the new children fade up in a quick stagger. */
export function handoff(el, html) {
  el.innerHTML = html;
  stagger(el.children, { step: 18, max: 160, cls: "ux-handoff" });
}

/** Staggered entrance; total delay is capped so lists never feel slow. */
export function stagger(nodes, { step = 22, max = 240, cls = "ux-stagger-in" } = {}) {
  const list = [...nodes];
  if (!list.length || reduced()) return;
  list.forEach((n) => n.classList.remove(cls));
  void list[0].offsetWidth;
  list.forEach((n, i) => {
    n.style.animationDelay = `${Math.min(max, i * step)}ms`;
    n.classList.add(cls);
    const done = (e) => { if (e.target !== n) return; n.classList.remove(cls); n.style.animationDelay = ""; n.removeEventListener("animationend", done); };
    n.addEventListener("animationend", done);
  });
}

/** Rubber band: resistance that grows past an edge (overshoot in px, dimension in px). */
export const rubberBand = (over, dim, k = 0.55) => (over ? Math.sign(over) * (1 - 1 / ((Math.abs(over) * k) / Math.max(1, dim) + 1)) * dim : 0);

/** Wheel past the top or bottom of a scroll area stretches it a little, then it springs back. */
const rubbers = new WeakSet();
export function rubberScroll(el, { max = 26 } = {}) {
  if (rubbers.has(el)) return;
  rubbers.add(el);
  el.style.overscrollBehavior = "contain";
  let over = 0, timer = 0;
  const release = () => {
    over = 0;
    el.style.transition = "transform 520ms var(--ux-spring)";
    el.style.transform = "";
    setTimeout(() => { if (!over) el.style.transition = ""; }, 540);
  };
  el.addEventListener("wheel", (e) => {
    // a scroll area nested inside this one handles its own ends
    for (let n = e.target; n && n !== el; n = n.parentElement) if (rubbers.has(n) && n.scrollHeight > n.clientHeight + 1) return;
    if (reduced() || Math.abs(e.deltaY) < Math.abs(e.deltaX) || el.scrollHeight <= el.clientHeight + 1) return;
    const atTop = el.scrollTop <= 0, atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    if (!((atTop && e.deltaY < 0) || (atEnd && e.deltaY > 0))) { if (over) release(); return; }
    over -= e.deltaY;
    const y = clamp(rubberBand(over, el.clientHeight * 0.6, 0.35), -max, max);
    el.style.transition = "none";
    el.style.transform = `translateY(${y.toFixed(1)}px)`;
    clearTimeout(timer);
    timer = setTimeout(release, 130);
  }, { passive: true });
}

/** Nudge an element past an edge and let it spring back (e.g. stepping before the first chapter). */
export function edgeNudge(el, dir = 1, px = 10) {
  if (!el || reduced()) return;
  el.animate([{ transform: "none" }, { transform: `translateX(${dir * px}px)` }, { transform: "none" }], { duration: 420, easing: SPRING });
}

/** Expand the same element: reveal target from source's box with a clip-path (shared-element feel). */
export function expandFrom(target, source, { duration = 380 } = {}) {
  if (reduced() || !source?.isConnected || !target?.isConnected) return Promise.resolve();
  const t = target.getBoundingClientRect(), s = source.getBoundingClientRect();
  if (!t.width || !s.width) return Promise.resolve();
  const r = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 14;
  const sr = parseFloat(getComputedStyle(source).borderTopLeftRadius) || 8;
  const top = clamp(s.top - t.top, 0, t.height - 2), bottom = clamp(t.bottom - s.bottom, 0, t.height - top - 2);
  const left = clamp(s.left - t.left, 0, t.width - 2), right = clamp(t.right - s.right, 0, t.width - left - 2);
  const from = `inset(${top}px ${right}px ${bottom}px ${left}px round ${sr}px)`;
  const anim = target.animate([{ clipPath: from, opacity: 0.4 }, { clipPath: `inset(0px 0px 0px 0px round ${r}px)`, opacity: 1 }], { duration, easing: EASE_OUT });
  return anim.finished.catch(() => {});
}
/** The reverse of expandFrom, quicker (exits stay subtle). Resolves when it is safe to hide. */
export function collapseTo(target, source, { duration = 200 } = {}) {
  if (reduced() || !source?.isConnected || !target?.isConnected) return Promise.resolve();
  const t = target.getBoundingClientRect(), s = source.getBoundingClientRect();
  if (!t.width || !s.width) return Promise.resolve();
  const top = clamp(s.top - t.top, 0, t.height - 2), bottom = clamp(t.bottom - s.bottom, 0, t.height - top - 2);
  const left = clamp(s.left - t.left, 0, t.width - 2), right = clamp(t.right - s.right, 0, t.width - left - 2);
  const anim = target.animate([{ clipPath: "inset(0px 0px 0px 0px round 14px)", opacity: 1 }, { clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round 8px)`, opacity: 0 }], { duration, easing: "cubic-bezier(0.55, 0, 1, 0.45)" });
  return anim.finished.catch(() => {});
}

/** A small token flies along an arc from one control to another (where something went). */
export function flyArc(from, to, { html = icon("save"), duration = 780 } = {}) {
  if (!to?.isConnected) return Promise.resolve();
  if (reduced() || !from) { pulse(to); return Promise.resolve(); }
  const a = from instanceof DOMRect ? from : from.getBoundingClientRect(), b = to.getBoundingClientRect();
  if (!b.width) return Promise.resolve();
  const sx = a.left + a.width / 2, sy = a.top + a.height / 2, ex = b.left + b.width / 2, ey = b.top + b.height / 2;
  const cx = (sx + ex) / 2 + (ex - sx) * 0.12, cy = Math.min(sy, ey) - Math.max(70, Math.hypot(ex - sx, ey - sy) * 0.3);
  const p = document.createElement("div");
  p.className = "ux-fly";
  p.innerHTML = html;
  p.setAttribute("aria-hidden", "true");
  p.style.offsetPath = `path("M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}")`;
  document.body.append(p);
  const anim = p.animate([
    { offsetDistance: "0%", transform: "scale(0.5)", opacity: 0 },
    { offsetDistance: "10%", transform: "scale(1.12)", opacity: 1, offset: 0.16 },
    { offsetDistance: "100%", transform: "scale(0.55)", opacity: 0.9 },
  ], { duration, easing: EASE_INOUT, fill: "forwards" });
  return anim.finished.then(() => { p.remove(); pulse(to); }, () => p.remove());
}

// ── Spatial ────────────────────────────────────────────────────────────────
/** Velocity tilt for something being dragged: lean into the motion, settle on release. */
export function velocityTilt(el, { max = 9 } = {}) {
  let lx = 0, ly = 0, lt = 0, vx = 0, vy = 0;
  return {
    move(x, y) {
      const now = performance.now();
      if (lt) { const dt = Math.max(8, now - lt); vx = vx * 0.72 + ((x - lx) / dt) * 0.28; vy = vy * 0.72 + ((y - ly) / dt) * 0.28; }
      lx = x; ly = y; lt = now;
      if (!reduced()) el.style.transform = `perspective(900px) rotateY(${clamp(vx * 16, -max, max).toFixed(2)}deg) rotateX(${clamp(-vy * 11, -max, max).toFixed(2)}deg)`;
    },
    end() { lt = 0; vx = vy = 0; el.style.transform = ""; },
  };
}

/** Pointer tilt with a glint: cards feel like objects in space. */
export function tilt(el, { max = 5 } = {}) {
  if (el.__uxTilt) return;
  el.__uxTilt = true;
  el.classList.add("ux-tilt");
  el.addEventListener("pointermove", (e) => {
    if (reduced() || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    el.classList.add("is-tilting");
    el.style.setProperty("--ux-ry", `${((px - 0.5) * 2 * max).toFixed(2)}deg`);
    el.style.setProperty("--ux-rx", `${((0.5 - py) * 2 * max).toFixed(2)}deg`);
    el.style.setProperty("--ux-mx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--ux-my", `${(py * 100).toFixed(1)}%`);
    el.style.setProperty("--ux-glint", "0.09");
  });
  el.addEventListener("pointerleave", () => {
    el.classList.remove("is-tilting");
    for (const k of ["--ux-rx", "--ux-ry", "--ux-glint"]) el.style.removeProperty(k);
  });
}

const magnets = new Set();
let magRaf = 0, lastPt = null;
function magTick() {
  magRaf = 0;
  if (!lastPt) return;
  for (const el of magnets) {
    if (!el.isConnected) { magnets.delete(el); continue; }
    const m = el.__uxMag;
    const off = () => { if (m.x || m.y) { m.x = m.y = 0; el.style.translate = ""; el.classList.remove("is-near"); } };
    if (reduced() || el.disabled || el.closest("[inert]") || !el.getClientRects().length) { off(); continue; }
    const r = el.getBoundingClientRect();
    const cx = r.left - m.x + r.width / 2, cy = r.top - m.y + r.height / 2;
    const dx = lastPt.x - cx, dy = lastPt.y - cy;
    if (Math.abs(dx) < r.width / 2 + m.reach && Math.abs(dy) < r.height / 2 + m.reach) {
      m.x = clamp(dx * m.pull, -m.max, m.max);
      m.y = clamp(dy * m.pull, -m.max, m.max);
      el.classList.add("is-near");
      el.style.translate = `${m.x.toFixed(1)}px ${m.y.toFixed(1)}px`;
    } else off();
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("pointermove", (e) => {
    lastPt = { x: e.clientX, y: e.clientY };
    if (!magRaf && magnets.size) magRaf = requestAnimationFrame(magTick);
  }, { passive: true });
}
/** Magnetic: the control leans toward a nearby pointer (a bigger target, per Fitts's law). */
export function magnetic(el, { pull = 0.28, reach = 48, max = 6 } = {}) {
  if (el.__uxMag) return;
  el.__uxMag = { x: 0, y: 0, pull, reach, max };
  el.classList.add("ux-magnetic");
  magnets.add(el);
}

// ── Gliding pill ───────────────────────────────────────────────────────────
const glided = new WeakSet();
const placers = new Map();                 // host → place(jump), for reflowGlides()
export function glide(host) {
  if (!host || glided.has(host)) return;
  glided.add(host);
  host.classList.add("ux-glide-host");
  const pill = document.createElement("i");
  pill.className = "ux-glide";
  pill.setAttribute("aria-hidden", "true");
  host.prepend(pill);
  let first = true, lastLeft = null;
  const place = (snap = false) => {
    const items = [...host.children].filter((c) => c !== pill);
    const on = items.filter((c) => c.getAttribute("aria-pressed") === "true" || c.getAttribute("aria-selected") === "true" || c.classList.contains("is-active")).pop();
    if (!on || !on.offsetWidth) { pill.style.opacity = "0"; first = true; return; }
    if (!host.classList.contains("ux-glides")) host.classList.add("ux-glides");
    const left = on.offsetLeft;
    const jump = first || snap || reduced();
    // timing follows distance: short hops are quick, long glides a little slower
    pill.style.setProperty("--ux-glide-t", `${Math.round(Math.min(380, 170 + Math.abs(left - (lastLeft ?? left)) * 0.55))}ms`);
    if (jump) pill.style.transition = "none";
    Object.assign(pill.style, { left: `${left}px`, top: `${on.offsetTop}px`, width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, opacity: "1" });
    if (jump) { void pill.offsetWidth; pill.style.transition = ""; }
    lastLeft = left;
    first = false;
  };
  new MutationObserver(() => place()).observe(host, { subtree: true, attributes: true, attributeFilter: ["aria-pressed", "aria-selected", "class"] });
  // The buttons are watched too: a label that grows after the click (a count that loads late)
  // resizes its button but not the host, and moves the buttons after it.
  const sizes = new ResizeObserver(() => place());
  const watchItems = () => { for (const c of host.children) if (c !== pill) sizes.observe(c, { box: "border-box" }); };
  sizes.observe(host);
  watchItems();
  new MutationObserver((recs) => {
    for (const r of recs) for (const n of r.removedNodes) if (n.nodeType === 1) sizes.unobserve(n);
    watchItems();
  }).observe(host, { childList: true });
  requestAnimationFrame(() => place());
  placers.set(host, place);
}
/** Snap the pills under root to their buttons after a layout change that resizes nothing
 *  (switching to a right-to-left language mirrors the buttons inside a same-size group). */
export function reflowGlides(root = document) {
  for (const [host, place] of placers) {
    if (!host.isConnected) continue;
    if (root === document || root.contains(host)) place(true);
  }
}

// ── Origin-aware pop-in ────────────────────────────────────────────────────
let lastTrigger = null;
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (e) => { lastTrigger = e.target?.closest?.("button, [role='button'], a, summary") || null; }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") lastTrigger = document.activeElement; }, true);
}
/** Scale in from the control that opened it (transform-origin at the trigger). */
export function popIn(el, trigger = lastTrigger) {
  if (reduced() || !el?.isConnected) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  let ox = r.width / 2, oy = 0;
  if (trigger && !el.contains(trigger) && trigger.isConnected) {
    const t = trigger.getBoundingClientRect();
    ox = clamp(t.left + t.width / 2 - r.left, 0, r.width);
    oy = clamp(t.top + t.height / 2 - r.top, 0, r.height);
  }
  const origin = `${ox.toFixed(0)}px ${oy.toFixed(0)}px`;
  el.animate([{ opacity: 0, transform: "scale(0.94)", transformOrigin: origin }, { opacity: 1, transform: "scale(1)", transformOrigin: origin }], { duration: 280, easing: SPRING });
}
const watched = new WeakSet();
export function watchPop(el) {
  if (watched.has(el)) return;
  watched.add(el);
  const shown = () => !el.hidden && el.getClientRects().length > 0;
  let was = shown();
  new MutationObserver(() => {
    const now = shown();
    if (now && !was) popIn(el);
    was = now;
  }).observe(el, { attributes: true, attributeFilter: ["hidden", "class"] });
}

// ── Push-over drawers ──────────────────────────────────────────────────────
const drawers = new Set();
export function pushDrawer(el) {
  if (drawers.has(el)) return;
  drawers.add(el);
  const sync = () => document.body.classList.toggle("ux-drawer-open", [...drawers].some((d) => d.classList.contains("is-open")));
  new MutationObserver(sync).observe(el, { attributes: true, attributeFilter: ["class"] });
}

// ── Hold to confirm (delegated, so re-rendered buttons work too) ───────────
const HOLD_MS = 900;
let hold = null;
function holdStart(el) {
  if (hold?.el === el) return;
  holdCancel();
  const ms = Number(el.dataset.uxHold) || HOLD_MS;
  const p0 = parseFloat(el.style.getPropertyValue("--ux-p")) || 0;
  const t0 = performance.now();
  el.classList.add("is-holding");
  el.removeAttribute("data-ux-hint");
  hold = { el, raf: 0 };
  const tick = (now) => {
    if (hold?.el !== el) return;
    const p = Math.min(1, p0 + (now - t0) / ms);
    el.style.setProperty("--ux-p", p.toFixed(3));
    if (p >= 1) {
      hold = null;
      el.classList.remove("is-holding");
      pulse(el, "danger");
      el.dataset.uxConfirmed = "1";
      el.click();
      setTimeout(() => { el.style.removeProperty("--ux-p"); }, 360);
      return;
    }
    hold.raf = requestAnimationFrame(tick);
  };
  hold.raf = requestAnimationFrame(tick);
}
function holdCancel() {
  if (!hold) return;
  const { el, raf } = hold;
  hold = null;
  cancelAnimationFrame(raf);
  el.classList.remove("is-holding");
  const p = parseFloat(el.style.getPropertyValue("--ux-p")) || 0;
  if (!p) return;
  // spring back quickly (the fill rubber-bands to empty)
  const t0 = performance.now();
  const back = (now) => {
    if (hold?.el === el) return;
    const k = Math.min(1, (now - t0) / 220);
    el.style.setProperty("--ux-p", (p * (1 - k) ** 2).toFixed(3));
    if (k < 1) requestAnimationFrame(back); else el.style.removeProperty("--ux-p");
  };
  requestAnimationFrame(back);
}
function holdHint(el) {
  el.dataset.uxHint = el.dataset.uxHoldHint || "Hold to confirm";
  clearTimeout(el.__uxHintTimer);
  el.__uxHintTimer = setTimeout(() => el.removeAttribute("data-ux-hint"), 1600);
}
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (e) => {
    const el = e.target?.closest?.("[data-ux-hold]");
    if (el && e.button === 0 && !el.disabled) holdStart(el);
  }, true);
  for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, holdCancel, true);
  document.addEventListener("pointerout", (e) => { if (hold && hold.el.contains(e.target) && !hold.el.contains(e.relatedTarget)) holdCancel(); }, true);
  document.addEventListener("keydown", (e) => {
    const el = e.target;
    if (e.repeat || !el?.matches?.("[data-ux-hold]")) return;
    if (e.key === "Enter") { e.preventDefault(); holdStart(el); }
    // Space may belong to the app (play/pause what is in front): hold only if no later listener
    // took the key. A listener added now runs at the end of this same dispatch, on window.
    else if (e.key === " ") window.addEventListener("keydown", (ev) => { if (ev === e && !e.defaultPrevented) { e.preventDefault(); holdStart(el); } }, { once: true });
  }, true);
  document.addEventListener("keyup", (e) => { if ((e.key === "Enter" || e.key === " ") && hold) holdCancel(); }, true);
  document.addEventListener("click", (e) => {
    const el = e.target?.closest?.("[data-ux-hold]");
    if (!el) return;
    if (el.dataset.uxConfirmed) { delete el.dataset.uxConfirmed; return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!hold) holdHint(el);
  }, true);
}

// ── Tab bar: sticky, scroll-spy, shrinks on scroll, grows into a menu, swipe ──
/**
 * @param {{ scroller: Element, items: { id: string, label: string, icon: string, el: Element, desc?: string }[], moreLabel?: string }} opts
 */
export function createTabbar({ scroller, items, moreLabel = "All sections" }) {
  const bar = document.createElement("nav");
  bar.className = "ux-tabbar";
  bar.setAttribute("aria-label", "Sections");
  bar.innerHTML = `<div class="ux-tabbar-row"><div class="ux-tabs ux-fade-edges-x" role="tablist">${items.map((it) => `<button type="button" class="ux-tab" role="tab" aria-selected="false" data-tab="${it.id}" title="${it.label}">${icon(it.icon)}<span>${it.label}</span></button>`).join("")}</div>
    <button type="button" class="studio-icon-btn ux-tab-more" aria-expanded="false" aria-label="${moreLabel}" title="${moreLabel}">${swapHtml(["grid", "close"], "grid")}</button></div>
    <div class="ux-tabmenu" role="menu" aria-label="${moreLabel}">${items.map((it) => `<button type="button" role="menuitem" data-tab="${it.id}" tabindex="-1">${icon(it.icon)}<span>${it.label}${it.desc ? `<small>${it.desc}</small>` : ""}</span></button>`).join("")}</div>`;
  scroller.prepend(bar);
  const tabs = bar.querySelector(".ux-tabs");
  glide(tabs);
  const more = bar.querySelector(".ux-tab-more");
  let active = null, lock = 0;
  const topOf = (el) => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  function setActive(id, bump = true) {
    if (id === active) return;
    active = id;
    tabs.querySelectorAll(".ux-tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === id)));
    const t = tabs.querySelector(`[data-tab="${id}"]`);
    if (!t) return;
    if (bump && !reduced()) { const ic = t.querySelector(".ux-icon"); ic.classList.remove("is-bump"); void ic.offsetWidth; ic.classList.add("is-bump"); }
    const tr = t.getBoundingClientRect(), hr = tabs.getBoundingClientRect();
    if (tr.left < hr.left + 12 || tr.right > hr.right - 12) tabs.scrollTo({ left: t.offsetLeft - tabs.clientWidth / 2 + t.offsetWidth / 2, behavior: reduced() ? "auto" : "smooth" });
  }
  function menu(open) {
    bar.classList.toggle("is-menu", open);
    more.setAttribute("aria-expanded", String(open));
    swap(more, open ? "close" : "grid");
    bar.querySelectorAll(".ux-tabmenu button").forEach((b) => { b.tabIndex = open ? 0 : -1; });
    if (open) stagger(bar.querySelectorAll(".ux-tabmenu button"), { step: 24, max: 200 });
  }
  function go(id) {
    const it = items.find((i) => i.id === id);
    if (!it) return;
    setActive(id);
    menu(false);
    lock = performance.now() + 800;
    scroller.scrollTo({ top: Math.max(0, topOf(it.el) - bar.offsetHeight - 6), behavior: reduced() ? "auto" : "smooth" });
  }
  function step(d) {
    const i = items.findIndex((it) => it.id === active);
    const j = i + d;
    if (j >= items.length) return menu(true);          // swiping on past the last section grows into the menu
    if (j < 0) return edgeNudge(tabs, 1, 8);
    go(items[j].id);
  }
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) return go(b.dataset.tab);
    if (e.target.closest(".ux-tab-more")) menu(!bar.classList.contains("is-menu"));
  });
  scroller.addEventListener("scroll", () => {
    const y = scroller.scrollTop;
    const compact = bar.classList.contains("is-compact") ? y > 12 : y > 32;
    bar.classList.toggle("is-compact", compact);
    if (performance.now() < lock) return;
    let cur = items[0].id;
    for (const it of items) if (topOf(it.el) - bar.offsetHeight - 48 <= y) cur = it.id;
    if (y + scroller.clientHeight >= scroller.scrollHeight - 2) cur = items[items.length - 1].id;
    setActive(cur, false);
  }, { passive: true });
  // sideways swipe: trackpad (horizontal wheel) or a touch/pen drag
  let wx = 0, wt = 0;
  scroller.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.3 || e.target.closest?.(".ux-tabs")) return;
    const now = performance.now();
    if (now < wt) return;
    if (now - wt > 420) wx = 0;
    wx += e.deltaX;
    if (Math.abs(wx) > 130) { step(Math.sign(wx)); wx = 0; wt = now + 480; } else wt = now;
  }, { passive: true });
  let sx = null;
  scroller.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || e.target.closest("input, select, textarea, button, [role='slider']")) return;
    sx = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  scroller.addEventListener("pointerup", (e) => {
    if (!sx || e.pointerId !== sx.id) return;
    const dx = e.clientX - sx.x, dy = e.clientY - sx.y;
    sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) step(dx < 0 ? 1 : -1);
  });
  setActive(items[0].id, false);
  return { element: bar, go, step, menu, get active() { return active; } };
}

// ── Frequency of use (frecency: counts that halve every week) ──────────────
const FKEY = "antariksha.studio.frecency", HALF = 7 * 864e5;
const fread = () => { try { return JSON.parse(localStorage.getItem(FKEY) || "{}"); } catch { return {}; } };
const fscore = (e, now = Date.now()) => (e ? e.n * 0.5 ** ((now - e.t) / HALF) : 0);
export const frecency = {
  bump(ns, key) {
    const db = fread(), id = `${ns}|${key}`, now = Date.now();
    db[id] = { n: fscore(db[id], now) + 1, t: now };
    const keys = Object.keys(db);
    if (keys.length > 300) keys.sort((a, b) => fscore(db[a], now) - fscore(db[b], now)).slice(0, keys.length - 300).forEach((k) => delete db[k]);
    try { localStorage.setItem(FKEY, JSON.stringify(db)); } catch { /* private mode */ }
  },
  score: (ns, key) => fscore(fread()[`${ns}|${key}`]),
  /** The n most-used keys of a namespace (score ≥ min). */
  top(ns, n = 5, min = 0.6) {
    const db = fread(), now = Date.now(), pre = `${ns}|`;
    return Object.entries(db).filter(([k]) => k.startsWith(pre)).map(([k, e]) => [k.slice(pre.length), fscore(e, now)])
      .filter(([, s]) => s >= min).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  },
};

// ── Boot ───────────────────────────────────────────────────────────────────
/** Apply the automatic behaviours inside root (idempotent). */
export function enhance(root = document) {
  const q = (sel) => (root.matches?.(sel) ? [root] : []).concat([...(root.querySelectorAll?.(sel) || [])]);
  q(".studio-seg, .mode-tabs, .studio-tabs, [data-ux-glide]").forEach(glide);
  q("[data-ux~='magnetic']").forEach((el) => magnetic(el));
  q("[data-ux~='tilt']").forEach((el) => tilt(el));
  q(".studio-menu, .studio-cosmos-pop, .studio-model-pop, [data-ux-pop]").forEach(watchPop);
  q(".studio-sheet, .studio-media").forEach(pushDrawer);
  q(".studio-sheet-body, .studio-cosmos-eras, .studio-media-body, [data-ux-rubber]").forEach((el) => rubberScroll(el));
}
let started = false;
export function initUx() {
  if (started) return;
  started = true;
  enhance(document);
  // panels appended later (modules build lazily) get the same treatment
  new MutationObserver((recs) => { for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1) enhance(n); }).observe(document.body, { childList: true });
}
