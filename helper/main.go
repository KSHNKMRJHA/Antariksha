// Antariksha Helper: downloads, unpacks and sets up Antariksha Studio.
//
// Without arguments it opens its window. With --check or --install it works without a window and
// prints JSON, which is how another program (such as the Studio's updater) can drive it.
package main

import (
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"time"

	"github.com/KSHNKMRJHA/Antariksha/helper/engine"
)

var version = "1.2.0"

func main() {
	fs := flag.NewFlagSet("AntarikshaHelper", flag.ContinueOnError)
	var (
		check     = fs.Bool("check", false, "print what --dir would need, as JSON, and exit")
		install   = fs.Bool("install", false, "install without a window; prints one JSON snapshot per line")
		plan      = fs.Bool("plan", false, "compare the Studio in --dir with the newest release file by file, print the changes as JSON, and exit")
		undo      = fs.String("undo", "", "with --install: move replaced files to this folder on the same drive and list the changes in its changes.jsonl")
		dir       = fs.String("dir", "", "program folder")
		apod      = fs.Bool("apod", false, "include the APOD gallery")
		noCore    = fs.Bool("no-core", false, "leave the Studio alone and only add the extras")
		skip      = fs.String("skip", "", "choices of the Studio to leave out, such as film-4k,moons-uranus, or none; without it the folder's own record decides")
		with      = fs.String("with", "", "extra choices to add, such as originals")
		downloads = fs.Int("downloads", 3, "files to download at the same time (1-8)")
		unpacks   = fs.Int("unpacks", 2, "zips to unpack at the same time (1-4)")
		zips      = fs.String("zips", engine.ZipsKeep, "auto: delete each zip once its files are in place; keep: keep them")
		replace   = fs.Bool("replace", false, "also replace files the user edited; copies are saved first")
		deep      = fs.Bool("deep", false, "read every existing file instead of comparing sizes")
		browser   = fs.Bool("browser", false, "show the window in the default browser")
		noOpen    = fs.Bool("no-open", false, "only print the address of the window")
		api       = fs.String("api", "", "for tests: address of a stand-in for api.github.com")
		web       = fs.String("web", "", "for tests: address of a stand-in for github.com")
		showVer   = fs.Bool("version", false, "print the version and exit")
	)
	if len(os.Args) > 1 {
		attachConsole()
	}
	if err := fs.Parse(os.Args[1:]); err != nil {
		os.Exit(2)
	}
	src := engine.Source{API: *api, Web: *web}
	opt := engine.Options{Dir: *dir, Core: !*noCore, Apod: *apod, Downloads: *downloads, Unpacks: *unpacks, Zips: *zips, Replace: *replace, Deep: *deep, Undo: *undo, With: split(*with)}.Normalize()
	if *skip != "" {
		if opt.Skip = split(*skip); *skip == "none" {
			opt.Skip = []string{}
		}
	}

	switch {
	case *showVer:
		fmt.Println(version)
	case *check:
		os.Exit(runCheck(src, opt))
	case *plan:
		os.Exit(runPlan(src, opt))
	case *install:
		os.Exit(runInstall(src, opt))
	default:
		sz, err := sevenZipPath()
		if err != nil {
			fatal("7-Zip could not be prepared: " + err.Error())
		}
		runWindow(src, engine.New(sz), *browser, *noOpen)
	}
}

func split(list string) []string {
	return strings.FieldsFunc(list, func(r rune) bool { return r == ',' || r == ' ' })
}

func fail(err error) int {
	_ = json.NewEncoder(os.Stdout).Encode(map[string]string{"error": err.Error()})
	return 2
}

// runCheck exits with 0 when everything asked for is installed, 1 when there is something to fetch.
func runCheck(src engine.Source, o engine.Options) int {
	rel, err := src.Latest(context.Background())
	if err != nil {
		return fail(err)
	}
	f := engine.Inspect(o.Dir, rel, o)
	_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"latest": rel.Version, "folder": f})
	if f.Problem != "" {
		return 2
	}
	if f.Parts > 0 {
		return 1
	}
	return 0
}

// runPlan exits like runCheck, but it looks at every file instead of trusting the record.
func runPlan(src engine.Source, o engine.Options) int {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	rel, err := src.Latest(ctx)
	if err != nil {
		return fail(err)
	}
	e := engine.New("")
	o.Plan = true
	if err := e.Start(rel, o); err != nil {
		return fail(err)
	}
	defer e.Close()
	tick := time.NewTicker(100 * time.Millisecond)
	defer tick.Stop()
	for {
		s := e.Snapshot()
		switch s.State {
		case "failed":
			for _, p := range s.Parts {
				if p.Error != "" {
					return fail(errors.New(p.Error))
				}
			}
			return fail(errors.New("the files could not be compared"))
		case "planned":
			p := e.Plan()
			_ = json.NewEncoder(os.Stdout).Encode(p)
			if len(p.Changes) > 0 {
				return 1
			}
			return 0
		}
		select {
		case <-ctx.Done():
			return 2
		case <-tick.C:
		}
	}
}

func runInstall(src engine.Source, o engine.Options) int {
	if o.Zips == engine.ZipsAsk { // nobody to ask
		o.Zips = engine.ZipsKeep
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	rel, err := src.Latest(ctx)
	if err != nil {
		return fail(err)
	}
	sz, err := sevenZipPath()
	if err != nil {
		return fail(err)
	}
	e := engine.New(sz)
	if err := e.Start(rel, o); err != nil {
		return fail(err)
	}
	defer e.Close()
	defer keepAwake()()
	enc := json.NewEncoder(os.Stdout)
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		s := e.Snapshot()
		if err := enc.Encode(s); err != nil {
			return 2 // the program that started us is gone
		}
		switch s.State {
		case "done":
			return 0
		case "failed":
			return 2
		}
		select {
		case <-ctx.Done():
			return 2
		case <-tick.C:
		}
	}
}

// dataDir holds the helper's own settings and tools, never program files.
func dataDir() (string, error) {
	base, err := os.UserCacheDir() // %LocalAppData%
	if err != nil {
		return "", err
	}
	d := filepath.Join(base, "AntarikshaHelper")
	return d, os.MkdirAll(d, 0o700)
}

// writeTool puts an embedded program on disk, replacing any copy that is not byte-identical.
func writeTool(name string, data []byte) (string, error) {
	d, err := dataDir()
	if err != nil {
		return "", err
	}
	want := sha256.Sum256(data)
	ext := filepath.Ext(name)
	path := filepath.Join(d, strings.TrimSuffix(name, ext)+"-"+hex.EncodeToString(want[:6])+ext)
	if f, err := os.Open(path); err == nil {
		h := sha256.New()
		_, cerr := io.Copy(h, f)
		f.Close()
		if cerr == nil && [32]byte(h.Sum(nil)) == want {
			return path, nil
		}
	}
	return path, os.WriteFile(path, data, 0o755)
}
