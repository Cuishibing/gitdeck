package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"
)

type gitEnvironment struct {
	Platform    string   `json:"platform"`
	Path        string   `json:"path"`
	Version     string   `json:"version"`
	Directories []string `json:"directories"`
	Other       []string `json:"other"`
	Failed      []string `json:"failed"`
}

// GUI applications often inherit a shorter PATH than a login shell. Keep the
// existing priority and never search the working directory or relative paths.
func gitDirectories() []string {
	paths := filepath.SplitList(os.Getenv("PATH"))
	switch runtime.GOOS {
	case "windows":
		for _, key := range []string{"ProgramFiles", "ProgramW6432", "ProgramFiles(x86)", "LOCALAPPDATA"} {
			base := os.Getenv(key)
			if !filepath.IsAbs(base) {
				continue
			}
			if key == "LOCALAPPDATA" {
				base = filepath.Join(base, "Programs")
			}
			paths = append(paths, filepath.Join(base, "Git", "cmd"), filepath.Join(base, "Git", "bin"))
		}
	case "darwin":
		paths = append([]string{"/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"}, paths...)
		paths = append(paths, "/opt/local/bin", "/usr/local/git/bin")
	case "linux":
		paths = append([]string{"/usr/local/bin", "/usr/bin", "/bin"}, paths...)
		paths = append(paths, "/snap/bin", "/home/linuxbrew/.linuxbrew/bin")
	}
	return absoluteDirs(paths)
}

func absoluteDirs(paths []string) []string {
	seen := map[string]bool{}
	dirs := []string{}
	for _, dir := range paths {
		if !filepath.IsAbs(dir) {
			continue
		}
		dir = filepath.Clean(dir)
		key := dir
		if runtime.GOOS == "windows" {
			key = strings.ToLower(dir)
		}
		if !seen[key] {
			dirs = append(dirs, dir)
			seen[key] = true
		}
	}
	return dirs
}

var versionLine = regexp.MustCompile(`^git version [0-9]+[.][0-9]+`)

func gitVersion(path string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	// The macOS stub can prompt to install developer tools just by executing it.
	if runtime.GOOS == "darwin" && path == "/usr/bin/git" && os.Getenv("DEVELOPER_DIR") == "" {
		if exec.CommandContext(ctx, "/usr/bin/xcode-select", "-p").Run() != nil {
			return ""
		}
	}
	cmd := exec.CommandContext(ctx, path, "--version")
	cmd.WaitDelay = 250 * time.Millisecond
	cmd.Env = append(cmd.Environ(), "LC_ALL=C", "GIT_TERMINAL_PROMPT=0")
	var stdout limitedBuffer
	cmd.Stdout = &stdout
	if cmd.Run() != nil {
		return ""
	}
	line := strings.TrimSpace(stdout.data.String())
	if !versionLine.MatchString(line) || strings.ContainsAny(line, "\r\n") || len(line) > 256 {
		return ""
	}
	return line
}

func detectGit(dirs []string) *gitEnvironment {
	result := &gitEnvironment{Platform: runtime.GOOS, Directories: dirs, Other: []string{}, Failed: []string{}}
	name := "git"
	if runtime.GOOS == "windows" {
		name = "git.exe"
	}
	for _, dir := range dirs {
		path := filepath.Join(dir, name)
		info, err := os.Stat(path)
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		if _, err := exec.LookPath(path); err != nil {
			result.Failed = append(result.Failed, path)
			continue
		}
		// Never run a shadowed executable solely to populate the diagnostics UI.
		if result.Path != "" {
			result.Other = append(result.Other, path)
			continue
		}
		if v := gitVersion(path); v != "" {
			result.Path = path
			result.Version = v
		} else {
			result.Failed = append(result.Failed, path)
		}
	}
	return result
}

// Each operation keeps its selected executable even when another tab rescans.
func (a *api) environment(rescan bool) *gitEnvironment {
	a.gitMu.Lock()
	defer a.gitMu.Unlock()
	if a.gitEnv == nil || rescan {
		a.gitEnv = detectGit(a.gitDirs)
	}
	return a.gitEnv
}
func (a *api) repository(dir string) git {
	return git{dir: dir, environment: a.environment(false)}
}
