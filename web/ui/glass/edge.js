/**
 * A drag goes on at the edge of the screen.
 *
 * In full screen the pointer can't leave the picture: it stops at the edge, and the view stopped with it, as if the
 * mouse was stuck. A drag that began at the edge did nothing at all. So the Studio's engine lets the pointer go on from the
 * other side while the view is held (carry in engine/taskbar.py), and here that jump is taken out of the movement: the view
 * turns on with the finger, as far as one likes, and the pointer is not shown meanwhile. Where the engine can't do that, the drag goes on at the edge at a steady
 * speed until the pointer comes back. In a normal window nothing changes, because there the pointer may leave the window.
 */
const SPEED = 0.35;   // widths of the screen per second

/** Full screen by F11, by the way the Studio was started or by its own button: the page only sees that it is so. */
export const wholeScreen = () => Boolean(document.fullscreenElement) || matchMedia("(display-mode: fullscreen)").matches || (innerWidth >= screen.width - 1 && innerHeight >= screen.height - 1);

/**
 * Full screen on or off. The Studio's window covers the screen by itself. The browser's own full screen is only the way out
 * where that is not possible: it brings a note about Esc with it, and Esc ends it.
 */
export async function toggleFull() {
  if (document.fullscreenElement) return document.exitFullscreen();
  const on = !wholeScreen();
  if (window.__full) return window.__full(on);
  const r = await fetch("/api/studio/full", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on }) }).then((a) => a.json(), () => ({}));
  if (r.ok) return;
  if (!on) throw new Error("Press F11 to leave full screen");
  return document.documentElement.requestFullscreen();
}

/** One box over the whole window, and back. It lies above everything else without the browser's full screen. */
let big = null;
export function fillWith(n) {
  if (big) { const b = big; big = null; if (b.matches(":popover-open")) b.hidePopover(); b.removeAttribute("popover"); b.classList.remove("fills"); if (b === n || !n) return true; }
  if (!n) return false;
  n.setAttribute("popover", "manual"); n.classList.add("fills"); n.showPopover(); big = n;
  return true;
}
addEventListener("keydown", (e) => { if (e.key === "Escape" && big) { if (big.isConnected) { e.preventDefault(); e.stopImmediatePropagation(); } fillWith(null); } }, true);

export function goOnAtEdge(canvas, signal) {
  let drag = null, frame = 0;
  const way = (at, size) => (at <= 3 ? -1 : at >= size - 4 ? 1 : 0);      // the page reaches two dots past the screen (OVER in engine/taskbar.py)
  const send = (e) => canvas.dispatchEvent(new PointerEvent("pointermove", {
    pointerId: drag.id, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true, button: -1, buttons: drag.buttons,
    clientX: drag.x + drag.ox, clientY: drag.y + drag.oy, screenX: e?.screenX ?? drag.x, screenY: e?.screenY ?? drag.y,
    ctrlKey: drag.ctrl, shiftKey: drag.shift, metaKey: drag.meta, altKey: drag.alt,
  }));
  const end = () => { cancelAnimationFrame(frame); frame = 0; drag = null; document.documentElement.classList.remove("drag-on"); };
  /** The button went up where the page did not see it: without this the view sticks to the pointer, and names and planets get nothing. */
  const letGo = () => { const held = drag; end(); if (held) canvas.dispatchEvent(new PointerEvent("pointercancel", { pointerId: held.id, pointerType: "mouse", isPrimary: true, bubbles: true })); };
  let last = 0;
  function push(now) {
    frame = 0;
    if (!drag || drag.carried || !wholeScreen()) return;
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
    else return;
    const mine = drag;
    if (wholeScreen()) {
      mine.carried = true;
      fetch("/api/studio/drag", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ x: e.clientX / innerWidth, y: e.clientY / innerHeight }) }).then((r) => r.json()).then((r) => { mine.carried = r.ok === true; }).catch(() => { mine.carried = false; });
    }
  });
  on("pointermove", (e) => {
    if (!drag || !e.isTrusted || e.pointerId !== drag.id) return;
    if (!e.buttons) return letGo();
    if (drag.carried) for (let a = drag, all = e.getCoalescedEvents?.() ?? [], i = 0; i <= all.length; i++) {
      const b = all[i] ?? e, x = b.clientX - (a.clientX ?? a.x), y = b.clientY - (a.clientY ?? a.y); a = b;
      if (Math.abs(x) > innerWidth * 0.6) drag.ox -= x;
      if (Math.abs(y) > innerHeight * 0.6) drag.oy -= y;
    }
    Object.assign(drag, { x: e.clientX, y: e.clientY, buttons: e.buttons, ctrl: e.ctrlKey, shift: e.shiftKey, meta: e.metaKey, alt: e.altKey });
    if (drag.ox || drag.oy) document.documentElement.classList.add("drag-on");      // the pointer jumps: it is not shown until it is let go
    if (drag.ox || drag.oy) { e.stopImmediatePropagation(); send(e); }   // the drag goes on from where it is, without a jump back
    if (!frame && !drag.carried && Math.hypot(drag.x - drag.from[0], drag.y - drag.from[1]) > 6 && (way(drag.x, innerWidth) || way(drag.y, innerHeight)) && wholeScreen()) {
      last = performance.now(); frame = requestAnimationFrame(push);
    }
  });
  on("pointerup", end); on("pointercancel", end); on("blur", (e) => { if (e.target === window) letGo(); }); on("resize", letGo);
}
