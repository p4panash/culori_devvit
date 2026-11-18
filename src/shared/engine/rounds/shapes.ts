/**
 * Harmony shapes as vertex offsets on the hue ring, and the geometry the
 * generator and validator share: where a hidden corner may go, and which chip
 * layouts are free of collisions.
 */
import { hueDistance, normalizeHue } from '../../color/oklab';
import type { Shape } from '../../types';
import { HUE_GAP } from '../../config';
import { BRIDGE } from './bridge';
import { FAN } from './fan';
import { SQUARE } from './square';
import { TRIANGLE } from './triangle';

export type ShapeDef = {
  shape: Shape;
  /** Vertex hues relative to the first vertex, degrees. */
  offsets: readonly number[];
  /** Vertices that may be the hidden one; every vertex when absent. */
  hideable?: readonly number[];
  /** An open path (the fan), not a closed polygon. */
  path?: boolean;
  /** δ range when it differs from `HUE_GAP` (the fan, §9.52). */
  gap?: { min: number; max: number };
};

/** The chip spacing range for a shape. */
export const gapFor = (def: ShapeDef): { min: number; max: number } => def.gap ?? HUE_GAP;

/** Shapes with a generator. Arrow, Stair and Crossing come after judging. */
export const SHAPES: Partial<Record<Shape, ShapeDef>> = {
  bridge: BRIDGE,
  triangle: TRIANGLE,
  square: SQUARE,
  fan: FAN,
};

export const shapeDef = (shape: Shape): ShapeDef => {
  const def = SHAPES[shape];
  if (def === undefined) {
    throw new Error(`Shape "${shape}" has no generator yet (PLAN M8)`);
  }
  return def;
};

/**
 * Every hue that would complete the shape given the visible corners, within
 * `tol` degrees, including mirrored placements (PLAN §3.3 uniqueness). For the
 * bridge, the triangle and the square the mirror coincides with the shape itself;
 * for the fan it is the continuation past the other end.
 */
export const completions = (
  def: ShapeDef,
  known: readonly number[],
  tol: number
): number[] => {
  const out: number[] = [];
  const add = (h: number): void => {
    if (!out.some((o) => hueDistance(o, h) <= tol)) out.push(normalizeHue(h));
  };
  for (const sign of [1, -1]) {
    const offs = def.offsets.map((o) => sign * o);
    for (const k of known) {
      for (const o of offs) {
        const verts = offs.map((v) => normalizeHue(k - o + v));
        const fits = known.every((kh) =>
          verts.some((v) => hueDistance(v, kh) <= tol)
        );
        if (!fits) continue;
        for (const v of verts) {
          if (!known.some((kh) => hueDistance(v, kh) <= tol)) add(v);
        }
      }
    }
  }
  return out;
};

/**
 * Chips are a run of `n` hues spaced δ apart with the answer at run position
 * `p`, so neither spacing nor rank gives the answer away. A position is valid
 * when the run stays inside the arc between the socket's neighbouring visible
 * corners, at least δ/2 short of each (collision; a run may not jump over a
 * corner), and every distractor is at least δ/2 from any other completion
 * (uniqueness).
 */
export const runOffsets = (n: number, p: number, delta: number): number[] =>
  Array.from({ length: n }, (_, j) => (j - p) * delta);

/** Signed offset of `h` from `from`, in (−180, 180]. */
export const signedOffset = (from: number, h: number): number => {
  const d = normalizeHue(h - from);
  return d > 180 ? d - 360 : d;
};

export const validPositions = (
  def: ShapeDef,
  known: readonly number[],
  socket: number,
  n: number,
  delta: number
): number[] => {
  const half = delta / 2;
  // Room on each side of the socket before the nearest visible corner.
  let up = 180;
  let down = 180;
  for (const k of known) {
    const o = signedOffset(socket, k);
    if (o >= 0) up = Math.min(up, o);
    if (o <= 0 || o === 180) down = Math.min(down, o === 180 ? 180 : -o);
  }
  const others = completions(def, known, half).filter(
    (h) => hueDistance(h, socket) > half
  );
  const ok: number[] = [];
  for (let p = 0; p < n; p++) {
    const offs = runOffsets(n, p, delta);
    const inside = offs.every((o) => o <= up - half && -o <= down - half);
    const unique = offs.every(
      (o) => o === 0 || others.every((h) => hueDistance(socket + o, h) >= half)
    );
    if (inside && unique) ok.push(p);
  }
  return ok;
};
