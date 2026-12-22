package engine

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

// many adds a part with lots of files, some of them compressed, like the Studio's own code.
func (g *fakeGitHub) many(t *testing.T) {
	files := map[string][]byte{}
	for i := range 400 {
		files[fmt.Sprintf("Antariksha/web/many/%03d.js", i)] = bytes.Repeat([]byte(fmt.Sprintf("line %d;\n", i)), 2000)
	}
	g.add("core", "A-core-07.zip", makeZip(t, files))
}

func installed(t *testing.T, g *fakeGitHub, o Options) *Engine {
	t.Helper()
	e := start(t, g, o)
	waitFor(t, e, "installation", state("done"))
	waitFor(t, e, "zip deletion", func(s Snapshot) bool { return s.Waiting == 0 })
	g.mu.Lock()
	clear(g.hits)
	g.mu.Unlock()
	return e
}

func again(t *testing.T, g *fakeGitHub, e *Engine, o Options) Snapshot {
	t.Helper()
	if err := e.Start(g.release(t), o); err != nil {
		t.Fatal(err)
	}
	return waitFor(t, e, "second run", state("done"))
}

func TestDeletedFilesAreRestoredOneByOne(t *testing.T) {
	g := newGitHub(t)
	g.many(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto}
	e := installed(t, g, o)

	if s := again(t, g, e, o); s.Kept != 7 || s.Restored != 0 || s.Total != 0 {
		t.Errorf("a complete folder should need nothing: %+v", s)
	}
	if len(g.hits) != 0 {
		t.Errorf("a complete folder caused downloads: %v", g.hits)
	}

	gone := []string{"web/many/003.js", "web/many/200.js", "web/many/399.js", "web/index.html"}
	for _, f := range gone {
		os.Remove(filepath.Join(dir, f))
	}
	os.WriteFile(filepath.Join(dir, "web/many/100.js"), nil, 0o644) // emptied, for example by a full drive
	s := again(t, g, e, o)
	installedOK(t, g, dir, "core")
	if s.Restored != 5 || s.Kept != 5 {
		t.Errorf("restored %d files and kept %d parts, want 5 and 5", s.Restored, s.Kept)
	}
	if s.Total > g.parts["core"][0].Bytes/10 {
		t.Errorf("restoring 5 small files wanted %d bytes", s.Total)
	}
}

func TestManuallyUnzippedFolderIsCompleted(t *testing.T) {
	g := newGitHub(t)
	g.many(t)
	src := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: src, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto}
	e := installed(t, g, o)
	// No record, as if unzipped by hand: parts 1 to 4 there, 5 missing, 6 there, 7 half there.
	e.Close()
	os.RemoveAll(filepath.Join(src, "user"))
	os.Remove(filepath.Join(src, "data", "5.bin"))
	for i := range 390 {
		os.Remove(filepath.Join(src, fmt.Sprintf("web/many/%03d.js", i)))
	}
	next := start(t, g, o)
	s := waitFor(t, next, "completion", state("done"))
	installedOK(t, g, src, "core")
	if s.Kept != 5 || s.Restored != 391 {
		t.Errorf("kept %d parts and restored %d files, want 5 and 391", s.Kept, s.Restored)
	}
}

func TestZipsAlreadyOnThePCAreUsedAndNeverDeleted(t *testing.T) {
	g := newGitHub(t)
	top := t.TempDir()
	for i := 1; i <= 4; i++ {
		n := fmt.Sprintf("A-core-%02d.zip", i)
		b := bytes.Clone(g.zips[n])
		if i == 4 {
			b[len(b)/2] ^= 1 // right size, damaged content
		}
		os.WriteFile(filepath.Join(top, n), b, 0o644)
	}
	dir := filepath.Join(top, "Antariksha")
	if f := Inspect(dir, g.release(t), Options{Core: true}); f.Found != 4 {
		t.Errorf("found %d zips, want 4", f.Found)
	}
	e := start(t, g, Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto})
	waitFor(t, e, "done", state("done"))
	installedOK(t, g, dir, "core")
	if g.hits["A-core-01.zip"]+g.hits["A-core-02.zip"]+g.hits["A-core-03.zip"] != 0 {
		t.Error("zips that were already there were downloaded again")
	}
	if g.hits["A-core-04.zip"] == 0 {
		t.Error("the damaged zip was trusted")
	}
	if l, _ := filepath.Glob(filepath.Join(top, "*.zip")); len(l) != 4 {
		t.Error("the user's own zips were deleted")
	}
}

func TestChangedFilesAreKeptUnlessAsked(t *testing.T) {
	g := newGitHub(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto}
	e := installed(t, g, o)
	mine, newer, rot := filepath.Join(dir, "studio_server.py"), filepath.Join(dir, "data", "2.bin"), filepath.Join(dir, "data", "3.bin")
	os.WriteFile(mine, []byte("my own edit"), 0o644)
	// brought in by the Studio's updater, which lists it in MANIFEST.json
	os.WriteFile(newer, []byte("fresh satellites"), 0o644)
	sum := sha256.Sum256([]byte("fresh satellites"))
	m, _ := json.Marshal(map[string]any{"files": map[string]any{"data/2.bin": map[string]any{"bytes": 16, "sha256": hex.EncodeToString(sum[:])}}})
	os.WriteFile(filepath.Join(dir, "MANIFEST.json"), m, 0o644)
	// same size, one flipped bit: only the deep check can see it
	b, _ := os.ReadFile(rot)
	b[1000] ^= 1
	os.WriteFile(rot, b, 0o644)

	if s := again(t, g, e, o); s.OtherN != 1 || s.Other[0] != "studio_server.py" || s.Restored != 0 {
		t.Errorf("quick check: %v", s.Other)
	}
	o.Deep = true
	if s := again(t, g, e, o); s.OtherN != 2 || s.Restored != 0 {
		t.Errorf("deep check: %v", s.Other)
	}
	if b, _ := os.ReadFile(mine); string(b) != "my own edit" {
		t.Error("an edited file was overwritten without being asked")
	}
	o.Replace = true
	if s := again(t, g, e, o); s.Restored != 2 || s.OtherN != 0 {
		t.Errorf("replace: restored %d, still different %v", s.Restored, s.Other)
	}
	if b, _ := os.ReadFile(newer); string(b) != "fresh satellites" {
		t.Error("newer data from the Studio's updater was rolled back")
	}
	if b, _ := os.ReadFile(mine); string(b) != "print('studio')" {
		t.Error("the release version was not put back")
	}
}

func TestUpdateFetchesOnlyWhatChanged(t *testing.T) {
	g := newGitHub(t)
	g.many(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto}
	e := installed(t, g, o)
	files := map[string][]byte{}
	for i := range 400 {
		files[fmt.Sprintf("Antariksha/web/many/%03d.js", i)] = bytes.Repeat([]byte(fmt.Sprintf("line %d;\n", i)), 2000)
	}
	files["Antariksha/web/many/007.js"] = bytes.Repeat([]byte("LINE 7;\n"), 2000) // same size, new content
	files["Antariksha/web/many/new.js"] = []byte("new")
	g.parts["core"] = g.parts["core"][:6]
	g.add("core", "B-core-07.zip", makeZip(t, files))
	rel := g.release(t)
	rel.Version = "v2.1.0"
	if err := e.Start(rel, o); err != nil {
		t.Fatal(err)
	}
	s := waitFor(t, e, "update", state("done"))
	installedOK(t, g, dir, "core")
	if s.Restored != 2 || s.Kept != 6 {
		t.Errorf("the update replaced %d files and kept %d parts, want 2 and 6", s.Restored, s.Kept)
	}
	if r := loadRecord(dir); r.Version != "v2.1.0" || len(r.Parts) != 7 {
		t.Errorf("record: %s with %d parts", r.Version, len(r.Parts))
	}
}

func TestRestoreSurvivesABrokenConnection(t *testing.T) {
	g := newGitHub(t)
	g.many(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 2, Unpacks: 1, Zips: ZipsAuto}
	e := installed(t, g, o)
	for i := range 100 {
		os.Remove(filepath.Join(dir, fmt.Sprintf("web/many/%03d.js", i)))
	}
	var cuts atomic.Int32
	g.fault = func(name string, hit int, w http.ResponseWriter, body []byte) bool {
		if name != "A-core-07.zip" || hit != 2 { // 1 is the file list
			return false
		}
		cuts.Add(1)
		w.Header().Set("Content-Range", "bytes 0-")
		w.WriteHeader(http.StatusPartialContent)
		w.Write(body[:3000])
		w.(http.Flusher).Flush()
		time.Sleep(50 * time.Millisecond)
		panic(http.ErrAbortHandler)
	}
	s := again(t, g, e, o)
	installedOK(t, g, dir, "core")
	if s.Restored != 100 || cuts.Load() != 1 {
		t.Errorf("restored %d files after %d cuts, want 100 after 1", s.Restored, cuts.Load())
	}
}
