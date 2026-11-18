/**
 * Run scoring (PLAN §2.6). Shared so the client shows the same number the
 * server computes when it re-scores a run.
 *
 * Per correct round: (100 + quick bonus) × run multiplier, doubled on the
 * finale. The multiplier is ×1.0 on the first round and rises by 0.1 for each
 * consecutive correct answer before this one, capped at ×2.0; a miss scores 0
 * and resets it. Sixteen fast correct answers give the maximum of 4,275
 * (twelve gave 3,075 on plates before v3). On Sunday a right finale beats the
 * boss and adds `SCORING.bossBonus` once (PLAN §9.59), so 4,775 there.
 */
import { BOSS_WEEKDAY, FINALE_SLOT, ROUND_COUNT, SCORING } from '../config';

export type RoundPick = { correct: boolean; ms: number };

export type ScoredRound = RoundPick & {
  points: number;
  /** Multiplier used for this round, in tenths (10 = ×1.0). */
  multiplierTenths: number;
  bonus: number;
};

export type RunScore = {
  score: number;
  lit: number;
  ms: number;
  rounds: ScoredRound[];
  /** Multiplier the next round would get, in tenths. */
  nextMultiplierTenths: number;
  /** The boss bonus in `score`: `SCORING.bossBonus` or 0. */
  bossBonus: number;
};

/** +50 within 5 s, straight down to 0 at 15 s; none under 400 ms. */
export const quickBonus = (ms: number): number => {
  const { quickBonus: max, quickFullMs, quickZeroMs, minBonusMs } = SCORING;
  if (!Number.isFinite(ms) || ms < minBonusMs || ms >= quickZeroMs) return 0;
  if (ms <= quickFullMs) return max;
  return Math.round((max * (quickZeroMs - ms)) / (quickZeroMs - quickFullMs));
};

/** Multiplier in tenths after `streak` consecutive correct answers. */
export const multiplierTenths = (streak: number): number =>
  Math.min(
    SCORING.multiplierMaxTenths,
    SCORING.multiplierStartTenths + SCORING.multiplierStepTenths * streak
  );

/** `slot` is 1-based; the finale is the last slot (`finaleSlot`). */
export const roundPoints = (
  pick: RoundPick,
  streakBefore: number,
  slot: number,
  finaleSlot: number = FINALE_SLOT
): { points: number; bonus: number; multiplierTenths: number } => {
  const mult = multiplierTenths(streakBefore);
  if (!pick.correct) return { points: 0, bonus: 0, multiplierTenths: mult };
  const bonus = quickBonus(pick.ms);
  const finale = slot === finaleSlot ? SCORING.finaleFactor : 1;
  // Integer maths throughout: (base + bonus) × tenths is exact, then / 10.
  const points = Math.round(((SCORING.base + bonus) * mult) / 10) * finale;
  return { points, bonus, multiplierTenths: mult };
};

/**
 * Scores picks in round order. `count` is the plate's round count (16 from
 * generator v3; plates made before it have 12), and its last is the finale.
 * `boss`: the plate is a Sunday's (`isBossDay`).
 */
export const scoreRun = (
  picks: readonly RoundPick[],
  count: number = ROUND_COUNT,
  boss = false
): RunScore => {
  let streak = 0;
  let score = 0;
  let lit = 0;
  let ms = 0;
  const rounds: ScoredRound[] = [];
  picks.slice(0, count).forEach((pick, i) => {
    const r = roundPoints(pick, streak, i + 1, count);
    rounds.push({ ...pick, ...r });
    score += r.points;
    ms += Math.max(0, pick.ms);
    if (pick.correct) {
      lit++;
      streak++;
    } else {
      streak = 0;
    }
  });
  const beaten = boss && picks.length >= count && picks[count - 1]?.correct === true;
  const bossBonus = beaten ? SCORING.bossBonus : 0;
  return {
    score: score + bossBonus,
    lit,
    ms,
    rounds,
    nextMultiplierTenths: multiplierTenths(streak),
    bossBonus,
  };
};

/** 4,275: every round correct within 5 s. */
export const MAX_SCORE = scoreRun(
  Array.from({ length: ROUND_COUNT }, () => ({
    correct: true,
    ms: SCORING.quickFullMs,
  }))
).score;

/** Is this plate the Sunday boss's? Its right finale earns the boss bonus. */
export const isBossDay = (plate: { weekday: number }): boolean => plate.weekday === BOSS_WEEKDAY;
