package engine

import (
	"bufio"
	"bytes"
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
	"strconv"
	"strings"
	"time"
)

// compare finds out what a part still needs in a folder that already has files:
//
//	missing or empty files                       are restored
//	files that are right                         are left alone
//	files as an older release shipped them       are updated
//	newer data from the Studio's own updater     is left alone (MANIFEST.json lists it)
//	files the user edited                        are kept and reported; only Options.Replace
//	                                             replaces them, after saving a copy
//
// The quick check compares sizes, and reads a file only when an older version had the same size.
// Options.Deep reads every file.
func (e *Engine) compare(ctx context.Context, t *task) error {
	if t.file != nil {
		return e.compareExtra(ctx, t)
	}
	var index []Entry
	r, fromRecord := e.recorded(t)
	if fromRecord {
		index = e.rel.effective(t.Part, r.Files)
	} else if list, err := e.indexOf(ctx, t); err != nil {
		return err
	} else {
		index = e.rel.effective(t.Part, list)
	}
	e.mu.Lock()
	update := e.updated != "" || len(t.Paths) > 0
	old := map[string][]Entry{}
	for _, f := range t.Old {
		old[f.Path] = append(old[f.Path], f)
	}
	if e.updated != "" {
		for sum, p := range e.rec.Parts {
			if sum == t.SHA256 {
				continue
			}
			for _, f := range p.Files {
				old[f.Path] = append(old[f.Path], f)
			}
		}
	}
	replaceEdited, deep := e.opt.Replace, e.opt.Deep
	e.mu.Unlock()

	var need []Entry
	var other []string
	backup, missing := map[string]bool{}, 0
	for i, f := range wanted(index, e.skip) {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		path := filepath.Join(e.dir, filepath.FromSlash(f.Path))
		st, err := os.Stat(path)
		if err != nil && e.superseded(f.Path) {
			continue
		}
		if err != nil || st.Size() == 0 && f.Size > 0 {
			missing++
			need = append(need, f)
			continue
		}
		if f.Path == "MANIFEST.json" { // shared with the Studio's updater; patchManifest keeps it current
			continue
		}
		read := deep && st.Size() == f.Size
		for _, o := range old[f.Path] {
			read = read || o.Size == st.Size() && o.CRC != f.CRC
		}
		var crc uint32
		if read {
			if crc, err = e.checksum(ctx, t, path, float64(i)/float64(len(index))); err != nil {
				return err
			}
		}
		if st.Size() == f.Size && (!read || crc == f.CRC) {
			continue
		}
		shipped := false
		for _, o := range old[f.Path] {
			shipped = shipped || read && o.Size == st.Size() && o.CRC == crc
		}
		listed, newer := e.manifest.vouches(path, f.Path, st.Size())
		switch {
		case shipped || listed && !newer && update:
			need = append(need, f)
		case listed || ownedByUpdater(f.Path):
		case replaceEdited:
			need = append(need, f)
			backup[f.Path] = true
		default:
			other = append(other, f.Path)
		}
	}
	if fromRecord && len(need) > 0 { // the record has no zip positions; ask GitHub for them
		list, err := e.indexOf(ctx, t)
		if err != nil {
			return err
		}
		lacks := map[string]bool{}
		for _, f := range need {
			lacks[f.Path] = true
		}
		index, need = e.rel.effective(t.Part, list), nil
		for _, f := range index {
			if lacks[f.Path] {
				need = append(need, f)
			}
		}
	}

	e.mu.Lock()
	defer e.mu.Unlock()
	t.left = len(index) > 0 && len(wanted(index, e.skip)) == 0
	t.need, t.missing, t.other, t.index, t.backup = need, missing, other, index, backup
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
	limit := 0.6
	if len(e.skip) > 0 {
		limit = wholeZip
	}
	if single >= 0 && float64(single) < limit*float64(left) {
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
	for _, f := range wanted(e.rel.effective(t.Part, r.Files), e.skip) {
		if st, err := os.Stat(filepath.Join(e.dir, filepath.FromSlash(f.Path))); err != nil || st.Size() != f.Size {
			return r, false
		}
	}
	return r, true
}

// wholeZip is the share of a zip above which the whole zip is fetched although some of it was left out.
const wholeZip = 0.9

func (e *Engine) compareExtra(ctx context.Context, t *task) error {
	ok := t.file.present(e.dir)
	if ok && e.opt.Deep && t.file.Holds == "" {
		sum, err := sha256File(ctx, filepath.Join(e.dir, filepath.FromSlash(t.file.Path)))
		if err != nil {
			return err
		}
		ok = sum == t.SHA256
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	t.index, t.need = []Entry{}, nil
	if !ok {
		t.need = []Entry{{Path: t.file.Path, Size: t.Bytes}}
	}
	return nil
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
	e.set(t, func() { t.progress = progress })
	return fileCRC(ctx, path)
}

func fileCRC(ctx context.Context, path string) (uint32, error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, err
	}
	defer f.Close()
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
	Source string `json:"source"` // set by the Studio's updater
}

// loadManifest also returns the release that last updated the manifest, "" for one that never was.
func loadManifest(dir string) (manifest, string) {
	var m struct {
		Release string          `json:"release"`
		Files   json.RawMessage `json:"files"`
	}
	b, err := os.ReadFile(filepath.Join(dir, "MANIFEST.json"))
	if err != nil || json.Unmarshal(b, &m) != nil {
		return nil, ""
	}
	var out manifest
	_ = json.Unmarshal(m.Files, &out)
	return out, m.Release
}

// superseded says whether a missing file belongs to a data set that the Studio's updater replaced
// with a newer version. It keeps sets in <set>/<version>/ and takes the old version's files out of
// the manifest; bringing them back would load both versions at once.
func (e *Engine) superseded(rel string) bool {
	if _, listed := e.manifest[rel]; listed || e.manifest == nil {
		return false
	}
	dirs := strings.Split(rel, "/")
	for i, name := range dirs[:len(dirs)-1] {
		have, err := strconv.Atoi(name)
		if err != nil || i == 0 {
			continue
		}
		list, _ := os.ReadDir(filepath.Join(e.dir, filepath.Join(dirs[:i]...)))
		for _, d := range list {
			if v, err := strconv.Atoi(d.Name()); err == nil && v > have && d.IsDir() {
				return true
			}
		}
	}
	return false
}

// ownedByUpdater lists the files the Studio's updater rewrites as it brings in data. They differ
// from the release in a healthy Studio, so they are neither the user's edits nor in need of repair.
func ownedByUpdater(rel string) bool {
	return strings.HasPrefix(rel, "missions/") && strings.HasSuffix(rel, "/MANIFEST.json") ||
		rel == "media/apod/index.json" || strings.HasPrefix(rel, "media/apod/text/") || strings.HasPrefix(rel, "tools/_apod/")
}

// vouches says whether the manifest lists the file exactly as it is on disk, and whether the
// Studio's updater put it there after the release.
func (m manifest) vouches(path, rel string, size int64) (listed, newer bool) {
	want, ok := m[rel]
	if !ok || want.Bytes != size {
		return false, false
	}
	sum, err := sha256File(context.Background(), path)
	listed = err == nil && sum == want.SHA256
	return listed, listed && want.Source != ""
}

func sha256File(ctx context.Context, path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	_, err = io.Copy(h, readerFunc(func(b []byte) (int, error) {
		if ctx.Err() != nil {
			return 0, ctx.Err()
		}
		return f.Read(b)
	}))
	return hex.EncodeToString(h.Sum(nil)), err
}

// patchManifest records the files an update brought in, the way the Studio's updater does, and
// leaves every other entry as it is. Call it with mu held.
func (e *Engine) patchManifest() error {
	var paths []string
	for _, t := range e.tasks {
		if t.restored == 0 || t.file != nil || e.updated == "" && len(t.Paths) == 0 {
			continue
		}
		list := t.need
		if list == nil {
			list = t.index // a first installation
		}
		for _, f := range wanted(list, e.skip) {
			if f.Path != "MANIFEST.json" {
				paths = append(paths, f.Path)
			}
		}
	}
	if len(paths) == 0 && len(e.rel.Removed) == 0 {
		return nil
	}
	file := filepath.Join(e.dir, "MANIFEST.json")
	b, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	var m map[string]any
	d := json.NewDecoder(bytes.NewReader(b))
	d.UseNumber()
	if err := d.Decode(&m); err != nil {
		return err
	}
	files, ok := m["files"].(map[string]any)
	if !ok {
		return errors.New("MANIFEST.json has no file list")
	}
	for _, p := range paths {
		path := filepath.Join(e.dir, filepath.FromSlash(p))
		st, err := os.Stat(path)
		if err != nil {
			return err
		}
		sum, err := sha256File(context.Background(), path)
		if err != nil {
			return err
		}
		files[p] = map[string]any{"bytes": st.Size(), "sha256": sum}
	}
	for _, f := range e.rel.Removed {
		if _, err := os.Stat(filepath.Join(e.dir, filepath.FromSlash(f.Path))); err != nil {
			delete(files, f.Path)
		}
	}
	m["release"] = e.rel.Version
	var out bytes.Buffer
	enc := json.NewEncoder(&out)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", " ")
	if err := enc.Encode(m); err != nil {
		return err
	}
	tmp := work(e.dir, "manifest.tmp")
	if err := os.WriteFile(tmp, out.Bytes(), 0o644); err != nil {
		return err
	}
	return replace(tmp, file)
}

// retire takes away files that the release no longer has, if they are still as they were shipped.
func (e *Engine) retire() {
	for _, f := range e.retired() {
		if e.opt.Undo != "" && e.stash(f.Path, "remove") != nil {
			continue
		}
		_ = os.Remove(filepath.Join(e.dir, filepath.FromSlash(f.Path)))
	}
}

func (e *Engine) retired() (out []Entry) {
	for _, f := range e.rel.Removed {
		path := filepath.Join(e.dir, filepath.FromSlash(f.Path))
		st, err := os.Lstat(path)
		if err != nil || !st.Mode().IsRegular() || st.Size() != f.Size {
			continue
		}
		if crc, err := fileCRC(context.Background(), path); err == nil && crc == f.CRC {
			out = append(out, f)
		}
	}
	return out
}

func (e *Engine) backupDir() string { return work(e.dir, "backup", e.rel.Version) }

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
		var n int
		var err error
		if todo[0].packed >= bigFile {
			if err = e.fetchBig(ctx, t, todo[0], stage, before); err == nil {
				n = 1
			}
		} else {
			n, err = e.fetchRun(ctx, t, todo, stage, before)
		}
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

// bigFile is where a file is worth continuing after a lost connection or a restart.
const bigFile = 64 << 20

// fetchBig restores one large file. Its packed bytes are kept on disk, so it goes on where it stopped.
func (e *Engine) fetchBig(ctx context.Context, t *task, f Entry, stage string, before int64) error {
	head, err := fetchRange(ctx, t.Part, f.offset, 30)
	if err != nil {
		return err
	}
	if string(head[:4]) != "PK\x03\x04" {
		return permanent{errors.New("the zip on GitHub does not match its file list")}
	}
	start := f.offset + 30 + int64(binary.LittleEndian.Uint16(head[26:])) + int64(binary.LittleEndian.Uint16(head[28:]))
	part := work(e.dir, "zips", fmt.Sprintf("file-%08x-%d.part", f.CRC, f.packed))
	if err := os.MkdirAll(filepath.Dir(part), 0o755); err != nil {
		return permanent{err}
	}
	out, err := os.OpenFile(part, os.O_RDWR|os.O_CREATE, 0o644)
	if err != nil {
		return permanent{err}
	}
	defer out.Close()
	have, err := out.Seek(0, io.SeekEnd)
	if err != nil {
		return permanent{err}
	}
	if have > f.packed {
		have = 0
		if err := out.Truncate(0); err != nil {
			return permanent{err}
		}
	}
	for tries := 0; have < f.packed; {
		body, err := openRange(ctx, t.Part, start+have, f.packed-have)
		if err == nil {
			e.set(t, func() { t.note = "" })
			sink := &diskWriter{f: out}
			from := have
			_, err = io.Copy(sink, readerFunc(func(b []byte) (int, error) {
				n, err := body.Read(b)
				have += int64(n)
				e.set(t, func() { t.done = min(t.size, before+have) })
				return n, err
			}))
			body.Close()
			if sink.err != nil {
				return permanent{sink.err}
			}
			if have > from {
				tries = 0
			}
			if err == nil && have == f.packed {
				break
			}
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		var p permanent
		if errors.As(err, &p) {
			return p
		}
		if tries++; tries >= maxTries {
			return permanent{fmt.Errorf("the connection kept failing: %w", err)}
		}
		e.set(t, func() { t.note = "Connection lost, trying again" })
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(min(time.Second<<tries, 30*time.Second)):
		}
	}
	if _, err := out.Seek(0, io.SeekStart); err != nil {
		return permanent{err}
	}
	var data io.Reader = bufio.NewReaderSize(out, 1<<20)
	switch f.method {
	case 0:
	case 8:
		data = flate.NewReader(data)
	default:
		return permanent{fmt.Errorf("%s uses an unknown compression", f.Path)}
	}
	tmp := filepath.Join(stage, "file")
	err = writeChecked(tmp, data, f)
	out.Close()
	var disk permanent
	if errors.As(err, &disk) {
		return err // the download itself is fine
	}
	if rerr := os.Remove(part); err == nil && rerr != nil {
		return permanent{rerr}
	}
	if err != nil {
		return err
	}
	if err := e.place(t, tmp, f.Path); err != nil {
		return permanent{err}
	}
	e.set(t, func() { t.restored++ })
	return nil
}

// fetchRun restores the first run of nearby files with one request and says how many it finished.
func (e *Engine) fetchRun(ctx context.Context, t *task, todo []Entry, stage string, before int64) (int, error) {
	const header, slack, gap = 30, 128 << 10, 512 << 10 // slack covers the local header's name and extra field
	end := func(f Entry) int64 { return min(f.offset+header+slack+f.packed, t.Bytes) }
	last := 0
	for last+1 < len(todo) && todo[last+1].packed < bigFile && todo[last+1].offset-end(todo[last]) < gap {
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
		if err := e.place(t, tmp, f.Path); err != nil {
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
func (e *Engine) place(t *task, from, rel string) error {
	to := filepath.Join(e.dir, filepath.FromSlash(rel))
	if e.opt.Undo != "" {
		if err := e.stash(rel, e.action(t, rel)); err != nil {
			return fmt.Errorf("%s is in use. Close Antariksha Studio, then try again. (%w)", rel, err)
		}
	} else if t.backup[rel] {
		first := filepath.Join(e.backupDir(), filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(first), 0o755); err != nil {
			return err
		}
		keep := first
		for i := 1; ; i++ { // never overwrite an earlier copy
			if _, err := os.Lstat(keep); err != nil {
				break
			}
			keep = fmt.Sprintf("%s.%d", first, i)
		}
		if err := replace(to, keep); err != nil {
			return fmt.Errorf("%s is in use. Close Antariksha Studio, then try again. (%w)", rel, err)
		}
		e.set(t, func() { e.saved = true; delete(t.backup, rel) })
	}
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	if err := replace(from, to); err != nil {
		return fmt.Errorf("%s is in use. Close Antariksha Studio, then try again. (%w)", rel, err)
	}
	return nil
}
