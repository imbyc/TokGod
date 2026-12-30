# 开始使用蹬糕 TokGod

[返回首页](../README.md)

蹬糕（英文名 TokGod）是桌面应用，日常使用不需要安装开发工具，也不用在浏览器打开仪表盘。

## 下载安装

从 [GitHub Releases 获取最新版](https://github.com/imbyc/TokGod/releases/latest)，或选择下方对应平台直接下载。使用 TokGod 不需要安装编译工具。

| 平台 | 安装包 | 操作 |
| --- | --- | --- |
| macOS 12+ · Apple 芯片（M 系列） | [下载 Mac 版 ZIP](https://github.com/imbyc/TokGod/releases/latest/download/TokGod-macOS-arm64.zip) | 解压，将 TokGod.app 拖入「应用程序」，然后打开。 |
| Windows · x64 | [下载 Windows 安装程序](https://github.com/imbyc/TokGod/releases/latest/download/TokGod-Windows-x64-setup.exe) | 运行安装程序，按提示完成安装。 |

固定下载文件名对应的校验值见 Release 中的 `DOWNLOADS_SHA256SUMS.txt`；带版本号的归档校验值见 `SHA256SUMS.txt`。Mac 的 `.app.tar.gz` 是更新归档，手动安装请选择 ZIP。Intel Mac、Windows ARM、Linux 尚未提供验证过的安装包。

安装包的系统签名和自动更新支持情况以 Release 中的版本说明为准。如果系统提示来源未验证或无法打开，请附系统版本和提示截图反馈，先遮住个人信息。

## 第一次打开

1. 像平时一样使用已安装的 Codex、Claude Code 或 Antigravity，再打开 TokGod。已有日志也会扫描；第一次数据较多时请稍等。
2. 在「用量概览」查看 Token、预估费用和各工具占比，用日 / 周 / 月 / 年 / 全部切换范围。
3. 关闭窗口后应用仍留在菜单栏 / 托盘。左键打开概览，右键进入设置或退出。
4. 在「设置」选择宠物、标题模式和开机启动。点击青蛙可以投喂，点击「蹬糕」标题可以换句吐槽。

没有记录时，先确认使用工具的账号和系统用户一致；点击「刷新」后再看对应日期。日期边界目前固定按北京时间计算。

## 开启 Cursor 统计

Cursor 默认关闭。启用后，TokGod 使用当前电脑 Cursor 客户端已有的登录状态，向 Cursor 查询用量；请先在 Cursor 中登录。

打开用户主目录下的 `.tokman/config.json`（首次扫描后生成数据目录；文件不存在时自行创建）。Mac 为 `~/.tokman/config.json`，Windows 为 `%USERPROFILE%\.tokman\config.json`。将以下字段合并到已有配置，不要覆盖自己的其他设置：

```json
{
  "cursor": {
    "enabled": true
  }
}
```

完全退出 TokGod 后重新打开；如果旧版采集任务仍在运行，也需重启该任务，然后扫描。当前开启 Cursor 需要编辑配置文件，桌面设置页尚无此开关。

默认只统计能对应到本机会话的 Cursor 记录，尽量排除共享账号中其他人的用量。没有会话 ID 的早期记录不会自动算给你。只有确认某日期前账号由自己独用，才设置 `cursor.allMineBefore` 为 `YYYY-MM-DD`；空字符串表示关闭历史认领。[具体口径](data-and-privacy.md)

## 可选：把统计放到 GitHub 主页

默认关闭，不影响本机统计。打开「设置」，按页面上的三步即可：

1. **连接 GitHub。** 如果这台电脑已经登录 GitHub，通常会自动连上。否则点「打开 GitHub」，勾选 `repo`，生成密钥后贴回设置页，再点「连接」。
2. **选择仓库。** 从列表里选一个你能写入的仓库；想保密请选私有仓库。列表里没有时可以手动填写 `用户名/仓库名`。
3. **打开同步。** 打开后每 15 分钟把用量摘要和图表写到这个仓库。

密钥只保存在本机 `~/.tokman/github-token`，不会写进同步仓库，也不会随安装包分发。开源安装包不内置任何人的 GitHub 密钥。也可以把以下字段合并到配置：

```json
{
  "github": {
    "enabled": true,
    "repo": "YOUR_USERNAME/YOUR_REPOSITORY",
    "branch": "main"
  }
}
```

启用后会将统计摘要、费用和历史用量图写入目标仓库；目标仓库公开时，这些统计也会公开。迁移旧 TokenTracker 区块时会替换对应区块和旧版生成文件。请先核对目标仓库和你愿意分享的内容。[命令行及同步细节](development.md#使用)

## 常见问题

**这里的金额就是实际账单吗？**

不是。Codex、Claude 和 Antigravity 有匹配价格时按模型估算，Cursor 优先使用服务端扣费；订阅套餐、折扣等可能导致差异。未定价的模型不计入费用，并单独提示。[统计口径](data-and-privacy.md#口径)

**聊天内容会上传吗？**

TokGod 从本机日志提取用量，统计结果不展示或同步聊天正文。默认不上传统计；开启 Cursor 会请求 Cursor 的用量服务，开启 GitHub 同步会向你指定的仓库写入统计。应用检查更新时会连接 GitHub。

**有自动更新吗？**

应用有检查更新入口。当前如果还没有自动更新，设置页会提示可从下载页手动安装最新版，这不是故障。[发布状态与配置](releases.md)

**旧版数据会丢吗？**

Mac 新旧版沿用 `~/.tokman`。旧版后台任务仍在运行时，该任务负责定时采集和同步，手动刷新由桌面版直接扫描；没有旧任务时由桌面版扫描。旧 TokenTracker 数据可通过命令行导入，重叠时段不会简单相加。[迁移细节](data-and-privacy.md#旧-tokentracker-数据)

## 反馈问题

请在 [Issues](https://github.com/imbyc/TokGod/issues) 描述系统、TokGod 版本、来源工具和复现步骤。用量不符时给出日期与差额即可，先别上传整份日志或数据库。请遮住账号、目录、聊天内容和凭据。
