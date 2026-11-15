/**
 * Colour differences and names in words, for the feedback UI.
 *
 * `describeMiss` is the match-miss phrase (PLAN §2.3, §9.10): the one or two
 * largest of OKLab's three axes, which follow the eye's opponent channels
 * (light–dark, red–green, yellow–blue), with a size word from ΔE_OK.
 * `nearestName` is the ≈ name shown after a harmony pick (PLAN §9.7, §9.16):
 * ring colours have no names of their own, so the nearest named colour
 * stands in, and only when it is close enough to be honest.
 */
import { NAMED_COLORS, type NamedColor } from '../palette';
import { deltaEOKHex, hexToOklab } from './oklab';

/** Size words by ΔE_OK: up to the first is "A touch", the second "A bit". */
export const MISS_SIZE = { touch: 0.045, bit: 0.09 };

/** An axis counts when it is at least this share of the largest one. */
export const MISS_AXIS_SHARE = 0.55;

/** How `pick` differs from `goal`, e.g. "A bit lighter and yellower". */
export const describeMiss = (goal: string, pick: string): string => {
  const g = hexToOklab(goal);
  const p = hexToOklab(pick);
  const axes = [
    { d: p.l - g.l, up: 'lighter', down: 'darker' },
    { d: p.a - g.a, up: 'redder', down: 'greener' },
    { d: p.b - g.b, up: 'yellower', down: 'bluer' },
  ];
  const max = Math.max(...axes.map((x) => Math.abs(x.d)));
  if (max === 0) return 'The same colour';
  const big = axes
    .filter((x) => Math.abs(x.d) >= MISS_AXIS_SHARE * max)
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))
    .slice(0, 2)
    .map((x) => (x.d > 0 ? x.up : x.down));
  // Red and blue together read as purple, not as two words.
  const words =
    big.includes('redder') && big.includes('bluer') ? ['more purple'] : big;
  const dE = deltaEOKHex(goal, pick);
  const size =
    dE <= MISS_SIZE.touch
      ? 'A touch'
      : dE <= MISS_SIZE.bit
        ? 'A bit'
        : 'Clearly';
  return `${size} ${words.join(' and ')}`;
};

/**
 * Show a stand-in name only when the nearest named colour is within this
 * ΔE_OK (decided 13 Nov, PLAN §9.16): about 58% of ring hues at L 0.72,
 * C 0.12 have one.
 */
export const NEAREST_NAME_MAX = 0.05;

/** The nearest named colour within `max`, or null. */
export const nearestName = (
  hex: string,
  max: number = NEAREST_NAME_MAX,
  pool: readonly NamedColor[] = NAMED_COLORS
): { name: string; dE: number } | null => {
  let best: { name: string; dE: number } | null = null;
  for (const n of pool) {
    const dE = deltaEOKHex(hex, n.hex);
    if (dE <= max && (best === null || dE < best.dE))
      best = { name: n.name, dE };
  }
  return best;
};
