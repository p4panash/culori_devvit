/**
 * sRGB gamut checks for OKLab/OKLCH colours.
 *
 * The validator rejects any colour that would clip, so the hex shown on screen
 * is the colour the engine reasoned about.
 */
import {
  oklabToLinearRgb,
  oklchToOklab,
  type Oklab,
  type Oklch,
} from './oklab';

/** Tolerance on linear channels, so values like 1.0000000002 still count. */
export const GAMUT_EPSILON = 1e-6;

const inUnit = (v: number, eps: number): boolean => v >= -eps && v <= 1 + eps;

export const isInGamutLab = (
  lab: Oklab,
  eps: number = GAMUT_EPSILON
): boolean => {
  const { r, g, b } = oklabToLinearRgb(lab);
  return inUnit(r, eps) && inUnit(g, eps) && inUnit(b, eps);
};

export const isInGamut = (lch: Oklch, eps: number = GAMUT_EPSILON): boolean =>
  isInGamutLab(oklchToOklab(lch), eps);

/** Largest chroma at (L, h) that stays in sRGB, by bisection to ~1e-6. */
export const maxChroma = (l: number, h: number): number => {
  if (l <= 0 || l >= 1) return 0;
  let lo = 0;
  let hi = 0.5;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (isInGamut({ l, c: mid, h }, 0)) lo = mid;
    else hi = mid;
  }
  return lo;
};

/**
 * Largest chroma that is in gamut at every hue for lightness L: the radius of
 * the widest full ring at that lightness. Samples every `stepDeg` degrees.
 */
export const ringMaxChroma = (l: number, stepDeg: number = 1): number => {
  let min = Infinity;
  for (let h = 0; h < 360; h += stepDeg) {
    min = Math.min(min, maxChroma(l, h));
  }
  return min;
};

/** Same L and h, chroma reduced until in gamut. */
export const clampChroma = (lch: Oklch): Oklch =>
  isInGamut(lch) ? lch : { ...lch, c: maxChroma(lch.l, lch.h) };
