//go:build !windows

// The helper is a Windows program. These stand-ins let the engine and the page be developed and
// tested on Linux and macOS, with the system's own 7-Zip.
package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

const studioLauncher = "launch_antariksha_studio.sh"

func sevenZipPath() (string, error) {
	for _, n := range []string{"7zz", "7z", "7za"} {
		if p, err := exec.LookPath(n); err == nil {
			return p, nil
		}
	}
	return "", errors.New("install 7-Zip first")
}

func fatal(msg string) {
	fmt.Fprintln(os.Stderr, msg)
	os.Exit(1)
}

func attachConsole()                        {}
func showWebView(string, func(func())) bool { return false }
func keepAwake() func()                     { return func() {} }
func openPath(p string) error               { return exec.Command("xdg-open", p).Start() }
func pickFolder(string) (string, error)     { return "", errors.New("type the path instead") }
func makeShortcut(string) error             { return errors.New("only available on Windows") }

func defaultDir() string {
	h, _ := os.UserHomeDir()
	return filepath.Join(h, "Antariksha")
}

func findPython() string {
	out, err := exec.Command("python3", "-c", "import sys; print('%d.%d.%d' % sys.version_info[:3])").Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}
