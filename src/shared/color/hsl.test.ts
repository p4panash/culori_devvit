/**
 * Legacy colour tests, ported from chromatic-valley@5d2801f
 * `src/__tests__/colorUtils.test.ts` (Jest → Vitest).
 *
 * Changes: the tests import the real module instead of redefining its
 * functions; `colorDistance` is `hslDistance`; `jest.spyOn(Math, 'random')`
 * became an injected `rng` (a constant 0 for the clamping cases, a seeded
 * generator otherwise); `GAME_CONFIG.minColorDistance` (10 in the original)
 * is inlined until `shared/config.ts` exists. Assertions are unchanged.
 */
import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import {
  findLeastUsedZones,
  generateSimilarColor,
  getHueZone,
  hexToHSL,
  hslDistance,
  hslToHex,
} from './hsl';

const LEGACY_MIN_COLOR_DISTANCE = 10;
const zeroRng = () => 0;

describe('hexToHSL', () => {
  it('converts pure red correctly', () => {
    const hsl = hexToHSL('#FF0000');
    expect(hsl.h).toBeCloseTo(0, 0);
    expect(hsl.s).toBeCloseTo(100, 0);
    expect(hsl.l).toBeCloseTo(50, 0);
  });

  it('converts pure green correctly', () => {
    const hsl = hexToHSL('#00FF00');
    expect(hsl.h).toBeCloseTo(120, 0);
    expect(hsl.s).toBeCloseTo(100, 0);
    expect(hsl.l).toBeCloseTo(50, 0);
  });

  it('converts pure blue correctly', () => {
    const hsl = hexToHSL('#0000FF');
    expect(hsl.h).toBeCloseTo(240, 0);
    expect(hsl.s).toBeCloseTo(100, 0);
    expect(hsl.l).toBeCloseTo(50, 0);
  });

  it('converts white correctly', () => {
    const hsl = hexToHSL('#FFFFFF');
    expect(hsl.s).toBeCloseTo(0, 0);
    expect(hsl.l).toBeCloseTo(100, 0);
  });

  it('converts black correctly', () => {
    const hsl = hexToHSL('#000000');
    expect(hsl.s).toBeCloseTo(0, 0);
    expect(hsl.l).toBeCloseTo(0, 0);
  });

  it('converts gray correctly', () => {
    const hsl = hexToHSL('#808080');
    expect(hsl.s).toBeCloseTo(0, 0);
    expect(hsl.l).toBeCloseTo(50, 0);
  });

  it('converts coral from game palette correctly', () => {
    const hsl = hexToHSL('#E8A598');
    expect(hsl.h).toBeGreaterThan(0);
    expect(hsl.h).toBeLessThan(30);
    expect(hsl.s).toBeGreaterThan(40);
    expect(hsl.l).toBeGreaterThan(60);
  });

  it('handles lowercase hex values', () => {
    const hsl = hexToHSL('#ff0000');
    expect(hsl.h).toBeCloseTo(0, 0);
    expect(hsl.s).toBeCloseTo(100, 0);
    expect(hsl.l).toBeCloseTo(50, 0);
  });
});

describe('hslToHex', () => {
  it('converts red HSL to hex correctly', () => {
    expect(hslToHex(0, 100, 50)).toBe('#FF0000');
  });

  it('converts green HSL to hex correctly', () => {
    expect(hslToHex(120, 100, 50)).toBe('#00FF00');
  });

  it('converts blue HSL to hex correctly', () => {
    expect(hslToHex(240, 100, 50)).toBe('#0000FF');
  });

  it('converts white correctly', () => {
    expect(hslToHex(0, 0, 100)).toBe('#FFFFFF');
  });

  it('converts black correctly', () => {
    expect(hslToHex(0, 0, 0)).toBe('#000000');
  });

  it('returns uppercase hex', () => {
    expect(hslToHex(180, 50, 50)).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe('hexToHSL and hslToHex roundtrip', () => {
  const testColors = [
    '#E8A598', // Coral Dream
    '#A8C5B5', // Sage Mist
    '#9EC5E8', // Morning Sky
    '#C5B5D4', // Lavender Haze
    '#E8D5B5', // Sand Dune
    '#FF0000',
    '#00FF00',
    '#0000FF',
  ];

  for (const originalHex of testColors) {
    it(`roundtrips ${originalHex} correctly`, () => {
      const hsl = hexToHSL(originalHex);
      expect(hslToHex(hsl.h, hsl.s, hsl.l).toUpperCase()).toBe(
        originalHex.toUpperCase()
      );
    });
  }
});

describe('hslDistance (was colorDistance)', () => {
  it('returns 0 for identical colors', () => {
    expect(hslDistance('#FF0000', '#FF0000')).toBe(0);
    expect(hslDistance('#E8A598', '#E8A598')).toBe(0);
  });

  it('returns same distance regardless of argument order', () => {
    expect(hslDistance('#FF0000', '#00FF00')).toBeCloseTo(
      hslDistance('#00FF00', '#FF0000'),
      5
    );
  });

  it('identifies very similar colors as close', () => {
    expect(hslDistance('#E8A598', '#E8A599')).toBeLessThan(5);
  });

  it('identifies very different colors as far', () => {
    expect(hslDistance('#FF0000', '#00FF00')).toBeGreaterThan(100);
  });

  it('handles hue wrap-around correctly', () => {
    const hex1 = hslToHex(0, 100, 50);
    const hex2 = hslToHex(359, 100, 50);
    expect(hslDistance(hex1, hex2)).toBeLessThan(5);
  });

  it('case insensitive comparison', () => {
    expect(hslDistance('#ff0000', '#FF0000')).toBe(0);
  });
});

describe('generateSimilarColor', () => {
  it('returns valid hex format', () => {
    expect(generateSimilarColor(createRng('t'), '#E8A598', 30)).toMatch(
      /^#[0-9A-F]{6}$/
    );
  });

  it('generates color within expected distance for low variance', () => {
    const rng = createRng('low');
    for (let i = 0; i < 10; i++) {
      const base = '#E8A598';
      const similar = generateSimilarColor(rng, base, 15);
      expect(hslDistance(base, similar)).toBeLessThan(100);
    }
  });

  it('generates color within expected distance for high variance', () => {
    const rng = createRng('high');
    for (let i = 0; i < 10; i++) {
      expect(generateSimilarColor(rng, '#E8A598', 60)).toMatch(
        /^#[0-9A-F]{6}$/
      );
    }
  });

  it('clamps saturation within 10-100', () => {
    const resultHsl = hexToHSL(generateSimilarColor(zeroRng, '#808080', 100));
    expect(resultHsl.s).toBeCloseTo(10, 0);
    expect(resultHsl.s).toBeLessThanOrEqual(100);
  });

  it('clamps lightness within 20-85', () => {
    const resultHsl = hexToHSL(generateSimilarColor(zeroRng, '#000000', 100));
    expect(resultHsl.l).toBeGreaterThanOrEqual(20);
    expect(resultHsl.l).toBeLessThanOrEqual(85);
  });

  it('handles hue wrap-around', () => {
    const resultHsl = hexToHSL(generateSimilarColor(zeroRng, '#FF0000', 100));
    expect(resultHsl.h).toBeGreaterThanOrEqual(0);
    expect(resultHsl.h).toBeLessThan(360);
  });

  it('produces different colors on consecutive calls', () => {
    const rng = createRng('consecutive');
    const results = new Set<string>();
    for (let i = 0; i < 20; i++)
      results.add(generateSimilarColor(rng, '#E8A598', 30));
    expect(results.size).toBeGreaterThan(10);
  });
});

describe('hslDistance game-specific scenarios', () => {
  it('minColorDistance threshold works for distinct colors', () => {
    expect(hslDistance('#E8A598', '#A8C5B5')).toBeGreaterThan(
      LEGACY_MIN_COLOR_DISTANCE
    );
  });

  it('similar palette colors can be distinguished', () => {
    expect(hslDistance('#E8A598', '#F4C4B4')).toBeGreaterThan(5);
  });
});

// New: the hue-zone helpers had no tests in the original.
describe('hue zones', () => {
  it('places primaries in the expected sixths', () => {
    expect(getHueZone('#FF0000')).toBe(0);
    expect(getHueZone('#00FF00')).toBe(2);
    expect(getHueZone('#0000FF')).toBe(4);
  });

  it('finds the least used zones', () => {
    expect(findLeastUsedZones(['#FF0000', '#00FF00', '#0000FF'])).toEqual([
      1, 3, 5,
    ]);
    expect(findLeastUsedZones([])).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
