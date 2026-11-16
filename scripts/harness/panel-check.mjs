// REVIEW C1 regression check against the harness: open the leaderboard from
// the menu during a round's feedback, close it, and the next round must come
// up live. `npm run build`, `npm run harness`, then `npm run panel:check`.
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.HARNESS ?? 'http://localhost:5199';

const browser = await chromium.launch();
let failed = false;
for (const page of ['inline.html', 'expanded.html']) {
  await fetch(`${BASE}/harness/reset?date=2026-11-24`);
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 512 },
  });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/${page}`);
  await p.click('.play');
  await p.waitForSelector('.chip:not([disabled])');
  await p.locator('.chip').first().click();
  // Mid-feedback: menu, then Leaderboard.
  await p.click('button[aria-label="Menu"]');
  await p.locator('.menu-item', { hasText: 'Leaderboard' }).click();
  await p.waitForSelector('button[aria-label="Close leaderboard"]');
  await new Promise((r) => setTimeout(r, 2500));
  await p.click('button[aria-label="Close leaderboard"]');
  const live = await p
    .waitForSelector('.chip:not([disabled])', { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  const roundLabel = () => p.locator('.pips').getAttribute('aria-label');
  console.log(
    `${page}: chips live after closing the panel: ${live} (${await roundLabel()})`
  );
  if (!live) failed = true;
  // And the run can go on: the next pick is accepted.
  if (live) {
    const before = await roundLabel();
    await p.locator('.chip').first().click();
    await new Promise((r) => setTimeout(r, 3500));
    const after = await roundLabel();
    const moved = before !== after;
    console.log(
      `${page}: a pick after that advances the round: ${moved} (${before} → ${after})`
    );
    if (!moved) failed = true;
  }
  await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
