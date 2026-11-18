/**
 * Harmony rounds on the perceptual ring (PLAN §2.3): every colour at the
 * palette's L and C, the shape inscribed with one hidden corner, and chips
 * that differ from the answer in hue only, in steps of δ.
 */
import { OBSERVER } from '../../config';
import { normalizeHue, oklchToOklab } from '../../color/oklab';
import { createRng, randInt, shuffle, type Rng } from '../../rng';
import type { HarmonyRound, Ring, Scaffold, Shape, Swatch } from '../../types';
import { predictRound, roundRate, simulateHarmony } from '../observer';
import { solveDiscrete } from '../solve';
import { makeSwatch, round4 } from '../swatch';
import { gapFor, runOffsets, shapeDef, validPositions } from './shapes';

export type HarmonyParams = {
  slot: number;
  shape: Shape;
  scaffold: Scaffold;
  target: number;
  ring: Ring;
  chipCount: number;
  plateSeed: string;
  /** Upper bound on δ; the finale passes round 11's so its spacing is tighter. */
  maxDelta?: number;
};

const ringSwatch = (ring: Ring, h: number): Swatch | null =>
  makeSwatch({ l: ring.l, c: ring.c, h });

/**
 * Simulated success of a harmony layout averaged over every valid answer
 * position at δ, each position with the same noise (common random numbers).
 * Solving δ on this rather than on the drawn position stops spacing from
 * revealing the answer's place in the run (PLAN §9.5).
 */
export const designedSuccess = (
  r: {
    shape: Shape;
    ring: Ring;
    corners: readonly number[];
    socket: number;
    delta: number;
    scaffold: Scaffold;
    chipCount: number;
  },
  trials: number,
  seed: string
): number => {
  const def = shapeDef(r.shape);
  const ok = validPositions(def, r.corners, r.socket, r.chipCount, r.delta);
  if (ok.length === 0) return 0;
  let sum = 0;
  for (const pos of ok) {
    const labs = runOffsets(r.chipCount, pos, r.delta).map((o) =>
      oklchToOklab({ l: r.ring.l, c: r.ring.c, h: r.socket + o })
    );
    sum += simulateHarmony(
      r.ring,
      r.socket,
      labs,
      pos,
      r.scaffold,
      trials,
      createRng(seed)
    );
  }
  return sum / ok.length;
};

/** Seed for a round's stored designed success. The validator uses it too. */
export const designSeed = (plateSeed: string, slot: number): string =>
  `${plateSeed}:design:${slot}`;

/**
 * One harmony round, or null if no layout fits (the plate then regenerates).
 * Consumes a fixed number of rng draws before the shuffle, whatever δ ends up.
 */
export const generateHarmonyRound = (
  rng: Rng,
  p: HarmonyParams
): HarmonyRound | null => {
  const def = shapeDef(p.shape);
  const base = randInt(rng, 0, 360);
  // One draw either way, so shapes without `hideable` keep their plates.
  const hideable = def.hideable ?? def.offsets.map((_, i) => i);
  const hidden = hideable[randInt(rng, 0, hideable.length)] ?? 0;
  const positionDraw = rng();

  const vertices = def.offsets.map((o) => normalizeHue(base + o));
  const socket = vertices[hidden];
  if (socket === undefined) return null;
  const known = vertices.filter((_, i) => i !== hidden);

  const layout = (delta: number): { hues: number[]; answer: number } | null => {
    const ok = validPositions(def, known, socket, p.chipCount, delta);
    const pos = ok[Math.floor(positionDraw * ok.length)];
    if (pos === undefined) return null;
    return {
      hues: runOffsets(p.chipCount, pos, delta).map((o) =>
        normalizeHue(socket + o)
      ),
      answer: pos,
    };
  };

  const deltas: number[] = [];
  const gap = gapFor(def);
  const maxDelta = Math.min(gap.max, p.maxDelta ?? gap.max);
  for (let d = gap.min; d <= maxDelta; d++) {
    if (layout(d) !== null) deltas.push(d);
  }

  const tuneSeed = `${p.plateSeed}:tune:${p.slot}`;
  const geometry = {
    shape: p.shape,
    ring: p.ring,
    corners: known,
    socket,
    scaffold: p.scaffold,
    chipCount: p.chipCount,
  };
  const success = (delta: number): number =>
    designedSuccess({ ...geometry, delta }, OBSERVER.tuneTrials, tuneSeed);
  const delta = deltas[solveDiscrete(deltas, p.target, success)];
  if (delta === undefined) return null;
  const chosen = layout(delta);
  if (chosen === null) return null;

  const chips: Swatch[] = [];
  for (const h of chosen.hues) {
    const s = ringSwatch(p.ring, h);
    if (s === null) return null;
    chips.push(s);
  }
  const corners: Swatch[] = [];
  for (const h of known) {
    const s = ringSwatch(p.ring, h);
    if (s === null) return null;
    corners.push(s);
  }
  const answerChip = chips[chosen.answer];
  if (answerChip === undefined) return null;

  const order = shuffle(
    rng,
    chips.map((_, i) => i)
  );
  const choices = order.flatMap((i) => {
    const c = chips[i];
    return c === undefined ? [] : [c];
  });

  const round: HarmonyRound = {
    kind: 'harmony',
    slot: p.slot,
    shape: p.shape,
    scaffold: p.scaffold,
    ring: { l: round4(p.ring.l), c: round4(p.ring.c) },
    corners,
    socket: answerChip.h,
    delta,
    choices,
    answer: order.indexOf(chosen.answer),
    target: p.target,
    predicted: 0,
    designed: 0,
  };
  return {
    ...round,
    predicted: predictRound(round, p.plateSeed),
    designed: designedRate(round, p.plateSeed),
  };
};

/**
 * The stored designed success of a finished round, at full trials, from its
 * stored geometry (rounded corners and socket). The validator recomputes it.
 */
export const designedRate = (r: HarmonyRound, plateSeed: string): number =>
  roundRate(
    designedSuccess(
      {
        shape: r.shape,
        ring: r.ring,
        corners: r.corners.map((c) => c.h),
        socket: r.socket,
        delta: r.delta,
        scaffold: r.scaffold,
        chipCount: r.choices.length,
      },
      OBSERVER.trials,
      designSeed(plateSeed, r.slot)
    )
  );
