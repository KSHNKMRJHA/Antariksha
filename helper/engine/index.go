package engine

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"path/filepath"
	"strings"
	"time"
)

const root = "Antariksha/" // every entry of a release zip is under this folder

// Entry is one file of a part.
type Entry struct {
	Path string `json:"p"` // relative to the program folder, with forward slashes
	Size int64  `json:"s"`
	CRC  uint32 `json:"c"`

	offset, packed int64 // where it sits in the zip
	method         uint16
}

// cleanPath refuses anything that would land outside the program folder or among the user's own files.
func cleanPath(name string, mode fs.FileMode) (string, error) {
	rel, ok := strings.CutPrefix(name, root)
	if !ok || !filepath.IsLocal(filepath.FromSlash(rel)) || strings.ContainsAny(rel, `\:`) || !mode.IsRegular() ||
		strings.HasPrefix(strings.ToLower(rel), "user/") {
		return "", fmt.Errorf("the zip holds an unsafe path: %q", name)
	}
	return rel, nil
}

// readIndex reads the file list of a zip on disk.
func readIndex(zipPath string) ([]Entry, error) {
	z, err := zip.OpenReader(zipPath)
	if err != nil {
		return nil, err
	}
	defer z.Close()
	var out []Entry
	for _, f := range z.File {
		if strings.HasSuffix(f.Name, "/") {
			continue
		}
		rel, err := cleanPath(f.Name, f.Mode())
		if err != nil {
			return nil, err
		}
		out = append(out, Entry{Path: rel, Size: int64(f.UncompressedSize64), CRC: f.CRC32})
	}
	return out, nil
}

// fetchIndex reads the file list of a zip that is still on GitHub. The list is at the end of the
// zip, so this costs a few hundred kilobytes instead of two gigabytes.
func fetchIndex(ctx context.Context, p Part) ([]Entry, error) {
	guess := min(p.Bytes, int64(p.Files)*300+64<<10)
	tail, err := fetchRange(ctx, p, p.Bytes-guess, guess)
	if err != nil {
		return nil, err
	}
	end := bytes.LastIndex(tail, []byte("PK\x05\x06"))
	if end < 0 || end+22 > len(tail) {
		return nil, errors.New("the zip has no file list")
	}
	count := int(binary.LittleEndian.Uint16(tail[end+10:]))
	size, start := int64(binary.LittleEndian.Uint32(tail[end+12:])), int64(binary.LittleEndian.Uint32(tail[end+16:]))
	if count == 0xFFFF || size == 0xFFFFFFFF || start == 0xFFFFFFFF || start+size > p.Bytes {
		return nil, errors.New("the zip's file list has an unknown format") // zip64; parts stay under 2 GiB
	}
	dir := tail
	if have := p.Bytes - guess; start < have {
		if dir, err = fetchRange(ctx, p, start, size); err != nil {
			return nil, err
		}
	} else {
		dir = tail[start-have : start-have+size]
	}
	out := make([]Entry, 0, count)
	for range count {
		if len(dir) < 46 || string(dir[:4]) != "PK\x01\x02" {
			return nil, errors.New("the zip's file list is damaged")
		}
		u16 := func(o int) int { return int(binary.LittleEndian.Uint16(dir[o:])) }
		u32 := func(o int) int64 { return int64(binary.LittleEndian.Uint32(dir[o:])) }
		n, next := u16(28), 46+u16(28)+u16(30)+u16(32)
		if len(dir) < next {
			return nil, errors.New("the zip's file list is damaged")
		}
		h := zip.FileHeader{Name: string(dir[46 : 46+n]), CreatorVersion: uint16(u16(4)), ExternalAttrs: uint32(u32(38))}
		if !strings.HasSuffix(h.Name, "/") {
			rel, err := cleanPath(h.Name, h.Mode())
			if err != nil {
				return nil, err
			}
			e := Entry{Path: rel, Size: u32(24), CRC: uint32(u32(16)), offset: u32(42), packed: u32(20), method: uint16(u16(10))}
			if e.Size == 0xFFFFFFFF || e.packed == 0xFFFFFFFF || e.offset+e.packed > p.Bytes {
				return nil, errors.New("the zip's file list has an unknown format")
			}
			out = append(out, e)
		}
		dir = dir[next:]
	}
	return out, nil
}

// fetchRange downloads a small piece of a part into memory, retrying a few times.
func fetchRange(ctx context.Context, p Part, from, n int64) ([]byte, error) {
	var last error
	for try := range 4 {
		if try > 0 {
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-time.After(time.Second << try):
			}
		}
		buf := make([]byte, n)
		body, err := openRange(ctx, p, from, n)
		if err == nil {
			_, err = io.ReadFull(body, buf)
			body.Close()
		}
		if err == nil {
			return buf, nil
		}
		var perm permanent
		if errors.As(err, &perm) {
			return nil, perm.error
		}
		last = err
	}
	return nil, last
}

type rangeBody struct {
	io.Reader
	stop func()
}

func (b rangeBody) Close() error { b.stop(); return nil }

// openRange streams bytes from..from+n of a part. A stalled connection ends with an error.
func openRange(ctx context.Context, p Part, from, n int64) (io.ReadCloser, error) {
	ctx, cancel := context.WithCancel(ctx)
	req, err := http.NewRequestWithContext(ctx, "GET", p.URL, nil)
	if err != nil {
		cancel()
		return nil, permanent{err}
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", from, from+n-1))
	resp, err := client.Do(req)
	if err != nil {
		cancel()
		return nil, err
	}
	fail := func(err error) (io.ReadCloser, error) { resp.Body.Close(); cancel(); return nil, err }
	switch resp.StatusCode {
	case http.StatusPartialContent:
		if !strings.HasPrefix(resp.Header.Get("Content-Range"), fmt.Sprintf("bytes %d-", from)) {
			return fail(errors.New("the server sent the wrong piece of the file"))
		}
	case http.StatusNotFound, http.StatusGone:
		return fail(permanent{errGone})
	default:
		return fail(fmt.Errorf("the server answered %s", resp.Status))
	}
	stall := time.AfterFunc(stallAfter, cancel)
	r := readerFunc(func(b []byte) (int, error) {
		k, err := resp.Body.Read(b)
		stall.Reset(stallAfter)
		return k, err
	})
	return rangeBody{r, func() { stall.Stop(); resp.Body.Close(); cancel() }}, nil
}

type readerFunc func([]byte) (int, error)

func (f readerFunc) Read(b []byte) (int, error) { return f(b) }
