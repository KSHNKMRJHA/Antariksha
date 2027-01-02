// The page's one connection to the Studio on this PC: the person's settings and saved views, the changes to them,
// and whether the Studio still answers. A plain script in the head: everything is there before the first module runs.
//
// The page sends changes, never its whole copy, so two windows don't undo each other (engine/ownfiles.py puts them together).
// A change waits in localStorage until the Studio has confirmed it: a window that is closed early loses nothing.
window.__antarikshaLink = (() => {
  const URL = "/api/studio/state", COPY = "antariksha.studio.prefs", WAITS = "antariksha.unsent.", ME = WAITS + Math.random().toString(36).slice(2, 10);
  const HEAD = { "Content-Type": "application/json" }, PIECE = 50000;      // a closing page may send at most 64 KB
  const told = new Set(), said = (what) => told.forEach((f) => { try { f(what); } catch (e) { console.error(e); } });
  const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* full or private */ } } };
  let server = { tag: "", settings: {}, keep: {}, views: [], notices: [] }, loaded = false;
  let waiting = { set: {}, reset: 0 }, clock = 0;
  const stamp = () => (clock = Math.max(clock + 1, Date.now()));
  const names = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith("antariksha.")); } catch { return []; } };
  const own = (k) => k !== COPY && !k.startsWith(WAITS);

  function remember() { store.set(ME, Object.keys(waiting.set).length || waiting.reset ? JSON.stringify(waiting) : null); }
  /** The settings as this window knows them: what the Studio has, and on top what is still on its way. */
  function settings() {
    const out = waiting.reset ? {} : { ...server.settings };
    for (const [k, [v]] of Object.entries(waiting.set)) if (!k.includes(".")) out[k] = v;
    return out;
  }

  // ── at the start, before anything else runs ───────────────────────────────
  for (const k of names().filter((k) => k.startsWith(WAITS))) {             // left by a window that was closed too early
    const old = parse(store.get(k)); store.set(k, null);
    if (!old?.set) continue;
    waiting.reset = Math.max(waiting.reset, old.reset || 0);
    for (const [n, c] of Object.entries(old.set)) if (Array.isArray(c) && !(waiting.set[n]?.[1] > c[1])) waiting.set[n] = c;
  }
  try {
    const ask = new XMLHttpRequest();                                       // waits on purpose: a few milliseconds on this PC
    ask.open("GET", URL, false); ask.send();
    const d = ask.status === 200 && parse(ask.responseText);
    if (d?.settings) { server = d; loaded = true; }
  } catch { /* loaded stays false: the copy in the browser is used, and nothing is taken for empty */ }
  if (!loaded) server.settings = parse(store.get(COPY)) || {};
  if (loaded) {
    if (!Object.keys(server.settings).length) for (const [k, v] of Object.entries(parse(store.get(COPY)) || {})) waiting.set[k] ??= [v, 0];
    store.set(COPY, JSON.stringify(settings()));
    // what other parts keep in localStorage (place, voice, layers): the Studio's copy goes with the folder, not with the browser or the port
    for (const [k, v] of Object.entries(server.keep)) if (!waiting.set[k] && !(store.get(k)?.length >= PIECE)) store.set(k, v);      // too large to send: only the browser has the newest
    for (const k of names()) if (own(k) && !(k in server.keep)) waiting.set[k] ??= [store.get(k), 0];     // 0: from before, no time known
  }
  const seen = new Map(names().filter(own).map((k) => [k, store.get(k)]));
  function look() {
    const now = new Set(names().filter(own));
    let found = false;
    for (const k of now) { const v = store.get(k); if (v !== seen.get(k)) { seen.set(k, v); if (v.length < PIECE) { waiting.set[k] = [v, stamp()]; found = true; } } }
    for (const k of seen.keys()) if (!now.has(k)) { seen.delete(k); waiting.set[k] = [null, stamp()]; found = true; }
    return found;
  }
  remember();

  // ── does the Studio answer? ───────────────────────────────────────────────
  const GONE = "The Studio's engine has stopped. Start Antariksha again, then this window goes on by itself.";
  class Gone extends Error { constructor() { super(GONE); this.name = "Gone"; } }
  let gone = false, leaving = false, probing = null;
  function probe() {
    return probing ??= (async () => {
      for (let wait = 500; ; wait = Math.min(15000, wait * 2)) {
        try { await fetch("/health", { cache: "no-store" }); if (gone) { gone = false; said("back"); send(); } break; }
        catch { if (!gone && !leaving) { gone = true; said("gone"); } }
        await new Promise((ok) => setTimeout(ok, wait));
      }
      probing = null;
    })();
  }
  /** fetch for the Studio's own addresses. While it is gone, nobody else asks: the probe does, less and less often. */
  async function ask(url, options) {
    if (gone) throw new Gone();
    try { return await fetch(url, options); }
    catch (e) { if (e?.name === "AbortError") throw e; probe(); throw new Gone(); }
  }

  // ── sending ───────────────────────────────────────────────────────────────
  let timer = 0, again = 1000, line = Promise.resolve();
  function piece() {                                                        // as much as fits into one request
    const set = {}; let size = 0;
    for (const [k, c] of Object.entries(waiting.set)) { const n = JSON.stringify([k, c]).length; if (size && size + n > PIECE) break; set[k] = c; size += n; }
    return { set, reset: waiting.reset };
  }
  const anything = () => waiting.reset || Object.keys(waiting.set).length;
  function take(d) {
    if (d.same || !d.settings) return;
    const changed = d.tag !== server.tag;
    server = d; loaded = true;
    if (changed) { store.set(COPY, JSON.stringify(settings())); said("state"); }
    if (d.notices.length) said("notices");
  }
  async function post(body) {
    const r = await ask(URL, { method: "POST", headers: HEAD, body: JSON.stringify(body) }), d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }
  const next = (job) => { const mine = line.then(job); line = mine.catch(() => {}); return mine; };   // one after the other, so an old answer never comes last
  function flush() {
    clearTimeout(timer);
    return next(async () => {
      look();
      while (anything()) {
        const part = piece(), d = await post(part);
        if (waiting.reset === part.reset) waiting.reset = 0;
        for (const [k, c] of Object.entries(part.set)) if (waiting.set[k]?.[1] === c[1]) delete waiting.set[k];
        remember(); take(d);
        if (d.refused?.length) console.warn("Not kept:", d.refused.join(" "));
      }
      again = 1000;
    });
  }
  function send() { flush().catch(() => { remember(); again = Math.min(30000, again * 2); clearTimeout(timer); timer = setTimeout(send, again); }); }
  function set(key, value) {
    waiting.set[key] = [value ?? null, stamp()];
    remember();
    clearTimeout(timer); timer = setTimeout(send, 400);
  }
  /** Everything back to what is given here; the other window's older changes don't come back. */
  function replace(all) {
    for (const k of Object.keys(waiting.set)) if (!k.includes(".")) delete waiting.set[k];
    waiting.reset = stamp();
    for (const [k, v] of Object.entries(all)) waiting.set[k] = [v, stamp()];
    remember(); clearTimeout(timer); timer = setTimeout(send, 400);
  }
  async function views(...steps) {                                          // resolves when it is on the disk, else says why not
    const d = await next(() => post({ views: steps }));
    take(d);
    if (d.refused.length) throw new Error(d.refused[0]);
  }
  const refresh = () => next(async () => { const r = await ask(`${URL}?tag=${server.tag}`); if (r.ok) take(await r.json()); }).catch(() => {});

  setInterval(() => { if (look()) { remember(); send(); } }, 2000);
  if (anything()) timer = setTimeout(send, 1500);
  addEventListener("focus", refresh);                                       // the other window may have changed something
  addEventListener("pagehide", () => {
    look(); remember();
    if (!anything() || gone || leaving) return;
    fetch(URL, { method: "POST", headers: HEAD, body: JSON.stringify(piece()), keepalive: true }).catch(() => {});   // no answer is awaited: a second copy at the next start does no harm
  });
  addEventListener("online", () => gone && probe());

  return { get settings() { return settings(); }, get views() { return server.views; }, get notices() { return server.notices; }, get loaded() { return loaded; }, get gone() { return gone; },
    set, replace, flush, ask, refresh, addView: (view) => views({ add: view }), removeView: (id) => views({ remove: id }),
    noticed: () => { server.notices = []; return next(() => post({ told: true })).catch(() => {}); },
    leave() { leaving = true; }, watch(f) { told.add(f); return () => told.delete(f); } };
})();
