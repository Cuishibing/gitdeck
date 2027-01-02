package main

import (
	"bytes"
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

var invalid = errors.New("参数无效")
var hash = regexp.MustCompile(`^[0-9a-f]{40}([0-9a-f]{24})?$`)
var credentials = regexp.MustCompile(`(https?://)[^/\s@]+@`)

func validRef(s string) bool {
	return s != "" && !strings.HasPrefix(s, "-") && !strings.ContainsAny(s, " \t\r\n~^:?*[\\\x00") && !strings.Contains(s, "..") && !strings.Contains(s, "@{")
}
func validPath(s string) bool {
	if !filepath.IsLocal(s) || strings.ContainsRune(s, 0) {
		return false
	}
	for _, p := range strings.Split(filepath.ToSlash(s), "/") {
		if p == "" || p == "." || p == ".." || strings.EqualFold(p, ".git") {
			return false
		}
	}
	return true
}

type limitedBuffer struct {
	data     bytes.Buffer
	overflow bool
}

func (b *limitedBuffer) Write(p []byte) (int, error) {
	if b.data.Len()+len(p) > 24<<20 {
		b.overflow = true
		return 0, errors.New("output limit")
	}
	return b.data.Write(p)
}

// Each request uses its own command sequence. Stop at the first failure so
// later writes cannot run on incomplete or stale results.
type git struct {
	environment *gitEnvironment
	dir         string
	env         []string
	err         error
}

func (g *git) run(args ...string) string      { return g.command("", false, args...) }
func (g *git) optional(args ...string) string { return g.command("", true, args...) }
func (g *git) command(input string, allowOne bool, args ...string) string {
	if g.err != nil {
		return ""
	}
	if g.environment.Path == "" {
		g.err = errors.New("未找到可用的 Git，请安装后重新检测。")
		return ""
	}
	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()
	opts := []string{"--no-pager", "-c", "color.ui=false"}
	if len(g.env) > 0 {
		opts = append(opts, "-c", "core.hooksPath=/dev/null", "-c", "core.splitIndex=false")
	}
	if slices.Contains([]string{"add", "restore", "checkout", "reset", "diff", "diff-tree", "ls-files", "ls-tree", "log", "blame"}, args[0]) {
		opts = append(opts, "--literal-pathspecs")
	}
	cmd := exec.CommandContext(ctx, g.environment.Path, append(opts, args...)...)
	cmd.Dir = g.dir
	cmd.WaitDelay = time.Second
	cmd.Env = append(cmd.Environ(), "GIT_TERMINAL_PROMPT=0", "GIT_EDITOR=true", "GIT_MERGE_AUTOEDIT=no", "GIT_OPTIONAL_LOCKS=0", "LC_ALL=C")
	cmd.Env = append(cmd.Env, g.env...)
	cmd.Stdin = strings.NewReader(input)
	var stdout, stderr limitedBuffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	var exit *exec.ExitError
	switch {
	case stdout.overflow || stderr.overflow:
		g.err = errors.New("输出超过 24 MB，请缩小查询范围。")
	case ctx.Err() != nil:
		g.err = errors.New("操作超时，请检查网络或 Git 配置。")
	case err == nil || allowOne && errors.As(err, &exit) && exit.ExitCode() == 1:
		return stdout.data.String()
	default:
		message := strings.TrimSpace(stderr.data.String())
		if message == "" {
			message = err.Error()
		}
		g.err = errors.New(credentials.ReplaceAllString(message, "$1***@"))
	}
	return ""
}

func split(s, sep string) []string {
	s = strings.TrimSuffix(s, sep)
	if s == "" {
		return []string{}
	}
	return strings.Split(s, sep)
}
func (g *git) head() string {
	return strings.TrimSpace(g.optional("rev-parse", "--verify", "-q", "HEAD"))
}
func (g *git) changes() []object {
	data := g.run("status", "--porcelain=v1", "-z", "-uall", "--no-renames")
	changes := []object{}
	for _, line := range split(data, "\x00") {
		if len(line) < 4 {
			g.err = invalid
			break
		}
		conflict := slices.Contains([]string{"DD", "AU", "UD", "UA", "DU", "AA", "UU"}, line[:2])
		changes = append(changes, object{"x": line[:1], "y": line[1:2], "path": line[3:], "conflict": conflict})
	}
	return changes
}
func (g *git) info(demo string) object {
	refs := []object{}
	const format = "--format=%(refname)%09%(objectname)%09%(*objectname)%09%(upstream:short)%09%(upstream:track,nobracket)%09%(symref)"
	for _, line := range split(g.run("for-each-ref", "--sort=refname", format, "refs/heads", "refs/remotes", "refs/tags"), "\n") {
		fields := strings.Split(line, "\t")
		if len(fields) != 6 || fields[5] != "" {
			continue
		}
		kind, name, _ := strings.Cut(strings.TrimPrefix(fields[0], "refs/"), "/")
		id := fields[1]
		if fields[2] != "" {
			id = fields[2]
		}
		refs = append(refs, object{"full": fields[0], "kind": kind, "name": name, "id": id, "upstream": fields[3], "track": fields[4], "sym": ""})
	}
	stashes := []object{}
	for i, line := range split(g.run("stash", "list", "--format=%H%x09%gs"), "\n") {
		id, name, _ := strings.Cut(line, "\t")
		stashes = append(stashes, object{"index": i, "id": id, "name": name})
	}
	gitDir := strings.TrimSuffix(g.run("rev-parse", "--absolute-git-dir"), "\n")
	operation := ""
	for _, name := range []string{"MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"} {
		if _, err := os.Stat(filepath.Join(gitDir, name)); err == nil {
			operation = name
			break
		}
	}
	ver, _, _ := strings.Cut(g.environment.Version, " (")
	return object{"dir": g.dir, "name": filepath.Base(g.dir), "isDemo": g.dir == demo, "head": g.head(),
		"current": strings.TrimSpace(g.optional("symbolic-ref", "--short", "-q", "HEAD")), "version": ver,
		"refs": refs, "changes": g.changes(), "operation": operation, "remotes": split(g.run("remote"), "\n"), "stashes": stashes}
}
func (g *git) log(p *params) (object, error) {
	count := p.Limit
	if count == 0 {
		count = 250
	}
	count = max(1, min(count, 5000))
	limit := count + 1
	q := strings.ToLower(strings.TrimSpace(p.Query))
	if q != "" {
		limit = 15000
	}
	args := []string{"log", "--date-order", "--no-show-signature", "-z", "--format=%H%x00%P%x00%an%x00%ae%x00%at%x00%s", "-n", strconv.Itoa(limit)}
	if p.Merges {
		args = append(args, "--no-merges")
	}
	if hash.MatchString(q) && p.Branch == "" {
		// Blame can point farther back than the bounded log search.
		args = append(args, "--no-walk", q)
	} else if p.Branch != "" {
		if !validRef(p.Branch) || !(strings.HasPrefix(p.Branch, "refs/heads/") || strings.HasPrefix(p.Branch, "refs/tags/") || strings.HasPrefix(p.Branch, "refs/remotes/")) {
			return nil, invalid
		}
		args = append(args, p.Branch)
	} else {
		args = append(args, "--branches", "--tags", "--remotes")
		if g.head() != "" {
			args = append(args, "HEAD")
		}
	}
	fields := strings.Split(g.run(append(args, "--")...), "\x00")
	list := []object{}
	for len(fields) >= 6 && len(list) <= count {
		f := fields[:6]
		fields = fields[6:]
		if p.Author != "" && f[3] != p.Author {
			continue
		}
		if q != "" && !slices.ContainsFunc([]string{f[0], f[2], f[3], f[5]}, func(v string) bool { return strings.Contains(strings.ToLower(v), q) }) {
			continue
		}
		stamp, _ := strconv.ParseInt(f[4], 10, 64)
		list = append(list, object{"id": f[0], "parents": strings.Fields(f[1]), "name": f[2], "email": f[3], "time": stamp * 1000, "title": f[5]})
	}
	return object{"list": list[:min(count, len(list))], "more": len(list) > count && count < 5000}, g.err
}
func (g *git) action(p *params) error {
	if p.Head != nil {
		head := g.head()
		if g.err != nil {
			return g.err
		}
		if *p.Head != head {
			return errors.New("分支已更新，请刷新后重试。")
		}
	}
	switch p.Op {
	case "stage", "unstage", "discard", "ours", "theirs":
		if len(p.Paths) == 0 {
			return invalid
		}
		for _, s := range p.Paths {
			if !validPath(s) {
				return invalid
			}
		}
		args := map[string][]string{"stage": {"add", "-A"}, "unstage": {"reset", "-q"}, "discard": {"restore", "--worktree"}, "ours": {"checkout", "--ours"}, "theirs": {"checkout", "--theirs"}}[p.Op]
		g.run(append(append(args, "--"), p.Paths...)...)
	case "commit":
		if strings.TrimSpace(p.Message) == "" {
			return errors.New("请填写提交信息。")
		}
		g.command(p.Message, false, "commit", "-F", "-")
	case "switch", "track", "branch", "delete", "tag":
		if !validRef(p.Name) {
			return invalid
		}
		switch p.Op {
		case "switch":
			g.run("switch", "--", p.Name)
		case "track":
			g.run("switch", "--track", p.Name)
		case "branch":
			args := []string{"switch", "-c", p.Name}
			if p.Id != "" {
				if !hash.MatchString(p.Id) {
					return invalid
				}
				args = append(args, p.Id)
			}
			g.run(args...)
		case "delete":
			g.run("branch", "-d", "--", p.Name)
		case "tag":
			if !hash.MatchString(p.Id) {
				return invalid
			}
			g.run("tag", "--", p.Name, p.Id)
		}
	case "merge", "pick", "revert", "apply", "drop":
		if !hash.MatchString(p.Id) {
			return invalid
		}
		switch p.Op {
		case "merge":
			g.run("merge", "--no-edit", "--", p.Id)
		case "pick":
			g.run("cherry-pick", p.Id)
		case "revert":
			g.run("revert", "--no-edit", p.Id)
		case "apply":
			g.run("stash", "apply", p.Id)
		case "drop":
			if p.Index == nil || *p.Index < 0 {
				return invalid
			}
			ref := "stash@{" + strconv.Itoa(*p.Index) + "}"
			if strings.TrimSpace(g.run("rev-parse", "--verify", ref)) != p.Id {
				return errors.New("贮藏列表已更新，请刷新。")
			}
			g.run("stash", "drop", ref)
		}
	case "stash":
		args := []string{"stash", "push", "-u"}
		if p.Message != "" {
			args = append(args, "-m", p.Message)
		}
		g.run(args...)
	case "fetch":
		g.run("fetch", "--all")
	case "pull":
		g.run("pull", "--ff-only")
	case "push":
		if !validRef(p.Remote) || !validRef(p.Destination) {
			return invalid
		}
		if p.Name != strings.TrimSpace(g.run("symbolic-ref", "--short", "HEAD")) {
			return errors.New("当前分支已改变，请刷新。")
		}
		if !slices.Contains(split(g.run("remote"), "\n"), p.Remote) {
			return errors.New("请选择已配置的远程仓库。")
		}
		g.run("push", "-u", p.Remote, "HEAD:refs/heads/"+p.Destination)
	default:
		return errors.New("不支持的操作")
	}
	return g.err
}
