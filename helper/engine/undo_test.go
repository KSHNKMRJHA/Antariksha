package engine

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func plan(t *testing.T, e *Engine, rel *Release, o Options) map[string]string {
	t.Helper()
	o.Plan = true
	if err := e.Start(rel, o); err != nil {
		t.Fatal(err)
	}
	waitFor(t, e, "the plan", state("planned"))
	out := map[string]string{}
	for _, c := range e.Plan().Changes {
		out[c.Path] = c.Action
	}
	return out
}

func same(t *testing.T, what string, got, want map[string]string) {
	t.Helper()
	a, _ := json.Marshal(got)
	b, _ := json.Marshal(want)
	if string(a) != string(b) {
		t.Errorf("%s: got %s, want %s", what, a, b)
	}
}

func TestPlanThenUpdateThatCanBeUndone(t *testing.T) {
	g := gitHubWithCode(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto}
	e := installed(t, g, o)
	os.Remove(filepath.Join(dir, "data", "2.bin"))
	rel := smallUpdate(t, g)
	want := map[string]string{"web/index.html": "replace", "web/old.js": "replace", "web/fit.css": "add", "web/gone.js": "remove", "data/2.bin": "restore"}
	same(t, "plan", plan(t, e, rel, o), want)
	wantFiles(t, dir, map[string]string{"web/index.html": "<html>", "web/old.js": "broken!", "web/gone.js": "gone", "web/fit.css": ""})

	o.Undo = filepath.Join(dir, "user", "updates", "backup", "run")
	run(t, e, rel, o)
	wantFiles(t, dir, updated)
	wantFiles(t, o.Undo, map[string]string{"web/index.html": "<html>", "web/old.js": "broken!", "web/gone.js": "gone", "web/fit.css": ""})
	got := map[string]string{}
	f, err := os.Open(filepath.Join(o.Undo, changesFile))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	for l := bufio.NewScanner(f); l.Scan(); {
		var c Change
		if err := json.Unmarshal(l.Bytes(), &c); err != nil {
			t.Fatal(err)
		}
		got[c.Path] = c.Action
		if c.Backup != (c.Action == "replace" || c.Action == "remove") {
			t.Errorf("wrong backup mark: %+v", c)
		}
	}
	same(t, "changes", got, want)
	o.Undo = ""
	same(t, "second plan", plan(t, e, rel, o), map[string]string{})

	// An older release, which a rate-limited lookup can turn up, never replaces a newer Studio.
	rel.Version = "v2.0.0"
	if err := e.Start(rel, o); err == nil || !strings.Contains(err.Error(), "newer") {
		t.Errorf("a downgrade was started: %v", err)
	}
}

func TestDataFromTheStudiosUpdaterIsLeftAlone(t *testing.T) {
	g := newGitHub(t)
	g.add("core", "A-core-07.zip", makeZip(t, map[string][]byte{
		"Antariksha/missions/juno/2/old.bsp": []byte("v2"), "Antariksha/missions/dawn/1/a.bsp": []byte("a"),
		"Antariksha/missions/MANIFEST.json": []byte("{}"), "Antariksha/MANIFEST.json": []byte(`{"files":{"missions/dawn/1/a.bsp":{"bytes":1,"sha256":"x"}}}`)}))
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto}
	e := installed(t, g, o)
	missions := filepath.Join(dir, "missions")
	os.RemoveAll(filepath.Join(missions, "juno", "2"))
	os.MkdirAll(filepath.Join(missions, "juno", "3"), 0o755)
	os.WriteFile(filepath.Join(missions, "juno", "3", "new.bsp"), []byte("v3"), 0o644)
	os.WriteFile(filepath.Join(missions, "MANIFEST.json"), []byte(`{"juno/3/new.bsp":{}}`), 0o644)
	os.Remove(filepath.Join(missions, "dawn", "1", "a.bsp"))
	same(t, "plan", plan(t, e, g.release(t), o), map[string]string{"missions/dawn/1/a.bsp": "restore"})
	if n := e.Plan().OtherN; n != 0 {
		t.Errorf("%d files wrongly reported as edited", n)
	}
}

func TestVersionOrder(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{{"v2.0.10", "v2.0.9", true}, {"v2.0.9", "v2.0.10", false}, {"v2.1", "v2.0.5", true}, {"v2.0.0", "v2.0", false}, {"", "v2.0.0", false}, {"v2.0.1-dev", "v2.0.0", false}} {
		if newer(c.a, c.b) != c.want {
			t.Errorf("newer(%q, %q) should be %v", c.a, c.b, c.want)
		}
	}
}
