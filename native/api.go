package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

type api struct {
	gitMu           sync.Mutex
	gitEnv          *gitEnvironment
	gitDirs         []string
	home, dir, demo string
	mu, setup       sync.Mutex
	recent          []string
	registered      map[string]string
	busy            map[string]bool
}

func newAPI(dir, home string) *api {
	a := &api{gitDirs: absoluteDirs(filepath.SplitList(os.Getenv("PATH"))), home: home, dir: dir, demo: filepath.Join(dir, "orbit-web"), registered: map[string]string{}, busy: map[string]bool{}}
	raw, _ := os.ReadFile(filepath.Join(dir, "recent.json"))
	if json.Unmarshal(raw, &a.recent) != nil || a.recent == nil {
		a.recent = []string{}
	}
	return a
}
func (a *api) open(dir string) (object, error) {
	if dir == a.demo {
		a.setup.Lock()
		err := a.ensureDemo()
		a.setup.Unlock()
		if err != nil {
			return nil, err
		}
	}
	g := a.repository(dir)
	root := strings.TrimSuffix(g.run("rev-parse", "--show-toplevel"), "\n")
	if g.err != nil {
		return nil, g.err
	}
	canonical, err := filepath.EvalSymlinks(root)
	if err != nil {
		return nil, err
	}
	g.dir = canonical
	data := g.info(a.demo)
	if g.err != nil {
		return nil, g.err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.recent) == 0 || a.recent[0] != canonical {
		next := []string{canonical}
		for _, r := range a.recent {
			if r != canonical && len(next) < 15 {
				next = append(next, r)
			}
		}
		encoded, _ := json.Marshal(next)
		if err = writeAtomic(filepath.Join(a.dir, "recent.json"), encoded, 0600); err != nil {
			return nil, err
		}
		a.recent = next
	}
	for id, path := range a.registered {
		if path == canonical {
			data["repositoryId"] = id
			return data, nil
		}
	}
	id := newID()
	a.registered[id] = canonical
	data["repositoryId"] = id
	return data, nil
}
func (a *api) handle(r request) (any, error) {
	if r.Protocol != protocol {
		return nil, errors.New("协议版本不一致，请更新扩展和本地助手。")
	}
	p := r.Params
	if p == nil {
		return nil, invalid
	}
	switch r.Method {
	case "recent":
		env := a.environment(p.CheckGit)
		a.mu.Lock()
		defer a.mu.Unlock()
		return object{"git": env, "home": a.home, "demo": a.demo, "recent": slices.Clone(a.recent), "helperVersion": version, "engine": "Go"}, nil
	case "open", "init", "browse":
		dir := p.Dir
		if dir == "~" || dir == "" && r.Method == "browse" {
			dir = a.home
		}
		if strings.HasPrefix(dir, "~/") {
			dir = filepath.Join(a.home, dir[2:])
		}
		if !filepath.IsAbs(dir) {
			return nil, invalid
		}
		if r.Method == "open" {
			return a.open(dir)
		}
		if r.Method == "init" {
			g := a.repository(dir)
			if g.run("rev-parse", "--show-toplevel") != "" {
				return nil, errors.New("该目录已在 Git 仓库中，请直接打开。")
			}
			if g.err != nil && !strings.Contains(g.err.Error(), "not a git repository") {
				return nil, g.err
			}
			g.err = nil
			g.run("init")
			return object{"dir": dir}, g.err
		}
		entries, err := os.ReadDir(dir)
		if err != nil {
			return nil, err
		}
		files := []object{}
		for _, e := range entries {
			if e.IsDir() && !strings.HasPrefix(e.Name(), ".") {
				files = append(files, object{"name": e.Name(), "path": filepath.Join(dir, e.Name())})
			}
		}
		return object{"dir": dir, "parent": filepath.Dir(dir), "files": files}, nil
	}
	a.mu.Lock()
	dir := a.registered[p.RepositoryId]
	if dir == "" {
		a.mu.Unlock()
		return nil, errors.New("请重新打开仓库")
	}
	if r.Method == "action" || r.Method == "saveFile" {
		if a.busy[dir] {
			a.mu.Unlock()
			return nil, errors.New("当前仓库有操作正在执行")
		}
		a.busy[dir] = true
		defer func() { a.mu.Lock(); delete(a.busy, dir); a.mu.Unlock() }()
	}
	a.mu.Unlock()
	g := a.repository(dir)
	switch r.Method {
	case "projectFiles", "searchFiles", "fileHistory", "blame", "readFile", "saveFile", "external":
		return g.files(r.Method, p)
	case "info":
		data := g.info(a.demo)
		return data, g.err
	case "log":
		return g.log(p)
	case "patch", "details":
		return g.diff(p, r.Method == "patch")
	case "action":
		return object{"done": true}, g.action(p)
	}
	return nil, errors.New("未知操作")
}

// The build embeds the same fast-import stream and working tree as the web app.
func (a *api) ensureDemo() error {
	if _, err := os.Stat(a.demo); !os.IsNotExist(err) {
		return err
	}
	var recipe struct {
		Input, Stashed, Message, Author string
		Changes                         map[string]string
	}
	raw, err := base64.StdEncoding.DecodeString(demoData)
	if err != nil {
		return err
	}
	if err = json.Unmarshal(raw, &recipe); err != nil {
		return err
	}
	now := time.Now().Unix()
	pattern := regexp.MustCompile(`-\d+ \+0800`)
	input := pattern.ReplaceAllStringFunc(recipe.Input, func(s string) string {
		offset, _ := strconv.ParseInt(strings.Fields(s)[0], 10, 64)
		return strconv.FormatInt(now+offset, 10) + " +0800"
	})
	temp, err := os.MkdirTemp(a.dir, "sample-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(temp)
	g := a.repository(temp)
	g.run("init", "-b", "main")
	g.run("config", "user.name", recipe.Author)
	g.run("config", "user.email", "alex@orbit.dev")
	g.run("config", "commit.gpgsign", "false")
	g.run("config", "core.hooksPath", "/dev/null")
	g.command(input, false, "fast-import", "--quiet")
	g.run("reset", "--hard", "HEAD")
	originDir := filepath.Join(temp, ".git", "sample-origin.git")
	g.run("clone", "--bare", "--no-local", ".", originDir)
	g.run("-C", originDir, "update-ref", "refs/heads/main", "main~1")
	g.run("-C", originDir, "branch", "-D", "feature/analytics", "feature/settings", "feature/auth")
	g.run("remote", "add", "origin", originDir)
	g.run("fetch", "origin")
	g.run("branch", "--set-upstream-to=origin/main", "main")
	g.run("branch", "--set-upstream-to=origin/develop", "develop")
	g.run("remote", "set-url", "origin", filepath.Join(a.demo, ".git", "sample-origin.git"))
	if g.err != nil {
		return g.err
	}
	root, err := os.OpenRoot(temp)
	if err != nil {
		return err
	}
	defer root.Close()
	if err = root.WriteFile("README.md", []byte(recipe.Stashed), 0644); err != nil {
		return err
	}
	g.run("stash", "push", "-m", recipe.Message)
	if g.err != nil {
		return g.err
	}
	for path, content := range recipe.Changes {
		if err = root.WriteFile(path, []byte(content), 0644); err != nil {
			return err
		}
	}
	if err = root.Close(); err != nil {
		return err
	}
	return os.Rename(temp, a.demo)
}
