#!/usr/bin/env node
/**
 * ACTIVE Daily Timeline — cross-site read-only index (R7).
 *
 * Reads the four sites' existing artifacts and emits ONE derived index:
 *   running  ../running/src/static/activities.json
 *   cycling  ../cycling/src/static/activities.json
 *   hiking   ../hiking/src/static/activities.json
 *   health   ../health/data/health.db  (daily view, read-only connection)
 *
 * Hard rules (ACTIVE DAILY INTELLIGENCE §一/§二/§四):
 * - Read-only: no site's SQLite/CSV/FIT/GPX/activities.json is ever written.
 * - Cross-site key: event_key = `<sport>:<source>:<source_activity_id>`;
 *   run_id alone is NOT trusted as a cross-site unique key.
 * - Date semantics preserved, never rewritten:
 *     health sleep/HRV are WAKE-DAY indexed (record date = the morning you
 *     woke up)  → grouped under health.wake_day
 *     health steps/stress/RHR/load are CALENDAR-DAY → health.calendar_day
 *   The two groups are never merged into one "day average".
 * - Missing stays missing: nulls pass through; no zero-filling, no estimates.
 * - Multiple activities on one date are kept as multiple entries.
 *
 * Usage: node tools/build-daily-index.mjs [--out state/daily-index.json]
 */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export const SOURCE = 'coros'; // all four sites sync via COROS MCP

/** Stable cross-site key: sport + source + source_activity_id (§二). */
export const buildEventKey = (sport, source, sourceActivityId) =>
  `${sport}:${source}:${sourceActivityId}`;

/** "H:MM:SS" / "MM:SS" → seconds; null when unparseable. */
export const parseMovingTime = (value) => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parts = value.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
};

/** One raw activity row → timeline entry, or null when unusable (counted). */
export const toTimelineActivity = (raw, sport) => {
  const date = typeof raw.start_date_local === 'string'
    ? raw.start_date_local.slice(0, 10)
    : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const distanceM = Number(raw.distance);
  const runId = raw.run_id;
  if (!Number.isFinite(runId) || !Number.isFinite(distanceM)) return null;
  return {
    event_key: buildEventKey(sport, SOURCE, String(runId)),
    sport,
    source: SOURCE,
    source_activity_id: String(runId),
    run_id: runId,
    name: typeof raw.name === 'string' ? raw.name : '',
    date,
    distance_km: Math.round((distanceM / 1000) * 1000) / 1000,
    duration_min: parseMovingTime(raw.moving_time) !== null
      ? Math.round((parseMovingTime(raw.moving_time) / 60) * 10) / 10
      : null,
    elevation_gain_m: Number.isFinite(Number(raw.elevation_gain))
      ? Number(raw.elevation_gain)
      : null,
    avg_heartrate: Number.isFinite(Number(raw.average_heartrate)) &&
      Number(raw.average_heartrate) > 0
      ? Number(raw.average_heartrate)
      : null,
  };
};

/** Health daily row → wake_day / calendar_day groups (§四 semantics). */
export const toHealthDay = (row) => {
  const num = (v) => (v === null || v === undefined || !Number.isFinite(Number(v))
    ? null
    : Number(v));
  return {
    // 醒来日：结束于前一夜、醒来当天记录的睡眠与 HRV
    wake_day: {
      sleep_total_min: num(row.sleep_total_min),
      sleep_score: num(row.sleep_score),
      hrv_avg: num(row.hrv_avg),
    },
    // 自然日：当天发生的活动与状态指标
    calendar_day: {
      steps: num(row.steps),
      stress_avg: num(row.stress_avg),
      rhr: num(row.rhr),
      load_short: num(row.load_short),
      exercise_min: num(row.exercise_min),
    },
  };
};

/** activities.json array → {days, kept, dropped}. */
export const indexActivities = (rows, sport) => {
  const days = new Map();
  let kept = 0;
  let dropped = 0;
  for (const raw of rows) {
    const entry = toTimelineActivity(raw, sport);
    if (!entry) {
      dropped++;
      continue;
    }
    kept++;
    if (!days.has(entry.date)) days.set(entry.date, []);
    days.get(entry.date).push(entry);
  }
  return { days, kept, dropped };
};

/** Merge the four sources into the final index object. */
export const buildIndex = (parts) => {
  const days = new Map();
  const merge = (date, patch) => {
    if (!days.has(date)) days.set(date, {});
    Object.assign(days.get(date), patch);
  };

  for (const { sport, days: byDay, kept, dropped } of parts.activities) {
    for (const [date, entries] of byDay) {
      const day = days.get(date) ?? {};
      day.activities = [...(day.activities ?? []), ...entries].sort(
        (a, b) => a.event_key.localeCompare(b.event_key)
      );
      day.activity_counts = { ...(day.activity_counts ?? {}), [sport]: entries.length };
      merge(date, day);
    }
    // merge, never replace: main() pre-seeds file/sha/rows for provenance
    parts.sources[sport] = { ...(parts.sources[sport] ?? {}), kept, dropped };
  }

  for (const [date, health] of parts.health) merge(date, { health });

  const sorted = {};
  for (const date of [...days.keys()].sort()) sorted[date] = days.get(date);
  return {
    generated_at: new Date().toISOString(),
    index_version: 1,
    key_scheme: 'sport:source:source_activity_id',
    date_semantics: {
      wake_day: 'health.sleep/hrv 按醒来日索引（记录日 = 醒来当天早晨）',
      calendar_day: 'health.steps/stress/rhr/load 按自然日',
      activities: 'start_date_local 当地日期；同日多场全部保留',
    },
    sources: parts.sources,
    days: sorted,
  };
};

const sha256File = (file) =>
  createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16);

const main = async () => {
  const outArg = process.argv.indexOf('--out');
  const out = outArg >= 0 ? process.argv[outArg + 1] : path.join(ROOT, 'state/daily-index.json');
  const sources = {};

  // --- three sport sites (read-only JSON) ---
  const sportDirs = { running: 'running', cycling: 'cycling', hiking: 'hiking' };
  const activitiesParts = [];
  for (const [sport, dir] of Object.entries(sportDirs)) {
    const file = path.resolve(ROOT, `../${dir}/src/static/activities.json`);
    const rows = JSON.parse(readFileSync(file, 'utf8'));
    const { days, kept, dropped } = indexActivities(rows, sport);
    activitiesParts.push({ sport, days, kept, dropped });
    sources[sport] = { file: `../${dir}/src/static/activities.json`, sha256_16: sha256File(file), rows: rows.length };
  }

  // --- health (read-only SQLite) ---
  const healthFile = path.resolve(ROOT, '../health/data/health.db');
  const db = new DatabaseSync(healthFile, { readOnly: true });
  const health = new Map();
  let healthRows = 0;
  for (const row of db.prepare('SELECT * FROM daily ORDER BY date').all()) {
    health.set(row.date, toHealthDay(row));
    healthRows++;
  }
  db.close();
  sources.health = { file: '../health/data/health.db', sha256_16: sha256File(healthFile), rows: healthRows };

  const index = buildIndex({ activities: activitiesParts, health, sources });

  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(index));
  const bytes = readFileSync(out).length;
  console.log(
    `[daily-index] ${Object.keys(index.days).length} days · ` +
      `running ${sources.running.kept ?? activitiesParts[0].kept} · ` +
      `cycling ${activitiesParts[1].kept} · hiking ${activitiesParts[2].kept} · ` +
      `health ${healthRows} rows → ${out} (${(bytes / 1024).toFixed(0)} KB)`
  );
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) main().catch((err) => { console.error(err); process.exit(1); });
