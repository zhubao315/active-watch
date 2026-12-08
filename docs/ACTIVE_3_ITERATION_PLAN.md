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
| R9 | active-watch | AI 周报（确定性引擎产数 + validateNarrative 门禁 + JSON/MD 双输出）+ patrol 增强（分片/深链接可达、首屏体积预算、headless 浏览器巡检 JS 异常/移动溢出） | ✅ 本地全绿，CI 待验证 |
| R10 | 全站 | 生态验收：性能基线重采（Running 改版后）、五仓文档终校、三重测试矩阵复跑、发布审计 | ⬜ |

## 已完成基线（本计划之前）

- HEALTH 3.0 §二–§七：8 提交已推送（67f74c7），135 测试，verify_release 15/15，五份报告。
- RUNNING Summary-First：已推送（cc19058b），21 测试。
- CYCLING 迁移代码：全绿待构建验证（R2）。

## 轮次完成定义（DoD）

每轮结束必须：① 单测全绿 ② 构建+数据对账全绿 ③ Playwright/浏览器 QA 无运行时错误
④ 独立提交（不混入用户未提交改动）⑤ 推送发布 ⑥ 更新本表状态。
