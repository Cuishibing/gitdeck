package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRequests(t *testing.T) {
	home := t.TempDir()
	a := newAPI(home, home)
	dir := filepath.Join(home, "repo")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	req := func(method string, p params) any {
		t.Helper()
		data, err := a.handle(request{Protocol: protocol, Method: method, Params: &p})
		if err != nil {
			t.Fatal(method, err)
		}
		return data
	}
	req("init", params{Dir: dir})
	data := req("open", params{Dir: dir}).(object)
	id := data["repositoryId"].(string)
	if id == dir || id == "" {
		t.Fatal("invalid repository id")
	}
	for _, r := range []request{
		{Protocol: protocol, Method: "info", Params: &params{Dir: dir}},
		{Protocol: protocol, Method: "action", Params: &params{RepositoryId: id, Op: "stage", Paths: []string{"../file"}}},
		{Protocol: protocol, Method: "action", Params: &params{RepositoryId: id, Op: "branch", Name: "--help"}},
		{Protocol: protocol, Method: "quit", Params: &params{RepositoryId: id}},
		{Protocol: 0, Method: "recent", Params: &params{}},
	} {
		if _, err := a.handle(r); err == nil {
			t.Fatalf("accepted invalid %s", r.Method)
		}
	}
	g := a.repository(dir)
	g.run("config", "user.name", "Test")
	g.run("config", "user.email", "test@example.invalid")
	g.run("config", "commit.gpgsign", "false")
	g.run("config", "core.hooksPath", "/dev/null")
	if g.err != nil {
		t.Fatal(g.err)
	}
	save := func(path, value string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, path), []byte(value), 0600); err != nil {
			t.Fatal(err)
		}
	}
	save("example", "before\n")
	req("action", params{RepositoryId: id, Op: "stage", Paths: []string{"example"}})
	req("action", params{RepositoryId: id, Op: "commit", Message: "first"})
	head := g.head()
	save("example", "after\n")
	save("new.txt", "new\n")
	index := func() []byte {
		v, err := os.ReadFile(filepath.Join(dir, ".git", "index"))
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	initial := index()
	for _, pair := range [][2]string{{head, "worktree"}, {"worktree", head}} {
		result := req("details", params{RepositoryId: id, Base: pair[0], Id: pair[1]}).(object)
		if n := len(result["files"].([]object)); n != 2 {
			t.Errorf("got %d changes", n)
		}
		if !bytes.Equal(initial, index()) {
			t.Fatal("comparison touched the index")
		}
	}
	req("action", params{RepositoryId: id, Op: "stash", Message: "draft"})
	stash := req("info", params{RepositoryId: id}).(object)["stashes"].([]object)[0]
	req("action", params{RepositoryId: id, Op: "apply", Id: stash["id"].(string)})
	n := 0
	req("action", params{RepositoryId: id, Op: "drop", Id: stash["id"].(string), Index: &n})
	if len(g.changes()) != 2 {
		t.Error("stash round trip")
	}
}

func TestFraming(t *testing.T) {
	var input, output bytes.Buffer
	t.Setenv("GITDECK_HOME", t.TempDir())
	if err := frame(&input, request{ID: 1, Protocol: protocol, Method: "recent", Params: &params{}}); err != nil {
		t.Fatal(err)
	}
	if err := serve(&input, &output, t.TempDir()); err != nil {
		t.Fatal(err)
	}
	read := func() object {
		var length uint32
		if err := binary.Read(&output, binary.NativeEndian, &length); err != nil || length >= 1<<20 {
			t.Fatal("invalid frame", length, err)
		}
		var obj object
		if err := json.Unmarshal(output.Next(int(length)), &obj); err != nil {
			t.Fatal(err)
		}
		return obj
	}
	if read()["hello"] != true || read()["result"] == nil {
		t.Fatal("missing handshake or recent")
	}
	if err := respond(&output, 2, strings.Repeat("한", 450000), nil); err != nil {
		t.Fatal(err)
	}
	for !read()["done"].(bool) {
	}
}

func TestDistributionChannels(t *testing.T) {
	previous := host
	defer func() { host = previous }()
	home := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(home, ".config"))
	host = "com.gitdeck.helper"
	devPath := manifestPath(home)
	devData := channelDir(home, "extension")
	devInstall := channelDir(home, "native-go")
	if devInstall != filepath.Join(home, ".gitdeck", "native-go") || devData != filepath.Join(home, ".gitdeck", "extension") {
		t.Fatal("local installations must retain their existing paths")
	}
	host += ".store"
	if devPath == manifestPath(home) || devData == channelDir(home, "extension") || devInstall == channelDir(home, "native-go") {
		t.Fatal("store installation overlaps local installation")
	}
}
