package engine

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

const (
	stallAfter = 45 * time.Second
	maxTries   = 8 // attempts in a row that bring no new data
)

var client = &http.Client{Transport: &http.Transport{
	Proxy:                 http.ProxyFromEnvironment,
	DialContext:           (&net.Dialer{Timeout: 20 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
	TLSHandshakeTimeout:   20 * time.Second,
	ResponseHeaderTimeout: 45 * time.Second,
	MaxIdleConnsPerHost:   MaxDownloads,
	ReadBufferSize:        256 << 10,
}}

var (
	errDamaged = errors.New("the download did not match its SHA-256 checksum twice in a row")
	errGone    = errors.New("this file is no longer on GitHub")
	errFull    = errors.New("the drive is full")
)

// permanent marks errors that a retry cannot fix.
type permanent struct{ error }

// download leaves a complete, SHA-256 verified zip in the zips folder.
func (e *Engine) download(ctx context.Context, t *task) error {
	if t.single {
		return e.fetchSingles(ctx, t)
	}
	if t.own != "" { // a zip the user already had: check it, and use it where it is
		if e.verifyOwn(ctx, t) {
			return nil
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		e.set(t, func() { t.own, t.done, t.phase = "", 0, Downloading })
	}
	final := e.zipPath(t)
	part := final + ".part"
	if err := os.MkdirAll(filepath.Dir(final), 0o755); err != nil {
		return err
	}
	if _, err := os.Stat(final); err == nil { // finished by an earlier run: check it again
		if err := os.Rename(final, part); err != nil {
			return err
		}
	}
	for round := 0; ; round++ {
		sum, err := e.fetch(ctx, t, part)
		if err != nil {
			return err
		}
		if sum == t.SHA256 {
			return os.Rename(part, final)
		}
		if err := os.Remove(part); err != nil {
			return err
		}
		e.set(t, func() { t.done, t.note = 0, "Damaged download, fetching it again" })
		if round == 1 {
			return errDamaged
		}
	}
}

func (e *Engine) verifyOwn(ctx context.Context, t *task) bool {
	f, err := os.Open(t.own)
	if err != nil {
		return false
	}
	defer f.Close()
	h := sha256.New()
	n, err := e.rehash(ctx, t, f, h)
	return err == nil && n == t.Bytes && hex.EncodeToString(h.Sum(nil)) == t.SHA256
}

// fetch completes the .part file, resuming where it stopped, and returns its SHA-256.
func (e *Engine) fetch(ctx context.Context, t *task, part string) (string, error) {
	f, err := os.OpenFile(part, os.O_RDWR|os.O_CREATE, 0o644)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	have, err := e.rehash(ctx, t, f, h)
	if err != nil {
		return "", err
	}
	tries := 0
	for have < t.Bytes {
		n, err := e.stream(ctx, t, f, h, have)
		have += n
		if n > 0 {
			tries = 0
		}
		if err == nil {
			continue
		}
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		var p permanent
		if errors.As(err, &p) {
			return "", p.error
		}
		if errors.Is(err, errRestart) {
			if err := f.Truncate(0); err != nil {
				return "", err
			}
			if _, err := f.Seek(0, io.SeekStart); err != nil {
				return "", err
			}
			h.Reset()
			have = 0
			e.set(t, func() { t.done = 0 })
		}
		if tries++; tries >= maxTries {
			return "", fmt.Errorf("the connection kept failing: %w", err)
		}
		wait := min(time.Second<<tries, 30*time.Second)
		e.set(t, func() { t.note = "Connection lost, trying again" })
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(wait):
		}
	}
	if err := f.Sync(); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (e *Engine) rehash(ctx context.Context, t *task, f *os.File, h hash.Hash) (int64, error) {
	st, err := f.Stat()
	if err != nil {
		return 0, err
	}
	if st.Size() > t.Bytes {
		return 0, f.Truncate(0)
	}
	if st.Size() == 0 {
		return 0, nil
	}
	e.set(t, func() { t.phase, t.done = Checking, st.Size() })
	buf, n := make([]byte, 4<<20), int64(0)
	for {
		if ctx.Err() != nil {
			return 0, ctx.Err()
		}
		k, err := f.Read(buf)
		h.Write(buf[:k])
		n += int64(k)
		e.set(t, func() { t.progress = float64(n) / float64(st.Size()) })
		if err == io.EOF {
			break
		}
		if err != nil {
			return 0, err
		}
	}
	e.set(t, func() { t.phase, t.done, t.progress = Downloading, n, 0 })
	return n, nil
}

var errRestart = errors.New("the server could not resume this file")

// stream makes one request and appends its body. It returns the number of bytes written.
func (e *Engine) stream(ctx context.Context, t *task, f *os.File, h hash.Hash, have int64) (int64, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", t.URL, nil)
	if err != nil {
		return 0, permanent{err}
	}
	req.Header.Set("User-Agent", userAgent)
	if have > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", have))
	}
	resp, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusPartialContent && have > 0:
		if !strings.HasPrefix(resp.Header.Get("Content-Range"), fmt.Sprintf("bytes %d-", have)) {
			return 0, errRestart
		}
	case resp.StatusCode == http.StatusOK && have == 0:
	case resp.StatusCode == http.StatusOK, resp.StatusCode == http.StatusRequestedRangeNotSatisfiable:
		return 0, errRestart
	case resp.StatusCode == http.StatusNotFound, resp.StatusCode == http.StatusGone:
		return 0, permanent{errGone}
	default:
		return 0, fmt.Errorf("the server answered %s", resp.Status)
	}
	e.set(t, func() { t.note = "" })
	stall := time.AfterFunc(stallAfter, cancel)
	defer stall.Stop()
	body := io.LimitReader(resp.Body, t.Bytes-have)
	buf, n := make([]byte, 1<<20), int64(0)
	for {
		k, rerr := body.Read(buf)
		if k > 0 {
			stall.Reset(stallAfter)
			w, werr := f.Write(buf[:k])
			h.Write(buf[:w])
			n += int64(w)
			e.set(t, func() { t.done = have + n })
			if werr != nil {
				if errors.Is(werr, syscall.ENOSPC) || isDiskFull(werr) {
					werr = errFull
				}
				return n, permanent{werr}
			}
		}
		if rerr == io.EOF {
			if have+n < t.Bytes {
				return n, io.ErrUnexpectedEOF
			}
			return n, nil
		}
		if rerr != nil {
			return n, rerr
		}
	}
}

func (e *Engine) set(_ *task, f func()) {
	e.mu.Lock()
	f()
	e.mu.Unlock()
}
