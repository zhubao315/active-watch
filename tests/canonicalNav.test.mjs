import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, 'brand/sp-src/components', p), 'utf8');

test('B4 · canonical header keeps the brand link accessible', () => {
  const header = read('Header/index.tsx');
  // a11y 2026-12-15：可访问名由可见文本（ACTIVE + 站点名）自然构成；
  // aria-label 覆盖可见文本会触发 axe label-content-name-mismatch，禁止回归。
  assert.match(header, /className=\{styles\.brand\}/);
  assert.doesNotMatch(header, /styles\.brand\}\s+aria-label/);
  assert.match(header, /aria-current/);
  assert.match(header, /<header className=\{styles\.header\}>/);
});

test('B4 · canonical nav and hero use brand type tokens', () => {
  const headerCss = read('Header/style.module.css');
  const heroCss = read('SiteHero/style.module.css');
  const navCss = read('BrandNav/style.module.css');
  assert.match(headerCss, /--active-wordmark-tracking/);
  assert.match(headerCss, /--active-font-display/);
  assert.match(headerCss, /\.navActive \{[\s\S]*?color-mix/);
  assert.match(heroCss, /--active-font-display/);
  assert.match(heroCss, /--active-radius-pill/);
  assert.match(navCss, /\.active \{[\s\S]*?box-shadow/);
});
