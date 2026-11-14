import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { NAME_ERRORS } from '../../shared/names';
import { NOT_AS_YOU } from '../../shared/share';
import { fakeComments } from './fakeComments';
import { keys } from './keys';
import { getPlate, ensurePlate } from './plates';
import {
  crownByMod,
  disqualify,
  getCrowned,
  readNames,
  removeName,
  suggestName,
  tallyClosed,
  tallyNames,
} from './names';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const at = (iso: string): number => Date.parse(iso);
const DAY1 = '2026-11-23';
const OPEN = at('2026-11-23T12:00:00Z');
const POST = 't3_plate1';
const ann = { userId: 't2_ann', username: 'ann' };
const bob = { userId: 't2_bob', username: 'bob' };

const posted = (r: Awaited<ReturnType<typeof suggestName>>) => {
  if (r.status !== 'posted') throw new Error(`rejected: ${r.message}`);
  return r.name;
};

test('a name posts as a top-level comment by the player', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  const r = await suggestName(port, plate, POST, ann, '  dusty   Plum ', OPEN);
  const name = posted(r);
  expect(r.status === 'posted' && r.asApp).toBe(false);
  expect(name).toMatchObject({ name: 'dusty Plum', by: 'ann', mine: true });
  const c = port.byId(name.commentId);
  expect(c).toMatchObject({ parentId: POST, as: 'USER', text: "My name for Plate № 1's colour: **dusty Plum**" });
  expect(await redis.zCard(keys.names(1))).toBe(1);
  expect(await redis.hGet(keys.nameUsers(1), ann.userId)).toBe(name.commentId);
});

test('format, banned words, one per player and duplicates are refused', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  const msg = async (u: typeof ann, raw: string) => {
    const r = await suggestName(port, plate, POST, u, raw, OPEN);
    return r.status === 'rejected' ? r.message : 'posted';
  };
  expect(await msg(ann, 'x')).toBe(NAME_ERRORS.length);
  expect(await msg(ann, 'Plum 2')).toBe(NAME_ERRORS.chars);
  expect(await msg(ann, 'a b c d')).toBe(NAME_ERRORS.words);
  expect(await msg(ann, 'Fucking Teal')).toBe(NAME_ERRORS.banned);
  expect(port.all).toHaveLength(0);
  expect(await msg(ann, 'Dusty Plum')).toBe('posted');
  expect(await msg(ann, 'Old Brass')).toBe(NAME_ERRORS.once);
  expect(await msg(bob, 'dusty-plum')).toBe(NAME_ERRORS.taken);
  // Bob's refused duplicate doesn't use up his one name.
  expect(await msg(bob, 'Old Brass')).toBe('posted');
});

test('closed after the plate closes or once crowned', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  const late = await suggestName(port, plate, POST, ann, 'Dusty Plum', at('2026-11-24T09:00:00Z'));
  expect(late).toEqual({ status: 'rejected', message: NAME_ERRORS.closed });
  const r = posted(await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN));
  await crownByMod(r.commentId, getPlate);
  const after = await suggestName(port, plate, POST, bob, 'Old Brass', OPEN);
  expect(after).toEqual({ status: 'rejected', message: NAME_ERRORS.closed });
});

test('when Reddit refuses to post as the player, nothing is posted and the name is free', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann', userFails: true });
  const r = await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN);
  expect(r).toEqual({ status: 'rejected', message: NOT_AS_YOU });
  expect(port.all).toHaveLength(0);
  const again = await suggestName(fakeComments({ username: 'ann' }), plate, POST, ann, 'Dusty Plum', OPEN);
  expect(again.status).toBe('posted');
});

test('a comment returned under another author is edited to credit the player', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann', appAuthor: true });
  const r = await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN);
  expect(r.status === 'posted' && r.asApp).toBe(true);
  expect(port.all[0]?.text).toMatch(/\n\nSuggested by u\/ann$/);
});

test('a failed post releases the reservations', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann', appAuthor: true });
  port.edit = async () => {
    throw new Error('reddit down');
  };
  await expect(suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN)).rejects.toThrow();
  expect(await redis.hGet(keys.nameUsers(1), ann.userId)).toBeUndefined();
  expect(await redis.hGet(keys.nameNorm(1), 'dustyplum')).toBeUndefined();
});

test('leading names: by votes, earliest on ties, removed ones skipped, yours added', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'x' });
  const ids: string[] = [];
  for (const [i, text] of ['Alpha Rose', 'Beta Blue', 'Gamma Green', 'Delta Dun', 'Eps Ecru'].entries()) {
    ids.push(posted(await suggestName(port, plate, POST, { userId: `t2_${i}`, username: `u${i}` }, text, OPEN + i)).commentId);
  }
  port.vote(ids[0] ?? '', 3);
  port.vote(ids[1] ?? '', 5);
  port.vote(ids[2] ?? '', 3);
  port.vote(ids[3] ?? '', 9);
  const gone = port.byId(ids[3] ?? '');
  if (gone !== undefined) gone.gone = true;
  await redis.del(keys.namesTop(1));
  const sheet = await readNames(port, plate, 't2_4', OPEN);
  expect(sheet.leading.map((l) => l.name)).toEqual(['Beta Blue', 'Alpha Rose', 'Gamma Green', 'Eps Ecru']);
  expect(sheet.leading[3]?.mine).toBe(true);
  expect(sheet).toMatchObject({ count: 5, mine: true, open: true, hex: plate.featured, crowned: null });
});

test('names carry the suggester’s avatar, or their disc', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'x' });
  await redis.hSet(keys.user(ann.userId), { avatar: 'https://i.redd.it/ann.png', disc: '#AA3355' });
  const r = await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN);
  expect(posted(r)).toMatchObject({ avatar: 'https://i.redd.it/ann.png', disc: '#AA3355' });
  posted(await suggestName(port, plate, POST, bob, 'Sea Glass', OPEN + 1));
  const sheet = await readNames(port, plate, null, OPEN);
  expect(sheet.leading.map((l) => [l.by, l.avatar])).toEqual([
    ['ann', 'https://i.redd.it/ann.png'],
    ['bob', null],
  ]);
  expect(sheet.leading[1]?.disc).toMatch(/^#/);
});

test('the leading list is cached for 60 s, and a new name clears it', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  const a = posted(await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN));
  await readNames(port, plate, null, OPEN);
  port.vote(a.commentId, 7);
  expect((await readNames(port, plate, null, OPEN)).leading[0]?.votes).toBe(1);
  await suggestName(port, plate, POST, bob, 'Old Brass', OPEN);
  expect((await readNames(port, plate, null, OPEN)).leading[0]?.votes).toBe(7);
});

test('the tally crowns the top live name, earliest on ties, once', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'x' });
  const a = posted(await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN));
  const b = posted(await suggestName(port, plate, POST, bob, 'Old Brass', OPEN + 1));
  const c = posted(await suggestName(port, plate, POST, { userId: 't2_cy', username: 'cy' }, 'Wet Slate', OPEN + 2));
  port.vote(a.commentId, 4);
  port.vote(b.commentId, 4);
  port.vote(c.commentId, 10);
  await disqualify(c.commentId);
  const r = await tallyNames(port, plate);
  expect(r).toMatchObject({ status: 'crowned', crowned: { name: 'Dusty Plum', by: 'ann', hex: plate.featured, plate: 1, byMod: false } });
  port.vote(b.commentId, 50);
  expect((await tallyNames(port, plate)).status).toBe('already');
  expect((await getCrowned(1))?.name).toBe('Dusty Plum');
});

test('the rollover tallies the plate that just closed', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  posted(await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN));
  const r = await tallyClosed(port, at('2026-11-24T09:00:10Z'));
  expect(r).toMatchObject({ plate: 1, status: 'crowned' });
  expect((await tallyClosed(port, at('2026-11-24T09:00:10Z'))).status).toBe('already');
  expect((await tallyNames(port, plate)).status).toBe('already');
});

test('no names, no crown', async () => {
  const plate = await ensurePlate(DAY1);
  expect(await tallyNames(fakeComments({ username: 'x' }), plate)).toEqual({ status: 'none' });
});

test('a moderator crown replaces the tally’s; disqualifying it withdraws it', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'x' });
  const a = posted(await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN));
  const b = posted(await suggestName(port, plate, POST, bob, 'Old Brass', OPEN));
  port.vote(a.commentId, 9);
  await tallyNames(port, plate);
  expect(await crownByMod(b.commentId, getPlate)).toEqual({ status: 'done', name: 'Old Brass', plate: 1 });
  expect(await getCrowned(1)).toMatchObject({ name: 'Old Brass', by: 'bob', byMod: true });
  await disqualify(b.commentId);
  expect(await getCrowned(1)).toBeNull();
  expect(await crownByMod('t1_nothing', getPlate)).toEqual({ status: 'not-a-name' });
  expect(await disqualify('t1_nothing')).toEqual({ status: 'not-a-name' });
});

test('a deleted comment removes the entry, freeing the player and the name', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  const a = posted(await suggestName(port, plate, POST, ann, 'Dusty Plum', OPEN));
  await crownByMod(a.commentId, getPlate);
  expect(await removeName(a.commentId)).toBe(true);
  expect(await getCrowned(1)).toBeNull();
  expect(await redis.zCard(keys.names(1))).toBe(0);
  expect((await suggestName(port, plate, POST, bob, 'Dusty Plum', OPEN)).status).toBe('posted');
  expect((await suggestName(port, plate, POST, ann, 'Old Brass', OPEN)).status).toBe('posted');
  expect(await removeName('t1_other')).toBe(false);
});
