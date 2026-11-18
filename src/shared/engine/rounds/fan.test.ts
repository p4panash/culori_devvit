/**
 * Fan generator (PLAN §2.3, §9.52): three hues 45° apart, only an end
 * hidden, exactly one chip completes the fan, the continuation past the
 * other end (the mirror) is never a chip, the run never crosses into the
 * fan, and the answer is not always the chip nearest it.
 */
import { describe, expect, it } from 'vitest';
import { hueDistance } from '../../color/oklab';
import { createRng } from '../../rng';
import type { HarmonyRound, Scaffold } from '../../types';
import { FAN } from './fan';
import { generateHarmonyRound } from './harmony';
import { completions, gapFor, signedOffset, validPositions } from './shapes';

const near = (a: number, b: number): boolean => hueDistance(a, b) < 1e-9;

const generate = (i: number, chipCount: number, scaffold: Scaffold, target: number): HarmonyRound => {
  const seed = `fan-test:${chipCount}:${scaffold}:${i}`;
  const r = generateHarmonyRound(createRng(seed), {
    slot: 11,
    shape: 'fan',
    scaffold,
    target,
    ring: { l: 0.72, c: 0.12 },
    chipCount,
    plateSeed: seed,
  });
  if (r === null) throw new Error(`no fan round for ${seed}`);
  return r;
};

describe('fan geometry', () => {
  it('has corners 45° apart, an end hidden, chips 20°–30° apart', () => {
    expect(FAN.offsets).toEqual([0, 45, 90]);
    expect(FAN.hideable).toEqual([0, 2]);
    expect(gapFor(FAN)).toEqual({ min: 20, max: 30 });
  });

  it('two neighbouring corners complete at either end, wrapping past 360', () => {
    const c = completions(FAN, [340, 25], 5);
    expect(c).toHaveLength(2);
    expect(c.some((h) => near(h, 70))).toBe(true);
    expect(c.some((h) => near(h, 295))).toBe(true);
  });

  it('nothing completes two corners that are not a fan step apart', () => {
    expect(completions(FAN, [0, 60], 5)).toEqual([]);
  });

  it('four chips: the answer is the nearest or the next up to δ 30°, only the nearest above', () => {
    // Socket 0, corners at 45 and 90: chips may not reach within δ/2 of 45.
    expect(validPositions(FAN, [45, 90], 0, 4, 20)).toEqual([2, 3]);
    expect(validPositions(FAN, [45, 90], 0, 4, 30)).toEqual([2, 3]);
    expect(validPositions(FAN, [45, 90], 0, 4, 31)).toEqual([3]);
  });
});

describe('fan rounds', () => {
  const cases: [number, Scaffold, number][] = [
    [3, 0, 0.92],
    [4, 0, 0.92],
    [4, 1, 0.85],
    [4, 1, 0.75],
    [4, 2, 0.65],
    [4, 3, 0.55],
  ];
  const rounds = cases.flatMap(([n, s, t]) => Array.from({ length: 40 }, (_, i) => generate(i, n, s, t)));

  it('hide only an end: the corners are one fan step apart', () => {
    for (const r of rounds) {
      const [a, b] = r.corners.map((c) => c.h);
      expect(hueDistance(a ?? 0, b ?? 0)).toBeCloseTo(45, 3);
      const d = Math.min(hueDistance(r.socket, a ?? 0), hueDistance(r.socket, b ?? 0));
      expect(d).toBeCloseTo(45, 0);
    }
  });

  it('keep δ inside 20°–30°', () => {
    for (const r of rounds) {
      expect(r.delta).toBeGreaterThanOrEqual(20);
      expect(r.delta).toBeLessThanOrEqual(30);
    }
  });

  it('have exactly one chip completing the fan, never the other end', () => {
    for (const r of rounds) {
      const valid = completions(FAN, r.corners.map((c) => c.h), r.delta / 2);
      expect(valid).toHaveLength(2);
      const satisfying = r.choices.filter((c) => valid.some((h) => hueDistance(h, c.h) <= r.delta / 2));
      expect(satisfying).toEqual([r.choices[r.answer]]);
    }
  });

  it('keep every chip outside the fan, δ/2 clear of every corner', () => {
    for (const r of rounds) {
      for (const c of r.choices) {
        for (const k of r.corners) {
          expect(hueDistance(c.h, k.h)).toBeGreaterThanOrEqual(r.delta / 2 - 1e-6);
        }
        // Outside: no chip sits between the two corners.
        const [a, b] = r.corners.map((k) => k.h);
        const span = signedOffset(a ?? 0, b ?? 0);
        const at = signedOffset(a ?? 0, c.h);
        expect(Math.sign(at) === Math.sign(span) && Math.abs(at) < Math.abs(span)).toBe(false);
      }
    }
  });

  it('do not always make the answer the chip nearest the fan', () => {
    const nearest = (r: HarmonyRound): boolean => {
      const far = (h: number) => Math.min(...r.corners.map((k) => hueDistance(h, k.h)));
      const best = Math.min(...r.choices.map((c) => far(c.h)));
      return far(r.socket) <= best + 1e-6;
    };
    const share = rounds.filter((r) => r.choices.length === 4).filter(nearest).length / rounds.filter((r) => r.choices.length === 4).length;
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.7);
  });
});
