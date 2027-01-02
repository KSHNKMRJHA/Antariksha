/** The Studio over the whole screen, boxes over the whole window, and a view that lets go when the button is up. */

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

/**
 * The button went up where the page did not see it (in another window, while the window changed its size): without this the
 * view sticks to the pointer, and names and planets get nothing. The pointer itself is never moved, in full screen neither.
 */
export function letGoWhenUp(canvas, signal) {
  let held = null;
  const on = (type, f) => addEventListener(type, f, { capture: true, signal });
  const end = () => { held = null; };
  const letGo = () => { const id = held; held = null; if (id !== null) canvas.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, pointerType: "mouse", isPrimary: true, bubbles: true })); };
  on("pointerdown", (e) => { if (e.target === canvas && e.pointerType === "mouse") held = e.pointerId; });
  on("pointermove", (e) => { if (e.isTrusted && e.pointerId === held && !e.buttons) letGo(); });
  on("pointerup", end); on("pointercancel", end); on("blur", (e) => { if (e.target === window) letGo(); }); on("resize", letGo);
}
