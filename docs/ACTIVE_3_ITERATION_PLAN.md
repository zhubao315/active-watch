# ACTIVE 3.0 — 十轮迭代总控计划

> 用户指令（2026-12-08）：所有任务书全量实现，测试 3 遍，更新并提交发布；
> 系统工程持续优化，共 10 轮迭代并发布。
> 本文件是十轮的单一事实源：每轮完成即更新状态并提交。

## 全局红线（每轮都适用）

1. 五仓独立，不合 Monorepo；各仓独立提交、独立发布。
2. 原始数据（SQLite/CSV/FIT/GPX/activities.json）永不改动。
3. 缺失保持缺失，不插值不伪造（含速度序列/高程序列/功率——数据边界见 `cycling/docs/CYCLING_3_PLAN.md`）。
4. 统计单源：各站 `*Stats.ts` / `stats_rigor.py`；不建第二套引擎。
5. 每轮测试 3 遍：单测 → 构建+对账 → 浏览器 QA（Playwright）。
6. 醒来日/自然日语义、3km/All 双口径、scope 一致性不可破坏。

## 十轮计划

| 轮 | 仓库 | 内容 | 状态 |
|---|---|---|---|
| R1 | active-watch | P0 文档治理：能力矩阵校准（单测 26 项/HEALTH 3.0/RUNNING·CYCLING 迁移状态）+ 本总控 | ✅ eb4b4e6 |
| R2 | cycling | Summary-First 迁移落地：构建验证 + QA + 三报告 + 提交推送 | ✅ f83d99d（15/15 QA×3 遍 0 error；三报告 docs/CYCLING_3_R2_*.md） |
| R3 | cycling | Performance Lab A：爬升分析（VAM/每公里爬升/趋势，2022+ 口径）+ 均速趋势面板（诚实降级文案）+ 日历指标切换（scope 感知） | ✅ 6b2df85（引擎 +10 单测共 27；QA 0 error；诚实降级三文案在位） |
| R4 | cycling | Performance Lab B：重复路线识别（polyline 几何+方向+距离多因子）+ 复骑对比 + 地理双口径（设备/GPS 推导分开） | ✅ 6bbf54c（routeGroups 引擎 6 单测；12 条重复路线实测；双口径三分列） |
| R5 | hiking | Mountain Explorer 范围筛选（距离/爬升/最高海拔三维 AND + 深链接）；里程碑经勘察已有（records 四项可回溯+里程碑 chips+季节/省份点击） | ✅ 690b42b |
| R6 | hiking | 剖面分析（▲▼极值/坡度读数/上下坡区段/累计爬升，scrub↔3D 联动）+ Route Gallery（sparkline+五维筛选+分片订阅）+ 移动验收 320/390/768 零溢出；「剖面→地图」因场景无地理参考不做假同步（文档声明） | ✅ 5179263+8427b8f |
| R7 | active-watch | Daily Timeline MVP：只读跨站索引（sport+source+source_activity_id → event_key；健康 date/metric/timezone/quality）+ 每日时间线页面 | ✅ 0c8dfb2+ece0b69（CI 绿 0c14c8c；**人工**：仓库 Settings→Pages→Source=GitHub Actions 开启一次后 deploy-daily 才落地） |
| R8 | active-watch | Timeline 深化：月视图（日历格+按运动着色点）、三运动筛选、深链接回原站、当日汇总（距离分列/时长）、数据质量块（四源对账+sha 溯源） | ✅ 08c23e8+后续 |
| R9 | active-watch | AI 周报（确定性引擎产数 + validateNarrative 门禁 + JSON/MD 双输出）+ patrol 增强（分片/深链接可达、首屏体积预算、headless 浏览器巡检 JS 异常/移动溢出） | ✅ 08c23e8→13de16d，CI 全绿（f619bbf 验证） |
| R10 | 全站 | 生态验收：性能基线重采（Running 改版后）、五仓文档终校、三重测试矩阵复跑、发布审计 | ✅ 见下节验收记录（running b4cfdc4d+d25d0531） |

## R10 全站验收记录（2026-12-08）

- **三重测试矩阵复跑**：active-watch 28+quota OK；hiking 23；cycling 34；running 21；health 135 pytest——全绿（241 node + 135 python）。
- **性能基线重采**（Running Summary-First 改版后，线上口径）：首屏 JS 513KB（旧版 2.4MB，−68%）；LCP 中位 ~1.5s fast / ~3s slow-4g；首屏 CLS 全档 ≤0.021 Good；INP ≤80ms。原始数据与说明：running `docs/perf-baseline/running-r10-2026-12.json` + `docs/PERF_BASELINE.md` §5。注：本地 Resource Timing 在服务器重启后失真（ts=300B/eb=0，curl 对照全量 200），故采线上，文档如实记录。
- **发布审计**（线上实测）：running/cycling/hiking/health 四站均 200；cycling 线上包含 R3+R4（「重复路线与复骑对比」特征串在包内，PerformanceLab/Profile 摘要条 DOM 在位）；hiking 线上包含 R5/R6（剖面/上升速度/廊/里程碑特征串在位）；active-watch CI 最新绿。
- **分片构建器同源**：running `build-data-shards.mjs` 与 cycling 对齐（homeProvince + buildUiScalars 可选钩子，d25d0531）。
- **遗留人工步骤**：active-watch Settings→Pages→Source=GitHub Actions 需人工开启一次（token 无管理员权限，enablement 实测无效），开启后 Daily Timeline 才对外发布。
- **用户决策项（不在本轮范围）**：health 隐私 D1/D2、分钟级序列 D3、running-tick 令牌 D4（见 health/ACTIVE_3_ROADMAP.md）。

## 已完成基线（本计划之前）

- HEALTH 3.0 §二–§七：8 提交已推送（67f74c7），135 测试，verify_release 15/15，五份报告。
- RUNNING Summary-First：已推送（cc19058b），21 测试。
- CYCLING：R2–R4 已完成（迁移+表现实验室+重复路线，见上表）。
- HIKING：R5/R6 已完成（690b42b→c883eb8，已推送发布）。

## 轮次完成定义（DoD）

每轮结束必须：① 单测全绿 ② 构建+数据对账全绿 ③ Playwright/浏览器 QA 无运行时错误
④ 独立提交（不混入用户未提交改动）⑤ 推送发布 ⑥ 更新本表状态。
