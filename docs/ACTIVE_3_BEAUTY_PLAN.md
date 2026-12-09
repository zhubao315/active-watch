# ACTIVE 3.0 · 整体美化十轮迭代总控（B1–B10）

> 用户指令（2026-12-09）：在已完成的功能十轮（R1–R10）之上，继续做「整体美化」系统工程——
> 全部实现、每轮测试 3 遍、更新、提交、发布，共 10 轮迭代与优化。
> 本文件是第二轮美化的单一事实源：每轮完成即更新状态并提交。

## 不可违反的红线（继承 R 轮）

1. 五仓独立，不合 Monorepo；HEALTH 原生 JS + Chart.js，三运动站 React + TS + Vite。
2. 原始数据（SQLite/CSV/FIT/GPX/activities.json）永不改；缺失不伪造。
3. 统计单源（`*Stats.ts`）不动；3km/All 双口径、醒来日/自然日语义不破坏。
4. `brand/brand-tokens.css` 是品牌单一事实源；不硬编码颜色，令牌驱动。
5. cycling/hiking/health 的 `zhubao-analytics.js` 为用户未提交改动：**绝对不 add、不提交、不覆盖**。
6. 每轮 DoD：单测全绿 → 构建/契约对账全绿 → 浏览器 QA ×3 遍（0 pageerror、移动零溢出）→ 独立提交 → 推送 → 更新本表。

## 十轮范围

| 轮 | 仓库 | 内容 | 状态 |
|---|---|---|---|
| B1 | active-watch | ACTIVE DAILY 接入品牌令牌：色彩/字体/卡片/徽标/动效统一，消除 GitHub 暗色漂移 | ✅ 品牌令牌单一事实源（site/brand-tokens.css 与 canonical 字节相同 + sync.sh 同步）；单测 32×3、QA 9/9×3 零错误零溢出；#0d1117 等漂移色全清 |
| B2 | 全站 | 跨站「polish 层」：排版节奏、焦点环、选中态、滚动条、reduced-motion、字距统一（令牌驱动，不改业务 CSS 主体） | ✅ 四站独立提交；单测 24/37/26/139 ×3、QA 4 站×3 遍全 PASS |
| B3 | 全站 | 卡片与表面层级：统一圆角/描边/悬浮抬升/阴影梯度，深浅主题一致 | ✅ 零特异性 substring 选择器覆盖 hashed 模块类名；单测 25/38/27/139 ×3、QA 4 站×3 遍全 PASS |
| B4 | 全站 | 导航与标题体系：品牌头、章节 eyebrow、当前项态、返回顶部/跳转链接样式 | ✅ 共享品牌组件单一事实源（sp-src→sync→三站+manifest）；保留 aria-label=ACTIVE；单测 26/39/28/140/34 ×3、QA 4 站×3 遍全 PASS |
| B5 | 全站 | 控件体系：按钮/筛选 chip/下拉/日期选择/输入态（≥44px 触控目标、disabled/focus/active） | ✅ ARIA 状态驱动视觉；五站单测 27/40/29/141/35 ×3、QA 5 站×3 遍全 PASS |
| B6 | 全站 | 表格与移动端长表：粘性表头、关键列优先、横向滚动提示、数字 tabular-nums、CSV 导出按钮打磨 | ✅ 五站单测 28/41/30/142/36 ×3、QA 5 站×3 遍全 PASS；保留既有 cards-mode/scroll-hint |
| B7 | 全站 | 图表与状态：tooltip/legend/空状态/加载骨架/错误重试的视觉统一（Health Chart.js + 三站 React） | ✅ 单测 29/42/31/143 ×3、QA 4 站×3 遍全 PASS；shimmer 遵守 reduced-motion |
| B8 | 三运动站 | 地图 / 3D / 海拔剖面浮层：图例、控件、剖面游标、选中态的视觉打磨 | ✅ Mapbox 控件/署名与地形按钮令牌化；单测 30/43/32 ×3、QA 3 站×3 遍全 PASS |
| B9 | 全站 | 可访问性与动效终校：对比度、focus-visible、prefers-reduced-motion、ARIA、320/390/768/1440 视口 | ✅ 修复健康站 baseline-grid 320px 溢出与日期输入 ARIA 名；6 视口×3 遍×5 站全 PASS；单测 31/44/33/144/36 ×3 |
| B10 | 全站 | 发布验收：品牌契约 + 性能回归 + 五仓三重测试矩阵 ×3 + 发布审计 | ✅ docs/BEAUTY_B10_ACCEPTANCE.md：144 node+144 python 全绿；线上四站 + Daily 实测；五仓全部推送 |

## 测试口径

- 单测：running `npm test`（21）/ cycling `npm test`（34）/ hiking `node --test tests/*.mjs`（23）/ health `pytest`（135）/ active-watch `node --test tests/`（28）+ quota。
- 构建对账：三运动站 `PATH_PREFIX` + `SITE_SPORT` 构建、`verify-shards`/`verify-dist`；active-watch brand contract + patrol。
- 浏览器 QA：Playwright（headless Chromium）3 遍/轮，检查 pageerror=0、390px 零横向溢出、关键 DOM 在位；截图留档 `/tmp/opencode/beauty/`。
- 每轮 Git 提交只包含该轮文件；用户未提交改动永不入暂存区。
