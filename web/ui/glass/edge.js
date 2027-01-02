/**
 * A drag goes on at the edge of the screen.
 *
 * In full screen the pointer can't leave the picture: it stops at the edge, and the view stopped with it, as if the
 * mouse was stuck. While the button is held there, the drag now goes on in that direction at a steady speed, until the
 * pointer comes back from the edge or the button is let go. In a normal window nothing changes, because there the
 * pointer may leave the window.
 */
const SPEED = 0.35;   // widths of the screen per second

/** Full screen by F11, by the way the Studio was started or by its own button: the page only sees that it is so. */
export const wholeScreen = () => Boolean(document.fullscreenElement) || matchMedia("(display-mode: fullscreen)").matches || (innerWidth >= screen.width - 1 && innerHeight >= screen.height - 1);

/** Full screen on or off. What was not asked for by the page can only be ended by its window, so that is told. */
export async function toggleFull() {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (!wholeScreen()) return document.documentElement.requestFullscreen();
  if (window.__leaveFull) return window.__leaveFull();
  const r = await fetch("/api/studio/leave-full", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  if (!r.ok || !(await r.json()).ok) throw new Error("Press F11 to leave full screen");
}

export function goOnAtEdge(canvas, signal) {
  let drag = null, frame = 0;
  const way = (at, size) => (at <= 1 ? -1 : at >= size - 2 ? 1 : 0);
  const send = (e) => canvas.dispatchEvent(new PointerEvent("pointermove", {
    pointerId: drag.id, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true, button: -1, buttons: drag.buttons,
    clientX: drag.x + drag.ox, clientY: drag.y + drag.oy, screenX: e?.screenX ?? drag.x, screenY: e?.screenY ?? drag.y,
    ctrlKey: drag.ctrl, shiftKey: drag.shift, metaKey: drag.meta, altKey: drag.alt,
  }));
  const end = () => { cancelAnimationFrame(frame); frame = 0; drag = null; };
  let last = 0;
  function push(now) {
    frame = 0;
    if (!drag || !wholeScreen()) return;
    const x = way(drag.x, innerWidth), y = way(drag.y, innerHeight);
    if (!x && !y) return;
    const step = innerWidth * SPEED * Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
    drag.ox += x * step; drag.oy += y * step;
    send();
    if (drag) frame = requestAnimationFrame(push);
  }
  const on = (type, f) => addEventListener(type, f, { capture: true, signal });
  on("pointerdown", (e) => {
    if (e.target === canvas && e.pointerType === "mouse") drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: 0, oy: 0, from: [e.clientX, e.clientY] };
  });
  on("pointermove", (e) => {
    if (!drag || !e.isTrusted || e.pointerId !== drag.id) return;
    if (!e.buttons) return end();
    Object.assign(drag, { x: e.clientX, y: e.clientY, buttons: e.buttons, ctrl: e.ctrlKey, shift: e.shiftKey, meta: e.metaKey, alt: e.altKey });
    if (drag.ox || drag.oy) { e.stopImmediatePropagation(); send(e); }   // the drag goes on from where it is, without a jump back
    if (!frame && Math.hypot(drag.x - drag.from[0], drag.y - drag.from[1]) > 6 && (way(drag.x, innerWidth) || way(drag.y, innerHeight)) && wholeScreen()) {
      last = performance.now(); frame = requestAnimationFrame(push);
    }
  });
  on("pointerup", end); on("pointercancel", end); on("blur", (e) => { if (e.target === window) end(); });
}
