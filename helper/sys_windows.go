package main

import (
	_ "embed"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

//go:embed assets/7za.exe
var sevenZipExe []byte

//go:embed assets/antariksha.ico
var iconFile []byte

const studioLauncher = "Launch_Antariksha_Studio.bat"

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")
	ole32    = windows.NewLazySystemDLL("ole32.dll")
)

func sevenZipPath() (string, error) { return writeTool("7za.exe", sevenZipExe) }

func utf16(s string) *uint16 { p, _ := windows.UTF16PtrFromString(s); return p }

func fatal(msg string) {
	_, _ = windows.MessageBox(0, utf16(msg), utf16("Antariksha Helper"), windows.MB_OK|windows.MB_ICONERROR)
	os.Exit(1)
}

// attachConsole lets a windowed program print to the terminal it was started from. When the
// output is already redirected (a pipe or a file) there is nothing to do.
func attachConsole() {
	if h, err := windows.GetStdHandle(windows.STD_OUTPUT_HANDLE); err == nil && h != 0 && h != windows.InvalidHandle {
		if t, err := windows.GetFileType(h); err == nil && t != windows.FILE_TYPE_UNKNOWN {
			return
		}
	}
	const parent = ^uintptr(0)
	if r, _, _ := kernel32.NewProc("AttachConsole").Call(parent); r == 0 {
		return
	}
	if f, err := os.OpenFile("CONOUT$", os.O_WRONLY, 0); err == nil {
		os.Stdout, os.Stderr = f, f
	}
}

// showWebView runs the window until it is closed. It returns false when this PC has no WebView2.
func showWebView(url string, onQuit func(func())) bool {
	runtime.LockOSThread()
	data, err := dataDir()
	if err != nil {
		return false
	}
	width, height := windowSize(1120, 760)
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		AutoFocus: true,
		DataPath:  filepath.Join(data, "webview"),
		WindowOptions: webview2.WindowOptions{
			Title: "Antariksha Helper", Width: uint(width), Height: uint(height), IconId: 1, Center: true,
		},
	})
	if w == nil {
		return false
	}
	defer w.Destroy()
	hwnd := uintptr(w.Window())
	dark := uint32(1)
	const immersiveDarkMode = 20
	_ = windows.DwmSetWindowAttribute(windows.HWND(hwnd), immersiveDarkMode, unsafe.Pointer(&dark), 4)
	onQuit(func() { w.Dispatch(w.Terminate) })
	w.Navigate(url)
	w.Run()
	return true
}

// windowSize scales the design size to the display, and never exceeds its work area.
func windowSize(w, h int) (int, int) {
	dpi := uintptr(96)
	if p := user32.NewProc("GetDpiForSystem"); p.Find() == nil {
		dpi, _, _ = p.Call()
	}
	w, h = w*int(dpi)/96, h*int(dpi)/96
	var area struct{ left, top, right, bottom int32 }
	const getWorkArea = 0x30
	if r, _, _ := user32.NewProc("SystemParametersInfoW").Call(getWorkArea, 0, uintptr(unsafe.Pointer(&area)), 0); r != 0 {
		w, h = min(w, int(area.right-area.left)), min(h, int(area.bottom-area.top))
	}
	return w, h
}

func openPath(p string) error {
	return windows.ShellExecute(0, utf16("open"), utf16(p), nil, dirOf(p), windows.SW_SHOWNORMAL)
}

func dirOf(p string) *uint16 {
	if strings.HasPrefix(p, "http") {
		return nil
	}
	return utf16(filepath.Dir(p))
}

// keepAwake stops Windows from sleeping until the returned function is called.
func keepAwake() func() {
	const continuous, system = 0x80000000, 0x1
	done := make(chan struct{})
	go func() {
		runtime.LockOSThread() // the request belongs to the thread that made it
		set := kernel32.NewProc("SetThreadExecutionState")
		_, _, _ = set.Call(continuous | system)
		<-done
		_, _, _ = set.Call(continuous)
		runtime.UnlockOSThread()
	}()
	return func() { close(done) }
}

// defaultDir proposes the fixed drive with the most room.
func defaultDir() string {
	best, room := `C:\`, uint64(0)
	mask, _ := windows.GetLogicalDrives()
	for i := range 26 {
		root := string(rune('A'+i)) + `:\`
		if mask&(1<<i) == 0 || windows.GetDriveType(utf16(root)) != windows.DRIVE_FIXED {
			continue
		}
		var free uint64
		if windows.GetDiskFreeSpaceEx(utf16(root), &free, nil, nil) == nil && free > room {
			best, room = root, free
		}
	}
	return best + "Antariksha"
}

func hidden(name string, args ...string) *exec.Cmd {
	cmd := exec.Command(name, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	return cmd
}

// findPython looks the way the Studio's launcher does, and wants 3.10 or newer.
func findPython() string {
	const ask = "import sys; print('%d.%d.%d' % sys.version_info[:3]); sys.exit(sys.version_info < (3, 10))"
	for _, c := range [][]string{{"py", "-3"}, {"python"}} {
		if out, err := hidden(c[0], append(c[1:], "-c", ask)...).Output(); err == nil {
			return strings.TrimSpace(string(out))
		}
	}
	return ""
}

func makeShortcut(dir string) error {
	icon := filepath.Join(dir, "user", "antariksha.ico")
	if err := os.WriteFile(icon, iconFile, 0o644); err != nil {
		return err
	}
	const script = `$ErrorActionPreference='Stop'
$s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'Antariksha Studio.lnk'))
$s.TargetPath=$env:AH_TARGET; $s.WorkingDirectory=$env:AH_DIR; $s.IconLocation=$env:AH_ICON; $s.WindowStyle=7; $s.Save()`
	cmd := hidden("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script)
	cmd.Env = append(os.Environ(), "AH_TARGET="+filepath.Join(dir, studioLauncher), "AH_DIR="+dir, "AH_ICON="+icon)
	if err := cmd.Run(); err != nil {
		return errors.New("Windows did not let the helper create the shortcut")
	}
	return nil
}

// ── The Windows folder dialog ──────────────────────────────────────────────

var (
	clsidFileOpenDialog = windows.GUID{Data1: 0xDC1C5A9C, Data2: 0xE88A, Data3: 0x4DDE, Data4: [8]byte{0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7}}
	iidFileOpenDialog   = windows.GUID{Data1: 0xD57C7288, Data2: 0xD4AD, Data3: 0x4768, Data4: [8]byte{0xBE, 0x02, 0x9D, 0x96, 0x95, 0x32, 0xD9, 0x60}}
)

type comObject struct{ vtbl *[32]uintptr }

func (o *comObject) call(method int, args ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.vtbl[method], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return r
}

// pickFolder returns "" when the user cancels.
func pickFolder(string) (string, error) {
	const (
		release                                 = 2
		show, setOptions, getOptions, setTitle  = 3, 9, 10, 17
		getResult, getDisplayName               = 20, 5
		pickFolders, forceFileSystem, cancelled = 0x20, 0x40, 0x800704C7
		fileSystemPath                          = 0x80058000
	)
	type result struct {
		path string
		err  error
	}
	ch := make(chan result)
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		failed := result{err: errors.New("the folder window could not open; type the path instead")}
		if windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED) != nil {
			ch <- failed
			return
		}
		defer windows.CoUninitialize()
		var d *comObject
		const inProc = 1
		if r, _, _ := ole32.NewProc("CoCreateInstance").Call(uintptr(unsafe.Pointer(&clsidFileOpenDialog)), 0, inProc,
			uintptr(unsafe.Pointer(&iidFileOpenDialog)), uintptr(unsafe.Pointer(&d))); r != 0 {
			ch <- failed
			return
		}
		defer d.call(release)
		var o uint32
		d.call(getOptions, uintptr(unsafe.Pointer(&o)))
		d.call(setOptions, uintptr(o|pickFolders|forceFileSystem))
		d.call(setTitle, uintptr(unsafe.Pointer(utf16("Where should Antariksha go?"))))
		owner, _, _ := user32.NewProc("GetForegroundWindow").Call()
		if r := d.call(show, owner); uint32(r) == cancelled {
			ch <- result{}
			return
		} else if r != 0 {
			ch <- failed
			return
		}
		var item *comObject
		if d.call(getResult, uintptr(unsafe.Pointer(&item))) != 0 {
			ch <- failed
			return
		}
		defer item.call(release)
		var name *uint16
		if item.call(getDisplayName, fileSystemPath, uintptr(unsafe.Pointer(&name))) != 0 {
			ch <- failed
			return
		}
		defer windows.CoTaskMemFree(unsafe.Pointer(name))
		ch <- result{path: windows.UTF16PtrToString(name)}
	}()
	r := <-ch
	return r.path, r.err
}
