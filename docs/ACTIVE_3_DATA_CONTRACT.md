# ACTIVE 3.0 数据契约（2026-12-08）

> 目的：跨站可互操作的最小公共契约。**各站域内指标仍由各自引擎与站点字典权威定义**；
> 本文件只约束跨站交换、水位、时间语义与质量红线。
> 冲突裁决顺序：站点字典（如 `running/docs/RUNNING_METRIC_DICTIONARY.md`）> 本契约 > 中枢旧文档。

## 1. Activity 数据契约（running / cycling / hiking 的 activities.json）

| 字段 | 类型 | 语义 | 缺失语义 |
|---|---|---|---|
| `run_id` | number | 活动 ID（COROS activityId） | 必有；**76+ 条 > 2^53**，浏览器 JSON 会圆整——禁止在 Node 往返 JSON 后当原值用（running 有修复脚本 `repair_run_ids_rh.py` 先例） |
| `type` / `subtype` | string | `run` / `ride` / `hike` 等；同步层已过滤 | 过滤规则见站点字典 §4 |
| `distance` | **米** (number) | 总距离 | 必有 |
| `average_speed` | **m/s** | distance/moving_time | 必有 |
| `moving_time` | string `'H:MM:SS'`（可含 `'N days, '` 前缀） | 移动时间 | 必有 |
| `start_date` / `start_date_local` | string `'YYYY-MM-DD HH:MM:SS'` | UTC / 本地朴素时间；**一切分桶与展示只用 local**（running 实测 106 条 UTC==local 不可复原，严格解析禁用，只允许 `[:19]` 容错） | 必有 |
| `climb_terrain` | number 米 / null | 3D 烘焙实测爬升（running/cycling 爬升权威） | **null=缺失**，UI 渲染「—」；`elevation_gain` 列（running）全空=历史遗留，不得用作爬升源 |
| `average_heartrate` | number bpm / null | 均值心率 | running 覆盖 ~31%；缺失不计 0；任何 HR 统计必须带覆盖率披露 |
| `summary_polyline` | string / 剥离 | 构建期 split 剥出到 `data/tracks/tracks-<year>.json`，运行时按需 fetch | `has_track: boolean` 标记几何存在 |
| `location_country` / `location_resolved` | string | 设备地址 / 轨迹反查地址（设备值优先） | **隐私敏感：含街道级 POI（RISK_REGISTER R-P0-1）** |
| `has_track` | boolean | 构建期注入 | 必有（split 后） |
| `streak` | number | 兼容显示字段 | **非权威**；权威 streak 由引擎按 local 日期算 |

站点差异登记：
- cycling 存在 **≥3km / All 双口径**：任何跨站引用 cycling 距离必须标注口径（`scope` 字段或明确文字）。
- hiking 爬升字段命名以站点引擎 `climbOf` 校验为准（海拔上限 2.5×、距离上限 100 m·km⁻¹ 合理性过滤，见其 stats.test）。
- 功率字段：**cycling 原始数据没有**——FTP/NP/功率曲线 = 数据源不支持，永不入契约。

## 2. Health 时间序列契约（health 仓）

- 存储：SQLite（`data.db`）+ CSV/gzip 导出；粒度=日（睡眠/HRV/RHR/压力/负荷），身体成分按测量事件。
- 键：`date`（`YYYY-MM-DD`，Asia/Shanghai 本地日）。
- 指标列口径归 health 站点文档；跨站只读其**已发布 JSON 摘要**，不回源重算。
- 分析红线：统计结论必须经由 `coros_health/stats_rigor.py`（Spearman、BH-FDR、n≥30 门槛）——已实现，跨站禁止另建相关性通道。

## 3. 水位与对账（已有，锁定为契约）

- `data-watermark.json` schema_version=1（字段定义见旧 `ACTIVE_DATA_DICTIONARY.md` §1，继续有效）。
- 双时钟阈值：running/cycling 3 天、hiking 10 天、health 各自阈值——**阈值调整属契约变更，需改 patrol 与本文件**。
- 构建对账：`build-data-shards.mjs` ↔ `verify-shards.mjs` / 各站 `verify-dist.mjs` 的 SHA256 + 条数 + 年份齐全检查为发布门禁，不得旁路。

## 4. 时区规范

- 一切用户可见分桶/标签 = `start_date_local` 朴素时间，隐含 **Asia/Shanghai**。
- 前端「今天」类判断必须显式锁定时区（running CareerHeatmap 今日标记用
  `Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai'})`，为全站范式）。
- 服务器/cron 时间（UTC）只用于运维新鲜度计算，不进统计。

## 5. 数据质量红线

1. 缺失值渲染「—」，永不 0 填充、永不估算顶替（PB 估算卡必须显式命名「估算」并隔离）。
2. 覆盖率随行披露：`n / N`（爬升、心率、地点解析等）。
3. 排除规则（类型过滤、GPS 漂移白名单、去重清单、误触 <100m）在同步/修复层，展示层不得自行加过滤。
4. 原始数据只增改；修复走既有脚本护栏，任何站不得在展示层改写原始记录。

## 6. 跨站深链标准

各站 query 参数（现状即标准，扩展需登记）：

| 站 | 参数 | 语义 |
|---|---|---|
| running | `?year=YYYY` `?date=YYYY-MM-DD` `?run_id=N` | 年视图 / 当日详情 / 选中活动+地图 |
| running | `#heatmap` `#provinces` `#wall` `#calendar` `#journey` `#explore` `#training` `#map` | 区块锚点 |
| cycling | `?year=YYYY` `?date=YYYY-MM-DD` `?run_id=N`（`src/utils/urlState.ts`） | 年视图 / 当日详情 / 选中活动（2026-12-08 核对） |
| hiking | `?year=YYYY` `?date=YYYY-MM-DD` `?run_id=N` `?range=`（`src/utils/urlState.ts`） | 年/日/选中活动 + Explorer 范围筛选深链（2026-12-08 核对） |
| health | `?date=YYYY-MM-DD` + 页内锚点 | 当日详情 |

跨站跳转格式：`https://zhubao315.github.io/<site>/#<anchor>` 或带 query 深链；
跨站聚合视图（ACTIVE Daily Timeline，active-watch site/）**只链接记录级深链
`?run_id=N&date=YYYY-MM-DD`，不复制数据**——三运动站均消费该参数对（已核对），
Timeline 索引本身不含 GPS/位置。

## 7. 变更流程

契约字段变更：改本文件 → 影响评估（站点字典 + patrol + verify 脚本）→ 各站 PR 单独落地 →
patrol 观察一个周期。禁止先改代码后补文档。
