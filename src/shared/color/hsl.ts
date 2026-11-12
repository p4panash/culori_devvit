/**
 * HSL helpers ported from chromatic-valley@5d2801f `src/utils/colorUtils.ts`.
 *
 * Kept for the legacy tests, for `generateSimilarColor` (named-palette match
 * targets) and for the hue-zone variety check. Conversions are unchanged.
 * Every `Math.random()` became an `rng` parameter. `colorDistance` is now
 * `hslDistance` and is not perceptual: use `deltaEOK` for anything the game
 * decides. The harmony helpers and distractor generators were not ported;
 * harmonies are rebuilt on OKLCH in `engine/rounds` (PLAN §2.3).
 */
import type { Rng } from '../rng';

/** h in degrees [0, 360); s and l in percent [0, 100]. */
export type Hsl = { h: number; s: number; l: number };

export const hexToHSL = (hex: string): Hsl => {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }

  return { h: h * 360, s: s * 100, l: l * 100 };
};

export const hslToHex = (h: number, s: number, l: number): string => {
  const sn = s / 100;
  const ln = l / 100;

  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = ln - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };

  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
};

/** A colour near `baseHex`, shifted in H, S and L by up to `variance`-scaled amounts. */
export const generateSimilarColor = (
  rng: Rng,
  baseHex: string,
  variance: number
): string => {
  const hsl = hexToHSL(baseHex);

  const hueShift = (rng() - 0.5) * variance * 2;
  const satShift = (rng() - 0.5) * variance * 0.5;
  const lightShift = (rng() - 0.5) * variance * 0.8;

  const newH = (hsl.h + hueShift + 360) % 360;
  const newS = Math.max(10, Math.min(100, hsl.s + satShift));
  const newL = Math.max(20, Math.min(85, hsl.l + lightShift));

  return hslToHex(newH, newS, newL);
};

/** Weighted Euclidean distance in HSL. Legacy only; not perceptual (PLAN §2.3). */
export const hslDistance = (hex1: string, hex2: string): number => {
  const hsl1 = hexToHSL(hex1);
  const hsl2 = hexToHSL(hex2);

  const hDiff = Math.min(
    Math.abs(hsl1.h - hsl2.h),
    360 - Math.abs(hsl1.h - hsl2.h)
  );
  const sDiff = Math.abs(hsl1.s - hsl2.s);
  const lDiff = Math.abs(hsl1.l - hsl2.l);

  return Math.sqrt(hDiff * hDiff + sDiff * sDiff + lDiff * lDiff);
};

/** Which of `numZones` equal hue sectors the colour falls in. */
export const getHueZone = (hex: string, numZones: number = 6): number => {
  const zoneSize = 360 / numZones;
  return Math.floor(hexToHSL(hex).h / zoneSize) % numZones;
};

/** Zones used least often among `recentColors`. */
export const findLeastUsedZones = (
  recentColors: readonly string[],
  numZones: number = 6
): number[] => {
  const zoneCounts = new Array<number>(numZones).fill(0);
  for (const color of recentColors) {
    const zone = getHueZone(color, numZones);
    zoneCounts[zone] = (zoneCounts[zone] ?? 0) + 1;
  }
  const minCount = Math.min(...zoneCounts);
  return zoneCounts.flatMap((count, index) =>
    count === minCount ? [index] : []
  );
};
