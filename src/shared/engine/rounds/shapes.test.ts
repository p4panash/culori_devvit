import { describe, expect, it } from 'vitest';
import { hueDistance } from '../../color/oklab';
import { BRIDGE } from './bridge';
import { completions, runOffsets, validPositions } from './shapes';
import { TRIANGLE } from './triangle';

const near = (a: number, b: number): boolean => hueDistance(a, b) < 1e-9;

describe('completions', () => {
  it('bridge: the opposite hue', () => {
    const c = completions(BRIDGE, [30], 10);
    expect(c).toHaveLength(1);
    expect(near(c[0] ?? NaN, 210)).toBe(true);
  });

  it('triangle: the third corner, wrapping past 360', () => {
    const c = completions(TRIANGLE, [300, 60], 10);
    expect(c).toHaveLength(1);
    expect(near(c[0] ?? NaN, 180)).toBe(true);
  });

  it('triangle: nothing completes two corners that are not 120° apart', () => {
    expect(completions(TRIANGLE, [0, 90], 10)).toEqual([]);
  });
});

describe('chip runs', () => {
  it('places the answer at run position p with δ steps', () => {
    expect(runOffsets(4, 0, 20)).toEqual([0, 20, 40, 60]);
    expect(runOffsets(4, 2, 20)).toEqual([-40, -20, 0, 20]);
  });

  it('bridge allows every position at small δ', () => {
    expect(validPositions(BRIDGE, [0], 180, 4, 20)).toEqual([0, 1, 2, 3]);
  });

  it('rejects runs that reach a visible corner (collision)', () => {
    // Triangle socket at 240, corners at 0 and 120: chips must stay inside
    // (120 + δ/2, 360 − δ/2). At δ 48 only the two middle positions fit.
    expect(validPositions(TRIANGLE, [0, 120], 240, 4, 48)).toEqual([1, 2]);
    expect(validPositions(TRIANGLE, [0, 120], 240, 4, 60)).toEqual([]);
  });
});
