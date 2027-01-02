// GitDeck's per-user installer also serves as the Native Messaging host.
package main

import (
	"bufio"
	"crypto/rand"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// Set from the extension manifest and protocol at build time.
var origin, version, host, demoData string

const protocol = 1
const chunk = 384 << 10

type object = map[string]any
type params struct {
	Text                                                     *string
	Token                                                    string
	Line                                                     int
	NamesOnly, Optional                                      bool
	Dir, RepositoryId, Branch, Query, Author, Id, Base, Path string
	Op, Name, Message, Remote, Destination                   string
	Head                                                     *string
	Paths                                                    []string
	Index                                                    *int
	Limit                                                    int
	CheckGit, Merges, Staged, IgnoreSpace, Full              bool
}
type request struct {
	ID       int64
	Protocol int
	Method   string
	Params   *params
}

func frame(out io.Writer, value any) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	if err = binary.Write(out, binary.NativeEndian, uint32(len(data))); err != nil {
		return err
	}
	_, err = out.Write(data)
	return err
}
func respond(out io.Writer, id int64, value any, err error) error {
	if err != nil {
		msg := err.Error()
		if strings.Contains(msg, "not a git repository") {
			msg = "该文件夹不是 Git 仓库，请选择包含 .git 的项目或初始化仓库。"
		}
		if len(msg) > 12000 {
			msg = msg[:12000]
		}
		return frame(out, object{"id": id, "error": msg})
	}
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	if len(data) > 32<<20 {
		return frame(out, object{"id": id, "error": "结果过大，请缩小查询范围。"})
	}
	if len(data) <= chunk {
		return frame(out, object{"id": id, "result": json.RawMessage(data)})
	}
	for i := 0; i < len(data); i += chunk {
		end := min(i+chunk, len(data))
		if err := frame(out, object{"id": id, "offset": i, "total": len(data), "done": end == len(data), "chunk": base64.StdEncoding.EncodeToString(data[i:end])}); err != nil {
			return err
		}
	}
	return nil
}

func serve(in io.Reader, out io.Writer, home string) error {
	dir := os.Getenv("GITDECK_HOME")
	if dir == "" {
		dir = channelDir(home, "extension")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	canonical, err := filepath.EvalSymlinks(dir)
	if err != nil {
		return err
	}
	api := newAPI(canonical, home)
	if err := frame(out, object{"hello": true, "protocol": protocol, "version": version, "engine": "Go"}); err != nil {
		return err
	}
	var output sync.Mutex
	var workers sync.WaitGroup
	defer workers.Wait()
	slots := make(chan struct{}, 8)
	for {
		var size uint32
		if err := binary.Read(in, binary.NativeEndian, &size); err != nil {
			if err == io.EOF {
				return nil
			}
			return err
		}
		if size == 0 || size > 1<<20 {
			return errors.New("invalid message size")
		}
		raw := make([]byte, size)
		if _, err := io.ReadFull(in, raw); err != nil {
			return err
		}
		var r request
		if err := json.Unmarshal(raw, &r); err != nil {
			return err
		}
		slots <- struct{}{}
		workers.Go(func() {
			defer func() { <-slots }()
			result, err := api.handle(r)
			output.Lock()
			defer output.Unlock()
			if respond(out, r.ID, result, err) != nil {
				os.Exit(1)
			}
		})
	}
}

func main() {
	home, err := os.UserHomeDir()
	if err != nil || origin == "" || host == "" {
		fmt.Fprintln(os.Stderr, "GitDeck: invalid build or home directory")
		os.Exit(1)
	}
	args := os.Args[1:]
	os.Setenv("PATH", strings.Join(gitDirectories(), string(os.PathListSeparator)))
	if len(args) > 0 && args[0] == origin {
		if err = serve(os.Stdin, os.Stdout, home); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(args) > 1 || len(args) == 1 && args[0] != "--install" && args[0] != "--uninstall" {
		fmt.Fprintln(os.Stderr, "GitDeck: invalid extension origin or option")
		os.Exit(1)
	}
	uninstall := len(args) == 1 && args[0] == "--uninstall"
	err = install(home, uninstall)
	if err != nil {
		fmt.Fprintln(os.Stderr, "GitDeck:", err)
	} else if uninstall {
		fmt.Println("GitDeck helper removed. Repositories were preserved.")
	} else {
		fmt.Println("GitDeck helper installed. Return to GitDeck in Chrome.\n安装完成，请返回 Chrome 中的 GitDeck。")
	}
	if len(args) == 0 {
		fmt.Println("Press Enter to close / 按回车键关闭")
		bufio.NewReader(os.Stdin).ReadString('\n')
	}
	if err != nil {
		os.Exit(1)
	}
}

func newID() string { return rand.Text() }
