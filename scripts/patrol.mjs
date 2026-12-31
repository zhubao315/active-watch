#!/usr/bin/env node
// ACTIVE daily patrol: checks all four public sites and opens ONE GitHub
// issue only when something actually needs attention. No news is good news.
//
//   - every site answers HTTP 200 and speaks the ACTIVE brand
//   - brand-tokens.css is one blob across the four repos (source of truth),
//     and the favicon served online is byte-identical (deployed truth)
//   - data freshness comes from each site's data-watermark.json (real data
//     dates / counts / checksum), not from the last code commit
//   - no workflow has failed on a default branch in the last 36 hours
//
// Design rules (2026-11-18):
//   * a failed API query is an INCIDENT, never a silent `continue`
//   * every check logs its start/end/result into the issue body
//   * retries use bounded backoff for 429 / 5xx / network errors
//   * `actions: read` is required for the workflow-runs query
//
// Runs from .github/workflows/patrol.yml with GITHUB_TOKEN available.

import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { validateWatermark } from './data-watermark.mjs';

const API = process.env.GITHUB_API || 'https://api.github.com';
const PAGES = 'https://zhubao315.github.io';
const SITES = [
  { key: 'running', repo: 'running', branch: 'main', maxAgeDays: 3, brandPath: 'src/styles/brand-tokens.css', favicon: '/running/brand/favicon-32.png' },
  { key: 'cycling', repo: 'cycling', branch: 'main', maxAgeDays: 3, brandPath: 'src/styles/brand-tokens.css', favicon: '/cycling/brand/favicon-32.png' },
  { key: 'hiking', repo: 'hiking', branch: 'main', maxAgeDays: 8, brandPath: 'src/styles/brand-tokens.css', favicon: '/hiking/brand/favicon-32.png' }, // weekly sync by design
  { key: 'health', repo: 'health', branch: 'main', maxAgeDays: 3, brandPath: 'dashboard/brand-tokens.css', favicon: '/health/brand/favicon-32.png' },
];
for (const s of SITES) s.url = `https://zhubao315.github.io/${s.key}/`;

const BASELINES = JSON.parse(
  fs.readFileSync(new URL('../state/data-baselines.json', import.meta.url), 'utf8')
);

const incidents = [];
const notes = [];
const checkLog = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------- http layer ----
// Returns { status, json, error }. Never throws: callers must handle all three
// outcomes. A network failure or a non-200 is surfaced as an incident.
const gh = async (path, { attempts = 3 } = {}) => {
  let last = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(API + path, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: AbortSignal.timeout(45_000),
      });
      if ([429, 500, 502, 503, 504].includes(r.status) && i < attempts - 1) {
        const wait = 1000 * 2 ** i + Math.floor(Math.random() * 500);
        last = `HTTP ${r.status}`;
        await sleep(wait);
        continue;
      }
      let json = null;
      if (r.status < 400) {
        try {
          json = await r.json();
        } catch (e) {
          return { status: r.status, json: null, error: `响应 JSON 解析失败：${e.message}` };
        }
      }
      return { status: r.status, json, error: null };
    } catch (e) {
      last = e.message;
      if (i < attempts - 1) await sleep(1000 * 2 ** i);
    }
  }
  return { status: 0, json: null, error: last || 'unknown network error' };
};

const web = async (url, { attempts = 2 } = {}) => {
  let last = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(45_000) });
      if (r.status >= 500 && i < attempts - 1) {
        last = `HTTP ${r.status}`;
        await sleep(1000 * 2 ** i);
        continue;
      }
      return r;
    } catch (e) {
      last = e.message;
      if (i < attempts - 1) await sleep(1000 * 2 ** i);
    }
  }
  throw new Error(last || 'fetch failed');
};
const md5 = (buf) => createHash('md5').update(new Uint8Array(buf)).digest('hex');

// Wrap every logical check so the issue body records start/end/result, and an
// unexpected exception becomes an incident instead of aborting the patrol.
async function check(label, fn) {
  const started = Date.now();
  const before = incidents.length;
  let outcome = 'ok';
  try {
    await fn();
  } catch (e) {
    incidents.push(`${label}: 巡检自身异常（${e.message}）`);
  }
  if (incidents.length > before) outcome = '异常';
  checkLog.push(`${label}: ${outcome} (${Date.now() - started}ms)`);
}

// ------------------------------------------------------------ sites live ----
await check('站点可用性', async () => {
  for (const site of SITES) {
    let res;
    try {
      res = await web(`${site.url}?nocache=${Date.now()}`);
    } catch (e) {
      incidents.push(`${site.key}: 站点无法访问（${e.message}）`);
      continue;
    }
    const html = await res.text();
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    if (res.status !== 200) incidents.push(`${site.key}: 站点返回 HTTP ${res.status}`);
    else {
      if (!title.startsWith('ACTIVE /')) incidents.push(`${site.key}: 页面标题异常「${title}」`);
      if (html.includes('ZB ACTIVE')) incidents.push(`${site.key}: 页面出现旧母品牌名 ZB ACTIVE`);
    }
  }
});

// -------------------------------------------------- brand source identity ----
await check('品牌源文件同源', async () => {
  const blobs = {};
  for (const site of SITES) {
    const { status, json, error } = await gh(`/repos/zhubao315/${site.repo}/contents/${site.brandPath}?ref=${site.branch}`);
    if (error) incidents.push(`${site.key}: 读取品牌源文件网络失败（${error}）`);
    else if (status !== 200) incidents.push(`${site.key}: 无法读取 ${site.brandPath} (HTTP ${status})`);
    else if (!json?.sha) incidents.push(`${site.key}: 品牌源文件响应缺少 sha`);
    else blobs[site.key] = json.sha;
  }
  if (Object.keys(blobs).length === SITES.length && new Set(Object.values(blobs)).size > 1) {
    incidents.push(`brand-tokens.css 四仓不再同源：${Object.entries(blobs).map(([k, v]) => `${k}=${v.slice(0, 8)}`).join(' ')}`);
  } else if (Object.keys(blobs).length === SITES.length) {
    notes.push(`brand-tokens.css 四仓同源 (${Object.values(blobs)[0].slice(0, 8)}) ✓`);
  }
});

// -------------------------------------------------- brand deployed identity ----
await check('线上品牌文件一致', async () => {
  const favicons = {};
  for (const site of SITES) {
    try {
      const r = await web(`${PAGES}${site.favicon}?v=${Date.now()}`);
      if (r.status !== 200) incidents.push(`${site.key}: 线上品牌文件 ${site.favicon} HTTP ${r.status}`);
      else favicons[site.key] = md5(await r.arrayBuffer());
    } catch (e) {
      incidents.push(`${site.key}: 线上品牌文件 ${site.favicon} 拉取失败（${e.message}）`);
    }
  }
  if (Object.keys(favicons).length === SITES.length) {
    if (new Set(Object.values(favicons)).size > 1) incidents.push('线上 favicon-32.png 四站不一致（部署副本漂移）');
    else notes.push('线上共享品牌文件四站一致 ✓');
  }
});

// ------------------------------------------------------- data freshness ----
// Sport sites: trust their generated watermark, not the last git commit.
await check('运动站数据水位', async () => {
  for (const site of SITES.filter((s) => s.key !== 'health')) {
    let w;
    try {
      const r = await web(`${site.url}data-watermark.json?_=${Date.now()}`);
      if (r.status !== 200) {
        incidents.push(`${site.key}: data-watermark.json HTTP ${r.status}`);
        continue;
      }
      w = await r.json();
    } catch (e) {
      incidents.push(`${site.key}: data-watermark.json 拉取/解析失败（${e.message}）`);
      continue;
    }
    const policy = BASELINES.sites[site.key] || {};
    const failures = validateWatermark(w, {
      site: site.key,
      maxSourceAgeDays: policy.max_source_age_days ?? site.maxAgeDays,
      maxActivityAgeDays: policy.max_activity_age_days ?? site.maxAgeDays,
      baseline: policy.activity_count,
      minCountRatio: BASELINES.min_count_ratio,
    });
    if (failures.length) {
      incidents.push(`${site.key}: 数据水位异常 — ${failures.join('; ')}`);
    } else {
      notes.push(`${site.key}: 数据截至 ${w.latest_activity_date}（${w.activity_count} 条，${w.build_version}）✓`);
    }
  }
});

// Legacy / redundancy signal: commit cadence still reported as a note only.
await check('仓库提交节奏', async () => {
  for (const site of SITES) {
    const { status, json, error } = await gh(`/repos/zhubao315/${site.repo}/commits?sha=${site.branch}&per_page=1`);
    if (error) {
      incidents.push(`${site.key}: 无法读取最近提交（${error}）`);
      continue;
    }
    if (status !== 200 || !Array.isArray(json)) {
      incidents.push(`${site.key}: 读取最近提交异常 (HTTP ${status})`);
      continue;
    }
    const when = new Date(json[0]?.commit?.committer?.date ?? 0);
    const ageDays = (Date.now() - when.getTime()) / 86_400_000;
    if (ageDays > site.maxAgeDays) {
      incidents.push(`${site.key}: 代码提交已停滞 ${ageDays.toFixed(1)} 天（阈值 ${site.maxAgeDays} 天）`);
    }
  }
});

// health's own quality report
await check('health 数据质量', async () => {
  try {
    const r = await web(`https://zhubao315.github.io/health/data_quality.json?_=${Date.now()}`);
    if (r.status === 200) {
      const q = await r.json();
      const lag = (Date.now() - new Date(q.latest_data_date + 'T00:00:00+08:00').getTime()) / 86_400_000;
      if (lag > 2.5) incidents.push(`health: 最新数据日期 ${q.latest_data_date} 已落后 ${lag.toFixed(1)} 天`);
      else notes.push(`health: 最新数据 ${q.latest_data_date} ✓`);
      if (q.status && q.status !== 'ok') incidents.push(`health: data_quality.status = ${q.status}`);
    } else incidents.push(`health: data_quality.json HTTP ${r.status}`);
  } catch (e) {
    incidents.push(`health: data_quality.json 拉取失败（${e.message}）`);
  }
});

// --------------------------------------------- deep links & shard reachability ----
// A summary-first page is only as good as its on-demand shards: sample the
// newest year shard of every scope per sport site plus the health day deep
// link, and fail loudly on a 404 (the "深链接 404" patrol item).
await check('分片与深链接可达', async () => {
  for (const site of SITES.filter((s) => s.key !== 'health')) {
    try {
      const mr = await web(`${site.url}data/data-manifest.json?_=${Date.now()}`);
      if (mr.status !== 200) {
        incidents.push(`${site.key}: data-manifest.json HTTP ${mr.status}`);
        continue;
      }
      const manifest = await mr.json();
      const scopes = manifest.scopes || {};
      let probed = 0;
      for (const [scope, info] of Object.entries(scopes)) {
        const shard = (info.shards || [])[0]; // newest year
        if (!shard) continue;
        const url = `${site.url}data/yearly-activities/${scope}/${shard.year}.json`;
        const sr = await web(url);
        probed++;
        if (sr.status !== 200) {
          incidents.push(`${site.key}: 分片 ${scope}/${shard.year}.json HTTP ${sr.status}（按需加载会断）`);
        }
      }
      if (probed) notes.push(`${site.key}: ${probed} 个最新年份分片可达 ✓`);
    } catch (e) {
      incidents.push(`${site.key}: 分片探测失败（${e.message}）`);
    }
  }
  // health deep link: a specific day must render (static host, always 200,
  // but a rename of data files would silently break it)
  try {
    const r = await web(`${PAGES}/health/?date=2026-01-15&_=${Date.now()}`);
    if (r.status !== 200) incidents.push(`health: 深链接 ?date= HTTP ${r.status}`);
    else notes.push('health: ?date= 深链接可达 ✓');
  } catch (e) {
    incidents.push(`health: 深链接拉取失败（${e.message}）`);
  }
});

// ------------------------------------------------ first-paint data budget ----
// Regression guard on the summary-first architecture: the first-paint JSON
// (career summary) must stay small. A 40% growth over the recorded baseline
// is an incident — that is exactly the regression Summary-First prevents.
await check('首屏数据体积预算', async () => {
  for (const site of SITES.filter((s) => s.key !== 'health')) {
    try {
      const r = await web(`${site.url}data/career-summary.json?_=${Date.now()}`);
      if (r.status !== 200) {
        incidents.push(`${site.key}: career-summary.json HTTP ${r.status}`);
        continue;
      }
      const bytes = (await r.arrayBuffer()).byteLength;
      const kb = Math.round(bytes / 1024);
      const budget = BASELINES.first_paint_kb?.[site.key];
      if (budget && bytes > budget * 1024 * 1.4) {
        incidents.push(`${site.key}: 首屏 career-summary ${kb}KB 超预算 ${budget}KB 的 140%`);
      } else {
        notes.push(`${site.key}: 首屏摘要 ${kb}KB${budget ? `（预算 ${budget}KB）` : ''} ✓`);
      }
    } catch (e) {
      incidents.push(`${site.key}: career-summary 拉取失败（${e.message}）`);
    }
  }
});

// --------------------------------------------------- workflow failures ----
await check('工作流失败', async () => {
  for (const site of SITES) {
    const path = `/repos/zhubao315/${site.repo}/actions/runs?branch=${site.branch}&per_page=8`;
    const { status, json, error } = await gh(path);
    if (error) {
      incidents.push(`${site.key}: 工作流查询失败（网络/API：${error}）`);
      continue;
    }
    if (status === 403) {
      incidents.push(`${site.key}: 工作流查询权限不足（需要 actions: read）`);
      continue;
    }
    if (status !== 200) {
      incidents.push(`${site.key}: 工作流查询失败 (HTTP ${status})`);
      continue;
    }
    if (!json || !Array.isArray(json.workflow_runs)) {
      incidents.push(`${site.key}: 工作流查询返回结构异常`);
      continue;
    }
    // Judge each workflow by its newest run only: a failure that was already
    // followed by a green rerun is not an open incident.
    const newest = {};
    for (const run of json.workflow_runs) newest[run.name] ??= run;
    for (const run of Object.values(newest)) {
      if (run.conclusion === 'failure' && Date.now() - new Date(run.created_at).getTime() < 36 * 3600_000) {
        incidents.push(`${site.key}: 工作流「${run.name}」最近一次运行失败（${run.event}，${run.html_url}）`);
      }
    }
  }
});

// --------------------------------------------------- fork actions guard ----
// GitHub automatically suspends workflow execution on public forks whose
// scheduled runs go stale ("Workflows are not currently being run on this
// fork due to the scale of GitHub Actions usage"). The permissions API still
// returns enabled=true, so only dispatch 422 / missing runs reveal it. Name
// the real cause in the patrol instead of leaving a vague "stale commit".
await check('Fork Actions 状态', async () => {
  const { status: repoStatus, json: repo } = await gh('/repos/zhubao315/running');
  if (repoStatus !== 200 || !repo) {
    incidents.push(`running: Fork 状态查询失败 (HTTP ${repoStatus})`);
    return;
  }
  if (!repo.fork) {
    notes.push('running: 已脱离 fork 网络，Actions 不受 fork 闲置停用影响 ✓');
    return;
  }
  const { status, json, error } = await gh('/repos/zhubao315/running/actions/runs?per_page=30');
  if (error || status !== 200 || !Array.isArray(json?.workflow_runs)) {
    incidents.push(`running: Fork Actions 运行历史查询失败（${error || `HTTP ${status}`}）`);
    return;
  }
  const newestScheduled = json.workflow_runs
    .filter((run) => run.event === 'schedule')
    .map((run) => Date.parse(run.created_at))
    .sort((a, b) => b - a)[0];
  const ageHours = newestScheduled ? (Date.now() - newestScheduled) / 3600_000 : Infinity;
  if (ageHours > 30) {
    incidents.push(
      `running: 仓库仍是 fork 且定时同步已停 ${Number.isFinite(ageHours) ? ageHours.toFixed(1) : '∞'} h` +
      ' — GitHub 已自动停用该 fork 的 Actions（API permissions 仍显示 enabled）。' +
      '根治：Settings → Danger Zone → Leave fork network 脱离 fork；' +
      '或在 Actions 页点 Re-enable workflows 临时恢复。'
    );
  } else {
    notes.push('running: fork Actions 仍在运行 ✓');
  }
});

// --------------------------------------------------- uRead sync guard ------
// uRead's private-vault content sync can fail every day without touching the
// four ACTIVE sites; surface it here so a pinned book hash or missing
// booklist curation never stalls notes/booklists silently for days.
await check('uRead 私库同步', async () => {
  const { status, json, error } = await gh('/repos/zhubao315/uRead/actions/runs?per_page=10');
  if (error || status !== 200 || !Array.isArray(json?.workflow_runs)) {
    incidents.push(`uRead: 同步工作流查询失败（${error || `HTTP ${status}`}）`);
    return;
  }
  const watched = new Set(['Sync Reading Notes & Books', 'Sync Booklists']);
  const newest = {};
  for (const run of json.workflow_runs) {
    if (watched.has(run.name)) newest[run.name] ??= run;
  }
  for (const [name, run] of Object.entries(newest)) {
    if (run.conclusion === 'failure' && Date.now() - Date.parse(run.created_at) < 36 * 3600_000) {
      const hint = name === 'Sync Reading Notes & Books'
        ? '（常见根因：私库电子书更新与 book-library/legacy-frozen.json 冻结核对哈希不一致，阻断 books:build）'
        : '（常见根因：私库新增书单缺少 media/booklist-art-concepts.json 视觉策划或英文主题）';
      incidents.push(`uRead: 工作流「${name}」最近一次运行失败${hint}：${run.html_url}`);
    }
  }
});

// --------------------------------------------------------- issue policy ----
const call = async (path, opts = {}) => {
  const r = await fetch(`${API}/repos/zhubao315/active-watch${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (r.status >= 400) {
    incidents.push(`巡检 issue 操作失败 ${path} (HTTP ${r.status})`);
    return {};
  }
  return r.json();
};

// Fetch the open incident first: a failure here is itself an incident and
// must appear in the body we are about to publish.
const open = (await call('/issues?labels=watch%3Aincident&state=open&per_page=1'))[0];

// Fold in the browser patrol (JS exceptions / mobile overflow) when a fresh
// result exists — scripts/patrol-browser.mjs writes it in the same workflow.
try {
  const bp = JSON.parse(fs.readFileSync(new URL('../state/browser-patrol.json', import.meta.url), 'utf8'));
  const ageH = (Date.now() - new Date(bp.started_at).getTime()) / 3_600_000;
  if (ageH <= 24) {
    incidents.push(...(bp.incidents ?? []));
    notes.push(...(bp.notes ?? []));
    checkLog.push(`浏览器巡检（${bp.started_at}）: 并入 ${(bp.incidents ?? []).length} 项`);
  } else {
    notes.push(`浏览器巡检结果已过期（${ageH.toFixed(0)}h 前），本轮跳过`);
  }
} catch {
  notes.push('浏览器巡检未运行（state/browser-patrol.json 缺失），本轮仅网络级检查');
}

const body = [
  '## ACTIVE 四站巡检',
  '',
  `> 巡检时间：${new Date().toISOString()}（UTC）`,
  '',
  '### 需要处理',
  ...(incidents.length ? incidents.map((i) => `- [ ] ${i}`) : ['- （无）']),
  '',
  '### 状态',
  ...notes.map((n) => `- ${n}`),
  '',
  '### 巡检执行记录',
  ...checkLog.map((l) => `- ${l}`),
  '',
  '_巡检范围：站点可用性 / 品牌一致性（仓库源 + 线上部署）/ 数据新鲜度（数据水位 + health 质量文件）/ 失败工作流 / 巡检自身可靠性。由 active-watch 每日自动执行；全部恢复后本 issue 自动关闭。_',
].join('\n');

if (incidents.length) {
  if (open) {
    await call(`/issues/${open.number}`, { method: 'PATCH', body: { title: `[巡检] ACTIVE 四站有 ${incidents.length} 项待处理`, body } });
    console.log(`updated issue #${open.number}: ${incidents.length} incident(s)`);
  } else {
    const created = await call('/issues', {
      method: 'POST',
      body: { title: `[巡检] ACTIVE 四站有 ${incidents.length} 项待处理`, body, labels: ['watch:incident'] },
    });
    console.log(`opened issue #${created.number ?? '?'}: ${incidents.length} incident(s)`);
  }
} else if (open) {
  await call(`/issues/${open.number}`, { method: 'PATCH', body: { state: 'closed', state_reason: 'completed' } });
  await call(`/issues/${open.number}/comments`, { method: 'POST', body: { body: '全部恢复正常，自动关闭。' } });
  console.log(`closed issue #${open.number}`);
} else {
  console.log('all clear — nothing to report');
}
