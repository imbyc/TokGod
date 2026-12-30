# 开发与本地构建

Mac 使用 `macos/` 中的 AppKit、Core Animation 和 SwiftUI；Windows 使用 `desktop/` 中的 Tauri 2、Rust、React 和 TypeScript。本地界面打入应用，通过受限的进程通信调用随包编译的统计引擎。日常使用不要求另装 Bun、启动 HTTP 服务或打开浏览器。托盘左键打开主窗口，右键打开设置或退出。关闭窗口后继续扫描。

构建需要 Bun 1.3.11、Rust stable 和目标平台的编译依赖（Windows 安装 MSVC C++ Build Tools 与 WebView2，Mac 安装 Xcode 及命令行工具）。在对应平台执行：

```sh
bun install --frozen-lockfile
bun test test
bash macos/build.sh   # Apple Silicon；用 Swift 编译原生窗口，Rust 编译独立验签工具
# Windows x64：cd desktop && bun install --frozen-lockfile && bun run tauri build --bundles nsis --no-sign
```

构建产物在 `desktop/src-tauri/target/release/bundle/`。运行 `bun scripts/package-desktop.ts` 可将双端产物统一放入 `artifacts/`，Mac 产物会先对引擎与应用进行 ad-hoc 签名并深度验证，再生成 ZIP。当前预览构建没有 Apple Developer ID 公证或 Windows Authenticode 签名；ad-hoc 签名不等于通过平台认证。

公开仓库：[imbyc/TokGod](https://github.com/imbyc/TokGod)。Actions 在普通 push、PR 和手动触发时检查与构建；只改 Markdown 或 `docs/` 时跳过。只有推送匹配源码版本的 `v0.3.x` 标签才会发布 Release。用户安装包统一从 GitHub Releases 下载；Actions 产物用于开发验证。发布步骤、签名和构建产物说明见 [发布流程](releases.md)。

数据目录、应用标识和后台任务名沿用早期的 `tokman`，避免已有统计断档。Mac 旧版用户保留 `~/.tokman`。若原 LaunchAgent 仍在运行，新版仅读取数据库并将手动刷新交给旧任务；没有旧任务时由桌面版负责扫描和按配置同步。Windows 在用户主目录下使用 `.tokman`，应用数据路径取自 `%APPDATA%`。CLI 的 launchd 安装命令仅限 Mac。

默认关闭 Cursor 账号访问和 GitHub 同步，目标留空；可参考 `config.example.json`。默认不认领无法对应本机会话的历史用量。仅确认早期账号独用时，用户可将 `cursor.allMineBefore` 设为 `YYYY-MM-DD`，将该日北京时间零点以前的非机器人用量归入本人。改回空字符串可关闭，重启负责采集的进程并扫描后生效。品牌图标仅用于标识统计来源。详见 [第三方说明](../THIRD_PARTY_NOTICES.md)。


## macOS 常驻和窗口生命周期

- `--tray` 只启动菜单栏；普通启动和点击菜单栏按需打开一个原生窗口。窗口关闭后结束界面进程；常驻进程负责扫描调度、动画、自动检查和经确认的安装。关闭窗口不等于退出。
- 父子进程通过继承的管道传递状态和动作，不监听端口。扫描、报表和同步按需调用同一个编译后的统计引擎。菜单栏不等待窗口读取数据；切换宠物不改变统计；用量档位不变时不重建动画。
- 首次从旧版迁移时仅读取宠物、标题模式、自动检查和自动下载四项偏好，不更改既有账本和开机启动项。打开再关闭窗口后检查进程和内存，使用同一用量档位的菜单栏录屏验证动画；同时验证从托盘重新打开、重复启动、日期切换、更新核验及退出。

## 使用

```sh
bun install
bun src/cli.ts import-legacy      # 一次性
bun src/cli.ts scan
bun src/cli.ts today
bun src/cli.ts serve              # http://127.0.0.1:7690
bun src/cli.ts install            # launchd 常驻：每 5 分钟扫描 + 仪表盘 + （可选）GitHub 同步
```

配置文件 `~/.tokman/config.json`（只写需要改的字段），例如开启 GitHub 同步：

```json
{ "github": { "enabled": true, "repo": "YOUR_USERNAME/YOUR_REPOSITORY", "branch": "main" } }
```

GitHub 同步使用用户自己的凭据，按这个顺序读取：环境变量 `GITHUB_TOKEN`、本机保存的 `~/.tokman/github-token`、本机 `gh auth token`。桌面设置页按「连接 GitHub → 选择仓库 → 打开同步」引导；开源安装包不包含任何 Token。同步会更新 README 中 `<!-- tokman:start -->` 区块、`assets/tokman/*.svg`、`data/tokman/summary.json` 和 `data/tokman/daily/YYYY-MM.json`；首次运行会原地替换旧的 TokenTracker 区块并删除 `assets/tokentracker/`、`data/tokentracker/`。`tokgod publish --dry-run DIR` 只在本地生成文件。

## 开发

```sh
bun test
bunx tsc --noEmit
```


更多：[数据来源与统计口径](data-and-privacy.md) · [配置与使用](getting-started.md) · [构建与发布](releases.md)
