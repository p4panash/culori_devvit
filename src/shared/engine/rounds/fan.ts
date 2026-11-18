import type { ShapeDef } from './shapes';

/**
 * Analogous harmony: three hues 45° apart, joined by an arc (PLAN §2.3,
 * §9.52). Only an end is hidden: "continue the fan". The other end's
 * continuation is the mirrored completion, which `validPositions` keeps
 * every chip clear of.
 *
 * Not the 30° of a 12-step wheel: the run may not cross the gap to the
 * neighbouring corner, so at 30° every chip wide enough to hit the targets
 * sits outside the fan and the answer is always the one nearest it. At 45°
 * with chips 20°–30° apart it can be the nearest or the next, and the week
 * takes the square's scaffold relief (`SCAFFOLD_RELIEF`).
 */
export const FAN: ShapeDef = {
  shape: 'fan',
  offsets: [0, 45, 90],
  hideable: [0, 2],
  path: true,
  gap: { min: 20, max: 30 },
};
