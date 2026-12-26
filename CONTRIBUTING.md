# Contributing

欢迎提交 Bug、文案、平台适配和统计准确性改进。

- 修改前说明预期行为、操作系统、架构和软件版本。数字问题尽量提供脱敏的最小日志样本。
- 不提交真实 Token、Key File、密码库、聊天原文、个人 SQLite、用量记录或编译产物。`config.example.json` 只包含安全默认值。
- 保持本地优先、显式开启账号访问、默认关闭 GitHub 用量同步的行为。
- 提交前运行 `bun scripts/check-version.ts`、`bun scripts/audit-source.ts`、`bun run typecheck`、`bun test test` 和桌面前端构建；涉及平台功能时还需实际打包验证。
- 工作流配置中的 action 固定到提交 SHA；修改版本时核对官方仓库，并更新旁边的版本注释。
- 接口和价格是第三方实现，可能变化；发现差异请提交脱敏样本，不要将未知模型用量直接丢弃。
- 品牌图标不在项目 MIT 许可范围内，新增素材需记录来源和归属。
