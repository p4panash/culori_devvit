/** Ring colours for the start screen and the How to play pictures. */
import { oklchToHex } from '../../shared/color/oklab';
import { DEFAULT_PALETTE, PALETTES } from '../../shared/config';
import type { Plate, Ring } from '../../shared/types';
import { TOP_HUE } from '../../shared/wheel';

const FALLBACK_RING: Ring = {
  l: PALETTES[DEFAULT_PALETTE]?.ringL ?? 0.72,
  c: PALETTES[DEFAULT_PALETTE]?.ringC ?? 0.12,
};

/** The plate's ring (any harmony round's), or the default palette's. */
export const plateRing = (plate: Plate | null): Ring => {
  for (const r of plate?.rounds ?? []) if (r.kind === 'harmony') return r.ring;
  return FALLBACK_RING;
};

export const ringHex = (ring: Ring, hue: number): string =>
  oklchToHex({ l: ring.l, c: ring.c, h: ((hue % 360) + 360) % 360 });

const norm = (x: number): number => ((x % 360) + 360) % 360;
const hueGap = (a: number, b: number): number => {
  const d = Math.abs(norm(a) - norm(b));
  return Math.min(d, 360 - d);
};

/**
 * `n` evenly spaced ring hues, turned so they sit as far as possible from
 * today's harmony answers: the start screen must never prime them (§9.8).
 */
export const floatingHues = (plate: Plate | null, n: number): number[] => {
  const answers = (plate?.rounds ?? []).flatMap((r) =>
    r.kind === 'harmony' ? [r.socket] : []
  );
  const step = 360 / n;
  let best = 0;
  let bestGap = -1;
  for (let off = 0; off < step; off += 1) {
    let gap = 360;
    for (let i = 0; i < n; i++) {
      for (const a of answers) gap = Math.min(gap, hueGap(TOP_HUE - off - i * step, a));
    }
    if (gap > bestGap) {
      bestGap = gap;
      best = off;
    }
  }
  return Array.from({ length: n }, (_, i) => norm(TOP_HUE - best - i * step));
};

