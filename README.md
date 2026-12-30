# GitDeck

一个在 Chrome 中运行的 Git 客户端，支持简体中文、英语、日语和韩语。扩展版内置完整的 React 界面和静态资源，通过 Chrome Native Messaging 调用本机 Git。无需启动 HTTP 服务，也无需注册 GitDeck 账号。原有的本地 HTTP 版仍可单独启动。

## 安装 Chrome 扩展版

使用已打包的扩展需要 Google Chrome 和系统 Git。首次安装需运行一次本地安装程序，之后 Chrome 会按需启动助手。用户无需安装 Node.js 或 Go。

1. 解压 `GitDeck-Chrome.zip` 到准备长期保留的文件夹。在 `chrome://extensions` 打开「开发者模式」，点击「加载已解压的扩展程序」，选择含有 `manifest.json` 的目录。已有本项目的扩展可以用新构建覆盖原目录后点击「重新加载」。
2. 点击 GitDeck 扩展图标。首次打开时点击「初始化助手」或底栏的「本地助手 未连接」。页面会按 Chrome 报告的系统和处理器预选对应安装包。可手动切换 macOS、Windows、Linux 的 x64 或 ARM64 版本。
3. 点击「下载助手」。解压下载的 ZIP，打开 `GitDeck-Setup`（Windows 为 `GitDeck-Setup.exe`），按系统提示确认。请使用当前账户运行，无需以管理员身份启动。页面「连接详情」会列出文件名和 SHA-256。
4. 返回 GitDeck，页面在下载后的两分钟内自动检测连接。也可以随时点击「重新连接」。底栏显示绿色「已连接」后，点击状态可查看助手类型、版本（Go 版）并检测连接。

所有安装包都在扩展内，下载助手时无需访问外部服务器。当前为开发者分发版，尚未进行 Apple 公证或 Windows 发布者签名，系统可能阻止运行。请核实来源并遵循所在组织的安装策略。默认支持 Google Chrome 标准用户数据目录，其他 Chromium 浏览器、自定义用户数据目录和沙盒发行版可能需要单独配置。

### 更新与卸载

关闭所有 GitDeck 标签页，运行新版安装程序即可更新。要移除 Go 助手，在解压目录的终端运行 `./GitDeck-Setup --uninstall`，Windows PowerShell 使用 `.\GitDeck-Setup.exe --uninstall`。Chrome 扩展可在扩展管理页移除。助手卸载会保留仓库与最近记录。

旧版 Node.js 助手仍然可用。macOS、Linux 的开发者可用 `npm run helper:install` 或 `npm run helper:uninstall` 单独管理旧助手。若已有旧助手，可以关闭 GitDeck 标签页，直接运行对应平台的 Go 安装程序切换注册。原 Node.js 文件会保留，两个版本共用扩展版数据目录。

### 数据如何传输

- 扩展页面 → 扩展后台 Service Worker → 本地 Go 助手（兼容原 Node.js 助手）→ 系统 Git。页面仅加载扩展包内的资源，禁止直接发起网络连接。拉取、推送等远程操作仍由 Git 访问配置的远程仓库。
- 扩展只申请 `nativeMessaging` 权限。后台只接收本扩展页面的请求，助手清单仅允许本项目固定的扩展 ID。助手仅接收预定义操作。打开仓库后，后续 Git 请求使用助手分配的临时仓库 ID。
- 同一浏览器配置下的多个标签页共用助手。同一仓库有写操作时会拒绝新的写操作。最后一个标签页关闭并处理完待办请求后，后台断开助手连接。连接异常时不会自动重放写操作，请重新连接后先检查仓库状态。
- 请求最多 1 MiB。超过 384 KiB 的结果按字节分块传输，组装后总大小上限为 32 MiB。
- Go 助手部署在 `~/.gitdeck/native-go`，旧 Node.js 助手位于 `~/.gitdeck/native-host`。注册文件名为 `com.gitdeck.helper.json`，macOS 位于 `~/Library/Application Support/Google/Chrome/NativeMessagingHosts`，Linux 默认位于 `~/.config/google-chrome/NativeMessagingHosts`。Windows 使用当前用户的 `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.gitdeck.helper`。详见 [Chrome Native Messaging 文档](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)。

## 启动本地 HTTP 版

在这台 Mac 上双击 `GitDeck.app`，会打开独立的 Chrome 窗口。可以把应用复制到「应用程序」文件夹。启动器内置了构建好的页面和后端代码，使用本机安装的 Node.js、Git 和 Google Chrome。

也可以双击 `启动GitDeck.command` 从源码构建，或在项目根目录执行以下命令。

```sh
npm ci
npm start
```

默认地址为 [http://127.0.0.1:4317](http://127.0.0.1:4317)。启动时会复用已在该端口运行的 GitDeck。修改源码后请先停止原服务。关闭窗口后服务仍在运行，点右上角「设置 → 停止本地服务」可退出。前台运行时也可以在终端按 Ctrl+C。

## 使用

- 首次启动会在数据目录的 `orbit-web` 文件夹创建真实示例仓库，包含示例提交、未提交修改和本地模拟远程。所有示例操作都会保留。
- 点左下角「打开仓库」或按 ⌘ O。可以逐级浏览文件夹，也可以粘贴完整路径。选中子目录会打开所在仓库。左上角仓库菜单可以切换最近打开的项目，或在已有文件夹初始化新仓库。
- 「本地更改」中的勾选框直接操作 Git 暂存区。点文件名查看并排或统一差异。填写提交信息后按 ⌘ Enter，仅提交已暂存内容。如果同一个文件有两部分更改，勾选未暂存的那一项会将剩余修改也加入暂存区。
- 在「提交历史」按 ⌘ F 搜索标题、作者、邮箱或哈希，用上下方向键切换提交。点击右侧文件打开差异。按住 Shift 点击另一条提交，可以比较两次提交。右上角的省略号菜单支持创建标签、拣选和还原提交。
- 在侧栏「搜索分支或标签」中输入名称片段，可以同时筛选本地分支、远程分支和标签。支持输入 `origin/main` 等完整名称，搜索时忽略大小写。按 Esc 清空侧栏搜索。
- 提交历史中的「所有分支」下拉框有独立搜索框，可以直接输入，按上下键选择后用回车确认。选择分支只会筛选历史，不会切换工作区。
- 在右上角「设置 → 界面主题」选择暗色或明亮。切换即时生效，浏览器会保存选择。
- 点击右上角刷新和设置之间的语言图标，选择简体中文、English、日本語或 한국어。默认使用简体中文，切换后立即生效，扩展版和 HTTP 版分别记住选择。助手未连接时也可以切换语言。Chrome 扩展菜单的提示和扩展说明跟随 Chrome 的界面语言。
- 语言设置只影响界面、日期时间和 GitDeck 自身的提示。仓库里的提交信息、分支名、文件内容及 Git 命令的原始输出保留原文。
- 单击分支筛选历史，右键或点击分支旁的省略号切换、合并、比较或删除分支。只提供 Git 的安全删除。拉取使用 `--ff-only`，两端有分叉时请先获取并检查远程分支。推送前可确认远程和目标分支。
- 右键本地或远程分支，选择「与当前分支比较」或「与当前工作区比较」。在比较窗口中可以搜索并切换左右两端。箭头从基准指向目标，点「交换方向」即可反向查看文件状态、增删统计与代码差异。比较不会切换分支或改动暂存区。
- 比较窗口左侧的「变更文件」支持树状和列表两种视图，和提交详情共用同一设置。点文件夹可以展开或折叠，点标题栏的双箭头可全部展开或折叠。交换比较方向不会重置目录或文件选择。
- 「当前工作区」按磁盘上的最终内容计算，包含已暂存和未暂存的修改，也包括未被 Git 忽略的未跟踪文件。在其他编辑器保存后，点比较窗口顶部的刷新按钮重新读取工作区。
- 发生冲突时，进入「本地更改」选择完整的一侧，或在外部编辑器手动处理文件。检查内容后标记为已解决，再完成提交。复杂的变基和中止操作可使用终端处理。
- 贮藏会包含未跟踪的文件。应用贮藏后仍保留原记录，确认无误后可手动删除。

## 本地数据及边界

请只打开可信仓库。应用沿用系统 Git 的身份、凭据助手、SSH 配置和 Git 钩子。远程操作需要本机已经配置好凭据，应用不会弹出终端密码输入框。打开真实项目后，暂存、提交、回滚、同步等操作会直接影响对应仓库。

扩展版的默认数据目录为 `~/.gitdeck/extension`，HTTP 版为 `~/.gitdeck`。两者分别保存示例仓库和 `recent.json`，打开同一真实项目时共享该项目的 Git 状态。界面偏好保存在浏览器本地，未提交的消息草稿保存在当前标签页会话中。可用 `GITDECK_HOME` 指定其他数据目录。`PORT` 仅用于 HTTP 版，Mac 应用启动日志在 `~/.gitdeck/launcher.log`。

历史默认加载 250 条，最多展示 5000 条。搜索在最近 15000 条提交中匹配。合并提交按第一父提交展示差异，重命名按删除和新增显示。二进制文件和超过 2 MB 的补丁不提供逐行预览。

## 开发与测试

界面文案以简体中文为键，通过 `t()` 查找 `src/locales` 下的译文。动态内容使用具名占位符，例如 `{branch}`。Chrome 扩展元数据在 `extension/_locales` 中维护。`npm test` 会检查界面和应用错误的译文覆盖以及各语言的占位符。

源码构建使用 Node.js 22.14 和 Git。先运行 `npm ci`，再运行 `npm run build:extension` 生成 `dist-extension`，或在 macOS 双击 `安装 GitDeck 扩展.command`。这些步骤不会注册助手。运行 `npm run pack:extension` 生成可分发的 `GitDeck-Chrome.zip`。

`native/` 是 Go 助手源码。构建扩展会校验 `helper/packages/` 中的预编译包。修改助手、协议、扩展 ID、版本或示例数据后，在已安装 Go 1.25+ 和 zip 的 macOS/Linux 上执行 `npm run build:helpers` 重新生成六个安装包及校验清单。助手使用 Go 标准库和 Windows 注册表模块，运行时直接调用系统 Git。

```sh
npm test
npm run build:extension
./node_modules/.bin/playwright-core install chromium --no-shell
npm run test:extension
npm run test:helper
(cd native && go test ./...)
npm run test:browser
npm run pack:mac
```

测试使用临时 Git 仓库和本地裸仓库。`build:extension` 只构建扩展，不注册助手。`test:extension` 使用独立的 Chromium 临时配置和临时 Node.js 助手，覆盖缺少助手、重新连接、多标签页、大文件分块及 Git 操作。`test:helper` 还会在 macOS/Linux 上从扩展内下载并解压本机 Go 安装包，在临时用户目录安装、自动重连、执行同一流程并卸载。`test:browser` 使用 Chrome 验证 HTTP 版。打包命令仅适用于 macOS，生成本机签名的 HTTP 版 GitDeck.app。要手动运行 HTTP 构建结果，可先执行 `npm run build`，再执行 `npm run serve`。
