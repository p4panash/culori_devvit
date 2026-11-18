import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { ROUND_COUNT } from '../../shared/config';
import type { Plate } from '../../shared/types';
import { fakeComments } from './fakeComments';
import { keys } from './keys';
import { nameColour, readCourt } from './court';
import { readBoard } from './leaderboard';
import { ensurePlate } from './plates';
import { getPostId, plateNumberForPost, repostPlate, rollover } from './posts';
import { canReset, resetRun } from './reset';
import { getShared, shareRun } from './results';
import { getRun, recordPick, startRun } from './runs';
import { currentStreak } from './streaks';
import { SCORING } from '../../shared/config';
import { bossesBeaten } from './bosses';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const noon = (date: string): number => Date.parse(`${date}T12:00:00Z`);
const SAT = '2026-11-28';
const SUN = '2026-11-29';

const play = async (plate: Plate, userId: string, startMs: number, miss: number[] = []) => {
  await startRun(plate, userId, startMs);
  let now = startMs;
  let last;
  for (let k = 0; k < ROUND_COUNT; k++) {
    const r = plate.rounds[k];
    if (r === undefined) throw new Error('no round');
    now += 2700;
    last = await recordPick(plate, userId, `name_${userId}`, now, {
      round: k,
      choice: miss.includes(k) ? (r.answer + 1) % r.choices.length : r.answer,
      ms: 2000,
    });
  }
  if (last === undefined) throw new Error('no picks');
  return last.run;
};

test('resets only on rehearsal plates or outside the public subreddit', () => {
  expect(canReset(0, 'Culori')).toBe(true);
  expect(canReset(-9, 'culori')).toBe(true);
  expect(canReset(7, 'Culori')).toBe(false);
  expect(canReset(7, 'culori')).toBe(false);
  expect(canReset(7, 'Culori_dev')).toBe(true);
});

test('a reset undoes the run, and the plate can be played again', async () => {
  const sat = await ensurePlate(SAT);
  const sun = await ensurePlate(SUN);
  await play(sat, 't2_me', noon(SAT));
  await play(sat, 't2_other', noon(SAT));
  const first = await play(sun, 't2_me', noon(SUN));
  await play(sun, 't2_other', noon(SUN));
  expect(first.bossBonus).toBe(SCORING.bossBonus);
  expect(await bossesBeaten('t2_me')).toBe(1);
  expect(await currentStreak('t2_me', SUN)).toBe(2);

  await redis.hSet(keys.user('t2_me'), { 'tip:match': '1', 'tip:bridge': '2' });
  expect(await resetRun(sun, 't2_me')).toBe('reset');
  expect(await resetRun(sun, 't2_me')).toBe('no-run');
  expect(await redis.hGet(keys.user('t2_me'), 'tip:match')).toBeUndefined();
  expect(await redis.hGet(keys.user('t2_me'), 'tip:bridge')).toBeUndefined();
  expect(await getRun(sun, 't2_me')).toBeNull();

  const today = await readBoard(sun, 'today', 't2_me', SUN);
  expect(today.you?.rank).toBeNull();
  expect(today.of).toBe(1);
  expect(today.finale).toEqual({ n: 1, correct: 1 });
  expect(today.fastest?.name).toBe('name_t2_other');
  const week = await readBoard(sun, 'week', 't2_me', SUN);
  expect(week.you?.plays).toBe(1);
  expect(await redis.hGet(keys.dist(sun.number), '16')).toBe('1');
  const user = await redis.hGetAll(keys.user('t2_me'));
  expect(user).toMatchObject({ plays: '1', bosses: '0', streak: '1', streakDate: SAT });
  expect(await currentStreak('t2_me', SUN)).toBe(1);
  expect(await bossesBeaten('t2_me')).toBe(0);

  // Played again, with the finale missed this time: counted once, no boss.
  const again = await play(sun, 't2_me', noon(SUN) + 600_000, [ROUND_COUNT - 1]);
  expect(again.bossBonus).toBe(0);
  expect(await bossesBeaten('t2_me')).toBe(0);
  const after = await readBoard(sun, 'today', 't2_me', SUN);
  expect(after.of).toBe(2);
  expect(after.finale).toEqual({ n: 2, correct: 1 });
  expect(await currentStreak('t2_me', SUN)).toBe(2);
  expect((await readBoard(sun, 'all', 't2_me', SUN)).you?.plays).toBe(2);
});

test('a reset of an unfinished run just deletes it', async () => {
  const sat = await ensurePlate(SAT);
  await startRun(sat, 't2_half', noon(SAT));
  expect(await resetRun(sat, 't2_half')).toBe('reset');
  expect(await getRun(sat, 't2_half')).toBeNull();
  expect((await readBoard(sat, 'today', 't2_half', SAT)).of).toBe(0);
});

test('repost makes a new post for the live plate; the old one still maps', async () => {
  const now = noon('2026-11-24');
  const first = await rollover(now, { allowRehearsal: false });
  if (first.status !== 'created') throw new Error(first.status);
  const re = await repostPlate(now);
  if (re.status !== 'created') throw new Error(re.status);
  expect(re.plate).toBe(first.plate);
  expect(re.previous).toBe(first.postId);
  expect(re.postId).not.toBe(first.postId);
  expect(await getPostId(re.plate)).toBe(re.postId);
  expect(await plateNumberForPost(first.postId)).toBe(re.plate);
  expect(await plateNumberForPost(re.postId)).toBe(re.plate);
  // The daily rollover then sees the new post and doesn't post again.
  const later = await rollover(now + 60_000, { allowRehearsal: false });
  expect(later).toMatchObject({ status: 'exists', postId: re.postId });
});

test('repost works with no earlier post, rehearsal plates included', async () => {
  const re = await repostPlate(noon('2026-11-14'));
  expect(re).toMatchObject({ status: 'created', previous: null });
});

test('a reset forgets the share and the colour name, so both can be tried again', async () => {
  const sat = await ensurePlate(SAT);
  const me = { userId: 't2_me', username: 'me' };
  const port = fakeComments({ username: 'me' });
  await play(sat, me.userId, noon(SAT));
  // The spin's colour, which is the one that can be named.
  const spun = (await readCourt(port, sat, me.userId, noon(SAT) + 30_000)).colour ?? '';
  const body = { hex: spun, name: 'Dusty Plum' };
  expect(await shareRun(port, sat, 't3_sat', me)).toMatchObject({ status: 'posted' });
  expect(await nameColour(port, sat, 't3_sat', me, body, noon(SAT) + 60_000)).toMatchObject({
    status: 'posted',
  });

  expect(await resetRun(sat, me.userId)).toBe('reset');
  expect(await getShared(sat.number, me.userId)).toBeNull();

  await play(sat, me.userId, noon(SAT) + 180_000);
  expect((await readCourt(port, sat, me.userId, noon(SAT) + 200_000)).mine).toBeNull();
  expect(await shareRun(port, sat, 't3_sat', me)).toMatchObject({ status: 'posted' });
  expect(await nameColour(port, sat, 't3_sat', me, body, noon(SAT) + 240_000)).toMatchObject({
    status: 'posted',
  });
});
