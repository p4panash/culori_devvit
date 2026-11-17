import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { ROUND_COUNT } from '../../shared/config';
import { colourId, plateColours, poolName } from '../../shared/court';
import { NAME_ERRORS, nameCommentText, type NowName } from '../../shared/names';
import type { Plate } from '../../shared/types';
import { nameColour, readAtlas, readCourt } from './court';
import { fakeComments } from './fakeComments';
import { keys } from './keys';
import { readBoard } from './leaderboard';
import { crownByMod, suggestName } from './names';
import { ensurePlate, getPlate } from './plates';
import { RunError, recordPick, startRun } from './runs';

const test = createDevvitTest();

/** What the comment says the colour is called now, with no crown. */
const nowOf = (plate: Plate, hex: string): NowName | null => {
  const p = poolName(plate, hex);
  return p === null ? null : { name: p.name, how: p.near ? 'near' : 'named' };
};

vi.setConfig({ testTimeout: 60_000 });

const at = (iso: string): number => Date.parse(iso);
const DAY1 = '2026-11-23';
const T = at('2026-11-23T12:00:00Z');
const POST = 't3_plate1';
const who = (i: number) => ({ userId: `t2_p${i}`, username: `p${i}` });

/** One port for the file, so comment ids never repeat. */
const shared = fakeComments({ username: 'namer' });

/** Plays the plate, missing the rounds in `miss`. */
const play = async (plate: Plate, userId: string, miss: number[] = []) => {
  const start = T - 3_600_000;
  await startRun(plate, userId, start);
  let now = start;
  for (let k = 0; k < plate.rounds.length; k++) {
    const r = plate.rounds[k];
    if (r === undefined) throw new Error('no round');
    now += 2700;
    const choice = miss.includes(k) ? (r.answer + 1) % r.choices.length : r.answer;
    await recordPick(plate, userId, `name_${userId}`, now, { round: k, choice, ms: 2000 });
  }
};

/** A typed name on `hex`, posted straight in. */
const namer = async (plate: Plate, i: number, text: string, hex: string) => {
  const r = await suggestName(shared, plate, POST, who(i), text, hex, T);
  if (r.status !== 'posted') throw new Error(r.message);
  return r.entry;
};

const answerHex = (plate: Plate, k: number): string => {
  const r = plate.rounds[k];
  return r?.choices[r.answer]?.hex.toUpperCase() ?? '';
};

const status = async (p: Promise<unknown>): Promise<number | 'ok'> => {
  try {
    await p;
    return 'ok';
  } catch (error) {
    if (error instanceof RunError) return error.status;
    throw error;
  }
};

test('naming opens after the run is finished and closes with the plate', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  const body = { hex: answerHex(plate, 0), name: 'Dusty Plum' };
  expect((await readCourt(shared, plate, me.userId, T)).open).toBe(false);
  expect(await status(nameColour(shared, plate, POST, me, body, T))).toBe(409);
  await play(plate, me.userId);
  expect((await readCourt(shared, plate, me.userId, T)).open).toBe(true);
  expect(await status(nameColour(shared, plate, POST, me, body, at('2026-11-24T09:00:00Z')))).toBe(409);
  expect(await status(nameColour(shared, plate, POST, me, { hex: 1 }, T))).toBe(400);
});

test('the list is today’s colours once each, marked lit as you played them', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  await play(plate, me.userId, [0, 4]);
  const court = await readCourt(shared, plate, me.userId, T);
  expect(court.colours.map((c) => c.hex)).toEqual(plateColours(plate));
  expect(plate.rounds).toHaveLength(ROUND_COUNT);
  const lit = new Map(court.colours.map((c) => [c.hex, c.lit]));
  expect(lit.get(answerHex(plate, 0))).toBe(false);
  expect(lit.get(answerHex(plate, 4))).toBe(false);
  expect(lit.get(answerHex(plate, 1))).toBe(true);
  expect(court.colours.every((c) => c.crown === null)).toBe(true);
});

test('the spin lands on a colour you got right, the same every time; only it can be named', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  const port = fakeComments({ username: me.username });
  await play(plate, me.userId, [0]);
  const court = await readCourt(port, plate, me.userId, T);
  const spun = court.colour ?? '';
  expect(court.colours.find((c) => c.hex === spun)?.lit).toBe(true);
  expect((await readCourt(port, plate, me.userId, T)).colour).toBe(spun);
  const other = court.colours.find((c) => c.hex !== spun)?.hex ?? '';
  expect(await nameColour(port, plate, POST, me, { hex: other, name: 'Dusty Plum' }, T)).toEqual({
    status: 'rejected',
    message: NAME_ERRORS.spun,
  });
  expect(port.all).toHaveLength(0);
  const r = await nameColour(port, plate, POST, me, { hex: spun.toLowerCase(), name: 'Dusty Plum' }, T);
  expect(r).toMatchObject({ status: 'posted', court: { mine: { name: 'Dusty Plum', hex: spun, crowned: false } } });
  const round = plate.rounds.findIndex((r) => r.choices[r.answer]?.hex.toUpperCase() === spun) + 1;
  expect(port.all[0]?.text).toBe(nameCommentText('Dusty Plum', 'Plate № 1', spun, round, nowOf(plate, spun)));
  expect(port.all[0]?.text).toContain(`round ${round} colour (${spun})`);
  expect(port.all[0]?.image).not.toBeNull();
  const again = await nameColour(port, plate, POST, me, { hex: spun, name: 'Old Brass' }, T);
  expect(again).toEqual({ status: 'rejected', message: NAME_ERRORS.once });
});

test('players land on different colours; a run with none right has no spin', async () => {
  const plate = await ensurePlate(DAY1);
  const spins = new Set<string | null>();
  for (let i = 1; i <= 8; i++) {
    await play(plate, who(i).userId);
    spins.add((await readCourt(shared, plate, who(i).userId, T)).colour);
  }
  expect(spins.size).toBeGreaterThan(1);
  const none = who(20);
  await play(plate, none.userId, plate.rounds.map((_, i) => i));
  expect((await readCourt(shared, plate, none.userId, T)).colour).toBeNull();
});

test('a crowned colour shows its crown and votes, and can be named again', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  await play(plate, me.userId);
  const hex = (await readCourt(shared, plate, me.userId, T)).colour ?? '';
  const crowned = await namer(plate, 9, 'Feral Pistachio', hex);
  shared.vote(crowned.commentId, 12);
  await crownByMod(crowned.commentId, getPlate);
  const court = await readCourt(shared, plate, me.userId, T);
  expect(court.colours.find((c) => c.hex === hex)?.crown).toEqual({
    name: 'Feral Pistachio',
    by: 'p9',
    votes: 12,
    plate: 1,
  });
  const r = await nameColour(shared, plate, POST, me, { hex, name: 'Cursed Tuesday' }, T);
  expect(r.status).toBe('posted');
  // Its crown shows only while its comment exists.
  const gone = shared.byId(crowned.commentId);
  if (gone !== undefined) gone.gone = true;
  const after = await readCourt(shared, plate, me.userId, T);
  expect(after.colours.find((c) => c.hex === hex)?.crown).toBeNull();
  expect(after.mine?.crowned).toBe(false);
});

test('the Atlas lists crowned colours newest first; the Namers board ranks crowns, then names', async () => {
  const p1 = await ensurePlate(DAY1);
  const p2 = await ensurePlate('2026-11-24');
  const a = await namer(p1, 1, 'Feral Pistachio', plateColours(p1)[0] ?? '');
  const b = await namer(p2, 2, 'Cursed Tuesday', plateColours(p2)[3] ?? '');
  const c = await namer(p2, 3, 'Soggy Toast', plateColours(p2)[4] ?? '');
  await crownByMod(a.commentId, getPlate);
  await crownByMod(b.commentId, getPlate);
  // p2 posted a second name on another plate; p3 only one, uncrowned.
  await namer(p1, 2, 'Lonely Owl', plateColours(p1)[1] ?? '');
  expect(c.text).toBe('Soggy Toast');

  const atlas = await readAtlas();
  expect(atlas.count).toBe(2);
  expect(atlas.entries.map((e) => [e.name, e.by, e.plate, e.date])).toEqual([
    ['Cursed Tuesday', 'p2', 2, '2026-11-24'],
    ['Feral Pistachio', 'p1', 1, DAY1],
  ]);
  expect(atlas.entries[1]?.hex).toBe(plateColours(p1)[0]);
  expect(await redis.zScore(keys.atlas, colourId(atlas.entries[0]?.hex ?? ''))).toBe(2);

  await redis.hSet(keys.user(who(3).userId), { name: 'p3' });
  const board = await readBoard(p2, 'namers', who(3).userId, '2026-11-24');
  expect(board.rows.map((r) => [r.name, r.points, r.plays])).toEqual([
    ['t2_p2', 1, 2],
    ['t2_p1', 1, 1],
    ['p3', 0, 1],
  ]);
  expect(board.you).toMatchObject({ rank: 3, points: 0, plays: 1 });
});
