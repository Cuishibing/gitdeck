package main

import (
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Use intent-to-add in a disposable index and object directory. This includes
// untracked files without staging them, including in reverse comparisons.
func (g *git) diffIndex(path string) (func(), error) {
	args := []string{"ls-files", "--others", "--exclude-standard", "-z", "--"}
	if path != "" {
		args = append(args, path)
	}
	paths := g.run(args...)
	if paths == "" {
		return func() {}, g.err
	}
	source := strings.TrimSuffix(g.run("rev-parse", "--path-format=absolute", "--git-path", "index"), "\n")
	objects := strings.TrimSuffix(g.run("rev-parse", "--path-format=absolute", "--git-path", "objects"), "\n")
	if g.err != nil {
		return nil, g.err
	}
	temp, err := os.MkdirTemp("", "gitdeck-compare-")
	if err != nil {
		return nil, err
	}
	clean := func() { os.RemoveAll(temp) }
	index := filepath.Join(temp, "index")
	data, err := os.ReadFile(source)
	if err == nil {
		st, e := os.Stat(source)
		if e != nil {
			clean()
			return nil, e
		}
		if err = os.WriteFile(index, data, 0600); err == nil {
			ts := st.ModTime().Truncate(time.Second)
			err = os.Chtimes(index, ts, ts)
		}
	}
	if err != nil && !os.IsNotExist(err) {
		clean()
		return nil, err
	}
	obj := filepath.Join(temp, "objects")
	if err = os.Mkdir(obj, 0700); err != nil {
		clean()
		return nil, err
	}
	g.env = []string{"GIT_INDEX_FILE=" + index, "GIT_OBJECT_DIRECTORY=" + obj, "GIT_ALTERNATE_OBJECT_DIRECTORIES=" + strconv.Quote(filepath.ToSlash(objects))}
	g.command(paths, false, "add", "--intent-to-add", "--pathspec-from-file=-", "--pathspec-file-nul")
	if g.err != nil {
		clean()
		return nil, g.err
	}
	return clean, nil
}

func (g *git) diff(p *params, patch bool) (object, error) {
	if patch && !validPath(p.Path) {
		return nil, invalid
	}
	args := []string{"diff"}
	switch {
	case p.Id == "worktree" || p.Base == "worktree":
		rev := p.Base
		if p.Base == "worktree" {
			args = append(args, "-R")
			rev = p.Id
		}
		if !hash.MatchString(rev) {
			return nil, invalid
		}
		args = append(args, rev)
		file := ""
		if patch {
			file = p.Path
		}
		clean, err := g.diffIndex(file)
		if err != nil {
			return nil, err
		}
		defer clean()
	case p.Base != "":
		if !hash.MatchString(p.Base) || !hash.MatchString(p.Id) {
			return nil, invalid
		}
		args = append(args, p.Base, p.Id)
	case p.Id != "":
		if !hash.MatchString(p.Id) {
			return nil, invalid
		}
		fields := strings.Fields(g.run("rev-list", "--parents", "-1", p.Id, "--"))
		if g.err != nil {
			return nil, g.err
		}
		if len(fields) == 0 || fields[0] != p.Id {
			return nil, invalid
		}
		if len(fields) == 1 {
			args = []string{"diff-tree", "-r", "--root", "--no-commit-id", p.Id}
		} else {
			args = append(args, fields[1], p.Id)
		}
	case !patch:
		return nil, invalid
	case p.Staged:
		args = append(args, "--cached")
	}
	args = append(args, "--no-ext-diff", "--no-textconv", "--no-renames")
	if patch {
		args = append(args, "--patch")
		if p.Full {
			args = append(args, "-U100000")
		} else {
			args = append(args, "-U5")
		}
		if p.IgnoreSpace {
			args = append(args, "-w")
		}
		if p.Id == "" && !p.Staged {
			for _, f := range g.changes() {
				if f["path"] == p.Path && (f["y"] == "?" || f["conflict"] == true) {
					return g.untracked(p.Path, f["conflict"] == true, args)
				}
			}
		}
		raw := g.run(append(args, "--", p.Path)...)
		return object{"raw": raw}, g.err
	}
	stats := split(g.run(append(args, "--numstat", "-z", "--")...), "\x00")
	status := split(g.run(append(args, "--name-status", "-z", "--")...), "\x00")
	body := ""
	if p.Base == "" {
		body = strings.TrimSpace(g.run("show", "--no-patch", "--format=%b", p.Id))
	}
	if g.err != nil {
		return nil, g.err
	}
	files := []object{}
	for i, line := range stats {
		parts := strings.SplitN(line, "\t", 3)
		if len(parts) != 3 || len(status) != len(stats)*2 || parts[2] != status[i*2+1] {
			return nil, errors.New("文件在比较期间发生变化，请刷新比较。")
		}
		add, _ := strconv.Atoi(parts[0])
		del, _ := strconv.Atoi(parts[1])
		files = append(files, object{"path": parts[2], "type": status[i*2], "add": add, "del": del, "binary": parts[0] == "-"})
	}
	return object{"files": files, "body": body}, nil
}
func (g *git) untracked(path string, conflict bool, args []string) (object, error) {
	root, err := os.OpenRoot(g.dir)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	st, err := root.Lstat(path)
	if os.IsNotExist(err) {
		return object{"raw": "", "conflict": conflict}, nil
	}
	if err != nil {
		return nil, err
	}
	if st.IsDir() {
		return object{"raw": "", "submodule": true}, nil
	}
	if !st.Mode().IsRegular() && st.Mode()&os.ModeSymlink == 0 {
		return nil, invalid
	}
	if conflict && st.Mode().IsRegular() {
		if st.Size() >= 2000000 {
			return nil, errors.New("冲突文件过大，请使用外部编辑器")
		}
		data, err := root.ReadFile(path)
		return object{"conflict": true, "content": string(data)}, err
	}
	raw := g.optional(append(args, "--no-index", "--", "/dev/null", path)...)
	return object{"raw": raw}, g.err
}
