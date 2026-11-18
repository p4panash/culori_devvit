import { describe, expect, it } from 'vitest';
import { generatePlate } from './engine/plate';
import { addDays } from './engine/calendar';
import type { HarmonyRound } from './types';
import {
  CENTRE,
  FOG_MIN_DEG,
  RING_R,
  TOP_HUE,
  fogHalfWidth,
  fogOpacity,
  outlineLength,
  pathOrder,
  perimeterOrder,
  placedOutline,
  ringPoint,
  rowOrder,
  shapeOutline,
  trayOrder,
} from './wheel';

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

describe('ringPoint', () => {
  it('puts yellow at 12 and runs warm colours clockwise', () => {
    const top = ringPoint(TOP_HUE);
    expect(near(top.x, CENTRE) && near(top.y, CENTRE - RING_R)).toBe(true);
    // 90° lower in hue is a quarter turn clockwise: 3 o'clock.
    const right = ringPoint(TOP_HUE - 90);
    expect(near(right.x, CENTRE + RING_R) && near(right.y, CENTRE)).toBe(true);
  });
});

describe('shape outline', () => {
  it('walks the square without a bow-tie when a middle corner is hidden', () => {
    // Corners 10, 190, 280 and the socket at 100: corners-then-socket order
    // would cross; hue order is the perimeter.
    expect(perimeterOrder([10, 190, 280, 100])).toEqual([10, 100, 190, 280]);
    const { points, closed } = shapeOutline([10, 190, 280], 100, false);
    expect(closed).toBe(true);
    expect(points).toHaveLength(4);
    // A square inscribed in radius R has perimeter 4·R·√2.
    expect(outlineLength(points, true)).toBeCloseTo(4 * RING_R * Math.SQRT2, 6);
  });

  it('leaves out the socket edges when open (S3)', () => {
    const { points, closed } = shapeOutline([0, 120], 240, true);
    expect(closed).toBe(false);
    expect(points).toHaveLength(2);
    // One edge of an equilateral triangle: R·√3.
    expect(outlineLength(points, false)).toBeCloseTo(RING_R * Math.sqrt(3), 6);
    // Socket in the middle of the hue order: the walk starts after it.
    const mid = shapeOutline([10, 190, 280], 100, true);
    expect(mid.points.map((p) => p.x.toFixed(3))).toEqual(
      [190, 280, 10].map((h) => ringPoint(h).x.toFixed(3))
    );
  });
});

describe('fan outline (§9.52)', () => {
  it('runs end to end across 0°, never closed', () => {
    expect(pathOrder([20, 335, 290])).toEqual([290, 335, 20]);
    const { points, closed } = shapeOutline([335, 290], 20, false, true);
    expect(closed).toBe(false);
    expect(points.map((p) => p.x.toFixed(3))).toEqual(
      [290, 335, 20].map((h) => ringPoint(h).x.toFixed(3))
    );
  });

  it('shows only the edge between the known corners when open (S3)', () => {
    const { points, closed } = shapeOutline([335, 290], 20, true, true);
    expect(closed).toBe(false);
    expect(points).toHaveLength(2);
  });

  it('draws through a placed hue as a path, polygons stay closed', () => {
    expect(placedOutline([335, 290], 30, true).closed).toBe(false);
    expect(placedOutline([0, 120], 240).closed).toBe(true);
  });
});

describe('S4 swatch row (§9.53)', () => {
  it('puts the missing corner last, polygons read round from after it', () => {
    expect(rowOrder([10, 190, 280], 100)).toEqual([190, 280, 10, 100]);
    expect(rowOrder([0, 120], 240)).toEqual([0, 120, 240]);
    expect(rowOrder([30], 210)).toEqual([30, 210]);
  });

  it('reads the fan towards the end that is continued, either way round', () => {
    expect(rowOrder([335, 290], 20, true)).toEqual([290, 335, 20]);
    expect(rowOrder([335, 20], 290, true)).toEqual([20, 335, 290]);
  });
});

describe('fog', () => {
  const base = { choices: [0, 1, 2, 3].map(() => ({ hex: '#000', l: 0, c: 0, h: 0 })), delta: 30 };
  it('keeps ±50° on easy slots and covers the run on hard ones', () => {
    expect(fogHalfWidth({ ...base, target: 0.92 })).toBe(FOG_MIN_DEG);
    expect(fogHalfWidth({ ...base, target: 0.85 })).toBe(FOG_MIN_DEG);
    // Four chips at δ 30: 3·30 + 15 = 105.
    expect(fogHalfWidth({ ...base, target: 0.75 })).toBe(105);
    expect(fogHalfWidth({ ...base, target: 0.6 })).toBe(105);
    expect(fogHalfWidth({ ...base, target: 0.8 })).toBeCloseTo(77.5, 9);
  });

  it('never narrows below 50° or exceeds 170°', () => {
    expect(fogHalfWidth({ ...base, delta: 10, target: 0.7 })).toBe(FOG_MIN_DEG);
    expect(fogHalfWidth({ ...base, delta: 60, target: 0.7 })).toBe(170);
  });

  it('covers every chip of every hard S1 round in three weeks of plates', () => {
    for (let d = 0; d < 21; d++) {
      const p = generatePlate(addDays('2026-11-23', d));
      for (const r of p.rounds) {
        if (r.kind !== 'harmony' || r.scaffold !== 1 || r.target > 0.75) continue;
        const half = fogHalfWidth(r);
        for (const c of r.choices) expect(fogOpacity(c.h, r.socket, half)).toBeLessThan(1);
      }
    }
  });

  it('fades to nothing at the socket', () => {
    expect(fogOpacity(100, 100, 50)).toBe(0);
    expect(fogOpacity(150, 100, 50)).toBe(1);
  });
});

describe('trayOrder', () => {
  const round = (socket: number, hues: number[]): Pick<HarmonyRound, 'choices' | 'socket'> => ({
    socket,
    choices: hues.map((h) => ({ hex: '#000', l: 0, c: 0, h })),
  });

  it('reads left to right along the ring at the top', () => {
    // Socket at 12 o'clock (h 110): higher hues are to its left.
    expect(trayOrder(round(110, [100, 130, 110, 120]))).toEqual([1, 3, 2, 0]);
  });

  it('reverses at the bottom, where the ring runs right to left', () => {
    expect(trayOrder(round(290, [280, 310, 290, 300]))).toEqual([0, 2, 3, 1]);
  });

  it('is a permutation for real rounds', () => {
    const p = generatePlate('2026-12-01');
    for (const r of p.rounds) {
      if (r.kind !== 'harmony') continue;
      const h: HarmonyRound = r;
      expect([...trayOrder(h)].sort()).toEqual(h.choices.map((_, i) => i));
    }
  });
});
