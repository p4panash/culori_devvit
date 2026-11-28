/**
 * Colour-vision deficiency simulation (PLAN §3.3, M11): Machado, Oliveira
 * and Fernandes 2009, full severity (1.0), applied in linear sRGB. Used by
 * the validator to measure how far apart a match round's chips stay for a
 * protan, deutan or tritan player.
 */
import { hexToRgb, type Rgb } from './hex';
import { linearRgbToOklab, srgbToLinear, type Oklab } from './oklab';

export type Cvd = 'protan' | 'deutan' | 'tritan';

export const CVD_KINDS: readonly Cvd[] = ['protan', 'deutan', 'tritan'];

type Matrix = readonly [readonly number[], readonly number[], readonly number[]];

/** Severity 1.0 matrices from Machado et al. 2009, Table 1. */
const MACHADO: Record<Cvd, Matrix> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

const row = (m: readonly number[], v: Rgb): number =>
  (m[0] ?? 0) * v.r + (m[1] ?? 0) * v.g + (m[2] ?? 0) * v.b;

/** A colour as a player with that deficiency sees it, in OKLab. */
export const simulateCvd = (hex: string, kind: Cvd): Oklab => {
  const s = hexToRgb(hex);
  const lin: Rgb = { r: srgbToLinear(s.r), g: srgbToLinear(s.g), b: srgbToLinear(s.b) };
  const [m0, m1, m2] = MACHADO[kind];
  return linearRgbToOklab({ r: clamp01(row(m0, lin)), g: clamp01(row(m1, lin)), b: clamp01(row(m2, lin)) });
};

/** ΔE OK between two colours as that player sees them. */
export const cvdDeltaE = (a: string, b: string, kind: Cvd): number => {
  const p = simulateCvd(a, kind);
  const q = simulateCvd(b, kind);
  return Math.hypot(p.l - q.l, p.a - q.a, p.b - q.b);
};
