package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

func configurePath() {
	var paths []string
	if runtime.GOOS == "windows" {
		paths = append(paths, os.Getenv("PATH"))
		for _, key := range []string{"ProgramFiles", "LOCALAPPDATA"} {
			if dir := os.Getenv(key); filepath.IsAbs(dir) {
				if key == "LOCALAPPDATA" {
					dir = filepath.Join(dir, "Programs")
				}
				paths = append(paths, filepath.Join(dir, "Git", "cmd"))
			}
		}
	} else {
		paths = []string{"/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", os.Getenv("PATH")}
	}
	os.Setenv("PATH", strings.Join(paths, string(os.PathListSeparator)))
}

// Keep both the helper executable and sample data separate for each build channel.
func channelDir(home, name string) string {
	if strings.HasSuffix(host, ".store") {
		name += "-store"
	}
	return filepath.Join(home, ".gitdeck", name)
}

func manifestPath(home string) string {
	var profile string
	switch runtime.GOOS {
	case "darwin":
		profile = filepath.Join(home, "Library", "Application Support", "Google", "Chrome")
	case "linux":
		base := os.Getenv("XDG_CONFIG_HOME")
		if !filepath.IsAbs(base) {
			base = filepath.Join(home, ".config")
		}
		profile = filepath.Join(base, "google-chrome")
	case "windows":
		return filepath.Join(channelDir(home, "native-go"), host+".json")
	}
	return filepath.Join(profile, "NativeMessagingHosts", host+".json")
}

func writeAtomic(path string, data []byte, mode os.FileMode) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".gitdeck-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(data)
	closeErr := tmp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = os.Chmod(tmp.Name(), mode); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

func install(home string, uninstall bool) error {
	dir := channelDir(home, "native-go")
	path := manifestPath(home)
	target := filepath.Join(dir, "gitdeck-helper")
	if runtime.GOOS == "windows" {
		target += ".exe"
	}
	old, err := os.ReadFile(path)
	if err == nil {
		var entry struct {
			Path    string
			Name    string
			Origins []string `json:"allowed_origins"`
		}
		legacy := filepath.Join(home, ".gitdeck", "native-host", "gitdeck-helper")
		if json.Unmarshal(old, &entry) != nil || entry.Name != host || len(entry.Origins) != 1 || entry.Origins[0] != origin ||
			(entry.Path != target && (uninstall || entry.Path != legacy)) {
			return fmt.Errorf("different host already registered at %s", path)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if uninstall {
		if runtime.GOOS == "windows" {
			if err = registerWindows(path, true); err != nil {
				return err
			}
		}
		for _, name := range []string{path, target} {
			if err = os.Remove(name); err != nil && !os.IsNotExist(err) {
				return err
			}
		}
		return nil
	}
	if _, err = exec.Command("git", "--version").Output(); err != nil {
		return fmt.Errorf("please install Git first / 请先安装 Git: %w", err)
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	for _, folder := range []string{dir, filepath.Dir(path)} {
		if err = os.MkdirAll(folder, 0700); err != nil {
			return err
		}
	}
	data, err := os.ReadFile(exe)
	if err != nil {
		return err
	}
	if exe != target {
		if err = writeAtomic(target, data, 0700); err != nil {
			return err
		}
	}
	manifest, err := json.MarshalIndent(object{"name": host, "description": "GitDeck local helper", "path": target, "type": "stdio", "allowed_origins": []string{origin}}, "", "  ")
	if err != nil {
		return err
	}
	if err = writeAtomic(path, manifest, 0600); err != nil {
		return err
	}
	if runtime.GOOS == "windows" {
		return registerWindows(path, false)
	}
	return nil
}
