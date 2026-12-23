// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — File check panel (claude edition, 2026-12-20)
//
// Front end for tools/file_check.py, the read-only file check engine. It confirms that every
// file the Studio uses is present, intact and inside the Studio folder.
//   API      GET  /api/studio/filecheck            state, progress and the last report
//            POST /api/studio/filecheck {deep}     start a run (one at a time; never writes files)
//   UI       command palette: "File check: verify program files" (quick) and "… deep (SHA-256)".
//            A plane-2 .studio-surface opened with the studio's openOverlay (backdrop, Esc).
// The same report is available from a terminal: python tools/file_check.py [--deep] [-v].
// ═══════════════════════════════════════════════════════════════════════════
const API = "/api/studio/filecheck";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const CHECK_NAMES = { roots: "Folders", engine: "Engine files", web: "Page references", external: "Outside references", manifest: "Manifest (size + SHA-256)", integrity: "Integrity (empty / corrupt)" };
const LEVEL = { error: "Error", warn: "Warning", info: "Note" };

let panel, body, timer, showInfo = false, last = null;

function css() {
  const s = document.createElement("style");
  s.textContent = `
  .studio-filecheck{position:fixed;inset:6vh 50% auto auto;transform:translateX(50%);width:min(860px,94vw);max-height:86vh;display:flex;flex-direction:column;z-index:95;opacity:0;pointer-events:none;transition:opacity .2s}
  .studio-filecheck.is-open{opacity:1;pointer-events:auto}
  .studio-filecheck header{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line)}
  .studio-filecheck header h2{font-size:15px;margin:0;flex:1;letter-spacing:.02em}
  .studio-filecheck button{font:inherit;font-size:12px;color:inherit;background:rgb(255 255 255/.06);border:1px solid var(--line);border-radius:8px;padding:5px 10px;cursor:pointer}
  .studio-filecheck button:hover{background:rgb(255 255 255/.12)}
  .studio-filecheck button:disabled{opacity:.45;cursor:default}
  .fc-body{overflow:auto;padding:14px 18px 18px;font-size:12.5px;line-height:1.45}
  .fc-status{display:flex;align-items:baseline;gap:12px;margin-bottom:12px}
  .fc-badge{font-weight:600;font-size:13px;padding:2px 9px;border-radius:999px}
  .fc-ok{background:rgb(80 200 140/.18);color:#8ff0bf}.fc-warn{background:rgb(240 190 80/.18);color:#ffd88a}.fc-error{background:rgb(240 90 90/.2);color:#ff9d9d}
  .fc-bar{height:4px;border-radius:2px;background:rgb(255 255 255/.08);overflow:hidden;margin:6px 0 10px}.fc-bar i{display:block;height:100%;background:var(--studio-accent,#9b8cff);transition:width .3s}
  .fc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;margin-bottom:14px}
  .fc-card{border:1px solid var(--line);border-radius:10px;padding:8px 10px}.fc-card b{display:block;font-size:12px;margin-bottom:2px}
  .fc-roots{width:100%;border-collapse:collapse;margin-bottom:14px}.fc-roots td{padding:3px 6px;border-bottom:1px solid rgb(255 255 255/.05);word-break:break-all}
  .fc-list{list-style:none;margin:0;padding:0}.fc-list li{padding:6px 0;border-bottom:1px solid rgb(255 255 255/.05)}
  .fc-list code{font-size:11.5px;word-break:break-all}.fc-list small{display:block;opacity:.75}
  .fc-tag{display:inline-block;min-width:58px;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;opacity:.85}
  .fc-muted{opacity:.7}`;
  document.head.append(s);
}

function build() {
  css();
  panel = document.createElement("section");
  panel.className = "studio-filecheck studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "File check");
  panel.setAttribute("inert", "");
  panel.tabIndex = -1;
  panel.innerHTML = `
    <header><h2>File check · program files</h2>
      <button data-run="quick">Quick check</button><button data-run="deep" title="Hash every file listed in MANIFEST.json (several minutes)">Deep (SHA-256)</button>
      <button data-copy>Copy report</button><button data-close aria-label="Close"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></header>
    <div class="fc-body"></div>`;
  body = panel.querySelector(".fc-body");
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.run) start(b.dataset.run === "deep");
    else if (b.hasAttribute("data-copy")) copy();
    else if (b.hasAttribute("data-close")) close();
    else if (b.hasAttribute("data-info")) { showInfo = !showInfo; render(last); }
  });
  panel.__dismiss = () => { close(); return true; };
  document.body.append(panel);
}

function render(st) {
  last = st;
  const running = st?.state === "running";
  panel.querySelectorAll("[data-run]").forEach((b) => (b.disabled = running));
  if (!st || st.state === "idle") {
    body.innerHTML = `<p class="fc-muted">Checks the desktop Studio program folder only (not the Android or iOS apps): every file it uses is present, intact and inside this folder: engine kernels and catalogues, page references, the manifest's sizes and SHA-256 hashes, empty or corrupt media, and anything used from outside the folder. It only reads files.</p><p>Choose <b>Quick check</b> (a few minutes on the full folder) or <b>Deep</b>.</p>`;
    return;
  }
  if (running) {
    body.innerHTML = `<div class="fc-status"><span class="fc-badge fc-warn">Checking…</span><span class="fc-muted">${esc(st.label)}</span></div><div class="fc-bar"><i style="width:${Math.round((st.progress || 0) * 100)}%"></i></div>`;
    return;
  }
  if (st.state === "failed") { body.innerHTML = `<div class="fc-status"><span class="fc-badge fc-error">Check failed</span></div><code>${esc(st.error)}</code>`; return; }
  const r = st.report, s = r.summary;
  const word = { ok: "All files OK", warn: "OK, with warnings", error: "Problems found" }[r.status];
  const gb = ((s.bytesScanned || 0) / 1e9).toFixed(2);
  let html = `<div class="fc-status"><span class="fc-badge fc-${r.status}">${word}</span>
    <span>${s.errors} errors · ${s.warnings} warnings · ${(s.filesScanned || 0).toLocaleString()} files (${gb} GB) · ${(s.hashed || 0).toLocaleString()} hashed · ${r.mode} · ${r.seconds} s</span></div>`;
  html += `<div class="fc-grid">` + Object.entries(r.checks).map(([k, c]) =>
    `<div class="fc-card"><b>${esc(CHECK_NAMES[k] || k)}</b><span class="fc-badge fc-${c.status}">${c.status === "ok" ? "OK" : c.status === "warn" ? "Warn" : "Error"}</span> <span class="fc-muted">${c.error} err · ${c.warn} warn${c.notShown ? ` · +${c.notShown} more` : ""}</span></div>`).join("") + `</div>`;
  html += `<table class="fc-roots">` + r.roots.map((x) => `<tr><td>${esc(x.name)}/</td><td>${x.exists ? (x.inside ? "inside" : "<b>OUTSIDE</b>") : "<b>missing</b>"}</td><td><code>${esc(x.path)}</code></td><td class="fc-muted">${esc(x.source)}</td></tr>`).join("") + `</table>`;
  const shown = r.findings.filter((f) => showInfo || f.level !== "info");
  const infoCount = r.findings.length - r.findings.filter((f) => f.level !== "info").length;
  html += `<p><button data-info>${showInfo ? "Hide" : "Show"} notes (${infoCount})</button></p>`;
  html += shown.length ? `<ul class="fc-list">` + shown.map((f) => `<li><span class="fc-tag fc-${f.level === "info" ? "muted" : f.level}">${LEVEL[f.level]}</span> <code>${esc(f.path)}</code><small>${esc(CHECK_NAMES[f.check] || f.check)} · ${esc(f.detail)}</small></li>`).join("") + `</ul>` : `<p class="fc-muted">Nothing to list.</p>`;
  body.innerHTML = html;
}

async function poll() {
  clearTimeout(timer);
  try {
    const st = await (await fetch(API, { cache: "no-store" })).json();
    render(st);
    if (st.state === "running" && panel.classList.contains("is-open")) timer = setTimeout(poll, 700);
  } catch (err) {
    body.innerHTML = `<p>Could not reach the file check service (${esc(err.message)}). Close the server window and relaunch the Studio once after an update.</p>`;
  }
}

async function start(deep) {
  try {
    await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deep }) });
  } catch { /* poll() reports it */ }
  poll();
}

function copy() {
  const r = last?.report;
  if (!r) return;
  const lines = [`Antariksha Studio file check (${r.mode}) ${r.started} · ${r.status} · ${r.summary.errors} errors, ${r.summary.warnings} warnings`,
    ...r.findings.map((f) => `${f.level.toUpperCase()}\t${f.check}\t${f.path}\t${f.detail}`)];
  navigator.clipboard?.writeText(lines.join("\n"));
}

export function open(opts = {}) {
  if (!panel) build();
  const S = window.__antarikshaStudio;
  if (S?.openOverlay) S.openOverlay(panel, panel);
  else { panel.classList.add("is-open"); panel.removeAttribute("inert"); }
  if (opts.run) start(!!opts.deep); else poll();
}

export function close() {
  clearTimeout(timer);
  const S = window.__antarikshaStudio;
  if (S?.closeOverlay) S.closeOverlay(panel);
  else { panel.classList.remove("is-open"); panel.setAttribute("inert", ""); }
}

export function initFileCheck() {
  (window.__antarikshaPaletteExtras ||= []).push(() => [
    { group: "Tools", ic: "check", title: "File check: verify program files", run: () => open({ run: true }) },
    { group: "Tools", ic: "check", title: "File check: deep, hash every file (SHA-256)", run: () => open({ run: true, deep: true }) },
    { group: "Tools", ic: "check", title: "File check: show last report", run: () => open() },
  ]);
  window.__antarikshaFileCheck = { open, close };
}
