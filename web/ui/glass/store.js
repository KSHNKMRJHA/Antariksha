// Downloads of satellite data: raw files and finished pictures in one folder of the Studio, what is in it,
// and the rules that clear it (engine/store.py). fetchTo() is the "Save" button of every other window.
import { $, I, esc, frameWin, toast, ask, menu } from "/ui/glass/shell.js";

const DAY = 86400e3;
export const size = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
const files = (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "file" : "files"}`;
const call = async (body) => {
  const r = await window.__antarikshaLink.ask("/api/store", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const d = await r.json(); if (!r.ok || d.error) throw new Error(d.error || "The Studio did not answer."); return d;
};
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Fetch one thing into the folder. The button, if there is one, shows how far it is; a second press stops it. */
const running = new Map();
export async function fetchTo(what, button) {
  if (running.has(what)) { call({ do: "cancel", what }).catch(() => {}); return; }
  const face = button?.innerHTML, label = (t) => { const s = button && $("span", button); if (s) s.textContent = t; };
  running.set(what, true); label("Asking…");
  try {
    let job = (await call({ do: "get", what })).job;
    while (job?.state === "coming") {
      label(job.of ? `${Math.floor(job.done / job.of * 100)}%, stop` : job.done ? `${size(job.done)}, stop` : "Asking…");
      dispatchEvent(new CustomEvent("antariksha:store"));
      await later(700);
      job = (await call()).jobs.find((j) => j.id === what);
    }
    if (job?.state === "here") toast(`Saved: ${job.name}`, "Show", () => downloads("files"));
    else if (job?.state === "failed") toast(`Not saved. ${job.error || "Try it again."}`);
    else toast("Stopped");
  } catch (e) { toast(`Not saved. ${e.message}`); }
  running.delete(what);
  if (button?.isConnected) button.innerHTML = face;
  dispatchEvent(new CustomEvent("antariksha:store"));
}

const TABS = [["files", "What is saved"], ["raw", "Raw data"], ["rules", "Delete by itself"]];
const AGES = [[0, "Never"], [1, "1 day"], [7, "1 week"], [30, "1 month"], [90, "3 months"], [365, "1 year"]];
const SIZES = [[0, "No limit"], [500, "500 MB"], [2000, "2 GB"], [5000, "5 GB"], [20000, "20 GB"], [50000, "50 GB"]];
const OFTEN = [["start", "When the Studio starts"], ["hour", "Every hour"], ["day", "Every day"], ["week", "Every week"]];
const word = (list, v, other) => list.find((x) => String(x[0]) === String(v))?.[1] || other(v);
let tab = "files", drawing = 0;

export async function downloads(which = tab) {
  tab = which;
  const b = frameWin("downloads", "Downloads", `<div class="tabs" role="tablist">${TABS.map(([id, n]) => `<button role="tab" data-t="${id}">${n}</button>`).join("")}</div><div data-in></div>`, 640, "get");
  const box = $("[data-in]", b);
  b.querySelectorAll("[data-t]").forEach((t) => { t.setAttribute("aria-selected", t.dataset.t === tab); t.onclick = () => downloads(t.dataset.t); });
  const mine = ++drawing; let s;
  const fresh = async () => { s = await call(); return s; };
  try { await fresh(); } catch (e) { box.innerHTML = `<p class="lead">${esc(e.message)}</p>`; return; }
  if (mine !== drawing || !b.isConnected) return;

  if (tab === "raw") {
    box.innerHTML = `<p class="lead">The files exactly as the satellites' owners publish them. You need a program of your own to read NetCDF, for example Panoply from NASA. CSV opens in any spreadsheet.</p><div class="list">${s.raw.map((r) => `<div class="li data"><span>${esc(r.name)}<small>${esc(r.about)}. ${esc(r.credit)}</small></span><button class="btn press" data-get="${esc(r.id)}" aria-label="Save ${esc(r.name)}, about ${r.mb} MB">${I("get")}<span>${r.mb} MB</span></button></div>`).join("")}</div>`;
    box.querySelectorAll("[data-get]").forEach((n) => { n.onclick = () => fetchTo(n.dataset.get, n); });
    return;
  }

  if (tab === "rules") {
    let r = { ...s.rules };
    const draw = () => {
      box.innerHTML = `<p class="lead">Only files that you saved from these windows are deleted. Your other files, and those marked "keep", always stay.</p><div class="rows">
        <button class="row tap" role="switch" aria-checked="${r.auto}" data-auto><span>Delete old files by itself</span><i class="switch"></i></button>
        <div class="row"><span>Older than</span><button class="sel" data-pick="days">${esc(word(AGES, r.days, (v) => `${v} days`))}${I("down")}</button></div>
        <div class="row"><span>When all of them are larger than<small>The oldest go first</small></span><button class="sel" data-pick="maxMB">${esc(word(SIZES, r.maxMB, (v) => size(v * 1e6)))}${I("down")}</button></div>
        <div class="row"><span>Look for them</span><button class="sel" data-pick="every">${esc(word(OFTEN, r.every, String))}${I("down")}</button></div></div>
        <p class="note" data-due aria-live="polite"></p><div class="btns"><button class="btn main press" data-ok>${I("check")}Save these rules</button></div>`;
      $("[data-auto]", box).onclick = () => { r.auto = !r.auto; draw(); };
      box.querySelectorAll("[data-pick]").forEach((n) => { n.onclick = () => {
        const k = n.dataset.pick, list = { days: AGES, maxMB: SIZES, every: OFTEN }[k], q = n.getBoundingClientRect(), set = (v) => { r[k] = v; draw(); };
        const own = async () => { const v = Number(String(await ask(k === "days" ? "Older than how many days?" : "How many MB at most?", k === "days" ? "Days" : "MB", String(r[k] || "")) || "").replace(",", ".")); if (v > 0) r[k] = v; if (box.isConnected) draw(); };
        menu([...list.map(([v, t]) => ["", t, () => set(v), "", v]), ...(k === "every" ? [] : [["", "Another number", own]])], q.right, q.bottom + 6, { checked: r[k] });
      }; });
      const due = $("[data-due]", box), ok = $("[data-ok]", box);
      if (!r.auto) due.textContent = s.rules.auto ? "Nothing will be deleted by itself any more." : "Switched off. Nothing is deleted by itself.";
      else { ok.disabled = true; call({ do: "try", rules: r }).then((d) => { if (!due.isConnected) return; ok.disabled = false; due.textContent = d.due.count ? `When you save, ${files(d.due.count)} (${size(d.due.bytes)}) will be deleted right away.` : r.days || r.maxMB ? "Nothing is old or large enough to be deleted now." : "Choose an age or a size, or nothing will ever be deleted."; }).catch((e) => { due.textContent = e.message; }); }
      ok.onclick = async () => { try { const d = await call({ do: "rules", rules: r }); s = d; r = { ...d.rules }; toast(d.deleted ? `Saved. ${files(d.deleted)} deleted.` : "Saved"); draw(); } catch (e) { toast(e.message); } };
    };
    return draw();
  }

  const row = (f) => `<div class="li data" data-file="${esc(f.file)}"><span>${esc(f.name)}<small>${new Date(f.saved * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}, ${size(f.bytes)}${f.raw ? ", raw data" : ""}. ${esc(f.credit)}</small></span>
    <button class="x${f.keep ? " on" : ""}" data-keep aria-pressed="${Boolean(f.keep)}" data-tip="${f.keep ? "Kept for good" : "Keep, never delete by itself"}" aria-label="Keep ${esc(f.name)}">${I("star")}</button><button class="x" data-bin data-tip="Delete" aria-label="Delete ${esc(f.name)}">${I("bin")}</button></div>`;
  const draw = () => {
    const coming = s.jobs.filter((j) => j.state === "coming");
    box.innerHTML = `<p class="lead">${s.files.length ? `${files(s.files.length)}, ${size(s.total)}. ${size(s.free)} are free on this disk.` : "Nothing is saved yet. Take something from Raw data, or press Save in a window with satellite pictures."}${s.rules.auto && s.due.count ? ` ${files(s.due.count)} will be deleted at the next look.` : ""}</p>
      <div class="btns"><button class="btn press" data-open>${I("library")}Open the folder</button></div>
      ${coming.map((j) => `<div class="li data"><span>${esc(j.name || "Asking the source")}<small>${j.of ? `${size(j.done)} of ${size(j.of)}` : size(j.done)}</small></span><button class="btn press" data-stop="${esc(j.id)}">Stop</button></div>`).join("")}<div class="list">${s.files.map(row).join("")}</div>`;
    $("[data-open]", box).onclick = () => call({ do: "open" }).catch((e) => toast(e.message));
    box.querySelectorAll("[data-stop]").forEach((n) => { n.onclick = () => call({ do: "cancel", what: n.dataset.stop }).catch(() => {}); });
  };
  box.onclick = async (e) => {
    const n = e.target.closest("[data-file]"); if (!n) return; const f = s.files.find((x) => x.file === n.dataset.file); if (!f) return;
    try {
      if (e.target.closest("[data-keep]")) { s = { ...s, ...await call({ do: "keep", file: f.file, keep: !f.keep }) }; draw(); }
      const bin = e.target.closest("[data-bin]");
      if (bin) { const q = bin.getBoundingClientRect(); menu([["bin", `Delete ${size(f.bytes)} for good`, async () => { try { s = { ...s, ...await call({ do: "delete", files: [f.file] }) }; draw(); } catch (x) { toast(x.message); } }]], q.right, q.bottom + 6, { title: f.name }); }
    } catch (x) { toast(x.message); }
  };
  draw();
  const again = async () => { if (!b.isConnected || mine !== drawing) return removeEventListener("antariksha:store", again); try { await fresh(); if (mine === drawing) draw(); } catch { /* next time */ } };
  addEventListener("antariksha:store", again);
}
