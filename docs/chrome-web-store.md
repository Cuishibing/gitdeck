# GitDeck 首次上架 Chrome 网上应用店

商店版使用独立的扩展 ID。首次上架先上传草稿获得 ID，再为这个 ID 编译助手和正式扩展。Chrome 的 [Native Messaging 注册清单](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)要求列出明确允许的扩展来源，GitDeck 助手还会在启动时复核来源。

| ZIP | 用途 |
| --- | --- |
| `GitDeck-Chrome.zip` | 手动解压加载，内置六个平台安装包，使用开发 ID，勿上传商店 |
| `GitDeck-Store-Draft.zip` | 仅首次创建商品时上传，版本 0.0.0.1，获取 ID 后替换，勿提交审核 |
| `GitDeck-Store.zip` | 绑定真实商品 ID 的正式构建，首次版本 1.0.0，上传同一商品供审核 |

## 1. 创建商品并取得 ID

用长期维护项目的 Google 账号开启[两步验证](https://developer.chrome.com/docs/webstore/program-policies/two-step-verification)，登录[开发者后台](https://chrome.google.com/webstore/devconsole/)，按[注册说明](https://developer.chrome.com/docs/webstore/register)确认开发者邮箱、接受协议并支付一次性注册费。

项目根目录执行以下命令，或在 macOS 双击「构建 Chrome 扩展.command」。已有草稿包时可直接上传。

```sh
npm ci
npm run build:draft
```

在后台点击「添加新商品」，上传 `GitDeck-Store-Draft.zip`。留在草稿状态，复制商品的 32 位扩展 ID，由 a 至 p 的小写字母组成。已有商店商品直接复用其 ID，跳过创建步骤。

## 2. 构建正式包并发布助手

准备 Node.js 22.14、Git 和 Go 1.25 或更高版本。在项目根目录把引号内的文字替换为实际 ID。

```sh
STORE_ID="在这里粘贴商品ID"
npm run build:store -- "$STORE_ID"
```

脚本移除本地开发公钥并使用 `extension/manifest.json` 中的版本。它构建六份只允许该商品 ID 的助手，校验 SHA-256，生成项目根目录的 `GitDeck-Store.zip`。商店包只包含扩展代码和静态资源，用户主动下载并运行独立助手。这样便于单独审核和分发，不代表商店已批准此方案。

1. 找到命令输出的 `release/helper-v1.0.0-商品ID/`。在 [GitHub Releases](https://github.com/Cuishibing/gitdeck/releases) 创建发布，**标签名与该目录名完全一致**，包括版本号和实际 ID。选择对应源码提交，上传目录里的六个 ZIP 和 `index.json`，保留原文件名，不要再套一层 ZIP。
2. 确认发布和下载链接无需登录即可访问。默认路径为 `https://github.com/Cuishibing/gitdeck/releases/download/标签名/文件名`。若该仓库私有，请在 `scripts/build-extension.mjs` 中改成可公开下载的 GitHub 仓库后重新构建，并同步更新相关说明。无需公开私有项目源码来完成下载托管。
3. 公开分发前建议完成 macOS Developer ID 签名和公证、Windows 代码签名。当前脚本没有配置发布者证书。若接入签名，请在 `scripts/build-helpers.mjs` 中打包与计算摘要之前完成，避免用户下载的 ZIP 与扩展展示的 SHA-256 不符。
4. 回到**同一商品**的「软件包」页，上传 `GitDeck-Store.zip` 替换草稿，核对版本及权限。不要把助手、截图、私钥或源码目录放进上传包。

## 3. 测试安装

在测试环境实际点击下载、核对文件、安装、重连，使用示例仓库验证提交历史、代码差异和分支切换。开发版和商店版可以并存，首次使用各自安装一次助手。切勿把未设置商品公钥的 `dist-store` 直接当成商店身份来测试，Chrome 会为解压目录生成不同 ID。

若要在审核前模拟商店 ID，按 [Chrome 公钥说明](https://developer.chrome.com/docs/extensions/reference/manifest/key)在商品「软件包」中复制公钥。复制一份 `dist-store` 到临时目录，只在副本的 `manifest.json` 增加去掉首尾标记和换行的 `key` 值。加载副本并确认扩展 ID 等于商品 ID。上传仍使用脚本生成的原始 ZIP。

## 4. 填写商品资料

- 建议选择开发者工具分类。准备支持邮箱、商品描述和支持页面。[图标](../extension/icon.png)为 128×128。可直接使用[提交历史](store/history.png)和[代码差异](store/diff.png)两张示例仓库截图。[官方素材规格](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)要求 1 至 5 张 1280×800 或 640×400 截图，440×280 小宣传图可选。
- 将[隐私政策草稿](privacy.md)与实际发行方式、联系方式核对后发布到公开、稳定、无需登录的 HTTPS 页面。后台填写此 URL。如用 GitHub 页面，请确认访问者能直接阅读。不要填本地文件地址。
- 按[隐私字段说明](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)和[用户数据问答](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)申报本地处理的仓库路径、文件内容、作者姓名和邮箱等信息，并说明下载助手与 Git 远程操作的网络边界。仅在本地处理的数据也要披露。按实际版本核对每一项声明。

### 商品描述示例

> GitDeck 在 Chrome 中提供本地 Git 仓库的图形界面。查看提交图，搜索分支和标签，比较两个分支或与工作区双向比较，按文件树浏览差异，暂存、提交、贮藏并同步更改。支持简体中文、英语、日语、韩语及明暗主题。
>
> 需要桌面版 Chrome、系统 Git 和单独安装的 GitDeck 本地助手。首次打开后可下载 macOS、Windows 或 Linux 的 x64 或 ARM64 版本。无需 GitDeck 账号。仓库操作在本机执行，远程同步使用你配置的 Git 服务。

### 单一用途与权限理由

**单一用途**　提供图形化界面，管理用户在本机选择的 Git 仓库。

**nativeMessaging**　扩展通过 Chrome 标准消息通道把预定义操作交给本机 Go 助手，由助手调用系统 Git 并返回历史、状态和差异。扩展无网站访问权限，不注入网页脚本。扩展内执行的 JavaScript 全部随包提供。配套助手由用户单独下载、安装并在操作系统中运行。

### 英文审核测试说明

> GitDeck requires desktop Chrome, Git on PATH and a separate GitDeck native helper. No sign-in or private repository is needed. Open GitDeck from the toolbar. Use the language menu at the top right to select English. Start helper setup, download the suggested ZIP from GitHub Releases, extract it and run GitDeck-Setup (GitDeck-Setup.exe on Windows). Return to the extension and reconnect. The helper uses Chrome Native Messaging and invokes system Git.
>
> A sample repository named orbit-web opens on first use. Select a commit, review its changed files and inspect a diff. Open the context menu for develop to compare it with the working tree. The sample remote is local. Close GitDeck and run the extracted installer with --uninstall to remove the helper.

如当前版本未完成签名，请在测试说明中如实注明，并提供版本对应的公开下载地址和校验清单。若 macOS 提示无法验证开发者，请参考 [Apple 指引](https://support.apple.com/zh-cn/guide/mac-help/mh40616/mac)，遵守设备管理策略。

## 5. 提交与更新

在[分发设置](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution)中选择范围。建议先选择 Private，添加受信任的测试用户。Unlisted 允许知道链接的人访问，Public 可公开检索。按[发布流程](https://developer.chrome.com/docs/webstore/publish)提交审核，可关闭审核通过后自动发布的选项，待验证后手动发布。更改分发范围时按后台要求重新提交。

后续更新沿用同一商品 ID，按[打包要求](https://developer.chrome.com/docs/webstore/prepare)递增 `extension/manifest.json` 版本，从第 2 步开始重新构建、发布对应标签和替换商品包。保留旧版下载地址。同步更新离线包时先运行 `npm run build:helpers`，再运行 `npm run build`。
