package engine

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var percent = regexp.MustCompile(`(\d{1,3})%`)

// unpack extracts one zip with 7-Zip into a staging folder on the same drive, checks the result
// against the zip's own list, and only then moves the files into place. An interruption at any
// point leaves the zip untouched and the part not installed, so the next run repeats it.
func (e *Engine) unpack(ctx context.Context, t *task) error {
	zipPath := e.zipPath(t)
	if t.file != nil {
		if t.file.Holds != "" {
			if err := e.sevenZip(ctx, t, zipPath, work(e.dir, "stage", strings.TrimSuffix(t.Name, ".zip"))); err != nil {
				return err
			}
		}
		return e.placeExtra(t)
	}
	list, err := readIndex(zipPath)
	if err != nil {
		return err
	}
	stage := work(e.dir, "stage", strings.TrimSuffix(t.Name, ".zip"))
	if err := os.RemoveAll(stage); err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	if err := e.sevenZip(ctx, t, zipPath, stage); err != nil {
		return err
	}
	for _, f := range list {
		st, err := os.Lstat(filepath.Join(stage, "Antariksha", filepath.FromSlash(f.Path)))
		if err != nil || st.Size() != f.Size {
			return fmt.Errorf("%s was not unpacked correctly", f.Path)
		}
	}
	// In a folder that already had files, compare decided which ones to bring in.
	put := wanted(e.rel.effective(t.Part, list), e.skip)
	if t.index != nil {
		put = t.need
	}
	for i, f := range put {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err := e.place(t, filepath.Join(stage, "Antariksha", filepath.FromSlash(f.Path)), f.Path); err != nil {
			return err
		}
		e.set(t, func() { t.progress, t.restored = 0.95+0.05*float64(i)/float64(len(put)), t.restored+1 })
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	t.index = e.rel.effective(t.Part, list)
	return e.remember(t)
}

// replace moves a file over another. Virus scanners hold new files open for a moment, hence the retries.
func replace(from, to string) (err error) {
	for i := range 6 {
		if err = os.Rename(from, to); err == nil {
			return nil
		}
		if st, serr := os.Stat(to); serr == nil && st.Mode().Perm()&0o200 == 0 {
			_ = os.Chmod(to, 0o644)
		}
		time.Sleep(time.Duration(50<<i) * time.Millisecond)
	}
	return err
}

func (e *Engine) sevenZip(ctx context.Context, t *task, zipPath, stage string) error {
	cmd := exec.CommandContext(ctx, e.SevenZip, "x", "-y", "-bb0", "-bsp1", "-bso0", "-bse2", "-mmt=on", "-o"+stage, "--", zipPath)
	hideWindow(cmd)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("7-Zip could not start. A virus scanner may be blocking it. (%w)", err)
	}
	buf := make([]byte, 4096)
	for {
		n, rerr := out.Read(buf)
		if m := percent.FindAllSubmatch(buf[:n], -1); len(m) > 0 {
			p, _ := strconv.Atoi(string(m[len(m)-1][1]))
			e.set(t, func() { t.progress = max(t.progress, 0.95*float64(p)/100) })
		}
		if rerr != nil {
			break
		}
	}
	err = cmd.Wait()
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil {
		msg := strings.Join(strings.Fields(stderr.String()), " ")
		if len(msg) > 300 {
			msg = msg[:300]
		}
		var ee *exec.ExitError
		if errors.As(err, &ee) && msg != "" {
			return fmt.Errorf("7-Zip reported: %s", msg)
		}
		return fmt.Errorf("7-Zip failed: %w", err)
	}
	return nil
}
