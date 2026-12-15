/**
 * Workflow contract guard: the scheduled refresh once broke because it ran
 * `node --test tests/` (a directory, which Node loads as a module → 
 * "Cannot find module .../tests"), while CI used `npm test`. These guards
 * keep the two paths from diverging again.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORKFLOWS = path.join(ROOT, '.github', 'workflows');

test('no workflow passes a bare directory to node --test', () => {
  for (const file of readdirSync(WORKFLOWS).filter((f) => f.endsWith('.yml'))) {
    const src = readFileSync(path.join(WORKFLOWS, file), 'utf8');
    // `node --test tests/` or `node --test <dir>` — allowed only with glob/file args
    const bad = /node\s+--test\s+(?!.*[\*])(\S*\/)\s*(?:\n|$)/m;
    assert.ok(!bad.test(src), `${file}: "node --test <directory>" loads the dir as a module; use npm test or an explicit file/glob`);
  }
});

test('refresh-daily runs the same test entrypoint as CI (npm test)', () => {
  const src = readFileSync(path.join(WORKFLOWS, 'refresh-daily.yml'), 'utf8');
  assert.match(src, /run:\s*npm test/, 'scheduled refresh must use the canonical `npm test` entrypoint');
});

test('refresh-daily commits only after tests pass (step order)', () => {
  const src = readFileSync(path.join(WORKFLOWS, 'refresh-daily.yml'), 'utf8');
  const testsAt = src.indexOf('run: npm test');
  const commitAt = src.indexOf('Commit if changed');
  assert.ok(testsAt > -1 && commitAt > -1, 'both steps must exist');
  assert.ok(testsAt < commitAt, 'tests must run before any commit/push step');
});
