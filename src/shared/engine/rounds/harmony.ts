/**
 * Harmony rounds on the perceptual ring (PLAN §2.3): every colour at the
 * palette's L and C, the shape inscribed with one hidden corner, and chips
 * that differ from the answer in hue only, in steps of δ.
 */
import { HUE_GAP, OBSERVER } from '../../config';
import { normalizeHue, oklchToOklab } from '../../color/oklab';
import { createRng, randInt, shuffle, type Rng } from '../../rng';
import type { HarmonyRound, Ring, Scaffold, Shape, Swatch } from '../../types';
import { predictRound, simulateHarmony } from '../observer';
import { solveDiscrete } from '../solve';
import { makeSwatch, round4 } from '../swatch';
import { runOffsets, shapeDef, validPositions } from './shapes';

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
 * One harmony round, or null if no layout fits (the plate then regenerates).
 * Consumes a fixed number of rng draws before the shuffle, whatever δ ends up.
 */
export const generateHarmonyRound = (
  rng: Rng,
  p: HarmonyParams
): HarmonyRound | null => {
  const def = shapeDef(p.shape);
  const base = randInt(rng, 0, 360);
  const hidden = randInt(rng, 0, def.offsets.length);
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
  const maxDelta = Math.min(HUE_GAP.max, p.maxDelta ?? HUE_GAP.max);
  for (let d = HUE_GAP.min; d <= maxDelta; d++) {
    if (layout(d) !== null) deltas.push(d);
  }

  const tuneSeed = `${p.plateSeed}:tune:${p.slot}`;
  const success = (delta: number): number => {
    const l = layout(delta);
    if (l === null) return 0;
    const labs = l.hues.map((h) =>
      oklchToOklab({ l: p.ring.l, c: p.ring.c, h })
    );
    return simulateHarmony(
      p.ring,
      socket,
      labs,
      l.answer,
      p.scaffold,
      OBSERVER.tuneTrials,
      createRng(tuneSeed)
    );
  };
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
  };
  return { ...round, predicted: predictRound(round, p.plateSeed) };
};
