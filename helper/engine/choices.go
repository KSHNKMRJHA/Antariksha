package engine

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// Choice is something the user can leave out or add. There are two kinds:
//
//	Paths  a piece of the Studio's own zips. It is installed unless the user leaves it out.
//	Files  extra files from another place, each pinned by size and SHA-256. Only fetched on request.
//
// A release lists its choices in parts.json, so a new one needs no new helper.
type Choice struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Note  string `json:"note"`
	Needs string `json:"needs,omitempty"` // another choice this one is useless without

	Paths []string         `json:"paths,omitempty"` // folders, relative to the program folder, ending in /
	In    map[string]int64 `json:"in,omitempty"`    // packed bytes of those folders in each zip

	Files []File `json:"files,omitempty"`

	Bytes int64 `json:"bytes"` // download size

	Early bool `json:"early,omitempty"` // for something the next Studio brings; only in the helper's own list
}

type File struct {
	Path   string `json:"path"` // where the file goes, or the folder a zip is unpacked to
	URL    string `json:"url"`
	Bytes  int64  `json:"bytes"`
	SHA256 string `json:"sha256"`
	// Holds names a file inside an unpacked zip. It is set for zips only, and finding it means the zip is there.
	Holds string `json:"holds,omitempty"`
}

// Releases up to v3.2.0 do not list choices. The list for them was made by tools/release_update.py --choices.
//
//go:embed choices.json
var earlier []byte

const earlierVersion = "v3.2.0"

// Extra files may only go where the Studio looks for them, and only come from these places.
var (
	extraRoots = []string{"data/pictures/originals/", "user/tara/"}
	extraHosts = []string{"github.com", "huggingface.co"}
)

func (r *Release) setChoices(list []Choice, anyHost bool) error {
	if list == nil {
		if err := json.Unmarshal(earlier, &list); err != nil {
			return err
		}
		if newer(earlierVersion, r.Version) { // the extra files are of no use to an older Studio
			list = slices.DeleteFunc(list, func(c Choice) bool { return len(c.Files) > 0 })
		}
	}
	for _, c := range list {
		if c.ID == "" || (len(c.Paths) > 0) == (len(c.Files) > 0) {
			return errors.New("a choice in the parts list is not valid")
		}
		c.Bytes = 0
		for _, p := range c.Paths {
			if _, err := cleanPath(root+p+"x", 0); err != nil || !strings.HasSuffix(p, "/") {
				return fmt.Errorf("the choice %s is not valid", c.ID)
			}
		}
		for _, p := range r.Parts {
			c.Bytes += c.In[p.Name]
		}
		for _, f := range c.Files {
			u, err := url.Parse(f.URL)
			ok := err == nil && (anyHost || u.Scheme == "https" && slices.Contains(extraHosts, u.Host))
			under := slices.ContainsFunc(extraRoots, func(r string) bool { return strings.HasPrefix(f.Path, r) && len(f.Path) > len(r) })
			if !ok || !under || !filepath.IsLocal(filepath.FromSlash(f.Path)) || strings.ContainsAny(f.Path, `\:`) ||
				strings.Contains(f.Path, "..") || f.Bytes <= 0 || !hexSHA.MatchString(f.SHA256) || strings.ContainsAny(f.Holds, `/\`) {
				return fmt.Errorf("the choice %s is not valid", c.ID)
			}
			c.Bytes += f.Bytes
		}
		if c.Bytes > 0 {
			r.Choices = append(r.Choices, c)
		}
	}
	return nil
}

// skipped returns the folders that belong to the choices left out.
func (r *Release) skipped(ids []string) (paths []string) {
	for _, c := range r.Choices {
		if slices.Contains(ids, c.ID) {
			paths = append(paths, c.Paths...)
		}
	}
	return paths
}

func under(path string, folders []string) bool {
	return slices.ContainsFunc(folders, func(f string) bool { return strings.HasPrefix(path, f) })
}

// wanted drops the files that the user left out.
func wanted(list []Entry, skip []string) []Entry {
	if len(skip) == 0 {
		return list
	}
	out := make([]Entry, 0, len(list))
	for _, f := range list {
		if !under(f.Path, skip) {
			out = append(out, f)
		}
	}
	return out
}

// skippedBytes is how much of a zip the user left out.
func (r *Release) skippedBytes(p Part, ids []string) (n int64) {
	for _, c := range r.Choices {
		if slices.Contains(ids, c.ID) {
			n += c.In[p.Name]
		}
	}
	return min(n, p.Bytes)
}

// extras lists the files of the chosen extras, each once: two choices can share a file.
func (r *Release) extras(ids []string) (out []Part) {
	seen := map[string]bool{}
	for _, c := range r.Choices {
		if !slices.Contains(ids, c.ID) {
			continue
		}
		for _, f := range c.Files {
			if seen[f.Path] {
				continue
			}
			seen[f.Path] = true
			name := c.ID + "-" + f.URL[strings.LastIndex(f.URL, "/")+1:]
			out = append(out, Part{Name: name, Kind: c.ID, Bytes: f.Bytes, SHA256: f.SHA256, URL: f.URL, file: &f})
		}
	}
	return out
}

// present says whether an extra file is in place. The Studio judges it the same way, by its size.
func (f *File) present(dir string) bool {
	path := filepath.Join(dir, filepath.FromSlash(f.Path))
	if f.Holds == "" {
		st, err := os.Stat(path)
		return err == nil && st.Mode().IsRegular() && st.Size() == f.Bytes
	}
	return find(path, f.Holds) != ""
}

func find(dir, name string) (at string) {
	_ = filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() && d.Name() == name {
			at = p
			return filepath.SkipAll
		}
		return nil
	})
	return at
}

// place puts a verified extra where the Studio looks for it.
func (e *Engine) placeExtra(t *task) error {
	to := filepath.Join(e.dir, filepath.FromSlash(t.file.Path))
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	if t.file.Holds != "" {
		// Moving the finished folder is the last step, so a half-unpacked one never looks complete.
		stage := work(e.dir, "stage", strings.TrimSuffix(t.Name, ".zip"))
		defer os.RemoveAll(stage)
		if find(stage, t.file.Holds) == "" {
			return fmt.Errorf("%s was not unpacked correctly", t.Name)
		}
		if err := os.RemoveAll(to); err != nil {
			return fmt.Errorf("%s is in use. Close Antariksha Studio, then try again. (%w)", t.file.Path, err)
		}
		if err := replace(stage, to); err != nil {
			return err
		}
		// Not worth keeping, and the question about deleting zips is about the Studio's big ones.
		for i := range 5 {
			if os.Remove(e.zipPath(t)) == nil {
				break
			}
			time.Sleep(time.Duration(50<<i) * time.Millisecond)
		}
	} else if err := replace(e.zipPath(t), to); err != nil {
		return fmt.Errorf("%s is in use. Close Antariksha Studio, then try again. (%w)", t.file.Path, err)
	}
	e.set(t, func() { t.zip, t.restored = "", 1 })
	return nil
}
