# Changelog

## [2.2.1] - 2026-12-15

### 验收整改（第二轮任务书 PROMPT 1）
- **P0 修复**：refresh-daily.yml 测试命令 `node --test tests/`（目录被当模块
  加载致定时刷新连续失败）→ 统一 `npm test`；新增 `tests/workflow-contract.test.mjs`
  3 项防回归守卫（禁目录路径/统一入口/测试先于提交）。
- **信封增强**：全部工具返回 `generated_at` 与 `latest_data_date`（quota 用自身
  账本日期），消费方不再可能把过期索引当当前数据。
- **统一 Runtime 路径**：新增 `tools/uskill-bridge.py`——uSkill WorkflowRunner
  正式执行 WorkflowPlan（实测 runtime=uskills-workflow-runner 2.2.0，4 步
  completed）；uSkill 不可用时如实退出码 3，不伪装 Runtime 已运行。plan 改为
  纯只读语义（无伪造审批门；审批语义由合成 fixture 测试覆盖）。
- **router 场景去冒充**：有 uSkill 检出时 subprocess 调用真实 TaskRouter
  （engine=uskills-task-router）；否则降级为明确标注 engine=local-demo 的
  本地演示。测试断言 engine 必须标注。

## [2.2.0] - 2026-12-15

### 场景层（生态使用轮）
- `tools/scenarios.mjs`：10 大使用场景一键跑通+断言（`npm run scenarios`），
  人类可读/`--json` 双模式，退出码=失败数；测试 `tests/scenarios.test.mjs` 4 项
  （全过/中文路由回归/工作流完整性/CLI 契约）。
- 工具描述双语化（O1）：中文自然语言查询「睡眠 恢复 健康」现可正确路由到
  get_health_summary(6)/get_recovery_status(2)——修复前中文查询一律 fallback。
- 主站 /agents/workflows/ 接入 10 场景命令卡（O2，site `7f2614f`）。
- 每周巡检纳入场景层回归（O3，automation 第 13 项检查）。

## [2.1.0] - 2026-12-15

### Agent API（生态进化 R4：ACTIVE 领域 Agent 化）
- **只读工具层** `tools/agent-api.mjs`：10 个只读工具（get_index_meta /
  get_data_freshness / get_health_summary / get_training_summary /
  get_weekly_digest / get_activity / get_sport_trend / get_recovery_status /
  get_quota_status / list_days），统一信封 `{tool, status, period, source,
  sample_count, quality, caveats, data}`；CLI `npm run agent -- <tool> [--k=v]`
  （退出码 0=ok/partial、2=no-data、1=error）。
- **红线守卫入测试**：agent-api 源文件禁止任何写原语（源码扫描断言）；
  距离永远按运动分项、健康 wake-day/calendar-day 分组永不合并、缺失保持
  missing——全部有独立重算交叉验证（对真实 daily-index 复算比对）。
- **Weekly Intelligence 工作流** `tools/weekly-intelligence.mjs` +
  `workflows/weekly-intelligence.plan.json`（uSkill v2.2 WorkflowPlan 兼容
  契约；plan 的 skill_id 与工具注册表由测试强制对齐）；审批门未授权记
  `denied` 不静默跳过、失败原样记录即停。本地实测：uSkill Python
  WorkflowRunner 桥接 CLI 执行同一 plan，4 步全 success。
- 新增 `tests/agentApi.test.mjs`（14 用例）；`npm test` 链自动包含。

## [2.0.0] - 2026-11-18

### Brand & governance
- Brand system 3.0 (PRECISION MOTION) + Navigation Icons 1.0 (Neo Sport Glyph) as canonical SVG vectors
- Data watermark contract + baselines; patrol distinguishes API failures and auto-closes incidents
- Shared COROS quota ledger with automated tests; build/verify data-shard scripts
- 21 brand/watermark/quota tests; consolidated audit docs


### Shared in this release
- ACTIVE 2.0 footer release marker across all four sites
- No raw data modified; no statistics口径 changed; deep links / map / 3D / filters / COROS sync preserved
- All deploy + CI workflows green before tag
