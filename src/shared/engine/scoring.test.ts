import { describe, expect, it } from 'vitest';
import {
  MAX_SCORE,
  multiplierTenths,
  quickBonus,
  roundPoints,
  scoreRun,
} from './scoring';
import { ROUND_COUNT } from '../config';

const fast = { correct: true, ms: 2000 };
const miss = { correct: false, ms: 2000 };

describe('quick bonus (PLAN §2.6)', () => {
  it('is +50 up to 5 s, falls linearly, and is 0 from 15 s', () => {
    expect(quickBonus(400)).toBe(50);
    expect(quickBonus(5000)).toBe(50);
    expect(quickBonus(5001)).toBe(50);
    expect(quickBonus(10000)).toBe(25);
    expect(quickBonus(14999)).toBe(0);
    expect(quickBonus(15000)).toBe(0);
    expect(quickBonus(60000)).toBe(0);
  });

  it('is withheld for rounds answered in under 400 ms', () => {
    expect(quickBonus(399)).toBe(0);
    expect(roundPoints({ correct: true, ms: 100 }, 0, 1).points).toBe(100);
  });

  it('is never more for a slower answer', () => {
    for (let ms = 400; ms < 16000; ms += 100) {
      expect(quickBonus(ms + 100)).toBeLessThanOrEqual(quickBonus(ms));
    }
  });
});

describe('run multiplier', () => {
  it('starts at ×1.0, rises by 0.1 per consecutive correct, caps at ×2.0', () => {
    expect(multiplierTenths(0)).toBe(10);
    expect(multiplierTenths(1)).toBe(11);
    expect(multiplierTenths(10)).toBe(20);
    expect(multiplierTenths(50)).toBe(20);
  });

  it('resets to ×1.0 after a miss', () => {
    const run = scoreRun([fast, fast, fast, miss, fast]);
    expect(run.rounds.map((r) => r.multiplierTenths)).toEqual([
      10, 11, 12, 13, 10,
    ]);
    expect(run.rounds[3]?.points).toBe(0);
    expect(run.rounds[4]?.points).toBe(150);
    expect(run.nextMultiplierTenths).toBe(11);
  });

  it('a miss costs more than its own round', () => {
    const clean = scoreRun(Array.from({ length: ROUND_COUNT }, () => fast));
    const missSixth = scoreRun(
      Array.from({ length: ROUND_COUNT }, (_, i) => (i === 5 ? miss : fast))
    ).score;
    const sixthWorth = clean.rounds[5]?.points ?? 0;
    expect(clean.score - missSixth).toBeGreaterThan(sixthWorth);
  });
});

describe('score', () => {
  it('maximum is 4,275: sixteen correct within 5 s; 3,075 on a 12-round plate', () => {
    expect(MAX_SCORE).toBe(4275);
    expect(scoreRun(Array.from({ length: 16 }, () => fast)).score).toBe(4275);
    expect(scoreRun(Array.from({ length: 12 }, () => fast), 12).score).toBe(3075);
  });

  it('counts the finale double', () => {
    expect(roundPoints(fast, 0, 16).points).toBe(300);
    expect(roundPoints(fast, 0, 15).points).toBe(150);
    expect(roundPoints(fast, 0, 12, 12).points).toBe(300);
    expect(roundPoints(miss, 5, 12).points).toBe(0);
  });

  it('is 0 with nothing lit, and totals lit and time', () => {
    const run = scoreRun(
      Array.from({ length: 12 }, () => ({ correct: false, ms: 5000 }))
    );
    expect(run.score).toBe(0);
    expect(run.lit).toBe(0);
    expect(run.ms).toBe(60000);
  });

  it('gives integer points for every multiplier and time', () => {
    for (let streak = 0; streak <= 12; streak++) {
      for (let ms = 0; ms <= 16000; ms += 250) {
        const p = roundPoints({ correct: true, ms }, streak, 1).points;
        expect(Number.isInteger(p)).toBe(true);
      }
    }
  });
});
