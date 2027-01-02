# GitDeck 开发指南

## 日常开发

首次准备 Node.js 22.14 或更高版本、Git 和 Go 1.25+。构建脚本优先使用 PATH 中的 Go，也支持项目内的 `.tools/go/bin/go`（Windows 为 `go.exe`）。首次检出或依赖锁文件变更后运行 `npm ci`。

在项目根目录执行一条命令即可生成开发版扩展和本机助手。

```sh
npm run dev
```

- **扩展**　首次在 `chrome://extensions` 开启开发者模式，选择「加载已解压的扩展程序」并打开 `dist-extension/`。以后在同一位置点击「重新加载」，再打开 GitDeck。
- **助手**　首次安装或修改助手后，关闭 GitDeck 标签页，运行 `./dist-helper/GitDeck-Setup --install`。Windows PowerShell 使用 `.\dist-helper\GitDeck-Setup.exe --install`。首次使用也可以在扩展中点击「初始化助手」，下载的 ZIP 包含同一个程序。
- **只改界面**　依然用 `npm run dev`，然后重新加载扩展即可。构建不会自动安装或替换已注册的助手。

这是一次性构建，只编译当前系统和处理器的助手。开发版沿用原有离线版 ID，与商店版分开注册。首次编译时 Go 可能需要下载依赖。

## 其他构建命令

| 命令 | 产物和用途 |
| --- | --- |
| `npm run build` | 生成离线版 `dist-extension/` 和 `GitDeck-Chrome.zip`，内含六份助手 |
| `npm run build:extension` | 构建包含六份助手的离线版目录，跳过扩展 ZIP 打包 |
| `npm run build:helpers` | 仅编译六份离线版助手到 `dist-helper/offline/` |
| `npm run build:store` | 生成 `GitDeck-Store.zip`，发布新助手时另生成六份安装包和校验清单 |
| `npm run test:store` | 构建商店包后检查 ID、下载地址、摘要，在 macOS/Linux 临时目录验证注册、握手和卸载 |
| `npm run build:draft` | 仅在新建商店商品、需要获取 ID 时使用，已有商品无需执行 |

### 助手版本管理

- `extension/manifest.json` 的 `version` 控制扩展版本和 GitHub 发布标签。
- `extension/protocol.js` 的 `HELPER_VERSION` 控制推荐助手版本、编译时写入的版本和商店下载地址。`MIN_HELPER_VERSION` 控制完整功能所需的最低版本。扩展版本 ≥ 推荐助手版本 ≥ 最低版本。
- `PROTOCOL` 只在消息协议发生不兼容变化时递增，须与 `native/main.go` 的 `protocol` 一致。协议不兼容时停止通信。协议兼容但版本过低时，界面和后台都会限制文件相关操作，基础 Git 操作保留。
- 开发和离线构建始终编译本地源码。仅更新扩展时，商店构建会读取已发布助手的 `index.json`，核对版本、协议、商店 ID 和六个平台的元数据。此时需要能访问对应的 GitHub Release。

构建输出由 Git 忽略，发布文件由 GitHub Releases 管理。推送与扩展版本匹配的 `v*` 标签会触发 [Release 工作流](../.github/workflows/release.yml)。商店 ID 与发布仓库配置见 [scripts/store.json](../scripts/store.json)，发布步骤见 [上架指南](chrome-web-store.md)。

## 架构

- 扩展页面通过扩展 Service Worker 调用 [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)。Go 助手与 Chrome 通过标准输入输出交换消息，调用系统 Git。页面的连接策略为 `connect-src 'none'`。
- 扩展只申请 `nativeMessaging` 权限。后台只接收自身页面的请求。助手注册清单和程序都校验扩展来源。打开仓库后，Git 操作使用连接内有效的临时仓库 ID。
- 同一版本的多个标签页共用助手，拒绝同一仓库的并发写操作。最后一个标签页关闭且请求处理完毕后断开。中断后请重新检查仓库状态，应用不会自动重放写操作。
- 请求上限为 1 MiB。超过 384 KiB 的结果分块传输，组装后上限为 32 MiB。

| 发行方式 | 助手注册名 | 安装目录 | 示例仓库和最近记录 |
| --- | --- | --- | --- |
| 开发与离线 | `com.gitdeck.helper` | `~/.gitdeck/native-go` | `~/.gitdeck/extension` |
| 商店 | `com.gitdeck.helper.store` | `~/.gitdeck/native-go-store` | `~/.gitdeck/extension-store` |

macOS 注册文件在 `~/Library/Application Support/Google/Chrome/NativeMessagingHosts`，Linux 默认在 `~/.config/google-chrome/NativeMessagingHosts`。Windows 使用 `HKCU\Software\Google\Chrome\NativeMessagingHosts` 下的对应注册名。

## 编辑与代码导航

项目文件和差异编辑共用 `src/documents.jsx` 管理的草稿。CodeMirror 6 在进入项目文件或编辑差异时加载。助手在 `native/files.go` 中读取文件和 Git 快照，保存时核对原始内容摘要，并在仓库根目录约束下替换普通文件。

符号导航先用 Git 查找候选路径，再在扩展的 Web Worker 中用 Tree-sitter 解析候选文本和已打开的草稿。运行时和语法 Wasm 均随扩展打包，无需下载语言服务。新增语法时同步修改 `src/symbols.js` 的扩展名映射、`src/parser.worker.js` 的打包列表和 `test/symbols.test.mjs` 的样例。

升级 `web-tree-sitter` 后应复查 `vite.config.js` 的浏览器构建处理。扩展仅允许本地 Wasm，构建时禁用上游运行时加载 Node 模块及执行内嵌 JavaScript 的分支。商店包测试会检查解析器和 Wasm 资源，浏览器测试会实际执行跨文件导航。

## 测试

如果使用项目内的 Go，在以下命令之前先执行 `export PATH="$PWD/.tools/go/bin:$PATH"`，让终端也能找到 `go`。

界面文案使用简体中文作为键，通过 `t()` 查找 `src/locales` 中的译文。动态内容使用具名占位符，例如 `{branch}`。商店元数据在 `extension/_locales` 中维护。

```sh
npm test
(cd native && go vet ./... && go test ./...)
./node_modules/.bin/playwright-core install chromium --no-shell
npm run test:extension
```

`npm test` 先编译本机助手，再校验译文、消息协议和使用实际 Go 助手的 Git 操作。macOS/Linux 的浏览器测试使用临时 Chromium 配置和本地裸仓库，覆盖助手下载、安装、授权指引、自动重连、仓库操作、多标签页、分块和卸载。
