import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { ROUND_COUNT } from '../../shared/config';
import { plateClosesAt } from '../../shared/engine/calendar';
import type { Plate } from '../../shared/types';
import { keys } from './keys';
import { ensurePlate } from './plates';
import { resetRun } from './reset';
import { recordPick, startRun } from './runs';
import { calibCell, plateReport, roundLabel, roundLine } from './stats';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const DAY = '2026-11-25';
const OPEN = Date.parse(`${DAY}T12:00:00Z`);

const wrong = (plate: Plate, k: number): number => {
  const r = plate.rounds[k];
  if (r === undefined) throw new Error('no round');
  return (r.answer + 1) % r.choices.length;
};

const right = (plate: Plate, k: number): number => {
  const r = plate.rounds[k];
  if (r === undefined) throw new Error('no round');
  return r.answer;
};

/** Plays every round at `ms`, missing the rounds in `miss`. */
const play = async (plate: Plate, userId: string, ms: number, miss: number[] = []) => {
  await startRun(plate, userId, OPEN);
  let now = OPEN;
  for (let k = 0; k < ROUND_COUNT; k++) {
    now += ms + 700;
    await recordPick(plate, userId, userId, now, {
      round: k,
      choice: miss.includes(k) ? wrong(plate, k) : right(plate, k),
      ms,
    });
  }
};

test('each first pick counts once, toward the plate and its calibration cell', async () => {
  const plate = await ensurePlate(DAY);
  const r1 = plate.rounds[0];
  if (r1 === undefined) throw new Error('no round');
  await startRun(plate, 't2_a', OPEN);
  const choice = wrong(plate, 0);
  await recordPick(plate, 't2_a', 'a', OPEN + 2000, { round: 0, choice, ms: 1500 });
  // A retry of the same pick (second view, replay) changes nothing.
  await recordPick(plate, 't2_a', 'a', OPEN + 2400, { round: 0, choice: r1.answer, ms: 10 });

  const stats = await redis.hGetAll(keys.stats(plate.number));
  expect(stats['r1:n']).toBe('1');
  expect(stats['r1:c']).toBe('0');
  expect(stats[`r1:pick${choice}`]).toBe('1');
  expect(stats['r1:ms']).toBe('1500');

  const calib = await redis.hGetAll(keys.calib);
  const cell = calibCell(r1);
  expect(calib[`${cell}:n`]).toBe('1');
  expect(calib[`${cell}:c`]).toBe('0');
  expect(await redis.zScore(keys.statsMs(plate.number, 1), 't2_a')).toBe(1500);
});

test('calibration cells name the dial', async () => {
  const plate = await ensurePlate(DAY);
  for (const r of plate.rounds) {
    const cell = calibCell(r);
    if (r.kind === 'match') expect(cell).toBe(`match|${r.tier}`);
    else expect(cell).toMatch(new RegExp(`^${r.shape}\\|S${r.scaffold}\\|\\d+$`));
  }
});

test('the report gives success, target and the median time per round', async () => {
  const plate = await ensurePlate(DAY);
  await play(plate, 't2_a', 1000, [0]);
  await play(plate, 't2_b', 2000);
  await play(plate, 't2_c', 4000, [0, 1]);

  const report = await plateReport(plate);
  expect(report.rounds).toHaveLength(ROUND_COUNT);
  const [first, second, third] = report.rounds;
  expect(first).toMatchObject({ slot: 1, n: 3, correct: 1, medianMs: 2000 });
  expect(first?.rate).toBeCloseTo(1 / 3);
  expect(second).toMatchObject({ slot: 2, n: 3, correct: 2 });
  expect(third).toMatchObject({ slot: 3, n: 3, correct: 3, rate: 1 });
  expect(first?.target).toBe(plate.rounds[0]?.target);

  // An even count takes the mean of the middle two.
  await play(plate, 't2_d', 3000);
  expect((await plateReport(plate)).rounds[0]?.medianMs).toBe(2500);
});

test('report lines read plainly, with no em dash', async () => {
  const plate = await ensurePlate(DAY);
  const empty = (await plateReport(plate)).rounds[0];
  if (empty === undefined) throw new Error('no round');
  expect(roundLine(empty)).toMatch(/^No answers yet · target \d+%, sim \d+%$/);

  await play(plate, 't2_a', 3400);
  const report = await plateReport(plate);
  for (const r of report.rounds) {
    const line = `${roundLabel(r)}: ${roundLine(r)}`;
    expect(line).not.toContain('—');
    expect(line).toMatch(/^R\d+ .+: 1\/1 right \(100%\) · target \d+%, sim \d+% · median 3\.4 s$/);
  }
  const harmony = report.rounds.find((r) => plate.rounds[r.slot - 1]?.kind === 'harmony');
  expect(harmony?.cell).toMatch(/^[a-z]+ S\d δ\d+$/);
});

test('a reset takes the run back out of the stats', async () => {
  const plate = await ensurePlate(DAY);
  await play(plate, 't2_a', 1000, [3]);
  await play(plate, 't2_b', 2000);
  const calibBefore = await redis.hGetAll(keys.calib);
  expect(Object.keys(calibBefore).length).toBeGreaterThan(0);

  await resetRun(plate, 't2_a');
  const report = await plateReport(plate);
  for (const r of report.rounds) {
    expect(r).toMatchObject({ n: 1, correct: 1, medianMs: 2000 });
  }
  const stats = await redis.hGetAll(keys.stats(plate.number));
  expect(stats['r4:ms']).toBe('2000');
  expect(await redis.zScore(keys.statsMs(plate.number, 4), 't2_a')).toBeUndefined();
  // Every cell now holds only t2_b's picks: all answered, all right.
  const calib = await redis.hGetAll(keys.calib);
  for (const r of plate.rounds) {
    expect(calib[`${calibCell(r)}:n`]).toBe(calib[`${calibCell(r)}:c`]);
  }
});

test('picks made after the plate closes are practice and count nothing', async () => {
  const plate = await ensurePlate(DAY);
  const closes = plateClosesAt(plate.date);
  // Started on time: round 1 lands before the close, round 2 after it.
  await startRun(plate, 't2_a', closes - 5000);
  await recordPick(plate, 't2_a', 'a', closes - 2000, { round: 0, choice: right(plate, 0), ms: 2000 });
  await recordPick(plate, 't2_a', 'a', closes + 1000, { round: 1, choice: right(plate, 1), ms: 2000 });
  // A whole run played the next day.
  await startRun(plate, 't2_b', closes + 60_000);
  await recordPick(plate, 't2_b', 'b', closes + 62_000, { round: 0, choice: right(plate, 0), ms: 1500 });

  const report = await plateReport(plate);
  expect(report.rounds[0]).toMatchObject({ n: 1, correct: 1, medianMs: 2000 });
  expect(report.rounds[1]).toMatchObject({ n: 0 });
  const calibN = Object.entries(await redis.hGetAll(keys.calib))
    .filter(([k]) => k.endsWith(':n'))
    .reduce((sum, [, v]) => sum + Number(v), 0);
  expect(calibN).toBe(1);

  // Reset takes back only the pick that counted, and nothing goes negative.
  await resetRun(plate, 't2_a');
  await resetRun(plate, 't2_b');
  const after = await plateReport(plate);
  expect(after.rounds[0]).toMatchObject({ n: 0 });
  expect(after.rounds[1]).toMatchObject({ n: 0 });
  for (const v of Object.values(await redis.hGetAll(keys.calib))) expect(Number(v)).toBe(0);
});
