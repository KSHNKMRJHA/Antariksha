// Runs in the page before its own scripts: what an app window of Edge does by itself, this window has to be told.
(() => {
  if (window !== top || !window.chrome?.webview) return;
  const tell = (what) => window.chrome.webview.postMessage(what);
  const title = () => document.title && tell(`title:${document.title}`);
  addEventListener("DOMContentLoaded", () => {
    title();
    new MutationObserver(title).observe(document.head, { childList: true, subtree: true, characterData: true });
  });
  document.addEventListener("fullscreenchange", () => tell(`full:${document.fullscreenElement ? 1 : 0}`));
  // links to the web open in the person's own browser, where they are signed in and have their bookmarks
  document.addEventListener("click", (e) => {
    const a = e.composedPath().find((n) => n instanceof HTMLAnchorElement);
    if (!a || !/^https?:$/.test(a.protocol) || a.origin === location.origin || e.defaultPrevented) return;
    e.preventDefault(); tell(`open:${a.href}`);
  });
  window.__leaveFull = () => tell("full:leave");
  window.close = () => tell("close:");
  if (location.protocol.startsWith("http")) {
    let asked = 0;
    const voices = () => { const list = speechSynthesis.getVoices(); if (list.length || ++asked > 20) tell(`voices:${list.map((v) => `${v.lang} | ${v.name} | ${v.localService}`).join("\n")}`); else setTimeout(voices, 500); };
    setTimeout(voices, 3000);
  }
})();
