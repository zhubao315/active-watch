# ACTIVE 3.0 风险登记册（2026-12-08）

> 级别：P0=隐私/数据完整性，须先决策再动展示层；P1=系统性/单点/口径风险；P2=卫生项。
> 状态：OPEN（待决策/待修复）、MITIGATED（已有机制压制）、CLOSED。

## P0 — 隐私与数据完整性

| ID | 风险 | 证据 | 现状 | 处置建议 |
|---|---|---|---|---|
| R-P0-1 | `location_country` 含**街道级** POI 文本随 activities.json 全量公开（四站同源风险） | running 审计：字段含具体 POI；`DATA_PUBLICATION.md` 表述与实况矛盾 | **OPEN（等用户二选一）**：A 展示层降粒度到区/市（不动数据）；B 修订公开声明直白写「街道级起跑地址」 | 推荐 A：formatter 级降粒度，可逆、无数据损失；决策前任何站禁止新增展示该字段的场合 |
| R-P0-2 | 单活动地图 `fitBounds` 可放大到建筑物级（zoom 无上限）+ Marker 起点即建筑 | running `getBoundsForGeoData`/RunMap；其余两站同构 | **OPEN**（与 R-P0-1 组合决策） | 默认 `maxZoom≈10.5`；轨迹模糊默认不做，保留决策记录 |
| R-P0-3 | 原始数据不可再生：FIT/SQLite/parquet 是 10 年唯一副本 | 各仓 git 历史 + data.db；曾发生 fork 静默断更 10 天 | **部分 MITIGATED**：running-tick 自愈链已建；**异地镜像未落地**（roadmap R1 未勾） | 本周落地 weekly 镜像到私有仓/对象存储（只追加）；patrol 加镜像水位检查 |
| R-P0-4 | `run_id` 76+ 条 > 2^53：JSON 往返即失真，可能错误 join/去重 | running 契约实测；有修复脚本先例 | MITIGATED（契约 §1 禁止 Node 往返；scenes 按圆整值键控） | 任何新脚本触碰 id 必须读契约 §1；CI 测试锁「往返不匹配」告警 |
| R-P0-5 | health 仓 git 公开**分钟级生理序列**：`data/stress_series.csv.gz`（5min×259k 点含 stress_hr）、`hrv_series.csv.gz`（10min×51k 点）；而 `DATA_PUBLICATION.md` 只声明「日汇总」——粒度声明与实况不符，且 git 历史不可撤销 | health 审计 `/tmp/opencode/audit3/health.md`；文件在仓内实测存在 | **OPEN** | 按 ACTIVE_PRIVACY_REVIEW「可配置发布层」路径：①声明改为如实（含分钟级）或②新仓/新分支只发布日汇总、旧史归档私有；Pages 层本身安全（仅日粒度） |

## P1 — 系统性与单点

| ID | 风险 | 证据 | 现状 | 处置建议 |
|---|---|---|---|---|
| R1-1 | **running 数据新鲜度单点**：fork schedule 被 GitHub 禁用（2026-11-27 起），全靠 cycling 仓 `running-tick.yml` 每日 18:05 UTC 派发；cycling 挂/令牌过期 → running 静默断更 | cycling workflow + fork 限制；令牌是本机 gh PAT（轮换无提醒） | OPEN（有自愈但依赖单点+人肉 PAT） | 令牌转 GitHub App 或组织级 secret；patrol 增「running watermark 新鲜但 cycling 近 26h 无 running-tick run」交叉断言 |
| R1-2 | 文档滞后成债：中枢 CAPABILITY_MATRIX（2026-11-23）未含 running 3.0 七项新能力；TEST_COVERAGE 记 running 9 例（实际 13）；性能基线未复测（world 摘出首屏后 eager 变小） | docs diff（核对子代理详证） | OPEN | 本审计 6 份 ACTIVE_3 文档接管事实源；旧文档加「已被 ACTIVE_3 取代」头注 |
| R1-3 | 三站统计引擎测试不均：running 13 / cycling 8 / hiking 9；分桶边界、心率分箱、格式化兜底覆盖不齐 | tests/*.test.mjs 计数 | 部分 MITIGATED | Roadmap 各站补测清单（矩阵带验收标准） |
| R1-4 | 首屏数据层迁移半程：分片产物与 verify 已建，但页面仍同步 import 全量 activities.json——**cycling 最重：3.38 MB meta chunk 全量 modulepreload（摘要已生成未消费，2026-12-08 实测）**；running eager ≈390KB gz；hiking 体量小 | 性能基线 §4 + cycling/running 审计 | OPEN | 按 Roadmap「摘要优先」序：CYC-W3 先行，running 次之（刚完成 3.0 改造），hiking 视需要 |
| R1-5 | fit-quota fail-open：配额账本网络失败降级 10 次/日，极端时可打爆 COROS 配额 | tools/quota_lease.py 设计 | MITIGATED（设计使然+日志） | 保持；patrol 观测降级频次即可 |
| R1-6 | 跨站聚合冲动：任何站若自行拉别站原始数据重算，口径即分叉 | 架构原则 | MITIGATED（契约 §3 只读摘要/深链） | 评审清单加一条否决项 |
| R1-7 | **三站统计单测不在 CI 门禁**：`"ci"` 脚本含 `pnpm run test`，但三仓 `ci.yml` web job 只调用 `check`+build+verify-dist+smoke，从不跑 test/`pnpm ci`——引擎回归 CI 无感（2026-12-08 三仓实测 grep） | running/cycling/hiking `.github/workflows/ci.yml:51-55` 区段；`package.json:49` | **OPEN**（修复≈每仓 1 行） | 三仓 ci.yml web job 加 `pnpm run test`；本审计后第一批落地 |
| R1-8 | hiking 2019–2021 共 69 条（20%）无 polyline 无海拔：地图/剖面/爬升永久空洞；另有 52 个孤儿 `.scene` 随 Pages 部署（284 文件 vs 侧车 232） | hiking 审计 | OPEN（数据空洞=既成事实登记不修；孤儿场景可清） | bake 脚本加 `--prune`（带最小记录数守卫）；README「14 条 3D」「Mapbox GL」两处过期随批修正 |
| R1-9 | **品牌防漂移双盲区**：running 的 `BrandMark.tsx`/`Header/index.tsx` 已偏离 `active-watch/brand/sp-src`（aria-label 改进未回流），两仓 BRAND_MANIFEST 哈希已不同；Brand Guard 逐仓**重新生成**清单故恒绿，patrol 只比对 brand-tokens.css——「一份改动四站字节一致 + 巡检兜底」当前为假 | 文档一致性审计 `/tmp/opencode/audit3/docs-consistency.md` §6 | **OPEN** | ①sp-src 吸收 running 改进（或反向同步）②Brand Guard 改为校验 manifest 与中枢真值的**等值**而非重新生成③patrol 比对面扩到全部清单文件 |
| R1-10 | 中枢文档群系统性滞后（P1×7 / P2×16 明细在 `/tmp/opencode/audit3/docs-consistency.md`）：CAPABILITY_MATRIX 把 running 12 月 8 项新能力与 PB 窗口列为未做、自称「三站无统计单测」与其引用的 TEST_COVERAGE 自相矛盾；running README 调度描述与 fork 实况相反；cycling README「只展示 ≥3km」自相矛盾且 8,194 条计数无出处；测试总数四个版本并存（实际 active-watch=22、health=92）；性能基线 running 首屏 615KB 已过期（≈393KB gz）；DATA_DICTIONARY 计数 2039/7938 vs 实况 2048/7984 | 同上 | OPEN（本次 ACTIVE_3 文档群接管事实源） | 旧 8 篇中枢文档头部加 SUPERSEDED 横幅指向 ACTIVE_3_*；各站 README 数字改由脚本生成或引用站点字典 |
| R1-11 | `utils.ts` 三站双向分叉无门禁：cycling↔running 已差 147 行，running 侧 polyline 守卫等修复未回灌；BRAND_MANIFEST 不覆盖 utils——修复各自漂移不可见 | cycling 审计；useActivities 双口径层属合理分叉除外 | OPEN | 建立「共享工具差异登记表」（进契约），running 修复反向回灌 cycling/hiking；品牌之外的共享文件如需分叉必须登记理由 |

## P2 — 卫生

| ID | 风险 | 证据 | 状态 | 建议 |
|---|---|---|---|---|
| R2-1 | cycling/hiking/health 存在未提交的 `zhubao-analytics.js` 本地改动（用户手改，勿覆盖） | git status | OPEN（等用户处置：提交或还原） | 用户决定；治理脚本先 diff 后动 |
| R2-2 | format:check 大量存量风格差异未入门禁 | TEST_COVERAGE §2 | MITIGATED（只读可观测） | 单列一次性格式收敛 PR，禁格式化 brand-tokens.css |
| R2-3 | 站点锚点无统一注册表，跨站深链靠口口相传 | 各站代码 | OPEN | 契约 §6 表即注册表，改动须登记 |
| R2-4 | health 无 JS 测试（原生 JS 无构建） | 审计 | 接受（Python 90+ 项覆盖分析层） | 若加测试用最小 node:test 冒烟，不引入构建器 |

## 决策待办（阻塞展示层变更）

1. R-P0-1 隐私 A/B 二选一 —— **用户**。
2. R-P0-2 与 1 组合定模糊与否 —— **用户**。
3. R1-1 令牌托管方式（App vs PAT 轮换备忘）—— **用户**。
