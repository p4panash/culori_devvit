# Remote session report, Mon 16 Nov 2026

Branch `remote/16-nov`, from `main` at `4bcfe45`. Pushed. No pull request, no merge, nothing touched on Reddit, no `devvit` commands except `npx devvit --version`.

**Tests: 259 before, 271 after.** Type-check, lint, tests and build are green after every commit.

## Task by task

### 1. CI

- `main`'s latest CI run (#34, `4bcfe45`, "Plan: play-test feedback…") is **green**. All four checks also passed locally.
- `8f30c47`: CI runs `npm audit --audit-level=high` with `continue-on-error: true`, straight after install. It reports and never fails the job.

Dependabot PRs (left alone):

| PR | Bump | Safe to merge? |
|---|---|---|
| #1 | `actions/setup-node` 6.4.0 → 7.1.0 | **Major for the action.** Probably fine (we pin `node-version: 24.18.0`), but read its release notes first. Merge after a green CI on the PR |
| #2 | `actions/checkout` 7.0.0 → 7.0.1 | Yes, patch |
| #3 | `vite` 8.3.7 → 8.3.8 | Yes, patch; re-run build. Note `package-lock.json` changes on this branch too (overrides), so expect a lock conflict: rebase the PR after merging this branch |
| #4 | `@hono/node-server` 2.1.6 → 2.1.8 | Yes, patch |
| #5 | `hono` 4.13.17 → 4.13.18 | Yes, patch |
| #6 | `prettier` 3.9.10 → 3.10.1 | Yes (dev-only; a minor can reformat; run `npm run prettier` and check the diff) |
| #7 | `typescript` 6.0.3 → 7.0.2 | **No, not now. A major bump** `typescript-eslint` 8.72 may not support it yet; the rules say no majors. Close or leave until after launch |

### 2. npm vulnerabilities (`08621f4`, PLAN §9.37)

**14 → 0.** Overrides only; no direct dependency changed:

- `external-editor > tmp` → `^0.2.7`
- `isomorphic-git` → `^1.44.14`: a minor bump within 1.x, so it's allowed
- `minimatch` → `^11.0.8` under `eslint` and `@typescript-eslint/typescript-estree`

All four checks pass, and `npx devvit --version` prints `@devvit/cli/0.15.3`. **Please run `npm run dev` once on your machine** to be sure the CLI still works end to end (isomorphic-git is used by the CLI, and I couldn't exercise it here).

**Devvit 1.0 doesn't exist.** `devvit@1.0.0` on npm is a 202-byte placeholder from Feb 2022: no dependencies, no description. `npm audit` offers it only because 1.0.0 is the highest version number. `latest` is 0.15.3, `@devvit/web@1.0.0` doesn't exist, and the Devvit changelog stops at 0.15.3. **Never run `npm audit fix --force`.** It would install the placeholder.

All `@devvit/*` packages are still 0.15.3 exactly. `@devvit/test` is written `^0.15.3` in `package.json` (installed 0.15.3). Pin it to `0.15.3` for consistency; I left it so the dependency diff stays clean.

### 3. Fable review (`REVIEW.md`)

There were three read-only Fable reviews (shared, server, client) at `08621f4`. All findings, with file, line, how it goes wrong and confirmed/plausible, are in `REVIEW.md`.

**Fixed** (failing test first, one commit each):

- `e7289ed` **S1**: if the round-12 request stored the pick but died before `finishRun`, the retry came back as a duplicate and the run never finished: no board, streak or trophy. The duplicate path now finishes it.
- `b93fe27` **Sh1**: two rounds on one plate could share an answer colour (harmony sockets weren't de-duplicated). The validator now rejects such a plate and the generator takes the next attempt.

**Open, most important first:**

- **S2**: `finishRun` isn't re-entrant after `doneAt` is claimed (confirmed by test). The next fix to do, with S1.
- **C1**: opening a panel during feedback freezes the run until reload (confirmed by trace). This is a UI fix, so it needs the layout harness.
- **S5**: two share comments from a double share (confirmed).
- **S6**: locks without TTL can stick forever (confirmed by trace).
- **S4**: picks flushed after offline mis-clamped (confirmed).
- **C2**: a failed pending replay erases the pick.
- **S7**: an orphaned name comment.
- Several plausible client races (C3–C10).

Design questions (S3/Sh2/Sh3 under-reported times, S10 rehearsal plates in totals, the end-chip answer bias, the boss tie with round 11) are in "Your calls" below or in `REVIEW.md`.

### 4. M7b engine work

| Step | Commit | Notes |
|---|---|---|
| 1 Same-family distractors | `b6d1ad3` (+ `6d77629`) | Directions are drawn in the goal's frame: L, radial chroma at the goal's hue, and a tangential hue part weighted per tier. `MATCH_CONES` in `config.ts`: hue weight .5/.3/.15/.04, max hue offset 40/25/12/5°. Greys (C < 0.03, `GREY_GOAL`) move in lightness, or along their own tint only, and stay under C 0.05. Medoid, separation and solver are unchanged. **This commit also bumped `GENERATOR_VERSION` to 2 and the golden SHA** (step 4), because the golden test has to pass on every commit. It also swept in prettier reformatting of 13 unrelated files. `6d77629` restores them (a force-push to tidy it was refused). Adds `npm run match:stats` |
| 2 Weekday ramp | `b987cd0` | −2 points a day from Monday (Sunday −12), floor 66%. **The plan was missing a piece:** the tier bands, not the targets, cap difficulty (easy at its band's floor ΔE 0.08 still predicts 98%), so lowering targets alone did nothing. Ramped slots may now go down to the hardest band's 0.03 (`matchBand`). Monday is byte-identical. All 60 test plates validate. I also tried −3/day: it validates too (Sunday easy 77%, medium 70%) |
| 3 Quick bonus 5 s / 15 s | `1f49a47` | `SCORING`, scoring tests, two server/reducer tests, the comment in `scoring.ts`, PLAN §2.6. The max stays 3,075. No client copy quoted the numbers ("Quick answers score more.") |
| 4 `GENERATOR_VERSION` 2 | in `b6d1ad3` | Golden SHA `68033142…`; the determinism test (same date gives a byte-identical plate) passes |
| 5 Regenerate unposted plates | `92228c6` | Subreddit menu item, moderator only, with a confirm form (`regenerateConfirm`; tick box). Both are registered in `devvit.json`. It looks from today's plate date 28 days ahead. It skips plates with a post or any run (new `plate:started` marker written by `startRun`, plus board/stats for older runs). It rewrites the rest only if the JSON differs. Toast: "Regenerated N plates, skipped M (x posted, y played), z already current." Tests: posted skipped, played skipped (new marker and legacy board entry), unposted replaced, second run changes nothing, past plates untouched, unticked form does nothing. **Not run anywhere** |
| 6 After numbers and tests | `match.test.ts` | Grey goal → no distractor above C 0.05; hardest → hue within 5°; ramp monotonic Monday→Sunday and floored. See below |

**Before and after**, week of 7–13 Dec (`npm run match:stats`, means over the 7 plates).

Per slot:

| Slot (tier) | ΔE before | ΔE after | Target before | Target after | Predicted before | Predicted after | Hue spread before | Hue spread after |
|---|---|---|---|---|---|---|---|---|
| r01 easy | 0.082 | 0.058 | 95.0% | 89.0% | 98.2% | 88.8% | 78.9° | 23.0° |
| r02 easy | 0.082 | 0.058 | 95.0% | 89.0% | 98.4% | 88.6% | 101.6° | 16.5° |
| r03 medium | 0.054 | 0.046 | 88.0% | 82.0% | 88.4% | 81.9% | 48.3° | 14.5° |
| r04 medium | 0.054 | 0.047 | 88.0% | 82.0% | 88.8% | 81.7% | 82.9° | 17.4° |
| r07 hard | 0.043 | 0.038 | 77.5% | 71.6% | 78.2% | 71.8% | 38.6° | 7.6° |
| r08 hard | 0.043 | 0.038 | 77.5% | 71.6% | 78.4% | 71.7% | 55.4° | 7.3° |
| r10 hardest | 0.036 | 0.034 | 67.5% | 66.2% | 69.3% | 67.0% | 50.3° | 2.3° |

ΔE is to the nearest distractor. Hue spread is the largest offset of any distractor from the goal, for non-grey goals only.

Per weekday (match rounds):

| Day | ΔE before | ΔE after | Predicted before | Predicted after |
|---|---|---|---|---|
| Mon | 0.056 | 0.056 | 86.0% | 86.0% |
| Tue | 0.057 | 0.048 | 86.0% | 80.9% |
| Wed | 0.056 | 0.046 | 85.1% | 80.1% |
| Thu | 0.056 | 0.044 | 85.0% | 77.7% |
| Fri | 0.056 | 0.043 | 85.7% | 77.8% |
| Sat | 0.057 | 0.042 | 86.3% | 76.1% |
| Sun | 0.057 | 0.040 | 85.6% | 73.0% |

**Grey goals, the problem case.** Before, three grey goals in the week had distractors up to C 0.060, 0.078 and 0.077: visibly blue, pink and green. After, the one grey goal (`#A8B4BD`, C 0.019) has distractors up to C 0.032, all on its own blue-grey tint.

**Read this before judging by the predictions.** The simulated player's noise is the same in every OKLab direction, so same-family distractors look no harder to it than off-hue ones at the same ΔE. The "predicted" column moves only because of the ramp. Real players should find the new rounds noticeably harder than predicted, especially early in the week. Simulated run time isn't modelled anywhere, so I can't report it; the calibration report on r/Culori_dev will give real times.

### 5. Animations (`66d4754`, `ANIMATIONS.md`)

`ANIMATIONS.md` has the inventory of every Chromatic Valley animation and its haptics (what moves, durations and springs, when), a comparison with Culori's current motion, and a ranked port list. Each item has a CSS sketch, a reduced-motion version and the time it adds.

The top two are a **correct beat** (pulse, ring, small colour burst) and a **miss beat** (shake, then a pulsing reveal ring). Both fit inside the existing 700 / 1,400 ms holds.

**Not built.** The run screens need the Devvit server (`/api/init`), and the only way to get one here is `npm run dev`, which the rules forbid. So the five-size layout check can't cover the screens these changes touch. A small Vite harness with a stubbed API would unblock it; it's described in the file.

## Your calls

1. **Ramp size.** Options: (a) −2/day, floor 66% (built); (b) −3/day, floor 66% (validated: Sunday easy 77%); (c) −2/day with a lower floor (60%). This needs the bands' low end at 0.03 or below, and a check that hardest still separates. **Recommendation: (a)**. Play Tue–Sun on r/Culori_dev and go to (b) if Sunday still feels easy.
2. **Cone widths** (`MATCH_CONES`). Hardest allows 5°, easy 40°. Options: keep, or tighten easy to 25° so even Monday's easy rounds stay in family. **Recommendation:** keep, judged by play.
3. **When to regenerate.** Run "Regenerate unposted plates" on r/Culori_dev first (after `npm run dev` registers the new menu item and form). Check a few plates on the contact sheet, then run it on r/Culori before Mon 23 Nov. **Recommendation:** do it no later than Sat 21 Nov, so a bad result can still be fixed.
4. **Under-reported round times** (REVIEW S3/S4/Sh2/Sh3). Options: (a) accept, as §2.6 does, and rely on "Remove from leaderboard"; (b) add a server floor `ms ≥ gap − allowance` (allowance about 2.5 s for feedback and entry), which also fixes the offline flush in one direction; (c) have the client send a monotonic pick timestamp and clamp to the difference. **Recommendation: (b)**, small and server-only. The "Fastest" line is the most exposed.
5. **Rehearsal plates in totals** (S10). Options: exclude plates ≤ 0 from all-time, week, trophies and streaks, or keep. **Recommendation:** exclude. It only matters if you ever post a rehearsal in r/Culori.
6. **More rounds (15–16)** and **observer refit**. These are unchanged and still yours (§9.36). The refit matters more now, since the predictions no longer track same-family difficulty.
7. **Dependabot #1 and #7** (above). Recommendation: merge #1 after reading its notes, and hold #7.
8. **Animations**: build items 1–2 next session, once a layout harness exists, or have me build the harness first. **Recommendation:** harness first, since C1 also needs it.

## Skipped, and why

- **Building animations**: layout can't be checked without the server (above).
- **Open review findings**: not fixed because they're design questions, UI changes that need the layout check, or restructures (S2) better done deliberately than in a sweep. S2, S5 and S6 are small and are the next server fixes.
- **Simulated run time before/after**: no time model exists in the engine.
- **Tidying `b6d1ad3`'s stray formatting** with a force-push: refused by the session's safety check, so it's reverted in `6d77629` instead. Net diff is clean.

## Follow-up, 16 Nov (after your answers)

| Commit | What |
|---|---|
| `TypeScript 7…` | TS 7.0.2 runs type-check. TS 6 is kept, under the name `typescript`, for typescript-eslint, which refuses TS 7. This supersedes Dependabot #7: merging #7 as-is breaks lint, which is why its CI is red. `@devvit/test` pinned to 0.15.3 |
| `Engine: match cones narrow…` | The hue limit shrinks 8% a day: Monday as before, Sunday about half. Mean hue spread for 7–13 Dec is now r01 17.6°, r03 9.6°, r07 5.2°, r10 1.6° (was 23.0°, 14.5°, 7.6°, 2.3°). Monday plates are unchanged |
| `Round times: floor…` | Server floor (gap − 3 s, +20 s after a tipped miss) plus client `sentAt` (trusted ≤ 15 s old). Four new server tests. **Trade-off:** a round left in a background tab now counts its hidden time |
| `Layout harness…` | `npm run build`, then `npm run harness`, then `npm run layout:check`: a full plate at all five sizes × light/dark × motion/reduced, checking scroll, 14 px text and wrapped buttons. Clean before and after the UI changes. Playwright comes from the machine (`npm i -g playwright` locally) |
| `Feedback beat…; fix the run freezing…` | Picked chip pulses with a colour ring (right) or shakes (wrong); the reduced-motion version fades or dims. **REVIEW C1 fixed**: a panel opened mid-feedback no longer freezes the run. `npm run panel:check` failed before (stuck on round 1) and passes now |

Tests: 271 → 277.

**For you:**

1. On r/Culori_dev: run `npm run dev` (it registers the new menu item and form), then the menu's **Regenerate unposted plates**.
2. Play Monday to Sunday plates. Judge the ramp and the colour families, and check that the feedback beat feels good on a phone.
3. Then run Regenerate on r/Culori before 23 Nov.
