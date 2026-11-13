/**
 * Square generator (PLAN §2.3, §9.4): any corner hidden, exactly one chip
 * completes the shape, no mirrored completion, the run stays between the
 * socket's neighbouring corners, and the answer's run position is not fixed
 * by the geometry while δ allows an end chip.
 */
import { describe, expect, it } from 'vitest';
import { HUE_GAP } from '../../config';
import { hueDistance } from '../../color/oklab';
import { createRng, randInt } from '../../rng';
import type { HarmonyRound, Scaffold } from '../../types';
import { generateHarmonyRound } from './harmony';
import { completions, signedOffset, validPositions } from './shapes';
import { SQUARE } from './square';

const near = (a: number, b: number): boolean => hueDistance(a, b) < 1e-9;

/** Run position of the answer: how many chips sit below it in hue. */
const runPosition = (r: HarmonyRound): number =>
  r.choices.filter((c) => signedOffset(r.socket, c.h) < -1e-6).length;

const generate = (
  i: number,
  chipCount: number,
  scaffold: Scaffold,
  target: number
): HarmonyRound => {
  const seed = `square-test:${chipCount}:${scaffold}:${i}`;
  const r = generateHarmonyRound(createRng(seed), {
    slot: 11,
    shape: 'square',
    scaffold,
    target,
    ring: { l: 0.72, c: 0.12 },
    chipCount,
    plateSeed: seed,
  });
  if (r === null) throw new Error(`no square round for ${seed}`);
  return r;
};

describe('square geometry', () => {
  it('has corners 90° apart', () => {
    expect(SQUARE.offsets).toEqual([0, 90, 180, 270]);
  });

  it('completes from any three corners, wrapping past 360', () => {
    for (const hidden of [0, 90, 180, 270]) {
      const known = [0, 90, 180, 270]
        .filter((h) => h !== hidden)
        .map((h) => h + 300);
      const c = completions(SQUARE, known, 10);
      expect(c, `hidden ${hidden}`).toHaveLength(1);
      expect(near(c[0] ?? NaN, hidden + 300)).toBe(true);
    }
  });

  it('nothing completes three corners that are not a square', () => {
    expect(completions(SQUARE, [0, 90, 200], 10)).toEqual([]);
  });

  it('four chips: ends fit up to δ 25.7°, the middle up to 36°, nothing above', () => {
    // Socket 0, neighbours at ±90: the run must stay inside (−90 + δ/2, 90 − δ/2).
    const known = [90, 180, 270];
    expect(validPositions(SQUARE, known, 0, 4, 25)).toEqual([0, 1, 2, 3]);
    expect(validPositions(SQUARE, known, 0, 4, 26)).toEqual([1, 2]);
    expect(validPositions(SQUARE, known, 0, 4, 36)).toEqual([1, 2]);
    expect(validPositions(SQUARE, known, 0, 4, 37)).toEqual([]);
  });

  it('three chips: ends fit up to δ 36°, the middle up to 60°', () => {
    const known = [90, 180, 270];
    expect(validPositions(SQUARE, known, 0, 3, 36)).toEqual([0, 1, 2]);
    expect(validPositions(SQUARE, known, 0, 3, 37)).toEqual([1]);
    expect(validPositions(SQUARE, known, 0, 3, 60)).toEqual([1]);
  });
});

describe('square rounds', () => {
  const cases: [number, Scaffold, number][] = [
    [3, 0, 0.92],
    [3, 0, 0.85],
    [4, 0, 0.92],
    [4, 1, 0.85],
    [4, 1, 0.7],
    [4, 2, 0.65],
    [4, 3, 0.55],
  ];
  const rounds = cases.flatMap(([n, s, t]) =>
    Array.from({ length: 40 }, (_, i) => generate(i, n, s, t))
  );

  it('hide every corner of the square', () => {
    // The square is symmetric under quarter turns, so the hidden index can't
    // be read back from a round. Replay the generator's first two draws
    // (base hue, hidden corner) instead, and check sockets land all round
    // the ring.
    const hidden = new Set<number>();
    const quadrants = new Set<number>();
    for (const [n, s] of cases) {
      for (let i = 0; i < 40; i++) {
        const rng = createRng(`square-test:${n}:${s}:${i}`);
        randInt(rng, 0, 360);
        hidden.add(randInt(rng, 0, SQUARE.offsets.length));
      }
    }
    for (const r of rounds) quadrants.add(Math.floor(r.socket / 90));
    expect([...hidden].sort()).toEqual([0, 1, 2, 3]);
    expect([...quadrants].sort()).toEqual([0, 1, 2, 3]);
  });

  it('keep δ inside 20°–60°, and at most 36° with four chips', () => {
    for (const r of rounds) {
      expect(r.delta).toBeGreaterThanOrEqual(HUE_GAP.min);
      expect(r.delta).toBeLessThanOrEqual(r.choices.length === 4 ? 36 : 60);
    }
  });

  it('have exactly one chip completing the square within δ/2, and no mirror', () => {
    for (const r of rounds) {
      const known = r.corners.map((c) => c.h);
      const valid = completions(SQUARE, known, r.delta / 2);
      // The mirrored square through the same corners is the same square.
      expect(valid).toHaveLength(1);
      const satisfying = r.choices.filter((c) =>
        valid.some((h) => hueDistance(h, c.h) <= r.delta / 2)
      );
      expect(satisfying).toHaveLength(1);
      expect(satisfying[0]).toBe(r.choices[r.answer]);
    }
  });

  it('keep every chip between the socket’s neighbours, δ/2 clear of every corner', () => {
    for (const r of rounds) {
      const room = 90 - r.delta / 2 + 1e-6;
      for (const c of r.choices) {
        expect(Math.abs(signedOffset(r.socket, c.h))).toBeLessThanOrEqual(room);
        for (const k of r.corners) {
          expect(hueDistance(c.h, k.h)).toBeGreaterThanOrEqual(
            r.delta / 2 - 1e-6
          );
        }
      }
    }
  });

  it('do not let spacing reveal the answer’s place in the run (PLAN §9.5)', () => {
    // Where geometry allows every position, δ is solved without knowing the
    // drawn one, so tight runs put the answer at an end about half the time
    // (2 of 4 positions), not almost always as when δ was solved per position.
    const tight = rounds.filter((r) => r.choices.length === 4 && r.delta <= 25);
    const ends = tight.filter((r) => {
      const p = runPosition(r);
      return p === 0 || p === 3;
    }).length;
    expect(tight.length).toBeGreaterThanOrEqual(20);
    expect(ends / tight.length).toBeGreaterThan(0.3);
    expect(ends / tight.length).toBeLessThan(0.7);
  });

  it('put the answer at every run position, ends included', () => {
    // Geometry allows any position up to δ 25.7° (four chips) or 36° (three).
    for (const n of [3, 4]) {
      const mine = rounds.filter((r) => r.choices.length === n);
      const seen = new Set(mine.map(runPosition));
      expect([...seen].sort(), `${n} chips`).toEqual(
        Array.from({ length: n }, (_, i) => i)
      );
    }
  });
});
