// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Transport: one play/pause for whatever is in front
// (claude edition)
//
// Modules register a transport; Space (and the palette) toggles the one that
// owns the open overlay, otherwise the highest-priority active one:
//   overlay owners (Cosmic history, Moon explorer, Media panel)
//   → journey (50) → light sphere (40) → media screen (30) → atlas time-lapse (0)
//
// Two clocks (2026-12-19): "time" is the transport above; "3D motion" is the
// ambient movement of a scene (drift, auto-rotation, twinkle), one shared freeze
// that views subscribe to. Space: a single press acts at once; a second press
// within DOUBLE_PRESS_MS makes it a double press (see createSpaceGesture).
// ═══════════════════════════════════════════════════════════════════════════

const entries = new Map();

/** Two presses closer than this are a double press (fast enough to feel deliberate, slow enough for most hands). */
export const DOUBLE_PRESS_MS = 320;

const motionSubs = new Set();
/** The shared 3D-motion freeze. Views subscribe and stop their own ambient movement while frozen. */
export const motion = {
  frozen: false,
  set(value, source = "api") {
    const v = !!value;
    if (v === motion.frozen) return;
    motion.frozen = v;
    for (const fn of [...motionSubs]) {
      try { fn(v, source); } catch (err) { console.warn("[motion]", err); }
    }
  },
  toggle(source) { motion.set(!motion.frozen, source); },
  /** fn(frozen, source); returns an unsubscribe function. */
  subscribe(fn) { motionSubs.add(fn); return () => motionSubs.delete(fn); },
};

/**
 * @param {string} id
 * @param {{ toggle: () => void, playing?: () => boolean, active?: () => boolean,
 *           owners?: Element[], priority?: number, label?: string, motion?: boolean | (() => boolean) }} spec
 *   owners   overlays this transport belongs to (it wins while one of them is open)
 *   active   for non-overlay transports: whether it can take Space right now
 *   motion   true when the view also has 3D motion that the freeze stops (atlas, cosmic history);
 *            a function when that depends on the moment (the atlas, where in some workspaces
 *            the "time" control already is the scene motion)
 */
export function registerTransport(id, spec) {
  entries.set(id, { id, priority: 0, owners: [], ...spec });
  return () => entries.delete(id);
}

/** The transport Space should drive, given the top-most open overlay (or null). */
export function activeTransport(topOverlay) {
  const list = [...entries.values()];
  if (topOverlay) return list.find((t) => t.owners.includes(topOverlay)) || null;
  return list
    .filter((t) => !t.owners.length || t.active)
    .filter((t) => (t.active ? t.active() : true))
    .sort((a, b) => b.priority - a.priority)[0] || null;
}

/**
 * Space as a gesture over the two clocks. The first press acts immediately (no waiting
 * to see whether a second comes); a second press within DOUBLE_PRESS_MS is judged
 * against the state before the first one:
 *   double  anything was running  → stop time and 3D motion together
 *           both were stopped     → start both together
 *   single  3D motion is frozen   → unfreeze 3D motion first
 *           otherwise             → play / pause time
 * So after a double-press stop, single presses bring things back one at a time:
 * the 3D motion first, then time.
 * @param {{ resolve: () => object|null, feedback?: (info: object) => void }} opts
 *   resolve   returns the transport in front (as registered) or null
 *   feedback  called after each press with { kind, time, frozen, motionApplies, label }
 *             kind: "time" | "motion" | "freeze" | "resume"
 * @returns {(now?: number) => object|null} press handler; returns the feedback info, or null if nothing could act
 */
export function createSpaceGesture({ resolve, feedback = () => {} }) {
  let pending = null;
  const timeOf = (t) => (t?.playing ? !!t.playing() : null);
  const setTime = (t, on) => { if (t && timeOf(t) !== on) t.toggle(); };
  return function press(now = performance.now()) {
    const t = resolve();
    const applies = (typeof t?.motion === "function" ? !!t.motion() : !!t?.motion) || !t;
    if (!t && !motion.frozen) return null;
    let kind;
    if (pending && now - pending.at <= DOUBLE_PRESS_MS && pending.t === t) {
      const { before } = pending;
      pending = null;
      const running = before.time === true || (applies && !before.frozen);
      if (running) { setTime(t, false); motion.set(true, "space"); kind = "freeze"; }
      else { setTime(t, true); motion.set(false, "space"); kind = "resume"; }
    } else {
      pending = { at: now, t, before: { time: timeOf(t), frozen: motion.frozen } };
      if (motion.frozen && applies) { motion.set(false, "space"); kind = "motion"; }
      else {
        if (motion.frozen) motion.set(false, "space");   // this view has no 3D motion: just let it go
        t?.toggle();
        kind = "time";
      }
    }
    const info = { kind, time: timeOf(t), frozen: motion.frozen, motionApplies: applies, label: t?.label || "" };
    feedback(info);
    return info;
  };
}

/** Toggle the active transport; returns { id, label, playing } or null if nothing took it. */
export function togglePlayback(topOverlay) {
  const t = activeTransport(topOverlay);
  if (!t) return null;
  t.toggle();
  return { id: t.id, label: t.label || t.id, playing: t.playing ? !!t.playing() : undefined };
}

const TEXT_INPUTS = /^(text|search|email|url|tel|password|number|date|datetime-local|month|week|time|checkbox|radio|file)$/i;
const NATIVE_ROLES = new Set(["textbox", "combobox", "searchbox", "listbox", "option", "switch", "checkbox", "radio", "menuitem", "menuitemcheckbox", "menuitemradio"]);

/**
 * True when Space has its own meaning for the focused element (typing, ticking a box or
 * switch, choosing a menu item, opening a select): those keep the native behaviour.
 * Plain buttons and sliders do not — Space plays/pauses there, like a media player
 * (Enter still activates buttons).
 */
export function spaceIsNative(target) {
  const el = target instanceof Element ? target : null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  // a form-like surface (e.g. the Cosmic History settings sheet) keeps Space for its own controls
  if (el.closest("[data-space-native]")) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") return TEXT_INPUTS.test(el.type || "text");
  return NATIVE_ROLES.has(el.getAttribute("role"));
}
