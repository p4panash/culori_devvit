import { describe, expect, test } from 'vitest';
import { generatePlate } from '../../shared/engine/plate';
import { createRun, runReducer } from '../../shared/engine/runReducer';
import { colourRows } from './colourRows';
import { CAPTIONS, countdownText, ordinal, weekRange } from './copy';
import { floatingHues } from './ring';

describe('M5 copy', () => {
  test('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 41, 101, 111, 1204].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '41st', '101st', '111th', '1,204th',
    ]);
  });

  test('countdown', () => {
    expect(countdownText(5 * 3600e3 + 12 * 60e3 + 9e3)).toBe('5:12:09');
    expect(countdownText(61e3)).toBe('1:01');
    expect(countdownText(-5)).toBe('0:00');
  });

  test('week ranges', () => {
    expect(weekRange('2026-11-23', '2026-11-29')).toBe('23–29 Nov');
    expect(weekRange('2026-11-30', '2026-12-06')).toBe('30 Nov – 6 Dec');
  });
});

describe('start screen colours', () => {
  test('fourteen even hues, as far as possible from the plate’s harmony answers', () => {
    const plate = generatePlate('2026-11-29');
    const hues = floatingHues(plate, 14);
    expect(hues).toHaveLength(14);
    const answers = plate.rounds.flatMap((r) => (r.kind === 'harmony' ? [r.socket] : []));
    const gap = (a: number, b: number) => {
      const d = Math.abs(a - b) % 360;
      return Math.min(d, 360 - d);
    };
    const nearest = Math.min(...hues.flatMap((h) => answers.map((a) => gap(h, a))));
    // Five answers against a 25.7° grid: the best turn keeps every one clear.
    expect(nearest).toBeGreaterThanOrEqual(2);
  });
});

describe('names and captions (16 Nov, HANDOFF §1)', () => {
  test('every shape built so far, and match, has a short caption', () => {
    for (const k of ['match', 'bridge', 'triangle', 'square'] as const) {
      const line = CAPTIONS[k];
      expect(line).toBeDefined();
      expect(line?.length ?? 99).toBeLessThanOrEqual(34);
    }
  });

  test('today’s colours: twelve rows, match goals by their own name, harmony by ≈', () => {
    const plate = generatePlate('2026-11-29');
    let run = runReducer(createRun(plate), { type: 'start' });
    plate.rounds.forEach((r, i) => {
      run = runReducer(run, { type: 'drawn', at: i * 1000 });
      run = runReducer(run, { type: 'pick', choice: i % 2 === 0 ? r.answer : (r.answer + 1) % r.choices.length, at: i * 1000 + 500 });
      run = runReducer(run, { type: 'next' });
    });
    const rows = colourRows(plate, run);
    expect(rows).toHaveLength(12);
    plate.rounds.forEach((r, i) => {
      const row = rows[i];
      expect(row?.hex).toBe(r.choices[r.answer]?.hex);
      expect(row?.lit).toBe(i % 2 === 0);
      if (r.kind === 'match' && r.goalName !== null) {
        expect(row?.name).toBe(r.goalName);
        expect(row?.near).toBe(false);
      }
      if (r.kind === 'harmony' && row?.name !== null) expect(row?.near).toBe(true);
    });
    expect(rows.filter((r) => r.finale)).toHaveLength(1);
    expect(rows.find((r) => r.finale)?.hex).toBe(plate.featured);
  });
});
