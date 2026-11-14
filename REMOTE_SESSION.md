# Remote session brief (Mon 16 Nov 2026)

The owner is driving all day and can't answer questions. This is a cloud session started from a phone against `github.com/p4panash/culori_devvit`. Work through the tasks below in order and stop when they are done or the session runs out. Nothing here needs Reddit, `devvit login` or the owner.

## Prompt to paste

> Read `REMOTE_SESSION.md`, then `AGENTS.md` and `PLAN.md` (§6, §9.34 to §9.36). Do the tasks in `REMOTE_SESSION.md` in order, on the branch it names, following its rules. Don't ask me anything: where a task says "your call", write the options down for me instead of picking. Finish with `REMOTE_REPORT.md` on the branch and push the branch.

## Rules

- **Branch:** work on `remote/16-nov`, created from `main`. Push that branch as often as you like, since pushing it is how the owner sees your work from the phone. **Never push to `main`, never merge, never close or merge a pull request** (the Dependabot ones included).
- **No Reddit.** Don't run `devvit` commands (`npm run dev`, `deploy` and `launch` included), post, comment or touch r/Culori or r/Culori_dev.
- **Code style is per `AGENTS.md`:** type aliases, named exports, no type casts, no `@devvit/public-api`, no inline script tags, `navigateTo` instead of `window.location`. Register every menu, form and trigger endpoint in `devvit.json`.
- **Text the app posts to Reddit never uses the em dash.**
- **Checks:** `npm run type-check`, `npm run lint`, `npm test` and `npm run build` stay green after every commit, and every new server path gets a test. `@devvit/test` 0.15.3 has no comments API; server tests use the fake port in `src/server/core/fakeComments.ts`.
- **Layout, if you touch the UI:** no scroll at 288×512, 390×512, 880×512, 320×568 and 390×844; text at least 14 px; a reduced-motion path; button labels never wrap. If you can't check the layout in a headless browser, don't ship the UI change. Write it up instead.
- **Dependencies:** keep every `@devvit/*` package and `devvit` at exactly 0.15.3, all the same version. Don't do major bumps.
- **Commits:** short and sequential, one per logical step. Every message ends with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: <this session's URL>
  ```
- **Owner's calls:** anything marked "your call" in `PLAN.md` §9.36, or anything you find that needs a decision, goes in the report as options with a recommendation. Don't pick silently.
- **Plan:** if you find the plan wrong, correct it in `PLAN.md` and say so in the report.

## Tasks

### 1. CI (short)

- Check that `main`'s latest CI run is green (`gh run list`, if `gh` works here). Run the four checks locally either way.
- CI runs type-check, lint, tests and build, but nothing checks dependencies. If it's simple, add an `npm audit --audit-level=high` step that **reports without failing** (`continue-on-error: true`), so the owner sees the count on every push. Leave the open Dependabot PRs alone, but list them in the report with a one-line "safe to merge?" for each: #1 and #2 are actions, #3 vite, #4 and #5 hono, #6 prettier, and #7 typescript 6 → 7, which is a major bump, so flag it.

### 2. npm vulnerabilities

`npm audit` shows 14 (2 low, 10 moderate, 2 high) after the 15 Nov `npm audit fix`. All of them are in tooling, not in the shipped client or server bundle:

- **`devvit` CLI:** `isomorphic-git` (high) and `tmp` via `inquirer` → `external-editor` (high).
- **eslint / typescript-eslint:** `minimatch` (moderate).
- **`@devvit/test`:** `ioredis-mock` → `fengari` → `tmp` (already 0.2.7, not flagged).

What to do:
- Try `overrides` in `package.json` where a patched version is a drop-in. For example, `tmp` ≥ 0.2.6 for `external-editor`, and a patched `minimatch` for the eslint tree. Run all four checks plus `npx devvit --version`, so the CLI still starts.
- Don't override `isomorphic-git` if its patched version is a major bump.
- `npm audit` suggests `devvit@1.0.0`. Find out whether Devvit 1.0 exists and what moving to it would change, from npm and the Devvit docs at https://developers.reddit.com/docs/llms.txt. **Report only. Don't upgrade.**
- Record the result in `PLAN.md` as §9.37, "Dependencies (16 Nov)".

### 3. Fable review

Run a correctness review of `src/` with the Fable model: the Agent tool with `model: "fable"`, or `/code-review` if this session offers it.

- Review in three slices, so each fits: (a) `src/shared` (the engine, scoring, calendar, colour); (b) `src/server`; (c) `src/client`.
- Look for real bugs: wrong results, races between the two views or between retries, Redis keys that never expire, idempotency gaps, places where a modified client could cheat the score or the board, and anything that breaks the rules in `AGENTS.md`.
- Write every finding to `REVIEW.md` on the branch: file, line, what goes wrong and how, and confirmed or plausible.
- Fix only **confirmed correctness bugs** that come with a failing test first, one commit each. Leave design questions and style nits in `REVIEW.md`.

### 4. M7b engine work: harder match rounds

This is the main task. Read `PLAN.md` §9.36 first; the M7b row in §6 is the target. The original game is public at https://github.com/p4panash/chromatic-valley (port baseline `5d2801f`). See `generateSimilarColor` in `src/utils/colorUtils.ts` and `generateChoices` in `src/hooks/useGame.ts`.

Before changing anything, record the baseline. Run `npm run plates:preview` and save the numbers for the 7 to 13 Dec week, per slot: ΔE to the nearest distractor, predicted success, and the hue spread of the distractors. A grey goal with blue, pink and green distractors is the problem case.

1. **Same-family distractors** in `src/shared/engine/rounds/match.ts`:
   - Replace the uniform random OKLab direction with directions in a cone around the goal's own lightness axis and chroma axis (radial, at the goal's hue).
   - Allow a bounded hue component: the most on `easy`, close to none on `hardest`.
   - For goals under C 0.03 (greys and near-greys), distractors move in lightness, or along the goal's own faint tint, never in a new hue.
   - Put the cone settings per tier in `config.ts` next to `MATCH_BANDS`.
   - Keep the medoid rule, the separation rules and the solver. The solver still finds the ΔE that hits the slot target; only the directions change.
2. **Weekday ramp on match targets** in `slotSpecs` (`config.ts`): Monday unchanged, then lower each day to Sunday. Start at −2 points a day (Sunday −12), clamped so no slot falls below the hardest band's reach. Check that the validator still passes all 60 generated plates. Pick the numbers by running the generator, and report them; the owner will judge them by playing.
3. **Quick-bonus window** (`SCORING` in `config.ts`): full bonus at 5,000 ms or less, zero at 15,000 ms. Update the scoring tests, any copy that quotes the numbers, and `PLAN.md` §2.6.
4. **`GENERATOR_VERSION` to 2.** Update the golden SHA in `plate.test.ts`, and check that the same date still gives a byte-identical plate.
5. **Moderator menu item "Regenerate unposted plates"** (subreddit, moderator only; registered in `devvit.json`, with a confirm form):
   - Regenerates every stored plate from today on that has **no post yet** with the current generator.
   - Refuses any plate that has a post or any run.
   - Shows a toast with how many it regenerated and how many it skipped.
   - Server tests cover: posted plates skipped, played plates skipped, unposted plates replaced, and a second run changing nothing.
   - **Don't run it anywhere.** The owner runs it on r/Culori_dev and then on r/Culori before Plate № 1 on Mon 23 Nov.
6. **After:** run `plates:preview` again and put the same numbers in the report, before and after, side by side. Add new tests: a grey goal never gets a distractor with C above some small bound; on `hardest`, distractor hues stay within a few degrees of the goal's; the weekday ramp lowers targets monotonically.

Commit each numbered step on its own.

### 5. Animations (write-up; build only if the layout can be checked)

- Inventory Chromatic Valley's motion in `src/components/` (`ColorButton`, `Feedback`, `TargetColor`, `StreakCelebration`, `BackgroundShapes`, `HarmonyPalette`, `Timer`) and its haptics. For each, note what moves, the duration and easing, and when it fires.
- Compare with what Culori does now (`src/client/`, `src/client/styles/`).
- Write `ANIMATIONS.md`: a ranked list of what to port, as CSS, for a 512 px inline view. Give each item a reduced-motion version and an estimate of how much time it adds per round. Players asked for runs over a minute (§9.36), so a feedback beat that players enjoy is a plus.
- Build the top one or two only if you can run the layout check headless at all five sizes. Otherwise stop at the write-up.

## Finish

Write `REMOTE_REPORT.md` on the branch:

- what you did, task by task, with commit hashes;
- the test count, before and after;
- the before/after numbers from task 4;
- the review findings, split into fixed and open;
- the dependency findings, Devvit 1.0 included;
- every call the owner needs to make, each with options and a recommendation;
- anything you skipped, and why.

Push `remote/16-nov`. Don't open a pull request unless the push fails, and never merge.
