/**
 * Same-family distractors (PLAN §9.36): greys get grey distractors, and the
 * hardest tier keeps every distractor in the goal's hue.
 */
import { describe, expect, it } from 'vitest';
import {
  coneFor,
  GREY_GOAL,
  MATCH_BANDS,
  MATCH_CONES,
  MATCH_RAMP,
  rampedTarget,
  slotSpecs,
} from '../../config';
import { hexToOklch, hueDistance } from '../../color/oklab';
import { createRng } from '../../rng';
import type { MatchRound, MatchTier, Weekday } from '../../types';
import { generatePlate } from '../plate';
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

describe('weekday ramp on match targets (PLAN §9.36)', () => {
  it('lowers every match target monotonically from Monday to Sunday', () => {
    const weekdays: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
    const days = weekdays.map((w) =>
      slotSpecs(w, 'bridge').flatMap((s) =>
        s.kind === 'match' ? [s.target] : []
      )
    );
    const monday = days[0] ?? [];
    // Nine match rounds: slot 11 is always a mixed harmony round (§9.58).
    expect(monday).toEqual([0.95, 0.95, 0.88, 0.88, 0.85, 0.775, 0.775, 0.75, 0.675]);
    for (let w = 1; w < days.length; w++) {
      const today = days[w] ?? [];
      const before = days[w - 1] ?? [];
      today.forEach((t, i) => {
        expect(t).toBeLessThanOrEqual(before[i] ?? 1);
        expect(t).toBeGreaterThanOrEqual(
          Math.min(monday[i] ?? 1, MATCH_RAMP.floor)
        );
      });
      expect(today.some((t, i) => t < (before[i] ?? 0))).toBe(true);
    }
  });

  it('steps 2 points a day until the floor', () => {
    expect(rampedTarget(0.95, 6)).toBeCloseTo(0.83);
    expect(rampedTarget(0.675, 0)).toBe(0.675);
    expect(rampedTarget(0.675, 6)).toBe(MATCH_RAMP.floor);
  });
});

describe('cones narrow through the week (decided 16 Nov)', () => {
  it('Monday is the tier cone and Sunday is narrower', () => {
    expect(coneFor('easy', 0)).toEqual(MATCH_CONES.easy);
    expect(coneFor('easy', 6).maxHueDeg).toBeLessThan(
      coneFor('easy', 3).maxHueDeg
    );
  });

  it('a Sunday plate keeps every distractor inside its narrowed cone', () => {
    const plate = generatePlate('2026-12-13');
    for (const r of plate.rounds) {
      if (r.kind !== 'match') continue;
      const g = hexToOklch(r.goal.hex);
      if (g.c < GREY_GOAL.chroma) continue;
      for (const d of distractors(r))
        expect(hueDistance(g.h, d.h)).toBeLessThanOrEqual(
          coneFor(r.tier, 6).maxHueDeg
        );
    }
  });
});
