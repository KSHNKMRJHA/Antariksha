/**
 * The Studio is a program, not a web page.
 *
 * Its window is drawn by Edge (or Chrome), and that brings keys, menus and bubbles of its own: Esc leaves full screen, F5
 * loads the page anew, Ctrl F opens a search bar, the right button a list with "Save as" and "Print". In the Studio's window
 * they are all off here. What the Studio itself does with a key is untouched: its own code still gets every one of them.
 * In a normal browser tab nothing is changed, because there the tab belongs to the browser.
 */
(() => {
  const tab = matchMedia("(display-mode: browser)");
  const program = () => !tab.matches || Boolean(window.chrome?.webview) || window.__program === true;
  const on = (type, f, more) => addEventListener(type, (e) => { if (program()) f(e); }, { capture: true, ...more });
  const field = (n) => n?.closest?.("input:not([type=range],[type=checkbox],[type=radio],[type=button]),textarea,[contenteditable]");

  // ── keys ──
  const WRITE = new Set(["a", "c", "v", "x", "y", "z", "insert", "delete", "backspace", "home", "end", "arrowleft", "arrowright", "arrowup", "arrowdown", "enter", "tab"]);
  const BROWSER = /^(F([13567]|1[0-2])|BrowserBack|BrowserForward|BrowserRefresh|BrowserSearch|BrowserHome|BrowserFavorites|BrowserStop|LaunchMail)$/;
  const zoomed = () => Math.abs(outerWidth / innerWidth - 1) > 0.07;
  on("keydown", (e) => {
    const k = e.key, l = k.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (k === "F11") { e.preventDefault(); if (!e.repeat) document.getElementById("fullscreenButton")?.click(); return; }
    if (k === "Escape") { if (document.readyState !== "complete") e.preventDefault(); return; }      // it would stop the start halfway
    if (BROWSER.test(k) || k === "Alt") return e.preventDefault();
    if (ctrl && e.altKey) return;                                       // AltGr writes letters
    if (ctrl && !WRITE.has(l) && !(k === "0" && zoomed())) return e.preventDefault();      // Ctrl 0 brings a size from before back to normal
    if (ctrl && l === "tab") return e.preventDefault();
    if (e.altKey && k !== "F4" && k !== " " && k !== "Tab") e.preventDefault();
  });
  on("keyup", (e) => { if (e.key === "Alt") e.preventDefault(); });      // alone it gives the keyboard to the window's menu
  on("wheel", (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });      // the whole page bigger or smaller
  for (const type of ["mousedown", "mouseup", "auxclick"]) on(type, (e) => { if (e.button > 2 || (e.button === 1 && (type !== "mouseup"))) e.preventDefault(); });   // back, forward, rolling circle

  // ── menus, ghosts, suggestions ──
  on("contextmenu", (e) => e.preventDefault());
  on("dragstart", (e) => { if (!e.target.closest?.("[draggable=true]")) e.preventDefault(); });
  for (const type of ["dragover", "drop"]) addEventListener(type, (e) => { if (program() && !e.defaultPrevented && !field(e.target)) { e.preventDefault(); if (e.dataTransfer && type === "dragover") e.dataTransfer.dropEffect = "none"; } });   // a dropped file would replace the Studio
  on("focusin", (e) => { const f = field(e.target); if (!f || f.dataset.plain) return; f.dataset.plain = "1"; if (!f.autocomplete) f.autocomplete = "off"; f.spellcheck = false; });

  // ── links: no address in the corner, and they open in the person's own browser ──
  const bare = (a) => {
    if (!a || a.dataset.to || !a.hasAttribute("href")) return;
    a.dataset.to = a.getAttribute("href"); if (!a.hasAttribute("tabindex")) { a.tabIndex = 0; a.dataset.tab = ""; }
    a.setAttribute("role", "link"); a.style.cursor = "pointer"; a.removeAttribute("href");
  };
  const whole = (a) => {
    if (!a?.dataset.to) return;
    a.setAttribute("href", a.dataset.to); delete a.dataset.to; a.removeAttribute("role"); a.style.cursor = "";
    if ("tab" in a.dataset) { a.removeAttribute("tabindex"); delete a.dataset.tab; }
  };
  const link = (e) => e.target.closest?.("a");
  on("pointerover", (e) => bare(link(e)));
  on("focusin", (e) => bare(link(e)));
  on("pointerout", (e) => { const a = link(e); if (a && !a.contains(e.relatedTarget) && a !== document.activeElement) whole(a); });
  on("focusout", (e) => whole(link(e)));
  on("keydown", (e) => { const a = link(e); if (e.key === "Enter" && a?.dataset.to) { e.preventDefault(); a.click(); } });
  on("click", (e) => whole(link(e)));
  addEventListener("click", (e) => {
    const a = link(e); if (!program() || !a?.hasAttribute("href") || e.defaultPrevented || a.hasAttribute("download") || !/^https?:$/.test(a.protocol)) return;
    if (a.target !== "_blank" && a.origin === location.origin && !e.ctrlKey && !e.shiftKey && !e.metaKey) return;
    e.preventDefault(); const url = a.href;
    if (window.chrome?.webview) return window.chrome.webview.postMessage(`open:${url}`);
    fetch("/api/studio/open-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) })
      .then((r) => r.json()).then((r) => { if (!r.ok) throw 0; }).catch(() => window.open(url, "_blank", "noopener"));
  });

  // ── the yellow or grey notes of the browser become the Studio's own ──
  on("pointerover", (e) => {
    const n = e.target.closest?.("[title]"); if (!n || n.closest("svg,iframe")) return;
    const t = n.getAttribute("title"); n.removeAttribute("title"); if (!t) return;
    if (!n.hasAttribute("aria-label") && !n.textContent.trim()) n.setAttribute("aria-label", t); else if (n.getAttribute("aria-label") !== t && !n.hasAttribute("aria-description")) n.setAttribute("aria-description", t);
    if (!n.dataset.tip) n.dataset.tip = t;
  });
})();
