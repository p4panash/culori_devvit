/**
 * M2 acceptance (PLAN §6): the same date always yields a byte-identical plate,
 * and 60 consecutive generated plates all pass validation.
 */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DAY_SCAFFOLD,
  EPOCH,
  FINALE_SCAFFOLD,
  FINALE_SLOT,
  ROUND_TOLERANCE,
  SCAFFOLD_RELIEF,
  SHAPE_CALENDAR,
  TARGET_TOLERANCE,
  weekScaffold,
} from '../config';
import {
  addDays,
  dateInfo,
  plateSeed,
  weekShapes,
  withBuiltShapes,
} from './calendar';
import { buildPlate, generatePlate } from './plate';
import { validatePlate } from './validate';
import type { Plate } from '../types';

// Real calendar with unbuilt weeks (and two remix weeks past it) stood in by
// built shapes, so 60 days span every weekday and both review directions.
const calendar = withBuiltShapes([...SHAPE_CALENDAR, 'square', 'fan']);
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

describe('calendar', () => {
  it('numbers plates from the epoch, Monday-first weekdays, UTC', () => {
    expect(dateInfo(EPOCH)).toEqual({ number: 1, week: 0, weekday: 0 });
    expect(dateInfo('2026-11-29')).toEqual({ number: 7, week: 0, weekday: 6 });
    expect(dateInfo('2026-11-30')).toEqual({ number: 8, week: 1, weekday: 0 });
    expect(dateInfo('2026-12-31').weekday).toBe(3);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('rejects malformed and impossible dates', () => {
    expect(() => dateInfo('2026-2-01')).toThrow();
    expect(() => dateInfo('2026-02-30')).toThrow();
  });

  it('seeds as plate:v{version}:{date}:{attempt} (PLAN §3.3)', () => {
    expect(plateSeed('2026-11-23', 0)).toBe('plate:v3:2026-11-23:0');
  });

  it('teaches one shape a week and reviews earlier ones', () => {
    expect(weekShapes(0, SHAPE_CALENDAR)).toEqual({
      shape: 'bridge',
      earlier: [],
    });
    expect(weekShapes(1, SHAPE_CALENDAR)).toEqual({
      shape: 'triangle',
      earlier: ['bridge'],
    });
  });

  it('refuses shapes without a generator on the real calendar', () => {
    expect(() => generatePlate('2026-12-21')).toThrow(/arrow/);
  });
});

describe('determinism', () => {
  it('the same date gives a byte-identical plate', () => {
    for (const date of ['2026-11-23', '2026-11-29', '2026-12-03']) {
      const a = JSON.stringify(generatePlate(date));
      const b = JSON.stringify(generatePlate(date));
      expect(a).toBe(b);
    }
  });

  it('different dates give different plates', () => {
    const a = generatePlate('2026-11-23');
    const b = generatePlate('2026-11-24');
    expect(a.rounds.map((r) => r.choices.map((c) => c.hex))).not.toEqual(
      b.rounds.map((r) => r.choices.map((c) => c.hex))
    );
  });

  it('golden: Plate № 1 is frozen (if this fails, bump GENERATOR_VERSION)', () => {
    const plate = generatePlate(EPOCH);
    expect(sha(JSON.stringify(plate))).toBe(
      '15bd9ea89e3d874e6600649ac2a0de71ff22d0eb0b11bbafeb34d72a2a9035bd'
    );
  });
});

describe('60 plates (PLAN §6, M2)', () => {
  let plates: Plate[] = [];
  beforeAll(() => {
    plates = Array.from({ length: 60 }, (_, i) =>
      generatePlate(addDays(EPOCH, i), { calendar })
    );
  }, 120_000);

  it('are 60 consecutive days', () => {
    expect(plates).toHaveLength(60);
    expect(new Set(plates.map((p) => p.date)).size).toBe(60);
  });

  it('all pass validation', () => {
    for (const p of plates) {
      const report = validatePlate(p);
      expect(
        report.issues.filter((i) => i.level === 'error'),
        p.date
      ).toEqual([]);
      expect(report.ok).toBe(true);
    }
  });

  it('follow the 16-round arc for their weekday', () => {
    for (const p of plates) {
      expect(p.rounds.map((r) => r.slot)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
      ]);
      expect(p.rounds.filter((r) => r.kind === 'harmony').length).toBe(
        p.review ? 7 : 6
      );
      expect(p.chipCount).toBe(p.weekday === 0 ? 3 : 4);
      const r5 = p.rounds[4];
      expect(r5?.kind === 'harmony' && r5.scaffold).toBe(0);
    }
  });

  it('the finale is at the day level, tighter than round 15, and is the featured colour', () => {
    for (const p of plates) {
      const finale = p.rounds.find((r) => r.slot === FINALE_SLOT);
      const r11 = p.rounds.find((r) => r.slot === FINALE_SLOT - 1);
      if (finale?.kind !== 'harmony' || r11?.kind !== 'harmony')
        throw new Error('finale is not a harmony');
      expect(finale.shape).toBe(p.shape);
      expect(finale.scaffold).toBe(
        weekScaffold(p.shape, FINALE_SCAFFOLD[p.weekday] ?? 0)
      );
      expect(finale.delta).toBeLessThanOrEqual(r11.delta);
      expect(finale.target).toBeLessThan(r11.target);
      expect(p.featured).toBe(finale.choices[finale.answer]?.hex);
    }
  });

  it('the Sunday finale (the boss) is S4 at 55% target, S3 for the square and the fan', () => {
    const sundays = plates.filter((p) => p.weekday === 6);
    expect(sundays.length).toBeGreaterThanOrEqual(8);
    expect(sundays.some((p) => p.shape === 'square')).toBe(true);
    for (const p of sundays) {
      const finale = p.rounds[FINALE_SLOT - 1];
      expect(finale?.kind === 'harmony' && finale.scaffold).toBe(
        SCAFFOLD_RELIEF.includes(p.shape) ? 3 : 4
      );
      expect(finale?.target).toBe(0.55);
    }
  });

  it('expected windows lit stay near the plan (about 13 of 16)', () => {
    const lit = plates.map((p) =>
      p.rounds.reduce((a, r) => a + r.predicted, 0)
    );
    const mean = lit.reduce((a, b) => a + b, 0) / lit.length;
    expect(mean).toBeGreaterThan(12);
    expect(mean).toBeLessThan(14);
  });
});

describe('Square week, 7–13 Dec (PLAN §9.4)', () => {
  let week: Plate[] = [];
  beforeAll(() => {
    week = Array.from({ length: 7 }, (_, i) =>
      generatePlate(addDays('2026-12-07', i))
    );
  }, 60_000);

  it('builds on the real calendar and passes validation every day', () => {
    for (const p of week) {
      expect(p.shape, p.date).toBe('square');
      expect(validatePlate(p).ok, p.date).toBe(true);
    }
  });

  it('reviews bridge or triangle in round 11', () => {
    for (const p of week) {
      expect(['bridge', 'triangle']).toContain(p.review);
      const r11 = p.rounds[10];
      expect(r11?.kind === 'harmony' && r11.shape).toBe(p.review);
    }
  });

  it('runs square rounds one scaffold lower from S2 up; Sunday boss S3', () => {
    expect(
      week.map((p) => p.rounds[13]?.kind === 'harmony' && p.rounds[13].scaffold)
    ).toEqual([0, 1, 1, 1, 1, 2, 2]);
    expect(
      week.map((p) => p.rounds[14]?.kind === 'harmony' && p.rounds[14].scaffold)
    ).toEqual([0, 1, 1, 1, 1, 2, 2]);
    expect(
      week.map((p) => p.rounds[15]?.kind === 'harmony' && p.rounds[15].scaffold)
    ).toEqual([0, 1, 1, 1, 1, 2, 3]);
    // Other shapes keep the plan's ladder.
    expect(DAY_SCAFFOLD.map((s) => weekScaffold('triangle', s))).toEqual([
      ...DAY_SCAFFOLD,
    ]);
  });

  it('keeps each design within ±7 of target and each drawn round within ±15', () => {
    for (const p of week) {
      for (const r of p.rounds) {
        const at = `${p.date} r${r.slot}`;
        if (r.kind === 'match') {
          expect(Math.abs(r.predicted - r.target), at).toBeLessThanOrEqual(
            TARGET_TOLERANCE
          );
        } else {
          expect(Math.abs(r.designed - r.target), at).toBeLessThanOrEqual(
            TARGET_TOLERANCE
          );
          expect(Math.abs(r.predicted - r.target), at).toBeLessThanOrEqual(
            ROUND_TOLERANCE
          );
        }
      }
    }
  });
});

describe('regeneration', () => {
  it('an attempt is rebuilt identically from its seed', () => {
    const p = generatePlate('2026-12-01', { calendar });
    expect(JSON.stringify(buildPlate(p.date, p.attempt, { calendar }))).toBe(
      JSON.stringify(p)
    );
  });
});
