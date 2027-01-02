package main

import (
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

func TestGitDirectories(t *testing.T) {
	dir := t.TempDir()
	if dirs := absoluteDirs([]string{"", ".", "relative", dir, dir + string(filepath.Separator), dir}); !slices.Equal(dirs, []string{dir}) {
		t.Fatalf("unexpected search order: %q", dirs)
	}
	t.Setenv("PATH", dir)
	t.Setenv("ProgramFiles", dir)
	dirs := gitDirectories()
	if !slices.Contains(dirs, dir) {
		t.Fatal("missing inherited PATH")
	}
	for _, candidate := range map[string][]string{
		"windows": {filepath.Join(dir, "Git", "cmd"), filepath.Join(dir, "Git", "bin")},
		"darwin":  {"/opt/homebrew/bin", "/usr/bin", "/usr/local/bin"},
		"linux":   {"/usr/bin", "/usr/local/bin", "/snap/bin"},
	}[runtime.GOOS] {
		if !slices.Contains(dirs, candidate) {
			t.Fatalf("missing %s in %q", candidate, dirs)
		}
	}
}

func TestGitEnvironment(t *testing.T) {
	root := t.TempDir()
	a := newAPI(root, root)
	bad, good, shadow := t.TempDir(), t.TempDir(), t.TempDir()
	a.gitDirs = []string{bad, good, shadow}
	scan := func() *gitEnvironment {
		t.Helper()
		data, err := a.handle(request{Protocol: protocol, Method: "recent", Params: &params{CheckGit: true}})
		if err != nil {
			t.Fatal(err)
		}
		return data.(object)["git"].(*gitEnvironment)
	}
	if env := scan(); env.Path != "" || env.Version != "" || len(env.Failed) != 0 || !slices.Equal(env.Directories, a.gitDirs) {
		t.Fatalf("unexpected result without Git: %+v", env)
	}
	g := a.repository(root)
	g.run("--version")
	if g.err == nil || !strings.Contains(g.err.Error(), "重新检测") {
		t.Fatalf("unexpected missing Git error: %v", g.err)
	}
	if runtime.GOOS == "windows" {
		return
	} // The remaining fixtures use POSIX shell scripts.
	script := func(dir, body string) string {
		t.Helper()
		path := filepath.Join(dir, "git")
		if err := os.WriteFile(path, []byte("#!/bin/sh\n"+body+"\n"), 0700); err != nil {
			t.Fatal(err)
		}
		return path
	}
	invalidPath := script(bad, "echo 'git version invalid'")
	if env := scan(); env.Path != "" || !slices.Equal(env.Failed, []string{invalidPath}) {
		t.Fatalf("accepted invalid git: %+v", env)
	}
	selected := script(good, `if [ "$1" = "--version" ]; then echo 'git version 9.8.7 (test)'; else echo chosen; fi`)
	marker := filepath.Join(root, "ran")
	t.Setenv("GITDECK_TEST_MARKER", marker)
	fallback := script(shadow, `: > "$GITDECK_TEST_MARKER"
 echo 'git version 1.2.3'`)
	if a.environment(false).Path != "" {
		t.Fatal("expected cached result until rescan")
	}
	env := scan()
	if env.Path != selected || env.Version != "git version 9.8.7 (test)" || !slices.Equal(env.Failed, []string{invalidPath}) || !slices.Equal(env.Other, []string{fallback}) {
		t.Fatalf("unexpected selection: %+v", env)
	}
	if _, err := os.Stat(marker); !os.IsNotExist(err) {
		t.Fatal("ran a shadowed executable")
	}
	g = a.repository(root)
	if got := strings.TrimSpace(g.run("status")); got != "chosen" {
		t.Fatalf("wrong executable: %q, %v", got, g.err)
	}
	if err := os.Remove(selected); err != nil {
		t.Fatal(err)
	}
	if scan().Path != fallback || g.environment.Path != selected {
		t.Fatal("rescan should only affect future operations")
	}
}
