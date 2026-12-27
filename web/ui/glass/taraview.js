// The cards beside Tara's chat: pictures and data of what is being spoken about, and her plans. A card that nobody
// touched closes at the next message; one that was clicked or typed in stays. A plan is either an
// exploration (stops that can be changed, kept and started) or a flight between planets. engine/tara_plan.py works the
// flights out; here they are drawn, played, and laid into the 3D picture.
import { $, I, el, esc, toast, run, known, pickOne, slider, whole, frameWin, closeWin, ask as askLine } from "/ui/glass/shell.js";
import { clock } from "/ui/glass/clock.js";
import { helio } from "/ui/glass/turn.js";

const A = () => window.__antariksha, $$ = (s, n) => [...n.querySelectorAll(s)], DAY = 864e5;
const PLANETS = [["mercury", "Mercury", 87.97, "#b9b2a8"], ["venus", "Venus", 224.7, "#e8cf9a"], ["earth", "Earth", 365.26, "#6fb1ff"], ["mars", "Mars", 686.98, "#ff8a5c"], ["jupiter", "Jupiter", 4332.59, "#e0b98f"], ["saturn", "Saturn", 10759.22, "#ecd9a0"], ["uranus", "Uranus", 30688.5, "#9fe3e6"], ["neptune", "Neptune", 60182, "#7f9cff"]];
const planet = (id) => PLANETS.find((p) => p[0] === id), day = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const card = (key) => key?.startsWith("card:") ? A().getCards().find((c) => c.id === key.slice(5)) : null, plain = (t) => (t || "").replace(/\s*—\s*/g, ", ");
const long = (d) => d < 700 ? `${Math.round(d)} days` : `${(d / 365.25).toFixed(1)} years`;

const TITLES = { start: "Plans", object: "About", plan: "Exploration", route: "Flight", table: "Table", history: "Chat history" }, MOST = 3;
let does = {}, cards = [], here = null, host = null, now = { kind: "start" }, count = 0;
/** does: goKey, post, tell, tour, send, plans(), reload() from tara.js */
export function viewer(actions) { does = actions; }
const enter = (c) => { here = c; host = c.host; now = c.now; }, alive = () => (cards = cards.filter((c) => c.host.isConnected && !c.win.classList.contains("out")));
const shut = (c) => { closeWin(c.id); cards = cards.filter((x) => x !== c); if (here === c) here = host = null; };
/** Closes the cards that nobody used, or all of them. */
export function sweep(all) { for (const c of [...alive()]) if (all || !c.used) shut(c); }
/** Opens something as a new card beside the chat. */
export function pop(what) {
  for (const c of [...alive()]) if (!c.used || c.now.kind === "history" || cards.length >= MOST) shut(c);
  const id = `taracard${++count}`, body = frameWin(id, TITLES[what.kind] || "Tara", '<div class="tara viewer"></div>', 370, "tara"), win = body.closest(".win"), c = { id, win, host: $(".viewer", body), now: what, used: false };
  win.classList.add("clear", "taracard"); win.dataset.glass = "0";
  if (innerWidth > 760) {                                     // beside the chat, the next one beside that; without room for it a little higher on top
    const k = parseFloat(getComputedStyle(win).zoom) || 1, chat = document.querySelector(".chatwin:not(.gs-min)")?.getBoundingClientRect(), first = Math.min(chat ? chat.right / k + 14 : 100, innerWidth / k - 384);
    const n = cards.length, beside = first + n * 384; Object.assign(win.style, { left: `${Math.max(100, beside + 384 <= innerWidth / k ? beside : first)}px`, top: "auto", bottom: `${beside + 384 <= innerWidth / k ? 24 : 24 + n * 40}px`, maxHeight: "min(560px, 62vh)" });
  }
  cards.push(c); const mine = () => { if (here !== c && cards.includes(c)) enter(c); }, use = (e) => { if (!e.target.closest(".bar .x")) { mine(); c.used = true; } };
  win.addEventListener("pointerdown", use, true); win.addEventListener("keydown", use, true); win.addEventListener("click", mine, true); enter(c); draw();
}
/** Shows something else in the card that is in use, or in a new one. */
export function look(what) { if (!here || !alive().includes(here)) return pop(what); now = here.now = what; $(".bar h2", here.win).textContent = TITLES[what.kind]; draw(); }

function draw() {
  if (!host?.isConnected) return; const n = { start, object, plan, route, table, history }[now.kind](now), box = host.closest(".body"); host.replaceChildren(n); box.scrollTop = 0; n._after?.();
}
const pane = (html) => el(`<div>${html}</div>`), pic = (key) => { const c = card(key); return c?.imageUrl ? `style="background-image:url('${esc(c.imageUrl)}')"` : ""; };

// ── the first page: what she can plan, and the plans that were kept ───────
function start() {
  const kept = does.plans(), n = pane(`<p class="soft">Ask Tara for a plan, or make one here.</p>
    <div class="btns wrap"><button class="btn main press" data-new="flight">${I("craft")}Flight between planets</button><button class="btn press" data-new="trip">${I("star")}Exploration</button><button class="btn press" data-new="sky">${I("sky")}Tonight's sky</button></div>
    <h3>Kept</h3><div class="list">${kept.map((p, i) => `<div class="withsub"><button class="li" data-p="${i}">${I(p.kind === "route" ? "craft" : "star")}<span>${esc(p.name)}<small>${p.kind === "route" ? "Flight" : `${p.stops.length} stops`}</small></span></button><button class="x" data-x="${i}" aria-label="Remove ${esc(p.name)}" data-tip="Remove">${I("bin")}</button></div>`).join("") || '<p class="soft">No plans yet.</p>'}</div>`);
  $$("[data-new]", n).forEach((b) => { b.onclick = async () => {
    if (b.dataset.new === "flight") return fly({ worlds: ["earth", "mars"], after: new Date().toISOString().slice(0, 10), quick: false });
    if (b.dataset.new === "sky") return look(does.tonight());
    const wish = await askLine("Explore", "What would you like to explore?", "", "Plan it"); if (wish) does.send(`Plan an exploration: ${wish}`);
  }; });
  $$("[data-p]", n).forEach((b) => { b.onclick = () => reopen(kept[b.dataset.p]); });
  $$("[data-x]", n).forEach((b) => { b.onclick = async () => { try { await does.post("memory", { do: "plan-remove", name: kept[b.dataset.x].name }); await does.reload(); draw(); } catch (e) { does.tell(e); } }; });
  return n;
}
function reopen(p) {
  if (p.kind === "route") return fly(p, p.name);
  look({ kind: "plan", name: p.name, kept: true, stops: p.stops.map((s) => stopOf(s.key, s.text)).filter(Boolean) });
}
function stopOf(key, text = "") {
  const c = card(key), x = c ? { n: c.name, s: c.subtitle } : known.find(key); return x && { key, name: x.n, text: text || x.s || "", about: c?.about || "" };
}
async function keep(plan, button) {
  const name = await askLine("Keep this plan", "Name", plan.name, "Keep"); if (!name) return;
  try { await does.post("memory", { do: "plan-save", plan: { ...plan, name } }); await does.reload(); now.name = name; toast(`Kept: ${name}`); draw(); } catch (e) { does.tell(e); }
}

// ── all planets, or the moons of one, with their numbers ──
function table(t) {
  const n = pane(`<h2>${esc(t.name)}</h2><div class="list">${t.rows.map((r) => `<button class="li" data-k="${esc(r.key)}"><span>${esc(r.name)}<small>${r.facts.map(esc).join("<br>")}</small></span>${I("go")}</button>`).join("")}</div>`);
  $$("[data-k]", n).forEach((b) => { b.onclick = () => does.goKey(b.dataset.k); }); return n;
}

// ── the chats that were kept ──────────────────────────────
function history() {
  const n = pane(`<input class="field" type="search" placeholder="Search your chats" aria-label="Search your chats" maxlength="80"><div class="list chats"></div><div class="foot"></div>`), list = $(".chats", n), foot = $(".foot", n), field = $("input", n); let wait = 0, turn = 0;
  const when = (t) => { const d = new Date(t * 1000), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / DAY); return days <= 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); };
  const act = async (body) => { try { await does.post("chats", body); await show(); } catch (e) { does.tell(e); } };
  async function show() {
    const mine = ++turn; let d; try { d = await does.post("chats", { do: "list", q: field.value }); } catch (e) { list.innerHTML = `<p class="soft">${esc(e.message)}</p>`; return; } if (mine !== turn) return;
    let last = ""; list.innerHTML = d.chats.map((c) => { const w = when(c.last), h = w === last ? "" : `<h3>${w}</h3>`; last = w; return `${h}<div class="withsub"><button class="li" data-c="${c.id}" aria-pressed="${c.id === does.nowChat()}"><span>${esc(c.title)}<small>${new Date(c.last * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}, ${c.lines} messages</small></span></button><button class="x" data-x="${c.id}" aria-label="Delete the chat ${esc(c.title)}" data-tip="Delete">${I("bin")}</button></div>`; }).join("") || `<p class="soft">${field.value ? "No chat has these words." : "No chats yet."}</p>`;
    foot.innerHTML = `<button class="row tap" role="switch" data-keep aria-checked="${d.keep}"><span>Keep new chats<small>Only on this PC: ${esc(d.file)}</small></span><span class="switch"></span></button>${d.all ? `<div class="btns"><button class="btn press" data-all>${I("bin")}Delete all chats</button></div>` : ""}`;
    $$("[data-c]", list).forEach((b) => { b.onclick = () => does.openChat(b.dataset.c); });
    $$("[data-x]", list).forEach((b) => { b.onclick = async () => { const own = b.dataset.x === does.nowChat(); await act({ do: "remove", id: b.dataset.x }); if (own) { does.newChat(); pop({ kind: "history" }); } }; });
    $("[data-keep]", foot).onclick = () => act({ do: "keep", on: !d.keep });
    $("[data-all]", foot)?.addEventListener("click", async (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.lastChild.data = "Press again to delete all of them"; return; } await act({ do: "clear" }); does.newChat(); pop({ kind: "history" }); });
  }
  field.oninput = () => { clearTimeout(wait); wait = setTimeout(show, 200); }; show(); return n;
}

// ── data and pictures ─────────────────────────────────────
function object({ keys, sum, extra }) {
  const cs = keys.map(card).filter(Boolean);
  if (!cs.length) { const x = known.find(keys[0]); if (!x) return start(); const n = pane(`<h2>${esc(x.n)}</h2><p class="soft">${esc(x.s || "")}</p><div class="btns"><button class="btn main press" data-go>${I("go")}Go there</button></div>`); $("[data-go]", n).onclick = () => does.goKey(keys[0]); return n; }
  if (cs.length > 1) return beside(cs, sum);
  const c = cs[0], o = A().getObjects().find((x) => `solar/${x.id}` === c.id), pictures = [...new Set([c.imageUrl, o?.imageUrl].filter(Boolean))], m = c.mediaMetadata || {}, world = c.id.split("/")[1], flight = c.category === "Moon" || planet(world) && world !== "earth";
  const n = pane(`${pictures.length ? `<button class="photo" aria-label="Fill the screen with this picture"><img src="${esc(pictures[0])}" alt="${esc(m.title || c.name)}"></button><p class="soft credit"></p>${pictures.length > 1 ? `<div class="strip">${pictures.map((p, i) => `<button data-i="${i}" aria-label="Picture ${i + 1}" aria-pressed="${!i}" style="background-image:url('${esc(p)}')"></button>`).join("")}</div>` : ""}` : ""}
    <h2>${esc(c.name)}</h2><p class="soft">${esc(plain(c.subtitle))}</p>${sum ? `<p class="sumline">${esc(sum)}</p>` : ""}
    <div class="btns wrap"><button class="btn main press" data-go>${I("go")}Go there</button>${flight ? `<button class="btn press" data-fly>${I("craft")}Plan a flight</button>` : ""}<button class="btn press" data-trip>${I("star")}Plan an exploration</button></div>
    <dl class="data">${Object.entries(c.metrics || {}).map(([k, v]) => `<div><dt>${esc(k[0].toUpperCase() + k.slice(1))}</dt><dd>${esc(plain(String(v)))}</dd></div>`).join("")}</dl>
    <ul class="points">${(c.keyFacts || []).map((f) => `<li>${esc(plain(f))}</li>`).join("")}</ul>
    ${c.relatedIds?.length ? `<h3>Related</h3><div class="pics">${c.relatedIds.slice(0, 8).map((id) => [id, card(`card:${id}`)]).filter((x) => x[1]).map(([id, r]) => `<button data-r="card:${esc(id)}">${r.imageUrl ? `<img src="${esc(r.imageUrl)}" alt="" loading="lazy">` : ""}${esc(r.name)}</button>`).join("")}</div>` : ""}<p class="soft">Sources: ${esc(c.factSources || "the Studio's cards")}</p>`);
  const img = $(".photo img", n), credit = (i) => { $(".credit", n).textContent = pictures[i] === c.imageUrl ? [m.title, m.credit].filter(Boolean).join(". ") : "Map of the surface, as used on the 3D globe"; };
  if (img) { credit(0); $(".photo", n).onclick = () => whole($(".photo", n)); img.onerror = () => { $(".photo", n)?.remove(); $(".credit", n)?.remove(); }; }
  $$("[data-i]", n).forEach((b) => { b.onclick = () => { img.src = pictures[b.dataset.i]; credit(b.dataset.i); $$("[data-i]", n).forEach((x) => x.setAttribute("aria-pressed", x === b)); }; });
  $("[data-go]", n).onclick = () => does.goKey(keys[0]); $("[data-trip]", n).onclick = () => does.send(`Plan an exploration: ${c.name}`);
  $("[data-fly]", n)?.addEventListener("click", () => planet(world) ? fly({ worlds: ["earth", world], after: new Date().toISOString().slice(0, 10), quick: false }) : does.send(`Plan a flight to ${c.name}`));
  $$("[data-r]", n).forEach((b) => { b.onclick = () => look({ kind: "object", keys: [b.dataset.r] }); }); return n;
}
function beside(cs, sum) {
  const rows = [...new Set(cs.flatMap((c) => Object.keys(c.metrics || {})))], n = pane(`<h2>${cs.map((c) => esc(c.name)).join(" and ")}</h2>${sum ? `<p class="sumline">${esc(sum)}</p>` : ""}<div class="scroll"><table class="beside"><thead><tr><th></th>${cs.map((c, i) => `<th><button data-c="${i}"><span class="photo" ${pic(`card:${c.id}`)}></span>${esc(c.name)}</button></th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr><th>${esc(r[0].toUpperCase() + r.slice(1))}</th>${cs.map((c) => `<td>${esc(plain(String(c.metrics?.[r] ?? "")))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
  $$("[data-c]", n).forEach((b) => { b.onclick = () => look({ kind: "object", keys: [`card:${cs[b.dataset.c].id}`] }); }); return n;
}

// ── an exploration ────────────────────────────────────────
function plan(p) {
  const n = pane(`${p.sky ? '<p class="soft">Seen from your place, to the eye alone</p>' : ""}<h2>${esc(p.name)}</h2><p class="soft">${p.stops.length} stops, about ${Math.max(1, Math.round(p.stops.length * 40 / 60))} minutes by itself.</p>
    <div class="btns wrap"><button class="btn main press" data-start ${p.stops.length ? "" : "disabled"}>${I("play")}Start</button>${p.sky ? "" : `<button class="btn press" data-keep>${I("save")}Keep</button>`}<button class="btn press" data-all>All plans</button></div>
    ${p.own ? '<p class="soft">Tara chose these places. The reasons are in the words of the language model, so they may be wrong.</p>' : ""}<ol class="stops">${p.stops.map((s, i) => `<li><button class="stop" data-s="${i}"><i ${pic(s.key)}>${i + 1}</i><span>${esc(s.name)}<small>${esc(plain(s.text))}</small></span></button>${p.sky ? "" : `<button class="x" data-up="${i}" aria-label="${esc(s.name)}: one place earlier" data-tip="Earlier" ${i ? "" : "disabled"}>${I("down")}</button><button class="x" data-x="${i}" aria-label="Leave out ${esc(s.name)}" data-tip="Leave out">${I("bin")}</button>`}</li>`).join("")}</ol>
    ${p.sky ? "" : `<form class="add"><input class="field" placeholder="Add a stop, for example Titan" aria-label="Add a stop" maxlength="80" autocomplete="off"><button class="btn sq press" aria-label="Add">${I("plus")}</button></form><div class="list hits"></div>`}`);
  $("[data-start]", n).onclick = () => does.tour(p); $("[data-all]", n).onclick = () => look({ kind: "start" });
  $("[data-keep]", n)?.addEventListener("click", () => keep({ name: p.name, stops: p.stops.map(({ key, text }) => ({ key, text })) }));
  $$("[data-s]", n).forEach((b) => { b.onclick = () => { const s = p.stops[b.dataset.s]; s.go ? s.go() : does.goKey(s.key); }; });
  $$("[data-x]", n).forEach((b) => { b.onclick = () => { const i = Number(b.dataset.x), [gone] = p.stops.splice(i, 1); draw(); toast(`${gone.name} left out`, "Undo", () => { p.stops.splice(i, 0, gone); draw(); }); }; });
  $$("[data-up]", n).forEach((b) => { b.onclick = () => { const i = Number(b.dataset.up); p.stops.splice(i - 1, 0, ...p.stops.splice(i, 1)); draw(); }; });
  const f = $("form", n); if (f) f.onsubmit = async (e) => {
    e.preventDefault(); const q = $("input", f).value.trim(); if (!q) return; const w = q.toLowerCase(), all = A().getCards(), hits = [...all.filter((c) => c.name.toLowerCase() === w), ...all.filter((c) => c.name.toLowerCase().startsWith(w))].map((c) => `card:${c.id}`);
    const list = [...new Set([...hits, ...(hits.length ? [] : await does.byMeaning(q))])].map((k) => stopOf(k)).filter(Boolean).slice(0, 5), add = (s) => { p.stops.push(s); draw(); };
    if (hits.length === 1 || (list[0] && list[0].name.toLowerCase() === w)) return add(list[0]);
    const box = $(".hits", n); box.innerHTML = list.map((s, i) => `<button class="li" data-h="${i}"><span>${esc(s.name)}<small>${esc(s.text)}</small></span>${I("plus")}</button>`).join("") || '<p class="soft">I found nothing like that.</p>'; $$("[data-h]", box).forEach((b) => { b.onclick = () => add(list[b.dataset.h]); });
  };
  return n;
}

// ── a flight ──────────────────────────────────────────────
export async function fly(wish, name) {
  try { const r = await does.post("route", wish); look({ ...r, kind: "route", ...(name ? { name } : {}) }); return r; } catch (e) { does.tell(e); return null; }
}
/** Where the spacecraft is at a moment: on a flight, or with the world where it waits. */
function craft(r, t) {
  for (const l of r.legs) {
    const a = Date.parse(l.leave), b = Date.parse(l.arrive); if (t < a) return helio(l.from, t); if (t > b) continue;
    const f = (t - a) / (b - a) * (l.path.length - 1), i = Math.min(l.path.length - 2, Math.floor(f)), k = f - i; return l.path[i].map((v, j) => v + (l.path[i + 1][j] - v) * k);
  } return helio(r.legs.at(-1).to, t);
}
function route(r) {
  const from = Date.parse(r.legs[0].leave), to = Date.parse(r.legs.at(-1).arrive), change = (o) => fly({ worlds: r.worlds, after: r.after, quick: r.quick, notes: r.notes, ...o });
  const n = pane(`<h2>${esc(r.name)}</h2>${r.notes.map((t) => `<p class="soft">${esc(t)}</p>`).join("")}
    <div class="worldsrow">${r.worlds.map((w, i) => `<button class="sel press" data-w="${i}" aria-label="${i ? "Stop" : "Start"}">${esc(planet(w)[1])}${I("down")}</button>`).join('<span aria-hidden="true">to</span>')}${r.worlds.length < 5 ? `<button class="btn sq press" data-more aria-label="Add a planet" data-tip="Add a planet">${I("plus")}</button>` : ""}</div>
    <div class="worldsrow"><label>Not before <input class="field" type="date" min="1900-01-01" max="2100-12-31" value="${r.after}"></label><div class="seg" role="group" aria-label="What matters">${[[false, "Least fuel"], [true, "Quicker"]].map(([v, t]) => `<button data-q="${v}" aria-pressed="${r.quick === v}">${t}</button>`).join("")}</div></div>
    <div class="map"><canvas aria-label="Drawing of the flight around the Sun"></canvas></div><div class="step"><button class="btn sq press" data-play aria-label="Play the flight">${I("play")}</button><div class="slide" role="slider" tabindex="0" aria-label="Day of the flight" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="0" style="--v:0"></div><output></output></div>
    ${r.legs.map((l) => `<dl class="data"><div><dt>${planet(l.from)[1]} to ${planet(l.to)[1]}</dt><dd>${long(l.days)}</dd></div><div><dt>Leave</dt><dd>${day(l.leave)}</dd></div><div><dt>Arrive</dt><dd>${day(l.arrive)}</dd></div><div><dt>Speed-up to leave orbit</dt><dd>${l.out} km/s</dd></div><div><dt>Braking to stay there</dt><dd>${l.in} km/s</dd></div>${l.far ? `<div><dt>Radio to Earth on arrival</dt><dd>${(l.far * 8.3167).toFixed(0)} min one way</dd></div>` : ""}</dl>`).join("")}
    <div class="btns wrap"><button class="btn main press" data-space>${I("go")}Show it in space</button><button class="btn press" data-keep>${I("save")}Keep</button><button class="btn press" data-all>All plans</button>${path3 ? `<button class="btn press" data-off>${I("x")}Remove the path</button>` : ""}</div>
    <p class="soft">For learning, not for a real launch. Each flight is one curve around the Sun with no boost from other planets${r.legs.length > 1 ? ", and at least 30 days are spent at every stop" : ""}. Dates are right to a few days.</p>`);
  const cv = $("canvas", n), bar = $(".slide", n), out = $("output", n), play = $("[data-play]", n); let at = 0, going = 0;
  const show = () => { bar.style.setProperty("--v", at); bar.setAttribute("aria-valuenow", Math.round(at * 1000)); out.textContent = day(from + at * (to - from)); map(cv, r, from + at * (to - from)); };
  slider(bar, (f) => { at = f; show(); });
  play.onclick = () => {
    going = going ? 0 : performance.now(); play.innerHTML = I(going ? "pause" : "play"); if (at >= 1) at = 0; let last = going;
    (function step(t) { if (!going || !cv.isConnected) return; at = Math.min(1, at + Math.max(0, t - last) / 12000); last = t; show(); if (at < 1) requestAnimationFrame(step); else { going = 0; play.innerHTML = I("play"); } })(last);
  };
  $$("[data-w]", n).forEach((b) => { const i = Number(b.dataset.w); b.onclick = () => pickOne(b, [...PLANETS.map((p) => [p[0], p[1]]), ...(r.worlds.length > 2 && i ? [["", "Leave this one out"]] : [])], r.worlds[i], (v) => { const w = [...r.worlds]; v ? w[i] = v : w.splice(i, 1); change({ worlds: w, notes: [] }); }); });
  $("[data-more]", n)?.addEventListener("click", (e) => pickOne(e.currentTarget, PLANETS.filter((p) => p[0] !== r.worlds.at(-1)).map((p) => [p[0], p[1]]), "", (v) => change({ worlds: [...r.worlds, v] })));
  $("[type=date]", n).onchange = (e) => { if (e.currentTarget.value) change({ after: e.currentTarget.value }); }; $$("[data-q]", n).forEach((b) => { b.onclick = () => change({ quick: b.dataset.q === "true" }); });
  $("[data-space]", n).onclick = () => inSpace(r); $("[data-keep]", n).onclick = () => keep({ name: r.name, worlds: r.worlds, after: r.after, quick: r.quick }); $("[data-all]", n).onclick = () => look({ kind: "start" }); $("[data-off]", n)?.addEventListener("click", () => { clear(); draw(); });
  n._after = () => { show(); new ResizeObserver(() => cv.isConnected && show()).observe(cv); }; return n;
}
/** The flight from above. With far planets the distances are drawn closer together, or the near ones would vanish. */
function map(cv, r, t) {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w) return; cv.width = w * d; cv.height = h * d; const c = cv.getContext("2d"); c.scale(d, d);
  const used = PLANETS.filter((p) => r.worlds.includes(p[0]) || p[0] === "earth"), rim = Math.max(...used.map((p) => Math.hypot(...helio(p[0], t))), ...r.legs.flatMap((l) => l.path.map((q) => Math.hypot(q[0], q[1])))), squeeze = rim > 6 ? 0.55 : 1, big = Math.min(w, h) / 2 - 26;
  const xy = (p) => { const far = Math.hypot(p[0], p[1]) || 1e-9, k = big * (far / (rim * 1.04)) ** squeeze / far; return [w / 2 + p[0] * k, h / 2 - p[1] * k]; };
  const line = (ps, colour, wide, dash = []) => { c.beginPath(); ps.forEach((p, i) => c[i ? "lineTo" : "moveTo"](...xy(p))); c.strokeStyle = colour; c.lineWidth = wide; c.setLineDash(dash); c.stroke(); c.setLineDash([]); };
  const dot = (p, colour, size, text) => { const [x, y] = xy(p); c.beginPath(); c.arc(x, y, size, 0, 7); c.fillStyle = colour; c.fill(); if (text) { c.font = "600 13px Anek, sans-serif"; c.lineWidth = 4; c.strokeStyle = "#060a14"; c.strokeText(text, x + size + 5, y + 4); c.fillStyle = "#e9eefb"; c.fillText(text, x + size + 5, y + 4); } };
  for (const p of used) line(Array.from({ length: 121 }, (_, i) => helio(p[0], t + (i / 120) * p[2] * DAY)), `${p[3]}55`, 1.2);
  for (const l of r.legs) line(l.path, "#ffc45766", 2, [5, 5]);
  for (const l of r.legs) { const a = Date.parse(l.leave), b = Date.parse(l.arrive); if (t > a) { const upto = Math.floor(Math.min(1, (t - a) / (b - a)) * (l.path.length - 1)); line([...l.path.slice(0, upto + 1), ...(t < b ? [craft(r, t)] : [])], "#ffc457", 2.6); } }
  dot([0, 0, 0], "#ffe08a", 7); for (const p of used) dot(helio(p[0], t), p[3], 5, p[1]); dot(craft(r, t), "#fff", 4);
  if (squeeze < 1) { c.font = "12px Anek, sans-serif"; c.fillStyle = "#9fabc4"; c.fillText("Distances drawn closer together", 10, h - 8); }
}

// ── the flight in the 3D picture ──────────────────────────
let path3 = null;
function clear() { const S = A().scene?.studio?.(); if (path3) { path3.stop(); S?.worldGroup.remove(path3.root); path3.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); S?.setExtraLabels("flight", []); path3 = null; } }
function inSpace(r) {
  const S = A().scene?.studio?.(); if (!S) return toast("The 3D picture is not ready yet"); clear(); const { THREE } = S, root = new THREE.Group(), at = ([x, y, z]) => new THREE.Vector3(x, z, -y); root.name = "tara-flight";
  for (const l of r.legs) root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(l.path.map(at)), new THREE.LineBasicMaterial({ color: "#ffc457", transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })));
  const dot = new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]), new THREE.PointsMaterial({ color: "#ffffff", size: 9, sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false })); root.add(dot); dot.frustumCulled = false;
  S.worldGroup.add(root); const place = () => { dot.position.copy(at(craft(r, +clock.date))); }; place();
  const marks = r.legs.flatMap((l, i) => [{ key: `flight:a${i}`, name: `Leave ${planet(l.from)[1]}`, type: day(l.leave), position: at(l.path[0]), priority: 1, keepR: 12 }, { key: `flight:b${i}`, name: `Reach ${planet(l.to)[1]}`, type: day(l.arrive), position: at(l.path.at(-1)), priority: 1, keepR: 12 }]);
  path3 = { root, stop: S.addFrameHook(place) }; run("act:home"); S.setExtraLabels("flight", marks); clock.set(Date.parse(r.legs[0].leave) + DAY / 2); does.away();
  const wide = Math.max(...r.legs.flatMap((l) => l.path.map((p) => Math.hypot(...p)))); setTimeout(() => S.flyTo(new THREE.Vector3(0, wide * 2.3, wide * 1.3), new THREE.Vector3(0, 0, 0), 1800), 350);
  toast("Move the timeline to follow the flight", "Remove the path", clear);
}
