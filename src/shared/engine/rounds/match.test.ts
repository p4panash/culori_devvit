/**
 * Same-family distractors (PLAN §9.36): greys get grey distractors, and the
 * hardest tier keeps every distractor in the goal's hue.
 */
import { describe, expect, it } from 'vitest';
import { GREY_GOAL, MATCH_BANDS, MATCH_CONES } from '../../config';
import { hexToOklch, hueDistance } from '../../color/oklab';
import { createRng } from '../../rng';
import type { MatchRound, MatchTier } from '../../types';
import { generateMatchRound } from './match';

const TIERS: readonly MatchTier[] = ['easy', 'medium', 'hard', 'hardest'];
const TARGET: Readonly<Record<MatchTier, number>> = {
  easy: 0.95,
  medium: 0.88,
  hard: 0.775,
  hardest: 0.675,
};

const rounds = (tier: MatchTier, n: number): MatchRound[] =>
  Array.from({ length: n }, (_, i) => {
    const seed = `match-test:${tier}:${i}`;
    return generateMatchRound(createRng(seed), {
      slot: 3,
      tier,
      target: TARGET[tier],
      chipCount: 4,
      plateSeed: seed,
      usedAnswers: [],
    });
  }).flatMap((r) => (r === null ? [] : [r]));

const distractors = (r: MatchRound) =>
  r.choices.filter((_, i) => i !== r.answer).map((c) => hexToOklch(c.hex));

describe('same-family match distractors', () => {
  const byTier = new Map(TIERS.map((t) => [t, rounds(t, 40)]));

  it('generates rounds inside each band', () => {
    for (const tier of TIERS) {
      const list = byTier.get(tier) ?? [];
      expect(list.length).toBeGreaterThanOrEqual(38);
      const [lo, hi] = MATCH_BANDS[tier];
      for (const r of list) {
        expect(r.nearest).toBeGreaterThanOrEqual(lo);
        expect(r.nearest).toBeLessThanOrEqual(hi);
      }
    }
  });

  it('a grey goal never gets a tinted distractor', () => {
    const greys = [...byTier.values()]
      .flat()
      .filter((r) => hexToOklch(r.goal.hex).c < GREY_GOAL.chroma);
    expect(greys.length).toBeGreaterThan(0);
    for (const r of greys)
      for (const d of distractors(r))
        expect(d.c).toBeLessThanOrEqual(GREY_GOAL.maxChroma);
  });

  it('on hardest, distractor hues stay within a few degrees of the goal', () => {
    const limit = MATCH_CONES.hardest.maxHueDeg;
    expect(limit).toBeLessThanOrEqual(5);
    for (const r of byTier.get('hardest') ?? []) {
      const g = hexToOklch(r.goal.hex);
      if (g.c < GREY_GOAL.chroma) continue;
      for (const d of distractors(r))
        expect(hueDistance(g.h, d.h)).toBeLessThanOrEqual(limit);
    }
  });

  it('allows more hue on easy than on hardest', () => {
    expect(MATCH_CONES.easy.hueWeight).toBeGreaterThan(
      MATCH_CONES.hardest.hueWeight
    );
    expect(MATCH_CONES.easy.maxHueDeg).toBeGreaterThan(
      MATCH_CONES.hardest.maxHueDeg
    );
  });
});
