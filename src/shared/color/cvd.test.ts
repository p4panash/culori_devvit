import { describe, expect, it } from 'vitest';
import { cvdDeltaE, simulateCvd } from './cvd';
import { deltaEOKHex, hexToOklab } from './oklab';

describe('colour-vision simulation (Machado 2009)', () => {
  it('leaves greys as they are', () => {
    for (const k of ['protan', 'deutan', 'tritan'] as const) {
      const g = simulateCvd('#808080', k);
      const ref = hexToOklab('#808080');
      expect(Math.hypot(g.l - ref.l, g.a - ref.a, g.b - ref.b)).toBeLessThan(0.01);
    }
  });
  it('pulls a red and a green of equal lightness together for red–green deficiency', () => {
    const red = '#B5651D';
    const green = '#6B8E23';
    const normal = deltaEOKHex(red, green);
    expect(cvdDeltaE(red, green, 'deutan')).toBeLessThan(normal / 2);
    expect(cvdDeltaE(red, green, 'protan')).toBeLessThan(normal / 2);
  });
  it('keeps blue and yellow apart for red–green, closer for tritan', () => {
    const blue = '#3060C0';
    const yellow = '#C0B030';
    expect(cvdDeltaE(blue, yellow, 'deutan')).toBeGreaterThan(cvdDeltaE(blue, yellow, 'tritan'));
  });
});
