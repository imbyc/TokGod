# 数据来源与统计口径

| 来源 | 读取位置 | 去重依据 |
|---|---|---|
| Codex | `<CODEX_HOME>/sessions`、`archived_sessions`（含 `.jsonl.zst`） | `token_usage_record.response_id`；旧版日志用 时间戳+累计总数 |
| Claude Code | `~/.claude/projects/**.jsonl` | `message.id` |
| Claude Cowork | `~/Library/Application Support/Claude*/local-agent-mode-sessions/**/usage-ledger/*.ndjson` | 与旧 TokenTracker adapter 相同的记录 ID |
| Antigravity | 桌面版、CLI、IDE 和 Orca 的本地会话日志（见下） | 会话目录名 + `step_index` |
| Cursor | 服务器用量明细 `DashboardService/GetFilteredUsageEvents`（用本机 Cursor 登录凭据） | `usageEventId` |

Cursor 统计需要用户自行在 `~/.tokman/config.json` 中设置 `"cursor": { "enabled": true }`，并在 Cursor 客户端登录。会使用该客户端现有身份访问 Cursor 的用量接口，不会把登录凭据提交到本项目仓库。Cursor 用量数字来自服务器；本机只提供会话 ID 清单（`acp-sessions/`、`chats/`、`projects/*/agent-transcripts/`、`state.vscdb` 的 `composerHeaders`），只统计会话 ID 在清单里的记录。共享账号上别人的用量和 `grok-bot-*` 不计入，仪表盘会单独显示被排除的量。

## Antigravity（反重力）

默认读取 `~/.gemini/{antigravity,antigravity-cli,antigravity-ide}/brain/`，以及 macOS `~/Library/Application Support/orca/agy-sessions/*/brain/`、Windows `%APPDATA%/orca/agy-sessions/*/brain/`。自定义配置 `antigravityRoots` 为 brain 目录数组，`orcaAgyRoot` 为包含各聊天目录的根路径。

每个会话只读 `.system_generated/logs/transcript.jsonl`，该文件不存在时读取 `transcript_full.jsonl`。首次扫描回补现存记录，之后只复查变动文件。只统计完成且有时间、步骤编号和非零 Token 的记录，输入、缓存读写和输出分别累计。已入库记录在原文件删除后仍保留。只有数据库、没有可读日志的会话，以及采集前已删除的历史无法回补。不会根据额度或聊天字数估算用量。

## 口径

- 每条记录的 token 字段互不重叠：`合计 = 输入(不含缓存) + 缓存读 + 缓存写 + 输出`。推理 token 是输出的一部分，只做展示。
- 所有写入都按记录 ID 幂等，扫描可以随时重跑；文件读取进度只是加速用，清掉也只是重新扫一遍。
- 日期按 Asia/Shanghai。
- 费用：Cursor 用服务器返回的实际扣费；其余按 `data/pricing.json` 估算，可用 `~/.tokman/pricing.json` 覆盖。同系列未公布价格的小版本（如 `gpt-6.3-astra`）按同系列价格（`gpt-6-astra`）估算。

## 旧 TokenTracker 数据

`tokgod import-legacy` 导入 `~/.tokentracker/tracker/queue.jsonl`（按半小时累计快照，取每个桶最后一条）。汇总时每个来源、每半小时只用一边：

- Codex / Claude：新旧两边取 token 更多的一边（本地日志被删后，新扫描只会偏少）。
- Cursor：服务器明细覆盖到的时段一律用服务器明细，之前才用旧数据。


## 动态标题

默认按北京时间的今日用量从 9 档、46 条文案中随机选取，每 15 分钟轮换，同档抽完再洗牌。切换报表周期不影响标题。点击左上角「蹬糕」 或在「设置」点「换一句」。也可以选择固定「烧 Token，不烧心。」或关闭。

9 个彩蛋按本机统计触发：跨日后 15 分钟内、凌晨 1 点或 3 点使用、周末使用、三种来源在 5 分钟内都有用量、最近 5 分钟达到 100 万且至少为前 5 分钟的 3 倍、两小时未使用、超过昨日、刷新历史单日纪录。历史比较使用去重后的整日 Token 总数，缺少基线时不触发。文案在 `desktop/src/slogans.zh-CN.json`，不读取聊天内容。

### 来源图标

macOS 和 Windows 桌面版共用 `desktop/assets/icons/` 里的 Codex、Claude、Cursor、Antigravity 图标，首次启动即可离线显示。图标不属于本项目的 MIT 授权范围，见 [第三方说明](../THIRD_PARTY_NOTICES.md)。

可选：在用户主目录的 `.tokman/icons/` 放入 `codex.png`、`claude.png`、`cursor.png`、`antigravity.png` 或 `grok.png`（每张最多 512 KiB），重启桌面应用即可覆盖默认图标。个人覆盖文件不会参与打包或同步。缺少或无法加载时优先使用内置品牌图标，再回退到通用图形。

### 桌面天气背景

「设置 → 天气背景」默认开启，首次需手动搜索并选择城市。未选城市时不自动查询天气；不会读取系统定位、Wi-Fi 或通过 IP 推断位置。点击搜索会将城市名发至 `geocoding-api.open-meteo.com`；选中后用保留两位小数的城市中心经纬度向 `api.open-meteo.com` 查询天气代码和风速。服务商可以看到请求来源 IP。不会附带用量、聊天、账号或 GitHub 凭据。城市和开关只保存在本机，不参与同步。

仅今日概览显示天气。窗口打开期间约每 30 分钟刷新；天气不可用时恢复原时段背景。关闭后不再发起天气请求，保留城市，点「清除城市」可移除。已发出的请求可能完成，但不再应用其结果。

天气数据来自 [Open-Meteo](https://open-meteo.com/)，城市数据来自 [GeoNames](https://www.geonames.org/)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 映射为场景，风速 ≥ 30 km/h 且无降水和雾时显示大风。使用[非商业免费接口](https://open-meteo.com/en/terms)，商业分发前需重新核对许可。
