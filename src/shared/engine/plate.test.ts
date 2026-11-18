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
  MIX_SLOTS,
  SCAFFOLD_RELIEF,
  SHAPE_ROTATION,
  TARGET_TOLERANCE,
  weekScaffold,
} from '../config';
import {
  addDays,
  dateInfo,
  dayShape,
  otherShapes,
  plateSeed,
} from './calendar';
import { buildPlate, generatePlate } from './plate';
import { validatePlate } from './validate';
import type { Plate } from '../types';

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
    expect(plateSeed('2026-11-23', 0)).toBe('plate:v4:2026-11-23:0');
  });

  it('gives each day a shape in turn from the epoch, Plate № 1 a bridge (§9.58)', () => {
    expect(SHAPE_ROTATION).toEqual(['bridge', 'triangle', 'square', 'fan']);
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => dayShape(addDays(EPOCH, i)))).toEqual([
      'bridge', 'triangle', 'square', 'fan', 'bridge', 'triangle', 'square',
    ]);
    expect(dayShape(addDays(EPOCH, -1))).toBe('fan');
    expect(otherShapes('square')).toEqual(['bridge', 'triangle', 'fan']);
  });

  it('every weekday meets every shape within four weeks', () => {
    for (let w = 0; w < 7; w++) {
      const shapes = new Set([0, 1, 2, 3].map((k) => dayShape(addDays(EPOCH, w + 7 * k))));
      expect(shapes.size, `weekday ${w}`).toBe(4);
    }
  });

  it('builds past the old calendar: no week waits for Arrow', () => {
    expect(generatePlate('2026-12-21').shape).toBe(dayShape('2026-12-21'));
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
      '053c0daf2e0633c869b3c083d53d9a50345ccc751fbf0b23b157de3fc9b6a441'
    );
  });
});

describe('60 plates (PLAN §6, M2)', () => {
  let plates: Plate[] = [];
  beforeAll(() => {
    plates = Array.from({ length: 60 }, (_, i) =>
      generatePlate(addDays(EPOCH, i))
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
      expect(p.rounds.filter((r) => r.kind === 'harmony').length).toBe(7);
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
    expect(sundays.some((p) => p.shape === 'bridge')).toBe(true);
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

describe('mixed shapes, 7–13 Dec (PLAN §9.58)', () => {
  let week: Plate[] = [];
  beforeAll(() => {
    week = Array.from({ length: 7 }, (_, i) =>
      generatePlate(addDays('2026-12-07', i))
    );
  }, 60_000);

  it('each day is its shape of the day and passes validation', () => {
    for (const p of week) {
      expect(p.shape, p.date).toBe(dayShape(p.date));
      expect(validatePlate(p).ok, p.date).toBe(true);
    }
  });

  it('teaches the day’s shape early and closes with it; the other shapes come once each in between', () => {
    for (const p of week) {
      const shapeAt = (slot: number) => {
        const r = p.rounds[slot - 1];
        return r?.kind === 'harmony' ? r.shape : null;
      };
      for (const slot of [5, 14, 15, 16]) expect(shapeAt(slot), `${p.date} r${slot}`).toBe(p.shape);
      const mixed = MIX_SLOTS.map(shapeAt);
      expect(mixed).toEqual(p.mix);
      expect([...mixed].sort()).toEqual([...otherShapes(p.shape)].sort());
    }
  });

  it('a mixed square or fan round runs one scaffold lower from S2 up, like its own days', () => {
    for (const p of week) {
      for (const slot of MIX_SLOTS) {
        const r = p.rounds[slot - 1];
        if (r?.kind !== 'harmony') throw new Error('mix slot is not a harmony');
        // Slots 6 and 9 sit a step below the day (S0 on Mon–Tue); 11 is S1.
        const level = DAY_SCAFFOLD[p.weekday] ?? 0;
        const raw = slot === 11 ? 1 : level <= 1 ? 0 : level - 1;
        if (raw !== 0 && raw !== 1 && raw !== 2) throw new Error('unexpected level');
        expect(r.scaffold, `${p.date} r${slot} ${r.shape}`).toBe(weekScaffold(r.shape, raw));
      }
    }
    // Shapes without relief keep the plan's ladder.
    expect(DAY_SCAFFOLD.map((s) => weekScaffold('triangle', s))).toEqual([...DAY_SCAFFOLD]);
    expect(SCAFFOLD_RELIEF).toEqual(['square', 'fan']);
  });

  it('keeps each design within ±7 of target and each drawn round within ±15', () => {
    for (const p of week) {
      for (const r of p.rounds) {
        const at = `${p.date} r${r.slot}`;
        if (r.kind === 'match') {
          expect(Math.abs(r.predicted - r.target), at).toBeLessThanOrEqual(
            TARGET_TOLERANCE + 1e-9
          );
        } else {
          // 1e-9: 0.62 − 0.55 is 0.07000000000000006 in floating point.
          expect(Math.abs(r.designed - r.target), at).toBeLessThanOrEqual(
            TARGET_TOLERANCE + 1e-9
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
    const p = generatePlate('2026-12-01');
    expect(JSON.stringify(buildPlate(p.date, p.attempt))).toBe(
      JSON.stringify(p)
    );
  });
});
