# ACTIVE 3.0 升级路线图（2026-12-08 审计版）

> 输入：`/tmp/opencode/audit3/*`（五份带证据审计）+ 本目录 ACTIVE_3_* 五件套。
> 优先级：**S=先决策/立即修复**，A=下一迭代，B=排期，C=观察/机会性。
> 所有任务默认遵守：不改原始数据、不重写已有能力、缺失不伪造。

## 0. 用户决策门（阻塞项，只有用户能拍板）

| 决策 | 选项 | 阻塞对象 |
|---|---|---|
| D1 位置隐私（R-P0-1） | A=展示层降粒度到区/市（推荐，可逆）/ B=如实声明街道级并更新 DATA_PUBLICATION | RUN-W1、跨站深链带出地点、未来 Timeline |
| D2 地图缩放（R-P0-2） | maxZoom≈10.5 + 是否保留起终点精确 Marker | RUN-W1 |
| D3 health 分钟级序列（R-P0-5） | A=发布层拆「日汇总公开仓」+ 原仓转私有 / B=如实声明分钟级 | HEA-W1 |
| D4 running-tick 令牌（R1-1） | GitHub App / 组织 secret / PAT+日历轮换备忘 | OPS-W3 |

## 1. 站点任务清单

### ACTIVE WATCH（治理中枢，先行）

| ID | 任务 | P | 验收 |
|---|---|---|---|
| OPS-W1 | 旧 8 篇中枢文档加 `SUPERSEDED → ACTIVE_3_*` 横幅（只加头部一行，不改正文） | S | 交叉核对报告 R1-10 的 7 条 P1 全部有指向 |
| OPS-W2 | **品牌防漂移补盲**（R1-9）：①running 的 BrandMark/Header 改进回流 sp-src ②Brand Guard 从「逐仓重生成清单」改为「与中枢 manifest 比对」③patrol 比对面从 brand-tokens.css 扩到全部清单文件 | S | 人为改一站品牌文件 → Brand Guard 红 + patrol 告警（演练留档） |
| OPS-W3 | running-tick 韧性（R1-1）：令牌托管按 D4 决定；patrol 增交叉断言「running watermark 新鲜度 vs cycling 近 26h 无 running-tick 运行」 | A | 模拟禁用 running-tick 一天 → patrol 出单一 issue |
| OPS-W4 | 三站 ci.yml web job 加 `pnpm run test`（R1-7，每仓 1 行）——**属各站执行、中枢验收** | S | 三仓 Actions 日志出现 node --test 步骤且绿 |
| OPS-W5 | 异地镜像（R-P0-3，roadmap 旧 R1 未做）：weekly 把各站 data.db+activities.json+parquet 推私有备份仓/对象存储，只追加 | A | 备份仓水位 = 各站 watermark；恢复演练一次 |
| OPS-W6 | System Status 页原型（阶段 5）：数据源=四站 watermark + patrol 结果 JSON | B | 一页静态站，无需新数据生产 |

### RUNNING

| ID | 任务 | P | 验收 |
|---|---|---|---|
| RUN-W1 | 隐私落地（D1/D2 决策后）：展示层降粒度 formatter + `getBoundsForGeoData` maxZoom + PRIVACY_MODE 评估；`DATA_PUBLICATION.md` 措辞与实况一致 | S | dist grep「五四大街」=0（若选 A）；fitBounds 截图含 zoom 上限证据 |
| RUN-W2 | 文案矛盾清理：CoreMetrics:80「未记录爬升」改为「爬升取 3D 实测（1,768/2,048）」；README「3D 700+」「Mapbox GL」「2013 至今」→ 实测值；coros_sync.yml:21-23 注释改写 fork 实况 | S | 三文件 grep 无旧表述；README 数字由 `scripts/` 生成或注明出处 |
| RUN-W3 | **统计口径收敛**（字典 §3 双轨清单）：JourneyStats 全局和/配速/streak/PB 候选、TrainingAnalysis 周月分桶+心率五区阈值、useActivities 地理聚合、RunTable 排序、CareerHeatmap 年度小计 → 全部下沉 `runningStats.ts`；格式化 6 项收敛（formatPace/intComma/fmtDuration/fmtKm/toFixed/formatRunTime） | A | 审计内联清单 14 处 grep 归零；「两卡同指标同值」快照测试；测试 ≥20 例 |
| RUN-W4 | 「今日」时区统一：RunCalendar 用访客时钟 vs CareerHeatmap 钉 Asia/Shanghai → 全站统一钉时区 | A | 两组件同源 helper + 单测 |
| RUN-W5 | 摘要优先加载迁移（阶段 2 遗留，running 最后做）：页面先读 career/yearly summary，明细按年 fetch + 加载态 + 深链等待 | B | eager JS ≤ 现状；首屏 JSON < 200KB；深链 ?run_id= 全回归 |
| RUN-W6 | gh-pages.yml 冗余入口删除（与 coros_sync deploy 重复） | C | workflow 列表无 gh-pages.yml；一次 push 部署验证 |

### CYCLING

| ID | 任务 | P | 验收 |
|---|---|---|---|
| CYC-W1 | **修 bug**：`CyclingDashboard/index.tsx:165` 漏传 `runs` →「最长单次/最大爬升」附注永久缺失 | S | 页面两附注渲染出数值；加一条 DOM 断言进 smoke |
| CYC-W2 | README 纠偏（R1-10）：删「只展示 ≥3km」与双口径矛盾；「8,194 条」「220 条 3D」→ 7,984 / 5,070（脚本生成） | S | grep 无旧数；数字与 data.db 一致 |
| CYC-W3 | **首屏 3.38MB meta chunk 摘要优先迁移**（体量最大、收益第一）：消费已生成的 career/yearly summary；明细按年 fetch；modulepreload 解除全量 meta | A | eager JS 从 3.38MB → <400KB（gzip 另列）；列表/地图/日历/深链全回归 + 加载态 |
| CYC-W4 | utils.ts 与 running 分叉治理（147 行）：把 running 侧 polyline 守卫等修复**反向回灌**或显式分叉登记；useActivities 双口径层保留（合理分叉） | A | diff 缩到登记过的差异清单内；共享守卫有跨站一致注释 |
| CYC-W5 | 死代码清退：SiteHero/LocationStat/YearStat/YearsStat/SVGStat + gh-pages.yml；日历/Explorer 章节号「06」撞号修正；cyclingStats.ts:11 注释纠错 | B | 构建产物组件数下降且无引用；锚点唯一 |
| CYC-W6 | 功率类需求永久冻结声明：README/矩阵写死「数据源不支持」（防未来自我立项） | S（文档级） | 矩阵 §2 🚫 行 + README 一句话 |

### HIKING

| ID | 任务 | P | 验收 |
|---|---|---|---|
| HIK-W1 | 52 个孤儿 `.scene` 清理 + bake 加 `--prune`（带最小记录数守卫，防误删） | S | `.scene` 数=侧车数=232；prune 在空数据场景下拒绝执行（测试） |
| HIK-W2 | README 纠偏：「14 条 3D」→232、「Mapbox GL」→MapLibre、爬升总数与 career 对齐 | S | grep 无旧表述 |
| HIK-W3 | 数据空洞显式化：2019–2021 69 条无轨迹 → 地图/剖面卡加「该年 N 条无 GPS（20%）」披露，不隐藏计数 | A | 卡内披露文案；watermark 不变（不修数据） |
| HIK-W4 | 最高海拔榜 + 剖面↔3D 联动（旧 roadmap 阶段 3，字段已支持：altitude_max 67.4%） | B | 榜单按 altitude_max 排序并标覆盖率；剖面选中点联动 3D 相机 |
| HIK-W5 | descent 永久「数据源不支持」登记（UI 已明示不估算，矩阵已 🚫），FIT 解析层若未来补字段再立项 | C（记录） | 矩阵行存在 |
| HIK-W6 | 若 running-tick 模式验证好，评估 hiking 是否也要兜底触发（hiking schedule 目前活着，仅观察） | C | patrol 断言：hiking watermark 10 天阈值持续绿即可 |

### HEALTH

| ID | 任务 | P | 验收 |
|---|---|---|---|
| HEA-W1 | 隐私披露修正（D3 决策后）：README.md:108 HRV「2 分钟/90 天」→ 实测「10min 众数/2024-01 起全史」；DATA_PUBLICATION 如实覆盖 `stress_series/hrv_series.csv.gz`（或按 A 方案拆公开层） | S | 声明=实测粒度；audit 文档补列两文件 |
| HEA-W2 | 质量监控补盲区：sleep_hr_avg、body 部分字段、**分期推导链路（rem 源 0%/deep 10.9% 靠 pct×总时长）** 进 quality.py 名单；前端推导值 UI 标注「由百分比推算」 | A | quality.json 覆盖上述列；REM 断供周告警演练 |
| HEA-W3 | 移动端长表：sticky 表头 + 列宽收敛（原生 JS，不加框架） | B | 390px 下表头常驻、无横向溢出 |
| HEA-W4 | smoke_dashboard.js 注释与事实对齐（实际已进 deploy 门禁） | S（一行） | 注释=workflow 实况 |
| HEA-W5 | 分析能力冻结声明：Spearman/BH-FDR/n≥30/基线走廊为唯一统计通道（矩阵已录），新指标对只准进 `CORRELATION_SPECS` | S（文档级） | 矩阵行 + 代码注释指向 |

## 2. 跨站整合方案（阶段递进）

**原则重申**：跨站只读规范化结果（watermark/summary/深链），不重算、不搬运原始记录。

| 阶段 | 内容 | 前置依赖 | 验收 |
|---|---|---|---|
| X1 契约生效 | ACTIVE_3_DATA_CONTRACT 评审定稿；三站「今日」时区、锚点注册表进契约 §6 | 本审计 | 五仓 README 链接契约；锚点注册表覆盖三站 |
| X2 治理补盲 | OPS-W2 品牌 + OPS-W4 单测 CI + OPS-W3 调度韧性 | D4 | 三项演练各有留档（改品牌红/删测试红/断 tick 告警） |
| X3 首屏达标 | CYC-W3 → RUN-W5 →（hiking 视需要） | 各站无阻塞 bug | perf-baseline 复测四站数字进 ACTIVE_PERFORMANCE_BASELINE 新版 |
| X4 ACTIVE Daily Timeline | health 日粒度 + 三站**日期级摘要**（各站新增 `timeline-<year>.json`：日→距离/时长/爬升/类型，不含 GPS/位置）按日关联；UI 在 health 站，条目跳各站 `?date=` 深链 | X1 + D1（位置粒度）+ CYC/RUN 摘要端点 | 一天三活动+睡眠关联正确；跳链全部命中；无新数据复制 |
| X5 System Status + 周报 | OPS-W6；AI 周报仅在 P0 风险全关后开评审（模型只措辞不产数值） | X2 X4 | 状态页发布；周报走隐私评审单 |

## 3. 依赖图（关键路径）

```
D1/D2/D3/D4（用户决策）
  ├─→ RUN-W1 ─┐
  ├─→ HEA-W1  ├─→ X4 Timeline ←─ CYC-W3 ─ RUN-W5（摘要端点）
  └─→ OPS-W3  │
OPS-W2 品牌补盲 ─→ X2 ─→ X5
OPS-W4 单测进 CI ─→（各站 RUN-W3/CYC-W4 改引擎的回归保护）← 先行！
HIK-W1/RUN-W2/CYC-W1/W2/HEA-W4 = 无依赖，随时可做
```

**顺序建议**：第一周做全部 S（决策除外）→ 第二周 D1-D4 + RUN-W1/CYC-W3 → 之后 X3/X4。

## 4. 全局验收（本路线图的完成定义）

1. 文档：7 条 P1 文档冲突全消（文档一致性代理复跑 0 P1）；测试数、工作流表、覆盖率在三处（README/矩阵/代码）一致。
2. 工程：三站单测进 CI；品牌漂移演练必红；running-tick 断链告警演练必响。
3. 隐私：R-P0-1/2/5 状态从 OPEN 变 CLOSED（含决策记录）。
4. 性能：四站 perf 基线复测入库，CYC eager <400KB。
5. 红线复检：无功能被重复建设（对矩阵 §1/§2 逐条）、无缺失值被伪造（抽样 grep 0 填充模式）、原始数据 git diff 只含脚本生成物。
