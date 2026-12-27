package engine

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// Everything the helper keeps lives under user/, which the Studio's file check and the release
// packer both skip. The Studio's update engine already uses user/updates for the same purpose.
const (
	workDir    = "user/updates/release"
	recordFile = "installed.json"
)

// Record remembers which parts are installed, so a later run only fetches what changed.
type Record struct {
	Version string               `json:"version"`
	Parts   map[string]PartEntry `json:"parts"` // key: zip SHA-256
	// Skip names the choices the user left out. SkipPaths are their folders, for the Studio's file check.
	Skip      []string `json:"skip,omitempty"`
	SkipPaths []string `json:"skipPaths,omitempty"`
}

type PartEntry struct {
	Name      string    `json:"name"`
	Kind      string    `json:"kind"`
	Installed time.Time `json:"installed"`
	Files     []Entry   `json:"files"`
}

func work(dir string, elem ...string) string {
	return filepath.Join(append([]string{dir, filepath.FromSlash(workDir)}, elem...)...)
}

func loadRecord(dir string) *Record {
	r := &Record{}
	if b, err := os.ReadFile(work(dir, recordFile)); err == nil {
		_ = json.Unmarshal(b, r)
	}
	if r.Parts == nil {
		r.Parts = map[string]PartEntry{}
	}
	return r
}

func (r *Record) save(dir string) error {
	b, err := json.Marshal(r)
	if err != nil {
		return err
	}
	tmp := work(dir, recordFile+".tmp")
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, work(dir, recordFile))
}

// has is the instant estimate for the folder screen; Engine.compare does the real check.
// It also returns the size of the missing files, or -1 when the part was never installed.
func (r *Record) has(dir string, p Part, skip []string) (bool, int64) {
	e, ok := r.Parts[p.SHA256]
	if !ok {
		return false, -1
	}
	all, missing := true, int64(0)
	for _, f := range wanted(e.Files, skip) {
		if _, err := os.Lstat(filepath.Join(dir, filepath.FromSlash(f.Path))); err != nil {
			all, missing = false, missing+f.Size
		}
	}
	return all, missing
}

// Folder describes a place the user may install to.
type Folder struct {
	Path     string   `json:"path"`
	State    string   `json:"state"` // new, resume, managed (installed by the helper), existing (installed another way)
	Version  string   `json:"version"`
	Free     int64    `json:"free"`
	Need     int64    `json:"need"`     // free space the whole job wants
	Download int64    `json:"download"` // bytes still to fetch
	Parts    int      `json:"parts"`    // parts still to install
	Found    int      `json:"found"`    // zips the user already has
	Has      []string `json:"has"`      // kinds already complete
	Skip     []string `json:"skip"`     // choices left out of the Studio that is there
	Extras   []string `json:"extras"`   // extra choices that are already complete
	Tara     bool     `json:"tara"`     // this Studio already has Tara
	Problem  string   `json:"problem"`
}

// Inspect turns what the user typed or picked into the exact program folder and says what is there.
func Inspect(path string, rel *Release, o Options) Folder {
	path = strings.Trim(strings.TrimSpace(path), `"`)
	f := Folder{Path: path}
	if path == "" || !filepath.IsAbs(path) {
		f.Problem = "Choose a full folder path, such as " + exampleDir + "."
		return f
	}
	path = filepath.Clean(path)
	if st, err := os.Stat(path); err == nil && !st.IsDir() {
		f.Problem = "That is a file, not a folder."
		return f
	}
	// A drive root or a folder with other things in it gets its own Antariksha folder inside.
	if kind(path) == "" && !strings.EqualFold(filepath.Base(path), "Antariksha") {
		path = filepath.Join(path, "Antariksha")
	}
	f.Path, f.State = path, kind(path)
	if f.State == "" {
		f.Problem = "This folder already holds other files. Choose another folder."
		return f
	}
	free, err := freeSpace(existingParent(path))
	if err != nil {
		f.Problem = "This drive is not available."
		return f
	}
	f.Free = free
	rec := loadRecord(path)
	if f.Version = rec.Version; f.Version == "" {
		_, f.Version = loadManifest(path) // brought up to date another way, such as restore_data.py
	}
	if rel == nil {
		return f
	}
	f.Skip, f.Extras = append([]string{}, rec.Skip...), []string{}
	for _, c := range rel.Choices {
		if len(c.Files) > 0 && !slices.ContainsFunc(c.Files, func(x File) bool { return !x.present(path) }) {
			f.Extras = append(f.Extras, c.ID)
		}
	}
	st, err := os.Stat(filepath.Join(path, "data", "tara"))
	f.Tara = err == nil && st.IsDir()
	left := o.leftOut(rec)
	skip := rel.skipped(left)
	var staged, zips, unpacked int64
	missing := map[string]bool{}
	for _, p := range rel.Parts {
		complete, lacks := rec.has(path, p, skip)
		if complete {
			continue
		}
		size := p.Bytes // what this part needs; a zip is only fetched whole when most of it is wanted
		if want := p.Bytes - rel.skippedBytes(p, left); lacks < 0 && float64(want) < wholeZip*float64(p.Bytes) {
			size = want
		} else if lacks >= 0 {
			size = min(size, lacks)
		}
		if size < 1<<10 && len(skip) > 0 {
			continue // all of it was left out
		}
		missing[p.Kind] = true
		if !o.wants(p.Kind) {
			continue
		}
		have := min(partialSize(path, p), size)
		f.Parts++
		f.Download += size - have
		if findZip(path, p) != "" {
			f.Found++
			f.Download -= size - have
			have = size // nothing to store
		}
		zips += size
		staged += have
		unpacked += size + size/25 // measured: v2.0.0 unpacks to 3% more than its zips
	}
	for _, k := range []string{"core", "apod"} {
		if rel.Bytes(k) > 0 && !missing[k] {
			f.Has = append(f.Has, k)
		}
	}
	for _, p := range rel.extras(o.With) {
		if !p.file.present(path) {
			have := partialSize(path, p)
			f.Parts++
			f.Download += p.Bytes - have
			unpacked += p.Bytes // moved into place, so it never needs room twice
			staged += have
		}
	}
	if f.Parts > 0 {
		peak := zips
		if o.Zips == ZipsAuto {
			// only the zips in flight exist at once; see Engine.schedule
			peak = min(zips, int64(o.Downloads+2*o.Unpacks+1)*2<<30)
		}
		f.Need = max(0, unpacked+peak-staged+reserve)
	}
	return f
}

func kind(path string) string {
	ents, err := os.ReadDir(path)
	if errors.Is(err, os.ErrNotExist) || (err == nil && len(ents) == 0) {
		return "new"
	}
	if err != nil {
		return ""
	}
	exists := func(rel string) bool { _, err := os.Stat(filepath.Join(path, rel)); return err == nil }
	ours := exists(workDir)
	switch {
	case ours && exists(workDir+"/"+recordFile) && exists("studio_server.py"):
		return "managed"
	case exists("studio_server.py") && exists("web"):
		return "existing"
	case ours:
		return "resume"
	}
	// Zips the user downloaded by hand into an otherwise empty folder, or a half-finished manual unzip.
	studioFile := map[string]bool{"data": true, "engine": true, "media": true, "missions": true, "tools": true, "vendor": true, "web": true}
	known := 0
	for _, e := range ents {
		if studioFile[strings.ToLower(e.Name())] || !e.IsDir() && isPartName(e.Name()) {
			known++
		}
	}
	if known > 0 && strings.EqualFold(filepath.Base(path), "Antariksha") || known == len(ents) {
		return "resume"
	}
	return ""
}

func existingParent(p string) string {
	for {
		if _, err := os.Stat(p); err == nil {
			return p
		}
		up := filepath.Dir(p)
		if up == p {
			return p
		}
		p = up
	}
}

func partialSize(dir string, p Part) int64 {
	for _, n := range []string{p.Name, p.Name + ".part"} {
		if st, err := os.Stat(work(dir, "zips", n)); err == nil && st.Size() <= p.Bytes {
			return st.Size()
		}
	}
	return 0
}

func isPartName(n string) bool {
	return strings.HasPrefix(n, "Antariksha-") && (strings.HasSuffix(n, ".zip") || strings.HasSuffix(n, ".json") || strings.HasSuffix(n, ".txt"))
}

// findZip looks for a part the user downloaded earlier: in the program folder, next to it, where
// restore_data.py puts its zips, and in Downloads. Its SHA-256 is checked before it is used.
func findZip(dir string, p Part) string {
	up := filepath.Dir(dir)
	places := []string{dir, up}
	more, _ := filepath.Glob(filepath.Join(up, "antariksha-*-download"))
	places = append(places, more...)
	if home, err := os.UserHomeDir(); err == nil {
		places = append(places, filepath.Join(home, "Downloads"))
	}
	for _, d := range places {
		f := filepath.Join(d, p.Name)
		if st, err := os.Stat(f); err == nil && st.Mode().IsRegular() && st.Size() == p.Bytes {
			return f
		}
	}
	return ""
}
