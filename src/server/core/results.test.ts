import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { ROUND_COUNT } from '../../shared/config';
import { NOT_AS_YOU } from '../../shared/share';
import type { Plate } from '../../shared/types';
import { fakeComments } from './fakeComments';
import { ensurePlate } from './plates';
import { finishRun, recordPick, startRun } from './runs';
import { ensureResultsComment, getShared, resultsAfterPost, shareRun } from './results';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const OPEN = Date.parse('2026-11-23T12:00:00Z');
const POST = 't3_plate1';
const ann = { userId: 't2_ann', username: 'ann' };

const finish = async (plate: Plate, misses: readonly number[]) => {
  await startRun(plate, ann.userId, OPEN);
  let now = OPEN;
  for (let k = 0; k < ROUND_COUNT; k++) {
    now += 2500;
    const r = plate.rounds[k];
    if (r === undefined) throw new Error('round');
    const choice = misses.includes(k) ? (r.answer + 1) % r.choices.length : r.answer;
    await recordPick(plate, ann.userId, ann.username, now, { round: k, choice, ms: 1800 });
  }
  await finishRun(plate, ann.userId, ann.username, now + 100);
};

test('one Results comment per post, as the app, stickied', async () => {
  const plate = await ensurePlate('2026-11-23');
  const port = fakeComments({ username: 'ann' });
  const [a, b] = await Promise.all([
    ensureResultsComment(port, POST, plate),
    ensureResultsComment(port, POST, plate),
  ]);
  const ids = [a, b].filter((x) => x !== null);
  expect(new Set(ids).size).toBe(1);
  expect(port.all).toHaveLength(1);
  expect(port.all[0]).toMatchObject({ parentId: POST, as: 'APP', stickied: true });
  expect(port.all[0]?.text).toMatch(/^\*\*Results · Plate № 1\*\*/);
  await resultsAfterPost(port, POST, 1);
  await resultsAfterPost(port, 't3_repost', 1);
  expect(port.all.map((c) => c.parentId)).toEqual([POST, 't3_repost']);
});

test('a failed sticky still keeps the Results comment', async () => {
  const plate = await ensurePlate('2026-11-23');
  const port = fakeComments({ username: 'ann' });
  port.sticky = async () => {
    throw new Error('not a mod');
  };
  expect(await ensureResultsComment(port, POST, plate)).toBe(port.all[0]?.id);
});

test('share replies to the Results comment as the player, from the stored run, once', async () => {
  const plate = await ensurePlate('2026-11-23');
  const port = fakeComments({ username: 'ann' });
  expect(await shareRun(port, plate, POST, ann)).toEqual({ status: 'not-done' });
  await finish(plate, [3, 7]);
  const r = await shareRun(port, plate, POST, ann);
  expect(r).toMatchObject({ status: 'posted', asApp: false });
  const [results, reply] = port.all;
  expect(reply).toMatchObject({ parentId: results?.id, as: 'USER' });
  expect(reply?.text).toMatch(/^\*\*[\d,]+\*\* points · \*\*14\/16\*\* colours · \*\*0:\d\d\*\*$/);

  const again = await shareRun(port, plate, POST, ann);
  expect(again).toMatchObject({ status: 'already', permalink: reply?.permalink });
  expect(port.all).toHaveLength(2);
  expect((await getShared(1, ann.userId))?.id).toBe(reply?.id);
});

test('share Reddit refuses to post as the player posts nothing', async () => {
  const plate = await ensurePlate('2026-11-23');
  const port = fakeComments({ username: 'ann', userFails: true });
  await finish(plate, []);
  expect(await shareRun(port, plate, POST, ann)).toEqual({ status: 'rejected', message: NOT_AS_YOU });
  expect(port.all.filter((c) => c.parentId !== POST)).toHaveLength(0);
  expect(await getShared(plate.number, ann.userId)).toBeNull();
});

test('share returned under the app’s name is edited to credit the player', async () => {
  const plate = await ensurePlate('2026-11-23');
  const port = fakeComments({ username: 'ann', appAuthor: true });
  await finish(plate, []);
  expect(await shareRun(port, plate, POST, ann)).toMatchObject({ status: 'posted', asApp: true });
  expect(port.all[1]?.text).toMatch(/\n\nShared by u\/ann$/);
});

test('share carries the player’s message, checked first', async () => {
  const plate = await ensurePlate('2026-11-23');
  const port = fakeComments({ username: 'ann' });
  await finish(plate, []);
  expect(await shareRun(port, plate, POST, ann, 'see www.spam.io')).toEqual({
    status: 'rejected',
    message: 'No links, please.',
  });
  expect(await shareRun(port, plate, POST, ann, 'fucking easy')).toEqual({
    status: 'rejected',
    message: 'Try other words.',
  });
  expect(port.all).toHaveLength(0);
  expect(await shareRun(port, plate, POST, ann, '  Clean   sweep ')).toMatchObject({ status: 'posted' });
  expect(port.all[1]?.text).toMatch(/\*\*16\/16\*\* colours · \*\*0:\d\d\*\*\n\nClean sweep$/);
});
