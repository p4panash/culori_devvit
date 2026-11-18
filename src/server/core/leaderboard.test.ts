import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { ROUND_COUNT } from '../../shared/config';
import type { Plate } from '../../shared/types';
import { keys } from './keys';
import { getStanding, readBoard, removeRun, setHidden, shownStreak } from './leaderboard';
import { ensurePlate } from './plates';
import { discHex, finishRun, getRun, recordPick, startRun } from './runs';
import { SCORING } from '../../shared/config';
import { bossesBeaten } from './bosses';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const at = (iso: string): number => Date.parse(iso);
const MON = '2026-11-23';
const TUE = '2026-11-24';
const SUN = '2026-11-29';
const noon = (date: string): number => at(`${date}T12:00:00Z`);

/** Plays a whole plate; `miss` lists 0-based rounds answered wrong. */
const play = async (
  plate: Plate,
  userId: string,
  startMs: number,
  opts: { miss?: number[]; ms?: number } = {}
) => {
  await startRun(plate, userId, startMs);
  let now = startMs;
  let last;
  for (let k = 0; k < ROUND_COUNT; k++) {
    const r = plate.rounds[k];
    if (r === undefined) throw new Error('no round');
    const wrong = opts.miss?.includes(k) ?? false;
    const ms = opts.ms ?? 2000;
    now += ms + 700;
    last = await recordPick(plate, userId, `name_${userId}`, now, {
      round: k,
      choice: wrong ? (r.answer + 1) % r.choices.length : r.answer,
      ms,
    });
  }
  if (last === undefined) throw new Error('no picks');
  return last.run;
};

test('a finished run lands on the plate, week and all-time boards once', async () => {
  const mon = await ensurePlate(MON);
  const tue = await ensurePlate(TUE);
  const a = await play(mon, 't2_a', noon(MON));
  await finishRun(mon, 't2_a', 'name_t2_a', noon(MON) + 60_000);
  const b = await play(tue, 't2_a', noon(TUE), { miss: [3] });

  const week = await readBoard(tue, 'week', 't2_a', TUE);
  expect(week.rows).toHaveLength(1);
  expect(week.rows[0]).toMatchObject({ rank: 1, points: a.score + b.score, plays: 2 });
  expect(week.weekPlates).toBe(2);
  const all = await readBoard(tue, 'all', 't2_a', TUE);
  expect(all.you).toMatchObject({ rank: 1, points: a.score + b.score, plays: 2 });
  const today = await readBoard(tue, 'today', 't2_a', TUE);
  expect(today.rows[0]).toMatchObject({ points: b.score, ms: b.ms });
  expect(today.finale).toEqual({ n: 1, correct: 1 });
});

test('a late run counts for no board', async () => {
  const mon = await ensurePlate(MON);
  await play(mon, 't2_late', at('2026-11-24T10:00:00Z'));
  const all = await readBoard(mon, 'all', 't2_late', TUE);
  expect(all.of).toBe(0);
  expect(all.you?.rank).toBeNull();
});

test('streak and streakDate are stored for board rows', async () => {
  const mon = await ensurePlate(MON);
  const tue = await ensurePlate(TUE);
  await play(mon, 't2_s', noon(MON));
  await play(tue, 't2_s', noon(TUE));
  const u = await redis.hGetAll(keys.user('t2_s'));
  expect(u).toMatchObject({ streak: '2', streakDate: TUE, bestStreak: '2' });
  expect(shownStreak(u, TUE)).toBe(2);
  expect(shownStreak(u, '2026-11-25')).toBe(2);
  expect(shownStreak(u, '2026-11-26')).toBe(0);
  const board = await readBoard(tue, 'today', null, TUE);
  expect(board.rows[0]?.streak).toBe(2);
  expect(board.rows[0]?.name).toBe('name_t2_s');
  expect(board.you).toBeNull();
});

test('ranks, ties, the fastest line and hidden players', async () => {
  const mon = await ensurePlate(MON);
  await play(mon, 't2_fast', noon(MON), { ms: 1000 });
  await play(mon, 't2_slow', noon(MON), { ms: 5000, miss: [0, 1, 2] });
  await play(mon, 't2_mid', noon(MON), { ms: 3000 });
  let board = await readBoard(mon, 'today', 't2_slow', MON);
  expect(board.rows.map((r) => r.name)).toEqual([
    'name_t2_fast',
    'name_t2_mid',
    'name_t2_slow',
  ]);
  expect(board.fastest?.name).toBe('name_t2_fast');
  expect(board.you?.rank).toBe(3);

  await setHidden('t2_fast', true);
  board = await readBoard(mon, 'today', 't2_fast', MON);
  // Whoever is behind a hidden first is shown first.
  expect(board.rows.map((r) => r.rank)).toEqual([1, 2]);
  // Only runs with ≥ 10 lit qualify; the slow one has 9.
  expect(board.fastest?.name).toBe('name_t2_mid');
  expect(board.you).toMatchObject({ rank: 1, hidden: true });
  expect(board.of).toBe(3);
  board = await readBoard(mon, 'today', 't2_mid', MON);
  expect(board.you).toMatchObject({ rank: 1, hidden: false });
  expect(board.of).toBe(2);
  expect(await getStanding(mon.number, 't2_slow')).toEqual({ rank: 2, of: 2 });

  await setHidden('t2_fast', false);
  board = await readBoard(mon, 'today', 't2_fast', MON);
  expect(board.rows).toHaveLength(3);
});

test('a moderator removal subtracts the run from all three boards, once', async () => {
  const mon = await ensurePlate(MON);
  const tue = await ensurePlate(TUE);
  const a = await play(mon, 't2_r', noon(MON));
  await play(tue, 't2_r', noon(TUE));
  await play(tue, 't2_other', noon(TUE));

  expect(await removeRun(tue, 't2_r')).toBe('removed');
  expect(await removeRun(tue, 't2_r')).toBe('already');
  expect(await removeRun(tue, 't2_nobody')).toBe('not-on-board');

  const today = await readBoard(tue, 'today', 't2_r', TUE);
  expect(today.rows.map((r) => r.name)).toEqual(['name_t2_other']);
  expect(today.you?.rank).toBeNull();
  const week = await readBoard(tue, 'week', 't2_r', TUE);
  expect(week.you).toMatchObject({ points: a.score, plays: 1 });
  const all = await readBoard(tue, 'all', 't2_r', TUE);
  expect(all.you).toMatchObject({ points: a.score, plays: 1 });

  // A player whose only run is removed leaves the week and all-time boards.
  expect(await removeRun(tue, 't2_other')).toBe('removed');
  const after = await readBoard(tue, 'all', 't2_other', TUE);
  expect(after.you?.rank).toBeNull();
  expect(after.of).toBe(1);
});

test('a right Sunday finale beats the boss: bonus points once, recorded for flair', async () => {
  const sun = await ensurePlate(SUN);
  const run = await play(sun, 't2_boss', noon(SUN));
  expect(run.bossBonus).toBe(SCORING.bossBonus);
  const mon = await ensurePlate(MON);
  const weekday = await play(mon, 't2_boss', noon(MON));
  expect(weekday.bossBonus).toBe(0);
  // The bonus is in the score and on the boards: a perfect Sunday beats a perfect Monday by it.
  expect(run.score - weekday.score).toBe(SCORING.bossBonus);
  const today = await readBoard(sun, 'today', 't2_boss', SUN);
  expect(today.you?.points).toBe(run.score);
  const again = await finishRun(sun, 't2_boss', 'name_t2_boss', noon(SUN) + 99_000);
  expect(again.run.bossBonus).toBe(SCORING.bossBonus);
  expect(await bossesBeaten('t2_boss')).toBe(1);
  expect((await getRun(sun, 't2_boss'))?.bossBonus).toBe(SCORING.bossBonus);
  expect(await redis.hGet(keys.bosses('t2_boss'), SUN)).toBe(`${sun.shape},${sun.featured}`);
});

test('a missed boss, a weekday finale and a late Sunday beat no boss', async () => {
  const sun = await ensurePlate(SUN);
  const mon = await ensurePlate(MON);
  const missed = await play(sun, 't2_m', noon(SUN), { miss: [ROUND_COUNT - 1] });
  expect(missed.bossBonus).toBe(0);
  const weekday = await play(mon, 't2_w', noon(MON));
  expect(weekday.bossBonus).toBe(0);
  const late = await play(sun, 't2_l', at('2026-11-30T10:00:00Z'));
  // A late run scores like any other (practice), but no boss is recorded.
  expect(late.bossBonus).toBe(SCORING.bossBonus);
  for (const u of ['t2_m', 't2_w', 't2_l']) expect(await bossesBeaten(u)).toBe(0);
});

test('the fallback disc is a lit round’s colour', async () => {
  const mon = await ensurePlate(MON);
  const r12 = mon.rounds[ROUND_COUNT - 1];
  const r1 = mon.rounds[0];
  if (r12 === undefined || r1 === undefined) throw new Error('rounds');
  const picks = mon.rounds.map((r) => ({ choice: r.answer, ms: 1000 }));
  expect(discHex(mon, picks)).toBe(mon.featured);
  const missLast = picks.map((p, i) =>
    i === 0 ? p : { choice: (p.choice + 1) % 3, ms: 1000 }
  );
  expect(discHex(mon, missLast)).toBe(r1.choices[r1.answer]?.hex);
  await play(mon, 't2_d', noon(MON));
  expect(await redis.hGet(keys.user('t2_d'), 'disc')).toBe(mon.featured);
});
