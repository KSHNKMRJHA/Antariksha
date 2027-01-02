import ctypes, json, subprocess, sys, time, urllib.request
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]; sys.path.insert(0, str(ROOT / "engine"))
import taskbar
from playwright.sync_api import sync_playwright
user = ctypes.windll.user32; S = float(sys.argv[1]); film = "film" in sys.argv
profile = ROOT / "user" / "app-window-profile"; profile.mkdir(parents=True, exist_ok=True); taskbar.quiet(profile)
server = subprocess.Popen([sys.executable, str(ROOT / "studio_server.py"), "--no-window"], cwd=ROOT, stdout=open("srv.txt", "w"), stderr=subprocess.STDOUT)
for _ in range(100):
    try: urllib.request.urlopen("http://127.0.0.1:8020/health", timeout=1); break
    except OSError: time.sleep(0.3)
urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8020/api/studio/prefs", json.dumps({"_v": 4, "quality": "battery"}).encode(), {"Content-Type": "application/json"}))
subprocess.Popen([r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "--app=http://127.0.0.1:8020/", f"--user-data-dir={profile}", "--window-size=860,640", "--window-position=20,20", f"--force-device-scale-factor={S}",
  "--remote-debugging-port=9333", "--no-first-run", "--no-default-browser-check", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", *taskbar.QUIET])
bar = taskbar._Taskbar(profile, ROOT / "web" / "antariksha.ico", ROOT / "Antariksha.exe")
LOOK = """()=>{const ls=[...document.querySelectorAll('.world-label')].map(n=>{const q=n.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2;return [n.dataset.id,x,y,q.width>0&&document.elementFromPoint(x,y)?.closest('.world-label')===n]});
 const cv=document.querySelector('.three-canvas').getBoundingClientRect();return {ls:ls.filter(l=>l[3]).slice(0,4),all:ls.length,cv:[cv.width,cv.height],inner:[innerWidth,innerHeight,screen.width,screen.height],cls:document.documentElement.className+'|'+document.body.className}}"""
with sync_playwright() as pw:
    for _ in range(60):
        try: b = pw.chromium.connect_over_cdp("http://127.0.0.1:9333"); break
        except Exception: time.sleep(0.5)
    p = b.contexts[0].pages[0]
    p.evaluate("""()=>{localStorage.setItem('antariksha.studio.tourSeen','1');localStorage.setItem('antariksha.place.v1',JSON.stringify({lat:28.6,lon:77.2,name:'New Delhi'}))}"""); p.reload(wait_until="commit")
    p.wait_for_function("() => window.__antariksha?.scene && window.__antarikshaShell && window.__antarikshaStudio && document.querySelector('#sceneLoad.loaded')", timeout=90000); p.wait_for_timeout(2500)
    p.evaluate("""()=>{window.__l=[];for(const t of ['pointerdown','pointerup','pointercancel','lostpointercapture','click','blur','focus'])addEventListener(t,e=>__l.push(t+':'+(e.target.className?.baseVal??e.target.className??'window').toString().slice(0,24)+(e.buttons??'')),true);addEventListener('pointermove',e=>{window.__m=[e.clientX,e.clientY,e.buttons,(e.target.className||e.target.id||e.target.tagName).toString().slice(0,30)]},true)}""")
    window = bar.windows()[0]
    def check(name):
        d = p.evaluate(LOOK); page = bar._page(window); print("==", name, page, d["inner"], d["cv"], d["all"], d["cls"], flush=True)
        for id_, x, y, _ in d["ls"]:
            px, py = round(page[0] + x * S), round(page[1] + y * S)
            p.evaluate("()=>{document.querySelector('#card .x,#card [data-tip=Close]')?.click();__l.length=0;window.__m=null}")
            for k in range(8): user.SetCursorPos(px + 40 - 5 * k, py + 3); time.sleep(0.02)
            user.SetCursorPos(px, py); time.sleep(0.6)
            m = p.evaluate("()=>[window.__m,document.querySelector('.world-label:hover')?.dataset.id]")
            user.mouse_event(2, 0, 0, 0, 0); time.sleep(0.05); user.mouse_event(4, 0, 0, 0, 0); time.sleep(1.2)
            print("  ", id_, [round(x), round(y)], "moved", m, "card", p.evaluate("()=>[getComputedStyle(document.querySelector('#card')).opacity,document.querySelector('#card h1,#card h2')?.innerText]"), p.evaluate("()=>__l.join(' ')"), flush=True)
    check("window")
    if film: print("film", p.evaluate("()=>window.__antarikshaStudio.runAction('film')")); time.sleep(1)
    for k in range(2):
        for up in (0, 2): user.keybd_event(0x7A, 0, up, 0)
        time.sleep(2.5); check("after F11")
    # a drag, then again
    user.SetCursorPos(500, 300); user.mouse_event(2, 0, 0, 0, 0)
    for _ in range(40): user.mouse_event(1, -20, 0, 0, 0); time.sleep(0.01)
    user.mouse_event(4, 0, 0, 0, 0)
    for up in (0, 2): user.keybd_event(0x7A, 0, up, 0)
    time.sleep(2.5); check("drag, then full")
    btn = p.evaluate("()=>{const r=document.querySelector('#big').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
    for n in range(2):
        btn = p.evaluate("()=>{const r=document.querySelector('#big').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}"); page = bar._page(window)
        user.SetCursorPos(round(page[0] + btn[0] * S), round(page[1] + btn[1] * S)); time.sleep(0.3); user.mouse_event(2, 0, 0, 0, 0); time.sleep(0.05); user.mouse_event(4, 0, 0, 0, 0); time.sleep(2.5); check(f"button {n}")
server.terminate(); user.PostMessageW(window, 0x10, 0, 0)
