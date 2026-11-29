/**
 * The calibration step (§2.5, §9.80): the refit moves a level's noise one
 * step only with enough answers and a big enough gap, within bounds; the lock
 * runs it once a week; plates are built with, and record, the current model.
 */
import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { DEFAULT_OBSERVER } from '../../shared/config';
import { generatePlate } from '../../shared/engine/plate';
import { validatePlate } from '../../shared/engine/validate';
import {
  ANGLE_RANGE,
  ANGLE_STEP,
  COLOUR_RANGE,
  MIN_ANSWERS,
  currentObserver,
  refit,
  refitForWeek,
  sameObserver,
  tallyPlate,
  type Level,
  type LevelTally,
} from './calibrate';
import { keys } from './keys';
import { ensurePlate } from './plates';
import { optionsFor } from './weekConfig';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 120_000 });

const tally = (entries: [Level, LevelTally][]): Map<Level, LevelTally> => new Map(entries);
/** `n` answers, `observed` and `predicted` success rates. */
const t = (n: number, observed: number, predicted: number): LevelTally => ({
  n,
  c: Math.round(n * observed),
  expected: n * predicted,
});

test('a level moves one step only with enough answers and a gap over 8 points', () => {
  const m = DEFAULT_OBSERVER;
  // Too few answers, or close enough: nothing moves.
  expect(refit(m, tally([['S3', t(MIN_ANSWERS - 1, 0.3, 0.7)]])).model).toEqual(m);
  expect(refit(m, tally([['S3', t(500, 0.64, 0.7)]])).model).toEqual(m);
  // Players worse than predicted: more noise. Better: less.
  const worse = refit(m, tally([['S3', t(200, 0.5, 0.7)]]));
  expect(worse.model.angleSigma[3]).toBe((m.angleSigma[3] ?? 0) + ANGLE_STEP);
  expect(worse.results.find((r) => r.level === 'S3')?.move).toBe('up');
  const better = refit(m, tally([['S2', t(200, 0.9, 0.7)]]));
  expect(better.model.angleSigma[2]).toBe((m.angleSigma[2] ?? 0) - ANGLE_STEP);
  // Match moves the colour noise; the other levels are left alone.
  const match = refit(m, tally([['match', t(300, 0.6, 0.85)]]));
  expect(match.model.colourRms).toBeGreaterThan(m.colourRms);
  expect(match.model.angleSigma).toEqual(m.angleSigma);
});

test('the noise stays inside its bounds, and S0 is never touched', () => {
  const low = { colourRms: COLOUR_RANGE[0], angleSigma: [0, ANGLE_RANGE[0], 15, 15, 15] };
  const r = refit(low, tally([['match', t(300, 1, 0.5)], ['S1', t(300, 1, 0.5)]]));
  expect(r.model.colourRms).toBe(COLOUR_RANGE[0]);
  expect(r.model.angleSigma[1]).toBe(ANGLE_RANGE[0]);
  expect(r.model.angleSigma[0]).toBe(0);
  const high = { colourRms: COLOUR_RANGE[1], angleSigma: [0, 8, 15, ANGLE_RANGE[1], 15] };
  const h = refit(high, tally([['match', t(300, 0, 0.9)], ['S3', t(300, 0, 0.9)]]));
  expect(h.model.colourRms).toBe(COLOUR_RANGE[1]);
  expect(h.model.angleSigma[3]).toBe(ANGLE_RANGE[1]);
});

test('a plate’s answers are tallied by level, weighted by the model’s prediction', () => {
  const plate = generatePlate('2026-11-28');
  const stats: Record<string, string> = {};
  plate.rounds.forEach((_, i) => {
    stats[`r${i + 1}:n`] = '10';
    stats[`r${i + 1}:c`] = '7';
  });
  const into = new Map<Level, LevelTally>();
  tallyPlate(plate, stats, into);
  const matchRounds = plate.rounds.filter((r) => r.kind === 'match');
  expect(into.get('match')?.n).toBe(10 * matchRounds.length);
  expect(into.get('match')?.expected).toBeCloseTo(
    matchRounds.reduce((s, r) => s + 10 * r.predicted, 0),
    6
  );
  // S0 rounds count nowhere.
  const s0 = plate.rounds.filter((r) => r.kind === 'harmony' && r.scaffold === 0).length;
  const counted = [...into.values()].reduce((s, v) => s + v.n, 0);
  expect(counted).toBe(10 * (plate.rounds.length - s0));
});

test('the weekly refit reads last week’s answers, stores the model once, and plates use it', async () => {
  // Last week: every S2+ round answered 100 times, a fifth right.
  for (const date of ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']) {
    const plate = await ensurePlate(date);
    for (const [i, r] of plate.rounds.entries()) {
      if (r.kind === 'harmony' && r.scaffold >= 2) {
        await redis.hSet(keys.stats(plate.number), { [`r${i + 1}:n`]: '100', [`r${i + 1}:c`]: '20' });
      }
    }
  }
  expect(await currentObserver()).toEqual(DEFAULT_OBSERVER);
  const report = await refitForWeek('2026-11-30', 1);
  expect(report.after.angleSigma[2]).toBe((DEFAULT_OBSERVER.angleSigma[2] ?? 0) + ANGLE_STEP);
  expect(report.after.colourRms).toBe(DEFAULT_OBSERVER.colourRms);
  expect(await currentObserver()).toEqual(report.after);
  // A second call the same week does not step again.
  await refitForWeek('2026-11-30', 2);
  expect(await currentObserver()).toEqual(report.after);

  // New plates are built with it, record it, and validate with it.
  const options = await optionsFor({ theme: null, poolVersion: 0 });
  expect(options.observer).toEqual(report.after);
  const plate = generatePlate('2026-12-05', options);
  expect(plate.observer).toEqual(report.after);
  expect(sameObserver(plate, report.after)).toBe(true);
  expect(validatePlate(plate).ok).toBe(true);
  // Plates built with the default carry no record and stay as they were.
  expect(generatePlate('2026-12-05').observer).toBeUndefined();
});
