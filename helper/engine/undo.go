package engine

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
)

const changesFile = "changes.jsonl"

// Change is one file a job changes, as Plan lists it and changes.jsonl records it.
type Change struct {
	Path string `json:"path"`
	// add: new in this release; replace: brought up to date; remove: no longer in this release;
	// restore: was missing or empty in a Studio that should have it.
	Action string `json:"action"`
	Bytes  int64  `json:"bytes,omitempty"`
	Backup bool   `json:"backup,omitempty"` // an earlier file was moved to the undo folder
}

var changesMu sync.Mutex

func (e *Engine) action(t *task, rel string) string {
	st, err := os.Stat(filepath.Join(e.dir, filepath.FromSlash(rel)))
	switch {
	case err == nil && st.Size() > 0:
		return "replace"
	case e.changing && len(t.Paths) > 0:
		return "add"
	}
	return "restore"
}

// stash moves the current file, if there is one, to the undo folder. The change is written down
// first: a listed file without a copy in the undo folder was not touched yet.
func (e *Engine) stash(rel, action string) error {
	from, to := filepath.Join(e.dir, filepath.FromSlash(rel)), filepath.Join(e.opt.Undo, filepath.FromSlash(rel))
	_, err := os.Lstat(from)
	c := Change{Path: rel, Action: action, Backup: err == nil}
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	if err := c.log(filepath.Join(e.opt.Undo, changesFile)); err != nil {
		return err
	}
	if !c.Backup {
		return nil
	}
	return replace(from, to)
}

func (c Change) log(path string) error {
	changesMu.Lock()
	defer changesMu.Unlock()
	f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	return errors.Join(json.NewEncoder(f).Encode(c), f.Close())
}

// Plan is what a job with Options.Plan found out.
type Plan struct {
	Latest   string   `json:"latest"`
	Version  string   `json:"version"` // installed now; "" when nothing recorded it
	Download int64    `json:"download"`
	Changes  []Change `json:"changes"`
	Other    []string `json:"other"` // files the user changed, which stay as they are (first 100)
	OtherN   int      `json:"otherCount"`
}

func (e *Engine) Plan() Plan {
	s := e.Snapshot()
	e.mu.Lock()
	defer e.mu.Unlock()
	p := Plan{Latest: s.Version, Download: s.Total - s.Done, Changes: []Change{}, Other: s.Other, OtherN: s.OtherN}
	if p.Version = e.rec.Version; p.Version == "" {
		_, p.Version = loadManifest(e.dir)
	}
	for _, t := range e.tasks {
		for _, f := range t.need {
			p.Changes = append(p.Changes, Change{Path: f.Path, Action: e.action(t, f.Path), Bytes: f.Size})
		}
	}
	for _, f := range e.retired() {
		p.Changes = append(p.Changes, Change{Path: f.Path, Action: "remove"})
	}
	return p
}
