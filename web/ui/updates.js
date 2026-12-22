// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Check for updates panel (claude edition, 2026-12-20)
//
// Front end for tools/update.py, the update engine: the Studio itself (new releases and missing files, by
// Antariksha Helper), satellites (CelesTrak), APOD, mission kernels and spacecraft models. Downloads go to a staging folder, are verified, and replace the old files only
// then; every run can be rolled back. Everything stays inside the Studio folder.
//   API      GET  /api/studio/updates                         sources, last check, history, running job
//            POST /api/studio/updates {action:"check"}        check every source (no downloads)
//            POST /api/studio/updates {action:"apply", sources:[…]}
//            POST /api/studio/updates {action:"rollback", run}
//            POST /api/studio/updates {action:"settings", auto}   daily satellites + APOD (opt-in)
//   UI       command palette: "Check for updates" and "Updates: history and roll back".
// The same engine runs from a terminal: python tools/update.py check | apply | history | rollback.
// ═══════════════════════════════════════════════════════════════════════════
const API = "/api/studio/updates";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const size = (n) => !n ? "" : n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
const when = (iso) => { if (!iso) return "never"; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); };
const AFTER = { studio: "Close the Studio and start it again to use the updated files.", satellites: "Live now, no restart needed.", apod: "Press F5 to see the new pictures.",
  missions: "Restart the Studio to load the new trajectories.", models: "Restart the Studio to load the new models." };

let panel, body, timer, last = null, restartNote = "";

function css() {
  const s = document.createElement("style");
  s.textContent = `
  .studio-updates{position:fixed;inset:6vh 50% auto auto;transform:translateX(50%);width:min(820px,94vw);max-height:86vh;display:flex;flex-direction:column;z-index:95;opacity:0;pointer-events:none;transition:opacity .2s}
  .studio-updates.is-open{opacity:1;pointer-events:auto}
  .studio-updates header{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line)}
  .studio-updates header h2{font-size:15px;margin:0;flex:1;letter-spacing:.02em}
  .studio-updates button{font:inherit;font-size:12px;color:inherit;background:rgb(255 255 255/.06);border:1px solid var(--line);border-radius:8px;padding:5px 10px;cursor:pointer;white-space:nowrap}
  .studio-updates button:hover{background:rgb(255 255 255/.12)}
  .studio-updates button:disabled{opacity:.45;cursor:default}
  .up-body{overflow:auto;padding:14px 18px 18px;font-size:12.5px;line-height:1.45}
  .up-row{display:grid;grid-template-columns:1fr auto;gap:4px 14px;align-items:center;padding:10px 0;border-bottom:1px solid rgb(255 255 255/.06)}
  .up-row b{font-size:13px}.up-row small{display:block;opacity:.75}
  .up-badge{font-weight:600;font-size:11px;padding:1px 8px;border-radius:999px;margin-left:6px;vertical-align:1px}
  .up-ok{background:rgb(80 200 140/.18);color:#8ff0bf}.up-new{background:rgb(155 140 255/.22);color:#cfc6ff}.up-err{background:rgb(240 90 90/.2);color:#ff9d9d}.up-idle{background:rgb(255 255 255/.08)}
  .up-bar{height:4px;border-radius:2px;background:rgb(255 255 255/.08);overflow:hidden;margin:6px 0 10px}.up-bar i{display:block;height:100%;background:var(--studio-accent,#9b8cff);transition:width .3s}
  .up-note{padding:8px 10px;border-radius:8px;background:rgb(155 140 255/.12);margin:8px 0}
  .up-hist{list-style:none;margin:6px 0 0;padding:0}.up-hist li{display:flex;gap:10px;align-items:center;padding:5px 0;border-bottom:1px solid rgb(255 255 255/.05)}
  .up-hist li span{flex:1}.up-muted{opacity:.7}
  .up-toggle{display:flex;gap:8px;align-items:center;margin:12px 0 4px}`;
  document.head.append(s);
}

function build() {
  css();
  panel = document.createElement("section");
  panel.className = "studio-updates studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Check for updates");
  panel.setAttribute("inert", "");
  panel.tabIndex = -1;
  panel.innerHTML = `
    <header><h2>Updates</h2>
      <button data-check>Check now</button><button data-all>Update all</button><button data-close aria-label="Close">✕</button></header>
    <div class="up-body"></div>`;
  body = panel.querySelector(".up-body");
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-check")) post({ action: "check" });
    else if (b.hasAttribute("data-all")) applyAll();
    else if (b.dataset.apply) post({ action: "apply", sources: [b.dataset.apply] });
    else if (b.dataset.rollback) {
      if (confirm(`Roll back ${b.dataset.rollback}? The files it replaced are put back; its new files are set aside in user/updates/backup.`))
        post({ action: "rollback", run: b.dataset.rollback });
    } else if (b.hasAttribute("data-close")) close();
  });
  panel.addEventListener("change", (e) => {
    if (e.target.matches("[data-auto]")) post({ action: "settings", auto: e.target.checked }, false);
  });
  panel.__dismiss = () => { close(); return true; };
  document.body.append(panel);
}

function row(id, src, st, running) {
  const s = st || {};
  const badge = !s.status ? `<span class="up-badge up-idle">not checked</span>`
    : s.status === "update" ? `<span class="up-badge up-new">update available</span>`
    : s.status === "error" ? `<span class="up-badge up-err">error</span>`
    : s.status === "absent" ? `<span class="up-badge up-idle">not installed</span>`
    : s.status === "waiting" ? `<span class="up-badge up-idle">waiting</span>` : `<span class="up-badge up-ok">up to date</span>`;
  const btn = s.status === "update" ? `<button data-apply="${esc(id)}" ${running ? "disabled" : ""}>Update${s.download ? ` · ${size(s.download)}` : ""}</button>` : "";
  return `<div class="up-row"><div><b>${esc(src.label)}</b>${badge}
    <small>${esc(s.summary || "Press Check now to ask the source what's new.")}</small>
    <small class="up-muted">Checked ${esc(when(s.checked))} · last updated ${esc(when(s.lastApplied))}${src.mode === "auto" ? " · small, safe daily source" : ""}</small></div>${btn}</div>`;
}

function render(st) {
  last = st;
  const job = st.job || {}, running = job.state === "running";
  panel.querySelector("[data-check]").disabled = running;
  const pending = Object.entries(st.state?.sources || {}).filter(([, v]) => v.status === "update");
  const all = panel.querySelector("[data-all]"), sum = pending.reduce((n, [, v]) => n + (v.download || 0), 0);
  all.disabled = running || !pending.length;
  all.textContent = `Update all${sum ? ` · ${size(sum)}` : ""}`;
  let html = "";
  if (running) {
    const p = st.progress || {};
    const verb = { check: "Checking sources", apply: "Updating", rollback: "Rolling back" }[job.action] || "Working";
    html += `<div><b>${verb}…</b> <span class="up-muted">${esc(p.text || "")}</span></div><div class="up-bar"><i style="width:${Math.round((p.fraction ?? 0.08) * 100)}%"></i></div>`;
  } else if (job.state === "failed") {
    html += `<div class="up-note"><b>That didn't finish.</b> <code>${esc(job.error)}</code></div>`;
  }
  if (restartNote) html += `<div class="up-note">${esc(restartNote)}</div>`;
  html += Object.entries(st.sources || {}).map(([id, src]) => row(id, src, st.state?.sources?.[id], running)).join("");
  html += `<label class="up-toggle"><input type="checkbox" data-auto ${st.settings?.auto ? "checked" : ""}> Keep satellites and APOD updated (once a day while the Studio is open)</label>
    <p class="up-muted">Downloads are checked before they replace anything, the old files are kept, and every update can be rolled back. All files stay inside the Studio folder.</p>`;
  const hist = st.history || [];
  if (hist.length) {
    html += `<h3 style="font-size:13px;margin:14px 0 2px">Recent updates</h3><ul class="up-hist">` + hist.map((h) => {
      const tag = h.rolledBack ? "rolled back" : h.status;
      const canUndo = !h.rolledBack && h.files > 0 && !running;
      return `<li><span><b>${esc(h.label || h.source)}</b> · ${esc(when(h.finished || h.started))} · ${h.source === "studio" && h.summary ? esc(h.summary) : `${h.files} file(s)`} · ${esc(tag)}${h.errors?.length ? ` <span class="up-muted">(${esc(h.errors[0])})</span>` : ""}</span>
        ${canUndo ? `<button data-rollback="${esc(h.run)}">Roll back</button>` : ""}</li>`;
    }).join("") + `</ul>`;
  }
  body.innerHTML = html;
}

async function poll() {
  clearTimeout(timer);
  try {
    const st = await (await fetch(API, { cache: "no-store" })).json();
    const was = last?.job?.state;
    if (was === "running" && st.job?.state !== "running" && st.job?.action === "apply") {
      const ids = (st.job.result || []).filter((r) => r.files?.length && r.status !== "failed").map((r) => r.source);
      restartNote = ids.map((id) => AFTER[id]).filter(Boolean).join(" ");
    }
    render(st);
    if (st.job?.state === "running" && panel.classList.contains("is-open")) timer = setTimeout(poll, 800);
  } catch (err) {
    body.innerHTML = `<p>Could not reach the update service (${esc(err.message)}). Close the server window and relaunch the Studio once after an update.</p>`;
  }
}

async function post(payload, refresh = true) {
  restartNote = "";
  try {
    await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  } catch { /* poll() reports it */ }
  if (refresh) poll();
}

function applyAll() {
  const ids = Object.entries(last?.state?.sources || {}).filter(([, v]) => v.status === "update").map(([k]) => k);
  if (ids.length) post({ action: "apply", sources: ids });
}

export function open(opts = {}) {
  if (!panel) build();
  const S = window.__antarikshaStudio;
  if (S?.openOverlay) S.openOverlay(panel, panel);
  else { panel.classList.add("is-open"); panel.removeAttribute("inert"); }
  if (opts.check) post({ action: "check" }); else poll();
}

export function close() {
  clearTimeout(timer);
  const S = window.__antarikshaStudio;
  if (S?.closeOverlay) S.closeOverlay(panel);
  else { panel.classList.remove("is-open"); panel.setAttribute("inert", ""); }
}

export function initUpdates() {
  (window.__antarikshaPaletteExtras ||= []).push(() => [
    { group: "Tools", ic: "check", title: "Check for updates and missing files (Studio, satellites, APOD, missions, models)", run: () => open({ check: true }) },
    { group: "Tools", ic: "check", title: "Updates: history and roll back", run: () => open() },
  ]);
  window.__antarikshaUpdates = { open, close };
}
