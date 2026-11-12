import { describe, expect, it } from 'vitest';
import { createRng, randInt } from '../rng';
import { hexToRgb, rgbToHex } from './hex';
import {
  deltaEOK,
  deltaEOKHex,
  hexToOklab,
  hexToOklch,
  hueDistance,
  hueGapDeltaE,
  normalizeHue,
  oklchToHex,
  oklchToOklab,
} from './oklab';

/**
 * Reference OKLab values for the sRGB primaries and white, as published in
 * CSS Color 4 sample code and the culori/colorjs libraries.
 */
const REFERENCE: Record<string, [number, number, number]> = {
  '#FFFFFF': [1.0, 0.0, 0.0],
  '#000000': [0.0, 0.0, 0.0],
  '#FF0000': [0.627955, 0.224863, 0.125846],
  '#00FF00': [0.86644, -0.233888, 0.179498],
  '#0000FF': [0.452014, -0.032457, -0.311528],
};

const channelDiff = (hex1: string, hex2: string): number => {
  const a = hexToRgb(hex1);
  const b = hexToRgb(hex2);
  return Math.max(
    Math.abs(a.r - b.r),
    Math.abs(a.g - b.g),
    Math.abs(a.b - b.b)
  );
};

describe('hex parsing', () => {
  it('rejects anything but #RRGGBB', () => {
    for (const bad of ['FF0000', '#F00', '#GG0000', '#FF00000', '']) {
      expect(() => hexToRgb(bad)).toThrow();
    }
  });

  it('formats uppercase and clamps', () => {
    expect(rgbToHex({ r: 1.2, g: -0.1, b: 0.5 })).toBe('#FF0080');
  });
});

describe('OKLab reference values', () => {
  for (const [hex, [l, a, b]] of Object.entries(REFERENCE)) {
    it(`converts ${hex}`, () => {
      const lab = hexToOklab(hex);
      expect(lab.l).toBeCloseTo(l, 4);
      expect(lab.a).toBeCloseTo(a, 4);
      expect(lab.b).toBeCloseTo(b, 4);
    });
  }

  it('greys are achromatic with hue 0', () => {
    const lch = hexToOklch('#808080');
    expect(lch.c).toBeLessThan(1e-6);
    expect(lch.h).toBe(0);
  });
});

describe('hex ↔ OKLCH round trip', () => {
  it('returns every channel within 1/255 for 10,000 random colours', () => {
    const rng = createRng('roundtrip');
    for (let i = 0; i < 10_000; i++) {
      const hex = rgbToHex({
        r: randInt(rng, 0, 256) / 255,
        g: randInt(rng, 0, 256) / 255,
        b: randInt(rng, 0, 256) / 255,
      });
      const back = oklchToHex(hexToOklch(hex));
      expect(channelDiff(hex, back)).toBeLessThanOrEqual(1 / 255 + 1e-12);
    }
  });

  it('is exact for the primaries, secondaries and the legacy palette', () => {
    for (const hex of [
      '#FF0000',
      '#00FF00',
      '#0000FF',
      '#FFFF00',
      '#00FFFF',
      '#FF00FF',
      '#E8A598',
      '#A8C5B5',
      '#9EC5E8',
    ]) {
      expect(oklchToHex(hexToOklch(hex))).toBe(hex);
    }
  });
});

describe('deltaEOK', () => {
  it('is zero for identical colours and symmetric', () => {
    expect(deltaEOKHex('#E8A598', '#e8a598')).toBe(0);
    expect(deltaEOKHex('#FF0000', '#0000FF')).toBeCloseTo(
      deltaEOKHex('#0000FF', '#FF0000'),
      12
    );
  });

  it('is 1 between black and white', () => {
    expect(deltaEOKHex('#000000', '#FFFFFF')).toBeCloseTo(1, 4);
  });

  it('matches distances computed from the reference coordinates', () => {
    const ref = (hex: string) => {
      const v = REFERENCE[hex];
      if (!v) throw new Error(hex);
      return { l: v[0], a: v[1], b: v[2] };
    };
    const pairs: [string, string][] = [
      ['#FF0000', '#00FF00'], // 0.5198
      ['#FF0000', '#0000FF'], // 0.5371
      ['#00FF00', '#0000FF'], // 0.6734
    ];
    for (const [x, y] of pairs) {
      expect(deltaEOKHex(x, y)).toBeCloseTo(deltaEOK(ref(x), ref(y)), 5);
    }
    expect(deltaEOK(ref('#FF0000'), ref('#00FF00'))).toBeCloseTo(0.5198, 4);
  });

  it('agrees with 2·C·sin(δ/2) for hues on a ring (PLAN §2.3 table)', () => {
    const expected: [number, number][] = [
      [15, 0.031],
      [20, 0.042],
      [30, 0.062],
      [45, 0.092],
      [60, 0.12],
    ];
    for (const [delta, de] of expected) {
      const a = oklchToOklab({ l: 0.72, c: 0.12, h: 40 });
      const b = oklchToOklab({ l: 0.72, c: 0.12, h: 40 + delta });
      expect(deltaEOK(a, b)).toBeCloseTo(hueGapDeltaE(0.12, delta), 12);
      expect(hueGapDeltaE(0.12, delta)).toBeCloseTo(de, 3);
    }
  });
});

describe('hue helpers', () => {
  it('normalises angles', () => {
    expect(normalizeHue(-30)).toBe(330);
    expect(normalizeHue(720)).toBe(0);
  });

  it('measures the short way round', () => {
    expect(hueDistance(350, 10)).toBe(20);
    expect(hueDistance(0, 180)).toBe(180);
  });
});
