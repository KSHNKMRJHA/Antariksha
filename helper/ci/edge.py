"""The Studio in Edge on real Windows, as people start it: it fills the screen without the browser's full screen, no note
about Esc shows, Esc changes nothing, F11 goes out and back in. Run by helper.yml after the programs are built."""
import ctypes
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "engine"))
import taskbar  # noqa: E402

user = ctypes.windll.user32
SHOT = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen;"
        "$p=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($p);"
        "$g.CopyFromScreen($b.Left,$b.Top,0,0,$p.Size); $p.Save('{}')")


def shot(name):
    subprocess.run(["powershell", "-NoProfile", "-Command", SHOT.format(HERE / f"edge-{name}.png")], check=True)


def press(*keys):
    for k in keys:
        user.keybd_event(k, 0, 0, 0)
    time.sleep(0.1)
    for k in reversed(keys):
        user.keybd_event(k, 0, 2, 0)
    time.sleep(2)


def main():
    program = subprocess.Popen([str(HERE.parent / "Antariksha.exe"), "--dir", str(ROOT)])
    bar = taskbar._Taskbar(ROOT / "user" / "app-window-profile", ROOT / "web" / "antariksha.ico", ROOT / "Antariksha.exe")
    end = time.time() + 240
    while not (found := bar.windows()):
        if time.time() > end:
            raise SystemExit("no window")
        time.sleep(0.02)
    window, first = found[0], time.time()
    while bar._page(window) != bar._aim(window) and time.time() - first < 30:
        time.sleep(0.02)
    print(f"filled {time.time() - first:.2f} s after the window was there")
    time.sleep(1.5)
    shot("1-start")
    time.sleep(12)
    wrong = []

    def look(name, full):
        page, screen = bar._page(window), bar._screen(window)
        print(name, "page", page, "screen", screen, "window", bar._box(window), "in front", user.GetForegroundWindow() == window)
        if (page == bar._aim(window)) != full:
            wrong.append(name)
        shot(name)

    look("2-open", True)
    press(0x1B)
    look("3-after-esc", True)
    user.keybd_event(0x1B, 0, 0, 0); time.sleep(2.5); user.keybd_event(0x1B, 0, 2, 0); time.sleep(1)
    look("4-after-holding-esc", True)
    user.SetCursorPos(500, 0); time.sleep(2)
    look("5-pointer-at-the-top", True)
    press(0x11, 0x46)                       # Ctrl F
    press(0x11, 0x50)                       # Ctrl P
    press(0x74)                             # F5
    press(0x7B)                             # F12
    press(0x11, 0xBB)                       # Ctrl +
    look("6-after-browser-keys", True)
    user.SetCursorPos(500, 300)
    user.mouse_event(8, 0, 0, 0, 0); user.mouse_event(16, 0, 0, 0, 0); time.sleep(1)
    look("7-right-button", True)
    press(0x1B)
    press(0x7A)
    look("8-f11-out", False)
    press(0x7A)
    look("9-f11-in", True)
    if len(bar.windows()) != 1:
        wrong.append("another window is open")
    user.PostMessageW(window, 0x10, 0, 0)
    try:
        program.wait(25)
    except subprocess.TimeoutExpired:
        wrong.append("the program did not end with its window")
        program.kill()
    time.sleep(1)
    try:
        urllib.request.urlopen("http://127.0.0.1:8020/health", timeout=2)
        wrong.append("the engine was left running")
    except OSError:
        pass
    if wrong:
        raise SystemExit("WRONG: " + ", ".join(wrong))
    print("All as it should be")


main()
