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
      // Light reduced-motion runs are on an old, closed plate (§9.72).
      const late = scheme === 'light' && motion === 'reduce';
      await fetch(
        `${BASE}/harness/reset?date=${DATE}&crown=${scheme === 'light' ? 1 : 0}&prologue=${warm ? 1 : 0}&flair=${flair ? 1 : 0}&late=${late ? 1 : 0}`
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
        // A closed plate says so before Play, and only then (§9.72).
        if (late !== ((await page.$('.played-past')) !== null))
          failures.push(`${tag} start: the closed-plate line is ${late ? 'missing' : 'shown on an open plate'}`);
        // Free play from the start screen: rounds keep coming, nothing is
        // scored, and closing it brings the start screen back (§9.72).
        if (motion === 'no-preference') {
          await page.click('.how:has-text("Free play")');
          for (let f = 1; f <= 3; f++) {
            await page.waitForSelector('.chip:not([disabled])', { timeout: 15_000 });
            if (f === 2) await check('free', true);
            const chips = await page.$$('.chip');
            await chips[f % chips.length].click();
            await wait(2600);
          }
          const tally = await page.$eval('.warm-n', (el) => el.textContent ?? '');
          if (!/of 3 right/.test(tally)) failures.push(`${tag} free: tally reads "${tally}" after 3 rounds`);
          await page.click('[aria-label="Close free play"]');
          await page.waitForSelector('.play', { timeout: 5_000 });
        }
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
          // The pips never run over the plate number or the score (§9.82).
          if (round === 1) {
            const over = await page.evaluate(() => {
              const box = (s) => document.querySelector(s)?.getBoundingClientRect();
              const [plate, score, a, b] = [box('.hd-plate'), box('.score'), box('.pip:first-child'), box('.pip:last-child')];
              if (!score || !a || !b) return 'header parts missing';
              const hit = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
              const row = { left: a.left, right: b.right, top: a.top, bottom: a.bottom };
              return plate && hit(row, plate) ? 'the pips cover the plate number' : hit(row, score) ? 'the pips cover the score' : null;
            });
            if (over !== null) failures.push(`${tag} r1: ${over}`);
            // The plate and sound show wherever they fit: full screen, and
            // inline on desktop; inline on a phone they give way (§9.84,
            // §9.85). From 360 px the inline header is one row.
            const hd = await page.$eval('.hd', (el) => {
              const shown = (s) => {
                const e = el.querySelector(s);
                return e !== null && e.getBoundingClientRect().width > 0;
              };
              return { plate: shown('.hd-plate'), sound: shown('.hd-sound'), strip: el.hasAttribute('data-strip') };
            });
            const roomy = size.page === 'expanded.html' || size.w >= 600;
            if (roomy && !(hd.plate && hd.sound))
              failures.push(`${tag} r1: the header hides the ${hd.plate ? 'sound button' : 'plate number'}`);
            if (!roomy && (hd.plate || hd.sound))
              failures.push(`${tag} r1: the phone inline header shows the ${hd.plate ? 'plate number' : 'sound button'}`);
            if (size.page === 'inline.html' && size.w >= 360 && hd.strip) failures.push(`${tag} r1: the header takes two rows`);
          }
          // A player-named goal says who named it under the label (§9.71).
          const named = init.plate.rounds[round - 1];
          if (named?.kind === 'match' && named.goalBy !== undefined && (await page.$('.stage-namer')) === null)
            failures.push(`${tag} r${round}: no "named by" under the label`);
          // Every harmony round draws its shape and the empty corner, the
          // Sunday boss too (§9.69, §9.70).
          if (init.plate.rounds[round - 1]?.kind === 'harmony' && (await page.$('.ring .socket')) === null)
            failures.push(`${tag} r${round}: no empty corner on the wheel`);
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
          const missed = (await page.$('.chip.is-wrong')) !== null;
          // The first-miss caption, if this miss has one (no card since 16 Nov).
          await wait(900);
          // After a miss the right chip is called out (§9.71).
          if (missed && (await page.$('.chips.has-answer .chip.is-answer')) === null)
            failures.push(`${tag} r${round}: a miss did not call out the right chip`);
          if ((await page.$('.caption, .stage-label.is-rule')) !== null)
            await check(`r${round}-caption`, round <= 6);
          if ((await page.$('.tip')) !== null)
            failures.push(`${tag} r${round}: a tip card showed during the run`);
        }
        await wait(2500);
        await check('result', true);
        // A closed plate's run says so once, in the Leaderboard row (§9.73).
        const standing = await page.$eval('.standing-t', (el) => el.textContent ?? '').catch(() => '');
        if (late !== /Late, not ranked/.test(standing))
          failures.push(`${tag} result: the Leaderboard row reads "${standing}" on ${late ? 'a closed' : 'an open'} plate`);
        if ((await page.$('.tray-result .act-free')) === null) failures.push(`${tag} result: no Free play button`);
        // Tray buttons: every label shows in full (§9.31, §9.73).
        const clipped = await page.$$eval('.tray-result .act', (els) =>
          els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent ?? '')
        );
        for (const c of clipped) failures.push(`${tag} result: "${c}" is cut off in its button`);
        // The tray stays inside the post (three rows at 512 px).
        const trayCut = await page.$eval('.tray-result', (el) => el.scrollHeight > el.clientHeight + 1);
        if (trayCut) failures.push(`${tag} result: the tray's buttons run past it`);
        // Beside a wide card the Leaderboard and Comment your score share a
        // row: their centres line up (§9.78).
        if (size.w >= 600) {
          const mid = (sel) =>
            page.$eval(sel, (el) => {
              const r = el.getBoundingClientRect();
              return r.top + r.height / 2;
            });
          const [a, b] = [await mid('.stage-result .standing'), await mid('.tray-result .act-row')];
          if (Math.abs(a - b) > 1)
            failures.push(`${tag} result: Leaderboard (${a.toFixed(1)}) and Comment your score (${b.toFixed(1)}) are not level`);
        }
        // Nothing on the card runs past its edge (a long Leaderboard pill was
        // cut off on desktop, 28 Nov), nor past its top or bottom ("Next
        // plate in" went under the three-row tray at 288×512, §9.74).
        const cut = await page.$$eval('.stage-result > *', (els) => {
          const card = els[0]?.parentElement?.getBoundingClientRect();
          if (card === undefined) return [];
          return els
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return (
                r.width > 0 &&
                (r.left < card.left - 1 ||
                  r.right > card.right + 1 ||
                  r.top < card.top - 1 ||
                  r.bottom > card.bottom + 1)
              );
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

        // Named colours, from the header menu: in the card's place, the
        // tray still beside it, like the leaderboard (§9.72).
        await page.click('[data-menu-button]');
        await wait(200);
        await page.click('.menu-item:has-text("Named colours")');
        await wait(500);
        if (await need('.atlas-row', 'Named colours has no rows')) await check('atlas', true);
        if ((await page.$('.atlas-panel')) === null || (await page.$('.tray-result')) === null)
          failures.push(`${tag}: Named colours did not open in the card's place`);
        await page.click('[aria-label="Close named colours"]');
        await wait(300);

        // The week view left the menu; Sound is always in it (§9.83).
        await page.click('[data-menu-button]');
        await wait(200);
        if ((await page.$('.menu-item:has-text("This week")')) !== null)
          failures.push(`${tag}: "This week" is still in the menu`);
        if ((await page.$('.menu-item:has-text("Sound")')) === null)
          failures.push(`${tag}: no Sound in the menu`);
        await page.keyboard.press('Escape');
        await wait(200);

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
        // a tray button beside Name a colour (§9.73), the vote in the card's
        // place; then the vote post on its own, open, voted, locked.
        if (await need('.tray-result .act-vote', 'the result tray has no vote button')) {
          if ((await page.$('.countdown')) === null)
            failures.push(`${tag}: no "Next plate in" on the card`);
          await page.click('.tray-result .act-vote');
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
