# GitDeck 开发指南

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

商店 ID 与发布仓库配置在 [scripts/store.json](../scripts/store.json)。本地构建不会修改当前用户的助手注册或上传文件。向 GitHub 推送与清单版本匹配的 `v*` 标签会触发 [Release 工作流](../.github/workflows/release.yml)，发布助手与商店 ZIP。修改助手、协议、开发公钥、版本或示例数据后，先重建离线助手。构建会核对版本、来源、平台和文件摘要。详细步骤见 [Chrome 网上应用店上架指南](chrome-web-store.md) 和 [隐私政策草稿](privacy.md)。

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

## 开发与测试

界面文案使用简体中文作为键，通过 `t()` 查找 `src/locales` 中的译文。动态内容使用具名占位符，例如 `{branch}`。商店元数据在 `extension/_locales` 中维护。

```sh
npm test
(cd native && go vet ./... && go test ./...)
./node_modules/.bin/playwright-core install chromium --no-shell
npm run test:extension
```

`npm test` 校验译文、消息协议和使用实际 Go 助手的 Git 操作。macOS/Linux 的浏览器测试使用临时 Chromium 配置和本地裸仓库，覆盖助手下载、安装、授权指引、自动重连、仓库操作、多标签页、分块和卸载。
