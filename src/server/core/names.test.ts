import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { colourId, plateColours } from '../../shared/court';
import { NAME_ERRORS } from '../../shared/names';
import { NOT_AS_YOU } from '../../shared/share';
import type { Plate } from '../../shared/types';
import { fakeComments, type FakeComments } from './fakeComments';
import { keys } from './keys';
import { getPlate, ensurePlate } from './plates';
import {
  CROWN_WEIGHT,
  countDuel,
  crownByMod,
  crownFor,
  crownsOn,
  disqualify,
  getCrowned,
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
const user = (i: number) => ({ userId: `t2_u${i}`, username: `u${i}` });

const name = async (
  port: FakeComments,
  plate: Plate,
  who: { userId: string; username: string },
  text: string,
  hex: string,
  t = OPEN
) => {
  const r = await suggestName(port, plate, POST, who, text, hex, 'typed', t);
  if (r.status !== 'posted') throw new Error(`rejected: ${r.message}`);
  return r.entry;
};

/** Sets an entry's duel record directly. */
const record = (id: string, wins: number, duels: number) =>
  redis.hSet(keys.name(id), { wins: String(wins), duels: String(duels) });

test('a name posts as a top-level comment by the player, for one colour', async () => {
  const plate = await ensurePlate(DAY1);
  const hex = plateColours(plate)[2] ?? '';
  const port = fakeComments({ username: 'ann' });
  const r = await suggestName(port, plate, POST, ann, '  feral   Pistachio ', hex, 'cards', OPEN);
  if (r.status !== 'posted') throw new Error('rejected');
  expect(r.asApp).toBe(false);
  expect(r.entry).toMatchObject({ text: 'feral Pistachio', hex, source: 'cards', duels: 0, wins: 0 });
  expect(port.byId(r.entry.commentId)).toMatchObject({
    parentId: POST,
    as: 'USER',
    text: `My name for ${hex} on Plate № 1: **feral Pistachio**`,
  });
  expect(await redis.zCard(keys.names(1))).toBe(1);
  expect(await redis.zCard(keys.namesFor(1, colourId(hex)))).toBe(1);
  expect(await redis.hGet(keys.nameUsers(1), ann.userId)).toBe(r.entry.commentId);
});

test('format, banned words, one per player and duplicates per colour are refused', async () => {
  const plate = await ensurePlate(DAY1);
  const [h0 = '', h1 = ''] = plateColours(plate);
  const port = fakeComments({ username: 'ann' });
  const msg = async (u: typeof ann, raw: string, hex = h0) => {
    const r = await suggestName(port, plate, POST, u, raw, hex, 'typed', OPEN);
    return r.status === 'rejected' ? r.message : 'posted';
  };
  expect(await msg(ann, 'x')).toBe(NAME_ERRORS.length);
  expect(await msg(ann, 'Plum 2')).toBe(NAME_ERRORS.chars);
  expect(await msg(ann, 'a b c d')).toBe(NAME_ERRORS.words);
  expect(await msg(ann, 'Fucking Teal')).toBe(NAME_ERRORS.banned);
  expect(port.all).toHaveLength(0);
  expect(await msg(ann, 'Dusty Plum')).toBe('posted');
  expect(await msg(ann, 'Old Brass', h1)).toBe(NAME_ERRORS.once);
  expect(await msg(bob, 'dusty-plum')).toBe(NAME_ERRORS.taken);
  // The same name on another colour is fine, and the refusal didn't use Bob's name up.
  expect(await msg(bob, 'Dusty Plum', h1)).toBe('posted');
});

test('closed after the plate closes, once the colour is crowned, or off the plate', async () => {
  const plate = await ensurePlate(DAY1);
  const [h0 = '', h1 = ''] = plateColours(plate);
  const port = fakeComments({ username: 'ann' });
  const closed = { status: 'rejected', message: NAME_ERRORS.closed };
  expect(
    await suggestName(port, plate, POST, ann, 'Dusty Plum', h0, 'typed', at('2026-11-24T09:00:00Z'))
  ).toEqual(closed);
  expect(await suggestName(port, plate, POST, ann, 'Dusty Plum', '#123456', 'typed', OPEN)).toEqual(
    closed
  );
  const a = await name(port, plate, ann, 'Dusty Plum', h0);
  await crownByMod(a.commentId, getPlate);
  expect(await suggestName(port, plate, POST, bob, 'Old Brass', h0, 'typed', OPEN)).toEqual(closed);
  expect((await suggestName(port, plate, POST, bob, 'Old Brass', h1, 'typed', OPEN)).status).toBe(
    'posted'
  );
});

test('when Reddit refuses to post as the player, nothing is posted and the name is free', async () => {
  const plate = await ensurePlate(DAY1);
  const hex = plate.featured;
  const port = fakeComments({ username: 'ann', userFails: true });
  const r = await suggestName(port, plate, POST, ann, 'Dusty Plum', hex, 'typed', OPEN);
  expect(r).toEqual({ status: 'rejected', message: NOT_AS_YOU });
  expect(port.all).toHaveLength(0);
  await name(fakeComments({ username: 'ann' }), plate, ann, 'Dusty Plum', hex);
});

test('a comment returned under the app’s name is edited to credit the player', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann', appAuthor: true });
  const r = await suggestName(port, plate, POST, ann, 'Dusty Plum', plate.featured, 'typed', OPEN);
  expect(r.status === 'posted' && r.asApp).toBe(true);
  expect(port.all[0]?.text).toMatch(/\n\nSuggested by u\/ann$/);
  expect(port.all[0]?.text).not.toContain('—');
});

test('a failed post releases the reservations', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann', appAuthor: true });
  port.edit = async () => {
    throw new Error('reddit down');
  };
  await expect(
    suggestName(port, plate, POST, ann, 'Dusty Plum', plate.featured, 'typed', OPEN)
  ).rejects.toThrow();
  expect(await redis.hGet(keys.nameUsers(1), ann.userId)).toBeUndefined();
  expect(await redis.hGet(keys.nameNorm(1, colourId(plate.featured)), 'dustyplum')).toBeUndefined();
});

test('the tally crowns each named colour: win rate first (5 duels or more), then comment score', async () => {
  const plate = await ensurePlate(DAY1);
  const [h0 = '', h1 = '', h2 = ''] = plateColours(plate);
  const port = fakeComments({ username: 'x' });
  // Colour 0: a 4-of-5 name beats a 2-of-5 name with far more upvotes, and
  // a 3-of-3 name doesn't qualify.
  const best = await name(port, plate, user(1), 'Feral Pistachio', h0);
  const loud = await name(port, plate, user(2), 'Cursed Tuesday', h0, OPEN + 1);
  const few = await name(port, plate, user(3), 'Soggy Toast', h0, OPEN + 2);
  await record(best.commentId, 4, 5);
  await record(loud.commentId, 2, 5);
  await record(few.commentId, 3, 3);
  port.vote(loud.commentId, 40);
  // Colour 1: equal win rates; comment score breaks the tie.
  const tieA = await name(port, plate, user(4), 'Damp Sock', h1);
  const tieB = await name(port, plate, user(5), 'Lonely Owl', h1, OPEN + 1);
  await record(tieA.commentId, 3, 6);
  await record(tieB.commentId, 3, 6);
  port.vote(tieB.commentId, 5);
  // Colour 2: nobody has 5 duels: the most upvoted, earliest on ties.
  const earlyC = await name(port, plate, user(6), 'Smug Kettle', h2);
  await name(port, plate, user(7), 'Tiny Crisis', h2, OPEN + 1);
  port.vote(earlyC.commentId, 2);

  const r = await tallyNames(port, plate);
  expect(r.already).toBe(0);
  const crowned = Object.fromEntries(r.crowned.map((c) => [c.hex, c.name]));
  expect(crowned).toEqual({ [h0]: 'Feral Pistachio', [h1]: 'Lonely Owl', [h2]: 'Smug Kettle' });
  expect(await crownFor(h0)).toMatchObject({ by: 'u1', plate: 1, date: DAY1, byMod: false });
  expect(await redis.zScore(keys.atlas, colourId(h0))).toBe(1);
  expect(await redis.zScore(keys.namers, 't2_u1')).toBe(CROWN_WEIGHT);
  expect((await crownsOn(plate)).length).toBe(3);

  // Idempotent: a second tally changes nothing.
  port.vote(loud.commentId, 400);
  await record(loud.commentId, 5, 5);
  expect(await tallyNames(port, plate)).toEqual({ crowned: [], already: 3 });
  expect((await crownFor(h0))?.name).toBe('Feral Pistachio');
});

test('the tally skips removed and disqualified names', async () => {
  const plate = await ensurePlate(DAY1);
  const hex = plate.featured;
  const port = fakeComments({ username: 'x' });
  const a = await name(port, plate, ann, 'Dusty Plum', hex);
  const b = await name(port, plate, bob, 'Old Brass', hex, OPEN + 1);
  const c = await name(port, plate, user(3), 'Wet Slate', hex, OPEN + 2);
  port.vote(b.commentId, 9);
  port.vote(c.commentId, 10);
  const gone = port.byId(c.commentId);
  if (gone !== undefined) gone.gone = true;
  await disqualify(b.commentId);
  const r = await tallyNames(port, plate);
  expect(r.crowned.map((x) => x.name)).toEqual(['Dusty Plum']);
  expect((await getCrowned(1))?.commentId).toBe(a.commentId);
});

test('the rollover tallies the plate that just closed', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  await name(port, plate, ann, 'Dusty Plum', plate.featured);
  const r = await tallyClosed(port, at('2026-11-24T09:00:10Z'));
  expect(r).toMatchObject({ plate: 1, already: 0 });
  expect(r.crowned).toHaveLength(1);
  expect(await tallyClosed(port, at('2026-11-24T09:00:10Z'))).toMatchObject({ crowned: [], already: 1 });
});

test('no names, no crown; a crown from before M8b is still read', async () => {
  const plate = await ensurePlate(DAY1);
  expect(await tallyNames(fakeComments({ username: 'x' }), plate)).toEqual({ crowned: [], already: 0 });
  expect(await getCrowned(1)).toBeNull();
  await redis.hSet(keys.named, {
    '1': JSON.stringify({ plate: 1, name: 'Old Brass', by: 'bob', hex: plate.featured, commentId: 't1_old', byMod: false }),
  });
  expect(await getCrowned(1)).toMatchObject({ name: 'Old Brass', date: DAY1 });
});

test('a moderator crown replaces the tally’s; disqualifying it withdraws it', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'x' });
  const a = await name(port, plate, ann, 'Dusty Plum', plate.featured);
  const b = await name(port, plate, bob, 'Old Brass', plate.featured);
  port.vote(a.commentId, 9);
  await tallyNames(port, plate);
  expect(await crownByMod(b.commentId, getPlate)).toEqual({ status: 'done', name: 'Old Brass', plate: 1 });
  expect(await getCrowned(1)).toMatchObject({ name: 'Old Brass', by: 'bob', byMod: true });
  expect(await redis.zScore(keys.namers, ann.userId)).toBeUndefined();
  expect(await redis.zScore(keys.namers, bob.userId)).toBe(CROWN_WEIGHT);
  await disqualify(b.commentId);
  expect(await getCrowned(1)).toBeNull();
  expect(await redis.zScore(keys.atlas, colourId(plate.featured))).toBeUndefined();
  expect(await redis.zScore(keys.namers, bob.userId)).toBeUndefined();
  expect(await crownByMod('t1_nothing', getPlate)).toEqual({ status: 'not-a-name' });
  expect(await disqualify('t1_nothing')).toEqual({ status: 'not-a-name' });
});

test('duel counts: both sides judged, the winner’s namer gains a win', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'x' });
  const a = await name(port, plate, ann, 'Dusty Plum', plate.featured);
  const b = await name(port, plate, bob, 'Old Brass', plate.featured);
  await countDuel(a.commentId, b.commentId);
  await countDuel(a.commentId, 'pool:3');
  expect(await redis.hMGet(keys.name(a.commentId), ['wins', 'duels'])).toEqual(['2', '2']);
  expect(await redis.hMGet(keys.name(b.commentId), ['wins', 'duels'])).toEqual(['0', '1']);
  expect(await redis.zScore(keys.namers, ann.userId)).toBe(2);
  // A disqualified name's wins leave the board and stop counting there.
  await disqualify(a.commentId);
  expect(await redis.zScore(keys.namers, ann.userId)).toBeUndefined();
  await countDuel(a.commentId, b.commentId);
  expect(await redis.zScore(keys.namers, ann.userId)).toBeUndefined();
});

test('a deleted comment removes the entry and its text, its crown and its wins', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  const a = await name(port, plate, ann, 'Dusty Plum', plate.featured);
  await countDuel(a.commentId, 'pool:1');
  await crownByMod(a.commentId, getPlate);
  expect(await redis.zScore(keys.namers, ann.userId)).toBe(CROWN_WEIGHT + 1);
  expect(await removeName(a.commentId)).toBe(true);
  expect(await redis.exists(keys.name(a.commentId))).toBe(0);
  expect(await getCrowned(1)).toBeNull();
  expect(await redis.zCard(keys.atlas)).toBe(0);
  expect(await redis.zScore(keys.namers, ann.userId)).toBeUndefined();
  expect(await redis.zCard(keys.names(1))).toBe(0);
  expect(await redis.zCard(keys.namesFor(1, colourId(plate.featured)))).toBe(0);
  await name(port, plate, bob, 'Dusty Plum', plate.featured);
  await name(port, plate, ann, 'Old Brass', plate.featured);
  expect(await removeName('t1_other')).toBe(false);
});
