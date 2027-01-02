// Live from space: films of the Sun, sounds that spacecraft recorded, radio of satellites, the readings of
// space weather, radar pictures and the sharpest free pictures of the Earth. And the browser window with the
// station's cameras and the weather pages of ISRO.
import { $, I, esc, clamp, frameWin, toast, whole, run } from "/ui/glass/shell.js";
import { fetchTo } from "/ui/glass/store.js";
import { catalogue, readAloud, bindRead } from "/ui/glass/maps.js";

const volume = () => clamp(Number(window.__antarikshaStudio?.prefs?.mediaVolume ?? 0.8), 0, 1);
const day = (t, o = { day: "numeric", month: "long", year: "numeric" }) => new Date(t.length === 10 ? `${t}T12:00:00Z` : t).toLocaleString("en-GB", o);
const clock = (t) => day(t, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const saveButton = (what, t = "Save") => `<button class="btn press" data-save="${esc(what)}">${I("get")}<span>${t}</span></button>`;
const bindSave = (b) => b.querySelectorAll("[data-save]").forEach((n) => { n.onclick = () => fetchTo(n.dataset.save, n); });

const PARTS = [["films", "The Sun in motion"], ["readings", "Space weather"], ["sounds", "Sounds of space"], ["radio", "Radio of satellites"], ["radar", "Radar pictures"], ["sharp", "Very sharp pictures"]];
let part = "films", radioOf = 25544;

export async function live(which = part) {
  const [name, id] = which.split("-"); part = PARTS.some((p) => p[0] === name) ? name : "films"; if (part === "radio" && id) radioOf = Number(id);
  const b = frameWin("live", "Live from space", `<div class="split live"><div class="side" role="tablist">${PARTS.map(([k, n]) => `<button role="tab" data-p="${k}" aria-selected="${k === part}">${n}</button>`).join("")}</div><div data-in><p class="lead">Fetching…</p></div></div>`, 980, "sky");
  b.querySelectorAll("[data-p]").forEach((n) => { n.onclick = () => live(n.dataset.p); });
  const box = $("[data-in]", b);
  try { const c = await catalogue(); if (box.isConnected) await { films, readings, sounds, radio, radar, sharp }[part](box, c, id); } catch (e) { if (box.isConnected) box.innerHTML = e.name === "Gone" ? `<p class="lead">${esc(e.message)}</p>` : `<p class="lead">This could not be fetched. Check the internet connection.</p><p class="note">${esc(e.message)}</p>`; return; }
  if (box.isConnected) { bindSave(box); bindRead(box); }
}

const pickList = (list, at, k = "data-i") => `<div class="list">${list.map((x) => `<button class="li" ${k}="${esc(x.id)}" aria-pressed="${String(x.id) === String(at)}"><span>${esc(x.name)}<small>${esc(x.about)}</small></span></button>`).join("")}</div>`;

// ── the Sun in motion ─────────────────────────────────────
let film = "";
function films(box, c) {
  const f = c.films.find((x) => x.id === film) || c.films[0]; film = f.id;
  box.innerHTML = `<div class="eye"><video src="${esc(f.url)}" controls controlslist="nofullscreen nodownload noremoteplayback" disablepictureinpicture loop autoplay muted playsinline></video></div><p class="note" data-say>The last two days, from NASA's Solar Dynamics Observatory.</p><div class="btns wrap"><button class="btn sq press" data-full aria-label="Full screen">${I("full")}</button>${saveButton(`film:${f.id}`, "Save the film")}${readAloud("live/sun-films")}</div>${pickList(c.films, film)}`;
  $("[data-full]", box).onclick = () => whole($(".eye", box));
  $("video", box).onerror = () => { $("[data-say]", box).textContent = "The film could not be fetched. Check the internet connection."; };
  box.querySelectorAll("[data-i]").forEach((n) => { n.onclick = () => { film = n.dataset.i; films(box, c); bindSave(box); bindRead(box); }; });
}

// ── sounds ────────────────────────────────────────────────
let sound = "";
function sounds(box, c) {
  const s = c.sounds.find((x) => x.id === sound);
  box.innerHTML = `<p class="lead">Real radio waves, picked up by spacecraft and played as sound. Nobody could hear them with their ears: space has no air.</p>
    ${s ? `<h3>${esc(s.name)}</h3><audio src="${esc(s.url)}" controls controlslist="nodownload noremoteplayback" autoplay></audio>` : ""}<div class="btns wrap">${s ? saveButton(`sound:${s.id}`, "Save the sound") : ""}${readAloud("live/sounds")}</div>${pickList(c.sounds, sound)}<p class="note">University of Iowa, D. Gurnett and W. Kurth, CC BY 4.0.</p>`;
  const a = $("audio", box); if (a) { a.volume = volume(); a.onerror = () => toast("The sound could not be fetched. Check the internet connection."); }
  box.querySelectorAll("[data-i]").forEach((n) => { n.onclick = () => { sound = n.dataset.i; sounds(box, c); bindSave(box); bindRead(box); }; });
}

// ── radio ─────────────────────────────────────────────────
async function radio(box, c) {
  const known = c.radio.find((r) => r.id === radioOf);
  box.innerHTML = `<p class="lead">Volunteers all over the world listen to satellites that fly over them. These are their latest recordings.</p><div class="btns wrap">${c.radio.map((r) => `<button class="btn press" data-r="${r.id}" aria-pressed="${r.id === radioOf}">${esc(r.name)}</button>`).join("")}${readAloud("live/radio")}</div><p class="lead" data-about>${esc(known?.about || `Satellite ${radioOf}`)}</p><div data-play></div><div class="list" data-l><p class="note">Asking the stations…</p></div>`;
  box.querySelectorAll("[data-r]").forEach((n) => { n.onclick = () => { radioOf = Number(n.dataset.r); live("radio"); }; });
  const d = await (await window.__antarikshaLink.ask(`/api/feeds/radio?id=${radioOf}`)).json(); if (!box.isConnected) return; const l = $("[data-l]", box);
  if (!d.list?.length) { l.innerHTML = `<p class="lead">${d.error ? "The list of recordings could not be fetched." : "No station has recorded this satellite lately. Many satellites don't send on the bands that volunteers listen to."}</p>`; return; }
  l.innerHTML = d.list.map((r) => `<button class="li" data-o="${r.id}"><span>${esc(r.what || r.mode || "Signal")}<small>${esc(r.station)}, ${clock(r.start)}${r.hz ? `, ${(r.hz / 1e6).toFixed(3)} MHz` : ""}</small></span><small>${r.sound ? "Sound" : "Picture"}</small></button>`).join("");
  l.onclick = (e) => {
    const n = e.target.closest("[data-o]"), r = n && d.list.find((x) => String(x.id) === n.dataset.o); if (!r) return; l.querySelectorAll("[data-o]").forEach((x) => x.setAttribute("aria-pressed", x === n));
    const p = $("[data-play]", box);
    p.innerHTML = `${r.sound ? `<audio src="${esc(r.sound)}" controls autoplay></audio>` : ""}${r.picture ? `<img class="fall" src="${esc(r.picture)}" alt="The signal as a picture: time runs upwards, brighter is stronger">` : ""}<p class="note">Heard by ${esc(r.station)}. SatNOGS network, CC BY-SA 4.0. The picture shows the signal: time from bottom to top, frequency from left to right.</p><div class="btns wrap">${r.sound ? saveButton(`radio:${radioOf}@${r.id}`, "Save the sound") : ""}</div>`;
    const a = $("audio", p), fall = $(".fall", p); if (a) { a.volume = volume(); a.onerror = () => toast("The recording could not be fetched. Try another one."); } if (fall) fall.onerror = () => fall.remove(); bindSave(p); p.scrollIntoView({ block: "nearest" });
  };
}

// ── space weather ─────────────────────────────────────────
const TWO = ["#3987e5", "#d95926"];
const CHARTS = [
  { t: "X-rays of the Sun", p: "A flare makes the lines jump. The letters are the classes of flares: each is ten times as strong as the one below.", s: [["xrayLong", "0.1 to 0.8 nanometres"], ["xrayShort", "0.05 to 0.4 nanometres"]], log: true, lo: 1e-9, hi: 1e-3, marks: [[1e-8, "A"], [1e-7, "B"], [1e-6, "C"], [1e-5, "M"], [1e-4, "X"]], f: (v) => { const k = [["X", 1e-4], ["M", 1e-5], ["C", 1e-6], ["B", 1e-7], ["A", 1e-8]].find((x) => v >= x[1]) || ["A", 1e-8]; return `${k[0]}${(v / k[1]).toFixed(1)}`; } },
  { t: "Protons from the Sun", p: "Above the line at 10 a radiation storm has begun. Satellites and high flights over the poles feel it.", s: [["protons10", "Above 10 MeV"], ["protons100", "Above 100 MeV"]], log: true, lo: 1e-2, hi: 1e4, marks: [[0.1, "0.1"], [1, "1"], [10, "10, storm"], [100, "100"], [1000, "1,000"]], f: (v) => v.toPrecision(2) },
  { t: "Fast electrons", p: "Many of them for days can harm the electronics of satellites. 1,000 is the warning line.", s: [["electrons", "Above 2 MeV"]], log: true, lo: 1, hi: 1e5, marks: [[10, "10"], [100, "100"], [1000, "1,000, warning"], [1e4, "10,000"]], f: (v) => Math.round(v).toLocaleString("en-US") },
  { t: "Magnetic field at the satellite", p: "36,000 km up. It swings gently once a day; a storm from the Sun shakes it.", s: [["field", "Nanotesla"]], f: (v) => `${v.toFixed(0)} nT` },
];
function chart(d, k) {
  const W = 720, H = 210, L = 74, R = 12, T = 8, B = 24, all = k.s.map(([id]) => (d[id] || []).filter((p) => Number.isFinite(p[1]) && (!k.log || p[1] > 0)).map((p) => [Date.parse(p[0]), p[1]])), flat = all.flat();
  if (!flat.length) return null;
  const t0 = Math.min(...flat.map((p) => p[0])), t1 = Math.max(...flat.map((p) => p[0])); let { lo, hi } = k, marks = k.marks;
  if (!k.log) { lo = Math.min(...flat.map((p) => p[1])); hi = Math.max(...flat.map((p) => p[1])); const step = [5, 10, 20, 50, 100, 200, 500].find((s) => (hi - lo) / s <= 5) || 1000; lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step || step; if (hi === lo) hi += step; marks = []; for (let v = lo; v <= hi; v += step) marks.push([v, String(v)]); }
  const g = k.log ? Math.log10 : (v) => v, X = (t) => L + (t - t0) / Math.max(1, t1 - t0) * (W - L - R), Y = (v) => T + (1 - clamp((g(v) - g(lo)) / (g(hi) - g(lo)), 0, 1)) * (H - T - B);
  const hours = []; for (let t = Math.ceil(t0 / 216e5) * 216e5; t <= t1; t += 216e5) hours.push(t);
  const n = document.createElement("figure"); n.className = "chart";
  n.innerHTML = `<h3>${k.t}: ${k.f(all[0].at(-1)?.[1] ?? 0)} now</h3><p>${k.p}</p>${k.s.length > 1 ? `<div class="keyline">${k.s.map(([, t], i) => `<span><i style="background:${TWO[i]}"></i>${t}</span>`).join("")}</div>` : ""}
    <div class="plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${k.t}, the last day">${marks.map(([v, t]) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" stroke-opacity=".13"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${t.split(",").length > 1 && /[a-z]/.test(t) ? t.replace(/, (?=[a-z])/, " ") : t}</text>`).join("")}${hours.map((t) => `<text x="${X(t)}" y="${H - 4}" text-anchor="middle">${new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</text>`).join("")}
    ${all.map((l, i) => `<polyline fill="none" stroke="${TWO[i]}" stroke-width="2" stroke-linejoin="round" points="${l.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ")}"/>`).join("")}<line class="cross" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity=".5" visibility="hidden"/></svg><output hidden></output></div>`;
  const plot = $(".plot", n), cross = $(".cross", n), out = $("output", n);
  plot.onpointermove = (e) => {
    const r = plot.getBoundingClientRect(), t = t0 + clamp(((e.clientX - r.left) / r.width * W - L) / (W - L - R), 0, 1) * (t1 - t0), near = all.map((l) => l.reduce((a, p) => (Math.abs(p[0] - t) < Math.abs(a[0] - t) ? p : a), l[0] || [t, NaN]));
    const x = X(near[0][0]); cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.setAttribute("visibility", "visible"); out.hidden = false;
    out.innerHTML = `<b>${clock(new Date(near[0][0]).toISOString())}</b>${near.map((p, i) => (Number.isFinite(p[1]) ? `<br>${k.s.length > 1 ? `${k.s[i][1]}: ` : ""}${k.f(p[1])}` : "")).join("")}`; const px = x / W * r.width; out.style.left = px > r.width / 2 ? "" : `${px + 10}px`; out.style.right = px > r.width / 2 ? `${r.width - px + 10}px` : "";
  };
  plot.onpointerleave = () => { cross.setAttribute("visibility", "hidden"); out.hidden = true; };
  return n;
}
async function readings(box) {
  const a = await (await window.__antarikshaLink.ask("/api/feeds/readings")).json(), d = a.data || {}; if (!box.isConnected) return;
  box.innerHTML = `<p class="lead">Measured by the weather satellite GOES-${esc(String(d.satellite || "19"))}, 36,000 km above the Americas, during the last day. New every few minutes. Times are those of your PC.</p><div class="btns wrap">${readAloud("live/readings")}${saveButton("raw:xray", "Save the X-rays of a week")}${saveButton("raw:protons", "Save the protons of a week")}</div><div data-c></div><details><summary class="note">The same as a table, hour by hour</summary><div class="scroll"><table class="rise"></table></div></details><p class="note">NOAA Space Weather Prediction Center.</p>`;
  const charts = CHARTS.map((k) => chart(d, k)).filter(Boolean); $("[data-c]", box).append(...charts); if (!charts.length) $("[data-c]", box).innerHTML = `<p class="lead">No readings came. ${esc(a.error || "")}</p>`;
  const cols = CHARTS.flatMap((k) => k.s.map(([id, t]) => [id, k.s.length > 1 ? `${k.t}, ${t}` : k.t, k.f])), rows = (d.xrayLong || []).filter((p) => p[0].slice(14, 16) === "00").reverse(), at = (id, t) => (d[id] || []).find((p) => p[0].slice(0, 16) === t.slice(0, 16))?.[1];
  $("table", box).innerHTML = `<thead><tr><th>Time</th>${cols.map((c) => `<th>${c[1]}</th>`).join("")}</tr></thead><tbody>${rows.map((p) => `<tr><th>${clock(p[0])}</th>${cols.map(([id, , f]) => { const v = at(id, p[0]); return `<td>${Number.isFinite(v) ? f(v) : ""}</td>`; }).join("")}</tr>`).join("")}</tbody>`;
}

// ── pictures to go into ───────────────────────────────────
/** A canvas that shows a picture made of squares and loads only what the screen needs. levels: the largest first. */
function deep(box, levels, url) {
  const cv = $("canvas", box), c = cv.getContext("2d"), full = levels[0], got = new Map(); let k = 0, x = 0, y = 0, due = 0;
  const fit = () => Math.min(cv.width / full.w, cv.height / full.h);
  const ask = () => { due ||= requestAnimationFrame(draw); };
  const square = (l, i, j) => { const key = `${l}/${i}/${j}`; let t = got.get(key); if (!t) { t = new Image(); t.onload = ask; t.src = url(l, i, j); got.set(key, t); if (got.size > 260) got.delete(got.keys().next().value); } return t; };
  function draw() {
    due = 0; if (!cv.isConnected) return;
    const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2), w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; k = 0; }
    if (!k) { k = fit(); x = full.w / 2; y = full.h / 2; }
    c.fillStyle = "#03050a"; c.fillRect(0, 0, w, h); let want = levels.length - 1; while (want > 0 && k * full.w / levels[want].w > 1.15) want--;
    // the coarse squares lie below the fine ones, so nothing is ever empty
    for (let l = levels.length - 1; l >= want; l--) {
      if (l !== levels.length - 1 && l > want + 2) continue;
      const v = levels[l], f = full.w / v.w, s = v.tile * f, sx = (n) => (n - x) * k + w / 2, sy = (n) => (n - y) * k + h / 2;
      const i0 = Math.max(0, Math.floor((x - w / 2 / k) / s)), i1 = Math.min(Math.ceil(v.w / v.tile) - 1, Math.floor((x + w / 2 / k) / s)), j0 = Math.max(0, Math.floor((y - h / 2 / k) / s)), j1 = Math.min(Math.ceil(v.h / v.tile) - 1, Math.floor((y + h / 2 / k) / s));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const t = square(l, i, j); if (!t.complete || !t.naturalWidth) continue; const uw = Math.min(t.naturalWidth, v.w - i * v.tile), uh = Math.min(t.naturalHeight, v.h - j * v.tile), X = Math.floor(sx(i * s)), Y = Math.floor(sy(j * s));
        c.drawImage(t, 0, 0, uw, uh, X, Y, Math.ceil(sx(i * s + uw * f)) - X, Math.ceil(sy(j * s + uh * f)) - Y);
      }
    }
  }
  const zoom = (f, cx, cy) => { const r = cv.getBoundingClientRect(), d = cv.width / r.width, px = (cx - r.left) * d - cv.width / 2, py = (cy - r.top) * d - cv.height / 2, n = clamp(k * f, fit() * 0.9, 6); x += px / k - px / n; y += py / k - py / n; k = n; hold(); };
  const hold = () => { x = clamp(x, 0, full.w); y = clamp(y, 0, full.h); ask(); };
  box.onwheel = (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); };
  box.ondblclick = (e) => zoom(2.5, e.clientX, e.clientY);
  const down = new Map(); let gap = 0;
  box.onpointerdown = (e) => { if (e.target.closest("button")) return; down.set(e.pointerId, e); box.setPointerCapture(e.pointerId); gap = 0; };
  box.onpointermove = (e) => { const p = down.get(e.pointerId); if (!p) return; const d = cv.width / cv.getBoundingClientRect().width; if (down.size === 1) { x -= (e.clientX - p.clientX) * d / k; y -= (e.clientY - p.clientY) * d / k; hold(); } down.set(e.pointerId, e); if (down.size === 2) { const [a, z] = [...down.values()], g = Math.hypot(a.clientX - z.clientX, a.clientY - z.clientY); if (gap) zoom(g / gap, (a.clientX + z.clientX) / 2, (a.clientY + z.clientY) / 2); gap = g; } };
  box.onpointerup = box.onpointercancel = (e) => { down.delete(e.pointerId); gap = 0; };
  new ResizeObserver(ask).observe(cv); ask();
  return { zoom: (f) => { const r = cv.getBoundingClientRect(); zoom(f, r.left + r.width / 2, r.top + r.height / 2); } };
}
const shots = {};
async function gallery(box, list, kind, lead, key, open) {
  const s = list.find((x) => x.id === shots[kind]) || list[0]; shots[kind] = s.id;
  box.classList.add("closeup");
  box.innerHTML = `<p class="lead">${lead}</p><div class="eye"><canvas aria-label="${esc(s.name)}"></canvas><p data-wait>Fetching the picture…</p></div><div class="btns wrap" style="margin-top:10px"><button class="btn sq press" data-z="0.6" aria-label="Further away">${I("minus")}</button><button class="btn sq press" data-z="1.7" aria-label="Closer">${I("plus")}</button><button class="btn sq press" data-full aria-label="Full screen">${I("full")}</button>${readAloud(key)}<span data-more></span></div><h3>${esc(s.name)}, ${esc(s.country)}</h3><p class="lead">${esc(s.about)}</p><p class="note" data-credit></p>
    ${pickList(list.map((x) => ({ id: x.id, name: x.name, about: `${x.country}, ${day(x.date)}` })), s.id)}`;
  box.querySelectorAll("[data-i]").forEach((n) => { n.onclick = () => { shots[kind] = n.dataset.i; live(kind); }; });
  const eye = $(".eye", box); $("[data-full]", box).onclick = () => whole(eye);
  let v; try { v = await open(s, eye); } catch (e) { if (box.isConnected) $("[data-wait]", box).textContent = e.message || "The picture could not be fetched."; return; }
  if (!box.isConnected || shots[kind] !== s.id) return; $("[data-wait]", box).remove(); box.querySelectorAll("[data-z]").forEach((n) => { n.onclick = () => v.zoom(Number(n.dataset.z)); });
}
const radar = (box, c) => gallery(box, c.radar, "radar", "Radar sees by night and through clouds. Bright places throw the radio waves back: metal, walls, rough ground. Calm water stays black.", "live/radar", async (s, eye) => {
  $("[data-credit]", box).textContent = `${day(s.date)}. Capella Space Open Data, CC BY 4.0.`; $("[data-more]", box).innerHTML = saveButton(`radar:${s.id}`, "Save the picture");
  const url = `/api/feeds/radar?id=${encodeURIComponent(s.id)}`, p = new Image(); await new Promise((ok, no) => { p.onload = ok; p.onerror = () => no(new Error("The picture could not be fetched. Check the internet connection.")); p.src = url; });
  return deep(eye, [{ w: p.naturalWidth, h: p.naturalHeight, tile: Math.max(p.naturalWidth, p.naturalHeight) }], () => url);
});
const sharp = (box, c) => gallery(box, c.sharp, "sharp", "Places from the sharpest free satellite pictures, some seen after a disaster. Turn the wheel to go in until you see single cars.", "live/sharp", async (s, eye) => {
  const a = await (await window.__antarikshaLink.ask(`/api/feeds/scene?id=${encodeURIComponent(s.id)}`)).json(); if (!a.levels) throw new Error(a.error || "The picture could not be fetched.");
  $("[data-credit]", box).textContent = `${day(s.date)}, one dot is ${Math.round(s.metres * 100)} cm. Vantor Open Data, CC BY-NC 4.0, not for selling.`; $("[data-more]", box).innerHTML = saveButton(`sharp:${s.id}`, "Save the full file");
  return deep(eye, a.levels, (l, x, y) => `/api/feeds/square?id=${encodeURIComponent(s.id)}&level=${l}&x=${x}&y=${y}`);
});

// ── browser: the station's cameras and the pages of ISRO ──
const TUBE = "https://www.youtube-nocookie.com/embed/", MOSDAC = "https://www.mosdac.gov.in";
const FILMS = {
  sen: { n: "Station in 4K, by Sen", src: `${TUBE}live_stream?channel=UCkvW_7kp9LJrztmgA4q4bJQ&autoplay=1&mute=1`, page: "https://www.youtube.com/@sen/live", about: "Live from three cameras of the company Sen outside the space station. It flies round the Earth every 93 minutes, so for about 35 of them it is night and the picture is dark. For 4K, press the gear in the video and choose 2160p.", by: "Sen, through YouTube" },
  nasa: { n: "Station, by NASA", src: `${TUBE}videoseries?list=PL2aBZuCeDwlQMf6xMgQAUAY_nbHAgW5jz&autoplay=1&mute=1`, page: "https://www.youtube.com/@NASA/streams", about: "NASA's own cameras on the space station, and the voices of the crew when they talk to the ground.", by: "NASA, through YouTube" },
};
const PAGES = [
  ["Clouds and weather", [["INSAT-3DS, the newest pictures", "Heat picture of India and the ocean, every half hour", "/gallery/index.html?prod=3SIMG_%27%2A_L1B_STD_IR1_V%27%2A.jpg"], ["Weather gallery", "Rain, wind, fog and temperature from India's satellites", "/gallery/?ds=weather"], ["Rain radars on the ground", "Doppler radars all over India", "/gallery/?ds=dwr"], ["Weather reports", "Written by ISRO's Space Applications Centre", "/weather-reports"], ["Forecasts", "Rain, heat and cloudbursts for the coming days", "/internal/forecast-menu"]]],
  ["Sea and land", [["Ocean gallery", "Waves, wind and temperature of the sea", "/gallery/?ds=ocean"], ["Currents of the ocean", "Where the water flows today", "/global-ocean-surface-current"], ["Moisture of the soil", "How wet the fields of India are", "/soil-moisture-0"]]],
  ["The satellites", [["INSAT-3DS", "Weather satellite since 2024", "/insat-3ds"], ["INSAT-3DR", "Weather satellite since 2016", "/insat-3dr"], ["Oceansat-3", "Colour of the sea and wind", "/oceansat-3"]]],
  ["Raw data", [["Catalogue of all data", "To download you need a free account of MOSDAC", "/internal/catalog-satellite"], ["Front page of MOSDAC", "Sign in and everything else", "/"]]],
];
let page = "sen", beside = null;
/** The site of ISRO does not allow other programs to show it inside themselves. It gets a window next to the Studio. */
function openPage(url) {
  const w = Math.min(1180, Math.round(screen.availWidth * 0.62)), h = Math.round(screen.availHeight * 0.86);
  beside = window.open(url, "antariksha-web", `popup,width=${w},height=${h},left=${Math.max(0, (screen.availLeft || 0) + screen.availWidth - w - 12)},top=${(screen.availTop || 0) + 40}`);
  if (beside) { beside.opener = null; beside.focus(); } else toast("The browser stopped the new window. Allow windows for the Studio and press again.");
}
export function web(which = page) {
  page = FILMS[which] ? which : "isro"; const f = FILMS[page];
  const b = frameWin("web", "Browser", `<div class="split live"><div class="side" role="tablist">${[...Object.entries(FILMS).map(([k, x]) => [k, x.n]), ["isro", "ISRO weather"]].map(([k, n]) => `<button role="tab" data-w="${k}" aria-selected="${k === page}">${n}</button>`).join("")}</div><div>${f
    ? `<iframe class="cinema" src="${f.src}" title="${esc(f.n)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><p class="lead" style="margin-top:12px">${esc(f.about)}</p><div class="btns wrap"><button class="btn press" data-track>${I("go")}Where the station is now</button><button class="btn press" data-url="${esc(f.page)}">${I("full")}Open on YouTube</button>${readAloud("live/station")}</div><p class="note">${esc(f.by)}. The video comes from YouTube, which sees that you watch it.</p>`
    : `<p class="lead">India's weather and ocean satellites, on ISRO's own site MOSDAC. The site doesn't let other programs show it inside, so each page opens in one window beside the Studio.</p><div class="btns wrap"><button class="btn press" data-clouds>${I("cam")}Clouds over India, here in the Studio</button>${readAloud("live/isro")}</div>${PAGES.map(([t, l]) => `<div class="list"><h3>${t}</h3>${l.map(([n, a, u]) => `<button class="li" data-url="${MOSDAC}${esc(u)}"><span>${esc(n)}<small>${esc(a)}</small></span>${I("full")}</button>`).join("")}</div>`).join("")}<p class="note">Pictures and data belong to ISRO's Space Applications Centre. They may be used, not passed on.</p>`}</div></div>`, 980, "full");
  b.querySelectorAll("[data-w]").forEach((n) => { n.onclick = () => web(n.dataset.w); });
  b.querySelectorAll("[data-url]").forEach((n) => { n.onclick = () => openPage(n.dataset.url); });
  $("[data-track]", b)?.addEventListener("click", () => run("win:station")); $("[data-clouds]", b)?.addEventListener("click", () => run("win:clouds")); bindRead(b);
}
