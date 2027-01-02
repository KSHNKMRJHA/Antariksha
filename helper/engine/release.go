// Package engine downloads, checks, unpacks and cleans up an Antariksha Studio release.
//
// It has no user interface. The helper window, the command line and (later) the Studio's own
// updater all drive the same Engine and read the same Snapshot.
package engine

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	Repo            = "KSHNKMRJHA/Antariksha"
	fallbackVersion = "v2.0.0"
	userAgent       = "AntarikshaHelper"
)

// Part is one zip of a release.
type Part struct {
	Name   string `json:"name"`
	Kind   string `json:"kind"` // core or apod
	Bytes  int64  `json:"bytes"`
	SHA256 string `json:"sha256"`
	Files  int    `json:"files"`
	// Release is the tag that holds the zip when it is not this one. A new release can list
	// unchanged zips of an older release instead of uploading them again.
	Release string `json:"release,omitempty"`
	// An update zip lists the files it holds. They win over the same files in the other zips.
	Paths []string `json:"paths,omitempty"`
	// Old lists every earlier published version of those files. A file on disk that matches one
	// was not edited by the user, so an update may replace it.
	Old []Entry `json:"old,omitempty"`
	URL string  `json:"-"`

	file *File // set when this is an extra file, not a zip of the Studio
}

// Release is what the parts.json of a GitHub release describes.
type Release struct {
	Version string `json:"version"`
	Parts   []Part `json:"parts"`
	// Removed lists files of older zips that this release no longer has.
	Removed []Entry `json:"removed,omitempty"`
	// Choices is what the user can leave out or add.
	Choices []Choice `json:"choices"`

	owner map[string]string // path -> name of the update zip that holds it, "" for removed files
}

// effective drops the files of a part that an update zip replaces or removes.
func (r *Release) effective(p Part, list []Entry) []Entry {
	if len(r.owner) == 0 {
		return list
	}
	out := make([]Entry, 0, len(list))
	for _, f := range list {
		if name, ok := r.owner[f.Path]; !ok || name == p.Name {
			out = append(out, f)
		}
	}
	return out
}

// Bytes is the download size of one kind.
func (r *Release) Bytes(kind string) (n int64) {
	for _, p := range r.Parts {
		if p.Kind == kind {
			n += p.Bytes
		}
	}
	return n
}

// Source says where releases come from. The zero value is the public GitHub repository;
// tests point it at a local server.
type Source struct {
	API string // default https://api.github.com
	Web string // default https://github.com
}

func (s Source) api() string { return orDefault(s.API, "https://api.github.com") }
func (s Source) web() string { return orDefault(s.Web, "https://github.com") }

func orDefault(s, d string) string {
	if s == "" {
		return d
	}
	return strings.TrimRight(s, "/")
}

var (
	safeName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$`)
	safeTag  = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*$`)
	hexSHA   = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

// Latest finds the newest published release that carries Studio parts. It skips releases without
// a parts list, so a release that only holds the helper itself never hides the Studio.
func (s Source) Latest(ctx context.Context) (*Release, error) {
	var list []struct {
		Tag        string `json:"tag_name"`
		Draft      bool   `json:"draft"`
		Prerelease bool   `json:"prerelease"`
		Assets     []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
		} `json:"assets"`
	}
	err := getJSON(ctx, s.api()+"/repos/"+Repo+"/releases?per_page=30", &list)
	if err == nil {
		for _, r := range list {
			if r.Draft || r.Prerelease {
				continue
			}
			for _, a := range r.Assets {
				if strings.HasSuffix(a.Name, "-parts.json") {
					return s.load(ctx, r.Tag, a.Name)
				}
			}
		}
		return nil, errors.New("no Studio release was found on GitHub")
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	// The GitHub API allows 60 anonymous requests an hour per address. Plain pages and downloads have
	// no such limit, so a shared network that used them up can still find the newest release.
	if tag := s.latestTag(ctx); tag != "" {
		if rel, err := s.load(ctx, tag, "Antariksha-"+tag+"-parts.json"); err == nil {
			return rel, nil
		} else if errors.Is(err, errUnsigned) {
			return nil, err
		}
	}
	rel, ferr := s.load(ctx, fallbackVersion, "Antariksha-"+fallbackVersion+"-parts.json")
	if ferr != nil {
		return nil, fmt.Errorf("could not reach GitHub: %w", err)
	}
	return rel, nil
}

// latestTag follows github.com's "latest release" link, which redirects to the tag.
func (s Source) latestTag(ctx context.Context) string {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "HEAD", s.web()+"/"+Repo+"/releases/latest", nil)
	if err != nil {
		return ""
	}
	req.Header.Set("User-Agent", userAgent)
	resp, err := http.DefaultTransport.RoundTrip(req)
	if err != nil {
		return ""
	}
	resp.Body.Close()
	at := resp.Header.Get("Location")
	if i := strings.LastIndex(at, "/tag/"); i >= 0 && safeTag.MatchString(at[i+5:]) {
		return at[i+5:]
	}
	return ""
}

// newer compares versions such as v2.0.10 and v2.0.9. Anything it cannot read counts as not newer.
func newer(a, b string) bool {
	x, y := strings.Split(strings.TrimPrefix(a, "v"), "."), strings.Split(strings.TrimPrefix(b, "v"), ".")
	for i := range max(len(x), len(y)) {
		var n [2]int
		for j, v := range [][]string{x, y} {
			if i < len(v) {
				var err error
				if n[j], err = strconv.Atoi(v[i]); err != nil {
					return false
				}
			}
		}
		if n[0] != n[1] {
			return n[0] > n[1]
		}
	}
	return false
}

func (s Source) load(ctx context.Context, tag, asset string) (*Release, error) {
	base := s.web() + "/" + Repo + "/releases/download/"
	var m struct {
		Version string            `json:"version"`
		Sets    map[string][]Part `json:"sets"`
		Removed []Entry           `json:"removed"`
		Choices []Choice          `json:"choices"`
	}
	list, err := getBytes(ctx, base+tag+"/"+asset, 32<<20)
	if err != nil {
		return nil, err
	}
	if err := checkSigned(ctx, base+tag+"/"+asset, list); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(list, &m); err != nil {
		return nil, err
	}
	rel := &Release{Version: m.Version, Removed: m.Removed, owner: map[string]string{}}
	for _, f := range m.Removed {
		if _, err := cleanPath(root+f.Path, 0); err != nil {
			return nil, err
		}
		rel.owner[f.Path] = ""
	}
	for _, kind := range []string{"core", "apod"} {
		for _, p := range m.Sets[kind] {
			if !safeName.MatchString(p.Name) || !hexSHA.MatchString(p.SHA256) || p.Bytes <= 0 ||
				p.Release != "" && !safeTag.MatchString(p.Release) {
				return nil, fmt.Errorf("the parts list of %s is not valid", tag)
			}
			p.Kind, p.URL = kind, base+orDefault(p.Release, tag)+"/"+p.Name
			for _, f := range p.Paths {
				rel.owner[f] = p.Name
			}
			rel.Parts = append(rel.Parts, p)
		}
	}
	if rel.Version == "" || rel.Bytes("core") == 0 {
		return nil, fmt.Errorf("the parts list of %s is not valid", tag)
	}
	if err := rel.setChoices(m.Choices, s.Web != ""); err != nil {
		return nil, err
	}
	return rel, nil
}

func getJSON(ctx context.Context, url string, v any) error {
	b, err := getBytes(ctx, url, 32<<20)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

func getBytes(ctx context.Context, url string, most int64) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("the server answered %s", resp.Status)
	}
	return io.ReadAll(io.LimitReader(resp.Body, most))
}
