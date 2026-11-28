// Layout check (PLAN §5 rules) against the harness: `npm run build`, then
// `npm run harness` in one shell and `npm run layout:check` in another.
// For every size, theme and motion setting it plays a whole plate and checks,
// at the start screen, each round, each feedback beat and the result card:
// no page scroll, text at least 14 px, button labels on one line. Then
// the naming spin (spinning, landed, a circle, only colours you got right),
// the Swatch Book and the Namers tab (M8b).
// Screenshots go to $TMPDIR/culori-layout/ (LAYOUT_OUT to change). Exit code 1 on any failure.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  // Desktop feed width: the card and the tray side by side, each about
  // 350 px (the Leaderboard pill was cut off here, 28 Nov).
  { w: 700, h: 512, page: 'inline.html' },
];
// A Sunday with an S4 boss: four chips and the hardest scaffolds. With
// mixed shapes (§9.58) Sun 29 Nov is a square day at S3; 6 Dec is triangle.
const DATE = process.env.DATE ?? '2026-12-06';
// Outside the project: `devvit playtest` watches all of dist/ (and the
// root), so screenshots there set off a new playtest upload apiece.
const OUT = process.env.LAYOUT_OUT ?? join(tmpdir(), 'culori-layout');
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
    const rgba = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (m === null) return null;
      const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r, g, b, a };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const over = (top, under) => ({
      r: top.r * top.a + under.r * (1 - top.a),
      g: top.g * top.a + under.g * (1 - top.a),
      b: top.b * top.a + under.b * (1 - top.a),
      a: 1,
    });
    // Elements mid-animation (an entry fade) are measured when they settle.
    const moving = new Set(document.getAnimations().map((a) => a.effect?.target).filter(Boolean));
    const contrastOf = (el) => {
      for (let n = el; n !== null; n = n.parentElement) if (moving.has(n)) return null;
      // A selected tab's text sits on a sliding thumb, a sibling, not a background.
      if (el.closest('[aria-selected="true"]') !== null && el.closest('.lb-tabs') !== null) return null;
      const cs = getComputedStyle(el);
      let fg = rgba(cs.color);
      if (fg === null) return null;
      // Faded text: the element's and its ancestors' opacity.
      let alpha = fg.a;
      for (let n = el; n !== null; n = n.parentElement) alpha *= Number(getComputedStyle(n).opacity);
      // Hidden by a faded-out ancestor: not on screen.
      if (alpha < 0.05) return null;
      let bg = null;
      for (let n = el; n !== null; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.backgroundImage !== 'none') return null;
        const c = rgba(s.backgroundColor);
        if (c !== null && c.a > 0) {
          bg = bg === null ? c : over(bg, c);
          if (bg.a >= 1 || c.a >= 1) break;
        }
      }
      const base = rgba(getComputedStyle(document.body).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
      bg = bg === null ? base : bg.a < 1 ? over(bg, base) : bg;
      fg = over({ ...fg, a: alpha }, bg);
      const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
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
      // Text contrast at least 4.5:1 (M11), against the first solid
      // background behind it. Disabled controls are exempt (WCAG 1.4.3).
      if (el.closest('button:disabled, [aria-hidden="true"]') !== null) continue;
      const ratio = contrastOf(el);
      if (ratio !== null && ratio < 4.5)
        out.push(`contrast ${ratio.toFixed(2)}: "${el.textContent.trim().slice(0, 30)}"`);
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
      // Reduced-motion runs start as first-timers: the prologue plays first (§9.55).
      const warm = motion === 'reduce';
      // Dark runs have a flair earned and not yet asked (M10).
      const flair = scheme === 'dark';
      await fetch(
        `${BASE}/harness/reset?date=${DATE}&crown=${scheme === 'light' ? 1 : 0}&prologue=${warm ? 1 : 0}&flair=${flair ? 1 : 0}`
      );
      const ctx = await browser.newContext({
        viewport: { width: size.w, height: size.h },
        colorScheme: scheme,
        reducedMotion: motion,
      });
      const page = await ctx.newPage();
      // A crash ends only this run, named, with a screenshot of where.
      try {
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
        if (warm) {
          // Three warm-up rounds, unscored, then the run.
          for (let w = 1; w <= 3; w++) {
            await page.waitForSelector('.hd-warm', { timeout: 10_000 });
            await page.waitForSelector('.chip:not([disabled])', { timeout: 15_000 });
            await check(`warm${w}`, true);
            const chips = await page.$$('.chip');
            await chips[w % chips.length].click();
            await wait(w === 3 ? 2600 : 1800);
          }
          if ((await page.$('.hd-warm')) !== null)
            failures.push(`${tag}: the prologue did not hand over to the run`);
        }
        const init = await (await fetch(`${BASE}/api/init`)).json();
        const rounds = init.plate.rounds.length;
        for (let round = 1; round <= rounds; round++) {
          await page.waitForSelector('.chip:not([disabled])', {
            timeout: 15_000,
          });
          await check(`r${round}`, round === 1 || round === 5);
          // S4, the Sunday boss (§9.53): the swatch row, no wheel, until the pick.
          if (init.plate.rounds[round - 1]?.scaffold === 4) {
            const row = await page.$('.swatch-row .swatch-cell.is-slot');
            const away = await page.$('.ring-box.is-away');
            if (row === null || away === null)
              failures.push(`${tag} r${round}: S4 shows the wheel, not the swatch row`);
            else await check(`r${round}-s4`, true);
          }
          const chips = await page.$$('.chip');
          // Varying taps; the order is shuffled, so some are right, some wrong.
          // Round 2 is played on the keyboard (M11): the digit picks that chip.
          if (round === 2) {
            await page.keyboard.press(String((round % chips.length) + 1));
            await wait(50);
            if ((await page.$('.chip.is-picked')) === null)
              failures.push(`${tag} r2: the ${(round % chips.length) + 1} key did not pick a chip`);
          } else await chips[round % chips.length].click();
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
        // Nothing on the card runs past its edge (a long Leaderboard pill was
        // cut off on desktop, 28 Nov).
        const cut = await page.$$eval('.stage-result > *', (els) => {
          const card = els[0]?.parentElement?.getBoundingClientRect();
          if (card === undefined) return [];
          return els
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && (r.left < card.left - 1 || r.right > card.right + 1);
            })
            .map((el) => el.className);
        });
        for (const c of cut) failures.push(`${tag} result: .${c} runs past the card's edge`);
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

        // Flair (M10): the offer line in the finale line's place, the offer
        // in the card's place, Wear it, then Flair On in the menu.
        if (flair) {
          if (await need('.flair-line', 'no flair offer on the result card')) {
            await page.click('.flair-line');
            await wait(400);
            if (await need('.flair .flair-chip', 'the flair offer did not open')) {
              await check('flair', true);
              await page.click('.flair-acts .act-primary');
              await wait(400);
            }
            if ((await page.$('.flair-line')) !== null || (await page.$('.sticker')) === null)
              failures.push(`${tag}: Wear it did not close the offer`);
            await page.click('[data-menu-button]');
            await wait(200);
            if ((await page.$('.menu-item:has-text("Flair") .menu-state:has-text("On")')) === null)
              failures.push(`${tag}: no "Flair On" in the menu after Wear it`);
            await page.keyboard.press('Escape');
            await wait(200);
          }
        } else if ((await page.$('.flair-line')) !== null) {
          failures.push(`${tag}: a flair offer with nothing earned`);
        }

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
          // A colour with no crown and no name yet has no "Now:" line (§9.49).
          const court = await (await fetch(`${BASE}/api/court`)).json();
          const landedOn = court.colours.find((c) => c.hex === court.colour);
          const named = landedOn?.crown != null || landedOn?.pool != null;
          if (named !== ((await page.$('.spin-crown[data-on="1"]')) !== null))
            failures.push(`${tag}: the current name line is ${named ? 'missing' : 'shown with no name'}`);
          const crowned = (await page.$('.spin-crown .act-crown')) !== null;
          if (crowned !== (scheme === 'light'))
            failures.push(`${tag}: crown icon ${crowned ? 'shown' : 'missing'} on the current name`);
        }
        await page.click('.naming .hd-btn');
        await wait(300);
        if ((await page.$('.sticker')) === null)
          failures.push(`${tag}: closing naming did not bring the card back`);

        // The Swatch Book, from the header menu.
        await page.click('[data-menu-button]');
        await wait(200);
        await page.click('.menu-item:has-text("Swatch Book")');
        await wait(500);
        if (await need('.atlas-row', 'the Atlas has no rows')) await check('atlas', true);
        await page.click('[aria-label="Close the Swatch Book"]');
        await wait(300);

        // The week view (§9.54): seven finales; Sunday's is tried, unscored,
        // and the row comes back marked.
        await page.click('[data-menu-button]');
        await wait(200);
        await page.click('.menu-item:has-text("This week")');
        await page.waitForSelector('.week-row', { timeout: 15_000 });
        await wait(400);
        const days = await page.$$eval('.week-row', (els) => els.length);
        if (days !== 7) failures.push(`${tag}: the week view has ${days} days`);
        await check('week', true);
        await page.click('.week-list > li:last-child .week-row');
        await page.waitForSelector('.week-play .chip:not([disabled])', { timeout: 10_000 });
        await check('week-try', true);
        const sundayS4 = (await page.$('.week-play .swatch-row')) !== null;
        await page.click('.week-play .chip');
        await page.waitForSelector('.week-mark', { timeout: 10_000 });
        await check('week-tried', false);
        // On a Sunday plate the week's Sunday is this plate's own finale.
        if (!sundayS4 && init.plate.weekday === 6 && init.plate.rounds.at(-1)?.scaffold === 4)
          failures.push(`${tag}: the week view's Sunday finale is not a swatch row`);
        await page.click('[aria-label="Close the week"]');
        await wait(300);

        // The leaderboard opens in the card's place at every size, so the
        // tray's Name a colour stays in view (§9.51).
        await page.click('.standing');
        await wait(400);
        if (await need('.lb-row', 'the board has no rows')) await check('board', true);
        const nameBtn = await page.$('.act-name');
        const inView =
          nameBtn !== null &&
          (await nameBtn.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return r.height > 0 && r.bottom <= window.innerHeight + 1;
          }));
        if (!inView) failures.push(`${tag}: Name a colour is not in view with the board open`);
        // Hide me holds across tabs: no old copy brings you back (§9.51).
        await page.click('.lb-hide');
        await wait(400);
        await page.click('.lb-tab:has-text("Week")');
        await wait(30);
        const flash = await page.$eval('.lb-hide', (el) => el.textContent);
        await wait(400);
        await page.click('.lb-tab:has-text("Today")');
        await wait(30);
        const back = await page.$eval('.lb-hide', (el) => el.textContent);
        const rows = await page.$$eval('.lb-row .lb-name', (els) => els.map((e) => e.textContent));
        if (flash !== 'Show me' || back !== 'Show me')
          failures.push(`${tag}: Hide me flipped back across tabs (${flash}, ${back})`);
        if (rows.includes('u/harness')) failures.push(`${tag}: hidden player still listed after a tab switch`);
        await page.click('.lb-hide');
        await wait(400);
        // Name a colour from the tray swaps the board for naming.
        if (inView) {
          await page.click('.act-name');
          await wait(400);
          if ((await page.$('.lb')) !== null || (await page.$('.naming')) === null)
            failures.push(`${tag}: Name a colour did not swap the board for naming`);
          await page.click('.naming .hd-btn');
          await wait(300);
          await page.click('.standing');
          await wait(400);
        }

        // The Namers tab on the leaderboard.
        await page.click('.lb-tab:has-text("Namers")');
        await wait(500);
        if (await need('.lb-row', 'the Namers tab has no rows')) await check('namers', true);
        await page.click('[aria-label="Close leaderboard"]');
        await wait(300);

        // The colour vote (§9.62). On the result card, Thursday to Sunday:
        // the line, the countdown in the Leaderboard row, the vote in the
        // card's place; then the vote post on its own, open, voted, locked.
        if (await need('.vote-line', 'the result card has no vote line')) {
          const pill = await page.$eval('.standing-t', (el) => el.textContent ?? '');
          if (!/next in|next plate is up/.test(pill))
            failures.push(`${tag}: the countdown is not in the Leaderboard row ("${pill}")`);
          if ((await page.$('.countdown')) !== null)
            failures.push(`${tag}: "Next plate in" still shows beside the vote line`);
          await page.click('.vote-line');
          await page.waitForSelector('.vote .vote-opt', { timeout: 5_000 });
          await wait(400);
          await check('vote-card', true);
          await page.click('.vote-list > li:nth-child(3) .vote-opt');
          await page.waitForSelector('.vote-opt[data-mine="1"]', { timeout: 5_000 });
          await wait(400);
          const pcts = await page.$$eval('.vote-pct', (els) => els.length);
          if (pcts !== 5) failures.push(`${tag}: ${pcts} shares after voting, not 5`);
          await check('vote-card-voted', true);
          await page.click('[aria-label="Close the vote"]');
          await wait(300);
          if ((await page.$('.sticker')) === null)
            failures.push(`${tag}: closing the vote did not bring the card back`);
        }
        // The menu item is there Thursday to Sunday.
        await page.click('[data-menu-button]');
        await wait(200);
        if ((await page.$('.menu-item:has-text("Next week\'s colours")')) === null)
          failures.push(`${tag}: no "Next week's colours" in the menu`);
        await page.keyboard.press('Escape');
        await wait(200);

        await fetch(`${BASE}/harness/vote?status=open&mine=0`);
        await page.goto(`${BASE}/vote.html`);
        await page.waitForSelector('.vote .vote-opt', { timeout: 10_000 });
        await wait(300);
        await check('vote-post-open', true);
        if ((await page.$('.vote-pct')) !== null)
          failures.push(`${tag}: the vote post shows shares before you vote`);
        await page.click('.vote-list > li:nth-child(2) .vote-opt');
        await page.waitForSelector('.vote-opt[data-mine="1"]', { timeout: 5_000 });
        await wait(400);
        await check('vote-post-voted', true);
        await fetch(`${BASE}/harness/vote?status=locked`);
        await page.reload();
        await page.waitForSelector('.vote-won', { timeout: 10_000 });
        await wait(300);
        const dayRows = await page.$$eval('.vote-days li', (els) => els.length);
        if (dayRows !== 5) failures.push(`${tag}: the locked vote lists ${dayRows} rows, not 5`);
        await check('vote-post-locked', true);

        for (const e of errors) failures.push(`${tag}: page error ${e}`);
      } catch (e) {
        failures.push(`${tag}: crashed: ${String(e).split('\n')[0]}`);
        await page.screenshot({ path: `${OUT}/${tag}-crash.png` }).catch(() => {});
      }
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
