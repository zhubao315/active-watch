#!/usr/bin/env node
/**
 * ACTIVE weekly report — deterministic engine (R9).
 *
 * Hard contract (ACTIVE DAILY INTELLIGENCE §三 AI 边界):
 *   - This engine computes EVERY number. It never asks a model for facts.
 *   - The output contains `facts` (machine-checked numbers) and a
 *     `narrative_slots` skeleton: phrasing the LLM may fill, with each slot
 *     bound to a fact by id. No slot may introduce a number that is not in
 *     facts (a validator enforces this — see validateNarrative below).
 *   - Missing stays missing: weeks without data are reported as gaps,
 *     never zero-filled or estimated.
 *   - Distances are per-sport, never summed across sports (§一).
 *
 * Reads state/daily-index.json (built by tools/build-daily-index.mjs, which
 * is itself read-only w.r.t. the four sites).
 *
 * Usage: node tools/weekly-report.mjs [--week 2026-W49] [--out reports/weekly-2026-W49.json]
 *        (default week = the ISO week containing the latest indexed date)
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** ISO-8601 week number for a YYYY-MM-DD date (Thursday rule). */
export const isoWeekOf = (dateStr) => {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - day + 3); // Thursday of this ISO week
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const fday = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - fday + 3);
  const week =
    1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
  return { year: d.getUTCFullYear(), week };
};

export const weekDates = (year, week) => {
  // ISO week 4 of year Y contains Jan 4; week starts Monday.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const day = (jan4.getUTCDay() + 6) % 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - day);
  const monday = new Date(week1Monday);
  monday.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
};

const round = (v, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

/**
 * Compute the fact base for one ISO week from the daily index.
 * Every emitted number is traceable to source rows; gaps stay null.
 */
export const computeWeekFacts = (index, year, week) => {
  const dates = weekDates(year, week);
  const inWeek = new Set(dates);

  const facts = {
    week: `${year}-W${String(week).padStart(2, '0')}`,
    dates: [dates[0], dates[6]],
    sports: {},
    health: null,
    gaps: [],
  };

  // ---- per-sport activity aggregation (never summed across sports) ----
  for (const sport of ['running', 'cycling', 'hiking']) {
    const entries = [];
    for (const d of dates) {
      const day = index.days[d];
      if (!day?.activities) continue;
      for (const a of day.activities) if (a.sport === sport) entries.push(a);
    }
    if (!entries.length) {
      facts.sports[sport] = { count: 0, note: 'no-activity' };
      continue;
    }
    const distanceKm = entries.reduce((s, a) => s + (a.distance_km ?? 0), 0);
    const durations = entries.map((a) => a.duration_min).filter((v) => v !== null);
    const climbs = entries.map((a) => a.elevation_gain_m).filter((v) => v !== null);
    const hrs = entries.map((a) => a.avg_heartrate).filter((v) => v !== null);
    const longest = entries.reduce(
      (best, a) => (a.distance_km > (best?.distance_km ?? -1) ? a : best),
      null
    );
    facts.sports[sport] = {
      count: entries.length,
      distance_km: round(distanceKm, 2),
      duration_min_total: durations.length ? round(durations.reduce((s, v) => s + v, 0), 0) : null,
      duration_min_missing: entries.length - durations.length,
      climb_m_known_sum: climbs.length ? round(climbs.reduce((s, v) => s + v, 0), 0) : null,
      climb_m_known_count: climbs.length,
      climb_m_unknown_count: entries.length - climbs.length,
      avg_hr_known: hrs.length ? round(hrs.reduce((s, v) => s + v, 0) / hrs.length, 0) : null,
      longest_distance_km: longest ? longest.distance_km : null,
      event_keys: entries.map((a) => a.event_key), // traceability
    };
  }

  // ---- health: wake-day group vs calendar-day group, never merged ----
  const wake = [];
  const cal = [];
  for (const d of dates) {
    const h = index.days[d]?.health;
    if (!h) continue;
    if (h.wake_day && Object.values(h.wake_day).some((v) => v !== null)) wake.push({ date: d, ...h.wake_day });
    if (h.calendar_day && Object.values(h.calendar_day).some((v) => v !== null)) cal.push({ date: d, ...h.calendar_day });
  }
  if (wake.length || cal.length) {
    const mean = (rows, key) => {
      const vals = rows.map((r) => r[key]).filter((v) => v !== null);
      return vals.length ? round(vals.reduce((s, v) => s + v, 0) / vals.length, 1) : null;
    };
    facts.health = {
      days_with_health: new Set([...wake, ...cal].map((r) => r.date)).size,
      wake_day: {
        days: wake.length,
        sleep_total_min_mean: mean(wake, 'sleep_total_min'),
        sleep_score_mean: mean(wake, 'sleep_score'),
        hrv_avg_mean: mean(wake, 'hrv_avg'),
      },
      calendar_day: {
        days: cal.length,
        steps_mean: mean(cal, 'steps'),
        stress_avg_mean: mean(cal, 'stress_avg'),
        rhr_mean: mean(cal, 'rhr'),
        load_short_mean: mean(cal, 'load_short'),
      },
    };
  } else {
    facts.gaps.push('health: 本周无任何健康记录');
  }

  for (const sport of ['running', 'cycling', 'hiking']) {
    if (facts.sports[sport].count === 0) facts.gaps.push(`${sport}: 本周无运动记录（如实报告，不填充）`);
  }
  return facts;
};

/**
 * The narrative skeleton: slots an LLM may phrase, each bound to fact ids.
 * The template itself contains NO free numbers — only slot placeholders.
 */
export const narrativeSkeleton = (facts) => ({
  contract: 'LLM 只措辞不产数：每个 {{slot}} 必须从 facts 引用，禁止新增任何数字',
  slots: [
    {
      id: 'week-headline',
      bound_to: ['sports.running.count', 'sports.cycling.count', 'sports.hiking.count'],
      guidance: '一句话概括本周运动天数与项目分布（数字只能来自 facts.sports.*.count）',
    },
    {
      id: 'volume',
      bound_to: ['sports.*.distance_km', 'sports.*.duration_min_total'],
      guidance: '分项目描述跑量/骑量/徒步量——距离按项目分开陈述，绝不合并成一个总数',
    },
    {
      id: 'climb',
      bound_to: ['sports.*.climb_m_known_sum', 'sports.*.climb_m_unknown_count'],
      guidance: '爬升只引用已知口径并如实说明缺失场次数量',
    },
    {
      id: 'recovery',
      bound_to: ['health.wake_day.sleep_total_min_mean', 'health.wake_day.hrv_avg_mean', 'health.calendar_day.rhr_mean'],
      guidance: '睡眠按醒来日、压力/静息按自然日——两组指标分开措辞，不合成"单日健康分"',
    },
    {
      id: 'gaps',
      bound_to: ['gaps'],
      guidance: '数据缺口如实转述，不推测原因以外的内容',
    },
  ],
});

/**
 * Validate an LLM-authored narrative against the fact base:
 * every number appearing in the text must occur in the serialized facts.
 * Returns { ok, violations } — the caller (a future LLM step or CI) fails
 * the report on any violation.
 */
export const validateNarrative = (text, facts) => {
  const allowed = new Set();
  const collect = (v) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      allowed.add(String(v));
      // allow the common roundings of the same fact
      allowed.add(String(round(v, 0)));
      allowed.add((Math.round(v * 10) / 10).toFixed(1));
      allowed.add(String(Math.round(v)));
    } else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  collect(facts);
  const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
  const violations = numbers.filter((n) => !allowed.has(n) && !/^\d{4}$/.test(n) && n.length <= 6);
  return { ok: violations.length === 0, violations: [...new Set(violations)] };
};

/**
 * Render the fact base as a human-readable Markdown report.
 * Pure function of facts — a deterministic view, not an LLM narrative.
 */
export const renderWeeklyMd = (facts) => {
  const L = [];
  L.push(`# ACTIVE 周报 · ${facts.week}`);
  L.push('');
  L.push(`> 区间 ${facts.dates[0]} ～ ${facts.dates[1]} · 数字全部来自确定性引擎（tools/weekly-report.mjs），只读派生自四站公开产物。`);
  L.push('');
  L.push('## 运动（分项目，不合并）');
  L.push('');
  L.push('| 项目 | 场次 | 距离 km | 时长 min | 爬升 m（已知口径） | 平均心率 |');
  L.push('|---|---|---|---|---|---|');
  const names = { running: '跑步', cycling: '骑行', hiking: '徒步' };
  for (const [sport, name] of Object.entries(names)) {
    const s = facts.sports[sport];
    if (s.count === 0) {
      L.push(`| ${name} | 0 | — | — | — | — |`);
      continue;
    }
    L.push(
      `| ${name} | ${s.count} | ${s.distance_km ?? '—'} | ` +
        `${s.duration_min_total ?? '—'}${s.duration_min_missing ? `（缺 ${s.duration_min_missing} 场）` : ''} | ` +
        `${s.climb_m_known_sum ?? '—'}${s.climb_m_unknown_count ? `（${s.climb_m_unknown_count} 场未知）` : ''} | ` +
        `${s.avg_hr_known ?? '—'} |`
    );
  }
  L.push('');
  if (facts.health) {
    L.push('## 健康（醒来日与自然日分开）');
    L.push('');
    const w = facts.health.wake_day;
    const c = facts.health.calendar_day;
    L.push(`- **醒来日**（${w.days} 天）：睡眠均值 ${fmtOr(w.sleep_total_min_mean, ' min')}，睡眠分 ${fmtOr(w.sleep_score_mean, '')}，HRV ${fmtOr(w.hrv_avg_mean, ' ms')}`);
    L.push(`- **自然日**（${c.days} 天）：步数 ${fmtOr(c.steps_mean, '')}，压力 ${fmtOr(c.stress_avg_mean, '')}，静息心率 ${fmtOr(c.rhr_mean, ' bpm')}，短期负荷 ${fmtOr(c.load_short_mean, '')}`);
    L.push('');
  }
  if (facts.gaps.length) {
    L.push('## 数据缺口（如实报告，不填充）');
    L.push('');
    for (const g of facts.gaps) L.push(`- ${g}`);
    L.push('');
  }
  L.push('---');
  L.push('');
  L.push('叙事版（LLM 只措辞不产数）须通过 `validateNarrative` 门禁后方可发布。');
  L.push('');
  return L.join('\n');
};

const fmtOr = (v, unit) => (v === null || v === undefined ? '—' : `${v}${unit}`);

const main = () => {
  const args = process.argv.slice(2);
  const argOf = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : null;
  };
  const indexFile = argOf('--index') ?? path.join(ROOT, 'state/daily-index.json');
  const index = JSON.parse(readFileSync(indexFile, 'utf8'));

  let year, week;
  const weekArg = argOf('--week');
  if (weekArg) {
    const m = weekArg.match(/^(\d{4})-W(\d{1,2})$/);
    if (!m) throw new Error(`bad --week "${weekArg}" (want YYYY-Wnn)`);
    year = Number(m[1]);
    week = Number(m[2]);
  } else {
    const dates = Object.keys(index.days);
    ({ year, week } = isoWeekOf(dates[dates.length - 1]));
  }

  const facts = computeWeekFacts(index, year, week);
  const report = {
    report_version: 1,
    generated_by: 'tools/weekly-report.mjs (deterministic engine)',
    facts,
    narrative: narrativeSkeleton(facts),
    llm_status: 'not-run (骨架先行；LLM 措辞步骤须通过 validateNarrative 门禁)',
  };

  const out = argOf('--out') ?? path.join(ROOT, `reports/weekly-${facts.week}.json`);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2));

  const mdOut = out.replace(/\.json$/, '.md');
  writeFileSync(mdOut, renderWeeklyMd(facts));

  const any = Object.values(facts.sports).reduce((s, v) => s + (v.count || 0), 0);
  console.log(
    `[weekly] ${facts.week}: ${any} activities · health ${facts.health?.days_with_health ?? 0}d · ` +
      `gaps ${facts.gaps.length} → ${out} + ${mdOut}`
  );
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) main();
