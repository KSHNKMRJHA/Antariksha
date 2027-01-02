// The one door to the microphone. The Studio asks in its own card, and nothing else opens the microphone without that answer
// (taravoice.js checks it too). engine/taskbar.py tells Edge that the Studio's page may use it, so Edge does not ask again.
// The answer is the setting "Microphone": null = ask, "yes", "no".
import { $, closeWin, frameWin, I, toast, whenClosed } from "/ui/glass/shell.js";

const S = () => window.__antarikshaStudio;
let once = false, asking = null;

/** May the microphone be opened now? Without asking anything. */
export const micOpen = () => S().prefs.mic === "yes" || (once && S().prefs.mic !== "no");

/** Asks when there is no answer yet. True: go on and listen. */
export function askMic() {
  if (micOpen()) return Promise.resolve(true);
  return (asking ||= new Promise((done) => {
    const off = S().prefs.mic === "no"; let said = null;
    const b = frameWin("mic", "Microphone", `<div class="miccard"><span class="orb" aria-hidden="true">${I("mic")}</span><h3>${off ? "The microphone is switched off" : "May Tara hear you?"}</h3>
      <p class="lead">${off ? "You switched it off for the Studio. Tara needs it to hear you." : "She listens only after you press the microphone or start a call."}</p>
      <p class="note">What you say is turned into text on this PC. The sound is not kept and is not sent anywhere. You can change this in Settings, Tara.</p>
      <div class="btns"><button class="btn press" data-a="">Not now</button><button class="btn press" data-a="once">Only this time</button><button class="btn main press" data-a="yes">${off ? "Switch it on" : "Allow"}</button></div></div>`, 440, "mic");
    b.querySelectorAll("[data-a]").forEach((n) => { n.onclick = () => { said = n.dataset.a; closeWin("mic"); }; });
    whenClosed("mic", () => {
      asking = null;
      if (said === "yes") S().setPref("mic", "yes"); else if (said === "once") { once = true; if (off) S().setPref("mic", null); }
      done(Boolean(said));
    });
    $('[data-a="yes"]', b).focus();
  }));
}
/** "Only this time" ends with the call or the sentence. */
export const micDone = () => { once = false; };

/** It was allowed here and did not open all the same: say who keeps it closed, and open the right place. */
export async function micTrouble(e) {
  if (e.name === "NotFoundError") return "No microphone was found. Plug one in, or switch it on, and try again.";
  if (e.name === "NotReadableError") return "Another program is using the microphone. Close it there and try again.";
  if (e.name !== "NotAllowedError") return e.message;
  const at = await navigator.permissions?.query({ name: "microphone" }).then((p) => p.state, () => "");
  if (at === "denied") return "The window of the Studio does not have the microphone yet. Close the Studio and start it again.";
  const b = frameWin("micwin", "Microphone", `<div class="miccard"><span class="orb off" aria-hidden="true">${I("mic")}</span><h3>Windows keeps the microphone closed</h3>
    <p class="lead">In Windows, switch on "Microphone access" and "Let desktop apps access your microphone". Then press the microphone here again.</p>
    <div class="btns"><button class="btn press" data-no>Close</button><button class="btn main press" data-go>Open the Windows settings</button></div></div>`, 440, "mic");
  $("[data-no]", b).onclick = () => closeWin("micwin");
  $("[data-go]", b).onclick = async () => {
    const r = await fetch("/api/studio/mic-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((a) => a.json(), () => ({}));
    if (!r.ok) toast("Open the Windows settings, then Privacy and security, Microphone");
  };
  return "Windows keeps the microphone closed.";
}
