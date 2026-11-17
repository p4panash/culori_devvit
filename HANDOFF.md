# Handoff for the next CLI session (16 Nov 2026)

## Where things stand

- `main` has PR #8 (the 16 Nov remote session), #9 (this handoff) and every Dependabot bump (#1–#6). CI was green after the #8 merge; I didn't watch it after the later merges, but type-check, lint, tests and build pass locally on today's `main`.
- **No open PRs.** #7 (TypeScript 7) was closed as superseded by the side-by-side setup.
- **Tests: 277.** `npm run type-check`, `npm run lint`, `npm test` and `npm run build` are all green.
- **Read first:**
  - `REMOTE_REPORT.md`: what was done, with before/after numbers.
  - `REVIEW.md`: open bugs.
  - `ANIMATIONS.md`: motion inventory and port ranking.
  - `PLAN.md` §9.36–§9.40: feedback, decisions, the new feedback below.

## Set up locally

```sh
git checkout main && git pull
npm install            # package.json changed: overrides, TS 7 side by side, @devvit/test pinned
npm run type-check && npm run lint && npm test && npm run build
npx devvit --version   # should print @devvit/cli/0.15.3
```

Then once, on r/Culori_dev:

1. Run `npm run dev`. It registers the new menu item **Regenerate unposted plates** and its form `regenerateConfirm`.
2. Run that menu item, so the queued plates use generator v2.
3. Play Monday to Sunday.
4. Run it on r/Culori before Plate № 1 (Mon 23 Nov). **No later than Sat 21 Nov.**

**Things that changed under you:**
- **TypeScript:** `type-check` calls TS 7 explicitly (`node node_modules/@typescript/native/bin/tsc --build`), and `typescript` is TS 6 (`@typescript/typescript6`) for typescript-eslint. Don't "fix" this back.
- **Round times:** the server floors reported round times at gap − 3 s. A round left in a background tab now loses its bonus.
- **Plate store:** `plate:started` (a hash) is written by `startRun`.

## Tools for UI work

```sh
npm run build
npm run harness          # fake server with a real plate on :5199 (scripts/harness/server.ts)
npm run layout:check     # in a 2nd shell: full plate at 5 sizes × light/dark × motion/reduced
npm run panel:check      # REVIEW C1 regression: panel during feedback
npm run match:stats      # match-round numbers per slot (default week 7–13 Dec)
npm run plates:preview   # contact sheet, dist/plates-preview.html
```

The checks need Playwright. Locally, run `npm i -g playwright && npx playwright install chromium`, since it isn't a project dependency. `ONLY=390x512` runs one size. Screenshots go to `$TMPDIR/culori-layout/` (set `LAYOUT_OUT` to change it), outside the project: `devvit playtest` watches all of `dist/` and the root, so files written there start a new playtest upload each. Every UI change should pass `layout:check` before it's committed.

## What to do next, in order

### 1. New feedback (16 Nov): players skip the colour names and the tutorials

**Done (16 Nov, CLI): A, the captions of B, and C within the journey map's tap-only rule. See `PLAN.md` §9.41.** Left: the guided prologue (M8). What follows is the original brief.

Testers mostly didn't read the colour names, and skipped the tips. Here is why, from the code:

- **Names:** the name is a small tag in the goal's corner (`.goal-name`, `MatchStage.tsx:109`), shown during the round. That's exactly when the player is judging colour, so it's noise they learn to ignore. Nothing after the round brings it back.
- **Tips:** the first-miss tip is a text card with a "Got it" button (`TipCard.tsx`, copy in `ui/copy.ts` `TIPS`). It interrupts at the moment the player wants to move on, and "How to play" on the start screen is optional. Text cards are what people dismiss without reading.

Proposals, to discuss before building (**owner's call**):

**A. Names where attention is**
- Remove the name from the goal during the round.
- On a correct answer, the name rises with the points as part of the feedback beat: "Sage Mist +130".
- On a miss, the reveal names both: "Sage Mist · yours: Moss".
- The result card lists the colours you got right, by name, as a small swatch row ("Today's colours"), each tappable to "Name this colour". (Built 16 Nov, removed 17 Nov: naming is the spin over the colours you got right, PLAN §9.47.)

**B. Show, don't tell**
- Replace tip cards with captions under the reveal (no button, no clock stop), e.g. a "lighter ↑ / duller" label on the "yours" half. `describeMiss` already produces this.
- Keep the full card only in "How to play".
- The prologue (M8, Fri–Sun for new players) becomes a guided first round with an animated hand or pulse, rather than text.

**C. Measure it**
- Journeys already send `how_open`. Add `tip_shown` / `tip_closed` with time on screen, and `name_seen` (the name tag visible ≥ 600 ms).
- Read them in the calibration logs after a week.

Recommendation: A and the caption half of B in one session, behind the layout check. They also add a little feedback time that players enjoy.

### 1b. Name Court (decided 17 Nov)

**Built 17 Nov (CLI), not pushed: see `PLAN.md` §9.43**, including the play-test list. Duels are open to everyone who finished (Devvit rules), not only to players who posted. Restart `npm run dev` after pulling: no new menu items or forms, but the server routes changed.

Naming is redesigned as Name Court: spin, a hand of word cards, duels with an instant agreement percentage, Colour Atlas, Namers tab. New milestone **M8b** (28–30 Nov); M8 trimmed to Fan, S3/S4, prologue and week view; M9 moved to 1–2 Dec. Design, data model and schedule in `PLAN.md` §9.42.

### 2. Richer animations (16 Nov: "could be more enhanced")

Built so far: a pulse plus a colour ring on a right chip, and a shake on a wrong one (`game.css`, `.chip.is-right` / `.is-wrong`). Next, from `ANIMATIONS.md`, each with a reduced-motion version and checked with `layout:check`:

1. **Burst**: 8–12 dots in the goal's colour from the target on a right answer (Chromatic Valley's `Feedback` particles: 450–500 ms, ease-out cubic, 15 ms stagger). This fits the 700 ms hold. The fx layer (`fx` ref in `App.tsx`) already hosts the fly and the points.
2. **Multiplier pulse**: on every correct answer the header's ×1.3 scales 1 → 1.18 → 1; at ×1.5 and ×2.0 a one-off ring and a colour flash. This stands in for `StreakCelebration`.
3. **Staggered chip entrance** with overshoot (40–60 ms stagger inside the 420 ms entry).
4. **Miss reveal**: the right chip keeps a slow pulsing ring until the next round; it ties into proposal 1A.
5. **Result card**: confetti once, on 12/12 or a boss win only.
6. **Haptics**: `navigator.vibrate` (Android only) on right/wrong, behind the menu's sound/feedback toggle.

Consider raising `TIMING.match.right` from 700 to about 900 ms if the burst feels cut off. That adds about 2.4 s a run, in time players enjoy rather than wait through. Runs are still under a minute (§9.36).

### 3. Open bugs from `REVIEW.md` (server first)

- **S2:** `finishRun` isn't re-entrant after `doneAt`. Gate the side effects on a `counted` flag written last, and move `cacheAvatar` last.
- **S5:** double share comments. Reserve with `hSetNX(shared, userId, 'pending')` before posting.
- **S6:** locks via `incrBy` + `expire`. Use `set(lock, '1', { nx: true, expiration })`.
- **C2:** a failed pending replay erases the pick (`useGame.ts` ~206–216).
- **C3–C5:** the clock bank runs while paused; a rebuild drops `paused`; duplicate replies aren't reconciled.

### 4. Still the owner's calls

- More rounds (15–16).
- Observer refit: it matters more now, since the simulated player doesn't see same-family difficulty.
- "Free rounds" (§9.36).

### 5. Then M8 (Fan by the 1 Dec rollover), per `PLAN.md` §6

## Rules that still apply

- `AGENTS.md`: type aliases, named exports, no casts, `navigateTo`, register every menu/form/trigger in `devvit.json`.
- Text the app posts to Reddit never uses the em dash.
- Every `@devvit/*` package and `devvit` stays at exactly 0.15.3. No `npm audit fix --force`: `devvit@1.0.0` is a 2022 placeholder, not Devvit 1.0.
- Every new server path gets a test. Server tests use `src/server/core/fakeComments.ts` for comments.
