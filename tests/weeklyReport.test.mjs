import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isoWeekOf,
  weekDates,
  computeWeekFacts,
  narrativeSkeleton,
  validateNarrative,
} from '../tools/weekly-report.mjs';

const mkIndex = (days) => ({ days });

const act = (sport, id, km, opts = {}) => ({
  event_key: `${sport}:coros:${id}`,
  sport,
  source: 'coros',
  source_activity_id: String(id),
  run_id: id,
  name: `${sport}-${id}`,
  date: opts.date ?? '2026-12-07',
  distance_km: km,
  duration_min: opts.duration_min ?? 60,
  elevation_gain_m: opts.elevation_gain_m ?? null,
  avg_heartrate: opts.avg_heartrate ?? null,
});

test('isoWeekOf：ISO 周编号（周四规则）', () => {
  // 2026-12-07 is a Monday in ISO week 50
  assert.deepEqual(isoWeekOf('2026-12-07'), { year: 2026, week: 50 });
  // 2027-01-01 (Friday) belongs to ISO 2026-W53
  assert.deepEqual(isoWeekOf('2027-01-01'), { year: 2026, week: 53 });
  assert.deepEqual(isoWeekOf('2026-01-01'), { year: 2026, week: 1 });
});

test('weekDates：七天且从周一开始', () => {
  const dates = weekDates(2026, 50);
  assert.equal(dates.length, 7);
  assert.equal(dates[0], '2026-12-07'); // Monday
  assert.equal(dates[6], '2026-12-13'); // Sunday
});

test('computeWeekFacts：分项目统计，距离不跨项目合并', () => {
  const index = mkIndex({
    '2026-12-07': { activities: [act('running', 1, 10.0), act('cycling', 2, 30.5)] },
    '2026-12-09': { activities: [act('cycling', 3, 20, { elevation_gain_m: 350 })] },
    '2026-12-10': {
      health: {
        wake_day: { sleep_total_min: 420, sleep_score: 80, hrv_avg: 40 },
        calendar_day: { steps: 8000, stress_avg: 22, rhr: 52, load_short: 300, exercise_min: null },
      },
    },
  });
  const facts = computeWeekFacts(index, 2026, 50);
  assert.equal(facts.sports.running.count, 1);
  assert.equal(facts.sports.running.distance_km, 10);
  assert.equal(facts.sports.cycling.count, 2);
  assert.equal(facts.sports.cycling.distance_km, 50.5);
  assert.equal(facts.sports.cycling.climb_m_known_sum, 350);
  assert.equal(facts.sports.cycling.climb_m_unknown_count, 1); // one ride lacks climb
  assert.equal(facts.sports.hiking.count, 0);
  assert.ok(facts.gaps.some((g) => g.startsWith('hiking')));
  // traceability
  assert.deepEqual(facts.sports.running.event_keys, ['running:coros:1']);
});

test('computeWeekFacts：健康醒日/自然日分组不合并', () => {
  const index = mkIndex({
    '2026-12-08': {
      health: {
        wake_day: { sleep_total_min: 400, sleep_score: null, hrv_avg: 38 },
        calendar_day: { steps: null, stress_avg: 30, rhr: 55, load_short: null, exercise_min: 45 },
      },
    },
  });
  const facts = computeWeekFacts(index, 2026, 50);
  assert.equal(facts.health.wake_day.days, 1);
  assert.equal(facts.health.wake_day.sleep_total_min_mean, 400);
  assert.equal(facts.health.wake_day.sleep_score_mean, null); // missing stays null
  assert.equal(facts.health.calendar_day.stress_avg_mean, 30);
  assert.equal(facts.health.calendar_day.steps_mean, null);
  assert.equal(facts.health.days_with_health, 1);
});

test('narrativeSkeleton：槽位全部绑定 facts 路径，无自由数字', () => {
  const facts = computeWeekFacts(mkIndex({}), 2026, 50);
  const sk = narrativeSkeleton(facts);
  assert.ok(sk.slots.length >= 4);
  for (const slot of sk.slots) {
    assert.ok(slot.bound_to.length > 0, `slot ${slot.id} 必须绑定 facts`);
  }
});

test('validateNarrative：数字必须可在 facts 中找到', () => {
  const facts = {
    sports: { running: { count: 3, distance_km: 42.5 } },
    health: { wake_day: { sleep_total_min_mean: 430.2 } },
  };
  const okText = '本周跑步 3 次，共 42.5 km；睡眠均值 430.2 min。';
  assert.deepEqual(validateNarrative(okText, facts), { ok: true, violations: [] });

  const badText = '本周跑步 4 次，共 50 km。'; // 4 和 50 都不在 facts
  const res = validateNarrative(badText, facts);
  assert.equal(res.ok, false);
  assert.ok(res.violations.includes('4'));
  assert.ok(res.violations.includes('50'));

  // 年份豁免（2026 这类四位数年份允许出现）
  assert.equal(validateNarrative('2026 年回顾', facts).ok, true);
});

test('renderWeeklyMd：分项目表格 + 缺口如实 + 无捏造数字', async () => {
  const { renderWeeklyMd } = await import('../tools/weekly-report.mjs');
  const facts = computeWeekFacts(
    mkIndex({
      '2026-12-07': { activities: [act('running', 1, 12.3, { elevation_gain_m: 80 })] },
    }),
    2026,
    50
  );
  const md = renderWeeklyMd(facts);
  assert.ok(md.includes('# ACTIVE 周报 · 2026-W50'));
  assert.ok(md.includes('| 跑步 | 1 | 12.3 |'));
  assert.ok(md.includes('| 骑行 | 0 | — |'));
  assert.ok(md.includes('数据缺口'));
  assert.ok(md.includes('validateNarrative'));
  // 未出现的运动不写假数
  assert.ok(!md.includes('12.3 km · 0'));
});
