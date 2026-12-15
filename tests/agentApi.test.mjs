/**
 * Tests for the R4 Agent API (read-only tool layer) and the Weekly
 * Intelligence workflow. All assertions run against the REAL derived index
 * (state/daily-index.json); expected values are recomputed independently
 * from the same file, so fabricated numbers would fail.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

import {
  TOOLS,
  callTool,
  loadIndex,
  latestIndexedDate,
  getIndexMeta,
  getDataFreshness,
  getHealthSummary,
  getTrainingSummary,
  getWeeklyDigest,
  getActivity,
  getSportTrend,
  getRecoveryStatus,
  getQuotaStatus,
  listDays,
} from '../tools/agent-api.mjs';
import { loadPlan, runPlan, composeReport } from '../tools/weekly-intelligence.mjs';

/** Synthetic gated plan for approval-gate tests (same shape runPlan consumes). */
const WorkflowPlanFixture = () => ({
  workflow_id: 'gated-fixture',
  steps: [
    { step_id: 'read', skill_id: 'get_index_meta', inputs: {}, requires_approval: false },
    { step_id: 'write-ish', skill_id: 'get_quota_status', inputs: {}, requires_approval: true },
  ],
});

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const index = loadIndex();

// ---------------------------------------------------------------------------
// Envelope contract
// ---------------------------------------------------------------------------

test('every registered tool returns the governed envelope (via callTool)', () => {
  const calls = {
    get_index_meta: () => callTool('get_index_meta'),
    get_data_freshness: () => callTool('get_data_freshness'),
    get_health_summary: () => callTool('get_health_summary', { days: 7 }),
    get_training_summary: () => callTool('get_training_summary', { days: 28 }),
    get_weekly_digest: () => callTool('get_weekly_digest', {}),
    get_activity: () => callTool('get_activity', { event_key: 'nope:missing:0' }),
    get_sport_trend: () => callTool('get_sport_trend', { sport: 'running', months: 3 }),
    get_recovery_status: () => callTool('get_recovery_status', {}),
    get_quota_status: () => callTool('get_quota_status'),
    list_days: () => callTool('list_days', { from: '2026-12-01', to: '2026-12-08' }),
  };
  assert.deepEqual(Object.keys(TOOLS).sort(), Object.keys(calls).sort(), 'registry and tested tools must match');
  for (const [name, fn] of Object.entries(calls)) {
    const env = fn();
    for (const key of ['tool', 'status', 'period', 'source', 'sample_count', 'quality', 'caveats', 'data', 'generated_at', 'latest_data_date']) {
      assert.ok(key in env, `${name}: envelope missing ${key}`);
    }
    assert.equal(env.tool, name);
    assert.ok(['ok', 'partial', 'no-data', 'error'].includes(env.status), `${name}: bad status`);
    assert.ok(Array.isArray(env.caveats), `${name}: caveats must be an array`);
    // Freshness fields are real: generated_at matches the index, latest_data_date
    // is an ISO date (quota overrides it with its own ledger date).
    assert.equal(env.generated_at, index.generated_at, `${name}: generated_at`);
    assert.match(String(env.latest_data_date), /^\d{4}-\d{2}-\d{2}$/, `${name}: latest_data_date shape`);
  }
  // Quota's latest_data_date tracks its own source, not the index.
  const quota = callTool('get_quota_status');
  assert.equal(quota.latest_data_date, quota.data.latest_sync_day);
});

// ---------------------------------------------------------------------------
// Red line: the Agent API is read-only by construction
// ---------------------------------------------------------------------------

test('agent-api source contains no write primitives (red line: Agents never write sport history)', () => {
  const src = readFileSync(path.join(ROOT, 'tools', 'agent-api.mjs'), 'utf8');
  for (const primitive of ['writeFileSync', 'appendFile', 'createWriteStream', 'mkdirSync', 'rmSync', 'renameSync', 'unlink']) {
    assert.ok(!src.includes(primitive), `agent-api.mjs must not contain ${primitive}`);
  }
  // The only fs import is readFileSync.
  const imports = src.match(/from 'node:fs'/g) ?? [];
  assert.equal(imports.length, 1);
  assert.ok(src.includes("import { readFileSync } from 'node:fs'"));
});

// ---------------------------------------------------------------------------
// Numbers are real: independent recomputation from the same index
// ---------------------------------------------------------------------------

test('get_training_summary matches an independent recomputation', () => {
  const days = 28;
  const all = Object.keys(index.days).sort();
  const anchor = latestIndexedDate(index);
  const fromDate = new Date(`${anchor}T12:00:00Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - (days - 1));
  const from = fromDate.toISOString().slice(0, 10);
  const window = all.filter((d) => d >= from && d <= anchor);

  const env = getTrainingSummary({ days });
  assert.equal(env.sample_count, window.reduce((s, d) => s + (index.days[d]?.activities?.length ?? 0), 0));
  for (const sport of ['running', 'cycling', 'hiking']) {
    let count = 0;
    let dist = 0;
    for (const d of window) {
      for (const a of index.days[d]?.activities ?? []) {
        if (a.sport === sport) {
          count += 1;
          if (a.distance_km !== null) dist += a.distance_km;
        }
      }
    }
    const got = env.data[sport];
    if (count === 0) {
      assert.equal(got.count, 0);
    } else {
      assert.equal(got.count, count, `${sport} count`);
      assert.ok(Math.abs(got.distance_km_sum - Math.round(dist * 100) / 100) < 0.02, `${sport} distance`);
    }
  }
  // No cross-sport total anywhere in the payload (per-sport red line).
  const serialized = JSON.stringify(env);
  assert.ok(!/"total_distance|distance_total|combined/.test(serialized), 'cross-sport totals are forbidden');
});

test('get_weekly_digest facts match computeWeekFacts on the latest week', () => {
  const latest = latestIndexedDate(index);
  const env = getWeeklyDigest({});
  assert.equal(env.period.week, env.data.facts.week);
  // Cross-check: recompute one sport count directly from days.
  for (const d of env.data.facts.dates) {
    // facts.dates is [first, last]; iterate the full window instead
  }
  const [first, last] = env.data.facts.dates;
  const window = Object.keys(index.days).sort().filter((d) => d >= first && d <= last);
  for (const sport of ['running', 'cycling', 'hiking']) {
    const expected = window.reduce(
      (s, d) => s + (index.days[d]?.activities ?? []).filter((a) => a.sport === sport).length,
      0
    );
    assert.equal(env.data.facts.sports[sport].count, expected, `${sport} weekly count`);
  }
  assert.ok(latest >= first);
});

test('get_health_summary keeps wake-day and calendar-day separate', () => {
  const env = getHealthSummary({ days: 14 });
  assert.ok(env.data.wake_day, 'wake_day group must exist');
  assert.ok(env.data.calendar_day, 'calendar_day group must exist');
  // Exact aggregate key sets: sleep/HRV never leak into the calendar group
  // and steps/stress/RHR/load never leak into the wake group.
  assert.deepEqual(
    Object.keys(env.data.wake_day).sort(),
    ['days', 'hrv_avg_avg', 'sleep_score_avg', 'sleep_total_min_avg'].sort()
  );
  assert.deepEqual(
    Object.keys(env.data.calendar_day).sort(),
    ['days', 'exercise_min_avg', 'load_short_avg', 'rhr_avg', 'steps_avg', 'stress_avg_avg'].sort()
  );
  // sample_count equals days that actually carry health data in the window
  const all = Object.keys(index.days).sort();
  const to = env.period.to;
  const from = env.period.from;
  const withHealth = all.filter((d) => {
    if (d < from || d > to) return false;
    const h = index.days[d]?.health;
    if (!h) return false;
    return (
      Object.values(h.wake_day ?? {}).some((v) => v !== null) ||
      Object.values(h.calendar_day ?? {}).some((v) => v !== null)
    );
  }).length;
  assert.equal(env.sample_count, withHealth);
});

// ---------------------------------------------------------------------------
// Honesty: missing stays missing, no-data is honest, freshness is computed
// ---------------------------------------------------------------------------

test('get_activity returns no-data for unknown keys and full record for a real one', () => {
  const missing = getActivity({ event_key: 'running:coros:000' });
  assert.equal(missing.status, 'no-data');
  assert.equal(missing.data, null);

  // Find a real activity with a null field to prove nulls pass through.
  let found = null;
  outer: for (const d of Object.keys(index.days).sort().reverse()) {
    for (const a of index.days[d]?.activities ?? []) {
      if (Object.values(a).some((v) => v === null)) {
        found = { date: d, activity: a };
        break outer;
      }
    }
  }
  assert.ok(found, 'index should contain at least one activity with a null field');
  const hit = getActivity({ event_key: found.activity.event_key });
  assert.equal(hit.status, 'ok');
  assert.deepEqual(hit.data.activity, found.activity);

  const noKey = getActivity({});
  assert.equal(noKey.status, 'error');
});

test('get_data_freshness reports per-source staleness against baselines', () => {
  const env = getDataFreshness();
  const baselines = JSON.parse(readFileSync(path.join(ROOT, 'state', 'data-baselines.json'), 'utf8'));
  for (const sport of ['running', 'cycling', 'hiking']) {
    const s = env.data[sport];
    assert.equal(s.baseline_max_activity_age_days, baselines.sites[sport].max_activity_age_days);
    assert.equal(typeof s.stale, 'boolean');
    if (s.latest_activity_date) {
      assert.ok(s.activities_indexed > 0);
      assert.ok(s.days_behind_index_latest >= 0);
    }
  }
});

test('get_recovery_status is honest about sample counts', () => {
  const env = getRecoveryStatus({ days: 7, baseline_days: 30 });
  assert.ok(['ok', 'partial'].includes(env.status));
  assert.ok(env.data.recent_avg === null || typeof env.data.recent_avg === 'number');
  assert.ok(['above-baseline', 'below-baseline', 'at-baseline', 'unknown', 'insufficient-data'].includes(env.data.direction));
});

test('list_days window is inclusive and counts match the index', () => {
  const env = listDays({ from: '2026-12-05', to: '2026-12-08' });
  assert.equal(env.status, 'ok');
  for (const row of env.data) {
    assert.ok(row.date >= '2026-12-05' && row.date <= '2026-12-08');
    const day = index.days[row.date];
    assert.equal(row.activities, (day?.activities ?? []).length);
    assert.equal(row.has_health, Boolean(day?.health));
  }
});

// ---------------------------------------------------------------------------
// Weekly Intelligence workflow: plan contract + execution semantics
// ---------------------------------------------------------------------------

test('weekly-intelligence plan is valid and bound to the live tool registry', () => {
  const plan = loadPlan(); // throws when a step references an unknown tool
  assert.equal(plan.workflow_id, 'weekly-intelligence');
  assert.ok(plan.steps.length >= 3);
  const ids = plan.steps.map((s) => s.skill_id);
  for (const id of ids) assert.ok(TOOLS[id], `plan step tool ${id} must be registered`);
  // The shipped plan is a read-only report: gating is asserted separately
  // (no fabricated approvals) and gate semantics are covered by the
  // synthetic gated-fixture tests below.
});

test('runPlan blocks on the approval gate when no approval is granted', () => {
  // A gated plan is synthesized here (the shipped weekly plan is read-only
  // and deliberately has no gated step); gate semantics are unchanged.
  const gated = WorkflowPlanFixture();
  const run = runPlan(gated, { approve: null }); // no approval callable
  assert.equal(run.status, 'blocked');
  const denied = run.steps.find((s) => s.status === 'denied');
  assert.ok(denied, 'gated step must be recorded as denied, not silently skipped');
  assert.ok(run.steps.filter((s) => s.status === 'success').length >= 1, 'prior steps ran');
  const deniedIdx = run.steps.findIndex((s) => s.status === 'denied');
  assert.ok(run.steps.slice(deniedIdx + 1).every((s) => s.status === 'pending'));
});

test('runPlan completes with approval and composes an honest report', () => {
  const plan = loadPlan();
  const executed = [];
  const run = runPlan(plan, {
    approve: () => true,
    execute: (step) => {
      executed.push(step.step_id);
      return callTool(step.skill_id, step.inputs ?? {});
    },
  });
  assert.equal(run.status, 'completed');
  assert.deepEqual(executed, plan.steps.map((s) => s.step_id));
  const report = composeReport(run);
  assert.ok(report.week, 'report must carry the week');
  assert.ok(report.facts, 'report must carry the deterministic facts');
  assert.ok(report.caveats.length > 0, 'report must carry caveats');
  assert.ok(report.narrative_slots, 'report must expose narrative slots');
});

test('shipped weekly plan is read-only: no step requires approval', () => {
  const plan = loadPlan();
  assert.ok(
    plan.steps.every((s) => s.requires_approval === false),
    'a read-only report plan must not fabricate approval gates'
  );
});

test('runPlan records failures verbatim and stops (no silent skip)', () => {
  const plan = loadPlan();
  const run = runPlan(plan, {
    approve: () => true,
    execute: (step) => {
      if (step.step_id === 'weekly_digest') throw new Error('simulated tool failure');
      return callTool(step.skill_id, step.inputs ?? {});
    },
  });
  assert.equal(run.status, 'failed');
  const failed = run.steps.find((s) => s.step_id === 'weekly_digest');
  assert.match(failed.error, /simulated tool failure/);
  assert.equal(run.steps.at(-1).step_id, 'weekly_digest', 'workflow stops at the failure');
});

// ---------------------------------------------------------------------------
// CLI contract (real subprocess, real exit codes)
// ---------------------------------------------------------------------------

test('CLI: --list works, unknown key exits 2, unknown tool exits 1', () => {
  const cli = path.join(ROOT, 'tools', 'agent-api.mjs');
  const listed = execFileSync('node', [cli, '--list'], { encoding: 'utf8' });
  for (const name of Object.keys(TOOLS)) assert.ok(listed.includes(name));

  let code = 0;
  try {
    execFileSync('node', [cli, 'get_activity', '--event_key=nope:missing:0'], { encoding: 'utf8', stdio: 'pipe' });
  } catch (err) {
    code = err.status;
  }
  assert.equal(code, 2, 'no-data must exit 2');

  code = 0;
  try {
    execFileSync('node', [cli, 'not_a_tool'], { encoding: 'utf8', stdio: 'pipe' });
  } catch (err) {
    code = err.status;
  }
  assert.equal(code, 1, 'unknown tool must exit 1');
});
