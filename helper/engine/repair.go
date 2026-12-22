package engine

import (
	"bufio"
	"compress/flate"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"os"
	"path/filepath"
	"sort"
	"time"
)

// compare finds out what a part still needs in a folder that already has files:
//
//	missing or empty files       are always restored
//	files that are right         are left alone
//	files with other content     are kept and reported, because they may be newer (satellite data,
//	                             edited settings); they are replaced only with Options.Replace, or
//	                             when the folder is being updated from an older release
//
// The quick check compares sizes. Options.Deep also reads every file and compares its checksum.
func (e *Engine) compare(ctx context.Context, t *task) error {
	var index []Entry
	r, fromRecord := e.recorded(t)
	if fromRecord {
		index = r.Files
	} else if list, err := e.indexOf(ctx, t); err != nil {
		return err
	} else {
		index = list
	}
	old := map[string]Entry{} // what the previous release put here
	e.mu.Lock()
	upgrade := e.rec.Version != "" && e.rec.Version != e.rel.Version
	if upgrade {
		for _, p := range e.rec.Parts {
			for _, f := range p.Files {
				old[f.Path] = f
			}
		}
	}
	replaceOther, deep := e.opt.Replace || upgrade, e.opt.Deep
	e.mu.Unlock()

	var need []Entry
	var other []string
	missing := 0
	for i, f := range index {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		path := filepath.Join(e.dir, filepath.FromSlash(f.Path))
		st, err := os.Stat(path)
		switch {
		case err != nil || st.Size() == 0 && f.Size > 0:
			missing++
			need = append(need, f)
		case f.Path == "MANIFEST.json" && !upgrade: // the Studio's own updater edits it
		case upgrade && old[f.Path].Path != "" && old[f.Path].CRC != f.CRC:
			need = append(need, f)
		default:
			same := st.Size() == f.Size
			if same && deep {
				crc, err := e.checksum(ctx, t, path, float64(i)/float64(len(index)))
				if err != nil {
					return err
				}
				same = crc == f.CRC
			}
			if same || e.manifest.vouches(path, f.Path, st.Size()) {
				break
			}
			if replaceOther {
				need = append(need, f)
			} else {
				other = append(other, f.Path)
			}
		}
	}

	if fromRecord && len(need) > 0 { // the record has no zip positions; ask GitHub for them
		list, err := e.indexOf(ctx, t)
		if err != nil {
			return err
		}
		wanted := map[string]bool{}
		for _, f := range need {
			wanted[f.Path] = true
		}
		index, need = list, nil
		for _, f := range list {
			if wanted[f.Path] {
				need = append(need, f)
			}
		}
	}

	e.mu.Lock()
	defer e.mu.Unlock()
	t.need, t.missing, t.other, t.index = need, missing, other, index
	if len(need) == 0 {
		return e.remember(t)
	}
	// Fetch single files out of the zip when that is clearly less work than the whole zip.
	var single int64
	for _, f := range need {
		if f.packed == 0 && f.Size > 0 { // listed from a zip on this PC, so that zip is used
			single = -1
			break
		}
		single += f.packed + 1024
	}
	left := t.Bytes - partialSize(e.dir, t.Part)
	if t.own != "" {
		left = 0
	}
	if single >= 0 && float64(single) < 0.6*float64(left) {
		t.single, t.size, t.done = true, single, 0
	}
	return nil
}

func (e *Engine) recorded(t *task) (PartEntry, bool) {
	e.mu.Lock()
	defer e.mu.Unlock()
	r, ok := e.rec.Parts[t.SHA256]
	if !ok {
		return r, false
	}
	// The record is enough to see that all is well; restoring needs the positions from GitHub.
	for _, f := range r.Files {
		if st, err := os.Stat(filepath.Join(e.dir, filepath.FromSlash(f.Path))); err != nil || st.Size() != f.Size {
			return r, false
		}
	}
	return r, true
}

// indexOf prefers a zip that is already on this PC over asking GitHub.
func (e *Engine) indexOf(ctx context.Context, t *task) ([]Entry, error) {
	if st, err := os.Stat(e.zipPath(t)); t.own == "" && err == nil && st.Size() == t.Bytes {
		if list, err := readIndex(e.zipPath(t)); err == nil {
			return list, nil
		}
	}
	return fetchIndex(ctx, t.Part)
}

func (e *Engine) checksum(ctx context.Context, t *task, path string, progress float64) (uint32, error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, err
	}
	defer f.Close()
	e.set(t, func() { t.progress = progress })
	h := crc32.NewIEEE()
	buf := make([]byte, 1<<20)
	for {
		if ctx.Err() != nil {
			return 0, ctx.Err()
		}
		n, err := f.Read(buf)
		h.Write(buf[:n])
		if err == io.EOF {
			return h.Sum32(), nil
		}
		if err != nil {
			return 0, err
		}
	}
}

// remember writes a finished part to the record. Call it with mu held.
func (e *Engine) remember(t *task) error {
	e.rec.Parts[t.SHA256] = PartEntry{Name: t.Name, Kind: t.Kind, Installed: time.Now().UTC().Truncate(time.Second), Files: t.index}
	return e.rec.save(e.dir)
}

// manifest is the Studio's MANIFEST.json. Its updater records the size and SHA-256 of every file
// it brings in, so a file that differs from the release but matches the manifest is a newer one.
type manifest map[string]struct {
	Bytes  int64  `json:"bytes"`
	SHA256 string `json:"sha256"`
}

func loadManifest(dir string) manifest {
	var m struct {
		Files json.RawMessage `json:"files"`
	}
	b, err := os.ReadFile(filepath.Join(dir, "MANIFEST.json"))
	if err != nil || json.Unmarshal(b, &m) != nil {
		return nil
	}
	var out manifest
	_ = json.Unmarshal(m.Files, &out)
	return out
}

func (m manifest) vouches(path, rel string, size int64) bool {
	want, ok := m[rel]
	if !ok || want.Bytes != size {
		return false
	}
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	h := sha256.New()
	_, err = io.Copy(h, f)
	return err == nil && hex.EncodeToString(h.Sum(nil)) == want.SHA256
}

// fetchSingles restores individual files straight from the zip on GitHub. Neighbouring files share
// one request. Every file is checked against its size and CRC-32 before it is put in place.
func (e *Engine) fetchSingles(ctx context.Context, t *task) error {
	stage := work(e.dir, "stage", t.Name+"-files")
	if err := os.MkdirAll(stage, 0o755); err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	todo := append([]Entry(nil), t.need...)
	sort.Slice(todo, func(i, j int) bool { return todo[i].offset < todo[j].offset })
	var before int64
	for tries := 0; len(todo) > 0; {
		n, err := e.fetchRun(ctx, t, todo, stage, before)
		if n > 0 {
			tries = 0
		}
		for _, f := range todo[:n] {
			before += f.packed + 1024
		}
		todo = todo[n:]
		e.set(t, func() { t.done = before })
		if err == nil {
			continue
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		var p permanent
		if errors.As(err, &p) {
			return p.error
		}
		if tries++; tries >= maxTries {
			return fmt.Errorf("the connection kept failing: %w", err)
		}
		e.set(t, func() { t.note = "Connection lost, trying again" })
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(min(time.Second<<tries, 30*time.Second)):
		}
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.remember(t)
}

// fetchRun restores the first run of nearby files with one request and says how many it finished.
func (e *Engine) fetchRun(ctx context.Context, t *task, todo []Entry, stage string, before int64) (int, error) {
	const header, slack, gap = 30, 128 << 10, 512 << 10 // slack covers the local header's name and extra field
	end := func(f Entry) int64 { return min(f.offset+header+slack+f.packed, t.Bytes) }
	last := 0
	for last+1 < len(todo) && todo[last+1].offset-end(todo[last]) < gap {
		last++
	}
	from := todo[0].offset
	body, err := openRange(ctx, t.Part, from, end(todo[last])-from)
	if err != nil {
		return 0, err
	}
	defer body.Close()
	e.set(t, func() { t.note = "" })
	at := from
	in := bufio.NewReaderSize(readerFunc(func(b []byte) (int, error) { return body.Read(b) }), 1<<20)
	skip := func(n int64) error { k, err := io.CopyN(io.Discard, in, n); at += k; return err }
	for i, f := range todo[:last+1] {
		if err := skip(f.offset - at); err != nil {
			return i, err
		}
		var h [header]byte
		if _, err := io.ReadFull(in, h[:]); err != nil {
			return i, err
		}
		at += header
		if string(h[:4]) != "PK\x03\x04" {
			return i, permanent{errors.New("the zip on GitHub does not match its file list")}
		}
		if err := skip(int64(binary.LittleEndian.Uint16(h[26:])) + int64(binary.LittleEndian.Uint16(h[28:]))); err != nil {
			return i, err
		}
		packed := &io.LimitedReader{R: in, N: f.packed}
		var data io.Reader = packed
		switch f.method {
		case 0:
		case 8:
			data = flate.NewReader(packed)
		default:
			return i, permanent{fmt.Errorf("%s uses an unknown compression", f.Path)}
		}
		counted := readerFunc(func(b []byte) (int, error) {
			n, err := data.Read(b)
			e.set(t, func() { t.done = min(t.size, before+f.packed-packed.N) })
			return n, err
		})
		tmp := filepath.Join(stage, "file")
		if err := writeChecked(tmp, counted, f); err != nil {
			return i, err
		}
		if _, err := io.Copy(io.Discard, packed); err != nil {
			return i, err
		}
		at += f.packed
		before += f.packed + 1024
		if err := e.place(tmp, f.Path); err != nil {
			return i, permanent{err}
		}
		e.set(t, func() { t.restored++ })
	}
	return last + 1, nil
}

func writeChecked(path string, r io.Reader, f Entry) error {
	out, err := os.Create(path)
	if err != nil {
		return permanent{err}
	}
	h := crc32.NewIEEE()
	sink := &diskWriter{f: out}
	n, err := io.Copy(io.MultiWriter(sink, h), io.LimitReader(r, f.Size+1))
	cerr := out.Close()
	if sink.err != nil {
		return permanent{sink.err}
	}
	if err != nil {
		return err
	}
	if cerr != nil {
		return permanent{cerr}
	}
	if n != f.Size || h.Sum32() != f.CRC {
		return fmt.Errorf("%s arrived damaged", f.Path)
	}
	return nil
}

// diskWriter keeps disk errors apart from network errors, since only the latter are worth a retry.
type diskWriter struct {
	f   *os.File
	err error
}

func (d *diskWriter) Write(b []byte) (int, error) {
	n, err := d.f.Write(b)
	if err != nil {
		if d.err = err; isDiskFull(err) {
			d.err = errFull
		}
	}
	return n, err
}

// place moves a finished file to its spot in the program folder.
func (e *Engine) place(from, rel string) error {
	to := filepath.Join(e.dir, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	if err := replace(from, to); err != nil {
		return fmt.Errorf("%s is in use. Close Antariksha Studio, then try again. (%w)", rel, err)
	}
	return nil
}
