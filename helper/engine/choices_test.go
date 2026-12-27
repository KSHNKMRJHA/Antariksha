package engine

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func sum(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }

// withChoices adds a film (alone in one zip, together with other files in another), an extra file and an extra zip.
func withChoices(t *testing.T) *fakeGitHub {
	g := newGitHub(t)
	big := make([]byte, 3<<20)
	for i := range big {
		big[i] = byte(i * i >> 7)
	}
	g.add("core", "A-core-07.zip", makeZip(t, map[string][]byte{"Antariksha/film/a.mp4": big, "Antariksha/film/b.mp4": big[1:]}))
	g.add("core", "A-core-08.zip", makeZip(t, map[string][]byte{"Antariksha/film/c.mp4": big[2:], "Antariksha/data/8.bin": big[:1<<20]}))
	g.zips["model.gguf"] = big[5:]
	g.zips["llama.zip"] = makeZip(t, map[string][]byte{"server.exe": []byte("MZ"), "lib/x.dll": big[:9]})
	model := File{Path: "user/tara/models/m.gguf", URL: g.URL + "/x/model.gguf", Bytes: int64(len(big) - 5), SHA256: sum(big[5:])}
	llama := File{Path: "user/tara/llama/b1", URL: g.URL + "/x/llama.zip", Bytes: int64(len(g.zips["llama.zip"])), SHA256: sum(g.zips["llama.zip"]), Holds: "server.exe"}
	g.choices = []Choice{
		{ID: "film", Paths: []string{"film/"}, In: map[string]int64{"A-core-07.zip": g.parts["core"][6].Bytes, "A-core-08.zip": g.parts["core"][7].Bytes / 2}},
		{ID: "ask", Files: []File{model, llama}},
		{ID: "hear", Files: []File{llama}},
	}
	return g
}

func has(dir, path string) bool { _, err := os.Stat(filepath.Join(dir, path)); return err == nil }

func TestLeftOutPartsStayAwayUntilWanted(t *testing.T) {
	g := withChoices(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto, Skip: []string{"film"}}
	rel := g.release(t)
	all, less := Inspect(dir, rel, Options{Core: true, Skip: []string{}}), Inspect(dir, rel, o)
	if d := all.Download - less.Download; d < g.parts["core"][6].Bytes || less.Parts != all.Parts-1 {
		t.Errorf("leaving out the film saves %d bytes and %d parts", d, all.Parts-less.Parts)
	}
	e := installed(t, g, o)
	if has(dir, "film/a.mp4") || has(dir, "film/c.mp4") || !has(dir, "data/8.bin") {
		t.Error("only the film should be missing")
	}
	if g.ranges["A-core-07.zip"] > 2 { // only its list was read
		t.Errorf("the left-out zip was fetched: %d", g.ranges["A-core-07.zip"])
	}
	f := Inspect(dir, rel, Options{Core: true})
	if f.Parts != 0 || !slices.Equal(f.Skip, []string{"film"}) {
		t.Errorf("the folder should be complete without the film: %+v", f)
	}
	// An update that knows nothing of choices keeps to what the folder says.
	if s := again(t, g, e, Options{Dir: dir, Core: true, Zips: ZipsAuto}); s.Restored != 0 || s.Total != 0 || has(dir, "film/a.mp4") {
		t.Errorf("a later run brought the film back: %+v", s)
	}
	os.Remove(filepath.Join(dir, "data/8.bin"))
	if s := again(t, g, e, Options{Dir: dir, Core: true, Zips: ZipsAuto}); s.Restored != 1 || has(dir, "film/c.mp4") {
		t.Errorf("restored %d files", s.Restored)
	}
	o.Skip = []string{}
	if f := Inspect(dir, rel, o); f.Parts != 2 || f.Download < g.parts["core"][6].Bytes {
		t.Errorf("adding the film should need two parts: %+v", f)
	}
	again(t, g, e, o)
	installedOK(t, g, dir, "core")
	// Leaving it out later deletes nothing.
	o.Skip = []string{"film"}
	again(t, g, e, o)
	installedOK(t, g, dir, "core")
}

func TestExtrasAreCheckedAndPutWhereTheStudioLooks(t *testing.T) {
	g := withChoices(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	o := Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAsk, With: []string{"ask", "hear"}}
	e := start(t, g, o)
	s := waitFor(t, e, "done", state("done"))
	if len(s.Parts) != 10 { // the shared program is listed once
		t.Errorf("%d parts", len(s.Parts))
	}
	got, _ := os.ReadFile(filepath.Join(dir, "user/tara/models/m.gguf"))
	if sum(got) != g.choices[1].Files[0].SHA256 || !has(dir, "user/tara/llama/b1/lib/x.dll") {
		t.Error("an extra is wrong")
	}
	if zipsLeft(dir) != 8 { // the Studio's zips wait for the answer; the small program zip does not
		t.Errorf("%d zips left", zipsLeft(dir))
	}
	if f := Inspect(dir, g.release(t), o); f.Parts != 0 || !slices.Equal(f.Extras, []string{"ask", "hear"}) {
		t.Errorf("%+v", f)
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "MANIFEST.json")); len(b) > 0 {
		t.Error("extras do not belong in the manifest")
	}
	// Only the extras, on a Studio that is already there; hidden damage is found by the deep check.
	path := filepath.Join(dir, "user/tara/models/m.gguf")
	got[0]++
	os.WriteFile(path, got, 0o644)
	again(t, g, e, Options{Dir: dir, With: []string{"ask"}, Deep: true})
	if got, _ = os.ReadFile(path); sum(got) != g.choices[1].Files[0].SHA256 {
		t.Error("the damaged extra was not replaced")
	}
}

func TestDamagedExtraIsNeverPutInPlace(t *testing.T) {
	g := withChoices(t)
	dir := filepath.Join(t.TempDir(), "Antariksha")
	g.fault = func(name string, _ int, w http.ResponseWriter, body []byte) bool {
		if name != "model.gguf" {
			return false
		}
		w.Write(append([]byte("XX"), body[2:]...))
		return true
	}
	e := start(t, g, Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, With: []string{"ask"}})
	waitFor(t, e, "failure", state("failed"))
	if has(dir, "user/tara/models/m.gguf") {
		t.Error("a damaged file was put in place")
	}
}

func TestChoicesCannotReachOutside(t *testing.T) {
	good := File{Path: "user/tara/models/m", URL: "https://huggingface.co/a/b", Bytes: 1, SHA256: sum(nil)}
	check := func(f File, paths ...string) error {
		c := Choice{ID: "x", Paths: paths}
		if len(paths) == 0 {
			c.Files = []File{f}
		}
		return (&Release{Version: "v9.0.0"}).setChoices([]Choice{c}, false)
	}
	if err := check(good); err != nil {
		t.Error(err)
	}
	for _, change := range []func(*File){
		func(f *File) { f.Path = "user/tara/../../x" }, func(f *File) { f.Path = "studio_server.py" }, func(f *File) { f.Path = `user/tara/a\..\b` },
		func(f *File) { f.Path = "user/tara/" }, func(f *File) { f.URL = "http://huggingface.co/a" }, func(f *File) { f.URL = "https://example.com/a" },
		func(f *File) { f.SHA256 = "" }, func(f *File) { f.Bytes = 0 }, func(f *File) { f.Holds = "../x" },
	} {
		f := good
		if change(&f); check(f) == nil {
			t.Errorf("accepted %+v", f)
		}
	}
	for _, p := range []string{"../", "user/", "data"} {
		if check(good, p) == nil {
			t.Errorf("accepted the folder %q", p)
		}
	}
	var list []Choice
	if err := json.Unmarshal(earlier, &list); err != nil || len(list) < 9 {
		t.Errorf("built-in list: %d, %v", len(list), err)
	}
	if err := (&Release{Version: earlierVersion}).setChoices(nil, false); err != nil {
		t.Error(err)
	}
}

func TestLargeFileGoesOnWhereItStopped(t *testing.T) {
	g := newGitHub(t)
	big := make([]byte, bigFile+3<<20)
	for i := range big {
		big[i] = byte(i ^ i>>9)
	}
	g.add("core", "A-core-07.zip", storedZip(t, map[string][]byte{"Antariksha/data/big.bin": big, "Antariksha/film/x.mp4": big[:9<<20]}))
	g.choices = []Choice{{ID: "film", Paths: []string{"film/"}, In: map[string]int64{"A-core-07.zip": 9 << 20}}}
	cuts := 0
	g.cut = func(name string, n int64) bool { // drop the first two long answers half-way
		if name == "A-core-07.zip" && n > 32<<20 {
			if cuts++; cuts <= 2 {
				return true
			}
		}
		return false
	}
	dir := filepath.Join(t.TempDir(), "Antariksha")
	e := start(t, g, Options{Dir: dir, Core: true, Downloads: 4, Unpacks: 2, Zips: ZipsAuto, Skip: []string{"film"}})
	waitFor(t, e, "done", state("done"))
	got, _ := os.ReadFile(filepath.Join(dir, "data/big.bin"))
	if sum(got) != sum(big) || has(dir, "film/x.mp4") {
		t.Error("the large file is wrong")
	}
	if g.bytes.Load() > int64(len(big))+30<<20 {
		t.Errorf("%d bytes were sent for a file of %d", g.bytes.Load(), len(big))
	}
	if left, _ := filepath.Glob(work(dir, "zips", "*.part")); len(left) > 0 {
		t.Errorf("left over: %v", left)
	}
}
