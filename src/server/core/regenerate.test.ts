import { expect, vi } from 'vitest';
import { redis } from '@devvit/web/server';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { addDays } from '../../shared/engine/calendar';
import { generatePlate } from '../../shared/engine/plate';
import { forms, menu } from '../routes/menu';
import { keys } from './keys';
import { getPlate, plateNumberFor } from './plates';
import {
  regenerateToast,
  regenerateUnposted,
  rerollPlate,
  rerollToast,
  type RegenerateReport,
} from './regenerate';
import { resetRun } from './reset';
import { startRun } from './runs';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const DAY = '2026-11-24';
const NOW = Date.parse(`${DAY}T12:00:00Z`);
const dates = [0, 1, 2, 3].map((i) => addDays(DAY, i));

/** Stores an "old generator" plate for a date: same plate, other content. */
const storeStale = async (date: string): Promise<string> => {
  const plate = generatePlate(date);
  const stale = JSON.stringify({
    ...plate,
    generatorVersion: 1,
    featured: '#000000',
  });
  await redis.set(keys.plate(plate.number), stale);
  return stale;
};

const [posted, played, legacy, fresh] = dates.map(plateNumberFor);

const setUp = async (): Promise<Record<string, string>> => {
  const stale: Record<string, string> = {};
  for (const d of dates) stale[d] = await storeStale(d);
  await redis.hSet(keys.platePost, { [String(posted)]: 't3_posted' });
  const p = await getPlate(played ?? 0);
  if (p === null) throw new Error('no plate');
  await startRun(p, 't2_player', NOW);
  // A run from before the start marker existed: only its board entry shows.
  await redis.zAdd(keys.board(legacy ?? 0), { member: 't2_old', score: 1 });
  return stale;
};

const empty: RegenerateReport = {
  regenerated: [],
  posted: [],
  played: [],
  current: [],
};

test('skips posted and played plates, replaces unposted ones', async () => {
  const stale = await setUp();
  const report = await regenerateUnposted(NOW);
  expect(report).toEqual({
    ...empty,
    regenerated: [fresh],
    posted: [posted],
    played: [played, legacy],
  });
  for (const d of dates.slice(0, 3))
    expect(await redis.get(keys.plate(plateNumberFor(d)))).toBe(stale[d]);
  const last = dates[3] ?? '';
  expect(await redis.get(keys.plate(plateNumberFor(last)))).toBe(
    JSON.stringify(generatePlate(last))
  );
  expect(regenerateToast(report)).toBe(
    'Regenerated 1 plate, skipped 3 (1 posted, 2 played).'
  );
  expect(regenerateToast(report)).not.toContain('—');
});

test('a second run changes nothing', async () => {
  await setUp();
  await regenerateUnposted(NOW);
  const before = await Promise.all(
    dates.map((d) => redis.get(keys.plate(plateNumberFor(d))))
  );
  const again = await regenerateUnposted(NOW);
  expect(again.regenerated).toEqual([]);
  expect(again.current).toEqual([fresh]);
  const after = await Promise.all(
    dates.map((d) => redis.get(keys.plate(plateNumberFor(d))))
  );
  expect(after).toEqual(before);
});

test('plates before today are never touched', async () => {
  const yesterday = addDays(DAY, -1);
  const stale = await storeStale(yesterday);
  await regenerateUnposted(NOW);
  expect(await redis.get(keys.plate(plateNumberFor(yesterday)))).toBe(stale);
});

const call = async (
  router: typeof menu,
  path: string,
  body: unknown = {}
): Promise<unknown> => {
  const res = await router.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
};

test('the menu item asks for confirmation, and an unticked form does nothing', async () => {
  expect(await call(menu, '/regenerate-plates')).toMatchObject({
    showForm: { name: 'regenerateConfirm' },
  });
  const date = addDays(new Date().toISOString().slice(0, 10), 1);
  const stale = await storeStale(date);
  expect(
    await call(forms, '/regenerate-plates', { confirm: false })
  ).toMatchObject({ showToast: expect.stringContaining('Nothing changed') });
  expect(await redis.get(keys.plate(plateNumberFor(date)))).toBe(stale);
});

test('reroll gives one plate new colours from the next attempt, even once posted', async () => {
  const plate = generatePlate(DAY);
  const n = plate.number;
  await redis.set(keys.plate(n), JSON.stringify(plate));
  await redis.hSet(keys.platePost, { [String(n)]: 't3_posted' });
  const r = await rerollPlate(n);
  expect(r.status).toBe('rerolled');
  const after = await getPlate(n);
  expect(after?.attempt).toBeGreaterThan(plate.attempt);
  expect(after?.featured).not.toBe(plate.featured);
  expect(after).toMatchObject({ date: plate.date, number: n, shape: plate.shape });
  expect(after?.rounds).toHaveLength(plate.rounds.length);
  expect(rerollToast(r)).not.toContain('—');
  // A second reroll moves on again.
  const again = await rerollPlate(n);
  expect(again.status === 'rerolled' && again.attempt).toBeGreaterThan(after?.attempt ?? 0);
});

test('reroll refuses a played plate and a missing one', async () => {
  const plate = generatePlate(DAY);
  await redis.set(keys.plate(plate.number), JSON.stringify(plate));
  await startRun(plate, 't2_p', NOW);
  expect(await rerollPlate(plate.number)).toEqual({ status: 'played', plate: plate.number });
  expect(await getPlate(plate.number)).toEqual(plate);
  expect(await rerollPlate(999)).toEqual({ status: 'missing', plate: 999 });
});

test('the reroll menu asks for a plate; the form needs the box ticked', async () => {
  const plate = generatePlate(DAY);
  await redis.set(keys.plate(plate.number), JSON.stringify(plate));
  const post = (router: typeof menu, path: string, body: unknown = {}) =>
    router.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const open: unknown = await (await post(menu, '/reroll-plate')).json();
  expect(open).toMatchObject({ showForm: { name: 'rerollPlate' } });
  const no: unknown = await (await post(forms, '/reroll-plate', { plate: String(plate.number), confirm: false })).json();
  expect(no).toMatchObject({ showToast: 'Nothing changed: tick the box to reroll' });
  expect(await getPlate(plate.number)).toEqual(plate);
  const yes: unknown = await (await post(forms, '/reroll-plate', { plate: String(plate.number), confirm: true })).json();
  expect(yes).toMatchObject({ showToast: expect.stringMatching(/^Plate \d+ has new colours/) });
});

test('a plate whose only run was reset counts as unplayed again', async () => {
  const plate = generatePlate(DAY);
  await redis.set(keys.plate(plate.number), JSON.stringify(plate));
  await startRun(plate, 't2_me', NOW);
  expect((await rerollPlate(plate.number)).status).toBe('played');
  await resetRun(plate, 't2_me');
  // The first-start marker stays, and zeroed stats fields too; neither blocks.
  expect(await redis.hGet(keys.plateStarted, String(plate.number))).toBeDefined();
  await redis.hSet(keys.stats(plate.number), { 'r1:n': '0' });
  expect((await rerollPlate(plate.number)).status).toBe('rerolled');
});
