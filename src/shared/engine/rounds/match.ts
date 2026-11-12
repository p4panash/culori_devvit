/**
 * Colour-match rounds (PLAN §2.2, §2.5): a goal colour from the named pool and
 * distractors at set ΔE_OK distances in random OKLab directions. The nearest
 * distractor's distance is the dial, solved inside the tier's band.
 */
import {
  MATCH_BANDS,
  MATCH_SPREAD,
  OBSERVER,
  SEPARATION,
  VARIETY,
} from '../../config';
import { getHueZone, findLeastUsedZones } from '../../color/hsl';
import {
  deltaEOK,
  deltaEOKHex,
  hexToOklab,
  hexToOklch,
  oklabToOklch,
  type Oklab,
} from '../../color/oklab';
import { NAMED_COLORS, type NamedColor } from '../../palette';
import { createGaussian, predictRound, simulateMatch } from '../observer';
import { createRng, pick, randRange, shuffle, type Rng } from '../../rng';
import type { MatchRound, MatchTier, Swatch } from '../../types';
import { solveContinuous } from '../solve';
import { makeSwatch, round4 } from '../swatch';

export type MatchParams = {
  slot: number;
  tier: MatchTier;
  target: number;
  chipCount: number;
  plateSeed: string;
  /** Answer hexes already on the plate: steers variety, avoids repeats. */
  usedAnswers: readonly string[];
};

/** Margin kept inside the band so hex quantisation cannot push ΔE outside it. */
const BAND_MARGIN = 0.002;
const GOAL_TRIES = 20;
const STRUCTURE_TRIES = 40;

type Structure = { dirs: Oklab[]; ratios: number[] };

const unitVector = (gauss: () => number): Oklab => {
  for (;;) {
    const v = { l: gauss(), a: gauss(), b: gauss() };
    const n = Math.hypot(v.l, v.a, v.b);
    if (n > 1e-6) return { l: v.l / n, a: v.a / n, b: v.b / n };
  }
};

const place = (goal: Oklab, s: Structure, d: number): Oklab[] =>
  s.dirs.map((u, i) => {
    const r = d * (s.ratios[i] ?? 1);
    return { l: goal.l + r * u.l, a: goal.a + r * u.a, b: goal.b + r * u.b };
  });

/** Chip whose summed distance to the others is smallest. */
export const medoidIndex = (points: readonly Oklab[]): number => {
  let best = -1;
  let bestSum = Infinity;
  points.forEach((p, i) => {
    const sum = points.reduce((acc, q) => acc + deltaEOK(p, q), 0);
    if (sum < bestSum) {
      bestSum = sum;
      best = i;
    }
  });
  return best;
};

/** Goal pool: unused named colours in the plate's least-used hue zones. */
const goalPool = (used: readonly string[]): readonly NamedColor[] => {
  const usedSet = new Set(used);
  const unused = NAMED_COLORS.filter((c) => !usedSet.has(c.hex));
  const zones = new Set(findLeastUsedZones(used, VARIETY.zones));
  const inZone = unused.filter((c) =>
    zones.has(getHueZone(c.hex, VARIETY.zones))
  );
  return inZone.length > 0 ? inZone : unused;
};

export const generateMatchRound = (
  rng: Rng,
  p: MatchParams
): MatchRound | null => {
  const [bandLo, bandHi] = MATCH_BANDS[p.tier];
  const lo = Math.max(bandLo, SEPARATION.floor) + BAND_MARGIN;
  const hi = bandHi - BAND_MARGIN;
  const nDistractors = p.chipCount - 1;
  const gauss = createGaussian(rng);
  const tuneSeed = `${p.plateSeed}:tune:${p.slot}`;

  for (let g = 0; g < GOAL_TRIES; g++) {
    const named = pick(rng, goalPool(p.usedAnswers));
    const goal = makeSwatch(hexToOklch(named.hex));
    if (goal === null || p.usedAnswers.includes(goal.hex)) continue;
    const goalLab = hexToOklab(goal.hex);

    // The answer should be the "middle" chip (the medoid) no more often than
    // chance. Drawn once per goal: redrawing per try would bias towards the
    // medoid, which random directions produce most of the time.
    const wantMedoid = rng() < 1 / p.chipCount;
    for (let t = 0; t < STRUCTURE_TRIES; t++) {
      const structure: Structure = {
        dirs: Array.from({ length: nDistractors }, () => unitVector(gauss)),
        ratios: [
          1,
          ...MATCH_SPREAD.slice(0, nDistractors - 1).map(([a, b]) =>
            randRange(rng, a, b)
          ),
        ],
      };
      // Scale-free checks, done at the smallest scale the solver may use.
      const atLo = place(goalLab, structure, lo);
      const separated = atLo.every((x, i) =>
        atLo.every(
          (y, j) =>
            j <= i || deltaEOK(x, y) >= SEPARATION.distractors + BAND_MARGIN
        )
      );
      if (!separated) continue;
      if ((medoidIndex([goalLab, ...atLo]) === 0) !== wantMedoid) continue;

      const d = solveContinuous(lo, hi, p.target, (dd) =>
        simulateMatch(
          goalLab,
          [goalLab, ...place(goalLab, structure, dd)],
          0,
          OBSERVER.tuneTrials,
          createRng(tuneSeed)
        )
      );

      const distractors: Swatch[] = [];
      for (const lab of place(goalLab, structure, d)) {
        const s = makeSwatch(oklabToOklch(lab));
        if (s === null) break;
        distractors.push(s);
      }
      if (distractors.length !== nDistractors) continue;

      const nearest = Math.min(
        ...distractors.map((s) => deltaEOKHex(goal.hex, s.hex))
      );
      if (nearest < bandLo || nearest > bandHi) continue;

      const chips = [goal, ...distractors];
      const order = shuffle(
        rng,
        chips.map((_, i) => i)
      );
      const round: MatchRound = {
        kind: 'match',
        slot: p.slot,
        tier: p.tier,
        goal,
        goalName: named.name,
        nearest: round4(nearest),
        choices: order.flatMap((i) => {
          const c = chips[i];
          return c === undefined ? [] : [c];
        }),
        answer: order.indexOf(0),
        target: p.target,
        predicted: 0,
      };
      return { ...round, predicted: predictRound(round, p.plateSeed) };
    }
  }
  return null;
};
