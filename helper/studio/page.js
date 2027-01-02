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
  window.__full = (on) => tell(on ? "full:1" : "full:leave");
  window.close = () => tell("close:");
  if (location.protocol.startsWith("http")) {
    let asked = 0;
    const voices = () => { const list = speechSynthesis.getVoices(); if (list.length || ++asked > 20) tell(`voices:${list.map((v) => `${v.lang} | ${v.name} | ${v.localService}`).join("\n")}`); else setTimeout(voices, 500); };
    setTimeout(voices, 3000);
  }
})();
