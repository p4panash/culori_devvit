import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { FINALE_SLOT } from '../../shared/config';
import { demoFinale } from '../../shared/engine/week';
import type { Plate } from '../../shared/types';
import { keys } from './keys';
import { getPlateForDate, topUpQueue } from './plates';
import { recordPick, startRun } from './runs';
import { readWeek } from './week';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 120_000 });

const WED = '2026-11-25';

const play = async (plate: Plate, userId: string) => {
  const start = Date.parse(`${plate.date}T10:00:00Z`);
  await startRun(plate, userId, start);
  let now = start;
  for (let k = 0; k < plate.rounds.length; k++) {
    const r = plate.rounds[k];
    if (r === undefined) throw new Error('no round');
    now += 2700;
    await recordPick(plate, userId, `name_${userId}`, now, { round: k, choice: r.answer, ms: 2000 });
  }
};

const setup = async (): Promise<Plate> => {
  await topUpQueue(Date.parse('2026-11-23T10:00:00Z'), 7);
  const plate = await getPlateForDate(WED);
  if (plate === null) throw new Error('no plate');
  return plate;
};

test('closed days are real, today and later are demos until played', async () => {
  const plate = await setup();
  const week = await readWeek(plate, 't2_a', WED);
  expect(week.monday).toBe('2026-11-23');
  expect(week.shape).toBe(plate.shape);
  expect(week.days.map((d) => d.real)).toEqual([true, true, false, false, false, false, false]);
  expect(week.days.map((d) => d.today)).toEqual([false, false, true, false, false, false, false]);

  const mon = await getPlateForDate('2026-11-23');
  expect(week.days[0]?.round).toEqual(mon?.rounds[FINALE_SLOT - 1]);

  // Today's demo matches the real finale's shape, scaffold, chips and target, never its colours.
  const real = plate.rounds[FINALE_SLOT - 1];
  const demo = week.days[2]?.round;
  if (real?.kind !== 'harmony' || demo == null) throw new Error('no finale');
  expect([demo.shape, demo.scaffold, demo.choices.length, demo.target]).toEqual([
    real.shape,
    real.scaffold,
    real.choices.length,
    real.target,
  ]);
  expect(demo.choices.map((c) => c.hex)).not.toEqual(real.choices.map((c) => c.hex));
  // Sunday 29 Nov is a square day, whose boss runs at S3 (SCAFFOLD_RELIEF).
  expect(week.days[6]?.round?.shape).toBe('square');
  expect(week.days[6]?.round?.scaffold).toBe(3);
});

test('today turns real once you have played it, not for anyone else', async () => {
  const plate = await setup();
  await play(plate, 't2_a');
  expect((await readWeek(plate, 't2_a', WED)).days[2]?.real).toBe(true);
  expect((await readWeek(plate, 't2_b', WED)).days[2]?.real).toBe(false);
  expect((await readWeek(plate, null, WED)).days[2]?.real).toBe(false);
});

test('a demo is built once and kept', async () => {
  const plate = await setup();
  await readWeek(plate, null, WED);
  const kept = await redis.get(keys.demo('2026-11-29'));
  expect(kept).toBe(JSON.stringify(demoFinale('2026-11-29')));
});
