package main

import (
	"context"
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/KSHNKMRJHA/Antariksha/helper/engine"
)

//go:embed ui
var uiFiles embed.FS

// links the page may open; it can never ask for an arbitrary address.
var links = map[string]string{
	"python": "https://www.python.org/downloads/",
	"github": "https://github.com/" + engine.Repo,
	"7zip":   "https://www.7-zip.org/",
}

type settings struct {
	engine.Options
	Theme string `json:"theme"`
}

type app struct {
	src  engine.Source
	eng  *engine.Engine
	quit func()

	mu    sync.Mutex
	rel   *engine.Release
	relEr string
	set   settings
	awake func()
	seen  time.Time
}

func runWindow(src engine.Source, eng *engine.Engine, browser, noOpen bool) {
	a := &app{src: src, eng: eng, set: loadSettings(), seen: time.Now()}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fatal("The helper could not open its window: " + err.Error())
	}
	key := make([]byte, 16)
	_, _ = rand.Read(key)
	prefix := "/" + hex.EncodeToString(key) + "/"
	url := "http://" + ln.Addr().String() + prefix
	go a.findRelease()
	go func() { _ = http.Serve(ln, a.handler(prefix, ln.Addr().String())) }()
	defer eng.Close() // stops 7-Zip and keeps every finished byte for next time

	if noOpen {
		fmt.Println(url)
	}
	if !browser && !noOpen && showWebView(url, func(q func()) { a.quit = q }) {
		return
	}
	// No WebView2 on this PC: use the default browser and stop once its tab has been closed.
	done := make(chan struct{})
	a.quit = sync.OnceFunc(func() { close(done) })
	if !noOpen {
		if err := openPath(url); err != nil {
			fatal("The helper could not open a browser: " + err.Error())
		}
	}
	for {
		select {
		case <-done:
			return
		case <-time.After(5 * time.Second):
			a.mu.Lock()
			idle := time.Since(a.seen) > 90*time.Second
			a.mu.Unlock()
			if idle && eng.Snapshot().State != "running" {
				return
			}
		}
	}
}

func (a *app) findRelease() {
	a.mu.Lock()
	a.relEr = ""
	a.mu.Unlock()
	rel, err := a.src.Latest(context.Background())
	a.mu.Lock()
	defer a.mu.Unlock()
	if err != nil {
		a.relEr = err.Error()
		return
	}
	a.rel = rel
}

func (a *app) release() *engine.Release { a.mu.Lock(); defer a.mu.Unlock(); return a.rel }

// handler serves the page and its API. Only a page that knows the random prefix gets in, and the
// Host check stops other web sites from reaching the port through DNS tricks.
func (a *app) handler(prefix, host string) http.Handler {
	ui, _ := fs.Sub(uiFiles, "ui")
	mux := http.NewServeMux()
	mux.Handle("GET /", http.FileServerFS(ui))
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, r *http.Request) { reply(w, a.state(), nil) })
	post := func(name string, f func(in input) (any, error)) {
		mux.HandleFunc("POST /api/"+name, func(w http.ResponseWriter, r *http.Request) {
			var in input
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil {
				reply(w, nil, err)
				return
			}
			v, err := f(in)
			reply(w, v, err)
		})
	}
	post("inspect", func(in input) (any, error) {
		return engine.Inspect(in.Dir, a.release(), in.Options.Normalize()), nil
	})
	post("browse", func(in input) (any, error) {
		p, err := pickFolder(in.Dir)
		return map[string]string{"dir": p}, err
	})
	post("start", func(in input) (any, error) {
		rel := a.release()
		if rel == nil {
			return nil, errors.New("the release list has not loaded yet")
		}
		if err := a.eng.Start(rel, in.Options); err != nil {
			return nil, err
		}
		a.mu.Lock()
		defer a.mu.Unlock()
		in.Options.Dir, in.Options.Replace = a.eng.Dir(), false
		a.set.Options = in.Options.Normalize()
		a.set.save()
		return nil, nil
	})
	post("pause", func(input) (any, error) { a.eng.Pause(); return nil, nil })
	post("resume", func(input) (any, error) { a.eng.Resume(); return nil, nil })
	post("back", func(input) (any, error) { a.eng.Close(); return nil, nil })
	post("tune", func(in input) (any, error) { a.eng.Tune(in.Downloads, in.Unpacks); return nil, nil })
	post("zips", func(in input) (any, error) {
		if in.Now {
			a.eng.DeleteZips()
		} else {
			a.eng.SetZips(in.Zips)
		}
		return nil, nil
	})
	post("retry", func(input) (any, error) { go a.findRelease(); return nil, nil })
	post("theme", func(in input) (any, error) {
		a.mu.Lock()
		defer a.mu.Unlock()
		a.set.Theme = in.Name
		a.set.save()
		return nil, nil
	})
	post("open", func(in input) (any, error) {
		if u, ok := links[in.Name]; ok {
			return nil, openPath(u)
		}
		switch in.Name {
		case "folder":
			return nil, openPath(a.eng.Dir())
		case "zips":
			return nil, openPath(a.eng.ZipFolder())
		case "studio":
			return nil, openPath(launcher(a.eng.Dir()))
		}
		return nil, errors.New("unknown link")
	})
	post("python", func(input) (any, error) { return map[string]string{"version": findPython()}, nil })
	post("shortcut", func(input) (any, error) { return nil, makeShortcut(a.eng.Dir()) })
	post("quit", func(input) (any, error) { time.AfterFunc(100*time.Millisecond, a.quit); return nil, nil })

	inner := http.StripPrefix(strings.TrimSuffix(prefix, "/"), mux)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != host || !strings.HasPrefix(r.URL.Path, prefix) {
			http.NotFound(w, r)
			return
		}
		h := w.Header()
		h.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Cache-Control", "no-store")
		a.mu.Lock()
		a.seen = time.Now()
		a.mu.Unlock()
		inner.ServeHTTP(w, r)
	})
}

type input struct {
	engine.Options
	Name string `json:"name"`
	Now  bool   `json:"now"`
}

func reply(w http.ResponseWriter, v any, err error) {
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		v = map[string]string{"error": err.Error()}
	}
	_ = json.NewEncoder(w).Encode(v)
}

func (a *app) state() any {
	job := a.eng.Snapshot()
	a.mu.Lock()
	defer a.mu.Unlock()
	// Keep the PC from going to sleep in the middle of a 34 GB download.
	if job.State == "running" && a.awake == nil {
		a.awake = keepAwake()
	} else if job.State != "running" && a.awake != nil {
		a.awake()
		a.awake = nil
	}
	rel := map[string]any{"error": a.relEr}
	if a.rel != nil {
		rel = map[string]any{"version": a.rel.Version, "core": a.rel.Bytes("core"), "apod": a.rel.Bytes("apod"), "choices": choicesFor(a.rel)}
	}
	return map[string]any{"helper": version, "release": rel, "settings": a.set, "job": job}
}

// choicesFor is the short form of the choices that the page shows.
func choicesFor(rel *engine.Release) []map[string]any {
	out := []map[string]any{}
	for _, c := range rel.Choices {
		out = append(out, map[string]any{"id": c.ID, "title": c.Title, "note": c.Note, "needs": c.Needs, "bytes": c.Bytes, "extra": len(c.Files) > 0, "early": c.Early})
	}
	return out
}

// launcher is Antariksha.exe where the Studio has it, else the script of older releases and other systems.
func launcher(dir string) string {
	if p := filepath.Join(dir, "Antariksha.exe"); runtime.GOOS == "windows" {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return filepath.Join(dir, studioLauncher)
}

func loadSettings() settings {
	s := settings{Options: engine.Options{Core: true, Downloads: 3, Unpacks: 2, Zips: engine.ZipsAsk}}
	if d, err := dataDir(); err == nil {
		if b, err := os.ReadFile(filepath.Join(d, "settings.json")); err == nil {
			_ = json.Unmarshal(b, &s)
		}
	}
	s.Options = s.Options.Normalize()
	if s.Dir == "" {
		s.Dir = defaultDir()
	}
	return s
}

func (s settings) save() {
	d, err := dataDir()
	if err != nil {
		return
	}
	if b, err := json.MarshalIndent(s, "", " "); err == nil {
		_ = os.WriteFile(filepath.Join(d, "settings.json"), b, 0o600)
	}
}
