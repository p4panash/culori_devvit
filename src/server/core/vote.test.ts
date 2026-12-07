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
import {
  dayInputs,
  getWeekConfig,
  resolveThemes,
  setWeekConfig,
  type WeekConfig,
} from './weekConfig';
import { THEMES } from '../../shared/themes';
import { MIX_ID, RANDOM_ID } from '../../shared/vote';
import { watchdog } from '../routes/scheduler';
import { forms, menu } from '../routes/menu';
import { api } from '../routes/api';

const test = createDevvitTest();
const inPublic = createDevvitTest({ subredditName: 'Culori' });
vi.setConfig({ testTimeout: 240_000 });

const at = (iso: string): number => Date.parse(iso);
const NEXT = '2026-11-30';
const never = (): boolean => false;

/** A locked week config with `choice`, resolved as the lock would. */
const cfg = (
  monday: string,
  choice: string | null,
  extra: Partial<WeekConfig> = {}
): WeekConfig => ({
  monday,
  choice,
  themes: resolveThemes(choice, monday),
  poolVersion: 0,
  source: 'vote',
  at: 0,
  cursor: null,
  kept: [],
  fallback: [],
  ...extra,
});

const crown = async (
  hex: string,
  name: string,
  date: string
): Promise<void> => {
  await redis.hSet(keys.crowned, {
    [hex.replace('#', '').toUpperCase()]: JSON.stringify({
      hex,
      name,
      by: 'u',
      plate: 1,
      commentId: `t1_${name}`,
      byMod: false,
      date,
      userId: 't2_u',
    }),
  });
};

/** Runs the dry-run to the end in small steps, the way chained jobs would. */
const dryRunAll = async (monday: string): Promise<void> => {
  const r = await ensureVote(monday);
  let guard = 0;
  while ((await dryRunStep(r, () => true)) === 'more')
    if (++guard > 500) throw new Error('dry-run never ends');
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
    const hex = oklchToHex({
      l: 0.72,
      c: 0.12,
      h: (i * 7.2) % 360,
    }).toUpperCase();
    await crown(
      hex,
      `Name${i}`,
      `2026-11-${String(10 + (i % 9)).padStart(2, '0')}`
    );
  }
  const version = await syncPool();
  const pool = await readPool(version);
  const plates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'].map(
    (d) => generatePlate(d, { pool })
  );
  const plate = plates.find((p) =>
    p.rounds.some((r) => r.kind === 'match' && r.goalPool !== undefined)
  );
  const round = plate?.rounds.find(
    (r) => r.kind === 'match' && r.goalPool !== undefined
  );
  if (
    plate === undefined ||
    round?.kind !== 'match' ||
    round.goalPool === undefined
  )
    throw new Error('no pool goal drawn');
  const id = (pool[round.goalPool] ?? '').slice(1);
  const stored: unknown = JSON.parse(
    (await redis.hGet(keys.crowned, id)) ?? '{}'
  );
  const name: unknown =
    typeof stored === 'object' && stored !== null
      ? Reflect.get(stored, 'name')
      : null;
  const by: unknown =
    typeof stored === 'object' && stored !== null
      ? Reflect.get(stored, 'by')
      : null;
  const served = (await withPoolNames(plate)).rounds[round.slot - 1];
  expect(served?.kind === 'match' && served.goalName).toBe(name);
  expect(served?.kind === 'match' && served.goalBy).toBe(by);
  await redis.hDel(keys.crowned, [id]);
  const after = (await withPoolNames(plate)).rounds[round.slot - 1];
  expect(after?.kind === 'match' && after.goalName).toBeNull();
  expect(after?.kind === 'match' && after.goalBy).toBeUndefined();
});

// ---------------------------------------------------------------- week config

test('a week’s themes cover Monday to Thursday only; no config means no theme and pool 0', async () => {
  expect(await dayInputs('2026-12-02')).toEqual({
    theme: null,
    poolVersion: 0,
  });
  await setWeekConfig(cfg(NEXT, 'seaglass'));
  expect(await dayInputs('2026-12-02')).toEqual({
    theme: 'seaglass',
    poolVersion: 0,
  });
  expect(await dayInputs('2026-12-04')).toEqual({
    theme: null,
    poolVersion: 0,
  });
  expect((await ensurePlate('2026-12-03')).theme).toBe('seaglass');
  expect((await ensurePlate('2026-12-05')).theme).toBeUndefined();
  // The week after has no config: no theme carries over.
  expect((await ensurePlate('2026-12-08')).theme).toBeUndefined();
});

test('Random is one theme all week, Mix a different one each day, the same however often it is resolved', () => {
  const r = resolveThemes(RANDOM_ID, NEXT);
  expect(r).toHaveLength(4);
  expect(new Set(r).size).toBe(1);
  expect(resolveThemes(RANDOM_ID, NEXT)).toEqual(r);
  const m = resolveThemes(MIX_ID, NEXT);
  expect(new Set(m).size).toBe(4);
  expect(resolveThemes(MIX_ID, NEXT)).toEqual(m);
  expect(resolveThemes('autumn', NEXT)).toEqual([
    'autumn',
    'autumn',
    'autumn',
    'autumn',
  ]);
  expect(resolveThemes(null, NEXT)).toEqual([]);
  expect(resolveThemes('nope', NEXT)).toEqual([]);
});

// ---------------------------------------------------------------- time

test('phases: dry-run Wednesday, open from Thursday 05:00, lock from Sunday 20:00 to Monday 05:00', () => {
  expect(phaseAt(at('2026-11-24T10:00:00Z'))).toEqual({
    phase: 'idle',
    monday: NEXT,
  });
  expect(phaseAt(at('2026-11-25T05:00:30Z')).phase).toBe('dryrun');
  expect(phaseAt(at('2026-11-26T04:59:00Z')).phase).toBe('dryrun');
  expect(phaseAt(at('2026-11-26T05:00:30Z')).phase).toBe('open');
  expect(phaseAt(at('2026-11-29T19:59:00Z')).phase).toBe('open');
  expect(phaseAt(at('2026-11-29T20:00:00Z'))).toEqual({
    phase: 'lock',
    monday: NEXT,
  });
  expect(phaseAt(at('2026-11-30T04:59:00Z'))).toEqual({
    phase: 'lock',
    monday: NEXT,
  });
  expect(phaseAt(at('2026-11-30T05:00:30Z'))).toEqual({
    phase: 'idle',
    monday: '2026-12-07',
  });
  expect(locksAt(NEXT)).toBe(at('2026-11-29T20:00:00Z'));
});

test('the rotation leaves out the live week’s themes and turns each week', () => {
  const a = rotation([], NEXT);
  const b = rotation([], '2026-12-07');
  expect(a).toHaveLength(THEMES.length);
  expect(b[0]).toBe(a[1]);
  expect(rotation(['autumn', 'night'], NEXT)).not.toContain('autumn');
  expect(rotation(['autumn', 'night'], NEXT)).toHaveLength(THEMES.length - 2);
});

// ---------------------------------------------------------------- dry-run

test('the dry-run builds each theme’s Monday to Thursday in small steps; the vote offers three themes, Random and Mix', async () => {
  await dryRunAll(NEXT);
  const r = await getVote(NEXT);
  expect(r?.status).toBe('ready');
  const ids = r === null ? [] : offered(r);
  expect(ids).toHaveLength(5);
  expect(ids.slice(3)).toEqual([RANDOM_ID, MIX_ID]);
  expect(r?.candidates.every((c) => c.status !== 'pending')).toBe(true);
  // Nothing was stored: a dry-run never makes a plate.
  expect(await getPlateForDate(NEXT)).toBeNull();
});

test('a theme that fails a day is not offered and the next in rotation is tried', async () => {
  const r = await ensureVote(NEXT);
  // A theme id the engine doesn't know fails its first day at once.
  r.candidates = [
    { id: 'gone', status: 'pending', days: 0, attempt: 0, failedOn: null },
    { id: 'autumn', status: 'ok', days: 4, attempt: 0, failedOn: null },
    { id: 'berry', status: 'ok', days: 4, attempt: 0, failedOn: null },
    ...r.candidates.filter((c) => c.id === RANDOM_ID || c.id === MIX_ID),
  ];
  await redis.set(keys.vote(NEXT), JSON.stringify(r));
  while ((await dryRunStep(r, () => true)) === 'more');
  const after = await getVote(NEXT);
  expect(after?.candidates.find((c) => c.id === 'gone')?.status).toBe('failed');
  const ids = after === null ? [] : offered(after);
  expect(ids).toHaveLength(5);
  expect(ids).not.toContain('gone');
  expect(ids.slice(3)).toEqual([RANDOM_ID, MIX_ID]);
});

// ---------------------------------------------------------------- votes

test('voting: only while open, one vote that can move, tallies after you vote', async () => {
  await dryRunAll(NEXT);
  const now = at('2026-11-27T12:00:00Z');
  await expect(castVote(NEXT, 't2_a', RANDOM_ID, now)).rejects.toThrow(
    VoteError
  );
  await openVoteFor(NEXT);
  const r = await getVote(NEXT);
  const [x, y] = r === null ? [] : offered(r);
  if (x === undefined || y === undefined)
    throw new Error('need two candidates');

  expect((await voteView(NEXT, null)).tally).toBeNull();
  expect((await voteView(NEXT, 't2_a')).candidates.map((c) => c.kind)).toEqual([
    'theme',
    'theme',
    'theme',
    'random',
    'mix',
  ]);
  await castVote(NEXT, 't2_a', x, now);
  await castVote(NEXT, 't2_b', x, now);
  await castVote(NEXT, 't2_a', y, now);
  await castVote(NEXT, 't2_a', y, now);
  const mine = await voteView(NEXT, 't2_a');
  expect(mine.mine).toBe(y);
  expect(mine.tally).toMatchObject({ [x]: 1, [y]: 1 });
  expect((await voteView(NEXT, 't2_c')).tally).toBeNull();

  await expect(castVote(NEXT, 't2_a', 'dawn', now)).rejects.toThrow(
    'Not a candidate'
  );
  await castVote(NEXT, 't2_d', MIX_ID, now);
  expect((await voteView(NEXT, 't2_d')).mine).toBe(MIX_ID);
  await expect(castVote(NEXT, 't2_a', x, locksAt(NEXT))).rejects.toThrow(
    'not open'
  );
});

test('the winner: most votes, ties to the first listed, none means no theme', async () => {
  await dryRunAll(NEXT);
  const r = await getVote(NEXT);
  const [x, y] = r === null ? [] : offered(r);
  if (r === null || x === undefined || y === undefined)
    throw new Error('no vote');
  expect(pickWinner(r, { [x]: 2, [MIX_ID]: 3 })).toEqual({
    choice: MIX_ID,
    voted: true,
  });
  expect(pickWinner(r, { [x]: 2, [y]: 2 })).toEqual({ choice: x, voted: true });
  expect(pickWinner(r, {})).toEqual({ choice: null, voted: false });
  expect(pickWinner(null, {})).toEqual({ choice: null, voted: false });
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
  while ((await lockStep(NEXT, now, () => true)) === 'more')
    if (++guard > 500) throw new Error('lock never ends');

  const config = await getWeekConfig(NEXT);
  expect(config).toMatchObject({
    choice: winner,
    themes: [winner, winner, winner, winner],
    source: 'vote',
    poolVersion: 1,
    cursor: null,
  });
  expect(config?.kept.sort()).toEqual(['2026-11-30', '2026-12-01']);
  expect((await getVote(NEXT))?.status).toBe('locked');
  expect((await voteView(NEXT, null)).winner).toBe(winner);
  expect((await voteView(NEXT, null)).days).toHaveLength(4);
  expect((await voteView(NEXT, null)).tally).toEqual({ [winner]: 1 });
  expect((await getPlateForDate('2026-11-30'))?.theme).toBeUndefined();
  expect((await getPlateForDate('2026-12-01'))?.theme).toBeUndefined();
  for (let i = 2; i < 7; i++) {
    const p = await getPlateForDate(addDays(NEXT, i));
    expect(p?.theme).toBe(i < 4 ? winner : undefined);
    expect(p?.poolVersion).toBe(1);
  }

  // Idempotent: a second run changes nothing.
  const before = await redis.get(keys.plate(plateNumberFor('2026-12-03')));
  expect(await lockStep(NEXT, now + 3_600_000, never)).toBe('done');
  expect(await redis.get(keys.plate(plateNumberFor('2026-12-03')))).toBe(
    before
  );
});

test('with no vote at all the week has no theme and is still built', async () => {
  expect(await lockStep(NEXT, at('2026-11-29T20:00:30Z'), never)).toBe('done');
  expect(await getWeekConfig(NEXT)).toMatchObject({
    choice: null,
    themes: [],
    source: 'kept',
  });
  for (let i = 0; i < 7; i++)
    expect(await getPlateForDate(addDays(NEXT, i))).not.toBeNull();
});

test('a day whose theme is gone from the list is built with no theme; the others keep theirs', async () => {
  await setWeekConfig({
    ...cfg(NEXT, 'autumn'),
    themes: ['autumn', 'gone', 'autumn', 'autumn'],
    cursor: { date: NEXT, attempt: 0, fallback: false },
  });
  expect(await lockStep(NEXT, at('2026-11-29T20:00:30Z'), never)).toBe('done');
  expect((await getPlateForDate('2026-11-30'))?.theme).toBe('autumn');
  expect((await getPlateForDate('2026-12-01'))?.theme).toBeUndefined();
  expect((await getPlateForDate('2026-12-02'))?.theme).toBe('autumn');
});

// ---------------------------------------------------------------- driver

test('palette work stops at its budget, schedules more, and the chain finishes the lock', async ({
  mocks,
}) => {
  const now = at('2026-11-29T20:00:30Z');
  const first = await paletteWork(now, { budgetMs: 0 });
  expect(first).toMatchObject({ phase: 'lock', monday: NEXT, result: 'more' });
  let guard = 0;
  let r = first;
  while (r.result === 'more' && ++guard < 200)
    r = await paletteWork(now, { budgetMs: 0 });
  expect(r.result).toBe('done');
  expect((await getWeekConfig(NEXT))?.cursor).toBeNull();
  expect(mocks.scheduler.getScheduledActions()).toEqual([]);
});

test('the Thursday step opens the vote once the dry-run is done; Monday to Tuesday do nothing', async () => {
  expect((await paletteWork(at('2026-11-24T10:00:00Z'))).result).toBe('idle');
  const r = await paletteWork(at('2026-11-26T09:00:30Z'), {
    budgetMs: 120_000,
  });
  expect(r).toMatchObject({ phase: 'open', result: 'done', opened: true });
  expect((await getVote(NEXT))?.status).toBe('open');
  expect((await voteView(NEXT, null)).status).toBe('open');
});

test('the watchdog posts a missing plate, then re-runs a lock that hasn’t finished', async () => {
  await watchdog(at('2026-11-23T10:15:00Z'));
  expect(await getPostId(1)).not.toBeNull();

  await watchdog(at('2026-11-29T21:15:00Z'));
  expect((await getWeekConfig(NEXT))?.cursor).toBeNull();
  for (let i = 0; i < 7; i++)
    expect(await getPlateForDate(addDays(NEXT, i))).not.toBeNull();
});

test('a lock still going at Monday’s rollover is finished by the next palette work', async () => {
  await setWeekConfig(
    cfg(NEXT, 'clay', {
      cursor: { date: '2026-12-02', attempt: 0, fallback: false },
    })
  );
  const r = await paletteWork(at('2026-11-30T10:15:00Z'));
  expect(r).toMatchObject({ monday: NEXT, result: 'done' });
  expect((await getPlateForDate('2026-12-03'))?.theme).toBe('clay');
  expect((await getPlateForDate('2026-12-06'))?.theme).toBeUndefined();
});

// ---------------------------------------------------------------- moderators

const call = async (
  router: typeof menu,
  path: string,
  body: unknown = {}
): Promise<Record<string, unknown>> => {
  const res = await router.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const out: unknown = await res.json();
  if (typeof out !== 'object' || out === null) throw new Error('not an object');
  return Object.fromEntries(Object.entries(out));
};

test('"Open colour vote now" and "Lock colour vote now" work in a test sub', async () => {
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

inPublic(
  'the vote actions and test themes are refused in r/Culori',
  async () => {
    for (const path of ['/open-vote-now', '/lock-vote-now']) {
      expect(String((await call(menu, path)).showToast)).toMatch(
        /r\/Culori_dev/
      );
    }
    expect(await getVote(NEXT)).toBeNull();
    const res = await call(forms, '/test-week', {
      week: [NEXT],
      theme: ['berry'],
      confirm: true,
    });
    expect(String(res.showToast)).toMatch(/not the public subreddit/);
  }
);

test('painting a test week rebuilds its unplayed plates with the theme', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at('2026-11-24T10:00:00Z'));
  try {
    const week = '2026-12-07';
    for (let i = 0; i < 7; i++) await ensurePlate(addDays(week, i));
    await startRun(await ensurePlate('2026-12-09'), 't2_p', Date.now());
    const report = await paintWeek(week, 'pastel', Date.now());
    // Mon, Tue and Thu repainted; Wed was played; Fri to Sun have no theme to change.
    expect(report.painted).toEqual(['2026-12-07', '2026-12-08', '2026-12-10']);
    expect(report.kept).toEqual(['2026-12-09']);
    expect((await getPlateForDate('2026-12-07'))?.theme).toBe('pastel');
    expect((await getWeekConfig(week))?.source).toBe('test');

    const res = await call(forms, '/test-week', {
      week: [week],
      theme: [MIX_ID],
      confirm: true,
    });
    expect(String(res.showToast)).toMatch(/Posted 7 test plates with Mix/);
    const mix = resolveThemes(MIX_ID, week);
    expect((await getPlateForDate('2026-12-08'))?.theme).toBe(mix[1]);
  } finally {
    vi.useRealTimers();
  }
});

// ---------------------------------------------------------------- API

test('GET /api/vote shows the vote; POST votes and moves the vote', async () => {
  // The route votes at Date.now(): pin it inside NEXT's open window, or the
  // vote reads as locked once the real calendar passes that week.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at('2026-11-24T10:00:00Z'));
  try {
    await openVoteFor(NEXT);
    const r = await getVote(NEXT);
    const [x, y] = r === null ? [] : offered(r);
    if (x === undefined || y === undefined)
      throw new Error('need two candidates');
    const get = async (): Promise<unknown> =>
      (await api.request(`/vote?monday=${NEXT}`)).json();
    const post = async (candidate: string): Promise<Response> =>
      api.request(`/vote?monday=${NEXT}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ candidate }),
      });

    expect(await get()).toMatchObject({
      type: 'vote',
      monday: NEXT,
      status: 'open',
      mine: null,
      tally: null,
      startsWith: 8,
    });
    const first = await post(x);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ mine: x, tally: { [x]: 1 } });
    expect(await (await post(y)).json()).toMatchObject({
      mine: y,
      tally: { [x]: 0, [y]: 1 },
    });
    expect((await post('nope')).status).toBe(400);
  } finally {
    vi.useRealTimers();
  }
});

test('regenerate and reroll keep a plate’s theme and pool', async () => {
  await crown('#5A7D9A', 'Harbour', '2026-11-20');
  const version = await syncPool();
  await setWeekConfig(cfg(NEXT, 'night', { poolVersion: version }));
  const stored = await ensurePlate('2026-12-02');
  expect(stored).toMatchObject({ theme: 'night', poolVersion: 1 });
  const report = await regenerateUnposted(at('2026-11-30T10:00:00Z'));
  expect(report.current).toContain(stored.number);
  expect(report.regenerated).not.toContain(stored.number);
  expect((await rerollPlate(stored.number)).status).toBe('rerolled');
  expect(await getPlateForDate('2026-12-02')).toMatchObject({
    theme: 'night',
    poolVersion: 1,
  });
});
