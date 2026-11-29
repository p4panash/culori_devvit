/**
 * Next week's colours (PLAN §2.7, §9.14, §9.57, §9.61): the dry-run, the
 * vote and the weekly lock, as one resumable state machine. The vote offers
 * three colour themes, Random and Mix; the winner colours the match rounds
 * of Monday to Thursday.
 *
 * - **Wednesday** (from the 05:00 rollover): the vote for next week is set
 *   up and each theme is dry-run for Monday to Thursday with the pool as it
 *   is. A theme that can't build a day isn't offered; the next theme in
 *   rotation is tried instead, until `VOTE_CANDIDATES` pass. Random and Mix
 *   need no dry-run: a day whose theme fails is built with none.
 * - **Thursday 05:00**: the vote opens (`open`).
 * - **Sunday 20:00** (`weekly-lock`): the vote closes, the winner is picked,
 *   the pool is snapshotted, the week's config is written, and its seven
 *   plates are generated (replacing any that exist with no post and no runs:
 *   the 14-day queue built them before M9).
 *
 * Generation can outlast one 30 s request (a failing day is 50 attempts), so
 * every step stops at a time budget and saves its cursor; the caller then
 * schedules `palette-work` to carry on, and the hourly watchdog picks up any
 * chain that broke. Every step is idempotent.
 */
import { currentObserver, refitForWeek, sameObserver } from './calibrate';
import type { ObserverNoise } from '../../shared/config';
import type { Plate } from '../../shared/types';
import { redis, scheduler } from '@devvit/web/server';
import type { VoteLink, VoteResponse, VoteStatus } from '../../shared/api';
import { GENERATOR_VERSION, THEMED_WEEKDAYS, VOTE_CANDIDATES } from '../../shared/config';
import {
  addDays,
  dateInfo,
  dayNumber,
  mondayOf,
  plateDateAt,
  unbuildableReason,
} from '../../shared/engine/calendar';
import { generateFrom, type GenerateStep } from '../../shared/engine/plate';
import { THEMES, themeById } from '../../shared/themes';
import { MIX_ID, RANDOM_ID, candidateView, daySwatches } from '../../shared/vote';
import { keys } from './keys';
import { pinVotePost, redditPosts, unpinVotePost, votePostTitle, type PostPort } from './votePost';
import { getPlateForDate } from './plates';
import { readPool, syncPool } from './pool';
import { hasRuns } from './regenerate';
import {
  getWeekConfig,
  resolveThemes,
  setWeekConfig,
  themeOn,
  type WeekConfig,
} from './weekConfig';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** The vote locks Sunday at this hour UTC (PLAN §3.5, `0 20 * * 0`). */
export const LOCK_HOUR_UTC = 20;

/** Time each invocation may spend generating before it hands on. */
export const WORK_BUDGET_MS = 15_000;

/** The one-off task in `devvit.json` that carries on unfinished work. */
export const PALETTE_WORK_TASK = 'palette-work';

// ---------------------------------------------------------------- record

export type CandidateState = {
  id: string;
  status: 'pending' | 'ok' | 'failed';
  /** Days of the week built so far by the dry-run. */
  days: number;
  /** Next attempt on the day being built. */
  attempt: number;
  failedOn: string | null;
};

export type VoteRecord = {
  monday: string;
  /** The live week's themes when the vote was set up: never offered again next week. */
  recent: string[];
  /** Pool length the dry-run used. */
  poolVersion: number;
  status: 'dryrun' | 'ready' | 'open' | 'locked';
  candidates: CandidateState[];
  openedAt: number | null;
  lockedAt: number | null;
  winner: string | null;
  postId: string | null;
  /** The vote post's path, `/r/…/comments/…/` (§9.62). */
  permalink: string | null;
  /** The vote post holds pin slot 2, until Monday's rollover (§9.62). */
  pinned: boolean;
};

const STATUSES: readonly string[] = ['dryrun', 'ready', 'open', 'locked'];
const CANDIDATE_STATUSES: readonly string[] = ['pending', 'ok', 'failed'];

const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

const parseCandidate = (v: unknown): CandidateState | null => {
  if (typeof v !== 'object' || v === null) return null;
  const id = str(Reflect.get(v, 'id'));
  const status: unknown = Reflect.get(v, 'status');
  if (id === null || typeof status !== 'string') return null;
  const s = CANDIDATE_STATUSES.find((x) => x === status);
  if (s === undefined) return null;
  return {
    id,
    status: s === 'ok' ? 'ok' : s === 'failed' ? 'failed' : 'pending',
    days: num(Reflect.get(v, 'days')) ?? 0,
    attempt: num(Reflect.get(v, 'attempt')) ?? 0,
    failedOn: str(Reflect.get(v, 'failedOn')),
  };
};

const toStatus = (v: string): VoteRecord['status'] =>
  v === 'ready' ? 'ready' : v === 'open' ? 'open' : v === 'locked' ? 'locked' : 'dryrun';

export const parseVote = (json: string | undefined): VoteRecord | null => {
  if (json === undefined || json === '') return null;
  const v: unknown = JSON.parse(json);
  if (typeof v !== 'object' || v === null) return null;
  const monday = str(Reflect.get(v, 'monday'));
  const recent: unknown = Reflect.get(v, 'recent');
  const status = str(Reflect.get(v, 'status'));
  const list: unknown = Reflect.get(v, 'candidates');
  if (monday === null || status === null || !STATUSES.includes(status)) return null;
  return {
    monday,
    recent: Array.isArray(recent) ? recent.filter((x) => typeof x === 'string') : [],
    poolVersion: num(Reflect.get(v, 'poolVersion')) ?? 0,
    status: toStatus(status),
    candidates: (Array.isArray(list) ? list : []).map(parseCandidate).filter((c) => c !== null),
    openedAt: num(Reflect.get(v, 'openedAt')),
    lockedAt: num(Reflect.get(v, 'lockedAt')),
    winner: str(Reflect.get(v, 'winner')),
    postId: str(Reflect.get(v, 'postId')),
    permalink: str(Reflect.get(v, 'permalink')),
    pinned: Reflect.get(v, 'pinned') === true,
  };
};

export const getVote = async (monday: string): Promise<VoteRecord | null> =>
  parseVote(await redis.get(keys.vote(monday)));

const saveVote = async (r: VoteRecord): Promise<void> => {
  await redis.set(keys.vote(r.monday), JSON.stringify(r));
};

// ---------------------------------------------------------------- time

/** When the vote deciding the week from `monday` locks: the Sunday before, 20:00 UTC. */
export const locksAt = (monday: string): number => (dayNumber(monday) - 1) * DAY_MS + LOCK_HOUR_UTC * HOUR_MS;

export type Phase = 'idle' | 'dryrun' | 'open' | 'lock';

/**
 * What is due at `nowMs`, for the week after the live plate's: from Sunday
 * 20:00 the lock (until Monday's 05:00 rollover moves the live week on);
 * from Thursday's rollover the open vote; on Wednesday the dry-run.
 */
export const phaseAt = (nowMs: number): { phase: Phase; monday: string } => {
  const live = plateDateAt(nowMs);
  const monday = addDays(mondayOf(live), 7);
  if (nowMs >= locksAt(monday)) return { phase: 'lock', monday };
  const { weekday } = dateInfo(live);
  if (weekday >= 3) return { phase: 'open', monday };
  if (weekday === 2) return { phase: 'dryrun', monday };
  return { phase: 'idle', monday };
};

// ---------------------------------------------------------------- set-up

/**
 * The themes to try for the week from `monday`, in order: every theme but
 * the live week's, turned one step a week so the same three aren't always
 * first.
 */
export const rotation = (recent: readonly string[], monday: string): string[] => {
  const list = THEMES.map((t) => t.id).filter((id) => !recent.includes(id));
  if (list.length === 0) return [];
  const turn = ((Math.floor(dayNumber(monday) / 7) % list.length) + list.length) % list.length;
  return [...list.slice(turn), ...list.slice(0, turn)];
};

const newCandidate = (id: string): CandidateState => ({ id, status: 'pending', days: 0, attempt: 0, failedOn: null });

/** Random and Mix: always offered, after the themes, never dry-run. */
const ALWAYS: readonly CandidateState[] = [RANDOM_ID, MIX_ID].map((id) => ({ id, status: 'ok', days: THEMED_WEEKDAYS, attempt: 0, failedOn: null }));

const isThemeCandidate = (c: CandidateState): boolean => c.id !== RANDOM_ID && c.id !== MIX_ID;

/** Sets up the vote for `monday` if there is none: candidates, pool snapshot. */
export const ensureVote = async (monday: string): Promise<VoteRecord> => {
  const existing = await getVote(monday);
  if (existing !== null) return existing;
  const recent = [...new Set((await getWeekConfig(addDays(monday, -7)))?.themes ?? [])];
  const poolVersion = await syncPool();
  const record: VoteRecord = {
    monday,
    recent,
    poolVersion,
    status: 'dryrun',
    candidates: [...rotation(recent, monday).slice(0, VOTE_CANDIDATES).map(newCandidate), ...ALWAYS.map((c) => ({ ...c }))],
    openedAt: null,
    lockedAt: null,
    winner: null,
    postId: null,
    permalink: null,
    pinned: false,
  };
  await saveVote(record);
  return record;
};

/**
 * What the vote offers: the themes that passed their dry-run, in order, then
 * Random and Mix.
 */
export const offered = (r: VoteRecord): string[] => [
  ...r.candidates.filter((c) => c.status === 'ok' && isThemeCandidate(c)).map((c) => c.id),
  ...r.candidates.filter((c) => c.status === 'ok' && !isThemeCandidate(c)).map((c) => c.id),
];

// ---------------------------------------------------------------- dry-run

type Step = 'done' | 'more';

/**
 * Dry-runs pending themes until `stop()` (PLAN §9.14, §9.61): each must
 * build Monday to Thursday, its themed days. Always makes some progress
 * before it checks `stop`.
 */
export const dryRunStep = async (r: VoteRecord, stop: () => boolean): Promise<Step> => {
  if (r.status !== 'dryrun') return 'done';
  const pool = await readPool(r.poolVersion);
  const observer = await currentObserver();
  let progressed = false;
  for (;;) {
    if (progressed && stop()) {
      await saveVote(r);
      return 'more';
    }
    const c = r.candidates.find((x) => x.status === 'pending');
    if (c === undefined) {
      const ok = r.candidates.filter((x) => x.status === 'ok' && isThemeCandidate(x)).length;
      const tried = new Set(r.candidates.map((x) => x.id));
      const next = rotation(r.recent, r.monday).find((id) => !tried.has(id));
      if (ok < VOTE_CANDIDATES && next !== undefined) {
        // Before Random and Mix, so the themes stay first.
        r.candidates.splice(r.candidates.findIndex((x) => !isThemeCandidate(x)), 0, newCandidate(next));
        continue;
      }
      r.status = 'ready';
      await saveVote(r);
      return 'done';
    }
    progressed = true;
    const date = addDays(r.monday, c.days);
    const reason = unbuildableReason(date);
    if (reason !== null) {
      c.status = 'failed';
      c.failedOn = `${date}: ${reason}`;
      continue;
    }
    // A theme taken out of `themes.ts` throws: it fails, like one that can't build.
    const step: GenerateStep = themeById(c.id) === undefined ? { kind: 'failed' } : generateFrom(date, { theme: c.id, pool, observer }, c.attempt, stop);
    if (step.kind === 'paused') {
      c.attempt = step.next;
    } else if (step.kind === 'failed') {
      c.status = 'failed';
      c.failedOn = date;
      console.log(`colour dry-run: ${c.id} fails ${date}`);
    } else {
      c.days += 1;
      c.attempt = 0;
      if (c.days === THEMED_WEEKDAYS) c.status = 'ok';
    }
  }
};

/** Opens a ready vote. Returns true if it opened now. */
const openVote = async (r: VoteRecord, nowMs: number): Promise<boolean> => {
  if (r.status !== 'ready') return false;
  r.status = 'open';
  r.openedAt = nowMs;
  await saveVote(r);
  return true;
};

// ---------------------------------------------------------------- votes

export class VoteError extends Error {
  constructor(
    readonly status: 400 | 401 | 409,
    message: string
  ) {
    super(message);
  }
}

const VOTE_LOCK_SECONDS = 5;

/**
 * One vote per player, which may be moved to another candidate until the
 * lock (PLAN §9.57). A short per-player lock keeps two quick taps from
 * counting twice.
 */
export const castVote = async (monday: string, userId: string, candidate: string, nowMs: number): Promise<void> => {
  const r = await getVote(monday);
  if (r === null || r.status !== 'open' || nowMs >= locksAt(monday)) {
    throw new VoteError(409, 'This vote is not open');
  }
  if (!offered(r).includes(candidate)) throw new VoteError(400, 'Not a candidate');
  const lock = keys.voteLock(monday, userId);
  if ((await redis.incrBy(lock, 1)) !== 1) throw new VoteError(409, 'Your last vote is still being counted');
  try {
    await redis.expire(lock, VOTE_LOCK_SECONDS);
    const previous = await redis.hGet(keys.voters(monday), userId);
    if (previous === candidate) return;
    await redis.hSet(keys.voters(monday), { [userId]: candidate });
    if (previous !== undefined) await redis.hIncrBy(keys.tally(monday), previous, -1);
    await redis.hIncrBy(keys.tally(monday), candidate, 1);
  } finally {
    await redis.del(lock);
  }
};

export const readTally = async (monday: string): Promise<Record<string, number>> => {
  const raw = await redis.hGetAll(keys.tally(monday));
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Number(v)]));
};

/**
 * The winner: most votes among the offered, ties to the one listed first.
 * With no votes (or nothing offered) the week has no theme.
 */
export const pickWinner = (r: VoteRecord | null, tally: Record<string, number>): { choice: string | null; voted: boolean } => {
  const ids = r === null ? [] : offered(r);
  let best: string | null = null;
  let bestVotes = 0;
  for (const id of ids) {
    const v = tally[id] ?? 0;
    if (v > bestVotes) {
      best = id;
      bestVotes = v;
    }
  }
  return best === null ? { choice: null, voted: false } : { choice: best, voted: true };
};

const MONDAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Which week `/api/vote` is about: `?monday=`, else the vote post's own
 * (`postData.vote`, §9.62), else the one being decided at `nowMs`.
 */
export const voteWeekOf = (query: string | undefined, postData: unknown, nowMs: number): string => {
  if (query !== undefined && MONDAY_RE.test(query)) return query;
  const own: unknown = typeof postData === 'object' && postData !== null ? Reflect.get(postData, 'vote') : undefined;
  return typeof own === 'string' && MONDAY_RE.test(own) ? own : phaseAt(nowMs).monday;
};

/**
 * The vote for the header menu and the result card (§9.62): from the open
 * vote (Thursday) until Monday's rollover, else null.
 */
export const voteLink = async (nowMs: number, userId: string | null): Promise<VoteLink | null> => {
  const { phase, monday } = phaseAt(nowMs);
  if (phase !== 'open' && phase !== 'lock') return null;
  const r = await getVote(monday);
  if (r === null || (r.status !== 'open' && r.status !== 'locked')) return null;
  const mine = userId === null ? null : ((await redis.hGet(keys.voters(monday), userId)) ?? null);
  return { monday, status: r.status, permalink: r.permalink, mine };
};

export const voteView = async (monday: string, userId: string | null): Promise<VoteResponse> => {
  const r = await getVote(monday);
  const status: VoteStatus = r === null || r.status === 'dryrun' || r.status === 'ready' ? 'preparing' : r.status;
  const mine = userId === null || r === null ? null : ((await redis.hGet(keys.voters(monday), userId)) ?? null);
  const show = status === 'locked' || mine !== null;
  const tally = await readTally(monday);
  return {
    type: 'vote',
    monday,
    status,
    candidates: status === 'preparing' || r === null
      ? []
      : offered(r).flatMap((id) => {
          const v = candidateView(id);
          return v === null ? [] : [v];
        }),
    mine,
    tally: show ? tally : null,
    total: Object.values(tally).reduce((a, b) => a + Math.max(0, b), 0),
    winner: r?.winner ?? null,
    days: status === 'locked'
      ? ((await getWeekConfig(monday))?.themes ?? []).map((id) => {
          const t = themeById(id);
          return { name: t?.name ?? id, swatches: t === undefined ? [] : daySwatches(t.colours.map((c) => c.hex)) };
        })
      : [],
    startsWith: dateInfo(monday).number,
    locksAt: locksAt(monday),
  };
};

// ---------------------------------------------------------------- lock

/** Was the stored plate built with what the config now asks of its day? */
const matches = (plate: Plate, c: WeekConfig, observer: ObserverNoise): boolean =>
  (plate.theme ?? null) === themeOn(c, plate.date) &&
  (plate.poolVersion ?? 0) === c.poolVersion &&
  plate.generatorVersion === GENERATOR_VERSION &&
  sameObserver(plate, observer);

const advance = (c: WeekConfig): void => {
  const date = c.cursor?.date;
  if (date === undefined) return;
  const next = addDays(date, 1);
  c.cursor = next > addDays(c.monday, 6) ? null : { date: next, attempt: 0, fallback: false };
};

/**
 * Locks the vote for the week from `monday` and generates its plates
 * (PLAN §3.5 `weekly-lock`). Re-running it carries on where it stopped and
 * does nothing once done. A week with a test config (r/Culori_dev) is
 * locked over; any other existing config stands.
 */
export const lockStep = async (monday: string, nowMs: number, stop: () => boolean): Promise<Step> => {
  const r = await getVote(monday);
  let config = await getWeekConfig(monday);
  if (config === null || config.source === 'test') {
    // The calibration step (§2.5, §9.80): refit the simulated player from
    // last week's answers before this week is built. Once per week.
    await refitForWeek(monday, nowMs);
    const { choice, voted } = pickWinner(r, await readTally(monday));
    const recent = r?.recent ?? (await getWeekConfig(addDays(monday, -7)))?.themes ?? [];
    config = {
      monday,
      choice,
      themes: resolveThemes(choice, monday, recent),
      poolVersion: await syncPool(),
      source: voted ? 'vote' : 'kept',
      at: nowMs,
      cursor: { date: monday, attempt: 0, fallback: false },
      kept: [],
      fallback: [],
    };
    await setWeekConfig(config);
    console.log(`weekly-lock ${monday}: ${choice ?? 'no theme'} (${config.source}) → ${config.themes.join(', ') || 'none'}, pool ${config.poolVersion}`);
  }
  if (r !== null && r.status !== 'locked') {
    r.status = 'locked';
    r.winner = config.choice;
    r.lockedAt = nowMs;
    await saveVote(r);
  }
  let progressed = false;
  const pool = await readPool(config.poolVersion);
  const observer = await currentObserver();
  while (config.cursor !== null) {
    if (progressed && stop()) {
      await setWeekConfig(config);
      return 'more';
    }
    progressed = true;
    const { date, attempt, fallback } = config.cursor;
    if (unbuildableReason(date) !== null) {
      console.warn(`weekly-lock ${monday}: ${date} can't be built (${unbuildableReason(date) ?? ''})`);
      advance(config);
      continue;
    }
    const stored = await getPlateForDate(date);
    if (stored !== null && attempt === 0 && !fallback && matches(stored, config, observer)) {
      advance(config);
      continue;
    }
    if (stored !== null) {
      const posted = (await redis.hGet(keys.platePost, String(stored.number))) !== undefined;
      if (posted || (await hasRuns(stored.number))) {
        config.kept.push(date);
        advance(config);
        continue;
      }
    }
    const theme = fallback ? null : themeOn(config, date);
    const step = generateFrom(date, { theme, pool, observer }, attempt, stop);
    if (step.kind === 'paused') {
      config.cursor = { date, attempt: step.next, fallback };
    } else if (step.kind === 'plate') {
      await redis.set(keys.plate(step.plate.number), JSON.stringify(step.plate));
      advance(config);
    } else if (!fallback && theme !== null) {
      console.warn(`weekly-lock ${monday}: ${theme} fails ${date}; building it with no theme`);
      config.fallback.push(date);
      config.cursor = { date, attempt: 0, fallback: true };
    } else {
      console.error(`weekly-lock ${monday}: no valid plate for ${date}`);
      advance(config);
    }
  }
  await setWeekConfig(config);
  return 'done';
};

// ---------------------------------------------------------------- driver

export type WorkResult = {
  phase: Phase;
  monday: string;
  /** `more`: stopped at the budget; schedule `palette-work` again. */
  result: 'idle' | 'busy' | 'done' | 'more';
  opened: boolean;
};

const WORK_LOCK_SECONDS = 90;

/**
 * Does whatever palette work is due at `nowMs`, within `budgetMs`. `force`
 * runs a phase early (the moderator actions in r/Culori_dev). One
 * invocation at a time; a second gets `busy`.
 */
export const paletteWork = async (
  nowMs: number,
  options: { budgetMs?: number; force?: 'open' | 'lock'; posts?: PostPort } = {}
): Promise<WorkResult> => {
  const due = phaseAt(nowMs);
  const phase: Phase = options.force ?? due.phase;
  const { monday } = due;
  // A lock still going when Monday's rollover moved the week on: finish it.
  const thisMonday = addDays(monday, -7);
  const unfinished = ((await getWeekConfig(thisMonday))?.cursor ?? null) !== null;
  if (phase === 'idle' && !unfinished) return { phase, monday, result: 'idle', opened: false };
  if ((await redis.incrBy(keys.paletteLock, 1)) !== 1) return { phase, monday, result: 'busy', opened: false };
  try {
    await redis.expire(keys.paletteLock, WORK_LOCK_SECONDS);
    const deadline = Date.now() + (options.budgetMs ?? WORK_BUDGET_MS);
    const stop = (): boolean => Date.now() >= deadline;
    if (unfinished && phase !== 'lock') {
      const result = await lockStep(thisMonday, nowMs, stop);
      if (result === 'more' || phase === 'idle') return { phase, monday: thisMonday, result, opened: false };
    }
    if (phase === 'lock') {
      const result = await lockStep(monday, nowMs, stop);
      return { phase, monday, result, opened: false };
    }
    const r = await ensureVote(monday);
    const result = await dryRunStep(r, stop);
    const opened = result === 'done' && phase === 'open' ? await openVote(r, nowMs) : false;
    await ensureVotePost(r, options.posts ?? redditPosts);
    return { phase, monday, result, opened };
  } finally {
    await redis.del(keys.paletteLock);
  }
};

/**
 * The open vote's post, once (§9.62): submitted, recorded, then pinned in
 * slot 2. A failed submit leaves `postId` null, so the next run (the
 * watchdog's, at the latest) tries again.
 */
export const ensureVotePost = async (r: VoteRecord, port: PostPort): Promise<void> => {
  if (r.status !== 'open' || r.postId !== null) return;
  try {
    const post = await port.submit(votePostTitle(r.monday), r.monday);
    r.postId = post.id;
    r.permalink = post.permalink;
    await saveVote(r);
    console.log(`vote post for ${r.monday}: ${post.id}`);
  } catch (error) {
    console.error(`Could not post the vote for ${r.monday}:`, error);
    return;
  }
  r.pinned = await pinVotePost(port, r.postId);
  await saveVote(r);
};

/**
 * Monday's rollover (§9.62): the vote that decided this week gives pin
 * slot 2 back to the explainer. Idempotent.
 */
export const releaseVotePin = async (nowMs: number, port: PostPort = redditPosts): Promise<void> => {
  const r = await getVote(mondayOf(plateDateAt(nowMs)));
  if (r === null || !r.pinned || r.postId === null) return;
  await unpinVotePost(port, r.postId);
  r.pinned = false;
  await saveVote(r);
};

/** Schedules `palette-work` to carry on in a few seconds. Soft-fails. */
export const scheduleMore = async (nowMs: number): Promise<void> => {
  try {
    await scheduler.runJob({ name: PALETTE_WORK_TASK, runAt: new Date(nowMs + 3000) });
  } catch (error) {
    console.warn('Could not schedule palette-work; the watchdog will carry on:', error);
  }
};
