/** A logged-out run carried into the account after login (M12). */
import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { keys } from './keys';
import { ensurePlate } from './plates';
import { RunError, migrateRun, recordPick, startRun } from './runs';
import { getStreak } from './streaks';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const at = (iso: string): number => Date.parse(iso);
const DAY1 = '2026-11-23';
const START = at('2026-11-23T12:00:00Z');
const LATER = at('2026-11-23T12:30:00Z');

const plate1 = async () => {
  const p = await ensurePlate(DAY1);
  if (p === null) throw new Error('no plate');
  return p;
};

/** Every round right, 2 s each with 3 s between picks. */
const offline = (n: number, rounds: number) =>
  Array.from({ length: n }, (_, i) => ({ round: i, choice: -1, ms: 2000, sentAt: START + 3000 * (i + 1) })).slice(0, rounds);

test('a whole run migrates: finished on time, streak counted, timed as played', async () => {
  const plate = await plate1();
  const picks = offline(plate.rounds.length, plate.rounds.length).map((p) => ({ ...p, choice: plate.rounds[p.round]?.answer ?? 0 }));
  const res = await migrateRun(plate, 't2_m', 'm', LATER, { startedAt: START, picks });
  expect(res.status).toBe('migrated');
  expect(res.run.done).toBe(true);
  expect(res.run.onTime).toBe(true);
  expect(res.run.lit).toBe(plate.rounds.length);
  expect(res.run.picks.every((p) => p.ms === 2000)).toBe(true);
  expect(res.run.standing?.rank).toBe(1);
  expect((await getStreak('t2_m', DAY1)).current).toBe(1);
  expect(await redis.hGet(keys.run(plate.number, 't2_m'), 'migrated')).toBe('1');
});

test('a part run migrates and play goes on from the next round', async () => {
  const plate = await plate1();
  const picks = offline(3, 3).map((p) => ({ ...p, choice: plate.rounds[p.round]?.answer ?? 0 }));
  const res = await migrateRun(plate, 't2_part', 'part', LATER, { startedAt: START, picks });
  expect(res.run.picks).toHaveLength(3);
  expect(res.run.done).toBe(false);
  const next = await recordPick(plate, 't2_part', 'part', LATER + 4000, { round: 3, choice: 0, ms: 3000 });
  expect(next.run.picks).toHaveLength(4);
});

test('an account that already has a run keeps it', async () => {
  const plate = await plate1();
  await startRun(plate, 't2_k', START);
  const res = await migrateRun(plate, 't2_k', 'k', LATER, { startedAt: START, picks: offline(2, 2) });
  expect(res.status).toBe('kept');
  expect(res.run.picks).toHaveLength(0);
});

test('refused: times out of order, before the plate, in the future, or after it closed', async () => {
  const plate = await plate1();
  const run = (startedAt: number, picks: { round: number; choice: number; ms: number; sentAt: number }[], now = LATER) =>
    migrateRun(plate, `t2_bad${Math.random()}`, 'bad', now, { startedAt, picks });
  const ok = offline(2, 2).map((p) => ({ ...p, choice: 0 }));
  await expect(run(START, [ok[1]!, ok[0]!])).rejects.toBeInstanceOf(RunError);
  await expect(run(at('2026-11-22T12:00:00Z'), ok)).rejects.toBeInstanceOf(RunError);
  await expect(run(START, ok, START + 1000)).rejects.toBeInstanceOf(RunError);
  await expect(run(START, ok, at('2026-11-24T09:00:00Z'))).rejects.toBeInstanceOf(RunError);
});
