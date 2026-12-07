import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { colourId, plateColours, poolName } from '../../shared/court';
import { NAME_ERRORS, nameCommentText, type NowName } from '../../shared/names';
import { NOT_AS_YOU } from '../../shared/share';
import type { Plate } from '../../shared/types';
import { fakeComments, type FakeComments } from './fakeComments';
import { keys } from './keys';
import { getPlate, ensurePlate } from './plates';
import {
  CROWN_WEIGHT,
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

/** What the comment says the colour is called now, with no crown. */
const nowOf = (plate: Plate, hex: string): NowName | null => {
  const p = poolName(plate, hex);
  return p === null ? null : { name: p.name, how: p.near ? 'near' : 'named' };
};

vi.setConfig({ testTimeout: 60_000 });

const at = (iso: string): number => Date.parse(iso);
const DAY1 = '2026-11-23';
const OPEN = at('2026-11-23T12:00:00Z');
const POST = 't3_plate1';
const ann = { userId: 't2_ann', username: 'ann' };
const bob = { userId: 't2_bob', username: 'bob' };
const user = (i: number) => ({ userId: `t2_u${i}`, username: `u${i}` });
/** The round, from 1, whose answer is `hex`. */
const roundOf = (plate: Plate, hex: string): number =>
  plate.rounds.findIndex((r) => r.choices[r.answer]?.hex.toUpperCase() === hex) + 1;

const name = async (
  port: FakeComments,
  plate: Plate,
  who: { userId: string; username: string },
  text: string,
  hex: string,
  t = OPEN
) => {
  const r = await suggestName(port, plate, POST, who, text, hex, t);
  if (r.status !== 'posted') throw new Error(`rejected: ${r.message}`);
  return r.entry;
};


test('a name posts as a top-level comment by the player, for one colour', async () => {
  const plate = await ensurePlate(DAY1);
  const hex = plateColours(plate)[2] ?? '';
  const port = fakeComments({ username: 'ann' });
  const r = await suggestName(port, plate, POST, ann, '  feral   Pistachio ', hex, OPEN);
  if (r.status !== 'posted') throw new Error('rejected');
  expect(r.asApp).toBe(false);
  expect(r.entry).toMatchObject({ text: 'feral Pistachio', hex });
  expect(port.byId(r.entry.commentId)).toMatchObject({
    parentId: POST,
    as: 'USER',
    text: nameCommentText('feral Pistachio', hex, roundOf(plate, hex), nowOf(plate, hex)),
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
    const r = await suggestName(port, plate, POST, u, raw, hex, OPEN);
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

test('closed after the plate closes or off the plate; a crowned colour stays open', async () => {
  const plate = await ensurePlate(DAY1);
  const [h0 = '', h1 = ''] = plateColours(plate);
  const port = fakeComments({ username: 'ann' });
  const closed = { status: 'rejected', message: NAME_ERRORS.closed };
  expect(
    await suggestName(port, plate, POST, ann, 'Dusty Plum', h0, at('2026-11-24T09:00:00Z'))
  ).toEqual(closed);
  expect(await suggestName(port, plate, POST, ann, 'Dusty Plum', '#123456', OPEN)).toEqual(
    closed
  );
  const a = await name(port, plate, ann, 'Dusty Plum', h0);
  await crownByMod(a.commentId, getPlate);
  expect((await suggestName(port, plate, POST, bob, 'Old Brass', h0, OPEN)).status).toBe('posted');
  expect(h1).not.toBe(h0);
});

test('when Reddit refuses to post as the player, nothing is posted and the name is free', async () => {
  const plate = await ensurePlate(DAY1);
  const hex = plate.featured;
  const port = fakeComments({ username: 'ann', userFails: true });
  const r = await suggestName(port, plate, POST, ann, 'Dusty Plum', hex, OPEN);
  expect(r).toEqual({ status: 'rejected', message: NOT_AS_YOU });
  expect(port.all).toHaveLength(0);
  await name(fakeComments({ username: 'ann' }), plate, ann, 'Dusty Plum', hex);
});

test('a comment returned under the app’s name is edited to credit the player', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann', appAuthor: true });
  const r = await suggestName(port, plate, POST, ann, 'Dusty Plum', plate.featured, OPEN);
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
    suggestName(port, plate, POST, ann, 'Dusty Plum', plate.featured, OPEN)
  ).rejects.toThrow();
  expect(await redis.hGet(keys.nameUsers(1), ann.userId)).toBeUndefined();
  expect(await redis.hGet(keys.nameNorm(1, colourId(plate.featured)), 'dustyplum')).toBeUndefined();
});

test('the tally crowns each named colour: most upvoted, earliest on ties', async () => {
  const plate = await ensurePlate(DAY1);
  const [h0 = '', h1 = ''] = plateColours(plate);
  const port = fakeComments({ username: 'x' });
  await name(port, plate, user(1), 'Feral Pistachio', h0);
  const loud = await name(port, plate, user(2), 'Cursed Tuesday', h0, OPEN + 1);
  port.vote(loud.commentId, 40);
  const early = await name(port, plate, user(4), 'Damp Sock', h1);
  const late = await name(port, plate, user(5), 'Lonely Owl', h1, OPEN + 1);
  port.vote(early.commentId, 5);
  port.vote(late.commentId, 5);

  const r = await tallyNames(port, plate);
  expect(r.already).toBe(0);
  const crowned = Object.fromEntries(r.crowned.map((c) => [c.hex, c.name]));
  expect(crowned).toEqual({ [h0]: 'Cursed Tuesday', [h1]: 'Damp Sock' });
  expect(await crownFor(h0)).toMatchObject({ by: 'u2', plate: 1, date: DAY1, byMod: false });
  expect(await redis.zScore(keys.atlas, colourId(h0))).toBe(1);
  expect(await redis.zScore(keys.namers, 't2_u2')).toBe(CROWN_WEIGHT + 1);
  expect((await crownsOn(plate)).length).toBe(2);

  // Idempotent: a second tally changes nothing.
  port.vote(late.commentId, 400);
  expect(await tallyNames(port, plate)).toEqual({ crowned: [], already: 2, kept: 0 });
  expect((await crownFor(h1))?.name).toBe('Damp Sock');
});

test('a crowned colour named again: the challenger must beat the crown’s upvotes', async () => {
  const p1 = await ensurePlate(DAY1);
  const p2 = await ensurePlate('2026-11-24');
  const shared = plateColours(p1).find((h) => plateColours(p2).includes(h));
  if (shared === undefined) throw new Error('no colour on both plates');
  const port = fakeComments({ username: 'x' });
  const old = await name(port, p1, ann, 'Dusty Plum', shared);
  port.vote(old.commentId, 10);
  await tallyNames(port, p1);
  expect((await crownFor(shared))?.name).toBe('Dusty Plum');

  // Ten does not beat ten: the crown stays.
  const t2 = Date.parse('2026-11-24T12:00:00Z');
  const tie = await name(port, p2, bob, 'Old Brass', shared, t2);
  port.vote(tie.commentId, 10);
  expect(await tallyNames(port, p2)).toEqual({ crowned: [], already: 0, kept: 1 });
  expect((await crownFor(shared))?.name).toBe('Dusty Plum');

  // Eleven does: the crown, the Atlas entry and the Namers points move.
  port.vote(tie.commentId, 11);
  const r = await tallyNames(port, p2);
  expect(r.crowned.map((c) => c.name)).toEqual(['Old Brass']);
  expect(await crownFor(shared)).toMatchObject({ name: 'Old Brass', by: 'bob', plate: 2 });
  expect(await redis.zScore(keys.atlas, colourId(shared))).toBe(2);
  expect(await redis.zScore(keys.namers, ann.userId)).toBe(1);
  expect(await redis.zScore(keys.namers, bob.userId)).toBe(CROWN_WEIGHT + 1);
});

test('a crown whose comment is gone yields to any challenger', async () => {
  const p1 = await ensurePlate(DAY1);
  const p2 = await ensurePlate('2026-11-24');
  const shared = plateColours(p1).find((h) => plateColours(p2).includes(h));
  if (shared === undefined) throw new Error('no colour on both plates');
  const port = fakeComments({ username: 'x' });
  const old = await name(port, p1, ann, 'Dusty Plum', shared);
  port.vote(old.commentId, 50);
  await tallyNames(port, p1);
  const gone = port.byId(old.commentId);
  if (gone !== undefined) gone.gone = true;
  await name(port, p2, bob, 'Old Brass', shared, Date.parse('2026-11-24T12:00:00Z'));
  expect((await tallyNames(port, p2)).crowned.map((c) => c.name)).toEqual(['Old Brass']);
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

test('yesterday is a crown on any colour of the plate, not only the featured one', async () => {
  const plate = await ensurePlate(DAY1);
  const other = plateColours(plate).find((h) => h !== plate.featured.toUpperCase());
  if (other === undefined) throw new Error('need a second colour');
  const port = fakeComments({ username: 'x' });
  await name(port, plate, ann, 'Guaca', other);
  await tallyNames(port, plate);
  expect(await getCrowned(1)).toMatchObject({ name: 'Guaca', hex: other, plate: 1 });
});

test('the rollover tallies the plate that just closed', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  await name(port, plate, ann, 'Dusty Plum', plate.featured);
  const r = await tallyClosed(port, at('2026-11-24T09:00:10Z'));
  expect(r).toMatchObject({ plate: 1, already: 0, kept: 0 });
  expect(r.crowned).toHaveLength(1);
  expect(await tallyClosed(port, at('2026-11-24T09:00:10Z'))).toMatchObject({ crowned: [], already: 1, kept: 0 });
});

test('no names, no crown; a crown from before M8b is still read', async () => {
  const plate = await ensurePlate(DAY1);
  expect(await tallyNames(fakeComments({ username: 'x' }), plate)).toEqual({ crowned: [], already: 0, kept: 0 });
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
  expect(await redis.zScore(keys.namers, ann.userId)).toBe(1);
  expect(await redis.zScore(keys.namers, bob.userId)).toBe(CROWN_WEIGHT + 1);
  await disqualify(b.commentId);
  expect(await getCrowned(1)).toBeNull();
  expect(await redis.zScore(keys.atlas, colourId(plate.featured))).toBeUndefined();
  expect(await redis.zScore(keys.namers, bob.userId)).toBeUndefined();
  expect(await crownByMod('t1_nothing', getPlate)).toEqual({ status: 'not-a-name' });
  expect(await disqualify('t1_nothing')).toEqual({ status: 'not-a-name' });
});

test('the Namers board counts names posted; disqualifying one takes it off', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'x' });
  const a = await name(port, plate, ann, 'Dusty Plum', plate.featured);
  expect(await redis.zScore(keys.namers, ann.userId)).toBe(1);
  await disqualify(a.commentId);
  expect(await redis.zScore(keys.namers, ann.userId)).toBeUndefined();
  await crownByMod(a.commentId, getPlate);
  expect(await redis.zScore(keys.namers, ann.userId)).toBe(CROWN_WEIGHT + 1);
});

test('a deleted comment removes the entry and its text, its crown and its count', async () => {
  const plate = await ensurePlate(DAY1);
  const port = fakeComments({ username: 'ann' });
  const a = await name(port, plate, ann, 'Dusty Plum', plate.featured);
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
