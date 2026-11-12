# Porting record

Culori is a port of my own game, **chromatic-valley**, an Expo/React Native app, to Devvit Web for Reddit's Game of the Day hackathon (Nov–Dec 2026).

## Source

- Original repo (public): https://github.com/p4panash/chromatic-valley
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

## Change log after launch

Daily notes from 23 Nov 2026: calibration changes, fixes, tuning.
