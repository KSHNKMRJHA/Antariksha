//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"os/signal"
)

// Only Windows gets this program. This stands in for the window, so that starting and stopping the engine can be tested here.

func findPython() []string                            { return []string{"python3"} }
func hidden(program string, args ...string) *exec.Cmd { return exec.Command(program, args...) }
func alreadyOpen(string) bool                         { return false }
func openPath(string)                                 {}
func ask(string) bool                                 { return false }
func fatal(text string)                               { fmt.Fprintln(os.Stderr, text); os.Exit(1) }

var over = make(chan error, 1)

func engineEnded(_ *studio, err error) {
	select {
	case over <- err:
	default:
	}
}

func show(s *studio, _ string, _ bool) {
	at, err := s.start(func(t string) { fmt.Println("say:", t) })
	if err != nil {
		fatal(err.Error())
	}
	fmt.Println("open:", at)
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt)
	select {
	case <-stop:
		s.stop()
		fmt.Println("closed")
	case err := <-over:
		fmt.Println("engine ended:", err)
	}
}
