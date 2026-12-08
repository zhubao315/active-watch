// Browser patrol (R9): JS exceptions and mobile overflow on all four sites.
//
// Runs headless Chromium over each public site at 390px, collecting page
// errors and horizontal overflow. Findings go to state/browser-patrol.json,
// which scripts/patrol.mjs folds into the single incident issue when fresh.
//
// Usage: node scripts/patrol-browser.mjs [--base http://localhost:4334]
// (default targets the live PAGES URLs)

import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PAGES = 'https://zhubao315.github.io';
const SITES = [
  { key: 'running', url: `${PAGES}/running/` },
  { key: 'cycling', url: `${PAGES}/cycling/` },
  { key: 'hiking', url: `${PAGES}/hiking/` },
  { key: 'health', url: `${PAGES}/health/` },
];

const VIEWPORT = { width: 390, height: 844 };
const SETTLE_MS = 8000; // SPA data shards + maps need a while
const OVERFLOW_PX = 8; // tolerance for scrollbar rounding

const main = async () => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const incidents = [];
  const notes = [];
  const startedAt = new Date().toISOString();

  for (const site of SITES) {
    const ctx = await browser.newContext({
      viewport: VIEWPORT,
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 160)));
    try {
      await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(SETTLE_MS);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      if (overflow > OVERFLOW_PX) {
        incidents.push(`${site.key}: 移动端 390px 横向溢出 ${overflow}px`);
      } else {
        notes.push(`${site.key}: 390px 无溢出 ✓`);
      }
      if (errs.length) {
        incidents.push(`${site.key}: ${errs.length} 个页面 JS 异常（首个：${errs[0]}）`);
      } else {
        notes.push(`${site.key}: 无 JS 异常 ✓`);
      }
    } catch (e) {
      incidents.push(`${site.key}: 浏览器巡检失败（${String(e.message).slice(0, 120)}）`);
    }
    await ctx.close();
  }
  await browser.close();

  const out = path.join(ROOT, 'state/browser-patrol.json');
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ started_at: startedAt, incidents, notes }, null, 2));
  console.log(
    `[patrol-browser] ${incidents.length} incident(s), ${notes.length} ok → ${out}`
  );
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
