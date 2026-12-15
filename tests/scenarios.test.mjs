/**
 * The 10 primary usage scenarios must all pass against the real index —
 * a scenario regression means the ecosystem stopped being usable.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SCENARIOS, runOne } from '../tools/scenarios.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('all 10 scenarios pass', async () => {
  assert.equal(SCENARIOS.length, 10, 'the scenario catalogue is exactly the 10 designed use cases');
  const results = [];
  for (const s of SCENARIOS) results.push(await runOne(s));
  const failed = results.filter((r) => !r.ok);
  assert.deepEqual(failed.map((f) => ({ id: f.id, headline: f.headline })), [], 'every scenario must pass');
});

test('Chinese natural-language routing is not a fallback (O1 regression)', async () => {
  const router = SCENARIOS.find((s) => s.id === 'router');
  const r = await runOne(router);
  assert.ok(r.ok);
  assert.ok(r.result.matches.length > 0);
  // Engine honesty: either the real uSkill TaskRouter or an explicitly
  // labelled local demo — never an unlabelled imitation.
  assert.ok(['uskills-task-router', 'local-demo'].includes(r.result.engine), `engine must be labelled, got ${r.result.engine}`);
  // Bilingual descriptions: a Chinese query must hit a health tool.
  assert.ok(
    r.result.matches.some((m) => m.skill_id === 'get_health_summary' || m.skill_id === 'get_recovery_status'),
    'Chinese 睡眠/恢复/健康 must route to health tools'
  );
});

test('weekly-report scenario runs the real workflow to completion', async () => {
  const wf = SCENARIOS.find((s) => s.id === 'weekly-report');
  const r = await runOne(wf);
  assert.ok(r.ok);
  assert.equal(r.result.run.status, 'completed');
  assert.equal(r.result.run.steps.length, 4);
});

test('CLI: all-pass exits 0; unknown scenario exits 1; --json is machine-parseable', () => {
  const cli = path.join(ROOT, 'tools', 'scenarios.mjs');
  const all = execFileSync('node', [cli], { encoding: 'utf8' });
  assert.match(all, /10\/10 场景通过/);

  let code = 0;
  try {
    execFileSync('node', [cli, 'no-such-scenario'], { stdio: 'pipe' });
  } catch (err) {
    code = err.status;
  }
  assert.equal(code, 1);

  const json = JSON.parse(execFileSync('node', [cli, 'health-week', '--json'], { encoding: 'utf8' }));
  assert.equal(json.length, 1);
  assert.equal(json[0].id, 'health-week');
  assert.equal(json[0].ok, true);
});
