import { describe, expect, it } from 'vitest';
import { hexToOklab, oklchToOklab } from '../color/oklab';
import { createRng } from '../rng';
import {
  colourSigma,
  createGaussian,
  simulateHarmony,
  simulateMatch,
} from './observer';

describe('gaussian', () => {
  it('has mean ≈ 0 and sd ≈ 1', () => {
    const g = createGaussian(createRng('gauss'));
    const xs = Array.from({ length: 20000 }, () => g());
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(
      xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length
    );
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(sd - 1)).toBeLessThan(0.03);
  });
});

describe('simulated observer', () => {
  const goal = hexToOklab('#8FA3C7');

  it('per-axis σ is the 0.025 RMS radius over three axes', () => {
    expect(colourSigma()).toBeCloseTo(0.025 / Math.sqrt(3), 10);
  });

  it('is deterministic for a seed', () => {
    const chips = [goal, { ...goal, l: goal.l + 0.04 }];
    const a = simulateMatch(goal, chips, 0, 500, createRng('x'));
    const b = simulateMatch(goal, chips, 0, 500, createRng('x'));
    expect(a).toBe(b);
  });

  it('guesses at chance between identical chips', () => {
    const p = simulateMatch(
      goal,
      [goal, goal, goal, goal],
      0,
      8000,
      createRng('id')
    );
    expect(p).toBeGreaterThan(0.22);
    expect(p).toBeLessThan(0.28);
  });

  it('never misses a wildly different distractor, and success rises with ΔE', () => {
    const at = (d: number): number =>
      simulateMatch(
        goal,
        [goal, { ...goal, a: goal.a + d }],
        0,
        4000,
        createRng('d')
      );
    expect(at(0.3)).toBe(1);
    expect(at(0.02)).toBeLessThan(at(0.04));
    expect(at(0.04)).toBeLessThan(at(0.08));
  });

  it('harmony success falls as the scaffold hides more of the ring, then holds from S2', () => {
    const ring = { l: 0.72, c: 0.12 };
    const chips = [200, 170, 230, 260].map((h) => oklchToOklab({ ...ring, h }));
    const at = (s: 0 | 1 | 2 | 3 | 4): number =>
      simulateHarmony(ring, 200, chips, 0, s, 4000, createRng('h'));
    expect(at(0)).toBeGreaterThan(at(1));
    expect(at(1)).toBeGreaterThan(at(2));
    // S3 and S4 draw the whole shape like S2 (§9.69, §9.70), so the default
    // player reads them alike until the Sunday refit says otherwise (§9.80).
    expect(at(3)).toBe(at(2));
    expect(at(4)).toBe(at(2));
  });
});
