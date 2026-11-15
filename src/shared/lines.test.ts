import { describe, expect, test } from 'vitest';
import { LINES, bandFor, resultLine } from './lines';

describe('result lines', () => {
  test('bands cover every lit count', () => {
    expect([0, 4, 5, 7, 8, 9, 10, 11, 12].map(bandFor)).toEqual([
      'low',
      'low',
      'middle',
      'middle',
      'good',
      'good',
      'ten',
      'eleven',
      'perfect',
    ]);
  });

  test('about 40 lines, all distinct and short', () => {
    const all = Object.values(LINES).flat();
    expect(all.length).toBeGreaterThanOrEqual(36);
    expect(new Set(all).size).toBe(all.length);
    for (const line of all) expect(line.length).toBeLessThanOrEqual(64);
  });

  test('everyone in a band sees the same line on a plate; it changes by plate', () => {
    expect(resultLine(14, 10)).toBe(resultLine(14, 10));
    const days = new Set(
      Array.from({ length: 7 }, (_, n) => resultLine(n + 1, 10))
    );
    expect(days.size).toBe(7);
    expect(resultLine(-3, 12)).not.toBe('');
  });
});
