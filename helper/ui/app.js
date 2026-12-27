// Antariksha Helper: the page. All work happens in the engine; this only shows /api/state and sends choices.
"use strict";
const $ = (id) => document.getElementById(id);
const api = async (name, body) => {
  const r = await fetch(`api/${name}`, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) });
  const v = await r.json();
  if (!r.ok) throw new Error(v.error || "Something went wrong.");
  return v;
};
const size = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(n > 0 ? 1 : 0, Math.round(n / 1e3))} KB`;
const count = (n, one, many) => `${n.toLocaleString("en")} ${n === 1 ? one : many || one + "s"}`;
const time = (s) => s < 0 ? "–" : s < 60 ? "under 1 min" : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (text, run, cls = "") => { const b = el("button", `btn ${cls}`, text); b.type = "button"; b.onclick = () => run().catch(toast); return b; };
let toastTimer;
function toast(err) {
  $("toast").textContent = err.message || err; $("toast").hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 7000);
}

let opt = null, release = {}, folder = null, view = "";

// ── Views ──────────────────────────────────────────────────────────────────
function show(v) {
  if (v === view) return;
  view = document.body.dataset.view = v;
  document.querySelectorAll(".steps li").forEach((li) => li.dataset.step === v ? li.setAttribute("aria-current", "step") : li.removeAttribute("aria-current"));
  if (v === "setup") inspect();
  if (v === "done") python();
}

function theme(t) {
  document.documentElement.dataset.theme = t;
  $("theme").textContent = t === "day" ? "Night" : "Daylight";
}
$("theme").onclick = () => { const t = document.documentElement.dataset.theme === "day" ? "night" : "day"; theme(t); drawSky(); api("theme", { name: t }).catch(() => {}); };

// ── Steppers ───────────────────────────────────────────────────────────────
const steppers = [...document.querySelectorAll(".stepper")].map((box) => {
  const { field, min, max } = box.dataset, live = "live" in box.dataset;
  const less = el("button", "", "−"), out = el("output"), more = el("button", "", "+");
  less.type = more.type = "button"; less.ariaLabel = "Fewer"; more.ariaLabel = "More";
  box.append(less, out, more);
  const step = (d) => {
    opt[field] = Math.min(+max, Math.max(+min, opt[field] + d));
    steppers.forEach((s) => s());
    if (live) api("tune", { downloads: opt.downloads, unpacks: opt.unpacks }).catch(toast); else inspect();
  };
  less.onclick = () => step(-1); more.onclick = () => step(1);
  return () => { out.textContent = opt[field]; less.disabled = opt[field] <= +min; more.disabled = opt[field] >= +max; };
});

// ── 1. Set up ──────────────────────────────────────────────────────────────
const ZIP_NOTE = {
  ask: "The helper asks before it deletes anything. Until then the zips need extra space.",
  auto: "Each zip is deleted once its files are checked and in place. Needs the least space.",
  keep: "The zips stay in the program folder, so you can install again without downloading.",
};
// The release lists what can be left out of the Studio (choice.extra false) or added to it (true).
const switches = new Map(); let choiceKey = "", syncedFolder = "";
const on = (c) => c.extra ? opt.with.includes(c.id) : !opt.skip.includes(c.id);
function turn(c, yes) {
  const list = c.extra ? "with" : "skip";
  opt[list] = opt[list].filter((id) => id !== c.id);
  if (yes === c.extra) opt[list].push(c.id);
  for (const o of release.choices) {
    if (yes && o.id === c.needs && !on(o)) turn(o, true);
    if (!yes && o.needs === c.id && on(o) && !folder?.extras?.includes(o.id)) turn(o, false);
  }
}
function buildChoices() {
  const list = release.choices || [], key = list.map((c) => c.id).join();
  if (key === choiceKey) return;
  choiceKey = key; switches.forEach((s) => s.row.remove()); switches.clear();
  const known = (extra) => (id) => list.some((c) => c.id === id && c.extra === extra);
  opt.with = opt.with.filter(known(true)); opt.skip = opt.skip.filter(known(false)); // saved for another release
  for (const c of list) {
    const row = el("label", "choice"), box = el("input"), text = el("span"), note = el("em");
    box.type = "checkbox"; box.id = `choice-${c.id}`;
    box.onchange = () => { turn(c, box.checked); renderSetup(); inspect(); };
    text.append(el("b", "", c.title), el("small", "", c.note)); row.append(box, text, note);
    $(c.extra ? "extras" : "skipList").append(row); switches.set(c.id, { c, row, box, note });
  }
  $("skipBox").hidden = !list.some((c) => !c.extra);
}
function renderChoices(installed) {
  let out = 0, n = 0;
  for (const { c, box, note } of switches.values()) {
    const here = c.extra && !!folder?.extras?.includes(c.id);
    box.checked = here || on(c); box.disabled = here; // the helper never deletes what is there
    note.textContent = here ? "Installed" : size(c.bytes);
    if (!c.extra && !on(c)) { out += c.bytes; n++; }
  }
  $("coreSize").textContent = size(release.core - out);
  $("skipLine").textContent = n ? `${n} left out, saves ${size(out)}` : "Everything is included";
  $("skipNote").textContent = installed ? "Parts you switch off are no longer downloaded or updated. Files that are already here stay." : "You can add a part later: open the helper again and switch it on.";
}
let inspectTimer, inspectRun = 0;
function inspect(wait = 0) { clearTimeout(inspectTimer); inspectTimer = setTimeout(doInspect, wait); }
async function doInspect() {
  if (!opt || !release.version) return;
  const run = ++inspectRun;
  try { const f = await api("inspect", opt); if (run !== inspectRun) return;
    folder = f; renderSetup();
    if (syncedFolder === f.path || f.problem) return;
    syncedFolder = f.path; // a Studio that is already there says itself what was left out
    if (f.state === "managed" && f.skip.join() !== opt.skip.join()) { opt.skip = [...f.skip]; renderSetup(); inspect(); }
   } catch (e) { toast(e); }
}
function renderSetup() {
  $("zipNote").textContent = ZIP_NOTE[opt.zips];
  document.querySelector(`[name=zips][value=${opt.zips}]`).checked = true; // may have changed during the last run
  if (!release.version) { $("start").disabled = true; return; }
  $("apodSize").textContent = size(release.apod);
  const installed = folder?.state === "managed" || folder?.state === "existing";
  buildChoices(); renderChoices(installed);
  if (!folder) return;
  const f = folder, note = $("dirNote");
  const update = f.state === "managed" && f.version && f.version !== release.version;
  const complete = !update && f.state === "managed" && f.parts === 0;
  $("deepRow").hidden = !installed && f.state !== "resume";
  $("core").disabled = !installed; // the gallery needs the Studio
  if (!installed && !opt.core) { opt.core = $("core").checked = true; return inspect(); }
  let text = `Goes into ${f.path}. ${size(f.free)} free.`, tone = "";
  if (f.problem) [text, tone] = [f.problem, "bad"];
  else if (update) text = `Version ${f.version} is in ${f.path}. Only files that changed are downloaded; your settings and your own edits stay.`;
  else if (complete) text = `The Studio is already in ${f.path}. Check it to bring back deleted or missing files.`;
  else if (installed) text = `The Studio is already in ${f.path}. Files that are right stay as they are; only missing ones are downloaded.`;
  else if (f.state === "resume") text = `Some files are already in ${f.path}. They are checked and kept, and the rest is downloaded.`;
  if (!f.problem && f.found) text += ` ${count(f.found, "zip")} you already downloaded will be used.`;
  const tight = !f.problem && f.state === "new" && f.need > f.free;
  if (tight) tone = "warn";
  note.textContent = text; note.className = `note ${tone}`;
  $("need").textContent = f.problem ? "" : complete ? "Nothing to download unless files are missing."
    : tight ? `This needs about ${size(f.need)} free, but the drive has ${size(f.free)}.${opt.zips === "auto" ? " Choose another drive." : " Choose “Delete it” or another drive."}`
    : f.state === "existing" ? "The check shows how much is missing." : installed ? `Only missing files are downloaded, ${size(f.download)} at most.` : `${size(f.download)} to download. Needs about ${size(f.need)} free.`;
  $("need").className = tight ? "bad" : "";
  $("start").textContent = update ? `Update to ${release.version}` : complete ? "Check files" : installed ? "Check and complete" : f.state === "resume" ? "Continue" : "Start download";
  $("start").disabled = !!f.problem || (tight && opt.zips === "auto") || !(opt.core || opt.apod || opt.with.length);
}
$("dir").oninput = () => { opt.dir = $("dir").value; $("start").disabled = true; inspect(350); };
for (const k of ["core", "apod", "deep"]) $(k).onchange = () => { opt[k] = $(k).checked; inspect(); };
$("zipSeg").onchange = (e) => { opt.zips = e.target.value; inspect(); renderSetup(); };
$("browse").onclick = async () => {
  $("browse").disabled = true;
  try { const { dir } = await api("browse", opt); if (dir) { opt.dir = $("dir").value = dir; inspect(); } } catch (e) { toast(e); }
  $("browse").disabled = false;
};
$("form").onsubmit = async (e) => {
  e.preventDefault(); $("start").disabled = true;
  try { await api("start", { ...opt, dir: folder.path, replace: false }); opt.dir = $("dir").value = folder.path; await poll(); } catch (err) { toast(err); renderSetup(); }
};

// ── 2. Work ────────────────────────────────────────────────────────────────
const label = (p) => {
  const extra = switches.get(p.kind)?.c;
  if (!extra) return zipLabel(p);
  return p.name.startsWith(`${p.kind}-llama`) ? "Tara: the program that runs her" : p.kind === "originals" ? `${extra.title}: ${p.name.slice(10, -4)}` : extra.title;
};
const zipLabel = (p) => `${p.kind === "apod" ? "APOD gallery" : "Studio"} ${p.name.match(/(\d+)\.zip$/)?.[1].replace(/^0/, "") ?? ""}`;
function describe(p) {
  const pct = `${Math.floor(p.progress * 100)}%`;
  switch (p.phase) {
    case "unchecked": return ["Waiting for the file check", size(p.bytes), 0];
    case "comparing": return ["Checking the files you already have", p.progress ? pct : "", p.progress];
    case "queued": return [p.single ? `${count(p.missing, "missing file")} to restore` : p.done ? "Continues where it stopped" : "Waiting", p.single ? size(p.size) : size(p.bytes), p.done / p.size];
    case "downloading": return [p.single ? `Restoring single files, ${p.restored} done` : "Downloading", `${size(p.done)} of ${size(p.size)}`, p.done / p.size];
    case "checking": return ["Checking the zip that is already here", pct, p.progress];
    case "ready": return ["Downloaded and verified, waiting to unpack", size(p.bytes), 1];
    case "unpacking": return ["Unpacking with 7-Zip", pct, p.progress];
    case "failed": return [p.error, "Failed", 0];
  }
  const zip = { present: "zip still here", deleting: "deleting the zip", deleted: "zip deleted", yours: "your own zip was kept" }[p.zip];
  const what = p.left ? "Left out, as you chose" : p.restored ? `${count(p.restored, "file")} put in place` : "Already complete, nothing downloaded";
  return [zip ? `${what}, ${zip}` : what, size(p.bytes), 1];
}
const rows = new Map(); let ringKey = "";
function renderWork(j) {
  // rows are updated in place, so scrolling and the bars stay smooth
  const list = $("parts");
  if (rows.size !== j.parts.length || !j.parts.every((p) => rows.has(p.name))) {
    rows.clear(); list.replaceChildren();
    for (const p of j.parts) {
      const li = el("li"), name = el("b", "", label(p)), right = el("span"), line = el("div", "track-line"), bar = el("i"), text = el("small");
      line.append(bar); li.append(name, right, line, text); list.append(li); rows.set(p.name, { li, right, bar, text });
    }
  }
  for (const p of j.parts) {
    const r = rows.get(p.name), [text, right, f] = describe(p);
    r.li.className = p.phase; r.right.textContent = right; r.bar.style.transform = `scaleX(${f || 0})`;
    r.text.textContent = p.note && p.phase !== "failed" ? p.note : text;
  }
  rings(j.parts);
  const done = j.parts.filter((p) => p.phase === "installed").length, frac = j.total ? j.done / j.total : 0;
  const nowUnpacking = j.parts.some((p) => p.phase === "unpacking" || p.phase === "ready");
  $("pct").textContent = j.checking ? `${j.parts.length - j.checking}/${j.parts.length}` : j.total ? `${Math.floor(frac * 100)}%` : "";
  $("pctNote").textContent = j.checking ? "parts checked" : `${done} of ${j.parts.length} parts in place`;
  $("speed").textContent = j.speed > 1000 ? `${(j.speed / 1e6).toFixed(1)} MB/s` : "–";
  $("eta").textContent = j.checking ? "–" : time(j.eta);
  $("amount").textContent = `${size(j.done)} of ${size(j.total)}`; $("free").textContent = size(j.free);
  const title = j.state === "paused" ? "Paused" : j.state === "failed" ? "Some parts need another try" : j.checking ? "Checking the files you already have" : frac >= 1 && nowUnpacking ? "Unpacking" : "Downloading and unpacking";
  $("workTitle").textContent = title; $("pause").textContent = j.state === "running" ? "Pause" : j.state === "failed" ? "Try again" : "Continue";
  $("where").textContent = $("where").title = j.dir;
  banner($("banner"), j);
}
$("pause").onclick = async () => { $("pause").disabled = true; try { await api($("pause").textContent === "Pause" ? "pause" : "resume", {}); await poll(); } catch (e) { toast(e); } $("pause").disabled = false; };

function arc(r, from, to) {
  const p = (a) => `${(150 + r * Math.sin(a)).toFixed(2)} ${(150 - r * Math.cos(a)).toFixed(2)}`;
  return `M${p(from)}A${r} ${r} 0 ${to - from > Math.PI ? 1 : 0} 1 ${p(to)}`;
}
function rings(parts) {
  const g = $("rings"), key = parts.map((p) => p.name).join();
  if (key !== ringKey) {
    ringKey = key; g.replaceChildren();
    for (const [core, r] of [[true, 112], [false, 134]]) {
      const set = parts.filter((p) => (p.kind === "core") === core), total = set.reduce((n, p) => n + p.bytes, 0), pad = set.length > 1 ? 0.035 : 0.0001;
      let at = 0;
      for (const p of set) {
        const span = p.bytes / total * (2 * Math.PI - pad * set.length), s = document.createElementNS("http://www.w3.org/2000/svg", "g");
        for (const c of ["track", "fill"]) { const e = document.createElementNS("http://www.w3.org/2000/svg", "path"); e.setAttribute("class", c); e.setAttribute("d", arc(r, at, at + span)); e.setAttribute("pathLength", 1); s.append(e); }
        s.dataset.name = p.name; g.append(s); at += span + pad;
      }
    }
  }
  parts.forEach((p) => {
    const s = [...g.children].find((x) => x.dataset.name === p.name), f = describe(p)[2] || 0;
    s.setAttribute("class", p.phase); s.lastChild.setAttribute("stroke-dasharray", `${f} 2`); s.lastChild.style.display = f ? "" : "none";
  });
  const box = document.querySelector(".dial svg"); const mid = document.querySelector(".dial-mid");
  mid.style.top = `${box.offsetTop ?? box.getBoundingClientRect().top - box.parentElement.getBoundingClientRect().top}px`; mid.style.height = `${box.getBoundingClientRect().height}px`;
}

// The question about deleting zips, and problems that need the user.
let bannerKey = "";
function banner(box, j) {
  const failed = j.parts.filter((p) => p.phase === "failed").length;
  const ask = j.zips === "ask" && j.waiting > 0, space = j.blocked === "space";
  const key = [box.id, ask && j.waiting, space, failed, j.state].join();
  if (key === bannerKey) return; bannerKey = key;
  box.replaceChildren(); box.hidden = !(ask || space || (failed && j.state === "running")); box.classList.toggle("problem", space);
  if (box.hidden) return;
  const act = el("div", "actions");
  if (space) box.append(el("p", "", `The drive is almost full. ${ask ? "Delete the unpacked zips below, or free" : "Free"} some space and the helper continues by itself.`));
  if (ask) {
    box.append(el("p", "", `${count(j.waiting, "zip is", "zips are")} unpacked and checked. Delete ${j.waiting === 1 ? "it" : "them"} to free ${size(j.waitBytes)}?`));
    act.append(button(`Delete ${count(j.waiting, "zip")}`, async () => { await api("zips", { now: true }); await poll(); }, "accent"));
    if (j.state !== "done") act.append(button("Delete every zip once unpacked", async () => { opt.zips = "auto"; await api("zips", { zips: "auto" }); await poll(); }));
    act.append(button("Keep all zips", async () => { opt.zips = "keep"; await api("zips", { zips: "keep" }); await poll(); }));
  } else if (failed && !space) {
    box.append(el("p", "", `${count(failed, "part")} failed. The others go on.`)); act.append(button("Try again now", async () => { await api("resume", {}); await poll(); }));
  }
  if (act.children.length) box.append(act);
}

// ── 3. Done ────────────────────────────────────────────────────────────────
let otherKey = "";
function renderDone(j) {
  const nothing = !j.restored;
  $("doneTitle").textContent = j.updated ? `Updated to ${j.version}` : nothing ? "Everything is in place" : "Antariksha Studio is ready";
  $("doneLine").textContent = (nothing ? `All files of ${j.version} are there; nothing had to be downloaded.` : `${count(j.restored, "file was", "files were")} put in place${j.kept ? `, and ${count(j.kept, "part was", "parts were")} already complete` : ""}.`) + (j.backup ? ` Your own versions were saved in ${j.backup}.` : "") + (j.updated ? " If the Studio is open, close it and start it again." : "") + ` Folder: ${j.dir}`;
  banner($("doneBanner"), j);
  const key = `${j.otherCount}:${j.other[0]}`, box = $("otherBox");
  if (key === otherKey) return; otherKey = key;
  box.hidden = !j.otherCount; box.replaceChildren();
  if (!j.otherCount) return;
  const d = el("details"); d.append(el("summary", "", "Show the files"), el("pre", "", j.other.join("\n") + (j.otherCount > j.other.length ? `\n… and ${j.otherCount - j.other.length} more` : "")));
  const act = el("div", "actions");
  act.append(button("Put the release versions back", async () => { await api("start", { ...opt, dir: j.dir, core: j.parts.some((p) => p.kind === "core"), apod: j.parts.some((p) => p.kind === "apod"), replace: true }); await poll(); }));
  box.append(el("p", "", `${count(j.otherCount, "file differs", "files differ")} from the release and ${j.otherCount === 1 ? "was" : "were"} left alone. They may be newer, or changed by you. If the Studio misbehaves, put the release versions back. Copies of yours are saved first.`), d, act);
}
async function python() {
  const { version } = await api("python", {}).catch(() => ({ version: "?" }));
  const box = $("python"); box.hidden = !!version; box.replaceChildren();
  if (version) return;
  const act = el("div", "actions");
  act.append(button("Get Python", () => api("open", { name: "python" })), button("Check again", python));
  box.append(el("p", "", "The Studio needs Python 3.10 or newer, and this PC does not have it. Choose Python 3.14 to work without internet, and tick “Add python.exe to PATH”."), act);
}
$("credit").onclick = () => api("open", { name: "7zip" }).catch(toast);
$("launch").onclick = () => api("open", { name: "studio" }).catch(toast);
$("openFolder").onclick = () => api("open", { name: "folder" }).catch(toast);
$("shortcut").onclick = async () => { try { await api("shortcut", {}); $("shortcut").textContent = "Shortcut added"; $("shortcut").disabled = true; } catch (e) { toast(e); } };
$("again").onclick = async () => { try { await api("back", {}); await poll(); } catch (e) { toast(e); } };

// ── State ──────────────────────────────────────────────────────────────────
let misses = 0;
async function poll() {
  let s;
  try { s = await api("state"); misses = 0; } catch { if (++misses === 4) toast("The helper has stopped. Open it again to continue where it left off."); return; }
  if (!opt) {
    $("helperVersion").textContent = `Helper ${s.helper}.`;
    opt = { ...s.settings, replace: false, deep: false, skip: s.settings.skip || [], with: s.settings.with || [] }; theme(s.settings.theme || "night"); drawSky();
    $("dir").value = opt.dir; $("core").checked = opt.core; $("apod").checked = opt.apod;
    document.querySelector(`[name=zips][value=${opt.zips}]`).checked = true; steppers.forEach((f) => f());
  }
  if (s.release.version !== release.version || s.release.error !== release.error) {
    release = s.release;
    const line = $("releaseLine"); line.replaceChildren(); line.classList.toggle("bad", !!release.error);
    if (release.error) line.append(`${release.error}. Check your internet connection. `, button("Try again", () => api("retry", {})));
    else line.textContent = release.version ? `The latest release is ${release.version}.` : "Looking up the latest release…";
    renderSetup(); inspect();
  }
  const j = s.job;
  if (j.state === "idle") show("setup");
  else if (j.state === "done") { renderDone(j); show("done"); }
  else { show("work"); renderWork(j); }
}
(async function loop() { await poll(); setTimeout(loop, 500); })();

// ── Sky: the Studio's dotted orbits, drawn once ────────────────────────────
function drawSky() {
  const c = $("sky"), k = devicePixelRatio || 1, w = c.width = innerWidth * k, h = c.height = innerHeight * k, x = c.getContext("2d");
  const day = document.documentElement.dataset.theme === "day"; let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { x.fillStyle = day ? `rgba(63,80,112,${0.1 + rnd() * 0.25})` : `rgba(225,228,255,${0.15 + rnd() * 0.6})`; const r = (rnd() < 0.08 ? 1.3 : 0.7) * k; x.fillRect(rnd() * w, rnd() * h, r, r); }
  x.translate(w * 0.5, h * 0.56); x.rotate(-0.05);
  for (const [i, r] of [0.05, 0.09, 0.13, 0.19, 0.29, 0.41, 0.54, 0.68].entries()) {
    x.beginPath(); x.setLineDash([1.5 * k, (3 + i * 0.6) * k]); x.strokeStyle = day ? "rgba(63,80,112,.45)" : `rgba(190,180,220,${0.5 - i * 0.035})`; x.lineWidth = k; x.ellipse(0, 0, r * w, r * w * 0.36, 0, 0, 7); x.stroke();
  }
}
addEventListener("resize", drawSky);
