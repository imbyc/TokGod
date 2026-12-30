# 构建与发布

当前维护 0.3.x 系列。版本在根目录 `package.json`、`desktop/package.json`、Tauri 配置、Cargo manifest/lock 中保持一致，`bun scripts/check-version.ts` 会校验。

## 日常和手动构建

`Checks and desktop builds` 在 push、发往 main 的 PR 和 workflow_dispatch 时执行。只改 Markdown 或 `docs/` 的 push / PR 会跳过，避免占用稀缺的 macOS runner；需要完整构建时用 workflow_dispatch。

1. 检查源码清单、版本、TypeScript 和自动测试。
2. 在固定的 macos-15 ARM64 runner 和 Windows x64 上编译本地统计引擎与桌面程序。Windows 会缓存 Cargo 依赖，避免每次从零编译 Tauri。
3. 用模拟日志在隔离目录运行实际打包引擎，验证扫描、去重和五种日期范围；Windows 还会检查真实桌面进程、窗口和首次扫描。
4. 打包到 `artifacts/`，生成 SHA-256 校验值并上传 Actions 产物，保留 14 天。

macOS 产物包含可手动安装的 `.zip` 和更新用 `.app.tar.gz`；Windows 包含 NSIS `.exe`。当前仅验证 macOS arm64 与 Windows x64，不宣称其他架构可用。用户运行安装包无需安装 Bun、Rust 或 Node.js。

macOS 使用 `bash macos/build.sh` 构建原生程序，分别对 Swift 主程序、Bun 引擎、Rust 验签工具和整个应用逐层 ad-hoc 签名，并执行 `codesign --verify --deep --strict`。这只保证本地包签名一致性，不提供 Developer ID 公证。Windows 暂无 Authenticode 证书。

## 标签发布

维护者确认准备发版后，更新 0.3.x 版本和 CHANGELOG，提交推送 main，再自行创建匹配版本的 `v0.3.x` 标签。0.3.2 是首个公开安装包版本。用户统一从 Releases 下载；Actions 产物用于开发验证和发布前检查。

`Tagged release` 会重新执行检查和双端构建。仅发布 job 获得 `contents: write`，通过 Actions 自动提供的 `GITHUB_TOKEN` 创建草稿、上传经过核验的双端包和校验值，然后公开 Release。它不使用个人 PAT；个人凭据不放入源码或工作流。

正式 Release 必须同时包含双端更新签名和 `latest.json`。没有配置更新签名 secret 时，构建产物仍可用于验证，但发布步骤会停止，避免公开新版本后应用仍无法检查更新。不要把更新文件缺失改写成“当前已是最新版本”。

## 应用内自动更新

需要在仓库 Actions Secrets 配置：

- `TAURI_SIGNING_PRIVATE_KEY`：与 Tauri 配置中公钥配对的签名私钥。
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：私钥密码（未设密码时留空）。

私钥仅由维护者保管，不提交 Git，也不作为构建产物。构建 job 会签名最终打包后的更新归档；两个平台都有有效签名时，发布 job 才生成指向本次 Release 的 `latest.json`。同一 Release 缺失任一平台、版本不一致、签名文件与清单不一致时会停止发布。

仓库当前公钥来自既有更新身份。维护本仓库时须从密码库取用配对私钥，保持已安装应用可以验签；不要为补配置而直接更换公钥。Fork 必须使用自己的签名密钥及更新地址。

### 本机签名与构建接续

维护者不必把私钥上传到 GitHub。未配置 Secrets 时，将同一提交、同一版本的双端构建产物合并到独立目录，在受限进程内设置 `TAURI_SIGNING_PRIVATE_KEY_PATH` 和密钥实际使用的 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`，执行：

```sh
bun scripts/sign-release.ts artifacts v0.3.x
```

该命令先核对双端包和版本，再对最终归档签名，生成 `latest.json`、发布附件清单与校验值。签名后必须用客户端现有公钥验证两端归档，再公开 Release。私钥、密码及临时导出文件不得出现在命令参数、日志、源码或安装包中。

GitHub macOS runner 容量不足时，可以接续同一提交的 Windows CI 产物和本机 Mac 原生构建；仍须执行两端各自的 smoke 检查、签名和安装包归档，记录来源，不把本机构建说成云端 CI 成功。未经签名的测试产物不能直接公开为正式 Release。

发布验收包括：固定更新地址返回 200、清单版本和下载地址正确、两端下载哈希与签名有效；随后用已安装旧版实际检查、下载、安装并重启，回读安装版本及原有设置。仅更新接口可读或构建成功不算应用内更新验证通过。

0.3.12 起 Mac 原生更新器沿用原清单、公钥、包名和应用标识；下载后和安装前用 minisign-verify 验签，检查解包版本、标识和系统签名，通过同卷原子交换替换旧包。macOS 安装后的重启须等待旧进程退出再通过 LaunchServices 打开，避免旧进程尚未结束时启动的新 WebKit 会话出现空白。原有旧版首次升级仍使用旧重启实现，出现空白时正常退出重开即可；修复版自身的重启流程用独立测试构建完成实际升级与页面回读验证。

Mac 更新归档必须使用不含 AppleDouble 和扩展属性的 ustar 格式。系统 `tar -t` 会隐藏 `._TokGod.app` 等元数据，不能据此认定压缩包只有一个根目录；打包脚本会检查解压后的原始 tar 头，并拦截会让更新器解包失败的条目。仅修正归档容器时保留原标签和程序字节，记录换包轮次、打包脚本提交、新旧哈希与签名；草稿状态完成附件替换和回读后再公开，不能在公开状态混用新旧清单。

应用更新签名与操作系统签名是两层独立机制：配置 Tauri 私钥不会自动获得 Apple 公证或 Windows 证书。

## 本机验证

```sh
bun install --frozen-lockfile
bun scripts/check-version.ts
bun scripts/audit-source.ts
bun run typecheck
bun test test
cd desktop
bun install --frozen-lockfile
cd ..
bash macos/build.sh   # macOS，不能用旧的 Tauri Mac 构建替代
# Windows：在 desktop 下执行 bun run tauri build --bundles nsis --no-sign，再回到根目录
bun scripts/desktop-smoke.ts
bun scripts/package-desktop.ts
```

`package-desktop.ts` 不上传、不发布。`prepare-release.ts` 只核验及生成本地发布清单。`publish-release.ts` 要求匹配标签事件且目标为 `imbyc/TokGod`；日常和手动验证工作流不会调用它。

## 固定下载入口

README 与使用指南的下载文案不写死当前版本，使用 GitHub 的 `releases/latest/download/` 地址：

- `TokGod-macOS-arm64.zip`
- `TokGod-Windows-x64-setup.exe`

`prepare-release.ts` 每次发布都会从本次带版本号的安装包复制出上述固定文件名，并生成 `DOWNLOADS_SHA256SUMS.txt`。安装包字节不变；带版本号的原始文件、签名和自动更新地址保留。新 Release 被设为 latest 后，README 自动指向新包，无需修改文案或链接。

已发布的旧 Release 缺少固定文件名时，可手动触发 `Refresh release download links`，填写目标版本标签。任务使用 GITHUB_TOKEN，先下载并核对已发布安装包的 SHA-256，再补充固定文件名与独立校验文件；不会替换原安装包、原校验文件、标签或更新清单。已有同名文件必须逐字节一致，重复执行只验证并补缺。
