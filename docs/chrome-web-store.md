# GitDeck 商店发布指南

当前商品 ID 为 `pahkamombhgmagoecfkjajakcmllgecc`，发布仓库为 `Cuishibing/gitdeck`。两项都在 [scripts/store.json](../scripts/store.json) 中配置。操作已有商品时无需再上传草稿。扩展与 Go 助手会分别核对商品 ID，[Native Messaging 注册清单](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)只允许该商品的来源。

| 文件 | 用途 |
| --- | --- |
| `GitDeck-Store.zip` | 正式包，上传到开发者后台已有商品的「软件包」页面 |
| `release/v1.1.0/` | 单独发布六个安装 ZIP、`index.json`、`SHA256SUMS` |
| `GitDeck-Chrome.zip` | 本地离线安装包，使用开发 ID，勿上传商店 |
| `GitDeck-Store-Draft.zip` | 已完成首次建档，仅供新建商品时获取 ID，勿提交审核 |

## 1. 构建正式包

准备 Node.js 22.14 或更高版本、Git 和 Go 1.25+。在项目根目录运行以下命令。

```sh
npm ci
npm run build:store
npm run test:store
```

扩展版本见 `extension/manifest.json`，助手版本见 `extension/protocol.js`。商店包会移除开发公钥，并写入推荐助手的下载地址和 SHA-256。

- **同时发布扩展和助手**　将扩展版本和 `HELPER_VERSION` 设为同一新版本，例如 `1.1.0`。脚本从本地编译六个安装包。若旧助手缺少必要接口，同步提高 `MIN_HELPER_VERSION`。仅修复助手缺陷时可保留原最低版本，让兼容用户自行选择是否更新。
- **只更新扩展**　例如将扩展从 `1.1.0` 提升至 `1.1.1`，保持推荐助手为已发布的 `1.1.0`。脚本从 `v1.1.0` 的 Release 读取并验证 `index.json`。新标签 `v1.1.1` 只发布商店 ZIP，用户仍从 `v1.1.0` 下载助手。不要删除或替换旧附件。

当前构建没有配置 Apple 开发者签名、公证或 Windows 发布者签名。建议公开分发前完成这些步骤。接入签名时，应在 `scripts/build-helpers.mjs` 压缩及计算摘要之前签名。

## 2. 发布并检查下载

### 通过 GitHub Actions 发布

[工作流](../.github/workflows/release.yml)随源码维护。先确认要发布的提交已包含工作流和本版本的全部更改。准备公开发布时，在该提交上执行以下命令。推送标签将触发 GitHub Release，不会向 Chrome 商店提交审核。

```sh
git tag v1.1.0
git push origin refs/tags/v1.1.0
```

工作流校验仓库名、标签和清单版本，执行 Git、Go 及商店包测试，使用 [GitHub CLI](https://cli.github.com/manual/gh_release_create) 在同一仓库创建 Release。构建任务只读，发布任务使用 GitHub 提供的 `contents: write` 权限。不会覆盖已有 Release。工作流进入默认分支后也可手动触发，只构建和测试，产物在 Actions 页下载。手动构建下载的归档需先解压一层。

### 手动发布

仅更新扩展时只上传 `GitDeck-Store.zip`。同时发布助手时，在 [GitHub Releases](https://github.com/Cuishibing/gitdeck/releases) 创建同一版本的发布，把 `release/v1.1.0/` 内八个文件作为独立附件上传，保留文件名。手动与自动发布只选一种，勿对同一标签重复发布。

### 审核前检查

- 公开访问由仓库所有者管理。私有仓库下的 Release 无法供普通商店用户下载。若要将整个仓库公开，请先检查所有将公开的分支、历史提交和文件。
- 在未登录窗口中访问 `https://github.com/Cuishibing/gitdeck/releases/download/v1.1.0/GitDeck-Setup-darwin-arm64.zip`，确认下载到真实 ZIP。其余五份安装包按相同规则下载。工作流对公开仓库自动检查六份下载。若在发布之后才开放访问，请重新检查。
- 下载六份 ZIP 和 `SHA256SUMS` 到同一目录，执行 `shasum -a 256 -c SHA256SUMS`。比对扩展「连接详情」展示的对应摘要。
- 在 [Chrome 开发者后台](https://chrome.google.com/webstore/devconsole/)打开上述 ID 的商品，上传正式 `GitDeck-Store.zip` 替换草稿。使用 Actions 发布时，从该次 Release 下载同名文件再上传。请勿上传整个 Actions 归档。

## 3. 测试安装

在测试环境实际点击下载、核对文件、安装、重连，使用示例仓库验证提交历史、代码差异和分支切换。开发版和商店版可以并存，首次使用各自安装一次助手。切勿把未设置商品公钥的 `dist-store` 直接当成商店身份来测试，Chrome 会为解压目录生成不同 ID。

若要在审核前模拟商店 ID，按 [Chrome 公钥说明](https://developer.chrome.com/docs/extensions/reference/manifest/key)在商品「软件包」中复制公钥。复制一份 `dist-store` 到临时目录，只在副本的 `manifest.json` 增加去掉首尾标记和换行的 `key` 值。加载副本并确认扩展 ID 等于商品 ID。上传仍使用脚本生成的原始 ZIP。

## 4. 填写商品资料

- 建议选择开发者工具分类。准备支持邮箱、商品描述和支持页面。[图标](../extension/icon.png)为 128×128。可直接使用[提交历史](store/history.png)和[代码差异](store/diff.png)两张示例仓库截图。[官方素材规格](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)要求 1 至 5 张 1280×800 或 640×400 截图，440×280 小宣传图可选。
- 将[隐私政策草稿](privacy.md)与实际发行方式、联系方式核对后发布到公开、稳定、无需登录的 HTTPS 页面。后台填写此 URL。发布标签并开放仓库后，可以在未登录窗口核对 `https://github.com/Cuishibing/gitdeck/blob/v1.1.0/docs/privacy.md`。确认页面可访问、内容和支持邮箱准确后再使用。
- 按[隐私字段说明](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)和[用户数据问答](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)申报本地处理的仓库路径、文件内容、作者姓名和邮箱等信息，并说明下载助手与 Git 远程操作的网络边界。仅在本地处理的数据也要披露。按实际版本核对每一项声明。

### 商品描述示例

> GitDeck 在 Chrome 中提供本地 Git 仓库的图形界面。查看提交图，搜索分支和标签，比较两个分支或与工作区双向比较，按文件树浏览差异，暂存、提交、贮藏并同步更改。支持简体中文、英语、日语、韩语及明暗主题。
>
> 需要桌面版 Chrome、系统 Git 和单独安装的 GitDeck 本地助手。首次打开后可下载 macOS、Windows 或 Linux 的 x64 或 ARM64 版本。无需 GitDeck 账号。仓库操作在本机执行，远程同步使用你配置的 Git 服务。

### English listing

> Manage local Git repositories from Chrome. Browse a commit graph, search branches and tags, compare revisions or the working tree in either direction, and review changes in a file tree. Stage files, commit, stash, fetch, pull and push using your system Git configuration.
>
> GitDeck requires desktop Chrome, Git and a separate local helper. The setup screen links to GitHub Releases for macOS, Windows and Linux on x64 and ARM64. No GitDeck account is required. Choose English, Simplified Chinese, Japanese or Korean and a light or dark theme.

### 单一用途与权限理由

**单一用途**　提供图形化界面，管理用户在本机选择的 Git 仓库。

**nativeMessaging**　扩展通过 Chrome 标准消息通道把预定义操作交给本机 Go 助手，由助手调用系统 Git 并返回历史、状态和差异。扩展无网站访问权限，不注入网页脚本。扩展内执行的 JavaScript 全部随包提供。配套助手由用户单独下载、安装并在操作系统中运行。

**Single purpose**　Manage local Git repositories selected by the user through a graphical interface.

**Permission justification**　GitDeck uses nativeMessaging to send predefined repository operations to the locally installed GitDeck helper. The helper invokes system Git and returns results such as history, file status and diffs. All extension scripts are bundled locally. The user downloads and installs the native application separately. The extension has no host permissions or content scripts.

### 英文审核测试说明

> GitDeck requires desktop Chrome, Git on PATH and a separate GitDeck native helper. No sign-in or private repository is needed. Open GitDeck from the toolbar. Use the language menu at the top right to select English. Choose “Set up helper”, download the suggested ZIP from GitHub Releases, extract it and run GitDeck-Setup (GitDeck-Setup.exe on Windows). Return to the extension and reconnect. The helper uses Chrome Native Messaging and invokes system Git.
>
> A sample repository named orbit-web opens on first use. Select a commit, review its changed files and inspect a diff. Open the context menu for develop to compare it with the working tree. The sample remote is local. Close GitDeck and run the extracted installer with --uninstall to remove the helper.

> Version 1.1.0 uses an independent Go helper. The macOS build is not notarized and the Windows build has no publisher signature. See [the v1.1.0 release](https://github.com/Cuishibing/gitdeck/releases/tag/v1.1.0) for the installers and SHA256SUMS. Follow your device policies and verify the download before running it.

提交审核时先核实上面链接可用、签名说明准确。若 macOS 提示无法验证开发者，请参考 [Apple 指引](https://support.apple.com/zh-cn/guide/mac-help/mh40616/mac)，遵守设备管理策略。

## 5. 提交与更新

在[分发设置](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution)中选择范围。建议先选择 Private，添加受信任的测试用户。Unlisted 允许知道链接的人访问，Public 可公开检索。按[发布流程](https://developer.chrome.com/docs/webstore/publish)提交审核，可关闭审核通过后自动发布的选项，待验证后手动发布。更改分发范围时按后台要求重新提交。

后续更新沿用同一商品 ID，按[打包要求](https://developer.chrome.com/docs/webstore/prepare)递增 `extension/manifest.json` 版本，检查推荐助手和最低兼容版本，从第 1 步开始重新构建、发布对应标签和替换商品包。保留旧版下载地址。同步更新离线包时运行 `npm run build`，脚本会自动编译离线助手。
