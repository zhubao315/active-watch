import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
const canonical = fs.readFileSync(path.join(root, 'brand/brand-tokens.css'));
const published = fs.readFileSync(path.join(root, 'site/brand-tokens.css'));

test('B1 · Daily Timeline links the canonical brand token sheet', () => {
  assert.match(html, /<link rel="stylesheet" href="\.\/brand-tokens\.css"\s*\/>/);
  assert.deepEqual(published, canonical, 'site tokens must be byte-identical to brand/brand-tokens.css');
  const sync = fs.readFileSync(path.join(root, 'brand/sync.sh'), 'utf8');
  assert.match(sync, /brand-tokens\.css"\s+"\$BRAND\/\.\.\/site\/brand-tokens\.css"/);
});

test('B1 · no GitHub-dark palette survives in the timeline', () => {
  for (const drift of ['#0d1117', '#161b22', '#2a2f3a', '#e6edf3', '#e0ed5e', '#58a6ff', '#bc8cff']) {
    assert.ok(!html.includes(drift), `stale palette ${drift} still present`);
  }
  for (const token of [
    '--active-canvas', '--active-surface', '--active-border',
    '--active-text', '--active-accent-running', '--active-accent-cycling',
    '--active-accent-hiking', '--active-accent-health', '--active-font-display',
    '--active-font-mono', '--active-radius', '--active-ease',
  ]) {
    assert.ok(html.includes(`var(${token})`) || html.includes(token), `missing token ${token}`);
  }
});

test('B1 · accessibility and motion systems are in place', () => {
  assert.match(html, /:focus-visible\s*\{/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /min-height:\s*44px/);
  assert.match(html, /font-variant-numeric:\s*tabular-nums/);
  assert.match(html, /role="group" aria-label="时间线导航"/);
});

test('B1 · timeline DOM contract kept intact', () => {
  for (const id of ['year', 'month', 'sport', 'jump', 'today', 'view-list', 'view-month', 'days', 'month-view', 'cal', 'quality', 'foot']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /<script src="\.\/timeline\.js"><\/script>/);
});

test('B5 · timeline controls use one chip/ARIA state vocabulary', () => {
  assert.match(html, /button#today \{[\s\S]*?--active-radius-pill/);
  assert.match(html, /color-scheme: dark/);
  assert.match(html, /\.view-toggle \{[\s\S]*?--active-radius-pill/);
  assert.match(html, /aria-pressed|view-toggle button\.active/);
  assert.match(html, /min-height:\s*44px/);
});

test('B6 · quality table uses sticky aligned headers', () => {
  assert.match(html, /#quality th \{[\s\S]*?position: sticky/);
  assert.match(html, /#quality td, #quality th \{ font-variant-numeric: tabular-nums/);
  assert.match(html, /#quality tbody tr:hover td/);
});
