/**
 * Demo data (§9.81): loading fills the boards, crowns and flair; a real
 * player's run and crown survive it; clearing takes every demo row back off.
 */
import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { colourId, plateColours } from '../../shared/court';
import { addDays } from '../../shared/engine/calendar';
import { clearDemo, loadDemo } from './demo';
import { keys } from './keys';
import { addToBoard, readBoard } from './leaderboard';
import { ensurePlate } from './plates';
import { readAtlas } from './court';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 120_000 });

const LIVE = '2026-11-29';

test('loads boards, crowns and flair, and clears them without touching real rows', async () => {
  const plates = [];
  for (let d = 10; d >= 0; d--) plates.push(await ensurePlate(addDays(LIVE, -d)));
  const today = plates.at(-1);
  const yesterday = plates.at(-2);
  if (today === undefined || yesterday === undefined) throw new Error('no plates');

  // A real player's run, and a real crown on one of yesterday's colours.
  await redis.hSet(keys.user('t2_real'), { name: 'real_one' });
  await addToBoard(today, 't2_real', { score: 3000, ms: 70_000, lit: 14, finaleCorrect: true });
  const realHex = plateColours(yesterday)[1] ?? '';
  const realCrown = { plate: yesterday.number, name: 'Real', by: 'real_one', hex: realHex, commentId: 't1_real', byMod: false, date: yesterday.date, userId: 't2_real' };
  await redis.hSet(keys.crowned, { [colourId(realHex)]: JSON.stringify(realCrown) });

  const r = await loadDemo(LIVE);
  expect(r.players).toBeGreaterThan(15);
  expect(r.plates).toBe(7);
  expect(r.crowns).toBeGreaterThan(10);

  const board = await readBoard(today, 'today', null, LIVE);
  expect(board.of).toBeGreaterThan(15);
  expect(board.rows).toHaveLength(10);
  expect(board.rows.some((row) => row.flair !== null && row.flair !== undefined)).toBe(true);
  expect(board.rows.some((row) => row.flair === null)).toBe(true);
  for (const row of board.rows) expect(row.points).toBeLessThanOrEqual(4275);
  const week = await readBoard(today, 'week', null, LIVE);
  expect(week.rows[0]?.plays).toBeGreaterThan(1);
  const all = await readBoard(today, 'all', null, LIVE);
  expect(all.rows[0]?.points ?? 0).toBeGreaterThan(week.rows[0]?.points ?? 0);
  expect((await readBoard(today, 'namers', null, LIVE)).rows.length).toBeGreaterThan(3);
  // The real crown is kept; the demo crowned yesterday's featured colour.
  expect(JSON.parse((await redis.hGet(keys.crowned, colourId(realHex))) ?? '{}').name).toBe('Real');
  expect(await redis.hGet(keys.crowned, colourId(yesterday.featured))).toContain('t1_demo');
  expect((await readAtlas()).count).toBe(r.crowns);

  // Loading again doesn't double anything.
  await loadDemo(LIVE);
  expect((await readBoard(today, 'today', null, LIVE)).of).toBe(board.of);

  expect(await clearDemo()).toBe(true);
  const after = await readBoard(today, 'today', null, LIVE);
  expect(after.of).toBe(1);
  expect(after.rows[0]?.name).toBe('real_one');
  expect(await redis.hGetAll(keys.dist(today.number))).toEqual({ '14': '1' });
  expect((await readBoard(today, 'week', null, LIVE)).of).toBe(1);
  expect((await readAtlas()).count).toBe(0);
  expect(await redis.hGet(keys.crowned, colourId(realHex))).toBeDefined();
  expect(await clearDemo()).toBe(false);
});
