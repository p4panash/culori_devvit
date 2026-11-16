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
  type RegenerateReport,
} from './regenerate';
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
