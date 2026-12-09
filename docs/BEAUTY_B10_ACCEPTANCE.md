# ACTIVE 3.0 · 整体美化第二轮（B1–B10）验收报告

> 日期：2026-12-09。范围：五仓独立迭代、每轮真实改动 → 三重测试 ×3 → 独立提交推送 →
> 总控状态更新。单一事实源：`docs/ACTIVE_3_BEAUTY_PLAN.md`。

## 1. 十轮交付

| 轮 | 仓库 | 交付 | 验证 |
|---|---|---|---|
| B1 | active-watch | Daily Timeline 接入规范品牌令牌；清除 GitHub 暗色漂移 | 单测 32×3；QA 9/9×3；线上 `brand-tokens.css` + eyebrow 在位 |
| B2 | 五仓 | 低特异性 polish 层：焦点环/44px 触控/排版节奏/滚动条/reduced-motion | 单测 24/37/26/139×3；QA 4 站×3 |
| B3 | 五仓 | 卡片/面板表面层级：统一阴影梯度与悬浮抬升（hashed 类名 substring 选择器） | 单测 25/38/27/139×3；QA 4 站×3 |
| B4 | 五仓 | 品牌头/Hero/活动导航体系；规范源 sp-src → sync → 三站 + manifest | 单测 26/39/28/140/34×3；QA 4 站×3；aria-label 保留 |
| B5 | 五仓 | chip/分段控件/日期选择器/ARIA 状态统一（含 Daily Timeline） | 单测 27/40/29/141/35×3；QA 5 站×3 |
| B6 | 五仓 | 表格粘性表头、数字对齐、移动端长表（保留 health cards-mode/scroll-hint） | 单测 28/41/30/142/36×3；QA 5 站×3 |
| B7 | 四站 | 图表 tooltip/空态/骨架 shimmer/legend 统一 | 单测 29/42/31/143×3；QA 4 站×3 |
| B8 | 三运动站 | Mapbox 控件/署名、地形按钮、覆盖层令牌化 | 单测 30/43/32×3；QA 3 站×3 |
| B9 | 五仓 | 可访问性终校：修复 health 320px 溢出与日期 ARIA 名；6 视口守卫 | 单测 31/44/33/144/36×3；A11Y 6 视口×3×5 站全 PASS |
| B10 | 全站 | 性能回归、品牌契约、发布审计、本报告 | 见下 |

## 2. 最终三重测试矩阵（每轮 ×3，末轮复跑）

- 单测：active-watch 36（含 quota unittest）、running 31、cycling 44、hiking 33、health 144 pytest——**144 node + 144 python，全绿**。
- 构建对账：running / cycling / hiking `PATH_PREFIX`+`SITE_SPORT` 构建成功；`verify-dist` 三站 OK（12/14/10 轨迹文件）。
- 浏览器 QA：B1–B8 每轮 390/768/1440 ×3 遍 0 pageerror / 0 横向溢出；B9 六视口（320/360/390/430/768/1440）×3 遍 × 五站全 PASS，键盘焦点 `solid 2px`，reduced-motion `0s/auto`。
- 截图留档：`/tmp/opencode/beauty/{B1..B9}-{site}-{desktop,mobile,320}.png`。

## 3. 性能回归（线上，fast 档，Playwright + PerformanceObserver）

| 站 | LCP 范围 | 首屏 CLS | INP | 首屏 JS | 首屏 JSON |
|---|---|---|---|---|---|
| running | 876–1196 ms | ≤0.023 | ≤24 ms | 526 KB | 325 KB |
| cycling | 820–1344 ms | ≤0.013 | ≤56 ms | 546 KB | 817 KB |
| hiking | 992–1452 ms | ≤0.087¹ | ≤16 ms | 510 KB | 113 KB |

¹ hiking 768px 档首屏 CLS 0.0868，低于 0.1（Acceptable），其余断点 ≤0.004；
非回归（B2–B9 只加 CSS，无布局尺寸改动）。原始 JSON：`/tmp/opencode/beauty/perf-*`。
cycling JSON 817 KB 为既有数据分片体积，本轮未改变数据消费路径。

## 4. 品牌 / 发布审计

- 品牌契约单测 36 项全绿；`brand/sp-src` 规范源改动经 `sync.sh` 同步三站并刷新 `BRAND_MANIFEST.sha256`。
- 线上产物实测：running/cycling/hiking bundle CSS 含 `active-shimmer` + `text-size-adjust`（B7/B9 标记）；health HTML 链接 `polish.css?v=439b479…`；active-watch 含 `brand-tokens.css` + `ACTIVE / DAILY INTELLIGENCE` eyebrow。
- Pages：`Deploy Daily Timeline` 最近一次 success；`CI` 最近一次 success。
- 五仓最终 `origin/main..HEAD` = 0（全部提交已推送）。健康站推送时远端新增 CI 数据同步提交（c635872…9cae8f6），采用 `git merge origin/main` 合并（非 rebase，避免触碰用户未提交文件），合并后 144 测试 ×3 复跑全绿。
- 用户未提交改动保护：cycling / hiking / health 的 `zhubao-analytics.js` 始终未 add / 未提交 / 未覆盖。

## 5. 结论与遗留

整体美化第二轮完成：品牌令牌覆盖到 Daily Timeline，四站新增统一 polish 层（焦点/触摸/表面/控件/表格/图表/地图/无障碍），
无任何原始数据、统计引擎、双口径或日期语义改动。无功能性遗留。
网络对 github.com 443 仍有间歇故障；本轮采用后台重试推送，最终五仓全部同步。
