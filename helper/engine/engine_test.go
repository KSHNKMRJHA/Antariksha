package engine

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// fakeGitHub serves a small release the way GitHub does, with faults that tests can switch on.
type fakeGitHub struct {
	*httptest.Server
	zips    map[string][]byte
	parts   map[string][]Part
	choices []Choice
	apiDown bool
	latest  string // where github.com's "latest release" link leads
	slow    time.Duration

	mu     sync.Mutex
	hits   map[string]int
	ranges map[string]int
	fault  func(name string, hit int, w http.ResponseWriter, body []byte) bool

	active, peak atomic.Int32
	bytes        atomic.Int64
	cut          func(name string, n int64) bool // drop this answer half-way
}

// cutWriter counts what is sent and can drop the connection in the middle of an answer.
type cutWriter struct {
	http.ResponseWriter
	g    *fakeGitHub
	name string
	left int64 // -1 until the length is known, -2 for no limit
}

func (c *cutWriter) WriteHeader(code int) {
	n, _ := strconv.ParseInt(c.Header().Get("Content-Length"), 10, 64)
	if c.left = -2; c.g.cut != nil && c.g.cut(c.name, n) {
		c.left = n / 2
	}
	c.ResponseWriter.WriteHeader(code)
}

func (c *cutWriter) Write(b []byte) (int, error) {
	if c.left >= 0 {
		if c.left -= int64(len(b)); c.left <= 0 {
			panic(http.ErrAbortHandler)
		}
	}
	c.g.bytes.Add(int64(len(b)))
	return c.ResponseWriter.Write(b)
}

func storedZip(t *testing.T, files map[string][]byte) []byte {
	t.Helper()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for n, c := range files {
		w, err := z.CreateHeader(&zip.FileHeader{Name: n, Method: zip.Store})
		if err != nil {
			t.Fatal(err)
		}
		w.Write(c)
	}
	z.Close()
	return b.Bytes()
}

func makeZip(t *testing.T, files map[string][]byte) []byte {
	t.Helper()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for n, c := range files {
		w, err := z.Create(n)
		if err != nil {
			t.Fatal(err)
		}
		w.Write(c)
	}
	z.Close()
	return b.Bytes()
}

func (g *fakeGitHub) add(kind, name string, data []byte) {
	sum := sha256.Sum256(data)
	g.zips[name] = data
	g.parts[kind] = append(g.parts[kind], Part{Name: name, Bytes: int64(len(data)), SHA256: hex.EncodeToString(sum[:])})
}

func newGitHub(t *testing.T) *fakeGitHub {
	g := &fakeGitHub{zips: map[string][]byte{}, parts: map[string][]Part{}, hits: map[string]int{}, ranges: map[string]int{}}
	rnd := rand.New(rand.NewSource(1))
	noise := func(n int) []byte { b := make([]byte, n); rnd.Read(b); return b }
	g.add("core", "A-core-01.zip", makeZip(t, map[string][]byte{
		"Antariksha/studio_server.py": []byte("print('studio')"), "Antariksha/web/index.html": []byte("<html>"),
		"Antariksha/data/ünï (1) & co.bin": noise(3 << 20), "Antariksha/data/empty.txt": {}}))
	for i := 2; i <= 6; i++ {
		g.add("core", fmt.Sprintf("A-core-%02d.zip", i), makeZip(t, map[string][]byte{fmt.Sprintf("Antariksha/data/%d.bin", i): noise(2 << 20)}))
	}
	g.add("apod", "A-apod-01.zip", makeZip(t, map[string][]byte{"Antariksha/media/apod/1.jpg": noise(1 << 20)}))
	g.Server = httptest.NewServer(http.HandlerFunc(g.serve))
	t.Cleanup(g.Close)
	return g
}

func (g *fakeGitHub) serve(w http.ResponseWriter, r *http.Request) {
	name := filepath.Base(r.URL.Path)
	switch {
	case strings.HasSuffix(r.URL.Path, "/releases/latest") && g.latest != "":
		http.Redirect(w, r, "/"+Repo+"/releases/tag/"+g.latest, http.StatusFound)
	case strings.HasPrefix(r.URL.Path, "/repos/"):
		if g.apiDown {
			http.Error(w, "rate limited", 403)
			return
		}
		asset := func(n string) map[string]any { return map[string]any{"name": n} }
		json.NewEncoder(w).Encode([]map[string]any{
			{"tag_name": "helper-v1", "assets": []any{asset("AntarikshaHelper.exe")}},
			{"tag_name": "v9-beta", "prerelease": true, "assets": []any{asset("x-parts.json")}},
			{"tag_name": "v2.0.0", "assets": []any{asset("Antariksha-v2.0.0-parts.json")}},
		})
	case strings.HasSuffix(name, "-parts.json"):
		version := strings.TrimSuffix(strings.TrimPrefix(name, "Antariksha-"), "-parts.json")
		json.NewEncoder(w).Encode(map[string]any{"version": version, "sets": g.parts, "choices": g.choices})
	default:
		body, ok := g.zips[name]
		if !ok {
			http.NotFound(w, r)
			return
		}
		g.mu.Lock()
		g.hits[name]++
		hit := g.hits[name]
		if r.Header.Get("Range") != "" {
			g.ranges[name]++
		}
		g.mu.Unlock()
		n := g.active.Add(1)
		defer g.active.Add(-1)
		for p := g.peak.Load(); n > p && !g.peak.CompareAndSwap(p, n); p = g.peak.Load() {
		}
		if g.fault != nil && g.fault(name, hit, w, body) {
			return
		}
		time.Sleep(g.slow)
		http.ServeContent(&cutWriter{ResponseWriter: w, g: g, name: name, left: -1}, r, name, time.Time{}, bytes.NewReader(body))
	}
}

func (g *fakeGitHub) release(t *testing.T) *Release {
	t.Helper()
	rel, err := Source{API: g.URL, Web: g.URL}.Latest(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return rel
}

func sevenZip(t *testing.T) string {
	if p := os.Getenv("SEVENZIP"); p != "" {
		return p
	}
	for _, n := range []string{"7zz", "7z", "7za"} {
		if p, err := exec.LookPath(n); err == nil {
			return p
		}
	}
	t.Skip("7-Zip is not installed")
	return ""
}

func start(t *testing.T, g *fakeGitHub, o Options) *Engine {
	t.Helper()
	e := New(sevenZip(t))
	if err := e.Start(g.release(t), o); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(e.Close)
	return e
}

func waitFor(t *testing.T, e *Engine, what string, ok func(Snapshot) bool) Snapshot {
	t.Helper()
	for end := time.Now().Add(40 * time.Second); time.Now().Before(end); time.Sleep(5 * time.Millisecond) {
		if s := e.Snapshot(); ok(s) {
			return s
		}
	}
	t.Fatalf("timed out waiting for %s: %+v", what, e.Snapshot())
	return Snapshot{}
}

func state(want string) func(Snapshot) bool { return func(s Snapshot) bool { return s.State == want } }

// installedOK compares every file on disk with the content of the zips.
func installedOK(t *testing.T, g *fakeGitHub, dir string, kinds ...string) {
	t.Helper()
	for _, k := range kinds {
		for _, p := range g.parts[k] {
			z, err := zip.NewReader(bytes.NewReader(g.zips[p.Name]), p.Bytes)
			if err != nil {
				t.Fatal(err)
			}
			for _, f := range z.File {
				r, _ := f.Open()
				var want bytes.Buffer
				want.ReadFrom(r)
				got, err := os.ReadFile(filepath.Join(dir, strings.TrimPrefix(f.Name, "Antariksha/")))
				if err != nil || !bytes.Equal(got, want.Bytes()) {
					t.Errorf("%s is wrong (%v)", f.Name, err)
				}
			}
		}
	}
	if left, _ := os.ReadDir(work(dir, "stage")); len(left) > 0 {
		t.Errorf("staging folder was not cleaned: %v", left)
	}
}

func zipsLeft(dir string) int { l, _ := filepath.Glob(work(dir, "zips", "*.zip")); return len(l) }

func TestInstallWithoutApodDeletesZips(t *testing.T) {
	g := newGitHub(t)
	dir := filepath.Join(t.TempDir(), "My Space & Stars", "Antariksha")
	g.slow = 60 * time.Millisecond
	e := start(t, g, Options{Dir: dir, Core: true, Downloads: 3, Unpacks: 2, Zips: ZipsAuto})
	waitFor(t, e, "done", state("done"))
	waitFor(t, e, "zips deleted", func(s Snapshot) bool { return s.Waiting == 0 && s.Freed == s.Total })
	installedOK(t, g, dir, "core")
	if zipsLeft(dir) != 0 {
		t.Error("zips were left behind")
	}
	if _, err := os.Stat(filepath.Join(dir, "media", "apod")); err == nil {
		t.Error("APOD was installed without being asked for")
	}
	if p := g.peak.Load(); p < 2 || p > 3 {
		t.Errorf("%d downloads ran at the same time, want 2 or 3", p)
	}

	// Later: add APOD only. The Studio must not be downloaded again.
	before := g.hits["A-core-01.zip"]
	f := Inspect(dir, g.release(t), Options{Core: true, Apod: true, Downloads: 1, Unpacks: 1})
	if f.State != "managed" || f.Parts != 1 || len(f.Has) != 1 || f.Has[0] != "core" {
		t.Errorf("unexpected inspection: %+v", f)
	}
	if err := e.Start(g.release(t), Options{Dir: dir, Apod: true}); err != nil {
		t.Fatal(err)
	}
	waitFor(t, e, "apod", state("done"))
	installedOK(t, g, dir, "core", "apod")
	if g.hits["A-core-01.zip"] != before {
		t.Error("the Studio was downloaded twice")
	}

	// A file that went missing makes exactly its part needed again.
	os.Remove(filepath.Join(dir, "data", "3.bin"))
	if f := Inspect(dir, g.release(t), Options{Core: true, Apod: true}); f.Parts != 1 {
		t.Errorf("want 1 part to repair, got %d", f.Parts)
	}
}

func TestZipsWaitForConfirmation(t *testing.T) {
	g := newGitHub(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	e := start(t, g, Options{Dir: dir, Core: true, Apod: true, Downloads: 8, Unpacks: 4, Zips: ZipsAsk})
	s := waitFor(t, e, "done", state("done"))
	if s.Waiting != 7 || zipsLeft(dir) != 7 {
		t.Fatalf("zips were deleted without confirmation: %d waiting, %d on disk", s.Waiting, zipsLeft(dir))
	}
	e.DeleteZips()
	waitFor(t, e, "deletion", func(s Snapshot) bool { return s.Waiting == 0 && s.Freed == s.Total })
	if zipsLeft(dir) != 0 {
		t.Error("zips were left behind")
	}
	installedOK(t, g, dir, "core", "apod")
}

func TestBrokenConnectionResumes(t *testing.T) {
	g := newGitHub(t)
	g.fault = func(name string, hit int, w http.ResponseWriter, body []byte) bool {
		if name != "A-core-02.zip" || hit != 1 {
			return false
		}
		w.Header().Set("Content-Length", fmt.Sprint(len(body)))
		w.Write(body[:len(body)/2])
		w.(http.Flusher).Flush()
		time.Sleep(100 * time.Millisecond)
		panic(http.ErrAbortHandler)
	}
	dir := filepath.Join(t.TempDir(), "Antariksha")
	e := start(t, g, Options{Dir: dir, Core: true, Downloads: 2, Unpacks: 1, Zips: ZipsAuto})
	waitFor(t, e, "done", state("done"))
	installedOK(t, g, dir, "core")
	if g.ranges["A-core-02.zip"] == 0 {
		t.Error("the download started over instead of resuming")
	}
}

func TestDamagedDownloadIsNeverInstalled(t *testing.T) {
	g := newGitHub(t)
	bad := atomic.Bool{}
	bad.Store(true)
	g.fault = func(name string, _ int, w http.ResponseWriter, body []byte) bool {
		if name != "A-core-03.zip" || !bad.Load() {
			return false
		}
		b := bytes.Clone(body)
		b[len(b)/2] ^= 1
		w.Write(b)
		return true
	}
	dir := filepath.Join(t.TempDir(), "Antariksha")
	e := start(t, g, Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto})
	s := waitFor(t, e, "failure", state("failed"))
	if s.Parts[2].Phase != Failed || g.hits["A-core-03.zip"] != 2 {
		t.Errorf("want two attempts and a failure, got %+v", s.Parts[2])
	}
	if _, err := os.Stat(filepath.Join(dir, "data", "3.bin")); err == nil {
		t.Error("a damaged part was installed")
	}
	bad.Store(false)
	e.Resume()
	waitFor(t, e, "done after retry", state("done"))
	installedOK(t, g, dir, "core")
}

func TestPauseCloseAndContinueInANewRun(t *testing.T) {
	g := newGitHub(t)
	release := make(chan struct{})
	g.fault = func(name string, hit int, w http.ResponseWriter, body []byte) bool {
		if name != "A-core-04.zip" || hit != 1 {
			return false
		}
		w.Header().Set("Content-Length", fmt.Sprint(len(body)))
		w.Write(body[:1<<20])
		w.(http.Flusher).Flush()
		<-release
		return true
	}
	defer close(release)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 3, Unpacks: 2, Zips: ZipsAuto}
	e := start(t, g, o)
	waitFor(t, e, "a half download", func(s Snapshot) bool {
		n := 0
		for _, p := range s.Parts {
			if p.Phase == Installed {
				n++
			}
		}
		return n == 5 && s.Parts[3].Done == 1<<20
	})
	other := New(sevenZip(t))
	if err := other.Start(g.release(t), o); err == nil {
		t.Error("two helpers could work in one folder")
	}
	e.Pause()
	if s := e.Snapshot(); s.State != "paused" || s.Parts[3].Phase != Queued {
		t.Errorf("not paused: %+v", s)
	}
	e.Close()
	if f := Inspect(dir, g.release(t), o); f.Parts != 1 || f.Download != g.parts["core"][3].Bytes-1<<20 {
		t.Errorf("unexpected remainder: %+v", f)
	}
	next := start(t, g, o)
	waitFor(t, next, "done", state("done"))
	installedOK(t, g, dir, "core")
	if g.ranges["A-core-04.zip"] != 2 || // its file list, then the second half
		g.hits["A-core-01.zip"] != 1 {
		t.Error("finished work was repeated")
	}
}

func TestTuneWhileRunning(t *testing.T) {
	g := newGitHub(t)
	g.slow = 150 * time.Millisecond
	dir := filepath.Join(t.TempDir(), "Antariksha")
	e := start(t, g, Options{Dir: dir, Core: true, Downloads: 1, Unpacks: 1, Zips: ZipsKeep})
	e.Tune(5, 3)
	e.Tune(2, 3)
	e.Tune(99, 0)
	if s := e.Snapshot(); s.Downloads != MaxDownloads || s.Unpacks != 1 {
		t.Errorf("limits were not clamped: %d, %d", s.Downloads, s.Unpacks)
	}
	waitFor(t, e, "done", state("done"))
	installedOK(t, g, dir, "core")
	if zipsLeft(dir) != 6 {
		t.Error("zips should have been kept")
	}
}

func TestUnsafeZipIsRefused(t *testing.T) {
	for _, name := range []string{"Antariksha/../../evil.txt", "evil.txt", "/evil.txt", `Antariksha/a\..\..\evil.txt`, "Antariksha/C:evil", "Antariksha/user/prefs.json"} {
		g := newGitHub(t)
		g.parts["core"], g.zips = nil, map[string][]byte{}
		g.add("core", "A-core-01.zip", makeZip(t, map[string][]byte{name: []byte("x")}))
		top := t.TempDir()
		e := start(t, g, Options{Dir: filepath.Join(top, "Antariksha"), Core: true, Zips: ZipsAuto})
		s := waitFor(t, e, "refusal", state("failed"))
		if !strings.Contains(s.Parts[0].Error, "unsafe path") {
			t.Errorf("%s: %s", name, s.Parts[0].Error)
		}
		if ents, _ := os.ReadDir(top); len(ents) != 1 {
			t.Errorf("%s escaped the folder", name)
		}
	}
}

func TestFolderRules(t *testing.T) {
	g := newGitHub(t)
	rel, o := g.release(t), Options{Core: true}
	top := t.TempDir()
	os.WriteFile(filepath.Join(top, "photo.jpg"), []byte("x"), 0o644)
	want := filepath.Join(top, "Antariksha")
	if f := Inspect(`"`+top+`" `, rel, o); f.Path != want || f.State != "new" {
		t.Errorf("a folder in use should get its own subfolder: %+v", f)
	}
	os.MkdirAll(filepath.Join(top, "Empty"), 0o755)
	if f := Inspect(filepath.Join(top, "Empty"), rel, o); f.Path != filepath.Join(top, "Empty") && f.Path != filepath.Join(top, "Empty", "Antariksha") {
		t.Errorf("unexpected: %+v", f)
	}
	for _, bad := range []string{"", "relative", filepath.Join(top, "photo.jpg")} {
		if f := Inspect(bad, rel, o); f.Problem == "" {
			t.Errorf("%q was accepted", bad)
		}
	}
	// A folder called Antariksha with unrelated files is not ours to fill.
	os.MkdirAll(want, 0o755)
	os.WriteFile(filepath.Join(want, "notes.txt"), []byte("x"), 0o644)
	if f := Inspect(want, rel, o); f.Problem == "" {
		t.Error("a folder with other files was accepted")
	}
	// A Studio installed another way needs an explicit yes.
	os.MkdirAll(filepath.Join(want, "web"), 0o755)
	os.WriteFile(filepath.Join(want, "studio_server.py"), []byte("mine"), 0o644)
	if f := Inspect(want, rel, o); f.State != "existing" {
		t.Errorf("existing Studio not recognised: %+v", f)
	}
}

func TestReleaseWithoutTheAPI(t *testing.T) {
	g := newGitHub(t)
	g.apiDown = true
	if rel := g.release(t); rel.Version != "v2.0.0" || len(rel.Parts) != 7 {
		t.Errorf("unexpected release: %+v", rel)
	}
	g.latest = "v2.0.3"
	if rel := g.release(t); rel.Version != "v2.0.3" {
		t.Errorf("the newest release was not found: %s", rel.Version)
	}
}

func TestReleaseCanReuseZipsOfAnOlderOne(t *testing.T) {
	g := newGitHub(t)
	g.parts["core"][1].Release = "v1.9.0"
	rel := g.release(t)
	if !strings.HasSuffix(rel.Parts[1].URL, "/v1.9.0/A-core-02.zip") || !strings.HasSuffix(rel.Parts[0].URL, "/v2.0.0/A-core-01.zip") {
		t.Errorf("wrong addresses: %s, %s", rel.Parts[0].URL, rel.Parts[1].URL)
	}
	g.parts["core"][1].Release = "../../evil"
	if _, err := (Source{API: g.URL, Web: g.URL}).Latest(context.Background()); err == nil {
		t.Error("an unsafe tag was accepted")
	}
}
