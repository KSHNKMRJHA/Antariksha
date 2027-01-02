// Tara, the smart engine of the Studio: her small window (chat and call), the cards beside it (taraview.js), her pages in
// Settings (for you, learn, my setups, memory, downloads), the one question at the first start, notes about events, and
// search by meaning. engine/tara.py does the thinking on this PC. What she
// decides is carried out here with the program's own buttons, and every change of an option can be undone.
import { $, I, el, esc, clamp, frameWin, closeWin, closeRun, closer, shrink, toast, run, options, known, settings, menu, ask as askLine } from "/ui/glass/shell.js";
import { controls, screen, press, sheets, start } from "/ui/glass/tarasees.js";
import { clock } from "/ui/glass/clock.js";
import { panchang } from "/instruments.js";
import { direction, heightOf } from "/ui/glass/place.js";
import { size } from "/ui/glass/store.js";
import { askMic, micDone } from "/ui/glass/mic.js";
import { hush, listen, listening, speak, speakOpen, spectrum, stopListening } from "/ui/glass/taravoice.js";
import { fly, look, pop, sweep, viewer } from "/ui/glass/taraview.js";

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
const mind = { learn: null, notes: null, web: true, daily: false, chip: "auto", ask: false, find: false };
let memory = {}, filesNow = {};
async function load() {
  const d = await (await fetch("/api/tara")).json(); if (d.error) throw new Error(d.error);
  memory = d.memory; filesNow = d.files; Object.assign(mind, { learn: memory.learn, notes: memory.notes, web: memory.web ?? true, chip: memory.chip, ask: d.files.ask.ready, find: d.files.find.ready }); return d;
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
  const lines = known.lines(), mark = `${lines.length}|${mind.find}|${speechSynthesis?.getVoices().length}`; if (mark === sent) return; sent = mark;
  await post("corpus", { items: lines, controls: controls(), sheets: sheets() }).catch(() => { sent = ""; });
}
/** Keys of what is meant, the nearest first. Waits until the typing pauses. */
export async function byMeaning(t) {
  const mine = ++wait; await later(220); if (mine !== wait) return [];
  try { await teach(); return (await post("find", { q: t, limit: 12 })).hits.map((h) => h.key); } catch { return []; }
}
export const wantsTara = (t) => /\s/.test(t) && t.length > 6;

// ── opening things, and undoing changes ───────────────────
const away = () => { if (innerWidth <= 760) shrink("tara"); shrink("settings"); };
function goKey(key) {
  away();                                                     // on a small screen she makes room for what is shown
  if (key.startsWith("sat:")) return satellite(key.slice(4)); if (key.startsWith("moon:")) { const [planet, name] = key.slice(5).split("/"); run("act:home"); return S().explorer.open(planet, name); }   // a small moon without a card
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
const PAGES = [["", "General"], ["you", "For you"], ["learn", "Learn"], ["sets", "My setups"], ["memory", "Memory"], ["files", "Downloads"]];
let box = null, room = null, inRoom = "", draw = 0;
/** "ask" and "call" open her window; every other name is one of her pages in Settings. */
export async function tara(what = "ask", question) {
  if (PAGES.some(([id]) => id && id === what)) { inRoom = what; settings("t-learn"); return; }
  const was = box?.isConnected, b = frameWin("tara", "Tara", was ? "" : '<div class="tara"></div>', 390, "tara"), n = b.closest(".win");
  if (!n.classList.contains("clear")) {                       // new: low on the left, and it grows upwards with the chat
    n.classList.add("clear", "chatwin"); n.dataset.glass = "0"; if (innerWidth > 760) Object.assign(n.style, { left: "100px", top: "auto", bottom: "24px", maxHeight: "min(560px, 62vh)" });
    $(".bar h2", n).after(el(`<span class="tools"><button class="x" data-m="call" aria-label="Call Tara" data-tip="Call Tara">${I("voice")}</button><button class="x dots" data-dots aria-label="New chat and chat history" data-tip="New chat and chat history">${I("more")}</button></span>`));
    $("[data-m=call]", n).onclick = () => (call ? endCall() : startCall()); $("[data-dots]", n).onclick = dots;
  }
  if (was) b.append(box); else { box = $(".tara", b); box.innerHTML = '<p class="lead">One moment…</p>'; }
  try { await load(); if (!was || !$(".chat", box)) { box.replaceChildren(windowPage()); box.firstElementChild._after(); } } catch (e) { box.innerHTML = `<p class="lead">${esc(e.message)}</p>`; return b; }
  if (question) send(question); else if (what === "call") startCall(); return b;
}
/** Her pages inside Settings, with a menu of their own. ``general`` draws the plain options. */
export function taraPages(host, general) {
  host.innerHTML = `<div class="tabs" role="tablist">${PAGES.map(([id, n]) => `<button role="tab" data-t="${id}">${n}</button>`).join("")}</div><div class="tara"></div>`; room = $(".tara", host);
  $$("[data-t]", host).forEach((t) => { t.onclick = () => { inRoom = t.dataset.t; paint(general); }; }); room._general = general; paint(general);
}
export const taraBusy = () => Boolean(room?.isConnected && inRoom);
async function paint(general = room?._general) {
  if (!room?.isConnected) return; const turn = ++draw;
  $$("[data-t]", room.parentNode).forEach((t) => { t.setAttribute("aria-selected", t.dataset.t === inRoom); if (t.dataset.t === inRoom) t.scrollIntoView({ block: "nearest", inline: "center" }); });
  if (!inRoom) { room.classList.remove("tara"); room.innerHTML = ""; return general(room); } room.classList.add("tara");
  room.innerHTML = '<p class="lead">One moment…</p>';
  try { await load(); const n = await { you: youPage, learn: learnPage, sets: setsPage, memory: memoryPage, files: filesPage }[inRoom](); if (turn !== draw || !room.isConnected) return; room.replaceChildren(n); } catch (e) { if (turn === draw) room.innerHTML = `<p class="lead">${esc(e.message)}</p>`; }
}
const page = (html) => el(`<div>${html}</div>`), li = (key, name, small, icon = "go") => `<button class="li" data-go="${esc(key)}"><span>${esc(name)}${small ? `<small>${esc(small)}</small>` : ""}</span>${I(icon)}</button>`;
const bindGo = (n) => $$("[data-go]", n).forEach((b) => { b.onclick = () => goKey(b.dataset.go); });

// ── her two downloads ─────────────────────────────────────
const NEED = { find: ["Search by meaning", "Finds “moon with methane lakes” without the name. Works in English, Hindi and Hinglish."], ask: ["Ask in your own words", "The language model Qwen3.5 4B and the program that runs it. She then answers with no internet."], hear: ["Speak to Tara", "A speech model for Hindi, English and other languages. What you say stays on this PC."] };
const MORE = ["Her training", "Tara has practised the orders of this Studio. With this small file she understands you better and is faster."];
function download(what) {
  const n = el('<div class="need"></div>'); let timer = 0;
  const show = () => {
    const f = filesNow[what], j = f.job, coming = j?.state === "coming";
    const more = f.ready && f.more, [title, text] = more ? MORE : NEED[what], few = !more && !coming && !f.ready && f.left === 0, part = more || (coming ? f.bytes : f.left || f.bytes), done = Math.max(0, j ? j.done - (f.bytes - part) : 0);
    n.innerHTML = f.ready && !more ? `<div class="row"><span>${NEED[what][0]}<small>Ready, ${size(f.bytes)} on this PC</small></span><button class="btn press" data-do="remove">${I("bin")}Remove</button></div>`
      : `<h3>${title}</h3><p>${text}</p>${coming ? `<div class="prog"><i style="width:${(100 * done / part).toFixed(1)}%"></i></div><p class="soft">${esc(j.note || `${size(done)} of ${size(part)}`)}</p>` : j?.state === "failed" ? `<p class="soft">${esc(j.error)}</p>` : ""}<div class="btns"><button class="btn ${coming ? "" : "main"} press" data-do="${coming ? "cancel" : "get"}">${coming ? "Stop" : few ? `${I("get")}${what === "find" ? "Finish: two small packages" : "Finish: the program that runs it"}` : `${I("get")}Download, ${size(part)}`}</button></div>`;
    $("[data-do]", n).onclick = async (e) => {
      const act = e.currentTarget.dataset.do;
      try { await post("files", { what, do: act }); await load(); show(); if (act === "get") watch(); if (act === "remove") { sent = ""; toast("Removed from this PC"); } } catch (x) { tell(x); }
    };
  };
  const watch = () => { clearInterval(timer); timer = setInterval(async () => { if (!n.isConnected) return clearInterval(timer); try { await load(); } catch { return; } if (filesNow[what].job?.state === "coming") return show(); clearInterval(timer); if (filesNow[what].ready) { toast(`${NEED[what][0]}: ready`); if (what === "find") teach(); if (box?.isConnected && what !== "find") { n.remove(); toast(`${NEED[what][0]}: ready`); return; } } show(); }, 900); };
  show(); if (filesNow[what].job?.state === "coming") setTimeout(watch, 50); return n;
}

// ── her window: chat and call; pictures, data and plans open as cards beside it ─
const talk = []; let busy = false, lastKey = "", pickedKey = "";
const TRY = ["Plan a trip to Mars", "Compare Earth and Venus", "शनि के छल्ले किससे बने हैं?"];
let show = null, loud = false; try { loud = localStorage.getItem("antariksha.tara.loud") === "1"; } catch { /* asked again next time */ }
function windowPage() {
  hush(); const n = el(`<div class="desk" data-side="chat">
    <section class="chat" aria-label="Talk to Tara"><div class="talk" aria-live="polite"></div><div class="mouth"><canvas aria-hidden="true"></canvas><p class="soft" role="status"></p></div>
    <form class="btns ask"><button type="button" class="btn sq press" data-loud aria-pressed="${loud}" aria-label="Read every answer aloud" data-tip="Read every answer aloud">${I("voice")}</button><input class="field" maxlength="300" placeholder="Ask, or tell me what to do" aria-label="Your question" autocomplete="off"><button type="button" class="btn main sq press" data-mic aria-label="Speak" data-tip="Speak">${I("mic")}</button><button class="btn sq press" aria-label="Send" data-tip="Send">${I("go")}</button></form>
    <div class="btns incall"><button type="button" class="btn press" data-mute aria-pressed="false">${I("mic")}<span>Mute</span></button><button type="button" class="btn press" data-cut>${I("next")}Stop talking</button><button type="button" class="btn press end" data-end>${I("x")}End call</button></div></section></div>`), t = $(".talk", n), f = $("form", n), field = $("input", f);
  show?.stop(); show = spectrum($("canvas", n)); const set = show.set; show.set = (m, ear) => { n.classList.toggle("live", m === "listen" || m === "speak"); set(m, ear); };
  if (!filesNow.ask.ready || filesNow.ask.more) t.before(download("ask"));
  f.onsubmit = (e) => { e.preventDefault(); const q = field.value.trim(); if (q) { field.value = ""; send(q); } };
  $("[data-loud]", f).onclick = (e) => { loud = !loud; e.currentTarget.setAttribute("aria-pressed", loud); try { localStorage.setItem("antariksha.tara.loud", loud ? "1" : "0"); } catch { /* only for now */ } if (!loud) hush(); toast(loud ? "Tara reads every answer aloud" : "Tara speaks only when you speak to her"); };
  $("[data-mic]", f).onclick = () => hearMe(n);
  $("[data-end]", n).onclick = () => endCall(); $("[data-cut]", n).onclick = hush;
  $("[data-mute]", n).onclick = (e) => { if (!call) return; call.mute = !call.mute; e.currentTarget.setAttribute("aria-pressed", call.mute); $("span", e.currentTarget).textContent = call.mute ? "Muted" : "Mute"; if (call.mute) stopListening(); };
  n._after = () => { fill(); viewer({ goKey, post, tell, tour, send, byMeaning, away, tonight: tonightPlan, plans: () => memory.plans || [], reload: load, openChat, newChat, nowChat: () => chatId }); side("chat"); if (innerWidth > 760) field.focus({ preventScroll: true }); t.scrollTop = t.scrollHeight; if (mind.ask) post("warm", {}).catch(() => {}); };
  return n;
}
/** Chat or call. */
function side(m) { const n = box && $(".desk", box); if (!n) return; n.dataset.side = m; $("[data-m=call]", n.closest(".win"))?.setAttribute("aria-pressed", m === "call"); }
function dots(e) { const r = e.currentTarget.getBoundingClientRect(); more(r.right, r.bottom + 6); }
/** What stands under the three dots. Chats and plans need her window, so it opens first where it is away
 * and stands still before a card is put beside it. */
function more(x, y) {
  const inChat = (f) => async () => { if (!$(".chatwin:not(.gs-min,.out) .chat")) { await tara(); await later(360); } if (box && $(".chat", box)) f(); };
  return menu([["plus", "New chat", inChat(newChat)], ["history", "Chat history", inChat(() => pop({ kind: "history" }))], ["star", "My plans", inChat(() => pop({ kind: "start" }))], ["gear", "Tara's settings", () => { inRoom = ""; settings("t-learn"); }]], x, y, { title: "Tara" });
}
/** Her button at the bottom left: chat, call and more. A second press closes what it opened. */
export function taraMenu(b) {
  let m = null, shut = false; const at = () => { const r = b.getBoundingClientRect(); return [r.right + 8, r.bottom]; };
  b.onpointerdown = () => { shut = Boolean(m?.isConnected); };       // the press itself has just closed it
  b.onclick = () => { if (shut) { shut = false; return; } m = menu([["chat", "Chat", () => tara(), "Q"], call ? ["x", "End call", endCall] : ["phone", "Call", () => tara("call")], ["more", "More", () => { m = more(...at()); }]], ...at()); };
}

// ── chats that were kept ──────────────────────────────────
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6); let chatId = newId();
const keepChat = () => post("chats", { do: "save", id: chatId, lines: talk.filter((m) => !m.wait).map(({ me, text, sum, own, from, pages, books }) => ({ me, text, sum, own, from, pages, books })) }).catch(() => {});
function fill() {
  const t = box && $(".talk", box); if (!t) return; t.replaceChildren(...talk.map((m) => (m.n = bubble(m)))); t.scrollTop = t.scrollHeight;
  if (!talk.length) { const c = el('<div class="tries"></div>', t); for (const q of TRY) el(`<button class="btn press">${esc(q)}</button>`, c).onclick = () => send(q); el(`<p class="soft">She thinks with an AI model on this PC${mind.web ? " and looks things up on the web" : ""}. She can be wrong.</p>`, c); }
}
function newChat() { if (busy) return toast("One moment, she is still thinking"); hush(); talk.length = 0; chatId = newId(); lastKey = ""; fill(); sweep(true); side(call ? "call" : "chat"); if (!call && innerWidth > 760) $(".ask .field", box).focus({ preventScroll: true }); }
async function openChat(id) {
  if (busy) return toast("One moment, she is still thinking");
  try { const d = await post("chats", { do: "open", id }); hush(); talk.length = 0; talk.push(...d.lines.map((m) => ({ ...m, me: m.me ? 1 : 0 }))); chatId = d.id; lastKey = talk.findLast((m) => m.from?.[0]?.key)?.from[0].key || ""; fill(); sweep(true); side(call ? "call" : "chat"); } catch (e) { tell(e); }
}

/** Shows what an answer is about: its objects side by side, a sum, a plan or a flight. */
function present(d, m) {
  if (["plan", "tonight", "route", "table"].includes(d.do)) return;
  const keys = [...new Set([...(d.sources || []).filter((s) => s.main).map((s) => s.key), d.key].filter((k) => k?.startsWith("card:")))].slice(0, 3);
  if (d.do === "answer" && keys.length) pop({ kind: "object", keys: keys.length ? keys : [d.key], sum: m.sum });
}

// ── a call: she listens, answers aloud and listens again, until one of the two ends it ─
let call = null, ending = false, spoke = "";
const plain = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Is it her own voice, back through the microphone? Then the words are those that she has just said. */
const echo = (t) => { const a = plain(t), b = plain(spoke); return a.split(" ").length > 2 && (b.includes(a) || a.includes(b) && b.split(" ").length > 2); };
/** "Stop" while she speaks needs no answer: she is silent already. */
const HUSH = /^(?:tara[, ]+)?(?:ok(?:ay)?[, ]+)?(?:stop|stop it|stop talking|stop speaking|wait|wait a (?:moment|minute)|quiet|be quiet|enough|ruko|ruk jao|bas|bas karo|chup|chup raho|रुको|रुक जाओ|बस|चुप)[.!।]*$/i;
const BYE = /^(?:ok(?:ay)? )?(?:bye|bye bye|goodbye|good bye|end (?:the |this |my )?call(?: now)?|hang up|(?:stop|close|cut|finish|disconnect) (?:the |this )?call(?: now)?|alvida|call (?:band|khatam) karo|phone rakho|बाय|अलविदा|कॉल (?:बंद|खत्म|ख़त्म) करो|फ़?ोन रखो)[.!।]*$/i;
const callSays = (t) => { const p = box && $(".mouth [role=status]", box); if (p) p.textContent = t; const c = call?.pill && $("span", call.pill); if (c) c.textContent = t || "Tara"; };
/** Says something in a call and listens meanwhile. Gives the words that the person said into it. Was it only her own voice, or a noise, she goes on. */
async function aloud(me, text, lang) {
  let at = 0, deaf = 1; spoke = text;
  while (call === me) {
    callSays("Tara is speaking"); if (me.mute) { await speak(text, lang, show, at); return ""; }
    const r = await speakOpen(text, lang, show, at, deaf); if (call !== me) return "";
    if (r.voice === false) { callSays("This PC has no voice for this language"); await later(2500); return ""; }
    if (!r.sound) return ""; at = r.at; callSays("Listening…");
    const { text: words } = await post("hear", { wav: r.sound, lang: options.now("vlang") }); if (call !== me) return "";
    if (words && !echo(words)) return words; deaf = Math.min(1.7, deaf * 1.3);
  }
  return "";
}
async function startCall() {
  if (call) return side("call"); const n = box && $(".desk", box); if (!n) return;
  for (const what of ["ask", "hear"]) if (!filesNow[what].ready) { side("chat"); if (!$(`.need.${what}`, n)) { const d = download(what); d.classList.add(what); $(".mouth", n).before(d); } return toast("A call needs her language model and her speech model"); }
  if (!(await askMic()) || call) return; if (listening()) stopListening(); hush(); const me = call = { mute: false, from: performance.now(), pill: el('<div id="callpill" role="status"><i></i><span>Tara</span><button class="press">End call</button></div>', document.body) }; $("button", me.pill).onclick = () => endCall(); side("call"); ending = false; spoke = "";
  const watch = setInterval(() => { if (call !== me) return clearInterval(watch); const w = box?.closest(".win"); if (!w?.isConnected || w.classList.contains("out")) return endCall(); me.pill.classList.toggle("on", w.classList.contains("gs-min")); }, 300);
  post("warm", {}).catch(() => {}); post("warm", { what: "hear" }).catch(() => {});
  let nothing = 0, words = await aloud(me, "Hello, this is Tara. What would you like to know?", "en");
  while (call === me) {
    if (me.mute) { callSays("Your microphone is off"); await later(250); continue; }
    try {
      let text = words; words = "";
      if (!text) {
        callSays("Listening…"); const sound = await listen(show); if (call !== me) break; if (me.mute) continue;
        if (!sound) { if (++nothing > 6) { toast("The call ended, because I heard nothing for a while"); break; } if (sound === null) await later(250); continue; }
        show?.set("think"); callSays("Writing down what you said…"); ({ text } = await post("hear", { wav: sound, lang: options.now("vlang") })); if (call !== me) break;
      }
      if (!text) { show?.set("idle"); continue; } nothing = 0; if (echo(text)) { spoke = ""; continue; } if (BYE.test(text.trim())) break; if (HUSH.test(text.trim())) continue; callSays("Thinking…"); const m = await send(text, true); if (call !== me) break; if (m?.quiet) { callSays("I took that as talk in the room. Say “Tara” first if it was for me."); await later(900); continue; } if (m?.text) words = await aloud(me, m.text, m.lang || "en"); if (ending) break; if (!words) await later(350);
    } catch (e) { toast(e.message); break; }
  }
  if (call === me) endCall();
}
function endCall() { const c = call; if (!c) return; call = null; micDone(); c.pill.remove(); stopListening(); hush(); show?.set("idle"); callSays(""); const m = box && $("[data-mute]", box); if (m) { m.setAttribute("aria-pressed", "false"); $("span", m).textContent = "Mute"; } side("chat"); }
/** One press: she listens until the person stops speaking. A second press ends it at once. */
async function hearMe(n) {
  if (listening()) return stopListening(); hush();
  const state = $("[role=status]", n), mic = $("[data-mic]", n), say = (t) => { state.textContent = t; };
  if (!filesNow.hear.ready) { if (!$(".need.hear", n)) { const d = download("hear"); d.classList.add("hear"); $(".mouth", n).before(d); } return toast("The speech model has to be downloaded first"); }
  if (!(await askMic())) return; mic.setAttribute("aria-pressed", "true"); say("Listening…"); post("warm", { what: "hear" }).catch(() => {});
  try {
    const sound = await listen(show); if (!sound) return say("I heard nothing. Press the microphone and speak.");
    show.set("think"); say("Writing down what you said…"); const { text } = await post("hear", { wav: sound, lang: options.now("vlang") }); say(""); show.set("idle");
    if (text) await send(text, true); else say("I could not make out any words. Try again.");
  } catch (e) { say(e.message); show.set("idle"); } finally { mic.setAttribute("aria-pressed", "false"); micDone(); }
}
function bubble(m) {
  const n = el(`<div class="say ${m.me ? "me" : ""}">${m.wait ? '<p class="soft">Thinking…</p>' : `<p${/\n {2,}\S/.test(m.text || "") ? ' class="code"' : ""}>${esc(m.text)}</p>`}</div>`);
  if (m.keys?.length) { const l = el('<div class="list"></div>', n); for (const k of m.keys) { const x = known.find(k); if (x) el(li(k, x.n, x.s), l); } bindGo(n); }
  if (m.sum) el(`<p class="soft">Sum: ${esc(m.sum)}</p>`, n);
  if (m.own) el('<p class="soft">From the language model itself, not from the Studio\'s cards. It may be wrong.</p>', n);
  if (m.from?.length) el(`<p class="soft">From ${m.from.map((s) => s.key ? `<button data-go="${esc(s.key)}">${esc(s.name)}</button>` : esc(s.name)).join(", ")}${m.note ? `. ${esc(m.note)}` : ""}</p>`, n), bindGo(n);
  if (m.books?.length) el(`<p class="soft">From the library on this PC: ${m.books.map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)}</a>${p.url.includes("wikipedia.org") ? " (Wikipedia, CC BY-SA)" : ""}`).join(", ")}</p>`, n);
  if (m.pages?.length) el(`<p class="soft">Looked up on the web: ${m.pages.map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)}</a>`).join(", ")}</p>`, n);
  if (m.ask) el(`<button class="btn press">${esc(m.ask.name)}</button>`, n).onclick = () => m.ask.go();
  if (m.look) el(`<button class="btn press">${{ route: "Show the flight", table: "Show the table" }[m.look.kind] || "Show the plan"}</button>`, n).onclick = () => pop(m.look);
  if (m.undo) el('<button class="btn press">Undo</button>', n).onclick = (e) => { m.undo(); m.undo = null; e.currentTarget.remove(); };
  return n;
}
function put(m) { talk.push(m); if (talk.length > 200) talk.shift(); const t = box && $(".talk", box); if (!t) return m; $(".tries", t)?.remove(); m.n = bubble(m); t.append(m.n); m.n.scrollIntoView({ block: "nearest" }); return m; }
async function send(q, spoken) {
  if (busy) return toast("One moment, she is still thinking"); busy = true; hush(); sweep(); const last = talk.at(-1)?.ask;
  if (last?.yes && SURE.test(q.trim())) { put({ me: 1, text: q }); busy = false; const m = put({ text: "Goodbye, and clear skies!" }); last.go(); return m; }
  const before = talk.filter((x) => x.text && !x.wait).slice(-8).map((x) => ({ me: Boolean(x.me), text: x.text })); const mine = put({ me: 1, text: q }); show?.set("think");
  const m = put({ wait: 1 }), began = performance.now(); let slow = 0, frames = 0, on = true;
  (function count() { frames++; if (on) requestAnimationFrame(count); })();
  const clockT = setInterval(() => { slow = Math.round((performance.now() - began) / 1000); const p = m.n && $("p", m.n); if (p && m.wait && slow > 5) p.textContent = `Thinking, ${slow} s`; }, 1000);
  try { await teach(); const d = await post("ask", { q, screen: screen(), sheets: sheets(), place: (({ lat, lon }) => ({ lat, lon }))(A().getObserver()), today: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), picked: pickedKey, last: lastKey, before, call: Boolean(call) }); if (d.do === "quiet") { on = false; clearInterval(clockT); busy = false; show?.set("idle"); for (const x of [m, mine]) { talk.splice(talk.indexOf(x), 1); x.n?.remove(); } return { quiet: true }; } Object.assign(m, await carry(d, q)); present(d, m); } catch (e) { m.text = e.message; }
  on = false; clearInterval(clockT); busy = false; m.wait = 0; keepChat();
  show?.set("idle"); if (m.text && (spoken || loud)) { if (call) callSays("Tara is speaking"); spoke = m.text; if (!call) speak(m.text, m.lang || "en", show); } if (m.did) toast(m.text, m.undo ? "Undo" : "", () => { m.undo?.(); m.undo = null; });
  const old = m.n; m.n = bubble(m); if (old?.isConnected) { old.replaceWith(m.n); m.n.scrollIntoView({ block: "nearest" }); }
  const rate = frames / ((performance.now() - began) / 1000);
  if (performance.now() - began > 4000 && rate < 15 && mind.chip === "auto" && !document.hidden) toast("The 3D picture became slow while Tara was thinking", "Use the processor", () => { setMind("chip", "cpu"); toast("Tara now thinks on the processor"); });
  return m;
}
/** Several things one after another, with the pauses the person asked for. A new word from the person ends it. */
const SURE = /^(?:yes|yes please|yeah|yep|sure|ok|okay|do it|go ahead|haan?|haan ji|ji|ji haan|kar do|haan kar do|हाँ|हां|जी|जी हाँ|कर दो)[.!। ]*$/i;
let walk = 0; const FLIES = /^(go|moon|place|open|date)$/;
async function steps(list) {
  const mine = ++walk, said = [], back = []; let first = true;
  for (const s of list) {
    const pause = s.after ? s.after * 1000 : first ? 0 : FLIES.test(s.do) ? 4500 : 500; first = false;
    await later(pause); if (mine !== walk) return { text: `${said.join(" ")} I stopped there.`.trim() };
    const done = await act(s); if (done.ask) return { text: `${said.join(" ")} ${done.text}`.trim(), ask: done.ask }; if (done.text) { said.push(done.text); toast(done.text); } if (done.undo) back.unshift(done.undo);
  }
  return { text: said.join(" "), undo: back.length ? () => back.forEach((f) => f()) : null };
}
/** Does what Tara chose. Only these actions exist. */
async function carry(d) { const did = ["go", "moon", "place", "zoom", "time", "notes", "date", "set", "open", "close", "press", "steps", "satellites"].includes(d.do); if (did && !["press", "close"].includes(d.do)) away(); return { ...await act(d), did, lang: d.lang }; }
async function act(d) {
  if (d.key) lastKey = d.key;
  if (d.do === "go") { goKey(d.key); return { text: `Here is ${d.name}${d.about ? `, ${d.about}` : ""}.` }; }
  if (d.do === "moon") { run("act:home"); return { text: await S().explorer.open(d.system, d.name) ? `Here is ${d.name}, on its orbit in the moon explorer.` : `The moon explorer is open, but I can't see ${d.name} there.` }; }
  if (d.do === "date") { if (["universe", "models"].includes(A().getMode())) run("act:home"); const t = Date.parse(`${d.date}T12:00:00Z`); clock.set(t); await later(700); return { text: `The sky is now that of ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.${moonOf(t)}` }; }
  if (d.do === "place") { const w = S().worlds; run("act:worlds"); await w.open(d.world, d.index, d.site); return { text: `Here is ${d.name}, ${d.world === "moon" ? "on the Moon" : `on ${d.world[0].toUpperCase()}${d.world.slice(1)}`}.` }; }
  if (d.do === "zoom") { if (d.way === "whole") $("#home").click(); for (let i = 0; i < 4 && d.way !== "whole"; i++) { closer(d.way === "in" ? 0.82 : 1.22); await later(70); } return { text: d.way === "in" ? "Closer." : d.way === "out" ? "Farther away." : "Here is all of it." }; }
  if (d.do === "time") { if (!d.rate) { if (clock.playing) clock.toggle(); return { text: "The time stands still." }; } if (d.rate === 1) clock.now(); else clock.play(d.rate); return { text: d.rate === 1 ? "The clock shows the real time." : `Time runs at ${d.said}.` }; }
  if (d.do === "notes") { const x = S().explorer; if (d.on && !x.element.classList.contains("is-open")) { run("act:explorer"); await later(1500); } const b = $('[data-toggle="sound"]', x.element); if ((b.getAttribute("aria-pressed") === "true") !== d.on) b.click(); return { text: d.on ? "The moons play their notes, one for each time a large moon passes the line to the Sun." : "The moons are quiet." }; }
  if (d.do === "set") { const { said, before } = change(d.options || { [d.option]: d.to }); return said.length ? { text: `${said.join(", ")}.`, undo: () => { for (const [id, v] of Object.entries(before)) options.set(id, v); } } : { text: "It is set like that already." }; }
  if (d.do === "undo") { const m = talk.findLast((x) => x.did); if (!m?.undo) return { text: m ? "That can't be taken back by me. Tell me where to go or what to change." : "There is no change of mine to take back." }; m.undo(); m.undo = null; if (m.n) $$("button", m.n).filter((b) => b.textContent === "Undo").forEach((b) => b.remove()); return { text: "It is as it was before." }; }
  if (d.do === "steps") return steps(d.steps);
  if (d.ask && d.key === "btn:exit") return { text: "Shall I save everything and close Antariksha?", ask: { name: "Save and close", go: () => { S().exit(); setTimeout(() => $("[data-exit-go]")?.click(), 300); }, yes: true } };
  if (d.ask) { const go = () => { d.key ? start(d.key) : press(d.ref, d.value); }; return { text: `That is for you to press: "${d.name}".`, ask: { name: d.name, go } }; }
  if (d.do === "open") { const n = start(d.key); if (options.get(String(d.key).slice(4))?.asks) return { text: "The question is open. Press “Put back” if you want it." }; return { text: n ? `${n} is open.` : "I could not open that." }; }
  if (d.do === "press") return { text: press(d.ref, d.value) || "That button is gone. Ask me once more." };
  if (d.do === "close" && d.many) { let n = 0; while (n < 20 && closeRun("")) { n++; await later(120); } return { text: n ? n === 1 ? "The window is closed. It was the only one." : `${n} windows are closed.` : "There is no window open that I could close." }; }
  if (d.do === "close") return { text: closeRun(d.run) ? `${d.name || "The window"} is closed.` : "There is no window open that I could close." };
  if (d.do === "bye") { if (!call) return { text: "There is no call at the moment." }; ending = true; return { text: "Goodbye, and clear skies!" }; }
  if (d.do === "satellites") return satellites(d);
  if (d.do === "plan" || d.do === "tonight") { const p = d.do === "plan" ? { kind: "plan", name: d.name, stops: d.stops, own: d.own } : tonightPlan(); pop(p); return { text: p.stops.length ? `Here is a plan with ${p.stops.length} stops: ${p.stops.map((s) => s.name).join(", ")}. You can change it, keep it or start it.` : "No bright planet is high enough tonight.", look: p }; }
  if (d.do === "route") { const p = { ...d, kind: "route" }, l = d.legs, on = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); pop(p); return { text: `${d.name}: leave on ${on(l[0].leave)} and arrive on ${on(l.at(-1).arrive)}. ${l.length === 1 ? `The flight takes ${l[0].days < 700 ? `${l[0].days} days` : `${(l[0].days / 365.25).toFixed(1)} years`}.` : ""}${d.notes.length ? ` ${d.notes.join(" ")}` : ""}`, look: p }; }
  if (d.do === "answer") return { text: d.answer || "I found no words for that. Please ask once more.", from: d.sources, sum: d.sum, pages: d.pages, books: d.books };
  if (d.do === "table") { const p = { ...d, kind: "table" }; pop(p); const few = d.rows.length < 13, names = d.rows.slice(0, few ? 12 : 4).map((r) => r.name).join(", "); return { text: few ? `${d.name}: ${names}. Their data is in the table beside the chat.` : `${d.name}: ${names} and ${d.rows.length - 4} more. All ${d.rows.length} are in the table beside the chat.`, look: p }; }
  if (d.do === "note") return { text: d.text };
  if (d.do === "find") { const keys = (await byMeaning(d.q)).filter((k) => known.find(k)).slice(0, 5); return keys.length ? { text: "This comes closest:", keys } : { text: d.model === false ? "I know names and windows only until my files are here. For whole sentences press Download above." : "I found nothing like that. Try other words." }; }
  return { text: "I could not work that out. Please say it in other words." };
}
/** The Moon and the Hindu calendar of a day, for a birthday or another date. */
function moonOf(t) {
  try { if (Math.abs(t - Date.now()) < DAY) return ""; const p = panchang(), of = (k) => p.rows.find(([n]) => n.startsWith(k))?.[1] || "", lit = of("Moon illuminated"); return ` ${Math.round(parseFloat(lit))}% of the Moon is lit. In the Hindu calendar it is ${of("Paksha").split(" ")[0]} ${of("Tithi").split(" · ")[0]}, with the Moon in ${of("Nakshatra").split(" · ")[0]}.`; } catch { return ""; }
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
  let i = 0, timer = 0, alone = false; sweep(true); const b = frameWin("taratour", `Tour: ${d.name}`, "", 420, "tara"), n = b.closest(".win"); n.classList.add("clear"); n.dataset.glass = "0";
  if (innerWidth > 760) Object.assign(n.style, { left: box?.isConnected ? "506px" : "100px", top: "auto", bottom: "150px" });
  const next = () => { if (!b.isConnected) return clearTimeout(timer); if (i < d.stops.length - 1) { i++; stop(); } else { alone = false; stop(true); } };
  const stop = (still) => {
    clearTimeout(timer); const s = d.stops[i]; if (!still) { s.go ? s.go() : goKey(s.key); }
    b.innerHTML = `<p class="soft">Stop ${i + 1} of ${d.stops.length}</p><h2>${esc(s.name)}</h2><p class="tourtext">${esc((s.about || s.text).replace(/\s*—\s*/g, ", "))}</p><div class="btns"><button class="btn sq press" data-b aria-label="The one before" ${i ? "" : "disabled"}>${I("prev")}</button><button class="btn main press" data-n>${i < d.stops.length - 1 ? `Next: ${esc(d.stops[i + 1].name)}` : "Done"}</button><button class="btn sq press" data-p aria-pressed="${alone}" aria-label="Go on by itself, 40 seconds each" data-tip="Go on by itself, 40 seconds each">${I(alone ? "pause" : "play")}</button></div>`;
    $("[data-b]", b).onclick = () => { i--; stop(); }; $("[data-n]", b).onclick = () => (i < d.stops.length - 1 ? next() : closeWin("taratour")); $("[data-p]", b).onclick = () => { alone = !alone; stop(true); };
    if (alone) timer = setTimeout(next, 40000);
  };
  away(); stop();
}

// ── for you ───────────────────────────────────────────────
const EYES = [["moon", "Moon"], ["mercury", "Mercury"], ["venus", "Venus"], ["mars", "Mars"], ["jupiter", "Jupiter"], ["saturn", "Saturn"]], WAYS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
/** The best hour of each bright world between dusk and dawn of the coming night. */
function tonight() {
  const o = A().getObserver(), start = new Date(); start.setHours(12, 0, 0, 0); if (Date.now() < +start - 4 * 36e5) start.setDate(start.getDate() - 1);   // before 8 in the morning it is still last night
  const dark = []; for (let t = +start; t < +start + DAY; t += 12e5) if (t > Date.now() - 6e5 && heightOf(direction("sun", t), t, o).up < -6) dark.push(t);
  return EYES.map(([id, n]) => { let best = null; for (const t of dark) { const h = heightOf(direction(id, t), t, o); if (h.up > 10 && (!best || h.up > best.up)) best = { ...h, t }; } return best && { id, n, ...best }; }).filter(Boolean);
}
function tonightPlan() {
  return { kind: "plan", sky: true, name: "Tonight's sky", stops: tonight().sort((a, b) => a.t - b.t).map((w) => { const text = `${hour(w.t)}, ${Math.round(w.up)}° up in the ${WAYS[Math.round(w.way / 45) % 8]}`, c = A().getCards().find((c) => c.id === `solar/${w.id}`); return { key: `card:solar/${w.id}`, name: w.n, text, about: `Best at ${text}. ${c?.fieldNote || ""}`, go: () => { away(); clock.set(w.t); window.__antarikshaShell.lookAt(w.id); } }; }) };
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
  const d = await get("learn"), n = page(`<p class="lead">Twelve subjects, a few stops each. ${d.learn ? "What you have seen gets a tick." : "Ticks need “Remember what I look at”, under General."}</p>${d.topics.map((t) => `<div class="acc ${t.id === d.now ? "open" : ""}" data-topic="${t.id}"><button aria-expanded="${t.id === d.now}"><span>${esc(t.name)}<small>${esc(t.hi)}, ${t.done} of ${t.steps.length} seen${t.best != null ? `, best quiz ${Math.round(t.best * 100)}%` : ""}</small></span>${I("down")}</button><div class="fold"><div><div class="list">${t.steps.map((s) => li(s.key, s.name, "", s.seen ? "check" : "go")).join("")}</div><div class="btns"><button class="btn main press" data-tour>${I("play")}Take me through</button>${t.quiz ? '<button class="btn press" data-quiz>Quiz</button>' : ""}</div></div></div></div>`).join("")}`);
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
    if (i >= of) { post("memory", { do: "quiz", topic: id, right, of }).catch(() => {}); room.innerHTML = `<p class="big">${right} of ${of}</p><p class="lead">${right === of ? "All right. On to the next subject?" : "The cards hold every answer, so have another look."}</p><div class="btns"><button class="btn main press" data-a>Once more</button><button class="btn press" data-b>All subjects</button></div>`; $("[data-a]", room).onclick = () => quiz(id); $("[data-b]", room).onclick = paint; return; }
    const q = d.questions[i]; room.innerHTML = `<p class="soft">${esc(d.name)}, ${i + 1} of ${of}</p><h2>${esc(q.q)}</h2><div class="list answers">${q.a.map((a, k) => `<button class="li" data-k="${k}"><span>${esc(a)}</span></button>`).join("")}</div><div class="more"></div>`;
    $$("[data-k]", room).forEach((b) => { b.onclick = () => { const ok = Number(b.dataset.k) === q.right; if (ok) right++; $$("[data-k]", room).forEach((x) => { x.disabled = true; const k = Number(x.dataset.k); if (k === q.right) { x.classList.add("right"); x.append(el(I("check"))); } else if (x === b) { x.classList.add("wrong"); x.append(el(I("x"))); } }); $(".more", room).innerHTML = `<p class="lead">${ok ? "Right." : `It is ${esc(q.a[q.right])}.`} ${esc(q.more)}</p><div class="btns"><button class="btn main press" data-n>${i < of - 1 ? "Next" : "Result"}</button><button class="btn press" data-go="${esc(q.key)}">See ${esc(q.name)}</button></div>`; bindGo($(".more", room)); $("[data-n]", room).onclick = () => { i++; step(); }; $("[data-n]", room).focus({ preventScroll: true }); }; });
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
  const n = page(`${h.list.length ? `<h3>To put right</h3><div class="list">${h.list.map((x, i) => `<div class="row"><span>${esc(x.text)}</span><button class="btn press" data-h="${i}">${esc(x.button)}</button></div>`).join("")}</div>` : ""}
    ${m.auto.length ? `<h3>Habits you agreed to</h3><div class="list">${m.auto.map((a, i) => { const x = options.get(a.option); return x ? `<div class="row"><span>${esc(x.n)}: ${esc(options.word(a.option, a.value))}<small>When you open ${PLACE[a.mode]}</small></span><button class="btn press" data-a="${i}">Stop</button></div>` : ""; }).join("")}</div>` : ""}
    <h3>What I remember</h3>${m.seen.length ? `<div class="list short">${m.seen.map((s) => `<div class="withsub">${li(s.key, s.name, `${s.times} ${s.times === 1 ? "time" : "times"}, ${new Date(s.last * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`)}<button class="x" data-f="${esc(s.key)}" aria-label="Forget ${esc(s.name)}" data-tip="Forget">${I("bin")}</button></div>`).join("")}</div><div class="btns"><button class="btn press" data-all>${I("bin")}Forget everything</button></div>` : '<p class="soft">Nothing yet.</p>'}<p class="soft">Your chats are kept apart from this. You can delete them in Tara's window, under the three dots.</p><p class="soft">Only in this file on your PC: ${esc(m.file)}</p>
    <h3>The numbers on the cards</h3><div class="facts-check"><div class="btns"><button class="btn press" data-check>Compare with JPL's table</button></div></div>`);
  bindGo(n);
  $$("[data-sw]", n).forEach((b) => { b.onclick = async () => { const v = b.getAttribute("aria-checked") !== "true"; b.setAttribute("aria-checked", v); options.get(b.dataset.sw).set(v); }; });
  $$("[data-h]", n).forEach((b) => { b.onclick = () => { shrink("tara"); run(h.list[b.dataset.h].do); }; }); $$("[data-a]", n).forEach((b) => { b.onclick = async () => { const a = m.auto[b.dataset.a]; await post("memory", { do: "habit-stop", mode: a.mode, option: a.option }).catch(tell); await load(); paint(); }; });
  $$("[data-f]", n).forEach((b) => { b.onclick = async () => { await post("memory", { do: "forget", key: b.dataset.f }).catch(tell); b.closest(".withsub").remove(); }; });
  $("[data-all]", n)?.addEventListener("click", async (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.lastChild.data = "Press again to forget all of it"; return; } await post("memory", { do: "forget" }).catch(tell); await load(); toast("Forgotten"); paint(); });
  $("[data-check]", n).onclick = async (e) => { e.currentTarget.disabled = true; try { const d = await get("facts"); $(".facts-check", n).innerHTML = `<p class="lead">${d.looked} sizes and masses compared with JPL's tables of ${esc(d.fetched)}. ${d.found.length ? `${d.found.length} differ:` : "All agree."}</p><div class="list">${d.found.map((f) => li(f.key, `${f.name}, ${f.what.toLowerCase()}`, f.off === null ? `The card names two values, ${f.card}` : `Card ${f.card}. JPL ${f.jpl}`)).join("")}</div>`; bindGo(n); } catch (x) { tell(x); } }; return n;
}

async function filesPage() { const n = page('<p class="lead">Each part is fetched only when you want it, and stays on this PC.</p>'); for (const w of ["find", "ask", "hear"]) n.append(download(w)); return n; }

// ── what you do, if you agreed ────────────────────────────
const PLACE = { solar: "Worlds", satellites: "Sky", universe: "Universe", models: "Spacecraft in 3D" };
const seen = (key, name) => { pickedKey = key; if (mind.learn && name) post("memory", { do: "seen", key, name }).catch(() => {}); };
addEventListener("antariksha:select", (e) => { const d = e.detail || {}; if (!d.name) return; const c = d.cardId || A().getCards().find((c) => c.name.toLowerCase() === d.name.toLowerCase())?.id; const key = c ? `card:${c}` : d.satellite && d.point?.id ? `sat:${d.point.id}` : d.kind === "moon" ? `moon:${d.name}` : ""; if (key) seen(key, d.name); });
addEventListener("antariksha:deselect", () => { pickedKey = ""; });
addEventListener("antariksha:mission", (e) => seen(`mission:${e.detail.id}`, e.detail.name));
let keepT = 0; const keepSetup = (soon) => { clearTimeout(keepT); keepT = setTimeout(() => post("memory", { do: "setup", values: options.kept() }).catch(() => {}), soon); };
addEventListener("antariksha:options", () => keepSetup(0));    // all options at once: without this the next start would bring the old ones back
addEventListener("antariksha:option", (e) => {
  const { id, value, t } = e.detail; keepSetup(1500);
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
  const b = frameWin("hello", "Hello, I am Tara", `<p class="lead">I find things by their meaning, suggest what to see next and teach step by step. What may I do? What I remember stays on this PC. For some questions I look on the web; only the search words leave this PC. You can switch that off in Settings, Tara.</p>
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
  let slow = 0, told = false, low = 0;
  for (;;) {
    const f = await pace(6); if (!f || S().overlays.size) { await later(5000); continue; } const q = options.now("quality");
    if (!memory.tuned) { const heavy = f < 26 && ["ultra", "high", "balanced"].includes(q); if (heavy && !low++) { await later(120000); continue; } memory.tuned = heavy ? "auto" : q; post("memory", { do: "tuned", quality: memory.tuned }).catch(() => {}); if (heavy) change({ quality: "auto" }, "Picture quality now follows your PC"); } else if (f < 18 && !["auto", "battery"].includes(q)) { if (++slow >= 3 && !told) { told = true; toast("The picture stutters", "Make it smoother", () => change({ quality: "auto" })); } } else slow = 0;
    await later(memory.tuned ? 20000 : 1000);
  }
}
const free = () => !$("#talk") && !S().overlays.size && !$("#wins .win") && !document.hidden;
export async function startTara() {
  window.__antarikshaTara = { mind, setMind, get tuned() { return memory?.tuned; }, open: tara, send: (q) => tara("ask", q) };
  fetch("/packs/names.json").then((r) => r.json()).then((d) => { Object.assign(otherNames, d.names); known.again(); }).catch(() => {});
  try { await load(); } catch { return; }                     // opened from another device: Tara stays with this PC
  fetch("/api/studio/updates").then((r) => r.json()).then((d) => { mind.daily = Boolean(d.settings?.auto); }).catch(() => {});
  if (!Object.keys(options.kept()).length && Object.keys(memory.setup).length) { for (const [id, v] of Object.entries(memory.setup)) if (options.get(id)?.keep) options.set(id, v); }
  await later(12000); teach(); tune();
  if (mind.learn === null) { while (!free()) await later(2000); await later(1500); if (free()) welcome(); return; }
  await later(8000); note(); setInterval(note, 36e5);
}
