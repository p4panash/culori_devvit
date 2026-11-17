import { describe, expect, test } from 'vitest';
import { LINES, bandFor, resultLine } from './lines';

describe('result lines', () => {
  test('bands cover every lit count, for 16 rounds and for 12 (plates before v3)', () => {
    expect([0, 6, 7, 10, 11, 13, 14, 15, 16].map((n) => bandFor(n, 16))).toEqual([
      'low', 'low', 'middle', 'middle', 'good', 'good', 'twoOff', 'oneOff', 'perfect',
    ]);
    expect([0, 4, 5, 7, 8, 9, 10, 11, 12].map((n) => bandFor(n, 12))).toEqual([
      'low', 'low', 'middle', 'middle', 'good', 'good', 'twoOff', 'oneOff', 'perfect',
    ]);
  });

  test('about 40 lines, all distinct and short, none naming a number of rounds', () => {
    const all = Object.values(LINES).flat();
    expect(all.length).toBeGreaterThanOrEqual(36);
    expect(new Set(all).size).toBe(all.length);
    for (const line of all) {
      expect(line.length).toBeLessThanOrEqual(64);
      expect(line).not.toMatch(/\b(twelve|eleven|ten|twelfth|sixteen|fifteen|fourteen)\b/i);
    }
  });

  test('everyone in a band sees the same line on a plate; it changes by plate', () => {
    expect(resultLine(14, 14, 16)).toBe(resultLine(14, 14, 16));
    const days = new Set(Array.from({ length: 7 }, (_, n) => resultLine(n + 1, 14, 16)));
    expect(days.size).toBe(7);
    expect(resultLine(-3, 16, 16)).not.toBe('');
  });
});
