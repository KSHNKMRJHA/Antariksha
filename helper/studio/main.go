// Antariksha.exe: the Studio in a window of its own.
//
// It lies in the Studio's folder, next to studio_server.py. It starts the engine without a black window, shows the page,
// and ends the engine when the window is closed. Nothing is installed: a new version is a new file in the same folder.
//
// The page is shown in an app window of Edge, Chrome or Brave, as the launcher does, because those have the natural voices
// that read the texts aloud. With --window own it is drawn by WebView2 in a window of this program: the same Chromium and
// the same look, but only the voices of Windows.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

const name = "Antariksha Studio"

// studio is one folder of the Studio and the engine that runs in it.
type studio struct {
	dir, user string
	python    []string
	log       *tail

	mu   sync.Mutex
	cmd  *exec.Cmd
	url  string
	ours bool // the engine was started here, so it ends with the window
	over bool // the window was closed: start nothing more
}

// startsFull is the switch "Open in full screen" in the Studio's settings, on unless it was switched off.
func (s *studio) startsFull() bool {
	var p struct {
		StartFull *bool `json:"startFull"`
	}
	b, err := os.ReadFile(filepath.Join(s.user, "prefs.json"))
	return err != nil || json.Unmarshal(b, &p) != nil || p.StartFull == nil || *p.StartFull
}

func main() {
	how := flag.String("window", "", "edge (as without it) or own, a window of this program, which has only the voices of Windows")
	dir := flag.String("dir", "", "the Studio's folder; without it the folder of this program")
	voices := flag.Bool("voices", false, "for tests: write the names of the voices this window can speak with to user/voices.txt, and end")
	flag.Parse()
	if *dir == "" {
		exe, err := os.Executable()
		if err != nil {
			fatal(err.Error())
		}
		*dir = filepath.Dir(exe)
	}
	s := &studio{dir: *dir, user: filepath.Join(*dir, "user")}
	if _, err := os.Stat(filepath.Join(s.dir, "studio_server.py")); err != nil {
		fatal("Antariksha.exe belongs into the folder of Antariksha Studio, next to studio_server.py.")
	}
	if err := os.MkdirAll(s.user, 0o755); err != nil {
		fatal("Antariksha can't write in its folder:\n" + s.dir + "\n\nMove the folder to a place of your own, for example Documents.")
	}
	_ = os.Remove(filepath.Join(s.dir, "Antariksha.exe.old")) // left by an update while this program was running
	s.log = newTail(filepath.Join(s.user, "studio.log"))
	if alreadyOpen(s.dir) {
		return
	}
	s.python = findPython()
	if s.python == nil {
		if ask("Antariksha Studio needs Python 3.10 or newer, and it was not found.\n\nOpen the page where you can get it? (Python 3.14 fits best. Tick \"Add python.exe to PATH\".)") {
			openPath("https://www.python.org/downloads/")
		}
		return
	}
	show(s, *how, *voices)
}

// start brings the engine up and returns the address of the page. say tells the person what is going on.
func (s *studio) start(say func(string)) (string, error) {
	say("Starting")
	// Also the place where missing packages are fetched, once.
	check := s.run("tools/check_runtime.py", "--install")
	seen := &lines{each: func(l string) {
		if strings.HasPrefix(l, "Getting ") {
			say(l)
		}
	}}
	check.Stdout = io.MultiWriter(s.log, seen)
	check.Stderr = s.log
	if err := check.Run(); err != nil {
		return "", fmt.Errorf("%s", s.log.last())
	}
	return s.engine("")
}

var address = regexp.MustCompile(`http://[0-9a-zA-Z.\[\]:]+/`)

// engine starts studio_server.py and waits until it names its address. port: take the one from before, after a crash.
func (s *studio) engine(port string) (string, error) {
	args := []string{"studio_server.py", "--no-window"}
	if port != "" {
		args = append(args, "--port", port)
	}
	cmd := s.run(args...)
	found := make(chan string, 1)
	seen := &lines{each: func(l string) {
		if strings.HasPrefix(l, "  UI ") || strings.Contains(l, " is already running at ") {
			select {
			case found <- address.FindString(l):
			default:
			}
		}
	}}
	cmd.Stdout = io.MultiWriter(s.log, seen)
	cmd.Stderr = s.log
	s.mu.Lock()
	if s.over {
		s.mu.Unlock()
		return "", fmt.Errorf("closed")
	}
	err := cmd.Start()
	s.cmd = cmd
	s.mu.Unlock()
	if err != nil {
		return "", err
	}
	ended := make(chan error, 1)
	go func() { ended <- cmd.Wait() }()
	var at string
	select {
	case at = <-found:
	case <-ended:
		select {
		case at = <-found: // it only said that another one is running
		default:
			return "", fmt.Errorf("%s", s.log.last())
		}
	case <-time.After(3 * time.Minute):
		return "", fmt.Errorf("the engine did not answer for three minutes.\n\n%s", s.log.last())
	}
	if at == "" {
		return "", fmt.Errorf("%s", s.log.last())
	}
	s.mu.Lock()
	s.url = at
	s.mu.Unlock()
	// Wait until it answers. One that ends at once has found another that runs already: then that one is used.
	for range 600 {
		if r, err := http.Get(at + "health"); err == nil {
			r.Body.Close()
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	select {
	case err := <-ended:
		s.mu.Lock()
		s.cmd = nil
		s.mu.Unlock()
		if err != nil {
			return "", fmt.Errorf("%s", s.log.last())
		}
		return at, nil
	case <-time.After(300 * time.Millisecond):
	}
	s.mu.Lock()
	s.ours = true
	s.mu.Unlock()
	go func() {
		err := <-ended
		s.mu.Lock()
		s.ours, s.cmd = false, nil
		s.mu.Unlock()
		engineEnded(s, err)
	}()
	return at, nil
}

// stop is the same safe exit as the button in the Studio.
func (s *studio) stop() {
	s.mu.Lock()
	ours, at, cmd := s.ours, s.url, s.cmd
	s.over = true
	s.mu.Unlock()
	if !ours {
		if cmd != nil { // closed before it was up: it has nothing to save yet
			_ = cmd.Process.Kill()
		}
		return
	}
	c := http.Client{Timeout: 5 * time.Second}
	if r, err := c.Post(at+"api/studio/shutdown", "application/json", bytes.NewBufferString(`{"confirm": true}`)); err == nil {
		r.Body.Close()
	}
	for range 100 { // the engine still closes Tara's program
		s.mu.Lock()
		ours = s.ours
		s.mu.Unlock()
		if !ours {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
}

func (s *studio) port() string {
	u, err := url.Parse(s.url)
	if err != nil {
		return ""
	}
	return u.Port()
}

func (s *studio) run(args ...string) *exec.Cmd {
	cmd := hidden(s.python[0], append(s.python[1:], args...)...)
	cmd.Dir = s.dir
	cmd.Env = append(os.Environ(), "PYTHONUNBUFFERED=1", "PYTHONIOENCODING=utf-8", "ANTARIKSHA_OWN_WINDOW=1")
	return cmd
}

// lines calls each for every whole line written to it.
type lines struct {
	each func(string)
	rest []byte
}

func (l *lines) Write(p []byte) (int, error) {
	l.rest = append(l.rest, p...)
	for {
		i := bytes.IndexByte(l.rest, '\n')
		if i < 0 {
			return len(p), nil
		}
		l.each(strings.TrimRight(string(l.rest[:i]), "\r"))
		l.rest = l.rest[i+1:]
	}
}

// tail writes what the engine says to user/studio.log. The file starts anew each time, the one before is kept.
type tail struct {
	mu   sync.Mutex
	path string
	file *os.File
	size int
}

func newTail(path string) *tail { return &tail{path: path} }

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.file == nil {
		_ = os.Rename(t.path, strings.TrimSuffix(t.path, ".log")+"-before.log")
		t.file, _ = os.Create(t.path)
	}
	if t.size += len(p); t.file != nil && t.size < 20<<20 { // a log must never fill the disk
		_, _ = t.file.Write(p)
	}
	return len(p), nil
}

// last is the end of the log, for a message.
func (t *tail) last() string {
	b, err := os.ReadFile(t.path)
	if err != nil {
		return "The engine did not start and left no message."
	}
	var all []string
	sc := bufio.NewScanner(bytes.NewReader(b))
	for sc.Scan() {
		if l := strings.TrimSpace(sc.Text()); l != "" {
			all = append(all, l)
		}
	}
	return strings.Join(all[max(0, len(all)-12):], "\n")
}
