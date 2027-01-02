package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"html"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	"github.com/jchv/go-webview2/pkg/edge"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")
	shell32  = windows.NewLazySystemDLL("shell32.dll")
)

func call(name string, args ...uintptr) uintptr {
	r, _, _ := user32.NewProc(name).Call(args...)
	return r
}

func utf16(s string) *uint16 { p, _ := windows.UTF16PtrFromString(s); return p }
func text(s string) uintptr  { return uintptr(unsafe.Pointer(utf16(s))) }

func fatal(t string) {
	_, _ = windows.MessageBox(0, utf16(t), utf16(name), windows.MB_ICONERROR|windows.MB_SETFOREGROUND)
	os.Exit(1)
}

func ask(t string) bool {
	r, _ := windows.MessageBox(0, utf16(t), utf16(name), windows.MB_ICONINFORMATION|windows.MB_YESNO|windows.MB_SETFOREGROUND)
	return r == 6 // IDYES
}

func openPath(p string) {
	_ = windows.ShellExecute(0, utf16("open"), utf16(p), nil, nil, windows.SW_SHOWNORMAL)
}

func hidden(program string, args ...string) *exec.Cmd {
	cmd := exec.Command(program, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	return cmd
}

// findPython looks the way the launcher does: py -3 first, then python.
func findPython() []string {
	for _, c := range [][]string{{"py", "-3"}, {"python"}} {
		if hidden(c[0], append(c[1:len(c):len(c)], "-c", "import sys; sys.exit(sys.version_info < (3, 10))")...).Run() == nil {
			return c
		}
	}
	return nil
}

// ── one window for each Studio folder ──────────────────────────────────────

func class(dir string) string {
	h := fnv.New64a()
	_, _ = h.Write([]byte(strings.ToLower(filepath.Clean(dir))))
	return fmt.Sprintf("AntarikshaStudio%x", h.Sum64())
}

// alreadyOpen brings the window of this folder to the front when there is one.
func alreadyOpen(dir string) bool {
	if _, err := windows.CreateMutex(nil, false, utf16("Local\\"+class(dir))); err != windows.ERROR_ALREADY_EXISTS {
		return false
	}
	for range 40 { // the other one may just be starting
		if h := call("FindWindowW", text(class(dir)), 0); h != 0 {
			const restore = 9
			if call("IsIconic", h) != 0 {
				call("ShowWindow", h, restore)
			}
			call("SetForegroundWindow", h)
			return true
		}
		time.Sleep(50 * time.Millisecond)
	}
	return false // it shows the page in Edge: then this one opens another window there
}

// ── the window ─────────────────────────────────────────────────────────────

const (
	wmDestroy, wmMove, wmSize, wmActivate, wmClose = 0x2, 0x3, 0x5, 0x6, 0x10
	wmMinMax, wmDpi, wmDo                          = 0x24, 0x2E0, 0x8001
	wmSetFocus, wmKeyDown                          = 0x7, 0x100
	overlapped                                     = 0xCF0000
)

type rect struct{ left, top, right, bottom int32 }

type placement struct {
	Length, Flags, Show    uint32
	MinX, MinY, MaxX, MaxY int32
	Normal                 rect
}

type window struct {
	s       *studio
	hwnd    uintptr
	web     *edge.Chromium
	todo    chan func()
	full    bool
	stay    bool // full screen stays when the page ends its own
	before  placement
	closing atomic.Bool
	crashes []time.Time
	voices  bool
}

var win *window // one window, and Windows calls back without a place for it

//go:embed page.js
var pageScript string

//go:embed start.html
var startPage string

func show(s *studio, how string, voices bool) {
	trying := filepath.Join(s.user, "own-window.trying") // stays behind when WebView2 took the program down with it
	_, failed := os.Stat(trying)
	version, err := webviewloader.GetInstalledVersion()
	// Edge is the default as long as WebView2 lacks Edge's natural voices (measured 2 January 2027: 3 voices, none Hindi, against 324)
	if how != "own" && !voices || failed == nil || err != nil || version == "" {
		_ = os.Remove(trying)
		showEdge(s)
		return
	}
	runtime.LockOSThread()
	_ = os.WriteFile(trying, nil, 0o644)
	w := &window{s: s, todo: make(chan func(), 64), voices: voices}
	win = w
	w.create()
	w.web = edge.NewChromium()
	w.web.DataPath = filepath.Join(s.user, "own-window")
	w.web.MessageCallback = w.message
	w.web.SetPermission(edge.CoreWebView2PermissionKindMicrophone, edge.CoreWebView2PermissionStateAllow) // the Studio asks in its own card (web/ui/glass/mic.js)
	w.web.AcceleratorKeyCallback = func(key uint) bool {
		const f11 = 0x7A
		if key == f11 {
			w.fullscreen(!w.full)
		}
		return key == f11
	}
	w.web.NavigationCompletedCallback = func(*edge.ICoreWebView2, *edge.ICoreWebView2NavigationCompletedEventArgs) {
		_ = os.Remove(trying)
		w.focus()
	}
	if !w.web.Embed(w.hwnd) {
		call("DestroyWindow", w.hwnd)
		showEdge(s)
		return
	}
	if set, err := w.web.GetSettings(); err == nil {
		_ = set.PutIsStatusBarEnabled(false)
		_ = set.PutAreDevToolsEnabled(false)
		_ = set.PutIsSwipeNavigationEnabled(false)
	}
	w.web.Resize()
	w.web.Init(pageScript)
	w.web.NavigateToString(startPage)
	go func() {
		at, err := s.start(func(t string) { w.do(func() { w.say(t, "") }) })
		if err != nil {
			w.do(func() { w.say("The Studio could not start", err.Error()) })
			return
		}
		w.do(func() { w.web.Navigate(at) })
	}()
	w.loop()
}

func (w *window) do(f func()) {
	w.todo <- f
	call("PostMessageW", w.hwnd, wmDo, 0, 0)
}

// say changes the words on the first page.
func (w *window) say(line, more string) {
	a, _ := json.Marshal(html.EscapeString(line))
	b, _ := json.Marshal(html.EscapeString(more))
	w.web.Eval(fmt.Sprintf("window.say?.(%s, %s)", a, b))
}

func (w *window) create() {
	_, _, _ = shell32.NewProc("SetCurrentProcessExplicitAppUserModelID").Call(text("Antariksha.Studio"))
	module, _, _ := kernel32.NewProc("GetModuleHandleW").Call(0)
	type wndClass struct {
		size, style                        uint32
		proc                               uintptr
		clsExtra, wndExtra                 int32
		instance, icon, cursor, background uintptr
		menu, name                         uintptr
		small                              uintptr
	}
	const arrow = 32512
	cursor := call("LoadCursorW", 0, arrow)
	dark, _, _ := windows.NewLazySystemDLL("gdi32.dll").NewProc("CreateSolidBrush").Call(0x140907) // 070914, the page's own
	icon := call("LoadIconW", module, 1)
	c := wndClass{proc: windows.NewCallback(proc), instance: module, icon: icon, small: icon, cursor: cursor, background: dark, name: text(class(w.s.dir))}
	c.size = uint32(unsafe.Sizeof(c))
	call("RegisterClassExW", uintptr(unsafe.Pointer(&c)))
	width, height := 1600, 960
	if p := user32.NewProc("GetDpiForSystem"); p.Find() == nil {
		dpi, _, _ := p.Call()
		width, height = width*int(dpi)/96, height*int(dpi)/96
	}
	var area rect
	const workArea = 0x30
	x, y := 0, 0
	if call("SystemParametersInfoW", workArea, 0, uintptr(unsafe.Pointer(&area)), 0) != 0 {
		width, height = min(width, int(area.right-area.left)), min(height, int(area.bottom-area.top))
		x, y = int(area.left)+(int(area.right-area.left)-width)/2, int(area.top)+(int(area.bottom-area.top)-height)/2
	}
	w.hwnd = call("CreateWindowExW", 0, text(class(w.s.dir)), text(name), overlapped, uintptr(x), uintptr(y), uintptr(width), uintptr(height), 0, 0, module, 0)
	if w.hwnd == 0 {
		fatal("Windows did not open a window for Antariksha Studio.")
	}
	on := uint32(1)
	_ = windows.DwmSetWindowAttribute(windows.HWND(w.hwnd), 20, unsafe.Pointer(&on), 4) // dark title bar
	bar := uint32(0x140907)
	_ = windows.DwmSetWindowAttribute(windows.HWND(w.hwnd), 35, unsafe.Pointer(&bar), 4) // Windows 11: in the page's colour
	const normal = 1
	if p, ok := w.kept(); ok {
		call("SetWindowPlacement", w.hwnd, uintptr(unsafe.Pointer(&p)))
	} else {
		call("ShowWindow", w.hwnd, normal)
	}
	if w.s.startsFull() && !w.voices {
		w.fullscreen(true)
	}
	call("SetForegroundWindow", w.hwnd)
}

func (w *window) file() string { return filepath.Join(w.s.user, "own-window.json") }

// kept is where the window was the last time, if that place is still on a screen.
func (w *window) kept() (p placement, ok bool) {
	b, err := os.ReadFile(w.file())
	var n [5]int32
	if err != nil || json.Unmarshal(b, &n) != nil || n[2]-n[0] < 300 || n[3]-n[1] < 200 {
		return p, false
	}
	p.Normal = rect{n[0], n[1], n[2], n[3]}
	if call("MonitorFromRect", uintptr(unsafe.Pointer(&p.Normal)), 0) == 0 {
		return p, false
	}
	p.Length, p.Show = uint32(unsafe.Sizeof(p)), 1
	if n[4] == 1 {
		p.Show = 3 // maximized
	}
	return p, true
}

func (w *window) keep() {
	p := w.before
	if !w.full {
		p = w.place()
	}
	big := int32(0)
	if p.Show == 3 || p.Show == 2 && p.Flags&2 != 0 {
		big = 1
	}
	if b, err := json.Marshal([5]int32{p.Normal.left, p.Normal.top, p.Normal.right, p.Normal.bottom, big}); err == nil {
		_ = os.WriteFile(w.file(), b, 0o644)
	}
}

func (w *window) place() placement {
	var p placement
	p.Length = uint32(unsafe.Sizeof(p))
	call("GetWindowPlacement", w.hwnd, uintptr(unsafe.Pointer(&p)))
	return p
}

// focus gives the keyboard to the page. The frame has it after the start, and then F11 and the page's own keys do nothing.
func (w *window) focus() {
	if call("GetForegroundWindow") == w.hwnd {
		w.web.Focus()
	}
}

// fullscreen covers the whole screen, for F11 and for everything in the page that asks for it.
func (w *window) fullscreen(on bool) {
	if on == w.full {
		return
	}
	style := ^uintptr(15) // GWL_STYLE, -16
	const visible, popup, frameChanged, noZ = 0x10000000, 0x80000000, 0x20, 0x4
	if on {
		w.before = w.place()
		var m struct {
			size          uint32
			monitor, work rect
			flags         uint32
		}
		m.size = uint32(unsafe.Sizeof(m))
		call("GetMonitorInfoW", call("MonitorFromWindow", w.hwnd, 2), uintptr(unsafe.Pointer(&m)))
		w.full = true
		call("SetWindowLongPtrW", w.hwnd, style, popup|visible)
		call("SetWindowPos", w.hwnd, 0, uintptr(m.monitor.left), uintptr(m.monitor.top), uintptr(m.monitor.right-m.monitor.left), uintptr(m.monitor.bottom-m.monitor.top), frameChanged|noZ)
		return
	}
	w.full = false
	call("SetWindowLongPtrW", w.hwnd, style, overlapped|visible)
	call("SetWindowPlacement", w.hwnd, uintptr(unsafe.Pointer(&w.before)))
	call("SetWindowPos", w.hwnd, 0, 0, 0, 0, 0, frameChanged|noZ|0x1|0x2)
}

// message takes what page.js sends. Nothing in it is trusted further than: a title, full screen, a web address to open.
func (w *window) message(m string) {
	kind, rest, _ := strings.Cut(m, ":")
	switch kind {
	case "title":
		if len(rest) < 200 && rest != "" {
			call("SetWindowTextW", w.hwnd, text(strings.ReplaceAll(rest, "\x00", "")))
		}
	case "full":
		switch {
		case rest == "1" && w.full:
			w.stay = true // a film fills a window that was full already
		case rest == "0" && w.stay:
			w.stay = false
		default:
			w.stay = false
			w.fullscreen(rest == "1")
		}
	case "open":
		if (strings.HasPrefix(rest, "https://") || strings.HasPrefix(rest, "http://")) && !strings.ContainsAny(rest, "\x00\"\n") {
			openPath(rest)
		}
	case "close":
		call("PostMessageW", w.hwnd, wmClose, 0, 0)
	case "voices":
		if w.voices {
			_ = os.WriteFile(filepath.Join(w.s.user, "voices.txt"), []byte(rest), 0o644)
			call("PostMessageW", w.hwnd, wmClose, 0, 0)
		}
	}
}

func proc(hwnd, message, wparam, lparam uintptr) uintptr {
	w := win
	switch message {
	case wmDo:
		for {
			select {
			case f := <-w.todo:
				f()
				continue
			default:
			}
			return 0
		}
	case wmSize, wmMove:
		if w.web != nil {
			w.web.Resize()
			_ = w.web.NotifyParentWindowPositionChanged()
		}
	case wmActivate:
		if wparam&0xFFFF != 0 && w.web != nil {
			w.web.Focus()
		}
	case wmSetFocus:
		if w.web != nil {
			w.focus()
			return 0
		}
	case wmKeyDown:
		if wparam == 0x7A { // F11 before the page has the keyboard
			w.fullscreen(!w.full)
			return 0
		}
	case wmMinMax:
		at := *(*unsafe.Pointer)(unsafe.Pointer(&lparam)) // MINMAXINFO, its fourth point is the smallest size
		*(*[2]int32)(unsafe.Add(at, 24)) = [2]int32{480, 360}
		return 0
	case wmDpi:
		r := *(**rect)(unsafe.Pointer(&lparam))
		call("SetWindowPos", hwnd, 0, uintptr(r.left), uintptr(r.top), uintptr(r.right-r.left), uintptr(r.bottom-r.top), 0x14)
		return 0
	case wmClose:
		if w.closing.Swap(true) {
			return 0
		}
		w.keep()
		call("ShowWindow", hwnd, 0)
		if w.web != nil {
			w.web.Navigate("about:blank") // the page hears that it is closed and sends its last changes
		}
		go func() {
			time.Sleep(700 * time.Millisecond)
			w.s.stop()
			w.do(func() { call("DestroyWindow", hwnd) })
		}()
		return 0
	case wmDestroy:
		call("PostQuitMessage", 0)
		return 0
	}
	return call("DefWindowProcW", hwnd, message, wparam, lparam)
}

func (w *window) loop() {
	var m struct {
		hwnd           uintptr
		message        uint32
		wparam, lparam uintptr
		time           uint32
		x, y           int32
		private        uint32
	}
	p := uintptr(unsafe.Pointer(&m))
	for int32(call("GetMessageW", p, 0, 0, 0)) > 0 {
		call("TranslateMessage", p)
		call("DispatchMessageW", p)
	}
}

// engineEnded: after the Exit button the window goes too. After a crash the engine is started again at the same
// address, and the page, which keeps asking, goes on by itself.
func engineEnded(s *studio, err error) {
	w := win
	if w == nil || w.closing.Load() {
		return
	}
	if err == nil {
		time.Sleep(8 * time.Second) // the page shows its end screen and closes the window itself before that
		if w.closing.Load() {
			return
		}
		w.do(func() { call("PostMessageW", w.hwnd, wmClose, 0, 0) })
		return
	}
	w.crashes = append(w.crashes, time.Now())
	if n := len(w.crashes); n > 3 && time.Since(w.crashes[n-4]) < 5*time.Minute {
		return // the page says that the engine has stopped
	}
	_, _ = s.engine(s.port())
}

// ── the way without WebView2 ───────────────────────────────────────────────

func showEdge(s *studio) {
	at, err := s.start(func(string) {})
	if err != nil {
		fatal("The Studio could not start.\n\n" + err.Error())
	}
	profile := filepath.Join(s.user, "app-window-profile")
	for _, env := range []string{"PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"} {
		for _, p := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`, `BraveSoftware\Brave-Browser\Application\brave.exe`} {
			exe := filepath.Join(os.Getenv(env), p)
			if _, err := os.Stat(exe); os.Getenv(env) == "" || err != nil {
				continue
			}
			cmd := exec.Command(exe, "--app="+at, "--user-data-dir="+profile, "--window-size=1600,960", "--no-first-run", "--no-default-browser-check",
				// what the browser would show by itself; full screen is made by engine/taskbar.py, because the browser's own brings a note about Esc
				// (SkiaGraphite and the last one: the drawn pointer froze in full screen on some PCs, see QUIET there)
				"--hide-crash-restore-bubble", "--disable-pinch", "--overscroll-history-navigation=0", "--disable-features=Translate,SkiaGraphite", "--disable-direct-composition")
			if cmd.Start() == nil {
				began := time.Now()
				_ = cmd.Wait() // with a profile of its own it runs as long as the window is open
				if time.Since(began) < 5*time.Second {
					waitForWindow(at) // the browser handed the page to one that was open already
				}
				s.stop()
				return
			}
		}
	}
	openPath(at)
	waitForEngine(at)
}

// waitForWindow returns when the Studio's window is closed or the engine has stopped. Edge may have been running with this
// profile already (it likes to stay in the background): then the page is in that process, and there is none to wait for.
func waitForWindow(at string) {
	began, seen, gone := time.Now(), false, 0
	for misses := 0; misses < 3 && gone < 3; time.Sleep(2 * time.Second) {
		if r, err := http.Get(at + "health"); err != nil {
			misses++
		} else {
			r.Body.Close()
			misses = 0
		}
		if studioWindowOpen() {
			seen, gone = true, 0
		} else if seen || time.Since(began) > 2*time.Minute {
			gone++
		}
	}
}

var found bool
var visit = windows.NewCallback(func(hwnd, _ uintptr) uintptr {
	var class, title [256]uint16
	call("GetClassNameW", hwnd, uintptr(unsafe.Pointer(&class)), 256)
	call("GetWindowTextW", hwnd, uintptr(unsafe.Pointer(&title)), 256)
	if call("IsWindowVisible", hwnd) != 0 && strings.HasPrefix(windows.UTF16ToString(class[:]), "Chrome_WidgetWin_") && strings.HasPrefix(windows.UTF16ToString(title[:]), "Antariksha") {
		found = true
	}
	return 1
})

func studioWindowOpen() bool {
	found = false
	call("EnumWindows", visit, 0)
	return found
}

func waitForEngine(at string) {
	for misses := 0; misses < 3; time.Sleep(5 * time.Second) {
		if r, err := http.Get(at + "health"); err != nil {
			misses++
		} else {
			r.Body.Close()
			misses = 0
		}
	}
}
