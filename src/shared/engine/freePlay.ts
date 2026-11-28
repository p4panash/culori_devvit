/**
 * Free play (PLAN §9.72): as many rounds as you like, no points, no clock,
 * no board. Rounds are made on the client from the shared engine (like the
 * prologue, §2.2: unscored rounds needn't match the server byte for byte),
 * alternating colour match and a harmony shape, with a simple staircase:
 * three right in a row steps up a level, a miss steps down one.
 */
import { BUILT_SHAPES, DEFAULT_PALETTE, PALETTES, weekScaffold } from '../config';
import { createRng, type Rng } from '../rng';
import type { MatchTier, Round, Scaffold, Shape } from '../types';
import { generateHarmonyRound } from './rounds/harmony';
import { generateMatchRound } from './rounds/match';

export type FreeLevel = {
  chips: number;
  match: { tier: MatchTier; target: number };
  harmony: { scaffold: Scaffold; target: number };
};

/** Easiest first: Monday-ish to beyond a Sunday finale. */
export const FREE_LEVELS: readonly FreeLevel[] = [
  { chips: 3, match: { tier: 'easy', target: 0.95 }, harmony: { scaffold: 0, target: 0.92 } },
  { chips: 4, match: { tier: 'medium', target: 0.88 }, harmony: { scaffold: 1, target: 0.85 } },
  { chips: 4, match: { tier: 'hard', target: 0.775 }, harmony: { scaffold: 2, target: 0.78 } },
  { chips: 4, match: { tier: 'hardest', target: 0.675 }, harmony: { scaffold: 2, target: 0.65 } },
];

export const FREE_START_LEVEL = 1;

/** Right answers in a row that step a level up. */
export const FREE_STEP_UP = 3;

export type FreeState = { level: number; run: number };

/** The staircase after an answer: `run` counts right answers in a row. */
export const freeStep = (s: FreeState, correct: boolean): FreeState => {
  const top = FREE_LEVELS.length - 1;
  if (!correct) return { level: Math.max(0, s.level - 1), run: 0 };
  const run = s.run + 1;
  return run >= FREE_STEP_UP ? { level: Math.min(top, s.level + 1), run: 0 } : { level: s.level, run };
};

const TRIES = 8;

const pickShape = (rng: Rng): Shape =>
  BUILT_SHAPES[Math.floor(rng() * BUILT_SHAPES.length)] ?? 'bridge';

/**
 * Round `n` (0-based) of a free-play session seeded `seed` at `level`:
 * even rounds match a colour, odd ones complete a shape. `used` holds the
 * recent answers so goals don't repeat. Null only if every try failed.
 */
export const freeRound = (seed: string, n: number, level: number, used: readonly string[]): Round | null => {
  const lv = FREE_LEVELS[Math.min(Math.max(level, 0), FREE_LEVELS.length - 1)] ?? FREE_LEVELS[0];
  const palette = PALETTES[DEFAULT_PALETTE];
  if (lv === undefined || palette === undefined) return null;
  // Slots 1–15: never the finale's, which the views treat as the last round.
  const slot = 1 + (n % 15);
  for (let t = 0; t < TRIES; t++) {
    const s = `free:${seed}:${n}:${t}`;
    const rng = createRng(s);
    const r =
      n % 2 === 0
        ? generateMatchRound(rng, {
            slot,
            tier: lv.match.tier,
            target: lv.match.target,
            chipCount: lv.chips,
            plateSeed: s,
            usedAnswers: used,
          })
        : (() => {
            const shape = pickShape(rng);
            return generateHarmonyRound(rng, {
              slot,
              shape,
              scaffold: weekScaffold(shape, lv.harmony.scaffold),
              target: lv.harmony.target,
              ring: { l: palette.ringL, c: palette.ringC },
              chipCount: lv.chips,
              plateSeed: s,
            });
          })();
    if (r !== null) return r;
  }
  return null;
};
