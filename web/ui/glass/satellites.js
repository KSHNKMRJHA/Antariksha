// Earth and its satellites: the filter card (country, purpose, orbit, user, launch, name) and the pictures
// that satellites sent lately. The filter works in the page (app.js): every satellite is there already.
import { $, el, esc, I, pickOne, frameWin, show, head, toast, whole, run } from "/ui/glass/shell.js";
import { fetchTo } from "/ui/glass/store.js";

const A = () => window.__antariksha, byId = (id) => document.getElementById(id), num = (n) => n.toLocaleString("en-US");
const ASK = [
  ["country", "Country", () => A().getSatellitePlaces().map((p) => [p.id, p.name])],
  ["use", "What it is for", () => [["com", "Phone, internet and TV"], ["img", "Pictures of Earth"], ["met", "Weather"], ["nav", "Finding the way, like GPS"], ["sci", "Science"], ["tech", "Tests"], ["sig", "Listening and early warning"], ["crew", "Stations and their ships"], ["none", "Not known"]]],
  ["orbit", "Orbit", () => [["low", "Low, under 2,000 km"], ["sun", "Low, same time of day each pass"], ["middle", "Middle"], ["geo", "Stays above one place"], ["long", "Long ellipse"]]],
  ["user", "Who uses it", () => [["business", "Companies"], ["civil", "Government and science"], ["defence", "Military"], ["amateur", "Schools and amateurs"]]],
  ["since", "Launched", () => [["30", "In the last 30 days"], ["365", "In the last year"], ["2020", "2020 or later"], ["2010", "2010 or later"]]],
];
/** Satellites whose pictures the viewer can show. */
const SEES = { 60133: "east", 51850: "west", 41836: "himawari", 43013: "india", 40390: "epic", 36395: "sun" };

export function filterCard() {
  let shown = 60;
  const answers = (key) => { const counts = A().countSatellites(key), now = A().getSatelliteFilter()[key]; return ASK.find((a) => a[0] === key)[2]().map(([v, n]) => [v, n, counts.get(v) || 0]).filter((o) => o[2] || o[0] === now).sort((a, b) => (key === "since" ? 0 : b[2] - a[2])); };
  show("satellites", `${head("Satellites", "Choose which ones you see")}<input class="field" placeholder="Name or number: ISS, Starlink, INSAT" aria-label="Search satellites by name"><div class="rows">${ASK.map(([k, n]) => `<div class="row"><span>${n}</span><button class="sel press" data-ask="${k}" aria-label="${n}" aria-haspopup="menu"><span></span>${I("down")}</button></div>`).join("")}<div class="row"><span>Station as a 3D model</span><button class="sel press" data-station aria-label="Station as a 3D model"><span></span>${I("down")}</button></div></div>
    <div class="btns"><button class="btn press" data-all>${I("list")}Show all</button><button class="btn press" data-feeds>${I("cam")}Their pictures</button><button class="btn sq press" data-dash data-tip="Dashboard" aria-label="Satellite dashboard">${I("sky")}</button></div><p class="lead" data-n aria-live="polite"></p><div class="list found"></div>`, (n) => {
    const find = $("input", n), list = $(".found", n); let wait;
    const draw = () => {
      if (!n.contains(list)) return removeEventListener("antariksha:satellites", draw);
      const f = A().getSatelliteFilter(), r = A().getRecords() || [], total = A().getSatelliteTotal();
      ASK.forEach(([k, , o]) => { const b = $(`[data-ask=${k}]`, n); b.firstElementChild.textContent = f[k] ? o().find((x) => x[0] === f[k])?.[1] || f[k] : "All"; b.setAttribute("aria-description", b.firstElementChild.textContent); b.classList.toggle("on", Boolean(f[k])); });
      if (A().getMode() !== "satellites" || !total) { $("[data-n]", n).textContent = "Reading the list…"; list.innerHTML = ""; return; }
      if (find !== document.activeElement) find.value = f.q || "";
      $("[data-n]", n).textContent = r.length === total ? `All ${num(total)} satellites` : r.length ? `${num(r.length)} of ${num(total)} satellites` : f.q ? `None is called “${f.q}”${ASK.some(([k]) => f[k]) ? " with these choices" : ""}. Press Show all to start again.` : "None fits. Take one of the choices back.";
      list.innerHTML = r.slice(0, shown).map((s) => `<button class="li" data-id="${esc(s.id)}"><span>${esc(s.name)}<small>${esc(s.owner || "")}</small></span><small>${num(Math.round(s.altitudeKm))} km</small></button>`).join("") + (r.length > shown ? `<button class="li" data-more><span>Show more</span><small>${num(r.length - shown)} left</small></button>` : "");
    };
    $("[data-all]", n).onclick = () => { find.value = ""; byId("satelliteFeed").value = "all"; A().getSatelliteGroup() ? A().setSatelliteGroup("") : A().setSatelliteFilter({ country: "", use: "", orbit: "", user: "", since: "", q: "" }); };
    $("[data-feeds]", n).onclick = () => feeds(); $("[data-dash]", n).onclick = () => run("win:dashboard");
    n.querySelectorAll("[data-ask]").forEach((b) => { b.onclick = () => { const k = b.dataset.ask; pickOne(b, [["", "All"], ...answers(k).map(([v, t, c]) => [v, `${t}  ${num(c)}`])], A().getSatelliteFilter()[k], (v) => { shown = 60; A().setSatelliteFilter({ [k]: v }); }); }; });
    // the button and the list of the program do the work; here they are one choice
    const model = byId("spacecraftModels"), which = byId("spacecraftChoice"), here = $("[data-station]", n), station = () => (model.dataset.enabled === "true" ? which.value : "");
    const say = () => { here.firstElementChild.textContent = { "": "None", "iss-model": "ISS", "tiangong-model": "Tiangong" }[station()]; };
    here.onclick = () => pickOne(here, [["", "None"], ["iss-model", "ISS"], ["tiangong-model", "Tiangong"]], station(), (v) => {
      if (v) { which.value = v; if (station() === v) which.dispatchEvent(new Event("change")); }
      if (Boolean(v) !== (model.dataset.enabled === "true")) model.click();
      setTimeout(say, 60);
    });
    say();
    find.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { shown = 60; byId("searchInput").value = find.value; A().setSatelliteFilter({ q: find.value }); }, 180); };
    list.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; if (b.hasAttribute("data-more")) { shown += 200; return draw(); } A().selectSatellite(b.dataset.id); };
    addEventListener("antariksha:satellites", draw); draw();
  });
}
export const canSee = (id) => SEES[id];

// ── pictures from satellites ──────────────────────────────
const FEEDS = [
  ["india", "India by day", "NOAA-20, one picture a day", "NASA and NOAA, NOAA-20 VIIRS"],
  ["india-night", "India at night", "NOAA-20, one picture a night, with the lights of the cities", "NASA and NOAA, NOAA-20 VIIRS"],
  ["himawari", "Asia and Australia", "Himawari-9, heat picture, every 10 minutes. Cold high clouds are in colour", "JMA Himawari-9, through NASA GIBS"],
  ["east", "The Americas", "GOES-19, every 10 minutes", "NOAA GOES-19, through NASA GIBS"],
  ["west", "The Pacific", "GOES-18, every 10 minutes", "NOAA GOES-18, through NASA GIBS"],
  ["epic", "The whole Earth in one look", "DSCOVR, from 1.5 million km away", "NASA EPIC on DSCOVR"],
  ["india-now", "India and its ocean", "Meteosat, heat picture, every 30 minutes", "EUMETSAT Meteosat"],
  ["india-colour", "India in colour", "Meteosat. By day in natural colours: plants green, ice clouds blue", "EUMETSAT Meteosat"],
  ["india-dust", "Dust over Arabia and India", "Meteosat. Dust in pink, high clouds in dark red", "EUMETSAT Meteosat"],
  ["europe", "Europe and Africa", "Meteosat in natural colours, at night with the lights of the cities, every 30 minutes", "EUMETSAT Meteosat"],
  ["world-clouds", "Clouds of the whole world", "Many weather satellites as one map, every 3 hours", "EUMETSAT and its partners"],
  ["globe", "The whole world as a map", "NOAA-20, one map a day", "NASA and NOAA, NOAA-20 VIIRS"],
  ["sun", "The Sun, hot gas", "Solar Dynamics Observatory, every 15 minutes", "NASA SDO, AIA team"],
  ["spots", "The Sun, sunspots", "Solar Dynamics Observatory, every 15 minutes", "NASA SDO, HMI team"],
  ["crown", "Around the Sun", "GOES-19, the disc in the middle covers the Sun", "NOAA GOES-19 CCOR-1"],
  ["corona-film", "Around the Sun, as a film", "GOES-19. Clouds of gas leave the Sun at up to 3,000 km a second", "NOAA GOES-19 CCOR-1"],
  ["wide-corona-film", "Far around the Sun, as a film", "SOHO. Planets and comets pass through this picture too", "ESA and NASA, SOHO LASCO C3"],
  ["wind-film", "Solar wind, the coming days", "A computer model, not a photo: the wind from the Sun on its way to Earth", "NOAA, WSA-Enlil"],
  ["aurora-film", "Northern lights", "Where they are likely, seen from above the pole", "NOAA, OVATION"],
  ["aurora-south-film", "Southern lights", "Where they are likely, seen from above the pole", "NOAA, OVATION"],
];
const FIXED = { sun: "sun-0171", spots: "sun-HMIIC", crown: "sun-crown" };
let at = "india";
export async function feeds(which = at) {
  at = which;
  const b = frameWin("feeds", "Pictures from satellites", `<div class="split feeds"><div class="side" role="tablist">${FEEDS.map(([id, n]) => `<button role="tab" data-f="${id}">${n}</button>`).join("")}</div><div><div class="eye"><img alt="" draggable="false"><p class="lead"></p></div><div class="btns step"><button class="btn sq press" data-s="-1" aria-label="The one before">${I("prev")}</button><button class="btn sq press" data-play aria-label="Play the pictures">${I("play")}</button><button class="btn sq press" data-s="1" aria-label="The next one">${I("next")}</button><div class="slide" role="slider" tabindex="0" aria-label="Time of the picture"></div><button class="btn sq press" data-full aria-label="Large">${I("full")}</button><button class="btn sq press" data-save aria-label="Save this picture" data-tip="Save this picture">${I("get")}</button></div><p class="lead" data-about></p></div></div>`, 980, "cam");
  const box = $(".eye", b), img = $("img", box), note = $("p", box), bar = $(".slide", b), play = $("[data-play]", b), good = new Map();
  let frames = [], i = 0, playing = false, turn = 0, k = 1, x = 0, y = 0, alive = 0;
  const here = () => b.isConnected && $(".eye", b) === box;
  const place = () => { img.style.transform = `translate(${x}px,${y}px) scale(${k})`; };
  const load = (n) => { const f = frames[n]; if (!f) return Promise.resolve(null); if (!good.has(f.id)) good.set(f.id, new Promise((ok) => { const p = new Image(); p.onload = () => (p.decode?.() || Promise.resolve()).then(() => ok(p.src), () => ok(p.src)); p.onerror = () => ok(null); p.src = `/api/live/picture?id=${f.id}`; })); return good.get(f.id); };
  const when = (t) => (t ? new Date(t.length === 10 ? t + "T12:00:00Z" : t).toLocaleString("en-GB", t.length === 10 ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "The newest one");
  async function go(n, dir = -1) {
    const mine = ++alive; i = Math.max(0, Math.min(frames.length - 1, n)); bar.style.setProperty("--v", frames.length > 1 ? i / (frames.length - 1) : 1);
    const about = FEEDS.find((f) => f[0] === at), text = () => { $("[data-about]", b).textContent = `${when(frames[i]?.time)}. ${about[2]}. Picture: ${about[3]}.`; }; text();
    if (!img.src) note.textContent = "Fetching the picture…";
    const src = await load(i); if (mine !== alive || !here()) return;
    if (!src) { if (frames[i + dir]) return go(i + dir, dir); note.textContent = "The picture could not be fetched. Check the internet connection."; note.hidden = false; return; }
    img.src = src; img.alt = about[1]; note.hidden = true; load(i + 1); load(i - 1);
  }
  async function start(id) {
    at = id; playing = false; play.innerHTML = I("play"); k = 1; x = y = 0; place(); img.removeAttribute("src"); note.hidden = false; note.textContent = "Fetching the picture…"; frames = []; const mine = ++turn;
    b.querySelectorAll("[data-f]").forEach((t) => t.setAttribute("aria-selected", t.dataset.f === id));
    try {
      if (FIXED[id]) frames = [{ id: FIXED[id], time: "" }];
      else if (id === "epic") frames = ((await (await fetch("/api/live?part=earth")).json()).data?.pictures || []).map((p) => ({ id: "earth-" + p.id, time: p.time }));
      else frames = (await (await fetch(`/api/live/feed?name=${id}`)).json()).frames || [];
    } catch { /* no program, no list */ }
    if (mine !== turn || !here()) return;
    [play, bar, ...b.querySelectorAll("[data-s]")].forEach((n) => { n.style.visibility = frames.length > 1 ? "" : "hidden"; });
    if (!frames.length) { note.textContent = "No list of pictures came. Check the internet connection."; return; }
    go(frames.length - 1);
  }
  play.onclick = async () => {
    playing = !playing; play.innerHTML = I(playing ? "pause" : "play"); if (!playing) return;
    if (i >= frames.length - 1) i = -1;
    while (playing && here()) { const t = performance.now(); if (i >= frames.length - 1) { await new Promise((r) => setTimeout(r, 900)); if (!playing) return; await go(0, 1); } else await go(i + 1, 1); await new Promise((r) => setTimeout(r, Math.max(30, 160 - (performance.now() - t)))); }
  };
  const stop = () => { if (playing) play.click(); };
  b.querySelectorAll("[data-s]").forEach((n) => { n.onclick = () => { stop(); go(i + Number(n.dataset.s), Number(n.dataset.s)); }; });
  b.querySelectorAll("[data-f]").forEach((n) => { n.onclick = () => start(n.dataset.f); });
  window.__antarikshaShell.slider(bar, (f) => { stop(); go(Math.round(f * (frames.length - 1))); });
  $("[data-full]", b).onclick = () => whole(box); $("[data-save]", b).onclick = (e) => { if (frames[i]) fetchTo(`picture:${frames[i].id}`, e.currentTarget); };
  const zoom = (f, cx, cy) => { const r = box.getBoundingClientRect(), n = Math.max(1, Math.min(10, k * f)), px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2; x = px - (px - x) * n / k; y = py - (py - y) * n / k; k = n; if (k === 1) x = y = 0; place(); };
  box.onwheel = (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); };
  box.ondblclick = (e) => { if (k > 1) { k = 1; x = y = 0; place(); } else zoom(3, e.clientX, e.clientY); };
  const down = new Map(); let gap = 0;
  box.onpointerdown = (e) => { down.set(e.pointerId, e); box.setPointerCapture(e.pointerId); gap = 0; };
  box.onpointermove = (e) => { const p = down.get(e.pointerId); if (!p) return; if (down.size === 1 && k > 1) { x += e.clientX - p.clientX; y += e.clientY - p.clientY; place(); } down.set(e.pointerId, e); if (down.size === 2) { const [a, c] = [...down.values()], d = Math.hypot(a.clientX - c.clientX, a.clientY - c.clientY); if (gap) zoom(d / gap, (a.clientX + c.clientX) / 2, (a.clientY + c.clientY) / 2); gap = d; } };
  box.onpointerup = box.onpointercancel = (e) => { down.delete(e.pointerId); gap = 0; };
  start(at);
}
