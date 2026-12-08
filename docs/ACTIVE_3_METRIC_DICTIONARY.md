# ACTIVE 3.0 指标字典（跨站层，2026-12-08）

> 分层裁决：**站点指标 → 站点字典为权威**（如 `running/docs/RUNNING_METRIC_DICTIONARY.md`）；
> 本文件只登记 ①跨站共享语义 ②跨站聚合入口 ③站点间口径差异对照。
> 规则：站点指标变更只需改站点字典；只有当指标被跨站消费（水位/摘要/深链/聚合视图）时才进本文件。

## 1. 跨站共享原子语义

| 概念 | 唯一口径 | 权威 |
|---|---|---|
| 距离 | 原始一律**米**；展示按站点 formatDistanceKm 惯例（≥100 一位小数，<100 两位） | 站点引擎 |
| 速度/配速 | 原始 m/s；配速=秒/km 加权（Σtime/Σdist，禁均值 of pace） | 站点引擎 |
| 时间分桶 | `start_date_local` 朴素时间（Asia/Shanghai）；「今天」用 Intl tz 锁定 | 本字典（强制） |
| 爬升 | running/cycling：`climb_terrain`（3D 烘焙实测）或设备 climb 字段（cycling 真实上报口径以 cyclingStats 为准）；**running 的 elevation_gain 列全空，禁用**；hiking：`climbOf` 合理性过滤后值 | 站点字典 |
| 心率 | 只有 `average_heartrate`（无区间流）；缺失=null，统计必须带 `n/N` 覆盖率 | 站点字典 |
| 缺失值 | 渲染「—」；禁止 0 填充、禁止估算顶替；估算类指标必须命名隔离（如「最快时间估算」卡） | 本字典（强制） |
| streak | 引擎按本地日期去重连算为权威；`run.streak` 数据字段仅兼容显示 | 站点引擎 |

## 2. 站点间口径差异对照（跨站聚合必须知道的事）

| 项 | RUNNING | CYCLING | HIKING | HEALTH |
|---|---|---|---|---|
| 统计口径 | career/年/月/日 scope | **≥3km / All 双口径**（跨站引用必须带 scope 标注） | career/年/季/省 | 日粒度时间序列 |
| 距离语义 | 跑步距离 | 骑行距离（双口径！） | 徒步距离（含爬升段） | 不聚合运动距离 |
| 爬升语义 | climb_terrain 烘焙 | 设备上报（真实覆盖率见矩阵） | climbOf 过滤值 | — |
| 配速 | 适用 | 展示用速度/爬升效率，不用跑配速 | 用时/爬升强度，**不用平均跑配速** | — |
| 功率 | 不适用 | **数据源不支持（原始无字段）** | 不适用 | 不适用 |
| 记录级深链 | `?run_id=` `?date=` | 站点实现为准 | 站点实现为准 | 日期锚点 |

## 3. 跨站聚合入口（只读，禁止重算）

| 聚合视图 | 输入 | 输出约束 |
|---|---|---|
| 站点新鲜度 | 各站 `data-watermark.json` | 只读 `latest_activity_date/activity_count/status` |
| 跨运动年度/月度 | health 已发布的跨运动聚合（已存在，距离分列不相加） | 距离分列不相加；时长聚合标覆盖率 |
| ACTIVE Daily Timeline（Roadmap 规划） | 各站规范化日期摘要 + 记录级深链 | 只链接不复制；跳回原站深链渲染 |
| 巡检 | patrol.mjs 六项检查 | 不改数据；异常开单一 issue |

## 4. 已锁定为「不做」的伪缺口（任何建议先过此表）

| 项 | 判定 | 依据 |
|---|---|---|
| cycling FTP / NP / 功率曲线 / 功率区间 | **数据源不支持** | 原始字段不存在（cycling 审计字段表） |
| hiking 平均跑配速类指标 | **不适用** | 徒步语义不匹配 |
| health Spearman/BH-FDR/样本量门槛重建 | **已实现** | `coros_health/stats_rigor.py` + 测试 |
| 轨迹按年分片、3D 懒加载、品牌同步、水位对账、配额租约 | **已实现** | 中枢 CAPABILITY_MATRIX §1 |
| running 目标/热力图/省图/轨迹墙/PNG/PB 窗口/爬升回填 | **已实现（2026-12）** | running HEAD ≥ 7893d398 |
| Monorepo 合并、health 框架化 | **原则禁止** | 本审计 §基本原则 |

## 5. 站点覆盖实测回填（2026-12-08）

| 站 | 关键覆盖率（实测） | 口径注记 |
|---|---|---|
| HEALTH | daily n=1060：rhr 99.7%、hrv_avg 98.9%、stress_avg 98.3%、sleep_total 99.6%、load 99.8%；**sleep_rem_min 源 0%、deep_min 10.9%**（前端 pct×总时长推导，data_quality 未监控该链路）；weight/body_fat 日覆盖 5.4/4.8%（称重稀疏事件，正常） | 分期分钟数=推导值须标注；REM 链路列入质量监控是 Roadmap 任务 |
| RUNNING | 心率 ~31%（629/2048）、climb_terrain 86%（1768/2048）、elevation_gain 0% | 见站点字典 |
| CYCLING | n=7,984（json 与 data.db 一致）：距离/时长/均速/polyline **100%**；`elevation_gain` 4,844（60.7%）；心率 3,348（41.9%）；**power/cadence/calorie 字段不存在** | 爬升=设备真实上报（非烘焙），已带覆盖率披露；3km/All 双口径引用必标 scope |
| HIKING | n=344：设备 `elevation_gain` 存在 344 / >0 仅 180（52.3%）；烘焙 `altitude_max`+`climb_terrain` 各 232（67.4%）；**descent/elevation_loss 全 0% = 数据源不支持**；2019–2021 有 69 条（20%）连 polyline 都没有 | 爬升=烘焙值优先、设备值回退（climbOf 合理性过滤）；UI 对下降已明示「无记录，不估算」✓；无轨迹 69 条为地图/剖面永久空洞 |
