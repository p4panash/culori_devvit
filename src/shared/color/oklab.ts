/**
 * OKLab and OKLCH (Björn Ottosson, 2020: https://bottosson.github.io/posts/oklab/).
 *
 * All game colours are generated here and emitted as sRGB hex. ΔE_OK is plain
 * Euclidean distance in OKLab; CSS Color 4 treats 0.02 as just noticeable.
 */
import { hexToRgb, rgbToHex, type Rgb } from './hex';

/** L in [0, 1]; a and b roughly in [-0.4, 0.4]. */
export type Oklab = { l: number; a: number; b: number };
/** L in [0, 1]; chroma C ≥ 0; hue h in degrees [0, 360). */
export type Oklch = { l: number; c: number; h: number };

// sRGB transfer function (IEC 61966-2-1).
export const srgbToLinear = (v: number): number =>
  v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);

export const linearToSrgb = (v: number): number =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;

/** Linear-light sRGB → OKLab. */
export const linearRgbToOklab = ({ r, g, b }: Rgb): Oklab => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
};

/** OKLab → linear-light sRGB. May fall outside [0, 1]; see `gamut.ts`. */
export const oklabToLinearRgb = ({ l: L, a, b }: Oklab): Rgb => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  };
};

export const rgbToOklab = ({ r, g, b }: Rgb): Oklab =>
  linearRgbToOklab({
    r: srgbToLinear(r),
    g: srgbToLinear(g),
    b: srgbToLinear(b),
  });

export const oklabToRgb = (lab: Oklab): Rgb => {
  const { r, g, b } = oklabToLinearRgb(lab);
  return { r: linearToSrgb(r), g: linearToSrgb(g), b: linearToSrgb(b) };
};

/** Normalises any angle in degrees to [0, 360). */
export const normalizeHue = (h: number): number => ((h % 360) + 360) % 360;

/** Shortest angular distance between two hues, in [0, 180]. */
export const hueDistance = (h1: number, h2: number): number => {
  const d = Math.abs(normalizeHue(h1) - normalizeHue(h2));
  return Math.min(d, 360 - d);
};

/** Below this chroma the hue is meaningless and reported as 0. */
const ACHROMATIC_C = 1e-7;

export const oklabToOklch = ({ l, a, b }: Oklab): Oklch => {
  const c = Math.hypot(a, b);
  const h =
    c < ACHROMATIC_C ? 0 : normalizeHue((Math.atan2(b, a) * 180) / Math.PI);
  return { l, c, h };
};

export const oklchToOklab = ({ l, c, h }: Oklch): Oklab => {
  const rad = (h * Math.PI) / 180;
  return { l, a: c * Math.cos(rad), b: c * Math.sin(rad) };
};

export const hexToOklab = (hex: string): Oklab => rgbToOklab(hexToRgb(hex));
export const hexToOklch = (hex: string): Oklch => oklabToOklch(hexToOklab(hex));

/**
 * OKLCH → `#RRGGBB`. Out-of-gamut channels are clipped, which distorts the
 * colour; generators must check `isInGamut` first (or use `clampChroma`).
 */
export const oklabToHex = (lab: Oklab): string => rgbToHex(oklabToRgb(lab));
export const oklchToHex = (lch: Oklch): string => oklabToHex(oklchToOklab(lch));

/** ΔE_OK: Euclidean distance in OKLab. */
export const deltaEOK = (x: Oklab, y: Oklab): number =>
  Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);

export const deltaEOKHex = (hex1: string, hex2: string): number =>
  deltaEOK(hexToOklab(hex1), hexToOklab(hex2));

/**
 * ΔE_OK between two hues δ degrees apart at the same L and C: 2·C·sin(δ/2).
 * This is the harmony difficulty dial (PLAN §2.3).
 */
export const hueGapDeltaE = (chroma: number, deltaDeg: number): number =>
  2 * chroma * Math.sin((deltaDeg * Math.PI) / 360);
