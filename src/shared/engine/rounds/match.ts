/**
 * Colour-match rounds (PLAN §2.2, §2.5, §9.36): a goal colour from the named
 * pool and distractors at set ΔE_OK distances, in directions drawn around the
 * goal's own lightness and chroma axes with a bounded hue part, so a grey's
 * distractors stay grey and a blue's stay blue. The nearest distractor's
 * distance is the dial, solved inside the tier's band.
 */
import {
  GREY_GOAL,
  REGION_SHARE,
  type HueArc,
  matchBand,
  coneFor,
  type MatchCone,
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
  hueDistance,
  oklabToOklch,
  type Oklch,
  type Oklab,
} from '../../color/oklab';
import { NAMED_COLORS, type NamedColor } from '../../palette';
import { createGaussian, predictRound, simulateMatch } from '../observer';
import { createRng, pick, randRange, shuffle, type Rng } from '../../rng';
import type { MatchRound, MatchTier, Swatch, Weekday } from '../../types';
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
  /** 0 Monday … 6 Sunday: the cone narrows through the week. */
  weekday?: Weekday;
  /**
   * Crowned colours, in pool order (PLAN §9.57): they join the named pool as
   * goals. Empty or absent keeps the static pool exactly, draw for draw.
   */
  crowned?: readonly string[];
  /** The palette's hue arc that goals lean towards (PLAN §9.57). */
  region?: HueArc;
};

/** Margin kept inside the band so hex quantisation cannot push ΔE outside it. */
const BAND_MARGIN = 0.002;
const GOAL_TRIES = 20;
const STRUCTURE_TRIES = 40;

type Structure = { dirs: Oklab[]; ratios: number[] };

/** Weights of the lightness, chroma and hue parts of a direction draw. */
type Frame = { cw: number; hw: number };

export const frameFor = (goal: Oklch, cone: MatchCone): Frame =>
  goal.c < GREY_GOAL.chroma
    ? { cw: GREY_GOAL.chromaWeight, hw: 0 }
    : { cw: cone.chromaWeight, hw: cone.hueWeight };

/**
 * A unit OKLab direction in the goal's frame: L, radial chroma at the goal's
 * hue, and the tangential (hue) axis. A grey with no tint to speak of has no
 * meaningful hue, so it moves in lightness only.
 */
const familyVector = (
  gauss: () => number,
  goal: Oklch,
  frame: Frame
): Oklab => {
  const rad = (goal.h * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const cw = goal.c < GREY_GOAL.tinted ? 0 : frame.cw;
  for (;;) {
    const l = gauss();
    const c = gauss() * cw;
    const h = gauss() * frame.hw;
    const n = Math.hypot(l, c, h);
    if (n > 1e-6)
      return { l: l / n, a: (c * ca - h * sa) / n, b: (c * sa + h * ca) / n };
  }
};

/** Distractors stay in the goal's family (PLAN §9.36), checked on the hexes. */
export const inFamily = (goal: Oklch, cone: MatchCone, d: Oklch): boolean => {
  if (goal.c < GREY_GOAL.chroma) {
    if (d.c > GREY_GOAL.maxChroma) return false;
    if (goal.c < GREY_GOAL.tinted || d.c < GREY_GOAL.tinted) return true;
    return hueDistance(goal.h, d.h) <= GREY_GOAL.maxHueDeg;
  }
  return hueDistance(goal.h, d.h) <= cone.maxHueDeg;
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

/** A goal candidate: a static named colour, or a crowned one (`pool` index). */
type GoalColor = NamedColor & { pool?: number };

/** Is OKLCH hue `h` on the arc? */
export const onArc = (h: number, arc: HueArc): boolean => {
  const span = (((arc.to - arc.from) % 360) + 360) % 360;
  const off = (((h - arc.from) % 360) + 360) % 360;
  return off <= span;
};

/**
 * Every goal colour: the static pool, then the crowned colours not already
 * in it, in pool order (PLAN §9.57). With no crowned colours it is exactly
 * `NAMED_COLORS`, so plates before M9 draw the same goals.
 */
export const goalColors = (crowned: readonly string[] = []): readonly GoalColor[] => {
  if (crowned.length === 0) return NAMED_COLORS;
  const seen = new Set(NAMED_COLORS.map((c) => c.hex.toUpperCase()));
  const extra: GoalColor[] = [];
  crowned.forEach((hex, pool) => {
    const up = hex.toUpperCase();
    if (seen.has(up)) return;
    seen.add(up);
    extra.push({ hex: up, name: '', pool });
  });
  return [...NAMED_COLORS, ...extra];
};

/**
 * Goal pool: unused colours in the plate's least-used hue zones. With a
 * region, `REGION_SHARE` of draws take the region's unused colours instead
 * (one rng draw, made only when there is a region); the plate's variety
 * check still applies, and a plate that misses it regenerates.
 */
const goalPool = (
  rng: Rng,
  colors: readonly GoalColor[],
  used: readonly string[],
  region: HueArc | undefined
): readonly GoalColor[] => {
  const usedSet = new Set(used);
  const unused = colors.filter((c) => !usedSet.has(c.hex));
  if (region !== undefined && rng() < REGION_SHARE) {
    const leaning = unused.filter((c) => onArc(hexToOklch(c.hex).h, region));
    if (leaning.length > 0) return leaning;
  }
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
  const [bandLo, bandHi] = matchBand(p.tier, p.target);
  const lo = Math.max(bandLo, SEPARATION.floor) + BAND_MARGIN;
  const hi = bandHi - BAND_MARGIN;
  const nDistractors = p.chipCount - 1;
  const gauss = createGaussian(rng);
  const tuneSeed = `${p.plateSeed}:tune:${p.slot}`;
  const cone = coneFor(p.tier, p.weekday ?? 0);

  const colors = goalColors(p.crowned);
  for (let g = 0; g < GOAL_TRIES; g++) {
    const named = pick(rng, goalPool(rng, colors, p.usedAnswers, p.region));
    const goal = makeSwatch(hexToOklch(named.hex));
    if (goal === null || p.usedAnswers.includes(goal.hex)) continue;
    const goalLab = hexToOklab(goal.hex);
    const goalLch = hexToOklch(goal.hex);
    const frame = frameFor(goalLch, cone);

    // The answer should be the "middle" chip (the medoid) no more often than
    // chance. Drawn once per goal: redrawing per try would bias towards the
    // medoid, which random directions produce most of the time.
    const wantMedoid = rng() < 1 / p.chipCount;
    for (let t = 0; t < STRUCTURE_TRIES; t++) {
      const structure: Structure = {
        dirs: Array.from({ length: nDistractors }, () =>
          familyVector(gauss, goalLch, frame)
        ),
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
      if (!distractors.every((s) => inFamily(goalLch, cone, hexToOklch(s.hex))))
        continue;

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
        goalName: named.pool === undefined ? named.name : null,
        ...(named.pool === undefined ? {} : { goalPool: named.pool }),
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
