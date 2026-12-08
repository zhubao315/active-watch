# ACTIVE 3.0 架构（2026-12-08）

> 取代 `ACTIVE_ARCHITECTURE.md`（2026-11-18）作为目标架构与系统边界的事实源。
> 证据基线：五仓 2026-12-08 本地 HEAD + 四站线上产物；逐仓证据见 `ACTIVE_3_CAPABILITY_MATRIX.md`。
> 本文件描述「是什么 + 长期不变量」；变更计划见 `ACTIVE_3_ROADMAP.md`。

## 1. 系统定位

ACTIVE — PERSONAL HEALTH & ACTIVE LIFE。五个仓库构成一个**联邦制**个人运动健康系统：
每站拥有自己的数据管线、统计引擎与 UI；`active-watch` 只做治理（品牌、巡检、契约、配额），
永远不持有业务数据的计算权。

```
                 ┌────────────────────────────────────────────┐
 COROS 云 ──────▶│ 各站同步器（COROS MCP / coros_* 脚本，不动）│
 手表 FIT ───────┘        │ 原始数据只增不改                   │
                          ├─▶ SQLite + CSV + parquet + FIT/GPX 归档
                          ├─▶ activities.json（站点权威快照）
                          ├─▶ 构建期 split：摘要内联 + 轨迹/场景按年分片
                          ├─▶ data-watermark.json（水位 + SHA256 对账）
                          └─▶ GitHub Pages（四站）
                                   │
        active-watch ──────────────┤ patrol 巡检（可用性/品牌/水位/工作流）
        （治理中枢，不发布页面）    ├─▶ brand/sync.sh + BRAND_MANIFEST 单一品牌源
                                   └─▶ fit-quota.json COROS 配额租约账本
```

## 2. 五仓职责与技术栈（不可变原则）

| 仓库 | 定位 | 技术（锁定） | 数据域 | 发布 |
|---|---|---|---|---|
| running | 跑步表现实验室 | React + TS + Vite（锁定） | run 活动 + 3D 场景 | coros_sync.yml（fork schedule 已废，由 cycling running-tick 派发） |
| cycling | 骑行表现（3km/All 双口径） | React + TS + Vite（锁定） | ride 活动（**无功率字段**） | coros_sync.yml |
| hiking | 山野探索 | React + TS + Vite + Three.js（锁定） | hike/trail 活动 | coros_sync.yml（低频） |
| health | 健康驾驶舱 | **原生 JS + Chart.js + Python stdlib（锁定，不重构）** | 睡眠/HRV/RHR/压力/负荷/身体 | health_sync.yml / body_sync.yml |
| active-watch | 运营与治理中枢 | Node + Python stdlib | 无业务数据 | 不发布页面，只跑 patrol |

**禁止**：合并 Monorepo、为统一技术栈重写、把各站统计集中到跨站引擎。

## 3. 统一层（跨站契约，本次 3.0 新增/正式化）

| 契约 | 权威文件 | 内容 |
|---|---|---|
| Activity 数据契约 | `ACTIVE_3_DATA_CONTRACT.md` §1 | 三运动站 activities.json 的字段、单位、缺失语义 |
| Health 时间序列契约 | `ACTIVE_3_DATA_CONTRACT.md` §2 | health 表结构与日粒度语义 |
| 指标字典 | 中枢 `ACTIVE_DATA_DICTIONARY.md`（水位）+ `ACTIVE_3_METRIC_DICTIONARY.md`（跨站）+ 各站自有字典（域内权威） | 三层结构：跨站引用 → 站点权威，禁止双写口径 |
| 时区规范 | `ACTIVE_3_DATA_CONTRACT.md` §4 | 一切分桶/展示用 `start_date_local`（Asia/Shanghai 朴素时间） |
| 数据质量 | `ACTIVE_3_DATA_CONTRACT.md` §5 | 缺失=缺失渲染「—」；覆盖率必须随行披露；SHA256 对账 |
| 性能预算 | `ACTIVE_3_PERFORMANCE_BASELINE.md`（数字待 §Roadmap P0 刷新） | 首屏 JS/CSS、FCP、3D 首请求为 0 |
| 跨站深链 | `ACTIVE_3_DATA_CONTRACT.md` §6 | 各站 query 参数协议 + 跨站跳转格式 |

## 4. 分层规则（所有站点适用）

1. **采集层**：同步脚本只追加/修复，永不重写历史（既有护栏：GPS 漂移白名单、去重清单）。
2. **契约层**：activities.json / SQLite 是唯一原始事实；分片产物（tracks/、scenes/）是构建衍生物。
3. **统计层**：每站一个纯函数统计引擎（`runningStats.ts` / `cyclingStats.ts` / `hikingStats.ts` /
   health Python），可被 Node SSR 加载并有单测；UI 组件禁止内联聚合。
4. **展示层**：只消费引擎结果；缺失渲染「—」；披露覆盖率。
5. **治理层**：active-watch 校验跨站不变量（品牌同源、水位新鲜、工作流健康），不改数据。

## 5. 已知系统性事实（2026-12-08 实测）

- running 是 GitHub fork：**fork 的 schedule 触发被 GitHub 静默禁用**（2026-11-27 起）。
  数据新鲜度由 cycling 仓 `running-tick.yml` 每日 18:05 UTC 派发 running 的 coros_sync 维持。
  任何「running 自己的 cron」表述均已失效，文档必须反映这一点。
- running 爬升字段实况：`elevation_gain` 全空；`climb_terrain`（3D 烘焙实测）约 1768/2048 条。
- cycling 原始数据**没有功率字段**：FTP/NP/功率曲线 = 数据源不支持，永不立项。
- 品牌链路：`active-watch/brand/` → sync.sh → 各站副本 + BRAND_MANIFEST.sha256 →
  各站 Brand Guard CI + patrol 线上字节校验。品牌分叉会被三层同时拦截。
- 摘要优先加载：三运动站 splitActivities 剥 `summary_polyline` → `has_track` 标志 +
  `data/tracks/tracks-<year>.json` 运行时按需 fetch（`utils/tracks.ts` 会话缓存 + 失败显式化）。

## 6. 决策记录（本阶段确立）

| # | 决策 | 理由 |
|---|---|---|
| A1 | 跨站聚合（如 health 的跨运动视图）只读各站**已发布摘要/watermark/规范化导出**，不重新计算 | 防止口径漂移；各站引擎保持权威 |
| A2 | RUNNING 3.0 已完成能力（goals/heatmap/provinces/wall/export/PB 窗口）纳入矩阵「已实现」 | 与 2026-12 实际代码一致 |
| A3 | 文档统一采用「中枢总览 + 站点权威明细」双层，中枢只链接不复述明细口径 | 消除双写矛盾 |
| A4 | 待决 P0（隐私两项）在 RISK_REGISTER 挂红，任何站改展示层前必须处置 | 见 RISK_REGISTER R-P0-1/2 |
