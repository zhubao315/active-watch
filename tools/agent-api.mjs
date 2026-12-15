#!/usr/bin/env node
/**
 * ACTIVE Agent API — read-only tool layer over the daily index (R4).
 *
 * Purpose: give Agents (and humans) ONE governed surface over the four
 * ACTIVE sites. Every tool returns the same envelope so consumers can
 * trust structure without per-tool knowledge:
 *
 *   { tool, status, period, source, sample_count, quality, caveats, data }
 *
 * Hard rules (ACTIVE DAILY INTELLIGENCE §一/§四 + ecosystem red lines):
 * - READ-ONLY forever: this module reads state/*.json and never writes.
 *   There is deliberately no write surface here; Agents must never be able
 *   to mutate sport history through this API. (Enforced by a source-scan
 *   test: no write primitives may appear in this file.)
 * - Missing stays missing: nulls pass through; never zero-filled, never
 *   estimated. An empty period is `no-data`, not fake zeros.
 * - Distances are per-sport, never summed across sports.
 * - Health wake-day vs calendar-day groups are never merged.
 * - Freshness is computed from the index itself; a stale index is reported
 *   stale (status=partial + caveats), never presented as current.
 *
 * CLI:
 *   node tools/agent-api.mjs --list
 *   node tools/agent-api.mjs get_health_summary --days=7
 *   node tools/agent-api.mjs get_weekly_digest            # latest indexed week
 *
 * Exit codes: 0 = ok/partial, 2 = no-data, 1 = error / unknown tool.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeWeekFacts, narrativeSkeleton, isoWeekOf, weekDates } from './weekly-report.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const INDEX_PATH = path.join(ROOT, 'state', 'daily-index.json');
const BASELINES_PATH = path.join(ROOT, 'state', 'data-baselines.json');
const QUOTA_PATH = path.join(ROOT, 'state', 'fit-quota.json');

const SPORTS = ['running', 'cycling', 'hiking'];

const round = (v, digits = 1) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

const meanOrNull = (values) => {
  const nums = values.filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  if (!nums.length) return null;
  return round(nums.reduce((s, v) => s + v, 0) / nums.length, 1);
};

let cachedIndex = null;

/** Load the derived daily index (read-only; memoised per process). */
export const loadIndex = () => {
  if (cachedIndex) return cachedIndex;
  cachedIndex = JSON.parse(readFileSync(INDEX_PATH, 'utf8'));
  return cachedIndex;
};

const loadJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

const sortedDates = (index) => Object.keys(index.days).sort();

/** Latest date present anywhere in the index (the honest "now" for tools). */
export const latestIndexedDate = (index) => {
  const dates = sortedDates(index);
  return dates.length ? dates[dates.length - 1] : null;
};

const addDays = (dateStr, delta) => {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

/** Inclusive window ending at `end` (default: latest indexed date). */
const windowDates = (index, days, end) => {
  const anchor = end ?? latestIndexedDate(index);
  const all = sortedDates(index);
  const from = addDays(anchor, -(days - 1));
  return { from, to: anchor, dates: all.filter((d) => d >= from && d <= anchor) };
};

const envelope = (tool, status, period, source, sampleCount, quality, caveats, data) => ({
  tool,
  status,
  period,
  source,
  sample_count: sampleCount,
  quality,
  caveats,
  data,
});

const indexAgeDays = (index) => {
  const gen = index.generated_at ? index.generated_at.slice(0, 10) : null;
  const latest = latestIndexedDate(index);
  if (!gen || !latest) return null;
  return Math.round(
    (new Date(`${latest}T12:00:00Z`) - new Date(`${gen}T12:00:00Z`)) / 86_400_000
  );
};

const staleCaveat = (index) => {
  const latest = latestIndexedDate(index);
  return `index covers up to ${latest}; rebuild with \`npm run watermark\` / patrol for fresher data`;
};

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

/** 1. Index metadata: what this API can honestly answer about. */
export const getIndexMeta = () => {
  const index = loadIndex();
  const dates = sortedDates(index);
  const caveats = [staleCaveat(index)];
  return envelope(
    'get_index_meta',
    'ok',
    { from: dates[0] ?? null, to: dates[dates.length - 1] ?? null },
    ['state/daily-index.json'],
    dates.length,
    { index_version: index.index_version, generated_at: index.generated_at },
    caveats,
    {
      key_scheme: index.key_scheme,
      date_semantics: index.date_semantics,
      sources: index.sources,
      indexed_days: dates.length,
      coverage_years: dates.length ? [dates[0].slice(0, 4), dates.at(-1).slice(0, 4)] : null,
    }
  );
};

/** 2. Per-source freshness vs the patrol baselines. */
export const getDataFreshness = () => {
  const index = loadIndex();
  const baselines = loadJson(BASELINES_PATH);
  const latest = latestIndexedDate(index);
  const perSource = {};
  const caveats = [];
  let stale = 0;

  for (const sport of SPORTS) {
    let sportLatest = null;
    let count = 0;
    for (const d of sortedDates(index)) {
      const acts = index.days[d]?.activities ?? [];
      const hit = acts.filter((a) => a.sport === sport);
      if (hit.length) {
        sportLatest = d;
        count += hit.length;
      }
    }
    const baseline = baselines.sites?.[sport] ?? {};
    const ageDays = sportLatest && latest
      ? Math.round((new Date(`${latest}T12:00:00Z`) - new Date(`${sportLatest}T12:00:00Z`)) / 86_400_000)
      : null;
    const maxAge = baseline.max_activity_age_days ?? null;
    const isStale = ageDays !== null && maxAge !== null && ageDays > maxAge;
    if (isStale) stale += 1;
    perSource[sport] = {
      latest_activity_date: sportLatest,
      activities_indexed: count,
      days_behind_index_latest: ageDays,
      baseline_max_activity_age_days: maxAge,
      stale: isStale,
    };
  }

  // health: wake-day coverage
  let healthLatest = null;
  for (const d of sortedDates(index)) {
    const h = index.days[d]?.health;
    if (h && Object.values({ ...h.wake_day, ...h.calendar_day }).some((v) => v !== null)) healthLatest = d;
  }
  perSource.health = { latest_health_date: healthLatest };
  if (stale > 0) caveats.push(`${stale} source(s) exceed their baseline max activity age`);
  caveats.push(staleCaveat(index));

  return envelope(
    'get_data_freshness',
    stale > 0 ? 'partial' : 'ok',
    { to: latest },
    ['state/daily-index.json', 'state/data-baselines.json'],
    SPORTS.length + 1,
    { stale_sources: stale },
    caveats,
    perSource
  );
};

/** 3. Health summary over a window; wake-day and calendar-day stay separate. */
export const getHealthSummary = ({ days = 7, end = null } = {}) => {
  const index = loadIndex();
  const { from, to, dates } = windowDates(index, days, end);
  const wake = { sleep_total_min: [], sleep_score: [], hrv_avg: [] };
  const cal = { steps: [], stress_avg: [], rhr: [], load_short: [], exercise_min: [] };
  let daysWithHealth = 0;

  for (const d of dates) {
    const h = index.days[d]?.health;
    if (!h) continue;
    const w = h.wake_day ?? {};
    const c = h.calendar_day ?? {};
    const hasWake = Object.values(w).some((v) => v !== null);
    const hasCal = Object.values(c).some((v) => v !== null);
    if (!hasWake && !hasCal) continue;
    daysWithHealth += 1;
    if (hasWake) for (const k of Object.keys(wake)) wake[k].push(w[k] ?? null);
    if (hasCal) for (const k of Object.keys(cal)) cal[k].push(c[k] ?? null);
  }

  const caveats = [
    'wake_day = sleep/HRV recorded the morning after (never merged with calendar-day metrics)',
    'calendar_day = steps/stress/RHR/load of the day itself',
  ];
  if (daysWithHealth < dates.length) {
    caveats.push(`health data present on ${daysWithHealth}/${dates.length} window days; gaps stay missing`);
  }
  caveats.push(staleCaveat(index));

  if (!daysWithHealth) {
    return envelope(
      'get_health_summary',
      'no-data',
      { from, to },
      ['state/daily-index.json'],
      0,
      { coverage: 0 },
      caveats,
      null
    );
  }

  const status = daysWithHealth < dates.length ? 'partial' : 'ok';
  return envelope(
    'get_health_summary',
    status,
    { from, to },
    ['state/daily-index.json'],
    daysWithHealth,
    { coverage: round(daysWithHealth / dates.length, 2) },
    caveats,
    {
      wake_day: {
        days: wake.sleep_total_min.length,
        sleep_total_min_avg: meanOrNull(wake.sleep_total_min),
        sleep_score_avg: meanOrNull(wake.sleep_score),
        hrv_avg_avg: meanOrNull(wake.hrv_avg),
      },
      calendar_day: {
        days: cal.steps.length,
        steps_avg: meanOrNull(cal.steps),
        rhr_avg: meanOrNull(cal.rhr),
        stress_avg_avg: meanOrNull(cal.stress_avg),
        load_short_avg: meanOrNull(cal.load_short),
        exercise_min_avg: meanOrNull(cal.exercise_min),
      },
    }
  );
};

/** 4. Training summary per sport; distances never summed across sports. */
export const getTrainingSummary = ({ days = 28, sport = null, end = null } = {}) => {
  const index = loadIndex();
  if (sport !== null && !SPORTS.includes(sport)) {
    return envelope(
      'get_training_summary',
      'error',
      null,
      ['state/daily-index.json'],
      0,
      {},
      [`unknown sport ${JSON.stringify(sport)}; expected one of ${SPORTS.join(', ')}`],
      null
    );
  }
  const sports = sport ? [sport] : SPORTS;
  const { from, to, dates } = windowDates(index, days, end);
  const perSport = {};
  let totalActivities = 0;

  for (const s of sports) {
    const entries = [];
    for (const d of dates) {
      for (const a of index.days[d]?.activities ?? []) if (a.sport === s) entries.push(a);
    }
    totalActivities += entries.length;
    if (!entries.length) {
      perSport[s] = { count: 0, note: 'no-activity' };
      continue;
    }
    const dist = entries.map((a) => a.distance_km).filter((v) => v !== null);
    const dur = entries.map((a) => a.duration_min).filter((v) => v !== null);
    perSport[s] = {
      count: entries.length,
      distance_km_sum: dist.length ? round(dist.reduce((a, b) => a + b, 0), 2) : null,
      distance_km_missing: entries.length - dist.length,
      duration_min_total: dur.length ? round(dur.reduce((a, b) => a + b, 0), 0) : null,
      longest_distance_km: dist.length ? round(Math.max(...dist), 2) : null,
    };
  }

  const caveats = [
    'distances are per-sport; a cross-sport total distance is intentionally NOT computed',
    'null fields mean missing in source, not zero',
  ];
  caveats.push(staleCaveat(index));

  if (!totalActivities) {
    return envelope(
      'get_training_summary',
      'no-data',
      { from, to },
      ['state/daily-index.json'],
      0,
      { coverage: 0 },
      caveats,
      perSport
    );
  }
  return envelope(
    'get_training_summary',
    'ok',
    { from, to },
    ['state/daily-index.json'],
    totalActivities,
    {},
    caveats,
    perSport
  );
};

/** 5. Weekly digest: reuses the deterministic weekly-report fact engine. */
export const getWeeklyDigest = ({ week = null } = {}) => {
  const index = loadIndex();
  let year;
  let weekNum;
  if (week) {
    const m = /^(\d{4})-W(\d{2})$/.exec(week);
    if (!m) {
      return envelope(
        'get_weekly_digest',
        'error',
        { week },
        ['state/daily-index.json'],
        0,
        {},
        [`bad week ${JSON.stringify(week)}; expected YYYY-Wnn`],
        null
      );
    }
    year = Number(m[1]);
    weekNum = Number(m[2]);
  } else {
    const latest = latestIndexedDate(index);
    if (!latest) {
      return envelope('get_weekly_digest', 'no-data', null, ['state/daily-index.json'], 0, {}, ['index is empty'], null);
    }
    ({ year, week: weekNum } = isoWeekOf(latest));
  }
  const facts = computeWeekFacts(index, year, weekNum);
  const hasData =
    Object.values(facts.sports).some((s) => s.count > 0) || facts.health !== null;
  const caveats = [
    'facts are machine-computed; narrative_slots are phrasing slots bound to fact ids',
    'weeks without data report gaps, never zeros',
  ];
  if (!hasData) caveats.push('this week has no indexed activity or health data');
  return envelope(
    'get_weekly_digest',
    hasData ? 'ok' : 'no-data',
    { week: facts.week, dates: facts.dates },
    ['state/daily-index.json'],
    facts.gaps?.length ?? 0,
    { gaps: facts.gaps?.length ?? 0 },
    caveats,
    { facts, narrative_slots: narrativeSkeleton(facts) }
  );
};

/** 6. One activity by cross-site event_key (`sport:source:source_activity_id`). */
export const getActivity = ({ event_key = null } = {}) => {
  const index = loadIndex();
  if (!event_key) {
    return envelope(
      'get_activity',
      'error',
      null,
      ['state/daily-index.json'],
      0,
      {},
      ['event_key is required (format: sport:source:source_activity_id)'],
      null
    );
  }
  for (const d of sortedDates(index)) {
    const hit = (index.days[d]?.activities ?? []).find((a) => a.event_key === event_key);
    if (hit) {
      return envelope(
        'get_activity',
        'ok',
        { date: d },
        ['state/daily-index.json'],
        1,
        {},
        ['null fields (e.g. elevation) mean missing in source, not zero'],
        { date: d, activity: hit }
      );
    }
  }
  return envelope(
    'get_activity',
    'no-data',
    null,
    ['state/daily-index.json'],
    0,
    {},
    [`no activity with event_key ${JSON.stringify(event_key)}; the index does not guess`],
    null
  );
};

/** 7. Monthly trend for ONE sport (never cross-sport). */
export const getSportTrend = ({ sport = null, months = 6 } = {}) => {
  const index = loadIndex();
  if (!SPORTS.includes(sport)) {
    return envelope(
      'get_sport_trend',
      'error',
      null,
      ['state/daily-index.json'],
      0,
      {},
      [`sport is required and must be one of ${SPORTS.join(', ')}`],
      null
    );
  }
  const latest = latestIndexedDate(index);
  const cutoffYear = Number(latest.slice(0, 4));
  const cutoffMonth = Number(latest.slice(5, 7));
  const cutoff = `${String(cutoffYear).padStart(4, '0')}-${String(cutoffMonth).padStart(2, '0')}`;
  const monthsBack = (y, m, back) => {
    const total = y * 12 + (m - 1) - back;
    return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}`;
  };
  const fromMonth = monthsBack(cutoffYear, cutoffMonth, Math.max(0, months - 1));

  const buckets = new Map();
  for (const d of sortedDates(index)) {
    const ym = d.slice(0, 7);
    if (ym < fromMonth || ym > cutoff) continue;
    const acts = (index.days[d]?.activities ?? []).filter((a) => a.sport === sport);
    if (!acts.length) continue;
    const b = buckets.get(ym) ?? { month: ym, count: 0, distance_km_sum: 0, distance_known: 0, duration_min_total: 0, duration_known: 0 };
    b.count += acts.length;
    for (const a of acts) {
      if (a.distance_km !== null) {
        b.distance_km_sum += a.distance_km;
        b.distance_known += 1;
      }
      if (a.duration_min !== null) {
        b.duration_min_total += a.duration_min;
        b.duration_known += 1;
      }
    }
    buckets.set(ym, b);
  }
  const rows = [...buckets.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((b) => ({
      month: b.month,
      count: b.count,
      distance_km_sum: b.distance_known ? round(b.distance_km_sum, 1) : null,
      distance_missing: b.count - b.distance_known,
      duration_min_total: b.duration_known ? round(b.duration_min_total, 0) : null,
    }));

  const caveats = [
    `trend is for ${sport} only; months with no activities are absent, not zero`,
    'distance sums count only activities that carry distance (missing stays missing)',
  ];
  caveats.push(staleCaveat(index));
  if (!rows.length) {
    return envelope(
      'get_sport_trend',
      'no-data',
      { from_month: fromMonth, to_month: cutoff },
      ['state/daily-index.json'],
      0,
      {},
      caveats,
      []
    );
  }
  return envelope(
    'get_sport_trend',
    'ok',
    { from_month: fromMonth, to_month: cutoff },
    ['state/daily-index.json'],
    rows.reduce((s, r) => s + r.count, 0),
    {},
    caveats,
    rows
  );
};

/** 8. Recovery status: recent HRV vs a prior baseline window. */
export const getRecoveryStatus = ({ days = 7, baseline_days = 30 } = {}) => {
  const index = loadIndex();
  const latest = latestIndexedDate(index);
  const hrvOn = (d) => index.days[d]?.health?.wake_day?.hrv_avg ?? null;
  const collect = (endAnchor, windowDays, skipFrom) => {
    const values = [];
    let cursor = endAnchor;
    for (let i = 0; i < skipFrom + windowDays; i += 1) {
      if (i >= skipFrom) {
        const v = hrvOn(cursor);
        if (v !== null) values.push(v);
      }
      cursor = addDays(cursor, -1);
    }
    return values;
  };
  const recent = collect(latest, days, 0);
  const baseline = collect(latest, baseline_days, days);
  const recentAvg = meanOrNull(recent);
  const baselineAvg = meanOrNull(baseline);
  const caveats = [
    'HRV is a wake-day metric; comparison uses only days that actually have data',
    'no medical interpretation is offered; this is a raw comparison',
  ];
  caveats.push(staleCaveat(index));

  if (recent.length < 3) {
    return envelope(
      'get_recovery_status',
      'partial',
      { days, baseline_days, anchor: latest },
      ['state/daily-index.json'],
      recent.length,
      { recent_samples: recent.length },
      [...caveats, `only ${recent.length} recent HRV samples (<3): comparison not meaningful`],
      { recent_avg: recentAvg, baseline_avg: baselineAvg, delta: null, direction: 'insufficient-data' }
    );
  }
  const delta = recentAvg !== null && baselineAvg !== null ? round(recentAvg - baselineAvg, 1) : null;
  return envelope(
    'get_recovery_status',
    'ok',
    { days, baseline_days, anchor: latest },
    ['state/daily-index.json'],
    recent.length + baseline.length,
    { recent_samples: recent.length, baseline_samples: baseline.length },
    caveats,
    {
      recent_avg: recentAvg,
      baseline_avg: baselineAvg,
      delta,
      direction: delta === null ? 'unknown' : delta > 0 ? 'above-baseline' : delta < 0 ? 'below-baseline' : 'at-baseline',
    }
  );
};

/** 9. COROS sync quota ledger (usage record, not remaining balance). */
export const getQuotaStatus = () => {
  const quota = loadJson(QUOTA_PATH);
  const dayKeys = Object.keys(quota.days ?? {}).sort();
  const latest = dayKeys.at(-1) ?? null;
  const caveats = [
    'this ledger records per-day sync usage counts, not the remaining COROS quota',
    'absence of a day means no sync ran (or none recorded), not zero usage by definition',
  ];
  return {
    ...envelope(
      'get_quota_status',
      latest ? 'ok' : 'no-data',
      { from: dayKeys[0] ?? null, to: latest },
      ['state/fit-quota.json'],
      dayKeys.length,
      {},
      caveats,
      { days: quota.days ?? {}, latest_sync_day: latest }
    ),
    // The ledger's own newest date, not the daily index's (different source).
    latest_data_date: latest,
  };
};

/** 10. List indexed days in a window with per-day activity counts. */
export const listDays = ({ from = null, to = null, sport = null } = {}) => {
  const index = loadIndex();
  const all = sortedDates(index);
  const lo = from ?? all[0] ?? null;
  const hi = to ?? all.at(-1) ?? null;
  const rows = [];
  for (const d of all) {
    if ((lo && d < lo) || (hi && d > hi)) continue;
    const acts = index.days[d]?.activities ?? [];
    const filtered = sport ? acts.filter((a) => a.sport === sport) : acts;
    if (sport && !filtered.length) continue;
    rows.push({
      date: d,
      activities: filtered.length,
      sports: sport ? [sport] : [...new Set(acts.map((a) => a.sport))].sort(),
      has_health: Boolean(index.days[d]?.health),
    });
  }
  if (!rows.length) {
    return envelope(
      'list_days',
      'no-data',
      { from: lo, to: hi },
      ['state/daily-index.json'],
      0,
      {},
      ['no indexed days in the requested window'],
      []
    );
  }
  return envelope(
    'list_days',
    'ok',
    { from: lo, to: hi },
    ['state/daily-index.json'],
    rows.length,
    {},
    [sport ? `filtered to ${sport}; days without that sport are omitted` : 'all sports'],
    rows
  );
};

// ---------------------------------------------------------------------------
// Tool registry (single source for CLI, docs and workflow plans)
// ---------------------------------------------------------------------------

export const TOOLS = {
  get_index_meta: { fn: getIndexMeta, args: [], desc: 'Index metadata: coverage, sources, semantics 索引元数据 覆盖范围 数据源' },
  get_data_freshness: { fn: getDataFreshness, args: [], desc: 'Per-source freshness vs patrol baselines 数据新鲜度 同步 巡检' },
  get_health_summary: { fn: getHealthSummary, args: ['days', 'end'], desc: 'Sleep/HRV (wake-day) + steps/RHR averages 睡眠 恢复 HRV 步数 静息心率 健康' },
  get_training_summary: { fn: getTrainingSummary, args: ['days', 'sport', 'end'], desc: 'Per-sport count/distance/duration 训练 跑步 骑行 徒步 距离 时长' },
  get_weekly_digest: { fn: getWeeklyDigest, args: ['week'], desc: 'Deterministic weekly facts + narrative slots 周报 每周 总结' },
  get_activity: { fn: getActivity, args: ['event_key'], desc: 'One activity by cross-site event_key 单次活动 详情 追溯' },
  get_sport_trend: { fn: getSportTrend, args: ['sport', 'months'], desc: 'Monthly trend for one sport 月度趋势 里程 走势' },
  get_recovery_status: { fn: getRecoveryStatus, args: ['days', 'baseline_days'], desc: 'Recent HRV vs prior baseline 恢复 疲劳 状态 HRV 基线' },
  get_quota_status: { fn: getQuotaStatus, args: [], desc: 'COROS sync quota ledger 配额 同步额度 COROS' },
  list_days: { fn: listDays, args: ['from', 'to', 'sport'], desc: 'Indexed days in a window 日期 日历 哪些天' },
};

const coerce = (raw) => {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw !== '' && !Number.isNaN(Number(raw))) return Number(raw);
  return raw;
};

export const callTool = (name, args = {}) => {
  const tool = TOOLS[name];
  if (!tool) throw new Error(`unknown tool ${JSON.stringify(name)}`);
  const result = tool.fn(args);
  // Envelope hardening (acceptance round 2): every tool answers WHEN the
  // data was generated and how fresh it is, so consumers never present a
  // stale index as current. Tools may override latest_data_date (e.g. the
  // quota ledger reads a different source than the daily index).
  if (result && typeof result === 'object' && 'tool' in result) {
    result.generated_at ??= loadIndex().generated_at ?? null;
    result.latest_data_date ??= latestIndexedDate(loadIndex());
  }
  return result;
};

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const main = () => {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--list' || cmd === '--help') {
    for (const [name, t] of Object.entries(TOOLS)) {
      console.log(`${name.padEnd(22)} ${t.desc}${t.args.length ? `  (args: ${t.args.join(', ')})` : ''}`);
    }
    return 0;
  }
  const args = {};
  for (const r of rest) {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(r);
    if (m) args[m[1]] = coerce(m[2] ?? 'true');
  }
  let result;
  try {
    result = callTool(cmd, args);
  } catch (err) {
    console.error(JSON.stringify({ tool: cmd, status: 'error', error: String(err.message ?? err) }));
    return 1;
  }
  console.log(JSON.stringify(result, null, 2));
  if (result.status === 'no-data') return 2;
  if (result.status === 'error') return 1;
  return 0;
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) process.exit(main());
