// Records a film of the 3D picture. The picture is copied into a small canvas of its own before the glass
// is drawn on it, so the panels stay on the screen and in use but never get into the film. Every second
// a piece goes to user/captures, so a film survives even when the program is closed in the middle of it.
import { glass } from "/ui/glass/lens.js";

const LONG = 1920, FPS = 30;
const KINDS = ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.42E01F", "video/webm;codecs=vp8", "video/webm"];
let job = null;

function size(from) {
  const k = Math.min(1, LONG / Math.max(from.width, from.height, 1));
  return [Math.round(from.width * k / 2) * 2, Math.round(from.height * k / 2) * 2];
}
/** The picture on top: a window with its own 3D view hides the main one. */
function wanted(from) {
  const r = from.getBoundingClientRect();
  if (r.width < innerWidth * 0.5 || r.height < innerHeight * 0.5) return false;
  if (!job.source?.isConnected || performance.now() - job.seen > 400) return true;
  if (from === job.source) return true;
  const top = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find((n) => n === from || n === job.source);
  return top === from;
}
glass.film = (from) => {
  const now = performance.now();
  if (!job || now - job.drawn < 1000 / FPS - 6 || !wanted(from)) return;
  job.source = from; job.seen = job.drawn = now;
  const { film, pen } = job, k = Math.min(film.width / from.width, film.height / from.height), w = from.width * k, h = from.height * k;
  if (Math.abs(w - film.width) > 2 || Math.abs(h - film.height) > 2) { pen.fillStyle = "#000"; pen.fillRect(0, 0, film.width, film.height); }
  pen.drawImage(from, (film.width - w) / 2, (film.height - h) / 2, w, h);
};

export const recording = () => Boolean(job);
export const seconds = () => (job ? Math.floor((performance.now() - job.began) / 1000) : 0);

/** Starts a film; `ended` is called with {file, bytes} or {error} once it is on the disk. */
export function start(from, ended) {
  if (job) return true;
  const type = window.MediaRecorder && KINDS.find((k) => MediaRecorder.isTypeSupported(k));
  if (!type || !from) return false;
  const film = document.createElement("canvas"), pen = film.getContext("2d", { alpha: false });
  [film.width, film.height] = size(from);
  const stream = film.captureStream(FPS), stamp = new Date().toLocaleString("sv").replace(/[^0-9]+/g, "-");
  const name = `antariksha-film-${stamp}.${type.includes("mp4") ? "mp4" : "webm"}`;
  let recorder;
  try { recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6 }); } catch { return false; }
  const kept = [];                         // pieces the program could not write yet
  let bytes = 0, sending = Promise.resolve(), failed = false;
  const mine = job = { film, pen, recorder, stream, source: null, seen: 0, drawn: 0, began: performance.now() };
  recorder.ondataavailable = ({ data }) => {
    if (!data.size) return;
    bytes += data.size;
    kept.push(data);
    if (failed) return;
    sending = sending.then(async () => {
      if (failed) return;
      try {
        const answer = await fetch(`/api/studio/film?name=${name}&from=${mine.sent || 0}`, { method: "POST", body: data });
        if (!answer.ok) throw 0;
        mine.sent = (mine.sent || 0) + data.size;
      } catch { failed = true; }
    });
  };
  let done = false;
  const finish = async () => {
    if (done) return;
    done = true;
    stream.getTracks().forEach((t) => t.stop());
    await sending;
    if (!bytes) return ended({ error: "The film is empty" });
    if (!failed) return ended({ file: name, bytes });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(kept, { type })); link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    ended({ file: name, bytes, downloads: true });
  };
  recorder.onstop = finish;
  recorder.onerror = () => { if (job === mine) stop(); };
  mine.finish = finish;
  recorder.start(1000);
  glass.filming = true;
  return true;
}

export function stop() {
  if (!job) return;
  const { recorder, finish } = job;
  job = null; glass.filming = false;       // no more pictures from this moment on
  try { if (recorder.state !== "inactive") recorder.stop(); } catch { /* already stopped */ }
  setTimeout(finish, 4000);                // even if the encoder never answers
}
