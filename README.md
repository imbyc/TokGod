<p align="center">
  <img src="docs/images/tokgod.png" width="128" height="128" alt="蹬糕 TokGod：张着大嘴、准备吃 Token 的绿色像素青蛙" />
</p>

<h1 align="center">蹬糕 TokGod</h1>
<p align="center"><strong>烧 Token，不烧心。</strong></p>
<p align="center">你负责蹬，蹬出来的是糕，糕归青蛙吃。<br />顺便帮你看清 AI 编程的用量和花销。</p>
<p align="center">Codex · Claude Code · Cursor · Antigravity<br />macOS / Windows 桌面应用 · 本地统计 · 免费开源</p>

<p align="center">
  <a href="https://github.com/imbyc/TokGod/releases/latest/download/TokGod-macOS-arm64.zip">下载 Mac 版</a> ·
  <a href="https://github.com/imbyc/TokGod/releases/latest/download/TokGod-Windows-x64-setup.exe">下载 Windows 版</a> ·
  <a href="docs/getting-started.md">使用指南</a> ·
  <a href="https://github.com/imbyc/TokGod/issues">反馈问题</a>
</p>

**Mac 版关窗后，常驻内存实测约 16 MB（优化前约 286 MB）。** 关掉仪表盘，菜单栏里的青蛙照吃，今日用量和预估费用照常更新。

<details>
<summary>查看内存测试条件</summary>

同一台 Mac 上对比 v0.3.11 与 v0.3.12 正式版：用 <code>top</code> 查看关窗后的常驻进程，旧版含关联的 WebKit 进程，新版只剩原生菜单栏进程。未计入短时扫描进程；开窗时占用会更高，实际数值因设备和版本而异。

</details>

<p align="center">
  <img src="docs/images/product-render.png" width="960" alt="蹬糕 TokGod 产品渲染：绿色青蛙吃 Token，旁边展示用量、预估费用与来源趋势；产品示意，演示数据" />
  <br /><sub>产品渲染示意 · 演示数据，实际界面以应用为准</sub>
</p>

## AI 在写代码，Token 去哪了？

开着几个 Agent，一天过去了：今天用了多少？哪个工具吃得最多？换个模型会不会更省？

**蹬糕**把散落在不同工具里的用量放到一个桌面窗口。抬头看一眼菜单栏，或者点开仪表盘，就能知道今天烧到了哪一步。

| 你想知道 | 打开蹬糕看 |
| --- | --- |
| 今天又烧了多少？ | Token 总量和预估费用，菜单栏 / 托盘也能查看今日用量。 |
| 谁最能吃？ | Codex、Claude、Cursor、Antigravity 分开统计，对比各自用量与费用。 |
| 什么时候烧得最快？ | 日、周、月、年、全部五种视图；图表和表格随时切换。 |
| 哪个模型用得最多？ | 展开模型明细，查看输入、输出、缓存读写与费用。 |

**费用用来了解消耗，不代替官方账单。** Codex、Claude、Antigravity 有匹配价格时按模型估算；Cursor 优先使用服务端返回的扣费。套餐、优惠和计费规则可能让账单与这里不同。[了解统计方式](docs/data-and-privacy.md)

## 统计可以认真，青蛙可以不太正经

它吃你的 Token，也顺便陪你写代码。

- **点一下，啊呜一口。** 左上角和概览里的小家伙都能投喂，连续点还有吃撑彩蛋。
- **越烧越有话说。** 标题会随今日用量换句吐槽，点击「蹬糕」还能换一句。
- **蹬得越猛，称号越响。** 过亿是「站起来蹬」，5 亿「狂蹬」，10 亿就「蹬峰造神 · Token God」，刷新自己的纪录叫「蹬基」。
- **每天点评一句伙食。** 吃得多、吃得少、半夜还在吃，它都有话说。
- **青蛙、仓鼠、黑洞，自己选。** 在「设置」里换宠物，默认是这只绿色大嘴青蛙。

> 「烧 Token，不烧心。」<br />
> 「不是哥们，你开了几个 Agent？」<br />
> 「这个项目最好真的能上市。」<br />
> 「无边 Token 萧萧下，不尽账单滚滚来。」

<p align="center">
  <img src="desktop/public/pets/munch-0.png" width="96" height="84" alt="默认绿色贪吃青蛙" />　
  <img src="desktop/public/pets/hamster-0.png" width="96" height="84" alt="可选宠物：仓鼠" />　
  <img src="desktop/public/pets/vortex-0.png" width="96" height="84" alt="可选宠物：黑洞" />
  <br /><sub>谁来吃，由你决定。</sub>
</p>

## 开始体验

**下载蹬糕，打开就能看本机 AI 用量。** 无需注册 TokGod 账号，也不用安装开发工具。

**懒得自己装？** 把下面这段话复制给 Codex、Claude Code 或 Cursor。它会先识别你的电脑，再安装 Mac 版或 Windows 版。需要这个 AI 能在你的电脑上运行命令；普通网页聊天如果碰不到本机，无法代你安装。

```text
请帮我安装蹬糕 TokGod 桌面应用。先识别这台电脑的系统和架构，再安装对应版本。不要安装开发工具，不要编译源码，不要改我已有的用量数据和配置。

支持范围：
- macOS 12 及以上、Apple 芯片（M 系列 / arm64）：安装 Mac 版
- Windows x64：安装 Windows 版
- Intel Mac、Windows ARM、Linux 或其他架构：停止，并告诉我目前没有对应安装包

下载地址（始终用 latest，不要改文件名）：
- 校验文件：https://github.com/imbyc/TokGod/releases/latest/download/DOWNLOADS_SHA256SUMS.txt
- Mac：https://github.com/imbyc/TokGod/releases/latest/download/TokGod-macOS-arm64.zip
- Windows：https://github.com/imbyc/TokGod/releases/latest/download/TokGod-Windows-x64-setup.exe

请按下面做：
1. 判断系统。Mac 上即使用了 Rosetta，也要用 `sysctl -n hw.optional.arm64`；值为 1 才安装 Mac 版。Windows 上用系统架构判断，仅 x64 / AMD64 可安装，ARM64 不要装。
2. 下载校验文件和对应安装包，只核对我这次下载的那个文件的 SHA-256。不一致就停止。
3. 如果 TokGod 正在运行，先正常退出。不要删除 ~/.tokman 或 %USERPROFILE%\.tokman。
4. Mac：用 ditto 解压 ZIP，把 TokGod.app 装到 /Applications；没有写入权限就装到 ~/Applications。不要安装 .app.tar.gz。安装后执行 `xattr -dr com.apple.quarantine` 清掉下载隔离属性，再打开应用。不要关闭 Gatekeeper，不要关闭 SIP。如果系统仍提示无法验证，告诉我去「系统设置 → 隐私与安全性」选择仍要打开。
5. Windows：对安装包执行 Unblock-File，然后静默安装：安装包路径 /S。这是当前用户安装，不需要管理员。装好后启动 TokGod，程序一般在 %LOCALAPPDATA%\TokGod\。如果 SmartScreen 拦截，让我确认「仍要运行」，不要关闭 SmartScreen 或 Defender。
6. 确认应用已启动后，告诉我安装路径和版本。Cursor 统计默认关闭，需要的话再按说明开启。不要开启 GitHub 同步。
```

安装时如果系统弹出安全提示，按 AI 的说明确认即可。不想让 AI 操作电脑，也可以用下面的手动下载。

| 你的电脑 | 下载 | 安装方式 |
| --- | --- | --- |
| Mac · Apple 芯片（M 系列） | [下载 Mac 版 ZIP](https://github.com/imbyc/TokGod/releases/latest/download/TokGod-macOS-arm64.zip) | 解压，将 TokGod.app 拖入「应用程序」。 |
| Windows · x64 | [下载 Windows 安装程序](https://github.com/imbyc/TokGod/releases/latest/download/TokGod-Windows-x64-setup.exe) | 运行安装程序，按提示安装。 |

[查看所有版本与校验文件](https://github.com/imbyc/TokGod/releases) · [安装帮助](docs/getting-started.md)

支持 Mac Apple 芯片和 Windows x64。系统兼容性、安装提示和更新方式请查看 [使用指南](docs/getting-started.md)，具体发行状态以下载页说明为准。

安装后：

1. **像平时一样使用 Codex、Claude Code 或 Antigravity。** TokGod 自动扫描本机已有的用量记录，无需申请新的 API Key。
2. **打开蹬糕看概览。** 选日期、看趋势，也可以关掉窗口，让它留在菜单栏 / 托盘。
3. **用 Cursor？单独开启。** Cursor 默认关闭，需要在本机配置中主动启用，并保持 Cursor 客户端已登录。[开启方法](docs/getting-started.md#开启-cursor-统计)

## 你的用量，留在你的电脑

- **不需要注册 TokGod 账号。** 统计数据保存在本机，不自动上传到 TokGod 服务。
- **Cursor 访问由你开启。** 启用后，使用本机 Cursor 的登录状态向 Cursor 查询用量；共享账号只归入能对应到本机会话的记录。
- **GitHub 同步默认关闭。** 只有你明确开启，才把统计摘要写到你指定的仓库。

本地扫描会读取 AI 工具的日志文件来提取用量；TokGod 不把聊天正文作为统计结果展示或同步。应用检查更新时会连接 GitHub。[数据来源、隐私与统计口径](docs/data-and-privacy.md)

## 一起养这只青蛙

用量没对上、某个模型没识别到，或者想到一句更损的 Slogan？[来提个 Issue](https://github.com/imbyc/TokGod/issues)，也欢迎直接提 PR。反馈时请先遮住账号、路径、聊天内容和凭据。

[使用指南](docs/getting-started.md) · [开发与本地构建](docs/development.md) · [发布流程](docs/releases.md) · [更新记录](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md)

代码采用 [MIT 许可证](LICENSE)。Codex、Claude、Cursor、Antigravity 的品牌图标仅用于标识来源，归各自权利人所有，详见 [第三方说明](THIRD_PARTY_NOTICES.md)。
