package main

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

const fileLimit = 768 << 10

var unsupportedFile = errors.New("仅支持不超过 768 KiB 的 UTF-8 文本文件。")
var changedFile = errors.New("磁盘文件已更改。请先复制未保存的内容，再重新打开文件。")
var unsafeFile = errors.New("仅支持仓库内的普通文件，不能打开符号链接或子模块。")

func digest(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }

func (g *git) projectFiles(id string) (any, error) {
	var raw string
	if id == "" {
		raw = g.run("ls-files", "-z", "--cached", "--others", "--exclude-standard")
	} else {
		raw = g.run("ls-tree", "--name-only", "-rz", id)
	}
	paths := split(raw, "\x00")
	paths = slices.DeleteFunc(paths, func(s string) bool { return !utf8.ValidString(s) || !validPath(s) })
	slices.Sort(paths)
	return slices.Compact(paths), g.err
}

// Keep filesystem access beneath the registered root, even if a parent is replaced.
func diskFile(root *os.Root, path string) ([]byte, os.FileMode, error) {
	for part := path; part != "."; part = filepath.Dir(part) {
		st, err := root.Lstat(part)
		if err != nil {
			return nil, 0, err
		}
		if st.Mode()&os.ModeSymlink != 0 || part == path && !st.Mode().IsRegular() {
			return nil, 0, unsafeFile
		}
		if part != path {
			if _, err := root.Lstat(filepath.Join(part, ".git")); !os.IsNotExist(err) {
				return nil, 0, unsafeFile
			}
		}
	}
	f, err := root.Open(path)
	if err != nil {
		return nil, 0, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || !st.Mode().IsRegular() {
		return nil, 0, unsafeFile
	}
	data, err := io.ReadAll(io.LimitReader(f, fileLimit+1))
	if err != nil {
		return nil, 0, err
	}
	if len(data) > fileLimit || bytes.IndexByte(data, 0) >= 0 || !utf8.Valid(data) {
		return nil, 0, unsupportedFile
	}
	return data, st.Mode().Perm(), nil
}

func (g *git) workFile(method string, p *params) (any, error) {
	root, err := os.OpenRoot(g.dir)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	path := filepath.FromSlash(p.Path)
	data, mode, err := diskFile(root, path)
	if err != nil {
		return nil, err
	}
	if method == "external" {
		if !slices.Contains([]string{"code", "cursor", "idea", "goland"}, p.Name) || p.Line < 1 {
			return nil, invalid
		}
		file := filepath.Join(g.dir, path)
		args := []string{"--line", strconv.Itoa(p.Line), file}
		if p.Name == "code" || p.Name == "cursor" {
			args = []string{"--goto", file + ":" + strconv.Itoa(p.Line)}
		}
		cmd := exec.Command(p.Name, args...)
		if cmd.Start() != nil {
			return nil, errors.New("找不到编辑器命令，请检查本地助手的 PATH 设置。")
		}
		go cmd.Wait()
		return object{"done": true}, nil
	}
	if method == "readFile" {
		return object{"text": string(data), "token": digest(data)}, nil
	}
	if p.Token != digest(data) {
		return nil, changedFile
	}
	if p.Text == nil {
		return nil, invalid
	}
	next := []byte(*p.Text)
	if len(next) > fileLimit || bytes.IndexByte(next, 0) >= 0 || !utf8.Valid(next) {
		return nil, unsupportedFile
	}
	temp := filepath.Join(filepath.Dir(path), ".gitdeck-"+newID())
	f, err := root.OpenFile(temp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return nil, err
	}
	defer root.Remove(temp)
	_, err = f.Write(next)
	if err == nil {
		err = f.Chmod(mode)
	}
	if err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return nil, err
	}
	latest, latestMode, err := diskFile(root, path)
	if err != nil || mode != latestMode || !bytes.Equal(data, latest) {
		return nil, changedFile
	}
	if err = root.Rename(temp, path); err != nil {
		return nil, err
	}
	return object{"token": digest(next)}, nil
}

func (g *git) snapshot(p *params) (any, error) {
	rev := p.Id
	if rev == "index" {
		rev = ""
	}
	spec := rev + ":" + p.Path
	if p.Optional {
		entries := g.run("ls-files", "--cached", "-z", "--", p.Path)
		if rev != "" {
			entries = g.run("ls-tree", "-rz", "--name-only", rev, "--", p.Path)
		}
		if !slices.Contains(split(entries, "\x00"), p.Path) {
			return object{"text": ""}, g.err
		}
	}
	size, err := strconv.Atoi(strings.TrimSpace(g.run("cat-file", "-s", spec)))
	if g.err != nil {
		return nil, g.err
	}
	if err != nil || size > fileLimit {
		return nil, unsupportedFile
	}
	raw := g.run("cat-file", "blob", spec)
	if strings.ContainsRune(raw, 0) || !utf8.ValidString(raw) {
		return nil, unsupportedFile
	}
	return object{"text": raw}, g.err
}

func (g *git) searchFiles(p *params) (any, error) {
	if p.Query == "" || len(p.Query) > 1024 || strings.ContainsAny(p.Query, "\x00\r\n") {
		return nil, invalid
	}
	args := []string{"grep", "-I", "-z", "-F", "--no-textconv"}
	if p.NamesOnly {
		args = append(args, "-l")
	} else {
		args = append(args, "-n", "-i")
	}
	if p.Id == "" {
		args = append(args, "--untracked", "--exclude-standard")
	}
	args = append(args, "-e", p.Query)
	if p.Id != "" {
		args = append(args, p.Id)
	}
	raw := g.optional(append(args, "--")...)
	hits := []object{}
	for raw != "" && len(hits) < 500 {
		var path, line, content string
		path, raw, _ = strings.Cut(raw, "\x00")
		if p.Id != "" {
			path = strings.TrimPrefix(path, p.Id+":")
		}
		if !p.NamesOnly {
			line, raw, _ = strings.Cut(raw, "\x00")
			content, raw, _ = strings.Cut(raw, "\n")
		}
		if !validPath(path) || !utf8.ValidString(path) {
			continue
		}
		n, _ := strconv.Atoi(line)
		hits = append(hits, object{"path": path, "line": n, "label": strings.TrimSpace(content[:min(len(content), 400)])})
	}
	return object{"items": hits, "more": raw != ""}, g.err
}

func (g *git) fileBlame(p *params) (any, error) {
	args := []string{"blame", "--porcelain"}
	if p.Id != "" {
		args = append(args, p.Id)
	}
	raw := g.run(append(args, "--", p.Path)...)
	revisions := object{}
	lines := []string{}
	var entry object
	for _, s := range split(raw, "\n") {
		key, val, _ := strings.Cut(s, " ")
		if hash.MatchString(key) {
			lines = append(lines, key)
			if _, ok := revisions[key]; !ok {
				revisions[key] = object{}
			}
			entry = revisions[key].(object)
		} else if entry != nil {
			switch key {
			case "author", "summary":
				entry[key] = val
			case "author-time":
				n, _ := strconv.ParseInt(val, 10, 64)
				entry["time"] = n * 1000
			}
		}
	}
	return object{"lines": lines, "commits": revisions}, g.err
}
func (g *git) files(method string, p *params) (any, error) {
	if p.Id != "" && !hash.MatchString(p.Id) && !(method == "readFile" && p.Id == "index") {
		return nil, invalid
	}
	switch method {
	case "projectFiles":
		return g.projectFiles(p.Id)
	case "searchFiles":
		return g.searchFiles(p)
	}
	if !validPath(p.Path) || strings.Contains(p.Path, "\\") {
		return nil, invalid
	}
	switch method {
	case "fileHistory":
		args := []string{"log", "-100", "--format=%H%x09%at%x09%an%x09%s"}
		if p.Id != "" {
			args = append(args, p.Id)
		} else if g.head() == "" {
			return []object{}, g.err
		}
		history := []object{}
		for _, line := range split(g.run(append(args, "--", p.Path)...), "\n") {
			fields := strings.SplitN(line, "\t", 4)
			if len(fields) == 4 {
				n, _ := strconv.ParseInt(fields[1], 10, 64)
				history = append(history, object{"id": fields[0], "time": n * 1000, "author": fields[2], "summary": fields[3]})
			}
		}
		return history, g.err
	case "blame":
		return g.fileBlame(p)
	case "readFile":
		if p.Id != "" {
			return g.snapshot(p)
		}
	}
	if p.Id != "" {
		return nil, invalid
	}
	return g.workFile(method, p)
}
