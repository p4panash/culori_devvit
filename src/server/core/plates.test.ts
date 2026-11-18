import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { generatePlate } from '../../shared/engine/plate';
import { keys } from './keys';
import { ensurePlate, getPlateForDate, topUpQueue } from './plates';
import {
  getPostId,
  hintOf,
  plateForPost,
  plateNumberForPost,
  postTestWeek,
  postTitle,
  rollover,
  testWeeks,
} from './posts';

const test = createDevvitTest();
const at = (iso: string): number => Date.parse(iso);

vi.setConfig({ testTimeout: 60_000 });

test('the queue fills 14 days from the live plate, once', async () => {
  const first = await topUpQueue(at('2026-11-23T10:00:00Z'));
  expect(first.added).toHaveLength(14);
  expect(first.added[0]).toBe('2026-11-23');
  expect(first.through).toBe('2026-12-06');
  expect(first.blocked).toBeNull();

  const again = await topUpQueue(at('2026-11-23T12:00:00Z'));
  expect(again.added).toEqual([]);
});

test('the queue runs through Fan week and stops at Arrow', async () => {
  // From 30 Nov the 14-day window ends exactly on 13 Dec, Square's last day.
  const q = await topUpQueue(at('2026-11-30T10:00:00Z'));
  expect(q.added).toHaveLength(14);
  expect(q.added[7]).toBe('2026-12-07');
  expect(q.through).toBe('2026-12-13');
  expect(q.blocked).toBeNull();
  expect((await getPlateForDate('2026-12-13'))?.shape).toBe('square');

  // Fan is built (§9.52): the next rollover adds its Monday.
  const fan = await topUpQueue(at('2026-12-01T09:00:30Z'));
  expect(fan.added).toEqual(['2026-12-14']);
  expect((await getPlateForDate('2026-12-14'))?.shape).toBe('fan');

  // A week on, the window reaches Arrow week and reports it.
  const next = await topUpQueue(at('2026-12-08T09:00:30Z'));
  expect(next.added.at(-1)).toBe('2026-12-20');
  expect(next.through).toBe('2026-12-20');
  expect(next.blocked).toEqual({
    date: '2026-12-21',
    reason: 'no generator for arrow',
  });
  expect(await redis.hGet(keys.cfg, 'queueBlocked')).toBe(
    '2026-12-21: no generator for arrow'
  );
  expect(await redis.hGet(keys.cfg, 'queuedThrough')).toBe('2026-12-20');
  await expect(ensurePlate('2026-12-21')).rejects.toThrow(/arrow/);
});

test('before 09:00 UTC the live plate is still yesterday’s', async () => {
  const q = await topUpQueue(at('2026-11-24T08:59:00Z'), 1);
  expect(q.added).toEqual(['2026-11-23']);
});

test('stored plates are immutable and match the generator', async () => {
  const stored = await ensurePlate('2026-11-23');
  expect(JSON.stringify(stored)).toBe(
    JSON.stringify(generatePlate('2026-11-23'))
  );
  // A later write (say, from a changed engine) can't replace it.
  await redis.set(keys.plate(1), '{"tampered":true}', { nx: true });
  expect(await getPlateForDate('2026-11-23')).toEqual(stored);
});

test('rollover creates one post per day and is idempotent', async ({
  mocks,
}) => {
  const submit = vi.spyOn(
    mocks.reddit.linksAndComments.plugin,
    'SubmitCustomPost'
  );
  const now = at('2026-11-26T09:00:30Z');

  const first = await rollover(now, { allowRehearsal: false });
  expect(first.status).toBe('created');
  const second = await rollover(now + 60_000, { allowRehearsal: false });
  expect(second.status).toBe('exists');
  expect(submit).toHaveBeenCalledTimes(1);

  if (first.status !== 'created') throw new Error('unreachable');
  expect(first.plate).toBe(4);
  expect(await getPostId(4)).toBe(first.postId);
  expect(await plateNumberForPost(first.postId)).toBe(4);
  expect(submit.mock.calls[0]?.[0].title).toBe('Plate № 4 · Thu 26 Nov');
});

test('two concurrent rollovers still make one post', async ({ mocks }) => {
  const submit = vi.spyOn(
    mocks.reddit.linksAndComments.plugin,
    'SubmitCustomPost'
  );
  const now = at('2026-11-23T09:00:00Z');
  const results = await Promise.all([
    rollover(now, { allowRehearsal: false }),
    rollover(now, { allowRehearsal: false }),
  ]);
  expect(results.filter((r) => r.status === 'created')).toHaveLength(1);
  expect(submit).toHaveBeenCalledTimes(1);
});

test('the scheduler never posts a rehearsal; the menu action can', async ({
  mocks,
}) => {
  const submit = vi.spyOn(
    mocks.reddit.linksAndComments.plugin,
    'SubmitCustomPost'
  );
  const now = at('2026-11-12T15:00:00Z');
  expect((await rollover(now, { allowRehearsal: false })).status).toBe(
    'pre-epoch'
  );
  expect(submit).not.toHaveBeenCalled();

  const r = await rollover(now, { allowRehearsal: true });
  expect(r.status).toBe('created');
  expect(submit.mock.calls[0]?.[0].title).toBe('Rehearsal plate · Thu 12 Nov');
});

test('post titles', () => {
  expect(postTitle(generatePlate('2026-12-06'))).toBe('Plate № 14 · Sun 6 Dec');
});

test('a post’s plate comes from the lookup, with postData only a hint', async () => {
  const a = await ensurePlate('2026-11-23');
  const b = await ensurePlate('2026-11-24');
  await redis.hSet(keys.plateByPost, { t3_a: String(a.number) });

  expect(hintOf({ plate: a.number, date: a.date })).toBe(a.number);
  expect(hintOf(undefined)).toBeNull();
  expect(hintOf({ plate: 'x' })).toBeNull();

  expect((await plateForPost('t3_a', a.number))?.number).toBe(a.number);
  // A missing or wrong hint still finds the right plate.
  expect((await plateForPost('t3_a', null))?.number).toBe(a.number);
  expect((await plateForPost('t3_a', b.number))?.number).toBe(a.number);
  // Not a plate post, whatever the hint says.
  expect(await plateForPost('t3_none', b.number)).toBeNull();
});

test('test weeks run from the live week while every day builds (§9.56)', () => {
  const weeks = testWeeks(at('2026-11-18T12:00:00Z'));
  expect(weeks.map((w) => w.monday)).toEqual([
    '2026-11-16',
    '2026-11-23',
    '2026-11-30',
    '2026-12-07',
    '2026-12-14',
  ]);
  expect(weeks[0]?.label).toBe('Mon 16 Nov to Sun 22 Nov · Bridge, rehearsal');
  expect(weeks[4]?.label).toBe('Mon 14 Dec to Sun 20 Dec · Fan');
});

test('a test week posts seven unpinned posts, Monday on top, and leaves the daily post alone', async ({ mocks }) => {
  const submit = vi.spyOn(mocks.reddit.linksAndComments.plugin, 'SubmitCustomPost');
  const result = await postTestWeek('2026-11-23');
  expect(submit).toHaveBeenCalledTimes(7);
  expect(submit.mock.calls.map((c) => c[0].title)).toEqual([
    'Plate № 7 · Sun 29 Nov · test',
    'Plate № 6 · Sat 28 Nov · test',
    'Plate № 5 · Fri 27 Nov · test',
    'Plate № 4 · Thu 26 Nov · test',
    'Plate № 3 · Wed 25 Nov · test',
    'Plate № 2 · Tue 24 Nov · test',
    'Plate № 1 · Mon 23 Nov · test',
  ]);
  for (const p of result.posted) {
    expect(await plateNumberForPost(p.postId)).toBe(p.plate);
    expect(await getPostId(p.plate)).toBeNull();
  }
  expect(await redis.hGet(keys.cfg, 'currentPlate')).toBeUndefined();
  // The day's rollover still makes the real post.
  const real = await rollover(at('2026-11-26T09:00:30Z'), { allowRehearsal: false });
  expect(real.status).toBe('created');
});

