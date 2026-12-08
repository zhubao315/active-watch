import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEventKey,
  parseMovingTime,
  toTimelineActivity,
  toHealthDay,
  indexActivities,
  buildIndex,
  SOURCE,
} from '../tools/build-daily-index.mjs';

test('event_key = sport:source:source_activity_id，跨站不复用 run_id', () => {
  assert.equal(buildEventKey('cycling', SOURCE, '4356101'), 'cycling:coros:4356101');
  // 同一 run_id 在不同 sport 下必须是不同 key（run_id 不是跨站唯一键）
  const a = buildEventKey('running', SOURCE, '123');
  const b = buildEventKey('cycling', SOURCE, '123');
  assert.notEqual(a, b);
  assert.ok(a.startsWith('running:') && b.startsWith('cycling:'));
});

test('parseMovingTime：H:MM:SS 与 MM:SS；坏输入为 null 不猜', () => {
  assert.equal(parseMovingTime('0:52:08'), 3128);
  assert.equal(parseMovingTime('52:08'), 3128);
  assert.equal(parseMovingTime(''), null);
  assert.equal(parseMovingTime('abc'), null);
  assert.equal(parseMovingTime('1:2:3:4'), null);
  assert.equal(parseMovingTime(null), null);
});

test('toTimelineActivity：缺失字段保持 null，坏日期整行丢弃', () => {
  const entry = toTimelineActivity(
    {
      run_id: 42,
      name: 'ride',
      distance: 30500,
      moving_time: '1:00:00',
      start_date_local: '2026-05-01 08:00:00',
    },
    'cycling'
  );
  assert.equal(entry.event_key, 'cycling:coros:42');
  assert.equal(entry.distance_km, 30.5);
  assert.equal(entry.duration_min, 60);
  assert.equal(entry.elevation_gain_m, null); // 缺失不补 0
  assert.equal(entry.avg_heartrate, null);
  assert.equal(toTimelineActivity({ run_id: 1, distance: 1, start_date_local: 'bad' }, 'cycling'), null);
  assert.equal(toTimelineActivity({ run_id: 'x', distance: 1, start_date_local: '2026-05-01 08:00:00' }, 'cycling'), null);
});

test('toHealthDay：醒日与自然日分组，永不合并', () => {
  const day = toHealthDay({
    date: '2026-05-01',
    sleep_total_min: 450,
    sleep_score: 80,
    hrv_avg: 42,
    steps: 9000,
    stress_avg: 25,
    rhr: 55,
    load_short: 300,
    exercise_min: 40,
  });
  assert.deepEqual(Object.keys(day.wake_day).sort(), ['hrv_avg', 'sleep_score', 'sleep_total_min']);
  assert.deepEqual(Object.keys(day.calendar_day).sort(), ['exercise_min', 'load_short', 'rhr', 'steps', 'stress_avg']);
  assert.equal(day.wake_day.hrv_avg, 42);
  // 缺失透传
  const sparse = toHealthDay({ date: '2026-05-02', steps: null, hrv_avg: undefined });
  assert.equal(sparse.wake_day.hrv_avg, null);
  assert.equal(sparse.calendar_day.steps, null);
});

test('indexActivities：同日多场全保留，坏行计数不静默', () => {
  const { days, kept, dropped } = indexActivities(
    [
      { run_id: 1, distance: 10000, moving_time: '0:50:00', start_date_local: '2026-05-01 07:00:00' },
      { run_id: 2, distance: 5000, moving_time: '0:25:00', start_date_local: '2026-05-01 18:00:00' },
      { run_id: 3, distance: 0, moving_time: '', start_date_local: 'bad' },
    ],
    'running'
  );
  assert.equal(kept, 2);
  assert.equal(dropped, 1);
  assert.equal(days.get('2026-05-01').length, 2);
});

test('buildIndex：四源合并、日期排序、counts 分运动', () => {
  const mk = (id, date) => ({ run_id: id, distance: 1000, moving_time: '0:10:00', start_date_local: `${date} 08:00:00` });
  const run = indexActivities([mk(1, '2026-05-01')], 'running');
  const cyc = indexActivities([mk(2, '2026-05-01'), mk(3, '2026-04-30')], 'cycling');
  const health = new Map([['2026-05-01', toHealthDay({ date: '2026-05-01', steps: 100 })]]);
  const index = buildIndex({
    activities: [
      { sport: 'running', ...run },
      { sport: 'cycling', ...cyc },
    ],
    health,
    sources: {},
  });
  const dates = Object.keys(index.days);
  assert.deepEqual(dates, ['2026-04-30', '2026-05-01']);
  const day = index.days['2026-05-01'];
  assert.equal(day.activities.length, 2);
  assert.deepEqual(day.activity_counts, { running: 1, cycling: 1 });
  assert.ok(day.health.calendar_day.steps === 100);
  assert.equal(index.key_scheme, 'sport:source:source_activity_id');
  assert.ok(index.date_semantics.wake_day.includes('醒来日'));
});

test('buildIndex：源溯源元数据（file/sha/rows）与 kept/dropped 合并共存', () => {
  const a = indexActivities(
    [{ run_id: 1, distance: 1000, moving_time: '0:10:00', start_date_local: '2026-05-01 08:00:00' }],
    'running'
  );
  const index = buildIndex({
    activities: [{ sport: 'running', ...a }],
    health: new Map(),
    sources: { running: { file: '../x.json', sha256_16: 'abc', rows: 5 } },
  });
  assert.deepEqual(index.sources.running, {
    file: '../x.json',
    sha256_16: 'abc',
    rows: 5,
    kept: 1,
    dropped: 0,
  });
});

test('对账不变量：索引内活动数 = 各源 kept 之和', () => {
  const rows = [
    { run_id: 1, distance: 1000, moving_time: '0:10:00', start_date_local: '2026-05-01 08:00:00' },
    { run_id: 2, distance: 2000, moving_time: '0:20:00', start_date_local: '2026-05-02 08:00:00' },
  ];
  const a = indexActivities(rows, 'running');
  const b = indexActivities([{ ...rows[0], run_id: 3 }], 'cycling');
  const index = buildIndex({
    activities: [
      { sport: 'running', ...a },
      { sport: 'cycling', ...b },
    ],
    health: new Map(),
    sources: {},
  });
  const total = Object.values(index.days).reduce((s, d) => s + (d.activities?.length ?? 0), 0);
  assert.equal(total, a.kept + b.kept);
});
