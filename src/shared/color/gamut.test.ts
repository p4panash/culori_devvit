import { describe, expect, it } from 'vitest';
import { clampChroma, isInGamut, maxChroma, ringMaxChroma } from './gamut';
import { hexToOklch } from './oklab';

describe('isInGamut', () => {
  it('accepts every sRGB primary and the extremes', () => {
    for (const hex of [
      '#FF0000',
      '#00FF00',
      '#0000FF',
      '#FFFFFF',
      '#000000',
      '#808080',
    ]) {
      expect(isInGamut(hexToOklch(hex))).toBe(true);
    }
  });

  it('rejects chroma beyond what sRGB can show', () => {
    expect(isInGamut({ l: 0.72, c: 0.3, h: 150 })).toBe(false);
    expect(isInGamut({ l: 0.5, c: 0.4, h: 0 })).toBe(false);
  });
});

describe('maxChroma', () => {
  it('finds the edge: just inside is in, just outside is out', () => {
    for (const h of [0, 60, 110, 200, 265, 330]) {
      const c = maxChroma(0.72, h);
      expect(isInGamut({ l: 0.72, c: c - 1e-4, h })).toBe(true);
      expect(isInGamut({ l: 0.72, c: c + 1e-3, h })).toBe(false);
    }
  });

  it('is zero at black and white', () => {
    expect(maxChroma(0, 40)).toBe(0);
    expect(maxChroma(1, 40)).toBe(0);
  });

  it('reaches the red primary at its own hue and lightness', () => {
    const red = hexToOklch('#FF0000');
    expect(maxChroma(red.l, red.h)).toBeCloseTo(red.c, 3);
  });
});

describe('the game ring (PLAN §2.3)', () => {
  it('L 0.72, C 0.12 is fully in gamut at every hue', () => {
    for (let h = 0; h < 360; h += 0.5) {
      expect(isInGamut({ l: 0.72, c: 0.12, h })).toBe(true);
    }
  });

  // The plan first said 0.118 and 0.126; measured here and corrected in PLAN §2.3.
  // The limiting hue is cyan, about h 200.
  it('widest full ring is about 0.119 at L 0.70, 0.122 at L 0.72 and 0.127 at L 0.75', () => {
    expect(ringMaxChroma(0.7, 0.25)).toBeCloseTo(0.119, 3);
    expect(ringMaxChroma(0.72, 0.25)).toBeCloseTo(0.1224, 3);
    expect(ringMaxChroma(0.75, 0.25)).toBeCloseTo(0.1275, 3);
  });
});

describe('clampChroma', () => {
  it('leaves in-gamut colours alone and pulls others to the edge', () => {
    const inside = { l: 0.72, c: 0.1, h: 40 };
    expect(clampChroma(inside)).toEqual(inside);
    const clamped = clampChroma({ l: 0.72, c: 0.3, h: 150 });
    expect(clamped.c).toBeLessThan(0.3);
    expect(isInGamut(clamped)).toBe(true);
  });
});
