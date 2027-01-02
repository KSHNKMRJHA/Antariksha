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
    class CI(ctypes.Structure): _fields_ = [("size", ctypes.c_uint), ("flags", ctypes.c_uint), ("h", ctypes.c_void_p), ("x", ctypes.c_int), ("y", ctypes.c_int)]
    user.LoadCursorW.restype = ctypes.c_void_p; user.LoadCursorW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
    shapes = {user.LoadCursorW(None, ctypes.c_void_p(n)): w for n, w in ((32512, "arrow"), (32649, "finger"), (32513, "text"), (32650, "starting"), (32514, "busy"), (32646, "move"))}
    def shape():
        c = CI(ctypes.sizeof(CI)); user.GetCursorInfo(ctypes.byref(c)); return shapes.get(c.h, f"other {c.h} shown {c.flags}")
    def key():
        for up in (0, 2): user.keybd_event(0x7A, 0, up, 0)
        time.sleep(2); front=user.GetForegroundWindow(); print("   F11: in front", front==window, p.evaluate("()=>[innerWidth,innerHeight,document.hasFocus(),document.activeElement?.className,__l.slice(-6).join(' ')]"), flush=True)
    def to(x, y):
        page = bar._page(window); px, py = round(page[0] + x * S), round(page[1] + y * S)
        for k in range(6): user.SetCursorPos(px + 30 - 6 * k, py + 2); time.sleep(0.015)
        user.SetCursorPos(px, py); time.sleep(0.35)
    def press(): user.mouse_event(2, 0, 0, 0, 0); time.sleep(0.04)
    def free(): user.mouse_event(4, 0, 0, 0, 0); time.sleep(0.04)
    def sweep(dx, n=40):
        for _ in range(n): user.mouse_event(1, dx, 0, 0, 0); time.sleep(0.01)
    SKY = """()=>{for(let y=innerHeight*.8;y>innerHeight*.15;y-=7)for(let x=innerWidth*.3;x<innerWidth*.6;x+=11)if([0,1].every(k=>document.elementFromPoint(x+k*9,y)?.matches('.three-canvas')))return [x,y]}"""
    CAM = "()=>window.__antariksha.scene.studio().camera.position.toArray().map(v=>+v.toFixed(1)).join()"
    def check(name):
        d = p.evaluate(LOOK); print("==", name, d["inner"], "names that can be reached", len([1 for l in d["ls"]]), "of", d["all"], flush=True)
        sky = p.evaluate(SKY); sky and to(*sky); print("   sky", shape(), p.evaluate("()=>[window.__m,document.querySelector('.three-canvas').hasPointerCapture(1)]"), flush=True)
        for l in d["ls"][:2]:
            q = p.evaluate("(i)=>{const r=document.querySelector(`.world-label[data-id='${i}']`).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}", l[0])
            to(*q); m = p.evaluate("()=>[document.querySelector('.world-label:hover')?.dataset.id,window.__m]"); sh = shape(); press(); free(); time.sleep(0.9)
            print("   name", l[0], sh, m, "card", p.evaluate("()=>document.querySelector('#card h1,#card h2')?.innerText"), flush=True)
    LOOK = LOOK.replace(".slice(0,4)", ".slice(0,40)")
    print(user.GetSystemMetrics(0), user.GetSystemMetrics(1))
    NAME="()=>{for(const n of document.querySelectorAll('.world-label')){const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(r.width&&x>250&&x<innerWidth-350&&document.elementFromPoint(x,y)?.closest('.world-label')===n)return [n.dataset.id,x,y]}}"
    CARD="()=>document.querySelector('#card h1,#card h2')?.innerText"
    dist=lambda a,b: sum((float(m)-float(n))**2 for m,n in zip(a.split(','),b.split(',')))**.5
    def finger(where):
        check(where)
        to(*p.evaluate(SKY)); a=p.evaluate(CAM); press(); time.sleep(.3); sweep(-8); free(); b=p.evaluate(CAM); sweep(4,60); c=p.evaluate(CAM); sweep(-4,60); d=p.evaluate(CAM)
        print("   drag", round(dist(a,b),1), "glide, first 0.6 s of a free pointer", round(dist(b,c),1), "then", round(dist(c,d),1), "cursor", shape(), flush=True)
        n=p.evaluate(NAME)
        if n:
            to(n[1],n[2]); a=p.evaluate(CAM); press(); sweep(8,15); b=p.evaluate(CAM); free(); time.sleep(.9); print("   tap and move on from", n[0], "view moved", round(dist(a,b),1), "card", p.evaluate(CARD), flush=True)
    finger("start, full")
    P=taskbar._Taskbar.POINT if hasattr(taskbar._Taskbar,"POINT") else bar.POINT; at=P()
    to(*p.evaluate(SKY)); press(); time.sleep(.3); sweep(-30,90); user.GetCursorPos(ctypes.byref(at)); free(); print("== dragged past the left edge, the pointer is at", at.x, at.y, flush=True)
    
    to(*p.evaluate(SKY)); user.GetCursorPos(ctypes.byref(at)); o=(at.x,at.y); a=p.evaluate(CAM); press(); free(); time.sleep(.08); press(); sweep(25,120); b=p.evaluate(CAM); sh=shape(); sweep(25,40); c=p.evaluate(CAM); free(); time.sleep(.3); user.GetCursorPos(ctypes.byref(at)); print("== tap and slide past the edge: turned", round(dist(a,b)), round(dist(b,c)), "pointer", sh, "from", o, "back at", (at.x,at.y), flush=True); check("full, after it")
    key(); finger("small"); key(); finger("full by F11"); print(Path("srv.txt").read_text()[-1500:].replace("\n","\n   "))
    print(p.evaluate("()=>__l.slice(-40).join(' ')"))
server.terminate(); user.PostMessageW(window, 0x10, 0, 0)
