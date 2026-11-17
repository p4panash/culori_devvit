// Layout check (PLAN §5 rules) against the harness: `npm run build`, then
// `npm run harness` in one shell and `npm run layout:check` in another.
// For every size, theme and motion setting it plays a whole plate and checks,
// at the start screen, each round, each feedback beat and the result card:
// no page scroll, text at least 14 px, button labels on one line. Then
// the naming spin (spinning, landed, a circle, only colours you got right),
// the Colour Atlas and the Namers tab (M8b).
// Screenshots go to dist/layout/. Exit code 1 on any failure.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

// Playwright is not a project dependency: the cloud image has it on
// NODE_PATH, and locally `npm i -g playwright` (or npx) provides it.
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.HARNESS ?? 'http://localhost:5199';
const SIZES = [
  { w: 288, h: 512, page: 'inline.html' },
  { w: 390, h: 512, page: 'inline.html' },
  { w: 880, h: 512, page: 'inline.html' },
  { w: 320, h: 568, page: 'expanded.html' },
  { w: 390, h: 844, page: 'expanded.html' },
];
// A Sunday: four chips and the hardest scaffolds.
const DATE = process.env.DATE ?? '2026-11-29';
const OUT = 'dist/layout';
mkdirSync(OUT, { recursive: true });

const audit = (page) =>
  page.evaluate(() => {
    const out = [];
    const se = document.scrollingElement ?? document.documentElement;
    if (se.scrollHeight > window.innerHeight + 1)
      out.push(
        `page scrolls vertically (${se.scrollHeight} > ${window.innerHeight})`
      );
    if (se.scrollWidth > window.innerWidth + 1)
      out.push(
        `page scrolls horizontally (${se.scrollWidth} > ${window.innerWidth})`
      );
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        cs.visibility !== 'hidden' &&
        Number(cs.opacity) > 0.05
      );
    };
    for (const el of document.querySelectorAll('body *')) {
      const own = [...el.childNodes].some(
        (n) => n.nodeType === 3 && n.textContent.trim() !== ''
      );
      if (!own || !visible(el)) continue;
      // SVG text is sized in viewBox units: measure it as drawn.
      const scale =
        el instanceof SVGGraphicsElement ? (el.getScreenCTM()?.a ?? 1) : 1;
      const size =
        Math.round(parseFloat(getComputedStyle(el).fontSize) * scale * 10) / 10;
      if (size < 14)
        out.push(`text ${size}px: "${el.textContent.trim().slice(0, 30)}"`);
    }
    for (const b of document.querySelectorAll('button')) {
      if (!visible(b) || b.textContent.trim() === '') continue;
      // Each text run on its own: a run split over two lines has wrapped.
      const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
        if (n.textContent.trim() === '') continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const tops = new Set(
          [...range.getClientRects()].map((r) => Math.round(r.top))
        );
        if (tops.size > 1)
          out.push(`button wraps: "${b.textContent.trim().slice(0, 30)}"`);
      }
    }
    return out;
  });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
const failures = [];
const only = process.env.ONLY;

for (const size of SIZES) {
  for (const scheme of ['light', 'dark']) {
    for (const motion of ['no-preference', 'reduce']) {
      const tag = `${size.w}x${size.h}-${scheme}-${motion === 'reduce' ? 'rm' : 'm'}`;
      if (only !== undefined && !tag.includes(only)) continue;
      // Light runs land on a crowned colour, dark ones on an uncrowned one.
      await fetch(`${BASE}/harness/reset?date=${DATE}&crown=${scheme === 'light' ? 1 : 0}`);
      const ctx = await browser.newContext({
        viewport: { width: size.w, height: size.h },
        colorScheme: scheme,
        reducedMotion: motion,
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(`${BASE}/${size.page}`);
      await page.waitForSelector('.play', { timeout: 10_000 });
      const check = async (state, shot) => {
        for (const f of await audit(page))
          failures.push(`${tag} ${state}: ${f}`);
        if (shot) await page.screenshot({ path: `${OUT}/${tag}-${state}.png` });
      };
      await check('start', true);
      await page.click('.play');
      const init = await (await fetch(`${BASE}/api/init`)).json();
      const rounds = init.plate.rounds.length;
      for (let round = 1; round <= rounds; round++) {
        await page.waitForSelector('.chip:not([disabled])', {
          timeout: 15_000,
        });
        await check(`r${round}`, round === 1 || round === 5);
        const chips = await page.$$('.chip');
        // Varying taps; the order is shuffled, so some are right, some wrong.
        await chips[round % chips.length].click();
        await wait(motion === 'reduce' ? 80 : 250);
        await check(`r${round}-feedback`, round <= 3);
        // The first-miss caption, if this miss has one (no card since 16 Nov).
        await wait(900);
        if ((await page.$('.caption, .stage-label.is-rule')) !== null)
          await check(`r${round}-caption`, round <= 6);
        if ((await page.$('.tip')) !== null)
          failures.push(`${tag} r${round}: a tip card showed during the run`);
      }
      await wait(2500);
      await check('result', true);
      const lit = await page.$$eval('.win[data-lit="1"]', (els) => {
        const hexes = new Set(els.map((e) => getComputedStyle(e).getPropertyValue('--c').trim().toUpperCase()));
        return hexes.size;
      });
      const win = await page.$eval('.windows', (el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      });
      if (Math.abs(win.w - win.h) > 2)
        failures.push(`${tag}: the windows are ${win.w}x${win.h}, not square`);
      const need = async (sel, what) => {
        if ((await page.$(sel)) === null) {
          failures.push(`${tag}: ${what} (${sel} missing)`);
          return false;
        }
        return true;
      };

      // Naming (PLAN 9.47): the button spins the hue ring, with only the
      // colours you got right on it, to one of them; the crowned line shows
      // when it lands on a crowned colour. Name opens Reddit's own form,
      // which never answers outside Reddit, so the check stops there.
      await page.click('.act-name');
      await wait(400);
      if (await need('.naming .spin .ring', 'naming did not open the spin')) {
        await check('spin', true);
        await page.waitForSelector('.spin-go:not([disabled])', { timeout: 5_000 });
        await check('spin-landed', true);
        const ring = await page.$eval('.spin .ring', (el) => {
          const r = el.getBoundingClientRect();
          return { w: r.width, h: r.height };
        });
        if (Math.abs(ring.w - ring.h) > 1 || ring.w < 100)
          failures.push(`${tag}: the spin ring is ${ring.w}x${ring.h}`);
        const dots = await page.$$eval('.spin .dots > *', (els) => els.length);
        if (dots !== lit) failures.push(`${tag}: ${dots} dots on the spin, ${lit} right`);
        if ((await page.$('.spin-crown[data-on="1"]')) === null)
          failures.push(`${tag}: the landed colour shows no current name`);
        const crowned = (await page.$('.spin-crown .act-crown')) !== null;
        if (crowned !== (scheme === 'light'))
          failures.push(`${tag}: crown icon ${crowned ? 'shown' : 'missing'} on the current name`);
      }
      await page.click('.naming .hd-btn');
      await wait(300);
      if ((await page.$('.sticker')) === null)
        failures.push(`${tag}: closing naming did not bring the card back`);

      // The Colour Atlas, from the header menu.
      await page.click('[data-menu-button]');
      await wait(200);
      await page.click('.menu-item:has-text("Colour Atlas")');
      await wait(500);
      if (await need('.atlas-row', 'the Atlas has no rows')) await check('atlas', true);
      await page.click('[aria-label="Close the Colour Atlas"]');
      await wait(300);

      // The Namers tab on the leaderboard.
      await page.click('.standing');
      await wait(400);
      await page.click('.lb-tab:has-text("Namers")');
      await wait(500);
      if (await need('.lb-row', 'the Namers tab has no rows')) await check('namers', true);
      await page.click('[aria-label="Close leaderboard"]');
      await wait(300);

      for (const e of errors) failures.push(`${tag}: page error ${e}`);
      await ctx.close();
    }
  }
}
await browser.close();
if (failures.length > 0) {
  console.log(failures.join('\n'));
  console.log(`\n${failures.length} problem(s)`);
  process.exit(1);
}
console.log(`All runs clean. Screenshots in ${OUT}/`);
