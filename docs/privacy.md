# GitDeck 隐私政策

本政策适用于 GitDeck Chrome 扩展及配套的 GitDeck 本地助手。

## 我们如何使用数据

GitDeck 帮助你在本机管理 Git 仓库。它无需 GitDeck 账号，不接入广告、分析或遥测服务，不出售用户数据，也不会将源代码、提交记录或本地路径上传给 GitDeck 开发者。

- 检测 Git 时，助手在本机检查 PATH 和常用安装目录，读取 Git 版本并向扩展显示搜索目录及可执行文件路径。
- 浏览和打开仓库时，助手读取本机目录名、仓库路径及 Git 状态。启动时可重新打开上次访问的仓库。首次使用会创建一个保存在本机的示例仓库。
- 查看历史、比较与操作仓库时，GitDeck 处理所需的文件内容、差异、提交消息、作者姓名与邮箱、分支、标签和远程信息。暂存、提交、合并等操作会按你的指令修改仓库。
- 项目文件、搜索、代码导航和逐行追溯在本机处理文件内容。编辑草稿保留在当前页面内存中。点击保存会写入本地工作区。选择在外部编辑器中打开时，助手将文件路径和行号交给所选应用。
- 初始化助手时，扩展使用 Chrome 提供的操作系统与处理器类型推荐安装包。扩展使用 nativeMessaging 权限与本机助手通信，助手使用系统 Git。GitDeck 不读取网页内容或浏览历史。

## 网络和第三方

商店版点击「下载助手」时，浏览器会向 GitHub Releases 请求所选安装包。GitHub 及其文件分发服务会收到下载请求所需的 IP 地址、浏览器信息和文件名。离线版从本地扩展包读取安装文件。点击安装指南会在浏览器中访问 Git 官网或 Apple 支持网站。这些服务按各自的隐私政策处理访问数据。

执行获取、拉取、推送等操作时，系统 Git 根据仓库配置连接远程服务。推送可能向该服务发送源代码、提交历史、作者信息和分支。身份验证由本机 Git、SSH 或系统凭据助手处理。GitDeck 不另行保存 Git 密码或私钥。系统 Git 的钩子、过滤器及其他用户配置的程序也可能访问文件或网络。请仅打开可信仓库。

## 保留与删除

- 扩展在浏览器本地保存语言、主题和界面偏好，提交信息草稿保存在标签页会话中。可以通过清除扩展存储移除偏好，结束会话清除草稿。
- 助手在用户目录的 `~/.gitdeck/extension-store` 下保存示例仓库 `orbit-web` 和最多 15 条最近仓库路径 `recent.json`。离线版默认目录为 `~/.gitdeck/extension`。如果配置了 `GITDECK_HOME`，以指定目录为准。
- 关闭 GitDeck 标签页后可单独删除最近记录文件。示例仓库如有需要保留的更改，请备份后再移除。真实仓库及远程仓库的提交记录须由仓库所有者自行管理。
- 在 Chrome 中移除扩展后，助手可通过解压目录中的 `./GitDeck-Setup --uninstall` 或 Windows 的 `.\GitDeck-Setup.exe --uninstall` 单独卸载。卸载不会删除仓库和最近记录。

## 联系方式

如有隐私问题，可通过 Chrome 网上应用店 GitDeck 商品页所列的开发者支持邮箱联系开发者。请勿在问题描述中附带私钥、密码、访问令牌或未经授权的代码。

---

# GitDeck Privacy Policy

This policy covers the GitDeck Chrome extension and its companion native helper.

## Data and purpose

GitDeck manages local Git repositories. No GitDeck account is required. GitDeck uses no advertising, analytics or telemetry services. It does not sell user data or send your source code, commit history or local paths to the developer.

To locate Git, the helper checks PATH and common installation directories on your device. It displays the Git version, directories searched and executable paths in the extension.

The local helper reads directory names and repository paths to let you browse and open projects. GitDeck may reopen your most recent project and creates a sample repository on first use. To display history, compare files and carry out Git operations, it processes file contents, diffs, commit messages, author names and email addresses, branches, tags and remote configuration. Operations such as staging, committing and merging modify the selected repository at your direction.

File browsing, search, code navigation and line history process file contents locally. Unsaved edits stay in page memory. Saving writes to your working tree. If you choose to open a file in an external editor, the helper passes the path and line number to that application.

Chrome reports the operating system and processor architecture so the setup screen can suggest an installer. The extension uses nativeMessaging to communicate with the helper, which invokes system Git. GitDeck does not read your browsing history or the content of web pages.

## Network connections

When you select Download Helper in the store edition, your browser requests the selected file from GitHub Releases. GitHub and its delivery providers receive ordinary download information including your IP address, browser information and the requested file name. The offline edition includes the installer locally. Following an installation guide opens the Git website or Apple Support in your browser. These services apply their own privacy policies.

Fetch, pull and push use the Git remotes you configure. A push can send code, commits, branch names and author information to your remote provider. Authentication uses your local Git, SSH or credential helper. GitDeck does not keep separate copies of Git passwords or private keys. Hooks, filters and other programs in your Git configuration can also access files and the network. Only open repositories you trust.

## Retention and removal

Chrome stores preferences such as language and theme locally. Draft commit messages use tab session storage. Clear extension storage to remove preferences and end the tab session to remove drafts.

The helper retains up to 15 recent repository paths in `recent.json` and the sample repository in `orbit-web`. The default location is `~/.gitdeck/extension-store` or `~/.gitdeck/extension` for offline installations, unless you set `GITDECK_HOME`. After closing GitDeck you can delete the recent file or remove the sample after backing up any work you wish to keep. Repository owners control the retention of commits in their own local and remote repositories.

Remove GitDeck in Chrome and run the extracted installer with `--uninstall` to remove the native helper separately. Uninstalling preserves repositories and recent paths.

## Contact

For privacy questions, contact the developer using the support email on the GitDeck Chrome Web Store listing. Do not send credentials, private keys, access tokens or confidential code.
