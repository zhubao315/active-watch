#!/usr/bin/env node
/**
 * Ecosystem scenarios — the 10 primary ways to USE the ACTIVE agent surface.
 *
 * Each scenario is a real, asserted invocation (not a demo stub): it runs the
 * tool, checks the envelope contract, and prints what a human would act on.
 * Run all ten:  node tools/scenarios.mjs
 * Run one:      node tools/scenarios.mjs weekly-digest
 * Machine mode: node tools/scenarios.mjs --json
 *
 * Exit code = number of failed scenarios (0 = all pass).
 */

import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { callTool, TOOLS } from './agent-api.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const SCENARIOS = [
  {
    id: 'discover',
    question: '我能问它什么？',
    run: () => ({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, desc: t.desc })) }),
    assert: (r) => r.tools.length >= 10,
    headline: (r) => `${r.tools.length} 个只读工具可用`,
  },
  {
    id: 'health-week',
    question: '这周我的身体怎么样？',
    run: () => callTool('get_health_summary', { days: 7 }),
    assert: (r) => ['ok', 'partial'].includes(r.status) && r.data.wake_day.days > 0,
    headline: (r) =>
      `睡眠 ${r.data.wake_day.sleep_total_min_avg ?? '—'}min · HRV ${r.data.wake_day.hrv_avg_avg ?? '—'} · 步数 ${r.data.calendar_day.steps_avg ?? '—'}（${r.sample_count} 天有数据）`,
  },
  {
    id: 'training-month',
    question: '这个月我练了多少？',
    run: () => callTool('get_training_summary', { days: 30 }),
    assert: (r) => ['ok', 'no-data'].includes(r.status),
    headline: (r) =>
      Object.entries(r.data).map(([s, v]) => `${s}:${v.count}次${v.distance_km_sum != null ? `/${v.distance_km_sum}km` : ''}`).join(' · '),
  },
  {
    id: 'recovery',
    question: '我恢复得怎么样？',
    run: () => callTool('get_recovery_status', {}),
    assert: (r) => ['ok', 'partial'].includes(r.status) && 'direction' in r.data,
    headline: (r) => `HRV 近期 ${r.data.recent_avg ?? '—'} vs 基线 ${r.data.baseline_avg ?? '—'} → ${r.data.direction}`,
  },
  {
    id: 'weekly-digest',
    question: '上周整体如何？',
    run: () => callTool('get_weekly_digest', {}),
    assert: (r) => ['ok', 'no-data'].includes(r.status) && r.data.facts.week,
    headline: (r) => `${r.data.facts.week}：${Object.entries(r.data.facts.sports).map(([s, v]) => `${s}×${v.count}`).join(' ')}`,
  },
  {
    id: 'freshness',
    question: '数据还可信吗？',
    run: () => callTool('get_data_freshness', {}),
    assert: (r) => ['ok', 'partial'].includes(r.status) && r.data.running,
    headline: (r) =>
      Object.entries(r.data).filter(([, v]) => v.latest_activity_date).map(([s, v]) => `${s}:${v.latest_activity_date}${v.stale ? '⚠stale' : ''}`).join(' · '),
  },
  {
    id: 'day-detail',
    question: '某天我做了什么？',
    run: () => {
      const days = callTool('list_days', { from: null, to: null });
      const withActivity = [...days.data].reverse().find((d) => d.activities > 0);
      if (!withActivity) return { days, activity: null };
      const first = callTool('list_days', { from: withActivity.date, to: withActivity.date });
      return { days, activity: withActivity, probe: first };
    },
    assert: (r) => r.days.status === 'ok',
    headline: (r) => (r.activity ? `最近有活动日 ${r.activity.date}（${r.activity.activities} 项，用 get_activity 按 event_key 追溯）` : '窗口内无活动'),
  },
  {
    id: 'quota',
    question: 'COROS 同步配额用得怎么样？',
    run: () => callTool('get_quota_status', {}),
    assert: (r) => ['ok', 'no-data'].includes(r.status),
    headline: (r) => `账本 ${r.sample_count} 天，最近同步日 ${r.data.latest_sync_day ?? '无记录'}`,
  },
  {
    id: 'weekly-report',
    question: '一键生成周报 intelligence？',
    run: async () => {
      const { loadPlan, runPlan, composeReport } = await import('./weekly-intelligence.mjs');
      const run = runPlan(loadPlan(), { approve: () => true });
      return { run, report: composeReport(run) };
    },
    assert: (r) => r.run.status === 'completed' && r.report.facts,
    headline: (r) => `工作流 ${r.run.status}：${r.report.week}，${r.run.steps.length} 步全过`,
  },
  {
    id: 'router',
    question: '用自然语言找能力（跨运行时）？',
    run: async () => {
      const q = '睡眠 恢复 健康';
      // Canonical path: the REAL uSkill TaskRouter, when a uSkill checkout
      // exists (sibling repo or USKILL_ROOT). Never a silent imitation: if
      // the Runtime is absent we degrade to an inline demo scorer and the
      // result is explicitly labelled engine=local-demo (acceptance rule:
      // a copied algorithm must not masquerade as the uSkill router).
      const uskillRoot = process.env.USKILL_ROOT ?? path.resolve(ROOT, '../uSkill');
      const hasUskill = existsSync(path.join(uskillRoot, 'core', 'uskills', 'router.py'));
      if (hasUskill) {
        const script = `
import json, sys
sys.path.insert(0, ${JSON.stringify(uskillRoot)})
from core.uskills.registry import SkillRecord
from core.uskills.router import TaskRouter
tools = json.loads(sys.argv[1])
records = [SkillRecord(skill_id=n, name=n, description=t["desc"], format="tool", path="") for n, t in tools.items()]
result = TaskRouter(records, threshold=2).route(sys.argv[2], limit=3)
print(json.dumps({**result.to_dict(), "engine": "uskills-task-router"}, ensure_ascii=False))
`;
        const proc = await import('node:child_process').then((m) =>
          m.execFileSync('python3', ['-c', script, JSON.stringify(Object.fromEntries(Object.entries(TOOLS).map(([n, t]) => [n, { desc: t.desc }]))), q], { encoding: 'utf8' })
        );
        return JSON.parse(proc);
      }
      const tokenize = (text) => {
        const tokens = new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []));
        for (const run of text.match(/[\u4e00-\u9fff]+/g) ?? []) {
          if (run.length >= 2) for (let i = 0; i < run.length - 1; i += 1) tokens.add(run.slice(i, i + 2));
          else tokens.add(run);
        }
        return tokens;
      };
      const qTokens = tokenize(q);
      const scored = Object.entries(TOOLS)
        .map(([name, t]) => {
          const descTokens = tokenize(`${name} ${t.desc}`);
          const shared = [...descTokens].filter((tok) => qTokens.has(tok));
          return { skill_id: name, score: shared.length * 2, reasons: shared };
        })
        .filter((m) => m.score >= 2)
        .sort((a, b) => b.score - a.score || a.skill_id.localeCompare(b.skill_id))
        .slice(0, 3);
      return { query: q, fallback: scored.length === 0, matches: scored, engine: 'local-demo' };
    },
    assert: (r) => !r.fallback && r.matches.length > 0,
    headline: (r) => `「${r.query}」→ ${r.matches.map((m) => `${m.skill_id}(${m.score})`).join(', ')} [${r.engine}]`,
  },
];

const runOne = async (s) => {
  const t0 = performance.now();
  try {
    const result = await s.run();
    const ok = s.assert(result);
    return { id: s.id, question: s.question, ok, ms: Math.round(performance.now() - t0), headline: ok ? s.headline(result) : 'ASSERTION FAILED', result };
  } catch (err) {
    return { id: s.id, question: s.question, ok: false, ms: Math.round(performance.now() - t0), headline: `ERROR: ${err.message}`, error: String(err) };
  }
};

const main = async () => {
  const argv = process.argv.slice(2);
  const jsonMode = argv.includes('--json');
  const filter = argv.find((a) => !a.startsWith('--'));
  const scenarios = filter ? SCENARIOS.filter((s) => s.id === filter) : SCENARIOS;
  if (!scenarios.length) {
    console.error(`unknown scenario ${filter}; known: ${SCENARIOS.map((s) => s.id).join(', ')}`);
    return 1;
  }
  const results = [];
  for (const s of scenarios) results.push(await runOne(s));

  if (jsonMode) {
    console.log(JSON.stringify(results.map(({ result, ...rest }) => rest), null, 2));
  } else {
    console.log('ZHUBAO ACTIVE · 10 大使用场景');
    console.log('─'.repeat(72));
    for (const r of results) {
      const mark = r.ok ? '✅' : '❌';
      console.log(`${mark} ${r.id.padEnd(15)} ${r.question}`);
      console.log(`   ${r.headline}  [${r.ms}ms]`);
    }
    console.log('─'.repeat(72));
    const failed = results.filter((r) => !r.ok).length;
    const total = results.reduce((s, r) => s + r.ms, 0);
    console.log(`${results.length - failed}/${results.length} 场景通过 · 总耗时 ${total}ms`);
  }
  return results.filter((r) => !r.ok).length;
};

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) process.exit(await main());

export { SCENARIOS, runOne };

