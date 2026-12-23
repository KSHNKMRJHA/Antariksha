package engine

import (
	"encoding/json"
	"fmt"
	"hash/crc32"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// smallUpdate publishes v2.0.1 the way tools/release_update.py does: the old zips stay on v2.0.0
// and one zip carries the changed files. It returns the release to install.
func smallUpdate(t *testing.T, g *fakeGitHub) *Release {
	t.Helper()
	entry := func(p, s string) Entry {
		return Entry{Path: p, Size: int64(len(s)), CRC: crc32.ChecksumIEEE([]byte(s))}
	}
	for i := range g.parts["core"] {
		g.parts["core"][i].Release = "v2.0.0"
	}
	g.add("core", "A-v2.0.1-update-01.zip", makeZip(t, map[string][]byte{
		"Antariksha/web/index.html": []byte("<HTML>"), // same size as before
		"Antariksha/web/fit.css":    []byte("new file"),
		"Antariksha/web/old.js":     []byte("fixed")}))
	u := &g.parts["core"][len(g.parts["core"])-1]
	u.Paths = []string{"web/index.html", "web/fit.css", "web/old.js"}
	u.Old = []Entry{entry("web/index.html", "<html>"), entry("web/old.js", "broken!")}
	rel := g.release(t)
	rel.Version = "v2.0.1"
	rel.Removed = []Entry{entry("web/gone.js", "gone")}
	rel.owner["web/gone.js"] = ""
	return rel
}

func gitHubWithCode(t *testing.T) *fakeGitHub {
	g := newGitHub(t)
	g.add("core", "A-core-07.zip", makeZip(t, map[string][]byte{
		"Antariksha/web/old.js": []byte("broken!"), "Antariksha/web/gone.js": []byte("gone"), "Antariksha/web/same.js": []byte("same"),
		"Antariksha/MANIFEST.json": []byte(`{"name":"S","files":{"web/old.js":{"bytes":7,"sha256":"x"},"web/gone.js":{"bytes":4,"sha256":"y"},"tle.txt":{"bytes":3,"sha256":"z","source":"satellites"}}}`)}))
	return g
}

func wantFiles(t *testing.T, dir string, want map[string]string) {
	t.Helper()
	for f, w := range want {
		b, err := os.ReadFile(filepath.Join(dir, f))
		if w == "" && err == nil {
			t.Errorf("%s should be gone", f)
		} else if w != "" && string(b) != w {
			t.Errorf("%s holds %q, want %q", f, b, w)
		}
	}
}

var updated = map[string]string{"web/index.html": "<HTML>", "web/fit.css": "new file", "web/old.js": "fixed", "web/gone.js": "", "web/same.js": "same"}

func run(t *testing.T, e *Engine, rel *Release, o Options) Snapshot {
	t.Helper()
	if err := e.Start(rel, o); err != nil {
		t.Fatal(err)
	}
	s := waitFor(t, e, "done", state("done"))
	return s
}

func TestSmallUpdateOfAnInstalledStudio(t *testing.T) {
	for _, how := range []string{"by the helper", "another way"} {
		t.Run(how, func(t *testing.T) {
			g := gitHubWithCode(t)
			dir := filepath.Join(t.TempDir(), "Antariksha")
			o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto}
			e := installed(t, g, o)
			if how == "another way" {
				os.RemoveAll(filepath.Join(dir, "user"))
			}
			s := run(t, e, smallUpdate(t, g), o)
			wantFiles(t, dir, updated)
			if s.Restored != 3 || s.OtherN != 0 {
				t.Errorf("brought in %d files, %v left alone; want 3 and none", s.Restored, s.Other)
			}
			for name := range g.zips {
				if strings.HasPrefix(name, "A-core") && s.Total > 2000 {
					t.Errorf("a small update downloaded %d bytes", s.Total)
					break
				}
			}
			var m struct {
				Release string                    `json:"release"`
				Files   map[string]map[string]any `json:"files"`
			}
			b, _ := os.ReadFile(filepath.Join(dir, "MANIFEST.json"))
			json.Unmarshal(b, &m)
			if m.Release != "v2.0.1" || m.Files["web/old.js"]["bytes"] != 5.0 || m.Files["tle.txt"]["source"] != "satellites" || m.Files["web/gone.js"] != nil {
				t.Errorf("MANIFEST.json was not kept current: %s", b)
			}
			// Nothing to do the second time.
			if s := run(t, e, smallUpdateAgain(g, t), o); s.Restored != 0 || s.OtherN != 0 {
				t.Errorf("the second run changed %d files, %v", s.Restored, s.Other)
			}
			wantFiles(t, dir, updated)
		})
	}
}

func smallUpdateAgain(g *fakeGitHub, t *testing.T) *Release {
	rel := g.release(t)
	rel.Version = "v2.0.1"
	rel.owner["web/gone.js"] = ""
	return rel
}

func TestSmallUpdateKeepsEditedFiles(t *testing.T) {
	g := gitHubWithCode(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto}
	e := installed(t, g, o)
	os.WriteFile(filepath.Join(dir, "web", "old.js"), []byte("my own"), 0o644)
	os.WriteFile(filepath.Join(dir, "web", "gone.js"), []byte("mine"), 0o644) // same size as the shipped one
	rel := smallUpdate(t, g)
	s := run(t, e, rel, o)
	wantFiles(t, dir, map[string]string{"web/old.js": "my own", "web/gone.js": "mine", "web/index.html": "<HTML>", "web/fit.css": "new file"})
	if s.OtherN != 1 || s.Backup != "" {
		t.Errorf("want one kept file, got %v", s.Other)
	}
	o.Replace = true
	s = run(t, e, rel, o)
	wantFiles(t, dir, map[string]string{"web/old.js": "fixed"})
	if b, _ := os.ReadFile(filepath.Join(s.Backup, "web", "old.js")); string(b) != "my own" {
		t.Errorf("the edited file was not saved: %q in %q", b, s.Backup)
	}
}

// A first installation unpacks the old zip and the update zip at the same time, in any order.
func TestSmallUpdateWinsInAFirstInstallation(t *testing.T) {
	for i := range 6 {
		t.Run(fmt.Sprint(i), func(t *testing.T) {
			t.Parallel()
			g := gitHubWithCode(t)
			rel := smallUpdate(t, g)
			slow := []string{"A-core-01.zip", "A-v2.0.1-update-01.zip", "A-core-07.zip"}[i%3]
			for j := range rel.Parts { // finish the parts in different orders
				if rel.Parts[j].Name == slow {
					rel.Parts[j], rel.Parts[0] = rel.Parts[0], rel.Parts[j]
				}
			}
			dir := filepath.Join(t.TempDir(), "Antariksha")
			e := New(sevenZip(t))
			t.Cleanup(e.Close)
			g.slow = time.Duration(i) * 10 * time.Millisecond
			run(t, e, rel, Options{Dir: dir, Core: true, Downloads: 8, Unpacks: 4, Zips: ZipsAuto})
			wantFiles(t, dir, updated)
			if s := run(t, e, rel, Options{Dir: dir, Core: true, Deep: true}); s.Restored != 0 || s.OtherN != 0 {
				t.Errorf("the deep check found differences: %d restored, %v", s.Restored, s.Other)
			}
		})
	}
}

// A finished helper window that is still open must not keep the Studio's own updater out.
func TestFinishedHelperLetsOthersIn(t *testing.T) {
	g := gitHubWithCode(t)
	o := Options{Dir: filepath.Join(t.TempDir(), "Antariksha"), Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsKeep}
	open := start(t, g, o)
	waitFor(t, open, "installation", state("done"))
	other := New(open.SevenZip)
	run(t, other, smallUpdate(t, g), o)
	wantFiles(t, o.Dir, updated)

	// While another copy works, the open window neither starts nor deletes zips.
	other.mu.Lock()
	err := other.hold(o.Dir)
	other.mu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	if err := open.Start(smallUpdateAgain(g, t), o); err == nil || !strings.Contains(err.Error(), "close its window first") {
		t.Errorf("a second copy started, or the message does not help: %v", err)
	}
	other.Close()
	run(t, open, smallUpdateAgain(g, t), o)
}

// Zips that are deleted after the end are only touched while no other copy works, and the folder is free again afterwards.
func TestLateZipDeletionTakesTurns(t *testing.T) {
	g := gitHubWithCode(t)
	o := Options{Dir: filepath.Join(t.TempDir(), "Antariksha"), Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsKeep}
	e := start(t, g, o)
	waitFor(t, e, "installation", state("done"))
	zips := func() int { l, _ := os.ReadDir(work(o.Dir, "zips")); return len(l) }
	before := zips()
	if before == 0 {
		t.Fatal("no zips to delete")
	}
	unlock, err := lockFile(work(o.Dir, "lock"))
	if err != nil {
		t.Fatalf("the finished helper still holds the folder: %v", err)
	}
	e.DeleteZips()
	e.wg.Wait()
	if zips() != before {
		t.Error("zips were deleted under another copy")
	}
	unlock()
	e.DeleteZips()
	e.wg.Wait()
	if zips() != 0 {
		t.Error("the zips are still there")
	}
	if unlock, err = lockFile(work(o.Dir, "lock")); err != nil {
		t.Fatalf("the folder was not released after deleting: %v", err)
	}
	unlock()
}
