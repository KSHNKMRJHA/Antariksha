/** Test version only: notes what the pointer does in the Studio, so that a fault in full screen can be seen. No keys, no text. */
(() => {
  const t0 = performance.now(), T = () => Math.round(performance.now() - t0);
  let lines = [], frames = 0, longest = 0, last = performance.now(), moves = 0, at = null, sum = [0, 0];
  const name = (n) => !n ? "-" : n === window ? "window" : n === document ? "document" : `${n.tagName || "?"}#${n.id || ""}.${String(n.className?.baseVal ?? n.className ?? "").trim().split(/\s+/).slice(0, 2).join(".")}${n.dataset?.id ? "=" + n.dataset.id : ""}`.toLowerCase().slice(0, 60);
  const say = (...a) => { if (lines.length < 4000) lines.push(a.join(" ")); };
  const room = () => `in ${innerWidth}x${innerHeight} out ${outerWidth}x${outerHeight} at ${screenX},${screenY} screen ${screen.width}x${screen.height} dpr ${devicePixelRatio} view ${visualViewport.scale.toFixed(2)},${visualViewport.offsetLeft},${visualViewport.offsetTop} focus ${document.hasFocus()} ${document.visibilityState}`;
  for (const type of ["pointerdown", "pointerup", "pointercancel", "gotpointercapture", "lostpointercapture", "pointerleave", "click", "dblclick", "contextmenu", "blur", "focus", "resize", "visibilitychange", "touchstart"])
    addEventListener(type, (e) => { if (type === "pointerleave" && e.target !== document) return; say(T(), type, e.pointerType ?? "", "b" + (e.buttons ?? ""), `${Math.round(e.clientX ?? -1)},${Math.round(e.clientY ?? -1)}`, name(e.target), e.isTrusted ? "" : "ours"); if (type === "resize") say(T(), room()); }, { capture: true, passive: true });
  addEventListener("wheel", (e) => say(T(), "wheel", Math.round(e.deltaX), Math.round(e.deltaY), e.ctrlKey ? "ctrl" : ""), { capture: true, passive: true });
  addEventListener("pointermove", (e) => { if (!e.isTrusted) return; moves++; sum[0] += e.movementX; sum[1] += e.movementY; at = { x: e.clientX, y: e.clientY, sx: e.screenX, sy: e.screenY, b: e.buttons, k: e.pointerType, n: e.target, late: Math.round(performance.now() - e.timeStamp) }; }, { capture: true, passive: true });
  const tick = (now) => { frames++; longest = Math.max(longest, now - last); last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  let was = "";
  setInterval(() => {
    const s = window.__antariksha?.scene?.studio?.(), c = s?.controls, q = s?.camera?.quaternion, p = s?.camera?.position;
    const view = c ? `az ${(c.getAzimuthalAngle() * 57.2958).toFixed(2)} pol ${(c.getPolarAngle() * 57.2958).toFixed(2)} far ${p.distanceTo(c.target).toPrecision(4)} state ${c.state} auto ${c.autoRotate}` : "-";
    const cv = document.querySelector(".three-canvas"), under = at && document.elementFromPoint(at.x, at.y), hover = [...document.querySelectorAll(":hover")].at(-1);
    const line = `m${moves} ${at ? `${Math.round(at.x)},${Math.round(at.y)} s ${Math.round(at.sx)},${Math.round(at.sy)} d ${Math.round(sum[0])},${Math.round(sum[1])} b${at.b} ${at.k} late ${at.late}` : "-"} on ${name(under)} hover ${name(hover)} cur ${cv?.style.cursor || "-"} ${under ? getComputedStyle(under).cursor : ""} held ${cv ? [1, 2, 3].filter((i) => cv.hasPointerCapture(i)) : ""} ${view} f${frames} max ${Math.round(longest)} sel ${document.querySelector(".world-label.is-selected")?.dataset.id ?? "-"} ${document.documentElement.className}`;
    if (moves || view !== was) say(T(), line);
    was = view; moves = frames = longest = 0; sum = [0, 0];
  }, 100);
  setInterval(() => { if (!lines.length) return; const text = lines.join("\n"); lines = []; fetch("/api/studio/pointer-notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, at: T() }) }).catch(() => {}); }, 1000);
  say("start", new Date().toISOString(), room());
})();
