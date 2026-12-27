// Tara, the smart engine of the Studio: her window (ask, for you, learn, my setups, memory), the one question at the
// first start, notes about events, and search by meaning. engine/tara.py does the thinking on this PC. What she
// decides is carried out here with the program's own buttons, and every change of an option can be undone.
import { $, I, el, esc, clamp, frameWin, closeWin, shrink, toast, run, options, known, ask as askLine } from "/ui/glass/shell.js";
import { clock } from "/ui/glass/clock.js";
import { direction, heightOf } from "/ui/glass/place.js";
import { size } from "/ui/glass/store.js";
import { hush, listen, listening, speak, spectrum, stopListening } from "/ui/glass/taravoice.js";

const A = () => window.__antariksha, S = () => window.__antarikshaStudio, $$ = (s, n) => [...n.querySelectorAll(s)], later = (ms) => new Promise((ok) => setTimeout(ok, ms));
const HEAD = { "Content-Type": "application/json" }, DAY = 864e5;
const get = async (part, q) => { const r = await fetch(`/api/tara/${part}${q ? "?" + new URLSearchParams(q) : ""}`), d = await r.json(); if (!r.ok || d.error) throw new Error(d.error || "Tara did not answer."); return d; };
const post = async (part, body) => { const r = await fetch(`/api/tara/${part}`, { method: "POST", headers: HEAD, body: JSON.stringify(body) }), d = await r.json(); if (!r.ok || d.error) throw new Error(d.error || "Tara did not answer."); return d; };
const tell = (e) => toast(e.message);

// ── names in other languages and spellings (the same rules as fold() in engine/tara_find.py) ─
export const otherNames = {};
export function fold(t) {
  return t.toLowerCase().replaceAll("’", "'").normalize("NFC").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replaceAll("\u0901", "\u0902").replaceAll("\u093c", "")
    .replace(/aa+/g, "a").replace(/ee+/g, "i").replace(/oo+/g, "u").replace(/[^\p{L}\p{N}_\u0900-\u097f+]+/gu, " ").trim();
}

// ── what Tara keeps ───────────────────────────────────────
/** learn: null until the person has answered. ask, find: are her two models here? */
const mind = { learn: null, notes: null, daily: false, chip: "auto", ask: false, find: false };
let memory = {}, filesNow = {};
async function load() {
  const d = await (await fetch("/api/tara")).json(); if (d.error) throw new Error(d.error);
  memory = d.memory; filesNow = d.files; Object.assign(mind, { learn: memory.learn, notes: memory.notes, chip: memory.chip, ask: d.files.ask.ready, find: d.files.find.ready }); return d;
}
async function setMind(key, v) {
  mind[key] = v;
  try {
    if (key === "daily") { const r = await fetch("/api/studio/updates", { method: "POST", headers: HEAD, body: JSON.stringify({ action: "settings", auto: v }) }); if (!r.ok) throw new Error("This could not be changed."); } else if (key === "chip") { await post("memory", { do: "chip", chip: v }); await post("stop", {}); } else await post("memory", { do: "allow", [key]: v });
  } catch (e) { tell(e); }
}

// ── search by meaning ─────────────────────────────────────
let sent = "", wait = 0;
async function teach() {
  const lines = known.lines(), mark = `${lines.length}|${mind.find}`; if (mark === sent) return; sent = mark;
  await post("corpus", { items: lines }).catch(() => { sent = ""; });
}
/** Keys of what is meant, the nearest first. Waits until the typing pauses. */
export async function byMeaning(t) {
  const mine = ++wait; await later(220); if (mine !== wait) return [];
  try { await teach(); return (await post("find", { q: t, limit: 12 })).hits.map((h) => h.key); } catch { return []; }
}
export const wantsTara = (t) => /\s/.test(t) && t.length > 6;

// ── opening things, and undoing changes ───────────────────
function goKey(key) {
  shrink("tara");                                             // she fills the screen, so she makes room for what is shown
  if (key.startsWith("sat:")) return satellite(key.slice(4));
  const x = known.find(key); if (x) return x.run();
  if (key.startsWith("mission:")) return S().missions.follow(key.slice(8));
  if (key.startsWith("card:")) return A().selectCard(key.slice(5));
}
function satellite(id) {
  const seen = () => A().getMode() === "satellites" && (A().getRecords() || []).some((r) => r.id === id);
  A().setSatelliteFilter({ country: "", use: "", orbit: "", user: "", since: "" });
  if (A().getMode() !== "satellites") run("act:satellites"); if (seen()) return A().selectSatellite(id);
  const on = () => { if (seen()) { removeEventListener("antariksha:satellites", on); A().selectSatellite(id); } }; addEventListener("antariksha:satellites", on); setTimeout(() => removeEventListener("antariksha:satellites", on), 20000); A().setSatelliteGroup("");
}
/** Set several options and offer the way back. Gives the words for what changed. */
function change(values, title) {
  const before = {}, said = [];
  for (const [id, v] of Object.entries(values)) {
    const x = options.get(id); if (!x || x.t === "btn") continue; const was = options.now(id); let to = v;
    if (typeof v === "string" && /^[+-]\d/.test(v)) to = Number(clamp(Number(was) + Number(v), x.min, x.max).toFixed(2));
    if (x.o && !x.o.some((o) => String(o[0]) === String(to))) continue;
    if (String(was) === String(to)) continue; before[id] = was; options.set(id, to); said.push(`${x.n}: ${options.word(id, to)}`);
  }
  if (said.length) toast(title || (said.length === 1 ? said[0] : `${said.length} options changed`), "Undo", () => { for (const [id, v] of Object.entries(before)) options.set(id, v); toast("As it was before"); });
  return { said, before };
}

// ── the window ────────────────────────────────────────────
const TABS = [["ask", "Ask"], ["you", "For you"], ["learn", "Learn"], ["sets", "My setups"], ["memory", "Memory"]];
let at = "ask", box = null, draw = 0;
export async function tara(tab, question) {
  if (TABS.some((t) => t[0] === tab)) at = tab;
  const b = frameWin("tara", "Tara", `<div class="tabs" role="tablist">${TABS.map(([id, n]) => `<button role="tab" data-t="${id}" aria-selected="${id === at}">${n}</button>`).join("")}</div><div class="tara"></div>`, 640, "tara");
  b.closest(".win").classList.add("full"); box = $(".tara", b); $$("[data-t]", b).forEach((t) => { t.onclick = () => { at = t.dataset.t; paint(); }; });
  try { await load(); } catch (e) { box.innerHTML = `<p class="lead">${esc(e.message)}</p>`; return b; }
  await paint(); if (question) send(question); return b;
}
async function paint() {
  if (!box?.isConnected) return; const turn = ++draw;
  $$("[data-t]", box.parentNode).forEach((t) => { t.setAttribute("aria-selected", t.dataset.t === at); if (t.dataset.t === at) t.scrollIntoView({ block: "nearest", inline: "center" }); });
  box.innerHTML = '<p class="lead">One moment…</p>';
  try { const page = await { ask: askPage, you: youPage, learn: learnPage, sets: setsPage, memory: memoryPage }[at](); if (turn !== draw || !box.isConnected) return; box.replaceChildren(page); page._after?.(); box.parentNode.scrollTop = 0; } catch (e) { if (turn === draw) box.innerHTML = `<p class="lead">${esc(e.message)}</p>`; }
}
const page = (html) => el(`<div>${html}</div>`), li = (key, name, small, icon = "go") => `<button class="li" data-go="${esc(key)}"><span>${esc(name)}${small ? `<small>${esc(small)}</small>` : ""}</span>${I(icon)}</button>`;
const bindGo = (n) => $$("[data-go]", n).forEach((b) => { b.onclick = () => goKey(b.dataset.go); });

// ── her two downloads ─────────────────────────────────────
const NEED = { find: ["Search by meaning", "Finds “moon with methane lakes” without the name. Works in English, Hindi and Hinglish."], ask: ["Ask in your own words", "The language model Qwen3.5 4B and the program that runs it. She then answers with no internet."], hear: ["Speak to Tara", "A speech model for Hindi, English and other languages. What you say stays on this PC."] };
function download(what) {
  const n = el('<div class="need"></div>'); let timer = 0;
  const show = () => {
    const f = filesNow[what], j = f.job, coming = j?.state === "coming";
    n.innerHTML = f.ready ? `<div class="row"><span>${NEED[what][0]}<small>Ready, ${size(f.bytes)} on this PC</small></span><button class="btn press" data-do="remove">${I("bin")}Remove</button></div>`
      : `<h3>${NEED[what][0]}</h3><p>${NEED[what][1]}</p>${coming ? `<div class="prog"><i style="width:${(100 * j.done / f.bytes).toFixed(1)}%"></i></div><p class="soft">${esc(j.note || `${size(j.done)} of ${size(f.bytes)}`)}</p>` : j?.state === "failed" ? `<p class="soft">${esc(j.error)}</p>` : ""}<div class="btns"><button class="btn ${coming ? "" : "main"} press" data-do="${coming ? "cancel" : "get"}">${coming ? "Stop" : `${I("get")}Download, ${size(f.bytes)}`}</button></div>`;
    $("[data-do]", n).onclick = async (e) => {
      const act = e.currentTarget.dataset.do;
      try { await post("files", { what, do: act }); await load(); show(); if (act === "get") watch(); if (act === "remove") { sent = ""; toast("Removed from this PC"); } } catch (x) { tell(x); }
    };
  };
  const watch = () => { clearInterval(timer); timer = setInterval(async () => { if (!n.isConnected) return clearInterval(timer); try { await load(); } catch { return; } if (filesNow[what].job?.state === "coming") return show(); clearInterval(timer); if (filesNow[what].ready) { toast(`${NEED[what][0]}: ready`); if (what === "find") teach(); if (at === "ask") return paint(); } show(); }, 900); };
  show(); if (filesNow[what].job?.state === "coming") setTimeout(watch, 50); return n;
}

// ── ask ───────────────────────────────────────────────────
const talk = []; let busy = false, lastKey = "", pickedKey = "";
const TRY = ["Moon with volcanoes", "शनि के छल्ले किससे बने हैं?", "Indian navigation satellites", "names hatao", "Tour of the giant planets", "How hot is Venus?"];
let show = null, loud = false; try { loud = localStorage.getItem("antariksha.tara.loud") === "1"; } catch { /* asked again next time */ }
async function askPage() {
  hush(); const n = page(`<div class="talk" aria-live="polite"></div><div class="mouth"><canvas aria-hidden="true"></canvas><p class="soft" role="status"></p></div>
    <form class="btns ask"><button type="button" class="btn sq press" data-loud aria-pressed="${loud}" aria-label="Read every answer aloud" data-tip="Read every answer aloud">${I("voice")}</button><input class="field" maxlength="300" placeholder="Ask or tell me what to do" aria-label="Your question" autocomplete="off"><button type="button" class="btn main sq press" data-mic aria-label="Speak" data-tip="Speak">${I("mic")}</button><button class="btn sq press" aria-label="Send">${I("go")}</button></form>
    <p class="soft">Facts come from the Studio's cards first. What the model answers by itself is marked. English, Hindi and Hinglish.</p>`), t = $(".talk", n), f = $("form", n), field = $("input", f);
  n.className = "askpage"; show?.stop(); show = spectrum($("canvas", n));
  if (!filesNow.ask.ready) { t.before(download("ask")); }
  for (const m of talk) t.append(bubble(m));
  if (!talk.length) { const c = el('<div class="tries"></div>', t); for (const q of TRY) el(`<button class="btn press">${esc(q)}</button>`, c).onclick = () => send(q); }
  f.onsubmit = (e) => { e.preventDefault(); const q = field.value.trim(); if (q) { field.value = ""; send(q); } };
  $("[data-loud]", f).onclick = (e) => { loud = !loud; e.currentTarget.setAttribute("aria-pressed", loud); try { localStorage.setItem("antariksha.tara.loud", loud ? "1" : "0"); } catch { /* only for now */ } if (!loud) hush(); toast(loud ? "Tara reads every answer aloud" : "Tara speaks only when you speak to her"); };
  $("[data-mic]", f).onclick = () => hearMe(n);
  n._after = () => { if (innerWidth > 760) field.focus({ preventScroll: true }); t.scrollTop = t.scrollHeight; if (mind.ask) post("warm", {}).catch(() => {}); };
  return n;
}
/** One press: she listens until the person stops speaking. A second press ends it at once. */
async function hearMe(n) {
  if (listening()) return stopListening(); hush();
  const state = $("[role=status]", n), mic = $("[data-mic]", n), say = (t) => { state.textContent = t; };
  if (!filesNow.hear.ready) { if (!$(".need.ears", n)) { const d = download("hear"); d.classList.add("ears"); $(".mouth", n).before(d); } return toast("The speech model has to be downloaded first"); }
  mic.setAttribute("aria-pressed", "true"); say("Listening…"); post("warm", { what: "hear" }).catch(() => {});
  try {
    const sound = await listen(show); if (!sound) return say("I heard nothing. Press the microphone and speak.");
    show.set("think"); say("Writing down what you said…"); const { text } = await post("hear", { wav: sound }); say(""); show.set("idle");
    if (text) await send(text, true); else say("I could not make out any words. Try again.");
  } catch (e) { say(e.message); show.set("idle"); } finally { mic.setAttribute("aria-pressed", "false"); }
}
function bubble(m) {
  const n = el(`<div class="say ${m.me ? "me" : ""}">${m.wait ? '<p class="soft">Thinking…</p>' : `<p>${esc(m.text)}</p>`}</div>`);
  if (m.keys?.length) { const l = el('<div class="list"></div>', n); for (const k of m.keys) { const x = known.find(k); if (x) el(li(k, x.n, x.s), l); } bindGo(n); }
  if (m.sum) el(`<p class="soft">Sum: ${esc(m.sum)}</p>`, n);
  if (m.own) el('<p class="soft">From the language model itself, not from the Studio\'s cards. It may be wrong.</p>', n);
  if (m.from?.length) el(`<p class="soft">From ${m.from.map((s) => s.key ? `<button data-go="${esc(s.key)}">${esc(s.name)}</button>` : esc(s.name)).join(", ")}${m.note ? `. ${esc(m.note)}` : ""}</p>`, n), bindGo(n);
  if (m.undo) el('<button class="btn press">Undo</button>', n).onclick = (e) => { m.undo(); m.undo = null; e.currentTarget.remove(); };
  return n;
}
function put(m) { talk.push(m); if (talk.length > 40) talk.shift(); const t = box && $(".talk", box); if (!t) return m; $(".tries", t)?.remove(); m.n = bubble(m); t.append(m.n); m.n.scrollIntoView({ block: "nearest" }); return m; }
async function send(q, spoken) {
  if (busy) return toast("One moment, she is still thinking"); busy = true; hush(); put({ me: 1, text: q }); show?.set("think");
  const m = put({ wait: 1 }), began = performance.now(); let slow = 0, frames = 0, on = true;
  (function count() { frames++; if (on) requestAnimationFrame(count); })();
  const clockT = setInterval(() => { slow = Math.round((performance.now() - began) / 1000); const p = m.n && $("p", m.n); if (p && m.wait && slow > 5) p.textContent = `Thinking, ${slow} s`; }, 1000);
  try { Object.assign(m, await carry(await post("ask", { q, today: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), picked: pickedKey, last: lastKey }), q)); } catch (e) { m.text = e.message; }
  on = false; clearInterval(clockT); busy = false; m.wait = 0;
  show?.set("idle"); if (m.text && (spoken || loud)) speak(m.text, m.lang || "en", show); if (m.did) toast(m.text, m.undo ? "Undo" : "", () => { m.undo?.(); m.undo = null; });
  const old = m.n; m.n = bubble(m); if (old?.isConnected) { old.replaceWith(m.n); m.n.scrollIntoView({ block: "nearest" }); }
  const rate = frames / ((performance.now() - began) / 1000);
  if (performance.now() - began > 4000 && rate < 15 && mind.chip === "auto" && !document.hidden) toast("The 3D picture became slow while Tara was thinking", "Use the processor", () => { setMind("chip", "cpu"); toast("Tara now thinks on the processor"); });
}
/** Does what Tara chose. Only these actions exist. */
async function carry(d) { const did = ["go", "date", "set", "open", "satellites", "tour"].includes(d.do); if (did) shrink("tara"); return { ...await act(d), did, lang: d.lang }; }
async function act(d) {
  if (d.key) lastKey = d.key;
  if (d.do === "go") { goKey(d.key); return { text: `Here is ${d.name}.` }; }
  if (d.do === "date") { if (["universe", "models"].includes(A().getMode())) run("act:home"); clock.set(Date.parse(`${d.date}T12:00:00Z`)); return { text: `The clock is at ${new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` }; }
  if (d.do === "set") { const { said, before } = change({ [d.option]: d.to }); return said.length ? { text: `${said[0]}.`, undo: () => { for (const [id, v] of Object.entries(before)) options.set(id, v); } } : { text: "It is set like that already." }; }
  if (d.do === "open") { run(d.run); return { text: `${known.find(`place:${d.run}`)?.n || "The window"} is open.` }; }
  if (d.do === "satellites") return satellites(d);
  if (d.do === "tour") { tour(d); return { text: `A tour with ${d.stops.length} stops: ${d.stops.map((s) => s.name).join(", ")}.` }; }
  if (d.do === "answer") return d.how === "absent" ? { text: d.name ? `I don't know that about ${d.name}.` : "I don't know that." } : { text: d.answer, from: d.sources, note: d.how === "card" ? "In the words of the card" : "", sum: d.sum, own: d.how === "own" };
  if (d.do === "note") return { text: d.text };
  if (d.do === "find") { const keys = (await byMeaning(d.q)).filter((k) => known.find(k)).slice(0, 5); return keys.length ? { text: "This comes closest:", keys } : { text: "I found nothing like that. Try other words." }; }
  return { text: "I can help with space and with this program. Try “go to Titan” or “how far is Mars?”." };
}
async function satellites({ country, use }) {
  if (A().getMode() !== "satellites") run("act:satellites");
  for (let i = 0; i < 40 && !A().getSatellitePlaces()?.length; i++) await later(250);
  const places = A().getSatellitePlaces() || [], w = fold(country), hit = w && (places.find((p) => fold(p.name) === w) || places.find((p) => fold(p.name).startsWith(w) || w.startsWith(fold(p.name))) || places.find((p) => fold(p.id) === w));
  if (w && !hit) return { text: `I know no satellites of “${country}”.` };
  A().setSatelliteFilter({ country: hit?.id || "", use, orbit: "", user: "", since: "" }); run("win:satellites"); await later(700);
  const n = A().getRecords()?.length || 0; return { text: `${n.toLocaleString("en-US")} ${n === 1 ? "satellite is" : "satellites are"} shown. The filter is on the right.` };
}

// ── a tour, stop by stop ──────────────────────────────────
function tour(d) {
  let i = 0, timer = 0, alone = false; const b = frameWin("taratour", `Tour: ${d.name}`, "", 420, "tara"), n = b.closest(".win");
  if (innerWidth > 760) Object.assign(n.style, { left: "100px", top: "auto", bottom: "150px" });
  const next = () => { if (!b.isConnected) return clearTimeout(timer); if (i < d.stops.length - 1) { i++; stop(); } else { alone = false; stop(true); } };
  const stop = (still) => {
    clearTimeout(timer); const s = d.stops[i]; if (!still) goKey(s.key);
    b.innerHTML = `<p class="soft">Stop ${i + 1} of ${d.stops.length}</p><h2>${esc(s.name)}</h2><p class="tourtext">${esc((s.about || s.text).replace(/\s*—\s*/g, ", "))}</p><div class="btns"><button class="btn sq press" data-b aria-label="The one before" ${i ? "" : "disabled"}>${I("prev")}</button><button class="btn main press" data-n>${i < d.stops.length - 1 ? `Next: ${esc(d.stops[i + 1].name)}` : "Done"}</button><button class="btn sq press" data-p aria-pressed="${alone}" aria-label="Go on by itself, 40 seconds each" data-tip="Go on by itself, 40 seconds each">${I(alone ? "pause" : "play")}</button></div>`;
    $("[data-b]", b).onclick = () => { i--; stop(); }; $("[data-n]", b).onclick = () => (i < d.stops.length - 1 ? next() : closeWin("taratour")); $("[data-p]", b).onclick = () => { alone = !alone; stop(true); };
    if (alone) timer = setTimeout(next, 40000);
  };
  closeWin("tara"); stop();
}

// ── for you ───────────────────────────────────────────────
const EYES = [["moon", "Moon"], ["mercury", "Mercury"], ["venus", "Venus"], ["mars", "Mars"], ["jupiter", "Jupiter"], ["saturn", "Saturn"]], WAYS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
/** The best hour of each bright world between dusk and dawn of the coming night. */
function tonight() {
  const o = A().getObserver(), start = new Date(); start.setHours(12, 0, 0, 0); if (Date.now() < +start - 4 * 36e5) start.setDate(start.getDate() - 1);   // before 8 in the morning it is still last night
  const dark = []; for (let t = +start; t < +start + DAY; t += 12e5) if (t > Date.now() - 6e5 && heightOf(direction("sun", t), t, o).up < -6) dark.push(t);
  return EYES.map(([id, n]) => { let best = null; for (const t of dark) { const h = heightOf(direction(id, t), t, o); if (h.up > 10 && (!best || h.up > best.up)) best = { ...h, t }; } return best && { id, n, ...best }; }).filter(Boolean);
}
const hour = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
async function youPage() {
  const [next, fresh, soon] = await Promise.all([get("next", { key: pickedKey, mode: A().getMode() }), get("new").catch(() => null), coming()]), up = tonight();
  const n = page(`${soon.length ? `<h3>Coming up</h3><div class="list">${soon.map((s, i) => `<button class="li" data-soon="${i}"><span>${esc(s.text)}<small>${esc(s.small)}</small></span>${I("go")}</button>`).join("")}</div>` : ""}
    <h3>Tonight in your sky</h3><p class="soft">${esc(A().getObserver().name || "Your place")}. To the eye alone, highest between dusk and dawn.</p><div class="list">${up.map((w) => `<button class="li" data-sky="${w.id}" data-at="${w.t}"><span>${w.n}<small>${hour(w.t)}, ${Math.round(w.up)}° up in the ${WAYS[Math.round(w.way / 45) % 8]}</small></span>${I("go")}</button>`).join("") || '<p class="soft">No bright planet is high enough tonight.</p>'}</div>
    <h3>What to look at next</h3>${mind.learn ? "" : '<p class="soft">These are for everyone. With “Remember what I look at” they follow your interests.</p>'}<div class="list">${next.next.map((x) => li(x.key, x.name, x.why)).join("")}</div>
    ${fresh?.count ? `<h3>New satellites</h3><p class="soft">${fresh.count} launched in the last ${fresh.days} days, ${fresh.total.toLocaleString("en-US")} active in all.${fresh.came || fresh.gone ? ` Since the list before: ${fresh.came} new, ${fresh.gone} gone.` : ""}</p><div class="list">${fresh.list.slice(0, 6).map((s) => li(`sat:${s.id}`, s.name, [s.owner, s.use, s.who && `for ${s.who}`, s.launched].filter(Boolean).join(", "))).join("")}</div>` : ""}`);
  bindGo(n); $$("[data-soon]", n).forEach((b) => { b.onclick = () => soon[b.dataset.soon].run(); });
  $$("[data-sky]", n).forEach((b) => { b.onclick = () => { clock.set(Number(b.dataset.at)); window.__antarikshaShell.lookAt(b.dataset.sky); }; }); return n;
}

// ── events worth a note ───────────────────────────────────
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], inDays = (t) => { const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY); return d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`; };
let soonKept = null;
async function coming() {
  if (soonKept && Date.now() - soonKept.t < 30 * 6e4) return soonKept.list;
  const out = [], now = Date.now(), y = new Date().getFullYear(), j = (u) => fetch(u).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const [e, wind, rocks] = await Promise.all([j(`/api/events/catalog?fromYear=${y}&toYear=${y + 1}&types=solar,lunar,transit&limit=60`), j("/api/live?part=wind"), j("/api/live?part=asteroids")]);
  for (const x of e.events || []) { const t = Date.parse(x.maximum); if (t > now - 36e5 && t < now + 14 * DAY) out.push({ t, id: `event-${x.maximum}`, text: `${x.title || x.name || (x.type === "solar" ? "Solar eclipse" : x.type === "lunar" ? "Lunar eclipse" : "Transit")} ${inDays(t)}`, small: "See when and from where", run: () => run("tool:events") }); }
  for (const c of A().getCards().filter((c) => c.category === "Meteor shower")) { const m = JSON.stringify(c).match(/Peak (\w{3}) (\d+)/); if (!m) continue; let t = new Date(y, MONTHS.indexOf(m[1]), Number(m[2]), 22).getTime(); if (t < now - DAY) t = new Date(y + 1, MONTHS.indexOf(m[1]), Number(m[2]), 22).getTime(); if (t < now + 7 * DAY) out.push({ t, id: `shower-${c.id}-${new Date(t).getFullYear()}`, text: `${c.name}: most shooting stars ${inDays(t)}`, small: "Best after midnight, away from city light", run: () => goKey(`card:${c.id}`) }); }
  const kp = (wind.kp || []).filter((k) => !k.seen && Date.parse(k.t) > now && Date.parse(k.t) < now + 2 * DAY).sort((a, b) => b.kp - a.kp)[0];
  if (kp?.kp >= 5) out.push({ t: Date.parse(kp.t), id: `kp-${kp.t.slice(0, 10)}`, text: `Magnetic storm expected ${inDays(Date.parse(kp.t))}`, small: `Kp ${kp.kp.toFixed(0)}, NOAA's forecast. Aurora may be seen further from the poles`, run: () => run("act:spacenow") });
  const rock = (rocks.list || []).filter((r) => r.moons < 1 && Date.parse(r.time) > now && Date.parse(r.time) < now + 5 * DAY).sort((a, b) => a.km - b.km)[0];
  if (rock) out.push({ t: Date.parse(rock.time), id: `rock-${rock.name}`, text: `Asteroid ${rock.name} passes ${inDays(Date.parse(rock.time))}`, small: `${Math.round(rock.km).toLocaleString("en-US")} km away, nearer than the Moon. It will miss us`, run: () => run("act:spacenow") });
  out.sort((a, b) => a.t - b.t); soonKept = { t: Date.now(), list: out }; return out;
}
/** At most one note a day, and never the same one twice. */
async function note() {
  if (!mind.notes || document.hidden) return; const KEY = "antariksha.tara.notes"; let old = {}; try { old = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* none */ }
  const today = new Date().toDateString(); if (old.day === today) return;
  const s = (await coming()).find((x) => !(old.told || []).includes(x.id)); if (!s) return;
  toast(s.text, "Show", s.run); try { localStorage.setItem(KEY, JSON.stringify({ day: today, told: [...(old.told || []), s.id].slice(-40) })); } catch { /* full */ }
}

// ── learn ─────────────────────────────────────────────────
async function learnPage() {
  const d = await get("learn"), n = page(`<p class="lead">Twelve subjects, a few stops each. ${d.learn ? "What you have seen gets a tick." : "Ticks need “Remember what I look at”, in Memory."}</p>${d.topics.map((t) => `<div class="acc ${t.id === d.now ? "open" : ""}" data-topic="${t.id}"><button aria-expanded="${t.id === d.now}"><span>${esc(t.name)}<small>${esc(t.hi)}, ${t.done} of ${t.steps.length} seen${t.best != null ? `, best quiz ${Math.round(t.best * 100)}%` : ""}</small></span>${I("down")}</button><div class="fold"><div><div class="list">${t.steps.map((s) => li(s.key, s.name, "", s.seen ? "check" : "go")).join("")}</div><div class="btns"><button class="btn main press" data-tour>${I("play")}Take me through</button>${t.quiz ? '<button class="btn press" data-quiz>Quiz</button>' : ""}</div></div></div></div>`).join("")}`);
  bindGo(n);
  $$(".acc", n).forEach((a) => {
    const id = a.dataset.topic, t = d.topics.find((x) => x.id === id); a.firstElementChild.onclick = () => a.firstElementChild.setAttribute("aria-expanded", a.classList.toggle("open"));
    $("[data-tour]", a).onclick = () => tour({ name: t.name, stops: t.steps.filter((s) => s.key.startsWith("card:")).map((s) => { const c = A().getCards().find((c) => `card:${c.id}` === s.key); return { ...s, about: c?.about || c?.subtitle || "" }; }) });
    $("[data-quiz]", a)?.addEventListener("click", () => quiz(id));
  }); return n;
}
async function quiz(id) {
  let d; try { d = await get("quiz", { topic: id }); } catch (e) { return tell(e); } let i = 0, right = 0; const of = d.questions.length;
  const step = () => {
    if (i >= of) { post("memory", { do: "quiz", topic: id, right, of }).catch(() => {}); box.innerHTML = `<p class="big">${right} of ${of}</p><p class="lead">${right === of ? "All right. On to the next subject?" : "The cards hold every answer, so have another look."}</p><div class="btns"><button class="btn main press" data-a>Once more</button><button class="btn press" data-b>All subjects</button></div>`; $("[data-a]", box).onclick = () => quiz(id); $("[data-b]", box).onclick = paint; return; }
    const q = d.questions[i]; box.innerHTML = `<p class="soft">${esc(d.name)}, ${i + 1} of ${of}</p><h2>${esc(q.q)}</h2><div class="list answers">${q.a.map((a, k) => `<button class="li" data-k="${k}"><span>${esc(a)}</span></button>`).join("")}</div><div class="more"></div>`;
    $$("[data-k]", box).forEach((b) => { b.onclick = () => { const ok = Number(b.dataset.k) === q.right; if (ok) right++; $$("[data-k]", box).forEach((x) => { x.disabled = true; const k = Number(x.dataset.k); if (k === q.right) { x.classList.add("right"); x.append(el(I("check"))); } else if (x === b) { x.classList.add("wrong"); x.append(el(I("x"))); } }); $(".more", box).innerHTML = `<p class="lead">${ok ? "Right." : `It is ${esc(q.a[q.right])}.`} ${esc(q.more)}</p><div class="btns"><button class="btn main press" data-n>${i < of - 1 ? "Next" : "Result"}</button><button class="btn press" data-go="${esc(q.key)}">See ${esc(q.name)}</button></div>`; bindGo($(".more", box)); $("[data-n]", box).onclick = () => { i++; step(); }; $("[data-n]", box).focus({ preventScroll: true }); }; });
  }; step();
}

// ── setups: many options at once ──────────────────────────
const READY = [
  ["Film", "No names, no lines, best picture, controls hide", { names: false, orbits: false, figures: false, paths: false, quality: "ultra", zen: true, zend: 3, pnames: false }],
  ["Study", "Names, orbits and constellations, larger text", { names: true, "n-many": "balanced", "n-sub": true, orbits: true, figures: true, zen: false, ui: 1.16, drift: false }],
  ["Save battery", "Lighter picture and glass, less movement", { quality: "battery", glass: "light", mwon: false, calm: true, drift: false, detail: false }],
];
const LEFT_OUT = /^(t-|place$|lat$|lon$|solver$|mplace$|mturn$|vwho$|opacity$)/, all = () => Object.fromEntries(options.all.filter((x) => x.t !== "btn" && x.t !== "num" && !LEFT_OUT.test(x.id)).map((x) => [x.id, options.now(x.id)]).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)));
async function setsPage() {
  const n = page(`<p class="lead">One press sets many options. Undo brings them back.</p><h3>Ready made</h3><div class="list">${READY.map(([a, b], i) => `<button class="li" data-r="${i}"><span>${a}<small>${b}</small></span>${I("go")}</button>`).join("")}</div><h3>Yours</h3><div class="list">${memory.sets.map((s, i) => `<div class="withsub"><button class="li" data-s="${i}"><span>${esc(s.name)}<small>${Object.keys(s.values).length} options</small></span>${I("go")}</button><button class="x" data-x="${i}" aria-label="Remove ${esc(s.name)}" data-tip="Remove">${I("bin")}</button></div>`).join("") || '<p class="soft">None yet. Set everything as you like it, then keep it here.</p>'}</div><div class="btns"><button class="btn main press" data-add>${I("plus")}Keep how it is now</button></div>`);
  $$("[data-r]", n).forEach((b) => { b.onclick = () => use(...READY[b.dataset.r].filter((_, i) => i !== 1)); }); $$("[data-s]", n).forEach((b) => { b.onclick = () => use(memory.sets[b.dataset.s].name, memory.sets[b.dataset.s].values); });
  $$("[data-x]", n).forEach((b) => { b.onclick = async () => { await post("memory", { do: "set-remove", name: memory.sets[b.dataset.x].name }).catch(tell); await load(); paint(); }; });
  $("[data-add]", n).onclick = async () => { const name = await askLine("Keep this setup", "Name", "", "Keep"); if (!name) return; try { await post("memory", { do: "set-save", name, values: all() }); toast(`Kept: ${name}`); } catch (e) { tell(e); } tara("sets"); }; return n;
}
function use(name, values) { if (!change(values, `Setup: ${name}`).said.length) toast(`Setup ${name} is on already`); }

// ── memory, checks and downloads ──────────────────────────
async function memoryPage() {
  const [m, h] = await Promise.all([post("memory", { do: "show" }), get("health")]);
  const sw = (id) => { const x = options.get(id); return `<button class="row tap" role="switch" data-sw="${id}" aria-checked="${Boolean(options.now(id))}"><span>${esc(x.n)}<small>${esc(x.h)}</small></span><span class="switch"></span></button>`; };
  const n = page(`${sw("t-learn")}${sw("t-notes")}${sw("t-daily")}
    ${h.list.length ? `<h3>To put right</h3><div class="list">${h.list.map((x, i) => `<div class="row"><span>${esc(x.text)}</span><button class="btn press" data-h="${i}">${esc(x.button)}</button></div>`).join("")}</div>` : ""}
    ${m.auto.length ? `<h3>Habits you agreed to</h3><div class="list">${m.auto.map((a, i) => { const x = options.get(a.option); return x ? `<div class="row"><span>${esc(x.n)}: ${esc(options.word(a.option, a.value))}<small>When you open ${PLACE[a.mode]}</small></span><button class="btn press" data-a="${i}">Stop</button></div>` : ""; }).join("")}</div>` : ""}
    <h3>What I remember</h3>${m.seen.length ? `<div class="list short">${m.seen.map((s) => `<div class="withsub">${li(s.key, s.name, `${s.times} ${s.times === 1 ? "time" : "times"}, ${new Date(s.last * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`)}<button class="x" data-f="${esc(s.key)}" aria-label="Forget ${esc(s.name)}" data-tip="Forget">${I("bin")}</button></div>`).join("")}</div><div class="btns"><button class="btn press" data-all>${I("bin")}Forget everything</button></div>` : '<p class="soft">Nothing yet.</p>'}<p class="soft">Only in this file on your PC: ${esc(m.file)}</p>
    <h3>The numbers on the cards</h3><div class="facts-check"><div class="btns"><button class="btn press" data-check>Compare with JPL's table</button></div></div><h3>Her downloads</h3><div class="files"></div>`);
  for (const w of ["find", "ask", "hear"]) $(".files", n).append(download(w)); bindGo(n);
  $$("[data-sw]", n).forEach((b) => { b.onclick = async () => { const v = b.getAttribute("aria-checked") !== "true"; b.setAttribute("aria-checked", v); options.get(b.dataset.sw).set(v); }; });
  $$("[data-h]", n).forEach((b) => { b.onclick = () => { shrink("tara"); run(h.list[b.dataset.h].do); }; }); $$("[data-a]", n).forEach((b) => { b.onclick = async () => { const a = m.auto[b.dataset.a]; await post("memory", { do: "habit-stop", mode: a.mode, option: a.option }).catch(tell); await load(); paint(); }; });
  $$("[data-f]", n).forEach((b) => { b.onclick = async () => { await post("memory", { do: "forget", key: b.dataset.f }).catch(tell); b.closest(".withsub").remove(); }; });
  $("[data-all]", n)?.addEventListener("click", async (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.lastChild.data = "Press again to forget all of it"; return; } await post("memory", { do: "forget" }).catch(tell); await load(); toast("Forgotten"); paint(); });
  $("[data-check]", n).onclick = async (e) => { e.currentTarget.disabled = true; try { const d = await get("facts"); $(".facts-check", n).innerHTML = `<p class="lead">${d.looked} sizes and masses compared with JPL's tables of ${esc(d.fetched)}. ${d.found.length ? `${d.found.length} differ:` : "All agree."}</p><div class="list">${d.found.map((f) => li(f.key, `${f.name}, ${f.what.toLowerCase()}`, f.off === null ? `The card names two values, ${f.card}` : `Card ${f.card}. JPL ${f.jpl}`)).join("")}</div>`; bindGo(n); } catch (x) { tell(x); } }; return n;
}

// ── what you do, if you agreed ────────────────────────────
const PLACE = { solar: "Worlds", satellites: "Sky", universe: "Universe", models: "Spacecraft in 3D" };
const seen = (key, name) => { pickedKey = key; if (mind.learn && name) post("memory", { do: "seen", key, name }).catch(() => {}); };
addEventListener("antariksha:select", (e) => { const d = e.detail || {}; if (!d.name) return; const c = d.cardId || A().getCards().find((c) => c.name.toLowerCase() === d.name.toLowerCase())?.id; const key = c ? `card:${c}` : d.satellite && d.point?.id ? `sat:${d.point.id}` : d.kind === "moon" ? `moon:${d.name}` : ""; if (key) seen(key, d.name); });
addEventListener("antariksha:deselect", () => { pickedKey = ""; });
addEventListener("antariksha:mission", (e) => seen(`mission:${e.detail.id}`, e.detail.name));
let keepT = 0;
addEventListener("antariksha:option", (e) => {
  const { id, value, t } = e.detail; clearTimeout(keepT); keepT = setTimeout(() => post("memory", { do: "setup", values: options.kept() }).catch(() => {}), 1500);
  if (mind.learn && t !== "sl" && !LEFT_OUT.test(id) && PLACE[A().getMode()]) post("memory", { do: "changed", option: id, mode: A().getMode(), value }).then(() => setTimeout(offer, 4000)).catch(() => {});
});
/** The same change on three days: offer to make it by itself. */
async function offer() {
  const mode = A().getMode(), { habit: h } = await get("next", { mode }).catch(() => ({})); if (!h || !options.get(h.option) || $("#wins [aria-label='A habit']")) return;
  const b = frameWin("habit", "A habit", `<p class="lead">You set “${esc(options.get(h.option).n)}” to ${esc(options.word(h.option, h.value))} in ${PLACE[h.mode]} on ${h.days} days. Shall I do that each time you open it?</p><div class="btns"><button class="btn press" data-no>No</button><button class="btn main press" data-yes>Yes, please</button></div>`, 420, "tara");
  const say = (d, t) => async () => { closeWin("habit"); try { await post("memory", { do: d, mode: h.mode, option: h.option }); await load(); toast(t); } catch (e) { tell(e); } }; $("[data-no]", b).onclick = say("habit-no", "I won't ask about this again"); $("[data-yes]", b).onclick = say("habit-yes", "Done. You can stop it in Memory");
}
addEventListener("antariksha:mode", (e) => { const l = (memory.auto || []).filter((a) => a.mode === e.detail); if (l.length) setTimeout(() => change(Object.fromEntries(l.map((a) => [a.option, a.value])), "Set the way you like it"), 600); });

// ── first start, picture quality ──────────────────────────
function welcome() {
  const b = frameWin("hello", "Hello, I am Tara", `<p class="lead">I find things by their meaning, suggest what to see next and teach step by step. What may I do? All of it stays on this PC.</p>
    ${[["learn", "Remember what I look at", "For suggestions and habits", true], ["notes", "Tell me about events", "One note a day at most", true], ["daily", "Fetch new satellites every day", "A small download, once a day", mind.daily]].map(([k, a, h, on]) => `<button class="row tap" role="switch" data-k="${k}" aria-checked="${on}"><span>${a}<small>${h}</small></span><span class="switch"></span></button>`).join("")}
    <div class="btns" style="margin-top:12px"><button class="btn press" data-no>Nothing of this</button><button class="btn main press" data-yes>${I("check")}That's fine</button></div>`, 480, "tara");
  $$("[data-k]", b).forEach((x) => { x.onclick = () => x.setAttribute("aria-checked", x.getAttribute("aria-checked") !== "true"); });
  const done = async (yes) => { const v = Object.fromEntries($$("[data-k]", b).map((x) => [x.dataset.k, yes && x.getAttribute("aria-checked") === "true"])); closeWin("hello"); await setMind("learn", v.learn); await setMind("notes", v.notes); if (v.daily !== mind.daily) await setMind("daily", v.daily); toast("You can change this in Settings, Tara", "Meet Tara", () => tara("you")); };
  $("[data-no]", b).onclick = () => done(false); $("[data-yes]", b).onclick = () => done(true);
}
/** Pictures a second over the next seconds, 0 while the window is hidden. */
async function pace(seconds) { let n = 0, on = true, hid = document.hidden; (function f() { n++; hid ||= document.hidden; if (on) requestAnimationFrame(f); })(); const t = performance.now(); await later(seconds * 1000); on = false; return hid ? 0 : n / ((performance.now() - t) / 1000); }
/** Once: is the best picture too much for this PC? Later: help when it stutters for a while. */
async function tune() {
  let slow = 0, told = false;
  for (;;) {
    const f = await pace(6); if (!f || S().overlays.size) { await later(5000); continue; } const q = options.now("quality");
    if (!memory.tuned) { const heavy = f < 26 && ["ultra", "high", "balanced"].includes(q); memory.tuned = heavy ? "auto" : q; post("memory", { do: "tuned", quality: memory.tuned }).catch(() => {}); if (heavy) change({ quality: "auto" }, "Picture quality now follows your PC"); } else if (f < 18 && !["auto", "battery"].includes(q)) { if (++slow >= 3 && !told) { told = true; toast("The picture stutters", "Make it smoother", () => change({ quality: "auto" })); } } else slow = 0;
    await later(memory.tuned ? 20000 : 1000);
  }
}
const free = () => !$("#talk") && !S().overlays.size && !$("#wins .win") && !document.hidden;
export async function startTara() {
  window.__antarikshaTara = { mind, setMind, open: tara, send: (q) => tara("ask", q) };
  fetch("/packs/names.json").then((r) => r.json()).then((d) => { Object.assign(otherNames, d.names); known.again(); }).catch(() => {});
  try { await load(); } catch { return; }                     // opened from another device: Tara stays with this PC
  fetch("/api/studio/updates").then((r) => r.json()).then((d) => { mind.daily = Boolean(d.settings?.auto); }).catch(() => {});
  if (!Object.keys(options.kept()).length && Object.keys(memory.setup).length) { for (const [id, v] of Object.entries(memory.setup)) if (options.get(id)?.keep) options.set(id, v); }
  await later(12000); teach(); tune();
  if (mind.learn === null) { while (!free()) await later(2000); await later(1500); if (free()) welcome(); return; }
  await later(8000); note(); setInterval(note, 36e5);
}
