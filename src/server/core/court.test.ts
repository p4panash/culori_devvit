import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { ROUND_COUNT } from '../../shared/config';
import { colourId, plateColours } from '../../shared/court';
import { NOUNS, cardName } from '../../shared/deck';
import { NAME_ERRORS } from '../../shared/names';
import type { Plate } from '../../shared/types';
import { nameColour, readAtlas, readCourt, redraw, spin } from './court';
import { fakeComments } from './fakeComments';
import { keys } from './keys';
import { readBoard } from './leaderboard';
import { crownByMod, suggestName } from './names';
import { ensurePlate, getPlate } from './plates';
import { RunError, recordPick, startRun } from './runs';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const at = (iso: string): number => Date.parse(iso);
const DAY1 = '2026-11-23';
const T = at('2026-11-23T12:00:00Z');
const POST = 't3_plate1';
const who = (i: number) => ({ userId: `t2_p${i}`, username: `p${i}` });

const play = async (plate: Plate, userId: string, startMs = T - 3_600_000) => {
  await startRun(plate, userId, startMs);
  let now = startMs;
  for (let k = 0; k < ROUND_COUNT; k++) {
    const r = plate.rounds[k];
    if (r === undefined) throw new Error('no round');
    now += 2700;
    await recordPick(plate, userId, `name_${userId}`, now, { round: k, choice: r.answer, ms: 2000 });
  }
};

/** One port for the file, so comment ids never repeat. */
const shared = fakeComments({ username: 'namer' });

/** A typed name on `hex`, posted straight in. */
const namer = async (plate: Plate, i: number, text: string, hex: string) => {
  const u = who(i);
  const r = await suggestName(shared, plate, POST, u, text, hex, 'typed', T);
  if (r.status !== 'posted') throw new Error(r.message);
  return r.entry;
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

test('the court opens only after the run is finished, and closes with the plate', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  expect((await readCourt(plate, me.userId, T)).open).toBe(false);
  expect(await status(spin(plate, me.userId, T))).toBe(409);
  await play(plate, me.userId);
  expect((await readCourt(plate, me.userId, T)).open).toBe(true);
  expect(await status(spin(plate, me.userId, at('2026-11-24T09:00:00Z')))).toBe(409);
});

test('the spin lands once, on a colour with no crowned name', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  await play(plate, me.userId);
  const colours = plateColours(plate);
  const before = await readCourt(plate, me.userId, T);
  expect(before).toMatchObject({ colour: null, hand: [], draw: 0 });
  expect(before.nameable).toEqual(colours);
  const first = await spin(plate, me.userId, T);
  expect(colours).toContain(first.colour);
  expect(first.hand).toHaveLength(5);
  // A reload or a second spin gets the same colour and hand.
  expect(await spin(plate, me.userId, T + 1)).toMatchObject({ colour: first.colour, hand: first.hand });

  // Crowned colours drop out of the spin's stops; all crowned, no spin.
  const other = who(2);
  await play(plate, other.userId);
  for (const [i, hex] of colours.entries()) {
    const e = await namer(plate, 10 + i, `Cosy ${NOUNS[i] ?? 'Moth'}`, hex);
    await crownByMod(e.commentId, getPlate);
  }
  expect((await readCourt(plate, other.userId, T)).nameable).toEqual([]);
  expect(await status(spin(plate, other.userId, T))).toBe(409);
});

test('one redraw: a new hand, and only before naming', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  await play(plate, me.userId);
  expect(await status(redraw(plate, me.userId, T))).toBe(409);
  const first = await spin(plate, me.userId, T);
  const second = await redraw(plate, me.userId, T);
  expect(second.draw).toBe(1);
  expect(second.hand).not.toEqual(first.hand);
  expect((await redraw(plate, me.userId, T)).hand).toEqual(second.hand);
  const [a, b] = second.hand;
  if (!a || !b) throw new Error('no hand');
  const port = fakeComments({ username: me.username });
  // The old hand's cards no longer count.
  const old = first.hand.map((c) => c.word);
  expect(
    await nameColour(port, plate, POST, me, { source: 'cards', cards: [old[0] ?? '', old[1] ?? ''] }, T)
  ).toEqual({ status: 'rejected', message: NAME_ERRORS.hand });
  const r = await nameColour(port, plate, POST, me, { source: 'cards', cards: [a.word, b.word] }, T);
  expect(r).toMatchObject({ status: 'posted', court: { mine: { name: cardName(a, b), source: 'cards' } } });
  expect(await status(redraw(plate, me.userId, T))).toBe(409);
});

test('a card name is built on the server from the hand; the blank card types one', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  const port = fakeComments({ username: me.username });
  await play(plate, me.userId);
  expect(await nameColour(port, plate, POST, me, { source: 'typed', name: 'Dusty Plum' }, T)).toEqual({
    status: 'rejected',
    message: NAME_ERRORS.spin,
  });
  const court = await spin(plate, me.userId, T);
  const noun = court.hand.find((c) => c.kind === 'noun');
  const adj = court.hand.find((c) => c.kind === 'adj');
  if (!noun || !adj) throw new Error('hand');
  // Tapped noun first: the adjective still leads.
  expect(
    await nameColour(port, plate, POST, me, { source: 'cards', cards: ['Feral', 'Nonsense'] }, T)
  ).toMatchObject({ status: 'rejected' });
  expect(await status(nameColour(port, plate, POST, me, { source: 'cards', cards: [noun.word] }, T))).toBe(400);
  const r = await nameColour(port, plate, POST, me, { source: 'cards', cards: [noun.word, adj.word] }, T);
  if (r.status !== 'posted') throw new Error('rejected');
  expect(r.court.mine).toMatchObject({ name: `${adj.word} ${noun.word}`, hex: court.colour, crowned: false });
  expect(port.all[0]?.text).toBe(`My name for ${court.colour} on Plate № 1: **${adj.word} ${noun.word}**`);

  const typer = who(2);
  await play(plate, typer.userId);
  await spin(plate, typer.userId, T);
  const typed = await nameColour(
    fakeComments({ username: typer.username }),
    plate,
    POST,
    typer,
    { source: 'typed', name: 'Old Brass' },
    T
  );
  expect(typed).toMatchObject({ status: 'posted', court: { mine: { name: 'Old Brass', source: 'typed' } } });
});

test('your name shows on the court and says when it is crowned', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  await play(plate, me.userId);
  const court = await spin(plate, me.userId, T);
  const r = await nameColour(shared, plate, POST, me, { source: 'typed', name: 'Dusty Plum' }, T);
  if (r.status !== 'posted') throw new Error('rejected');
  expect(r.court.mine).toMatchObject({ name: 'Dusty Plum', hex: court.colour, crowned: false });
  const id = await redis.hGet(keys.nameUsers(1), me.userId);
  await crownByMod(id ?? '', getPlate);
  expect((await readCourt(plate, me.userId, T)).mine?.crowned).toBe(true);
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
