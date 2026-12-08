# ACTIVE 3.0 能力矩阵（2026-12-08）

> 取代 `ACTIVE_CAPABILITY_MATRIX.md`（2026-11-23）。状态定义——
> **✅ 已实现** / **🟡 部分实现** / **⬜ 未实现** / **➖ 不适用** / **🚫 数据源不支持**。
> 完整证据（file:line）见 `/tmp/opencode/audit3/{running,cycling,hiking,health,docs-consistency}.md`；
> 本表引用为摘要。冲突裁决：本矩阵+站点代码 > 旧中枢文档。

## 1. 跨站治理与工程

| 能力 | RUNNING | CYCLING | HIKING | HEALTH | ACTIVE WATCH |
|---|---|---|---|---|---|
| 品牌单一源 + 防漂移 | 🟡 BrandMark/Header 偏离 sp-src，manifest 哈希两仓不同（R1-9 双盲区） | 🟡 Brand 壳 0 差异但同盲区 | 🟡 同左 | 🟡 patch-health-*.py 通道 | 🟡 sync.sh/manifest 在，**校验器盲区**：Brand Guard 逐仓重生成清单恒绿，patrol 只比 tokens |
| 巡检 patrol | — | — | — | 被巡 | ✅ Daily Patrol 05:40 UTC 七项检查 |
| 数据水位 + SHA256 对账 | ✅ watermark+verify-dist | ✅ | ✅ | ✅（health 新鲜度步骤） | ✅ 双时钟阈值断言 |
| COROS 配额租约 | ✅ 消费方 | ✅ 消费方 + running-tick 派发方 | ✅ 消费方 | 不适用（非 FIT） | ✅ 账本 + 9 测试 |
| 统计单测 | ✅ 13 例 | ✅ 8 例 | ✅ 9 例 | ✅ 92 例 Python | ✅ 22 例 |
| **单测进 CI 门禁** | 🚨 **未**（ci.yml 只跑 check） | 🚨 未 | 🚨 未 | ✅ health_sync 跑 pytest | ✅ pnpm test |
| fork 调度事实 | ⚠️ schedule 已死（11-27 起），靠 cycling `running-tick.yml` 18:05 UTC；coros_sync.yml:21-23 注释与 README 均说谎 | ✅ 本体正常 + 替 running 代跑 | ✅ schedule 有效（周一 19:35 + 5/10 月周四） | ✅ 每日 20:05 UTC | 观测中 |
| 发布链路 | ✅ coros_sync 内 deploy；gh-pages.yml=冗余遗留 | ✅ 同构；gh-pages.yml 遗留 | ✅ | ✅ 哈希+冒烟门禁 | ➖ 不发页面 |

## 2. 运动站功能面

| 功能 | RUNNING | CYCLING | HIKING |
|---|---|---|---|
| 个人档案/Profile | ✅ hero+档案卡 | ✅ | ✅ |
| 核心指标 | ✅（「爬升不纳入指标」文案过期=口径违规一处） | ✅ 双口径 KPI | ✅ |
| 年度趋势 | ✅ | ✅ | ✅ |
| Total Journey 地理足迹 | ✅ 城市/省/国 + **省 choropleth（12 月新）** | ✅ 城市+地图 | ✅ +季节/省份筛选 |
| Personal Best | ✅ **双卡制**（官方距离窗口 + 估算，12 月新） | 🟡 有纪录卡语义（速度/爬升）无距离窗概念 | ➖ 配速 PB 不适用；最高海拔榜 ⬜ |
| 训练分析 | 🟡 周月分桶/心率五区**内联未下沉引擎** | 🟡 同型问题轻 | ➖ 轻 |
| Activity Log/表 | ✅ 分页 24/批 | ✅（7,984 条最大） | ✅ |
| 贡献热力图 | ✅ 12 月新 | ⬜ | ⬜ |
| 日历 | ✅ | ✅（与 Explorer 章节号撞「06」） | ✅ |
| 路线/轨迹 Explorer | ✅ 分片+懒加载+轨迹墙（12 月新） | ✅ 分片 | ✅ 20% 记录无轨迹=R1-8 空洞 |
| 3D 地形 | ✅ 按周烘焙 1,768 条 | ✅ 场景 5,070（README 说 220=谎） | 🟡 232 侧车 + **52 孤儿 .scene 随发布** | ➖ |
| 海拔剖面 | ➖ | 🟡 | ✅ ElevationPanel | ➖ |
| 下降/descent | 🚫（跑步不需要） | 🚫 | 🚫 elevation_loss 全空，UI 已明示不估算 | ➖ |
| 功率/FTP/NP/踏频 | ➖ | 🚫 **原始无字段**（100% 核实：power/cadence/calorie 字段不存在）——永不立项 | ➖ | ➖ |
| 爬升 | ✅ climb_terrain 86%（1,768/2,048）回填+纪录卡 | ✅ elevation_gain 60.7% 真实上报 + 覆盖率披露 | 🟡 烘焙 67.4%/设备 >0 52.3%，climbOf 合理性过滤 | ➖ |
| 心率指标 | 🟡 31% 覆盖（629/2,048），分箱在内联 | 🟡 41.9%（3,348/7,984） | 低 | ➖ |
| PNG 导出 | ✅ 12 月新（html-to-image 动态 import） | ⬜ | ⬜ | ⬜ |
| 年度目标体系 | ✅ 12 月新 | ⬜ | ⬜ | ⬜ |

## 3. 数据层与性能

| 能力 | RUNNING | CYCLING | HIKING | HEALTH |
|---|---|---|---|---|
| 摘要优先加载 | 🟡 分片+verify ✅，页面仍同步 import 全量 meta（eager ≈390KB gz 12 月实测） | 🚨 **首屏 3.38 MB chunk 全量 modulepreload**（最大痛点，摘要已生成未消费） | 🟡 体量小问题轻 | ✅ 天然日粒度 |
| 轨迹按年分片 + 懒加载 | ✅ | ✅ | ✅ | ➖ |
| 3D 场景按需 | ✅ 首屏 3D 请求=0 | ✅ | ✅（含 WebGL 边界） | ➖ |
| 列表分页 | ✅ 24/批 | ✅ | ✅ | 🟡 移动端长表可滚动但无 sticky 表头 |
| 统计引擎纯度 | 🟡 引擎存在但 JourneyStats/TrainingAnalysis/RunningDashboard/useActivities/RunTable/CareerHeatmap **残留内联聚合**（审计列 14 处） | 🟡 轻（dashboard 有局部和） | 🟡 climbOf 在引擎，残留少 | ➖（Python 侧函数化良好） |
| 格式化收敛 | 🟡 字典 §5 目标 6 项，实际 0/6（formatPace/intComma/fmtDuration/toFixed 残留） | 🟡 同构 | 🟡 同构 | ➖ |
| 死代码 | 🟡 少（gh-pages.yml 遗留） | 🚨 六组死组件（SiteHero/LocationStat/YearStat/YearsStat/SVGStat）+ gh-pages.yml | 🟡 52 孤儿 scene | 🟡 smoke_dashboard 注释与现实相反 |
| 已知功能 bug | — | 🚨 `CyclingDashboard/index.tsx:165` 漏传 `runs` →「最长单次/最大爬升」附注永久静默缺失 | — | 分期分钟数源断供（rem 0%/deep 10.9%）靠 pct 推导且不在质量监控名单 |

## 4. HEALTH 专项

| 能力 | 状态 | 证据摘要 |
|---|---|---|
| SQLite + COROS MCP 管线 | ✅ per-table watermark + COALESCE upsert 幂等回补；daily n=1060 |
| 睡眠/HRV/RHR/压力/训练负荷 | ✅ 覆盖率 98.3–99.8%（详见 METRIC_DICTIONARY §5） |
| 身体成分 | 🟡 Yunmai 秤周一同步；weight 5.4%/body_fat 4.8% 日覆盖（事件稀疏，正常）；body_fat 在 body 时间轴内 65.7% |
| 7/28 天个人基线 | ✅ `metrics.trailing_baseline(28,min_obs=20)` + UI ±1SD 走廊 |
| 相关性分析 | ✅ Spearman(`stats_rigor.py:56`) + BH-FDR(`:80`) + n≥30 + Fisher-z；5 对 lag=1；**禁止重做** |
| 数据质量监控 | 🟡 quality.py 覆盖率/伪零/MAD/断档 ✅；**盲区**：sleep_hr_avg、body 部分字段、分期推导链路不在名单 |
| 隐私边界 | 🟡 Pages 层仅日粒度 ✅；**git 历史含 5min×259k 压力 + 10min×51k HRV 序列，README 只称「日汇总」**（R-P0-5）；README.md:108「2 分钟/90 天」与实测（10min/全史）不符 |
| 分析型 UI | ✅ 假设块（7d−前28d）、bullet 条、缺失显示「—」 |

## 5. ACTIVE WATCH 专项

| 能力 | 状态 | 证据 |
|---|---|---|
| brand/sync.sh + manifest | 🟡 机制在，双盲区（R1-9） |
| patrol.mjs 七检查 + 自动 issue | ✅ 可用性/品牌/水位/提交节奏/health 质量/工作流失败/重试退避 + R9 增补：分片/深链接可达、首屏体积预算、浏览器巡检（JS 异常/390px 溢出，patrol-browser.mjs） |
| fit-quota.json 账本 + 租约 | ✅ reserve→sync→reconcile，fail-open 降级 10（设计留痕） |
| data-watermark 工具 + 基线 | ✅ write-data-watermark.mjs + state/data-baselines.json |
| 测试 28 例 | ✅ brand 6 + watermark 7 + quota 9 + dailyIndex 8 + weeklyReport 7（R7–R9 增补 15） |
| 跨站契约文档 | 🟡 本次 ACTIVE_3_* 六件套接管；旧 8 篇待加 SUPERSEDED 横幅（任务 R-D1） |
| 跨站只读索引 | ✅ tools/build-daily-index.mjs → state/daily-index.json（event_key=sport:source:source_activity_id；醒日/自然日分组；缺失透传；确定性可复算） |
| Daily Timeline 页面 | ✅ site/ + Pages 部署链路（deploy-daily.yml）+ 索引定时刷新（refresh-daily.yml，CI 检出四仓只读重建）；月视图/数据质量块/深链回原站 |
| 周报引擎 | ✅ tools/weekly-report.mjs：确定性产数 + narrativeSkeleton 槽位绑定 + validateNarrative 数字门禁；JSON+MD 双输出；LLM 措辞步骤未接入（前置=隐私评审） |

## 6. 跨站整合（目标态 vs 现状）

| 能力 | 状态 | 说明 |
|---|---|---|
| Activity 数据契约 | 🟡 | 事实存在但散落；本次固化为 `ACTIVE_3_DATA_CONTRACT.md` |
| Health↔运动关联 | ✅ 只读聚合已存在 | health 跨运动年度/月度（距离分列不相加）——**保持，勿重做** |
| ACTIVE Daily Timeline | ✅ R7/R8 落地 | 只读索引（event_key 方案）+ site/ 页面（醒日/自然日分组、月视图、质量块、深链回原站）；不含 GPS/位置（D1 无新增暴露）；Pages 部署 + 每日 CI 刷新 |
| 跨站深链标准 | ✅ | running/cycling/hiking 均消费 `?year/?date/?run_id`（+hiking `?range=`），2026-12-08 核对源码并登记契约 §6 注册表；Timeline 按 `?run_id=&date=` 消费 |
| System Status 页 | ⬜ | 阶段 5；数据源=四站 watermark + patrol 历史 |
| AI 周报 | ✅ 引擎 + 门禁（LLM 未接入） | weekly-report.mjs 确定性产数；narrativeSkeleton 五槽位全绑定 facts；validateNarrative 数字门禁；接入 LLM 前置=隐私评审（R-P0 处置完） |

## 7. 立即纠偏清单（文档 vs 实码，本矩阵已修正）

1. 旧 CAPABILITY_MATRIX §3「三站无统计单测」= 谎（13/8/9/92 存在）。
2. 旧 CAPABILITY_MATRIX 缺 running 12 月 8 项新能力（目标/热力图/省图/墙/PNG/PB 窗口/爬升回填/底图懒加载）。
3. running README「每天 18:10 UTC 定时同步」= 谎（fork schedule 死，靠 running-tick）。
4. cycling README「只展示 ≥3km」自相矛盾 +「8,194 条」「220 条 3D」= 谎（7,984 / 5,070 场景）。
5. hiking README「14 条 3D」「Mapbox GL」= 谎（232 / MapLibre）。
6. running `CoreMetrics.tsx:80`「未记录爬升」文案 = 与 1,768 条回填矛盾。
7. health README.md:108 HRV 序列粒度/跨度 = 与实测不符，且分钟级序列公开范围未在公开声明中如实披露（R-P0-5）。
