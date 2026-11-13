import { describe, expect, it } from 'vitest';
import { describeMiss, nearestName } from './describe';
import { oklabToHex, hexToOklab, deltaEOKHex } from './oklab';

/** A colour moved from `hex` along OKLab axes. */
const shift = (hex: string, dl: number, da: number, db: number): string => {
  const g = hexToOklab(hex);
  return oklabToHex({ l: g.l + dl, a: g.a + da, b: g.b + db });
};

const GREY = '#8a8a8a';

describe('describeMiss', () => {
  it('names a single axis in each direction', () => {
    expect(describeMiss(GREY, shift(GREY, 0.03, 0, 0))).toMatch(/ lighter$/);
    expect(describeMiss(GREY, shift(GREY, -0.03, 0, 0))).toMatch(/ darker$/);
    expect(describeMiss(GREY, shift(GREY, 0, 0.03, 0))).toMatch(/ redder$/);
    expect(describeMiss(GREY, shift(GREY, 0, -0.03, 0))).toMatch(/ greener$/);
    expect(describeMiss(GREY, shift(GREY, 0, 0, 0.03))).toMatch(/ yellower$/);
    expect(describeMiss(GREY, shift(GREY, 0, 0, -0.03))).toMatch(/ bluer$/);
  });

  it('names two axes, the larger first, when both are big', () => {
    expect(describeMiss(GREY, shift(GREY, 0.04, 0, 0.03))).toMatch(
      / lighter and yellower$/
    );
    expect(describeMiss(GREY, shift(GREY, 0.03, 0, 0.04))).toMatch(
      / yellower and lighter$/
    );
  });

  it('drops an axis under 55% of the largest', () => {
    expect(describeMiss(GREY, shift(GREY, 0.04, 0, 0.02))).toMatch(
      / lighter$/
    );
  });

  it('never names more than two axes', () => {
    const words = describeMiss(GREY, shift(GREY, 0.03, 0.03, 0.03));
    expect(words.split(' and ')).toHaveLength(2);
  });

  it('says "more purple" for redder and bluer together', () => {
    expect(describeMiss(GREY, shift(GREY, 0, 0.03, -0.03))).toMatch(
      / more purple$/
    );
  });

  it('picks the size word from ΔE_OK', () => {
    const touch = shift(GREY, 0.03, 0, 0);
    const bit = shift(GREY, 0.07, 0, 0);
    const clearly = shift(GREY, 0.15, 0, 0);
    expect(deltaEOKHex(GREY, touch)).toBeLessThanOrEqual(0.045);
    expect(describeMiss(GREY, touch)).toMatch(/^A touch /);
    expect(describeMiss(GREY, bit)).toMatch(/^A bit /);
    expect(describeMiss(GREY, clearly)).toMatch(/^Clearly /);
  });

  it('handles identical colours', () => {
    expect(describeMiss(GREY, GREY)).toBe('The same colour');
  });
});

describe('nearestName', () => {
  const pool = [
    { hex: '#808080', name: 'Grey' },
    { hex: '#8a8a8a', name: 'Exact' },
  ];

  it('returns the closest name within the limit', () => {
    expect(nearestName('#8a8a8a', 0.05, pool)?.name).toBe('Exact');
  });

  it('returns null when nothing is close enough', () => {
    expect(nearestName('#ff0000', 0.05, pool)).toBeNull();
  });

  it('uses the named pool by default', () => {
    // Sky Blue is a pool colour (Plate № 1, round 1).
    expect(nearestName('#87CEEB')?.dE).toBe(0);
  });
});
