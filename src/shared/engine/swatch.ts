/**
 * Swatches: an OKLCH colour rounded to 4 dp, gamut-checked, with its hex.
 * Rounding happens before the gamut check and the hex, so what is stored is
 * exactly what was checked and what is painted.
 */
import { isInGamut } from '../color/gamut';
import { normalizeHue, oklchToHex, type Oklch } from '../color/oklab';
import type { Swatch } from '../types';

export const round4 = (x: number): number => Math.round(x * 1e4) / 1e4;

/** Rounded swatch, or null if the rounded colour would clip in sRGB. */
export const makeSwatch = ({ l, c, h }: Oklch): Swatch | null => {
  const lch = { l: round4(l), c: round4(c), h: round4(normalizeHue(h)) % 360 };
  if (!isInGamut(lch)) return null;
  return { hex: oklchToHex(lch), ...lch };
};
