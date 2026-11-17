import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { ROUND_COUNT } from '../../shared/config';
import { DUELS_PER_PLATE, colourId, plateColours } from '../../shared/court';
import { NOUNS, cardName } from '../../shared/deck';
import { NAME_ERRORS } from '../../shared/names';
import type { Plate } from '../../shared/types';
import { nameColour, readAtlas, readCourt, redraw, serveDuel, spin, voteDuel } from './court';
import { fakeComments } from './fakeComments';
import { keys } from './keys';
import { readBoard } from './leaderboard';
import { crownByMod, removeName, suggestName } from './names';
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
  expect(r.court.mine).toMatchObject({ name: `${adj.word} ${noun.word}`, hex: court.colour, wins: 0, duels: 0 });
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

test('duels are open without naming, never show your own name, and stop at three', async () => {
  const plate = await ensurePlate(DAY1);
  const [h0 = '', h1 = '', h2 = ''] = plateColours(plate);
  const mine = await namer(plate, 1, 'Mine Here', h0);
  await namer(plate, 2, 'Feral Pistachio', h0);
  await namer(plate, 3, 'Cursed Tuesday', h1);
  await namer(plate, 4, 'Soggy Toast', h2);
  const me = who(1);
  await play(plate, me.userId);
  const judge = who(9);
  await play(plate, judge.userId);

  // A player who never spun or named still gets a duel (Devvit rules, §9.43).
  const fresh = await readCourt(plate, judge.userId, T);
  expect(fresh.mine).toBeNull();
  expect(fresh.duels).toHaveLength(1);

  let court = await readCourt(plate, me.userId, T);
  for (let k = 0; k < DUELS_PER_PLATE; k++) {
    const d = court.duels[k];
    expect(d).toBeDefined();
    expect(d?.vote).toBeNull();
    expect(d?.sides.map((s) => s.name)).not.toContain(mine.text);
    court = await voteDuel(plate, me.userId, { duel: k, pick: 0 }, T);
  }
  expect(court.duels).toHaveLength(DUELS_PER_PLATE);
  expect(court.duels.every((d) => d.vote === 0)).toBe(true);
  // Colours spread: three duels on three colours when there are three.
  expect(new Set(court.duels.map((d) => d.hex)).size).toBe(3);
});

test('a reload serves the same duel; the next waits for a vote; a repeat vote changes nothing', async () => {
  const plate = await ensurePlate(DAY1);
  const hex = plate.featured;
  const a = await namer(plate, 1, 'Feral Pistachio', hex);
  const b = await namer(plate, 2, 'Cursed Tuesday', hex);
  const me = who(9);
  await play(plate, me.userId);
  const first = await readCourt(plate, me.userId, T);
  const again = await readCourt(plate, me.userId, T + 5);
  expect(again.duels).toEqual(first.duels);
  expect(first.duels).toHaveLength(1);
  expect(first.duels[0]?.sides.map((s) => s.name).sort()).toEqual(['Cursed Tuesday', 'Feral Pistachio']);

  const winner = first.duels[0]?.sides[1]?.name;
  await voteDuel(plate, me.userId, { duel: 0, pick: 1 }, T);
  await voteDuel(plate, me.userId, { duel: 0, pick: 0 }, T);
  const after = await readCourt(plate, me.userId, T);
  expect(after.duels[0]?.vote).toBe(1);
  expect(after.duels).toHaveLength(2);
  const won = winner === a.text ? a : b;
  const lost = winner === a.text ? b : a;
  expect(await redis.hMGet(keys.name(won.commentId), ['wins', 'duels'])).toEqual(['1', '1']);
  expect(await redis.hMGet(keys.name(lost.commentId), ['wins', 'duels'])).toEqual(['0', '1']);
  expect(await status(voteDuel(plate, me.userId, { duel: 5, pick: 0 }, T))).toBe(400);
  expect(await status(voteDuel(plate, me.userId, { duel: 1, pick: 2 }, T))).toBe(400);
});

test('the agreement counts only the judges of that pair before you', async () => {
  const plate = await ensurePlate(DAY1);
  const hex = plate.featured;
  const a = await namer(plate, 1, 'Feral Pistachio', hex);
  await namer(plate, 2, 'Cursed Tuesday', hex);
  const pickA = async (i: number) => {
    const u = who(i);
    await play(plate, u.userId);
    const c = await readCourt(plate, u.userId, T);
    const side = c.duels[0]?.sides[0]?.name === a.text ? 0 : 1;
    const back = await voteDuel(plate, u.userId, { duel: 0, pick: side }, T);
    return back.duels[0]?.agreement;
  };
  const pickB = async (i: number) => {
    const u = who(i);
    await play(plate, u.userId);
    const c = await readCourt(plate, u.userId, T);
    const side = c.duels[0]?.sides[0]?.name === a.text ? 1 : 0;
    return (await voteDuel(plate, u.userId, { duel: 0, pick: side }, T)).duels[0]?.agreement;
  };
  expect(await pickA(10)).toEqual({ agreed: 0, others: 0 });
  expect(await pickA(11)).toEqual({ agreed: 1, others: 1 });
  expect(await pickB(12)).toEqual({ agreed: 0, others: 2 });
  expect(await pickA(13)).toEqual({ agreed: 2, others: 3 });
  // Shown again after a reload.
  expect((await readCourt(plate, who(13).userId, T)).duels[0]?.agreement).toEqual({ agreed: 2, others: 3 });
});

test('a quiet plate still has duels: palette names fill in', async () => {
  const plate = await ensurePlate(DAY1);
  const me = who(1);
  await play(plate, me.userId);
  const court = await readCourt(plate, me.userId, T);
  expect(court.duels).toHaveLength(1);
  const d = court.duels[0];
  expect(d?.sides.every((s) => s.by === null)).toBe(true);
  expect(d?.sides[0]?.name).not.toBe(d?.sides[1]?.name);
  // A lone name meets a palette name.
  const lone = await namer(plate, 2, 'Lonely Owl', plate.featured);
  const served = await serveDuel(plate, who(3).userId, 0, []);
  expect([served?.a, served?.b]).toContain(lone.commentId);
  expect([served?.a, served?.b].some((id) => id?.startsWith('pool:'))).toBe(true);
});

test('a deleted name reads as removed in duels already served', async () => {
  const plate = await ensurePlate(DAY1);
  const a = await namer(plate, 1, 'Feral Pistachio', plate.featured);
  await namer(plate, 2, 'Cursed Tuesday', plate.featured);
  const me = who(9);
  await play(plate, me.userId);
  await readCourt(plate, me.userId, T);
  await removeName(a.commentId);
  const names = (await readCourt(plate, me.userId, T)).duels[0]?.sides.map((s) => s.name);
  expect(names).toContain('Removed name');
  expect(names).not.toContain('Feral Pistachio');
});

test('the Atlas lists crowned colours newest first; the Namers board ranks crowns, then wins', async () => {
  const p1 = await ensurePlate(DAY1);
  const p2 = await ensurePlate('2026-11-24');
  const a = await namer(p1, 1, 'Feral Pistachio', plateColours(p1)[0] ?? '');
  const b = await namer(p2, 2, 'Cursed Tuesday', plateColours(p2)[3] ?? '');
  const c = await namer(p2, 3, 'Soggy Toast', plateColours(p2)[4] ?? '');
  await crownByMod(a.commentId, getPlate);
  await crownByMod(b.commentId, getPlate);
  await redis.hSet(keys.name(c.commentId), { wins: '0' });
  await redis.zIncrBy(keys.namers, who(3).userId, 7);
  await redis.zIncrBy(keys.namers, who(2).userId, 2);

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
    ['t2_p1', 1, 0],
    ['p3', 0, 7],
  ]);
  expect(board.you).toMatchObject({ rank: 3, points: 0, plays: 7 });
});
