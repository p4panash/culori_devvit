# Porting record

Culori is a port of my own game, **chromatic-valley**, an Expo/React Native app, to Devvit Web for Reddit's Game of the Day hackathon (Nov–Dec 2026).

## Source

- Original repo (public): https://github.com/p4panash/chromatic-valley
- Original playable build (public): a web export on GitHub Pages, https://p4panash.github.io/chromatic-valley/, deployed by the repo's "Deploy to GitHub Pages" workflow from 19 to 21 Jan 2026 (last deploy 21 Jan 2026, 11:41 UTC, matching the baseline commit). It has not been redeployed since, and it stays up as it was.
- Port baseline: commit [`5d2801f71f6a579173b2e704a7a37edd8e2a1ac9`](https://github.com/p4panash/chromatic-valley/tree/5d2801f71f6a579173b2e704a7a37edd8e2a1ac9) (last commit 2026-01-21). The original repo is not modified.
- Template: [`reddit/devvit-template-react@d6ca73a`](https://github.com/reddit/devvit-template-react/commit/d6ca73ab2a60b6721920e44cc3889ce6419cc789), imported unmodified as this repo's first commit.

## Trail in this repo

| Ref | Contents |
|---|---|
| first commit | The React template, byte-for-byte |
| `port-baseline` tag | Template plus planning docs (`PLAN.md`, `COMPETITORS.md`, `NAMING.md`). No game code yet |
| after the tag | Everything here is hackathon work |

Original code is not copied into this repo. Each ported file is rewritten or adapted from the original at the baseline commit above; the map below records where each piece went. At submission this file gets the output of `git diff --stat port-baseline..HEAD`.

## File map

See `PLAN.md` §4.2. Each row moves into this table as it's ported (original path → new path, status, what changed).

| Original (`chromatic-valley@5d2801f`) | New | Status | Change |
|---|---|---|---|
| `src/utils/colorUtils.ts`: `hexToHSL`, `hslToHex` | `src/shared/color/hsl.ts` | As-is | Unchanged conversions (M1) |
| `src/utils/colorUtils.ts`: `generateSimilarColor` | `src/shared/color/hsl.ts` | Adapted | `Math.random()` replaced by an injected seeded `rng` (M1) |
| `src/utils/colorUtils.ts`: `colorDistance` | `src/shared/color/hsl.ts` `hslDistance` | Renamed | Kept for legacy tests only; game decisions use `deltaEOK` in OKLab (M1) |
| `src/utils/colorUtils.ts`: `getHueZone`, `findLeastUsedZones` | `src/shared/color/hsl.ts` | Adapted | Same logic, typed for `noUncheckedIndexedAccess`; feeds the plate variety check (M1) |
| `src/utils/colorUtils.ts`: `shuffleArray` | `src/shared/rng.ts` `shuffle` | Adapted | Takes an `rng` (M1) |
| `src/utils/colorUtils.ts`: harmony helpers, distractor generators, `generateRandomVibrantColor`, `generateColorFromZone`, `generateVibrantColorAvoidingRecent`, `isLightColor`, `getContrastColor` | — | Not ported | Harmonies are rebuilt on OKLCH in `engine/rounds` (M2); UI contrast comes from design tokens (S1) |
| `src/__tests__/colorUtils.test.ts` (37 tests) | `src/shared/color/hsl.test.ts` | Adapted | Jest → Vitest; imports the real module instead of a copy; `jest.spyOn(Math, 'random')` → injected rng; assertions unchanged (M1) |
| — | `src/shared/color/hex.ts`, `oklab.ts`, `gamut.ts`, `src/shared/rng.ts` | New | OKLab/OKLCH, ΔE_OK, sRGB gamut, seeded sfc32/cyrb128 PRNG, with tests (M1) |
| `src/constants/theme.ts`: `EASY_PALETTE`, `MEDIUM_PALETTE`, `HARD_PALETTE`, `HARDCORE_PALETTE` | `src/shared/palette.ts` | Adapted | 212 named colours merged, de-duplicated to 199; tiers dropped. Used as the colour-match goal pool (M2) |
| `src/constants/theme.ts`: `GAME_CONFIG`, `HARMONY_CONFIG` | `src/shared/config.ts` | Rewritten | Countdown, lives, level ramp and score-based unlocks replaced by slot targets, ΔE and δ dials, scaffold levels, the shape calendar and the §2.6 scoring constants (M2) |
| `src/hooks/useGame.ts`: round generators | `src/shared/engine/rounds/` | Rewritten | Pure functions over a seeded rng. Harmonies built on the OKLCH ring as shapes with a hidden corner; distractors solved against a simulated observer (M2) |
| `src/hooks/useGame.ts`: scoring | `src/shared/engine/scoring.ts` | Rewritten | Base + quick bonus × run multiplier, finale double, max 3,075 (M2) |
| `src/hooks/useGame.ts`: state machine | `src/shared/engine/runReducer.ts` | Rewritten | Pure reducer with timestamped actions; count-up clock that pauses when hidden; restore from server picks (M2) |
| `src/__tests__/gameLogic.test.ts` (33 tests) | `src/shared/engine/runReducer.test.ts`, `scoring.test.ts` | Adapted | Hook tests for streak, miss reset, processing guard and not-playing guard rewritten against the reducer. Old scoring/difficulty formula tests dropped with those formulas (M2) |
| `src/components/ColorWheel.tsx`, `ColorWheelChallenge.tsx` | `src/client/ui/HueRing.tsx`, `src/shared/wheel.ts` | Rewritten | DOM SVG ring on the OKLCH wheel (yellow at 12), shape overlay in perimeter order, S1 fog that widens on harder slots, pick disc (M4) |
| `src/components/HarmonyChallenge.tsx`, `HarmonyPalette.tsx` | `src/client/ui/HarmonyStage.tsx` | Rewritten | The shape on the ring with an empty socket; the pick flies to its place, a miss draws the lopsided shape then trues up (M4) |
| `src/components/ColorMatchChallenge.tsx`, `TargetColor.tsx`, `ColorButton.tsx` | `src/client/ui/MatchStage.tsx`, `Tray.tsx` | Rewritten | Target fills the stage; a miss splits it into Target and Yours with a worded difference (`src/shared/color/describe.ts`) (M4) |
| `src/components/GameHeader.tsx`, `Timer.tsx` | `src/client/ui/RunHeader.tsx` | Rewritten | 12 pips, score × multiplier, count-up clock, expand/collapse, menu (M4) |
| `src/components/Feedback.tsx` | `src/client/ui/motion.ts`, stage components | Rewritten | Feedback is the stage animation (WAAPI/CSS, reduced-motion fades) (M4) |
| `src/components/TutorialOverlay.tsx`, `ContextualTutorial.tsx` | `src/client/ui/TipCard.tsx` | Replaced | One first-miss tip per round kind, stored once per account (`user:{id}.tip:*`) (M4) |
| `src/screens/GameScreen.tsx` | `src/client/ui/App.tsx`, `src/client/state/useGame.ts` | Rewritten | One app for the inline and expanded entries; picks posted in order and resumed from the server (M4) |
| — | `src/shared/engine/` `plate.ts`, `calendar.ts`, `validate.ts`, `observer.ts`, `solve.ts`, `swatch.ts`; `scripts/plates-preview.ts` | New | Daily plate pipeline, validator, simulated player, contact sheet (M2) |

## Change log after launch

Daily notes from 23 Nov 2026: calibration changes, fixes, tuning.
