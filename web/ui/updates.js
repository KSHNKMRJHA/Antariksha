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
// Progress shows a percentage and the MB done (user/updates/progress.json); the sheen on the bar keeps moving while one
// big file or a step without a known length takes its time. The panel can be minimised (or closed) meanwhile: a small
// indicator shows the same, says when the work is done, and opens the panel again. The work itself runs in the server.
//   UI       command palette: "Check for updates" and "Updates: history and roll back".
// The same engine runs from a terminal: python tools/update.py check | apply | history | rollback.
// ═══════════════════════════════════════════════════════════════════════════
const API = "/api/studio/updates";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const size = (n) => !n ? "" : n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
const when = (iso) => { if (!iso) return "never"; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); };
const VERBS = { check: "Checking sources", apply: "Updating", rollback: "Rolling back" };
const PROGRESS = `<span class="up-line"><i class="up-orbit" aria-hidden="true"></i><span><b role="status"></b><small></small></span><strong></strong></span>
  <span class="up-bar" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100"><i></i></span>`;
const AFTER = { studio: "Close the Studio and start it again to use the updated files.", satellites: "Live now, no restart needed.", apod: "Press F5 to see the new pictures.",
  missions: "Restart the Studio to load the new trajectories.", models: "Restart the Studio to load the new models." };

let panel, now, body, pill, timer, last = null, restartNote = "", ended = null, shown = "";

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
  .up-ok{background:rgb(80 200 140/.25)}.up-new{background:rgb(155 140 255/.3)}.up-err{background:rgb(240 90 90/.28)}.up-idle{background:rgb(255 255 255/.08)}
  .up-now{padding:12px 18px;border-bottom:1px solid var(--line);font-size:12.5px;line-height:1.45}.up-now[hidden]{display:none}
  .up-line{display:flex;align-items:center;gap:12px}.up-line>span{flex:1;min-width:0}
  .up-line b,.up-line small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.up-line small{opacity:.75}
  .up-line strong{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}
  .up-orbit{flex:none;width:22px;height:22px;border-radius:50%;border:1.5px solid rgb(155 140 255/.45);background:radial-gradient(circle,var(--studio-accent,#9b8cff) 0 3.5px,transparent 4px);animation:up-orbit 2.4s linear infinite}
  .up-orbit::before{content:"";display:block;width:6px;height:6px;border-radius:50%;margin:-4px auto 0;background:currentColor}
  .up-bar{display:block;position:relative;height:6px;border-radius:3px;background:rgb(140 140 160/.22);overflow:hidden;margin:10px 0 2px}
  .up-bar i{position:relative;display:block;height:100%;border-radius:3px;overflow:hidden;background:var(--studio-accent,#9b8cff);transition:width .8s linear}
  .up-bar i::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgb(255 255 255/.6),transparent);transform:translateX(-100%);animation:up-sheen 1.6s ease-in-out infinite}
  .up-bar.is-open-ended i{width:35%!important;transition:none;animation:up-slide 1.8s ease-in-out infinite alternate}
  @keyframes up-orbit{to{transform:rotate(1turn)}}
  @keyframes up-sheen{to{transform:translateX(100%)}}
  @keyframes up-slide{from{transform:translateX(-20%)}to{transform:translateX(205%)}}
  @media (prefers-reduced-motion:reduce){.up-orbit,.up-bar i::after,.up-bar.is-open-ended i{animation:none}.up-bar.is-open-ended i{width:100%!important;opacity:.45}}
  .up-pill{position:fixed;right:14px;top:68px;z-index:60;width:min(290px,calc(100vw - 28px));display:flex;align-items:stretch;border-radius:14px;overflow:hidden;font-size:12px}
  .up-pill[hidden]{display:none}
  .up-pill button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;min-height:44px}
  .up-pill button:hover{background:rgb(140 140 160/.15)}
  .up-pill button:focus-visible{outline:2px solid var(--studio-accent,#9b8cff);outline-offset:-3px}
  .up-pill [data-open]{flex:1;min-width:0;text-align:left;padding:9px 12px}
  .up-pill [data-hide]{width:40px;border-left:1px solid var(--line)}
  .up-pill strong{font-size:15px}
  .up-now [hidden],.up-pill [hidden]{display:none}
  @media (max-width:760px){.up-pill{top:112px}.studio-updates header{flex-wrap:wrap}.studio-updates header [data-check],.studio-updates header [data-all]{order:1}}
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
      <button data-check>Check now</button><button data-all>Update all</button><button data-min title="Minimise (the work goes on)" aria-label="Minimise, the work goes on" hidden>–</button><button data-close aria-label="Close"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></header>
    <div class="up-now" hidden>${PROGRESS}</div>
    <div class="up-body"></div>`;
  body = panel.querySelector(".up-body");
  now = panel.querySelector(".up-now");
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-check")) post({ action: "check" });
    else if (b.hasAttribute("data-all")) applyAll();
    else if (b.dataset.apply) post({ action: "apply", sources: [b.dataset.apply] });
    else if (b.dataset.rollback) {
      if (b.dataset.sure) return post({ action: "rollback", run: b.dataset.rollback });
      const said = b.textContent; b.dataset.sure = "1"; b.textContent = "Press again to go back";
      b.dataset.tip = "The files it replaced come back. Its new files are set aside in user/updates/backup.";
      setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; delete b.dataset.tip; b.textContent = said; } }, 6000);
    } else if (b.hasAttribute("data-min") || b.hasAttribute("data-close")) close();
  });
  panel.addEventListener("change", (e) => {
    if (e.target.matches("[data-auto]")) post({ action: "settings", auto: e.target.checked }, false);
  });
  panel.__dismiss = () => { close(); return true; };
  pill = document.createElement("div");
  pill.className = "up-pill studio-surface";
  pill.hidden = true;
  pill.innerHTML = `<button type="button" data-open title="Open the Updates panel">${PROGRESS}</button><button type="button" data-hide aria-label="Hide" hidden><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>`;
  pill.querySelector("[data-open]").addEventListener("click", () => open());
  pill.querySelector("[data-hide]").addEventListener("click", () => { ended = null; showPill(); });
  document.body.append(panel, pill);
}

const isOpen = () => panel.classList.contains("is-open");

/** What a running job is doing: heading, detail and how far it is (null when nobody can say). */
function progressOf(st) {
  const p = st.progress || {}, job = st.job || {};
  const title = p.steps > 1 ? `${VERBS[job.action] || "Working"} ${p.step} of ${p.steps}: ${p.label}` : `${VERBS[job.action] || "Working"}…`;
  const amount = p.total ? `${size(p.done) || "0 MB"} of ${size(p.total)}` : "";
  const files = p.files > 1 ? `file ${p.file} of ${p.files}` : "";
  const part = typeof p.fraction === "number" ? Math.min(100, Math.max(0, Math.floor(p.fraction * 100))) : null;
  return { title, part, amount: [amount, files].filter(Boolean).join(" · "), text: p.text || "Starting" };
}

/** Changes one progress display in place, so that its animations run on. */
function fill(box, { title, text, part }, running = true) {
  const set = (sel, value) => { const n = box.querySelector(sel); if (n.textContent !== value) n.textContent = value; };
  set("b", title);
  set("small", text);
  set("strong", running && part !== null ? `${part}%` : "");
  box.querySelector(".up-orbit").hidden = !running;
  const bar = box.querySelector(".up-bar");
  bar.hidden = !running;
  bar.classList.toggle("is-open-ended", part === null);
  bar.firstElementChild.style.width = `${part ?? 35}%`;
  if (part === null) bar.removeAttribute("aria-valuenow"); else bar.setAttribute("aria-valuenow", part);
}

/** The small indicator: there while the panel is not, for running work and for how it ended. */
function showPill() {
  const running = last?.job?.state === "running";
  pill.hidden = isOpen() || !(running || ended);
  if (pill.hidden) return;
  const p = running ? progressOf(last) : { ...ended, part: null };
  fill(pill, { ...p, text: p.amount || p.text }, running);
  pill.querySelector("[data-hide]").hidden = running;
}

/** What the indicator says after the work. */
function ending(st) {
  const job = st.job || {}, results = job.action === "apply" && Array.isArray(job.result) ? job.result : [];
  const waiting = Object.values(st.state?.sources || {}).filter((v) => v.status === "update").length;
  if (job.state === "failed" || results.some((r) => r.errors?.length)) return { title: "That didn't finish", text: "Open to see why" };
  if (job.action === "check") return { title: "Check finished", text: waiting ? `${waiting} update${waiting > 1 ? "s" : ""} available` : "Everything is up to date" };
  return { title: job.action === "rollback" ? "Rolled back" : "Update finished", text: restartNote || "Open for details" };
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
    <small class="up-muted">Checked ${esc(when(s.checked))} · last updated ${esc(when(s.lastApplied))}${src.mode === "auto" ? " · small, once a day" : ""}</small></div>${btn}</div>`;
}

function render(st) {
  last = st;
  const job = st.job || {}, running = job.state === "running";
  panel.querySelector("[data-check]").disabled = running;
  const pending = Object.entries(st.state?.sources || {}).filter(([, v]) => v.status === "update");
  const all = panel.querySelector("[data-all]"), sum = pending.reduce((n, [, v]) => n + (v.download || 0), 0);
  all.disabled = running || !pending.length;
  all.textContent = `Update all${sum ? ` · ${size(sum)}` : ""}`;
  panel.querySelector("[data-min]").hidden = !running;
  now.hidden = !running;
  let html = "";
  if (running) {
    const p = progressOf(st);
    fill(now, { ...p, text: [p.text, p.amount].filter(Boolean).join(" · ") });
  } else if (job.state === "failed") {
    html += `<div class="up-note"><b>That didn't finish.</b> <code>${esc(job.error)}</code></div>`;
  }
  if (restartNote) html += `<div class="up-note">${esc(restartNote)}</div>`;
  html += Object.entries(st.sources || {}).map(([id, src]) => row(id, src, st.state?.sources?.[id], running)).join("");
  html += `<label class="up-toggle"><input type="checkbox" data-auto ${st.settings?.auto ? "checked" : ""}> Keep satellites and the picture of the day up to date (once a day, while Antariksha is open)</label>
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
  if (html !== shown) body.innerHTML = shown = html;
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
    if (was === "running" && st.job?.state !== "running" && !isOpen()) ended = ending(st);
    showPill();
    if (st.job?.state === "running") timer = setTimeout(poll, 800);
  } catch (err) {
    shown = "";
    if (last?.job?.state === "running") timer = setTimeout(poll, 4000); // the work may well go on
    body.innerHTML = `<p>Could not reach the update service (${esc(err.message)}). Close the server window and relaunch the Studio once after an update.</p>`;
  }
}

async function post(payload, refresh = true) {
  restartNote = "";
  ended = null;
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
  ended = null;
  showPill();
  if (opts.check) post({ action: "check" }); else poll();
}

export function close() {
  const S = window.__antarikshaStudio;
  if (S?.closeOverlay) S.closeOverlay(panel);
  else { panel.classList.remove("is-open"); panel.setAttribute("inert", ""); }
  showPill();
}

export function initUpdates() {
  (window.__antarikshaPaletteExtras ||= []).push(() => [
    { group: "Tools", ic: "check", title: "Check for updates and missing files (Studio, satellites, APOD, missions, models)", run: () => open({ check: true }) },
    { group: "Tools", ic: "check", title: "Updates: history and roll back", run: () => open() },
  ]);
  window.__antarikshaUpdates = { open, close };
}
