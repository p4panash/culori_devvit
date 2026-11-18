/**
 * M9 server (PLAN §9.57): the crowned pool, week configs, the dry-run, the
 * vote, the weekly lock, the watchdog and the moderator actions.
 */
import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { generatePlate } from '../../shared/engine/plate';
import { oklchToHex } from '../../shared/color/oklab';
import { addDays } from '../../shared/engine/calendar';
import { keys } from './keys';
import { ensurePlate, getPlateForDate, plateNumberFor } from './plates';
import { appendToPool, readPool, syncPool, withPoolNames } from './pool';
import { getPostId } from './posts';
import { paintWeek, regenerateUnposted, rerollPlate } from './regenerate';
import { startRun } from './runs';
import {
  castVote,
  dryRunStep,
  ensureVote,
  getVote,
  locksAt,
  lockStep,
  offered,
  paletteWork,
  phaseAt,
  pickWinner,
  rotation,
  voteView,
  VoteError,
} from './vote';
import { getWeekConfig, lastLockedPalette, setWeekConfig, weekInputs } from './weekConfig';
import { watchdog } from '../routes/scheduler';
import { forms, menu } from '../routes/menu';
import { api } from '../routes/api';

const test = createDevvitTest();
const inPublic = createDevvitTest({ subredditName: 'Culori' });
vi.setConfig({ testTimeout: 240_000 });

const at = (iso: string): number => Date.parse(iso);
const NEXT = '2026-11-30';
const never = (): boolean => false;

const crown = async (hex: string, name: string, date: string): Promise<void> => {
  await redis.hSet(keys.crowned, {
    [hex.replace('#', '').toUpperCase()]: JSON.stringify({ hex, name, by: 'u', plate: 1, commentId: `t1_${name}`, byMod: false, date, userId: 't2_u' }),
  });
};

/** Runs the dry-run to the end in small steps, the way chained jobs would. */
const dryRunAll = async (monday: string): Promise<void> => {
  const r = await ensureVote(monday);
  let guard = 0;
  while ((await dryRunStep(r, () => true)) === 'more') if (++guard > 500) throw new Error('dry-run never ends');
};

const openVoteFor = async (monday: string): Promise<void> => {
  await dryRunAll(monday);
  const r = await getVote(monday);
  if (r === null) throw new Error('no vote');
  r.status = 'open';
  await redis.set(keys.vote(monday), JSON.stringify(r));
};

// ---------------------------------------------------------------- pool

test('the pool only grows: a colour is appended once, in order', async () => {
  expect(await appendToPool('#112233')).toBe(true);
  expect(await appendToPool('#445566')).toBe(true);
  expect(await appendToPool('112233')).toBe(false);
  expect(await readPool()).toEqual(['#112233', '#445566']);
  expect(await readPool(1)).toEqual(['#112233']);
  expect(await readPool(0)).toEqual([]);
});

test('syncPool appends crowned colours oldest first and keeps them after the crown goes', async () => {
  await crown('#AA0000', 'Later', '2026-11-25');
  await crown('#00AA00', 'Earlier', '2026-11-24');
  expect(await syncPool()).toBe(2);
  expect(await readPool()).toEqual(['#00AA00', '#AA0000']);
  await redis.hDel(keys.crowned, ['AA0000']);
  await crown('#0000AA', 'Newest', '2026-11-26');
  expect(await syncPool()).toBe(3);
  expect(await readPool()).toEqual(['#00AA00', '#AA0000', '#0000AA']);
});

test('pool goals are served with the colour’s current crowned name, or none once uncrowned', async () => {
  // Ring colours at dawn's L and C, as crowned colours are.
  for (let i = 0; i < 50; i++) {
    const hex = oklchToHex({ l: 0.72, c: 0.12, h: (i * 7.2) % 360 }).toUpperCase();
    await crown(hex, `Name${i}`, `2026-11-${String(10 + (i % 9)).padStart(2, '0')}`);
  }
  const version = await syncPool();
  const pool = await readPool(version);
  const plates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'].map((d) => generatePlate(d, { pool }));
  const plate = plates.find((p) => p.rounds.some((r) => r.kind === 'match' && r.goalPool !== undefined));
  const round = plate?.rounds.find((r) => r.kind === 'match' && r.goalPool !== undefined);
  if (plate === undefined || round?.kind !== 'match' || round.goalPool === undefined) throw new Error('no pool goal drawn');
  const id = (pool[round.goalPool] ?? '').slice(1);
  const stored: unknown = JSON.parse((await redis.hGet(keys.crowned, id)) ?? '{}');
  const name: unknown = typeof stored === 'object' && stored !== null ? Reflect.get(stored, 'name') : null;
  const served = (await withPoolNames(plate)).rounds[round.slot - 1];
  expect(served?.kind === 'match' && served.goalName).toBe(name);
  await redis.hDel(keys.crowned, [id]);
  const after = (await withPoolNames(plate)).rounds[round.slot - 1];
  expect(after?.kind === 'match' && after.goalName).toBeNull();
});

// ---------------------------------------------------------------- week config

test('a week with no config uses the last locked palette and pool 0', async () => {
  expect(await weekInputs('2026-12-02')).toEqual({ palette: 'dawn', poolVersion: 0 });
  await setWeekConfig({ monday: NEXT, palette: 'tide', poolVersion: 0, source: 'vote', at: 0, cursor: null, kept: [], fallback: [] });
  expect(await weekInputs('2026-12-02')).toEqual({ palette: 'tide', poolVersion: 0 });
  expect(await lastLockedPalette('2026-12-14')).toBe('tide');
  // A test week is never "the last locked palette".
  await setWeekConfig({ monday: '2026-12-07', palette: 'moss', poolVersion: 0, source: 'test', at: 0, cursor: null, kept: [], fallback: [] });
  expect(await lastLockedPalette('2026-12-14')).toBe('tide');
  expect((await ensurePlate('2026-12-15')).palette).toBe('tide');
  expect((await ensurePlate('2026-12-08')).palette).toBe('moss');
});

// ---------------------------------------------------------------- time

test('phases: dry-run Wednesday, open from Thursday 09:00, lock from Sunday 20:00 to Monday 09:00', () => {
  expect(phaseAt(at('2026-11-24T10:00:00Z'))).toEqual({ phase: 'idle', monday: NEXT });
  expect(phaseAt(at('2026-11-25T09:00:30Z')).phase).toBe('dryrun');
  expect(phaseAt(at('2026-11-26T08:59:00Z')).phase).toBe('dryrun');
  expect(phaseAt(at('2026-11-26T09:00:30Z')).phase).toBe('open');
  expect(phaseAt(at('2026-11-29T19:59:00Z')).phase).toBe('open');
  expect(phaseAt(at('2026-11-29T20:00:00Z'))).toEqual({ phase: 'lock', monday: NEXT });
  expect(phaseAt(at('2026-11-30T08:59:00Z'))).toEqual({ phase: 'lock', monday: NEXT });
  expect(phaseAt(at('2026-11-30T09:00:30Z'))).toEqual({ phase: 'idle', monday: '2026-12-07' });
  expect(locksAt(NEXT)).toBe(at('2026-11-29T20:00:00Z'));
});

test('the rotation leaves out the live palette and turns each week', () => {
  const a = rotation('dawn', NEXT);
  const b = rotation('dawn', '2026-12-07');
  expect(a).toHaveLength(5);
  expect(a).not.toContain('dawn');
  expect(b[0]).toBe(a[1]);
  expect(rotation('tide', NEXT)).not.toContain('tide');
});

// ---------------------------------------------------------------- dry-run

test('the dry-run builds every candidate’s week in small steps and offers the three that pass', async () => {
  await dryRunAll(NEXT);
  const r = await getVote(NEXT);
  expect(r?.status).toBe('ready');
  expect(r === null ? [] : offered(r)).toHaveLength(3);
  expect(r?.candidates.every((c) => c.status !== 'pending')).toBe(true);
  // Nothing was stored: a dry-run never makes a plate.
  expect(await getPlateForDate(NEXT)).toBeNull();
});

test('a candidate that fails a day is not offered and the next in rotation is tried', async () => {
  // Fan week: dusk and ember can't build it (PLAN §9.57).
  const monday = '2026-12-14';
  const r = await ensureVote(monday);
  r.candidates = [
    { id: 'dusk', status: 'pending', days: 0, attempt: 0, failedOn: null },
    { id: 'tide', status: 'ok', days: 7, attempt: 0, failedOn: null },
    { id: 'moss', status: 'ok', days: 7, attempt: 0, failedOn: null },
  ];
  await redis.set(keys.vote(monday), JSON.stringify(r));
  while ((await dryRunStep(r, () => true)) === 'more');
  const after = await getVote(monday);
  expect(after?.candidates.find((c) => c.id === 'dusk')?.status).toBe('failed');
  expect(after === null ? [] : offered(after)).toHaveLength(3);
  // Ember can't build Fan week either, so noon is tried after it.
  expect(after?.candidates.length).toBeGreaterThanOrEqual(4);
});

// ---------------------------------------------------------------- votes

test('voting: only while open, one vote that can move, tallies after you vote', async () => {
  await dryRunAll(NEXT);
  const now = at('2026-11-27T12:00:00Z');
  await expect(castVote(NEXT, 't2_a', 'tide', now)).rejects.toThrow(VoteError);
  await openVoteFor(NEXT);
  const r = await getVote(NEXT);
  const [x, y] = r === null ? [] : offered(r);
  if (x === undefined || y === undefined) throw new Error('need two candidates');

  expect((await voteView(NEXT, null)).tally).toBeNull();
  expect((await voteView(NEXT, 't2_a')).candidates).toHaveLength(3);
  await castVote(NEXT, 't2_a', x, now);
  await castVote(NEXT, 't2_b', x, now);
  await castVote(NEXT, 't2_a', y, now);
  await castVote(NEXT, 't2_a', y, now);
  const mine = await voteView(NEXT, 't2_a');
  expect(mine.mine).toBe(y);
  expect(mine.tally).toMatchObject({ [x]: 1, [y]: 1 });
  expect((await voteView(NEXT, 't2_c')).tally).toBeNull();

  await expect(castVote(NEXT, 't2_a', 'dawn', now)).rejects.toThrow('Not a candidate');
  await expect(castVote(NEXT, 't2_a', x, locksAt(NEXT))).rejects.toThrow('not open');
});

test('the winner: most votes, ties to the first listed, none keeps the live palette', () => {
  const r = {
    monday: NEXT, current: 'dawn', poolVersion: 0, status: 'open' as const, openedAt: 0, lockedAt: null, winner: null, postId: null,
    candidates: ['noon', 'tide', 'moss'].map((id) => ({ id, status: 'ok' as const, days: 7, attempt: 0, failedOn: null })),
  };
  expect(pickWinner(r, { tide: 2, moss: 3 }, 'dawn')).toEqual({ palette: 'moss', voted: true });
  expect(pickWinner(r, { noon: 2, moss: 2 }, 'dawn')).toEqual({ palette: 'noon', voted: true });
  expect(pickWinner(r, {}, 'dawn')).toEqual({ palette: 'dawn', voted: false });
  expect(pickWinner(null, {}, 'tide')).toEqual({ palette: 'tide', voted: false });
});

// ---------------------------------------------------------------- lock

test('the lock picks the winner, snapshots the pool and builds the week, replacing unplayed plates only', async () => {
  // The old 14-day queue had built next week in dawn; one day is posted, one played.
  for (let i = 0; i < 7; i++) await ensurePlate(addDays(NEXT, i));
  const posted = plateNumberFor('2026-11-30');
  await redis.hSet(keys.platePost, { [String(posted)]: 't3_x' });
  const played = await ensurePlate('2026-12-01');
  await startRun(played, 't2_p', at('2026-11-28T10:00:00Z'));

  await openVoteFor(NEXT);
  const r = await getVote(NEXT);
  const winner = r === null ? undefined : offered(r)[1];
  if (winner === undefined) throw new Error('no candidate');
  await castVote(NEXT, 't2_a', winner, at('2026-11-28T10:00:00Z'));
  await crown('#5A7D9A', 'Harbour', '2026-11-27');

  const now = at('2026-11-29T20:00:30Z');
  let guard = 0;
  while ((await lockStep(NEXT, now, () => true)) === 'more') if (++guard > 500) throw new Error('lock never ends');

  const config = await getWeekConfig(NEXT);
  expect(config).toMatchObject({ palette: winner, source: 'vote', poolVersion: 1, cursor: null });
  expect(config?.kept.sort()).toEqual(['2026-11-30', '2026-12-01']);
  expect((await getVote(NEXT))?.status).toBe('locked');
  expect((await voteView(NEXT, null)).winner).toBe(winner);
  expect((await voteView(NEXT, null)).tally).toEqual({ [winner]: 1 });
  expect((await getPlateForDate('2026-11-30'))?.palette).toBe('dawn');
  expect((await getPlateForDate('2026-12-01'))?.palette).toBe('dawn');
  for (let i = 2; i < 7; i++) {
    const p = await getPlateForDate(addDays(NEXT, i));
    expect(p?.palette).toBe(winner);
    expect(p?.poolVersion).toBe(1);
  }

  // Idempotent: a second run changes nothing.
  const before = await redis.get(keys.plate(plateNumberFor('2026-12-03')));
  expect(await lockStep(NEXT, now + 3_600_000, never)).toBe('done');
  expect(await redis.get(keys.plate(plateNumberFor('2026-12-03')))).toBe(before);
});

test('with no vote at all the lock keeps the live palette and still builds the week', async () => {
  expect(await lockStep(NEXT, at('2026-11-29T20:00:30Z'), never)).toBe('done');
  expect(await getWeekConfig(NEXT)).toMatchObject({ palette: 'dawn', source: 'kept' });
  for (let i = 0; i < 7; i++) expect(await getPlateForDate(addDays(NEXT, i))).not.toBeNull();
});

test('a day the winner can’t build gets the default palette', async () => {
  // Dusk can't build Tue 15 Dec (Fan week).
  await setWeekConfig({
    monday: '2026-12-14', palette: 'dusk', poolVersion: 0, source: 'vote', at: 0,
    cursor: { date: '2026-12-15', attempt: 0, fallback: false }, kept: [], fallback: [],
  });
  let guard = 0;
  while ((await lockStep('2026-12-14', at('2026-12-13T20:00:30Z'), () => true)) === 'more') if (++guard > 2000) throw new Error('never ends');
  const config = await getWeekConfig('2026-12-14');
  expect(config?.fallback).toContain('2026-12-15');
  expect((await getPlateForDate('2026-12-15'))?.palette).toBe('dawn');
});

// ---------------------------------------------------------------- driver

test('palette work stops at its budget, schedules more, and the chain finishes the lock', async ({ mocks }) => {
  const now = at('2026-11-29T20:00:30Z');
  const first = await paletteWork(now, { budgetMs: 0 });
  expect(first).toMatchObject({ phase: 'lock', monday: NEXT, result: 'more' });
  let guard = 0;
  let r = first;
  while (r.result === 'more' && ++guard < 200) r = await paletteWork(now, { budgetMs: 0 });
  expect(r.result).toBe('done');
  expect((await getWeekConfig(NEXT))?.cursor).toBeNull();
  expect(mocks.scheduler.getScheduledActions()).toEqual([]);
});

test('the Thursday step opens the vote once the dry-run is done; Monday to Tuesday do nothing', async () => {
  expect((await paletteWork(at('2026-11-24T10:00:00Z'))).result).toBe('idle');
  const r = await paletteWork(at('2026-11-26T09:00:30Z'), { budgetMs: 120_000 });
  expect(r).toMatchObject({ phase: 'open', result: 'done', opened: true });
  expect((await getVote(NEXT))?.status).toBe('open');
  expect((await voteView(NEXT, null)).status).toBe('open');
});

test('the watchdog posts a missing plate, then re-runs a lock that hasn’t finished', async () => {
  await watchdog(at('2026-11-23T10:15:00Z'));
  expect(await getPostId(1)).not.toBeNull();

  await watchdog(at('2026-11-29T21:15:00Z'));
  expect((await getWeekConfig(NEXT))?.cursor).toBeNull();
  for (let i = 0; i < 7; i++) expect(await getPlateForDate(addDays(NEXT, i))).not.toBeNull();
});

test('a lock still going at Monday’s rollover is finished by the next palette work', async () => {
  await setWeekConfig({
    monday: NEXT, palette: 'tide', poolVersion: 0, source: 'vote', at: 0,
    cursor: { date: '2026-12-05', attempt: 0, fallback: false }, kept: [], fallback: [],
  });
  const r = await paletteWork(at('2026-11-30T10:15:00Z'));
  expect(r).toMatchObject({ monday: NEXT, result: 'done' });
  expect((await getPlateForDate('2026-12-06'))?.palette).toBe('tide');
});

// ---------------------------------------------------------------- moderators

const call = async (router: typeof menu, path: string, body: unknown = {}): Promise<Record<string, unknown>> => {
  const res = await router.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out: unknown = await res.json();
  if (typeof out !== 'object' || out === null) throw new Error('not an object');
  return Object.fromEntries(Object.entries(out));
};

test('"Open palette vote now" and "Lock palette vote now" work in a test sub', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at('2026-11-24T10:00:00Z'));
  try {
    const opened = await call(menu, '/open-vote-now');
    expect(String(opened.showToast)).toMatch(/Vote for 2026-11-30 is open/);
    const locked = await call(menu, '/lock-vote-now');
    expect(String(locked.showToast)).toMatch(/^Locked 2026-11-30/);
    expect((await getWeekConfig(NEXT))?.cursor).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

inPublic('the vote actions and test palettes are refused in r/Culori', async () => {
  for (const path of ['/open-vote-now', '/lock-vote-now']) {
    expect(String((await call(menu, path)).showToast)).toMatch(/r\/Culori_dev/);
  }
  expect(await getVote(NEXT)).toBeNull();
  const res = await call(forms, '/test-week', { week: [NEXT], palette: ['tide'], confirm: true });
  expect(String(res.showToast)).toMatch(/not the public subreddit/);
});

test('painting a test week rebuilds its unplayed plates in the palette and the lock overwrites it', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at('2026-11-24T10:00:00Z'));
  try {
    const week = '2026-12-07';
    for (let i = 0; i < 7; i++) await ensurePlate(addDays(week, i));
    await startRun(await ensurePlate('2026-12-09'), 't2_p', Date.now());
    const report = await paintWeek(week, 'moss', Date.now());
    expect(report.painted).toHaveLength(6);
    expect(report.kept).toEqual(['2026-12-09']);
    expect((await getPlateForDate('2026-12-07'))?.palette).toBe('moss');
    expect((await getWeekConfig(week))?.source).toBe('test');

    const res = await call(forms, '/test-week', { week: [week], palette: ['tide'], confirm: true });
    expect(String(res.showToast)).toMatch(/Posted 7 test plates in Tide/);
    expect((await getPlateForDate('2026-12-08'))?.palette).toBe('tide');
  } finally {
    vi.useRealTimers();
  }
});

// ---------------------------------------------------------------- API

test('GET /api/vote shows the vote; POST votes and moves the vote', async () => {
  await openVoteFor(NEXT);
  const r = await getVote(NEXT);
  const [x, y] = r === null ? [] : offered(r);
  if (x === undefined || y === undefined) throw new Error('need two candidates');
  const get = async (): Promise<unknown> => (await api.request(`/vote?monday=${NEXT}`)).json();
  const post = async (candidate: string): Promise<Response> =>
    api.request(`/vote?monday=${NEXT}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ candidate }) });

  expect(await get()).toMatchObject({ type: 'vote', monday: NEXT, status: 'open', mine: null, tally: null, startsWith: 8 });
  const first = await post(x);
  expect(first.status).toBe(200);
  expect(await first.json()).toMatchObject({ mine: x, tally: { [x]: 1 } });
  expect(await (await post(y)).json()).toMatchObject({ mine: y, tally: { [x]: 0, [y]: 1 } });
  expect((await post('nope')).status).toBe(400);
});

test('regenerate and reroll keep a plate’s palette and pool', async () => {
  await crown('#5A7D9A', 'Harbour', '2026-11-20');
  const version = await syncPool();
  await setWeekConfig({ monday: NEXT, palette: 'tide', poolVersion: version, source: 'vote', at: 0, cursor: null, kept: [], fallback: [] });
  const stored = await ensurePlate('2026-12-02');
  expect(stored).toMatchObject({ palette: 'tide', poolVersion: 1 });
  const report = await regenerateUnposted(at('2026-11-30T10:00:00Z'));
  expect(report.current).toContain(stored.number);
  expect(report.regenerated).not.toContain(stored.number);
  expect((await rerollPlate(stored.number)).status).toBe('rerolled');
  expect(await getPlateForDate('2026-12-02')).toMatchObject({ palette: 'tide', poolVersion: 1 });
});
