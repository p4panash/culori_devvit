import { describe, expect, it } from 'vitest';
import { generatePlate } from './plate';
import { prologueDay, prologueRounds } from './prologue';
import { validateRound } from './validate';
import type { Weekday } from '../types';

const WEEK: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

describe('prologue (§9.55)', () => {
  it('runs on Friday, Saturday and Sunday only', () => {
    expect(WEEK.map(prologueDay)).toEqual([false, false, false, false, true, true, true]);
  });

  it('is two chips, then four, then the week’s shape at S0 with three', () => {
    for (const date of ['2026-11-27', '2026-12-05', '2026-12-13', '2026-12-20']) {
      const plate = generatePlate(date);
      const rounds = prologueRounds(plate);
      expect(rounds, date).not.toBeNull();
      const [a, b, c] = rounds ?? [];
      expect([a?.kind, a?.choices.length]).toEqual(['match', 2]);
      expect([b?.kind, b?.choices.length]).toEqual(['match', 4]);
      expect(c?.kind === 'harmony' && [c.shape, c.scaffold, c.choices.length]).toEqual([plate.shape, 0, 3]);
      // Easy and fair: the first all but certain, every round valid, none
      // from the plate. (The predicted check needs the attempt's own seed.)
      expect(a?.predicted).toBeGreaterThan(0.95);
      const hexes = new Set(plate.rounds.map((r) => r.choices[r.answer]?.hex));
      for (const r of rounds ?? []) {
        expect(validateRound(r, `prologue:${date}:0`).filter((i) => i.level === 'error' && i.check !== 'predicted')).toEqual([]);
        expect(hexes.has(r.choices[r.answer]?.hex)).toBe(false);
      }
    }
  });
});
