# GitDeck

在 Chrome 中管理本地 Git 仓库。GitDeck 使用 Manifest V3 扩展、Go 本地助手和系统 Git。界面和静态资源都在扩展内，无需账号、HTTP 服务器或常驻后台服务。支持简体中文、英语、日语和韩语。

## 安装与连接

1. 准备桌面版 Google Chrome 和 Git。使用离线版时，解压 `GitDeck-Chrome.zip` 到长期保留的目录，打开 `chrome://extensions`，启用「开发者模式」，点击「加载已解压的扩展程序」，选中包含 `manifest.json` 的目录。已加载过同一路径时，覆盖构建产物后点击「重新加载」。
2. 点击 GitDeck 图标，再点击「初始化助手」或底栏的「本地助手 未连接」。确认页面预选的操作系统与处理器。支持 macOS、Windows 和 Linux 的 x64 与 ARM64。
3. 点击「下载助手」。离线版内置助手，商店版从 GitHub Releases 下载。「连接详情」中可以核对 ZIP 文件名和 SHA-256。解压后运行 `GitDeck-Setup`，Windows 运行 `GitDeck-Setup.exe`。按当前用户安装即可，无需管理员权限、Node.js 或 Go。
4. 返回 GitDeck。下载后两分钟内会自动检查连接，也可以点击「重新连接」。底栏变绿后，点击连接状态可查看助手版本和检测连接。

### macOS 提示无法验证开发者

当前助手尚未完成 Apple 公证或 Windows 发布者签名。请遵守设备管理策略。仅在确认下载来源和文件完整性后，按 [Apple 指引](https://support.apple.com/zh-cn/guide/mac-help/mh40616/mac)操作。尝试打开后的一小时内，前往「系统设置 → 隐私与安全性 → 安全性」，找到 GitDeck-Setup，点击「仍要打开」，验证身份并确认。若提示文件损坏或含恶意软件，请停止安装。

### 更新、迁移与卸载

关闭 GitDeck 标签页，运行对应版本的安装程序即可更新。原开发版已安装 Go 助手的用户可继续使用。旧的本机 HTTP 入口已移除，原项目仓库可在扩展中重新打开。旧数据不会自动迁移或删除。

在解压目录执行 `./GitDeck-Setup --uninstall`，Windows PowerShell 执行 `.\GitDeck-Setup.exe --uninstall`。扩展可在 Chrome 的扩展管理页移除。助手卸载保留仓库及最近记录。默认支持 Google Chrome 标准用户目录，其他 Chromium 浏览器、自定义用户目录及沙盒环境可能需要额外配置。

## 构建

建议使用 Node.js 22.14 或更高版本和 Git。首次在项目根目录执行 `npm ci`。macOS 可双击「安装 GitDeck 扩展.command」定位加载目录，或双击「构建 Chrome 扩展.command」生成离线包。检测到 Go 后，脚本还会生成并测试正式商店包。

| 命令 | 产物和用途 |
| --- | --- |
| `npm run build:extension` | 生成 `dist-extension/`，用于本地加载 |
| `npm run build` | 生成本地加载目录和 `GitDeck-Chrome.zip`，内含六份助手 |
| `npm run build:draft` | 生成 `GitDeck-Store-Draft.zip`，首次创建商店商品时获取 ID，勿提交审核 |
| `npm run build:store` | 生成 `GitDeck-Store.zip` 和单独发布的商店助手，需要 Go 1.25+ |
| `npm run test:store` | 检查正式包与六份助手的 ID、下载地址和摘要，在 macOS/Linux 临时目录验证注册、握手和卸载 |
| `npm run build:helpers` | 从 `native/` 重建 `helper/packages/` 中的离线助手和校验清单，需要 Go 1.25+ |

商店 ID 与发布仓库配置在 [scripts/store.json](scripts/store.json)。本地构建不会修改当前用户的助手注册或上传文件。向 GitHub 推送与清单版本匹配的 `v*` 标签会触发 [Release 工作流](.github/workflows/release.yml)，发布助手与商店 ZIP。修改助手、协议、开发公钥、版本或示例数据后，先重建离线助手。构建会核对版本、来源、平台和文件摘要。详细步骤见 [Chrome 网上应用店上架指南](docs/chrome-web-store.md) 和 [隐私政策草稿](docs/privacy.md)。

## 架构

- 扩展页面通过扩展 Service Worker 调用 [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)。Go 助手与 Chrome 通过标准输入输出交换消息，调用系统 Git。页面的连接策略为 `connect-src 'none'`。
- 扩展只申请 `nativeMessaging` 权限。后台只接收自身页面的请求。助手注册清单和程序都校验扩展来源。打开仓库后，Git 操作使用连接内有效的临时仓库 ID。
- 同一版本的多个标签页共用助手，拒绝同一仓库的并发写操作。最后一个标签页关闭且请求处理完毕后断开。中断后请重新检查仓库状态，应用不会自动重放写操作。
- 请求上限为 1 MiB。超过 384 KiB 的结果分块传输，组装后上限为 32 MiB。

| 发行方式 | 助手注册名 | 安装目录 | 示例仓库和最近记录 |
| --- | --- | --- | --- |
| 离线 | `com.gitdeck.helper` | `~/.gitdeck/native-go` | `~/.gitdeck/extension` |
| 商店 | `com.gitdeck.helper.store` | `~/.gitdeck/native-go-store` | `~/.gitdeck/extension-store` |

macOS 注册文件在 `~/Library/Application Support/Google/Chrome/NativeMessagingHosts`，Linux 默认在 `~/.config/google-chrome/NativeMessagingHosts`。Windows 使用 `HKCU\Software\Google\Chrome\NativeMessagingHosts` 下的对应注册名。

## 使用

- 首次启动会在数据目录的 `orbit-web` 文件夹创建真实示例仓库，包含示例提交、未提交修改和本地模拟远程。所有示例操作都会保留。
- 点左下角「打开仓库」或按 ⌘ O。可以逐级浏览文件夹，也可以粘贴完整路径。选中子目录会打开所在仓库。左上角仓库菜单可以切换最近打开的项目，或在已有文件夹初始化新仓库。
- 「本地更改」中的勾选框直接操作 Git 暂存区。点文件名查看并排或统一差异。填写提交信息后按 ⌘ Enter，仅提交已暂存内容。如果同一个文件有两部分更改，勾选未暂存的那一项会将剩余修改也加入暂存区。
- 在「提交历史」按 ⌘ F 搜索标题、作者、邮箱或哈希，用上下方向键切换提交。点击右侧文件打开差异。按住 Shift 点击另一条提交，可以比较两次提交。右上角的省略号菜单支持创建标签、拣选和还原提交。
- 在侧栏「搜索分支或标签」中输入名称片段，可以同时筛选本地分支、远程分支和标签。支持输入 `origin/main` 等完整名称，搜索时忽略大小写。按 Esc 清空侧栏搜索。
- 提交历史中的「所有分支」下拉框有独立搜索框，可以直接输入，按上下键选择后用回车确认。选择分支只会筛选历史，不会切换工作区。
- 在右上角「设置 → 界面主题」选择暗色或明亮。切换即时生效，浏览器会保存选择。
- 点击右上角刷新和设置之间的语言图标，选择简体中文、English、日本語或 한국어。默认使用简体中文，切换后立即生效，浏览器会记住选择。助手未连接时也可以切换语言。Chrome 扩展菜单的提示和扩展说明跟随 Chrome 的界面语言。
- 语言设置只影响界面、日期时间和 GitDeck 自身的提示。仓库里的提交信息、分支名、文件内容及 Git 命令的原始输出保留原文。
- 单击分支筛选历史，右键或点击分支旁的省略号切换、合并、比较或删除分支。只提供 Git 的安全删除。拉取使用 `--ff-only`，两端有分叉时请先获取并检查远程分支。推送前可确认远程和目标分支。
- 右键本地或远程分支，选择「与当前分支比较」或「与当前工作区比较」。在比较窗口中可以搜索并切换左右两端。箭头从基准指向目标，点「交换方向」即可反向查看文件状态、增删统计与代码差异。比较不会切换分支或改动暂存区。
- 比较窗口左侧的「变更文件」支持树状和列表两种视图，和提交详情共用同一设置。点文件夹可以展开或折叠，点标题栏的双箭头可全部展开或折叠。交换比较方向不会重置目录或文件选择。
- 「当前工作区」按磁盘上的最终内容计算，包含已暂存和未暂存的修改，也包括未被 Git 忽略的未跟踪文件。在其他编辑器保存后，点比较窗口顶部的刷新按钮重新读取工作区。
- 发生冲突时，进入「本地更改」选择完整的一侧，或在外部编辑器手动处理文件。检查内容后标记为已解决，再完成提交。复杂的变基和中止操作可使用终端处理。
- 贮藏会包含未跟踪的文件。应用贮藏后仍保留原记录，确认无误后可手动删除。

## 本地数据及边界

请只打开可信仓库。应用沿用系统 Git 的身份、凭据助手、SSH 配置和 Git 钩子。远程操作需要本机已经配置好凭据，应用不会弹出终端密码输入框。打开真实项目后，暂存、提交、回滚、同步等操作会直接影响对应仓库。

助手在数据目录保存示例仓库和 `recent.json`，可通过 `GITDECK_HOME` 覆盖数据目录。界面偏好存储在浏览器本地，提交消息草稿保存在当前标签页会话。两个发行版本访问同一真实仓库时共享 Git 状态，请避免同时写入。

历史默认加载 250 条，最多展示 5000 条。搜索在最近 15000 条提交中匹配。合并提交按第一父提交展示差异，重命名按删除和新增显示。二进制文件和超过 2 MB 的补丁不提供逐行预览。

## 开发与测试

界面文案使用简体中文作为键，通过 `t()` 查找 `src/locales` 中的译文。动态内容使用具名占位符，例如 `{branch}`。商店元数据在 `extension/_locales` 中维护。

```sh
npm test
(cd native && go vet ./... && go test ./...)
./node_modules/.bin/playwright-core install chromium --no-shell
npm run test:extension
```

`npm test` 校验译文、消息协议和使用实际 Go 助手的 Git 操作。macOS/Linux 的浏览器测试使用临时 Chromium 配置和本地裸仓库，覆盖助手下载、安装、授权指引、自动重连、仓库操作、多标签页、分块和卸载。
