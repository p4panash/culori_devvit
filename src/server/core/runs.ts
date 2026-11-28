/**
 * Runs on the server (PLAN §2.6, §3.1). Every pick is locked on first write,
 * its round time is clamped to the server's own clock, and the score is always
 * recomputed from the stored picks with the shared `scoreRun`, never taken
 * from the client.
 *
 * Each pick is one hash field, `p{k}` = `choice,ms,arrivedAt`, written with
 * `hSetNX`, so a pick and its time land together and a double pick (two
 * views, a retry, a replay) can never overwrite the first.
 */
import { reddit, redis } from '@devvit/web/server';
import {
  tipKindFor,
  type RunView,
  type StoredPick,
  type StreakView,
  type TipKind,
} from '../../shared/api';
import { ROUND_COUNT } from '../../shared/config';
import { plateClosesAt, plateDateAt } from '../../shared/engine/calendar';
import { isBossDay, scoreRun } from '../../shared/engine/scoring';
import type { Plate } from '../../shared/types';
import { keys } from './keys';
import { addToBoard, getStanding } from './leaderboard';
import { finaleCorrect, recordBossWin } from './bosses';
import { refreshFlair } from './flair';
import { getStreak, recordStreakDay } from './streaks';
import { countPick } from './stats';

/** Runs expire 60 days after their last write (PLAN §3.4). */
export const RUN_TTL_SECONDS = 60 * 86_400;

/**
 * Allowance on top of the wall-clock gap between picks, for network jitter
 * (a late previous request shortens the gap the server sees). Honest clients
 * already have 700–1,400 ms of headroom: their round clock stops during the
 * feedback transition and pauses while hidden, but the wall clock doesn't.
 * Kept under `SCORING.minBonusMs` so a script answering instantly earns no
 * quick bonus (PLAN §9.3).
 */
export const CLAMP_SLACK_MS = 250;

/**
 * Floor on a reported round time (decided 16 Nov): it may be at most this
 * much under the wall-clock gap between picks. Covers the longest feedback
 * (2,200 ms), the round entry (420 ms) and some slack. Time with the page
 * hidden is not exempt, so a round left in a background tab loses its bonus.
 */
export const FLOOR_ALLOWANCE_MS = 3000;

/** Extra allowance after a miss that showed a first-miss tip card. */
export const TIP_ALLOWANCE_MS = 20_000;

/**
 * A client's `sentAt` is used only if it is at most this old on arrival:
 * enough for retries and short drop-outs, little room to shrink gaps.
 */
export const SENT_AT_WINDOW_MS = 15_000;

export class RunError extends Error {
  constructor(
    readonly status: 400 | 409,
    message: string
  ) {
    super(message);
  }
}

type Pick = StoredPick & {
  /** Server arrival time. */
  at: number;
  /** When the pick was made: `sentAt` if trusted, else `at`. */
  pickedAt: number;
  /** A first-miss tip card was shown after this pick. */
  tipped: boolean;
};
type RunHash = Record<string, string>;

const pickField = (k: number): string => `p${k}`;

const parsePick = (raw: string | undefined): Pick | null => {
  if (raw === undefined) return null;
  const [choice, ms, at, picked, tip] = raw.split(',').map(Number);
  if (choice === undefined || ms === undefined || at === undefined) return null;
  if (![choice, ms, at].every(Number.isFinite)) return null;
  const pickedAt =
    picked !== undefined && Number.isFinite(picked) ? picked : at;
  return { choice, ms, at, pickedAt, tipped: tip === 1 };
};

/** Picks in order, stopping at the first gap. */
const readPicks = (hash: RunHash): Pick[] => {
  const picks: Pick[] = [];
  for (let k = 0; k < ROUND_COUNT; k++) {
    const p = parsePick(hash[pickField(k)]);
    if (p === null) break;
    picks.push(p);
  }
  return picks;
};

const toView = (
  plate: Plate,
  hash: RunHash,
  standing: RunView['standing']
): RunView => {
  const picks = readPicks(hash);
  const scored = scoreRun(
    picks.map((p, i) => ({
      correct: p.choice === plate.rounds[i]?.answer,
      ms: p.ms,
    })),
    plate.rounds.length,
    isBossDay(plate)
  );
  const doneAt = hash.doneAt === undefined ? null : Number(hash.doneAt);
  return {
    started: hash.startedAt !== undefined || picks.length > 0,
    done: doneAt !== null,
    picks: picks.map(({ choice, ms }) => ({ choice, ms })),
    score: scored.score,
    lit: scored.lit,
    ms: scored.ms,
    multiplierTenths: scored.nextMultiplierTenths,
    onTime: doneAt !== null && doneAt < plateClosesAt(plate.date),
    standing,
    bossBonus: scored.bossBonus,
  };
};

const readHash = (plate: Plate, userId: string): Promise<RunHash> =>
  redis.hGetAll(keys.run(plate.number, userId));

export const getRun = async (
  plate: Plate,
  userId: string
): Promise<RunView | null> => {
  const hash = await readHash(plate, userId);
  if (Object.keys(hash).length === 0) return null;
  const view = toView(plate, hash, null);
  if (!view.done || !view.onTime) return view;
  return { ...view, standing: await getStanding(plate.number, userId) };
};

const touch = (plate: Plate, userId: string): Promise<void> =>
  redis.expire(keys.run(plate.number, userId), RUN_TTL_SECONDS);

/** Records when the player tapped Play; round 1's clock is clamped from here. */
export const startRun = async (
  plate: Plate,
  userId: string,
  nowMs: number
): Promise<RunView> => {
  await redis.hSetNX(
    keys.run(plate.number, userId),
    'startedAt',
    String(nowMs)
  );
  await redis.hSetNX(keys.plateStarted, String(plate.number), String(nowMs));
  await redis.hSetNX(keys.plateRuns(plate.number), userId, String(nowMs));
  // The first run start ever: no prologue after this (§9.11, §9.55).
  await redis.hSetNX(keys.user(userId), 'joined', String(nowMs));
  await touch(plate, userId);
  return toView(plate, await readHash(plate, userId), null);
};

/**
 * Reported round time, clamped to [gap − allowance, gap + slack] (and ≥ 0),
 * where the gap is the wall-clock time between picks.
 */
export const clampRoundMs = (
  reported: number,
  gapMs: number,
  allowanceMs: number = FLOOR_ALLOWANCE_MS
): number => {
  const gap = Math.max(0, gapMs);
  const limit = gap + CLAMP_SLACK_MS;
  const floor = Math.max(0, gap - allowanceMs);
  return Math.min(Math.max(floor, Math.round(reported)), limit);
};

/** When a pick was made: the client's `sentAt` if plausible, else arrival. */
export const pickTime = (
  sentAt: number | undefined,
  prevAt: number,
  nowMs: number
): number =>
  sentAt !== undefined &&
  Number.isFinite(sentAt) &&
  sentAt >= prevAt &&
  sentAt <= nowMs &&
  nowMs - sentAt <= SENT_AT_WINDOW_MS
    ? Math.round(sentAt)
    : nowMs;

export type PickResult = {
  duplicate: boolean;
  round: number;
  correct: boolean;
  pick: StoredPick;
  run: RunView;
  tip: TipKind | null;
};

export const tipField = (kind: TipKind): string => `tip:${kind}`;

export const TIP_KINDS: readonly TipKind[] = [
  'match',
  'bridge',
  'triangle',
  'square',
  'fan',
  'arrow',
  'stair',
  'crossing',
];

/**
 * Claims the first-miss tip for a round kind: `hSetNX` on `user:{id}`, so
 * only one pick ever wins it, whichever view or device sends it (PLAN §9.11).
 */
export const claimTip = async (
  userId: string,
  kind: TipKind,
  nowMs: number
): Promise<boolean> =>
  (await redis.hSetNX(keys.user(userId), tipField(kind), String(nowMs))) === 1;

/** Tips this account has been shown, for `/api/init`. */
export const getTipsSeen = async (userId: string): Promise<TipKind[]> => {
  const hash = await redis.hGetAll(keys.user(userId));
  const seen: TipKind[] = [];
  for (const kind of TIP_KINDS) {
    if (hash[tipField(kind)] !== undefined) seen.push(kind);
  }
  return seen;
};

export const recordPick = async (
  plate: Plate,
  userId: string,
  username: string,
  nowMs: number,
  req: { round: number; choice: number; ms: number; sentAt?: number }
): Promise<PickResult> => {
  const { round, choice } = req;
  const r = plate.rounds[round];
  if (!Number.isInteger(round) || r === undefined) {
    throw new RunError(400, `No round ${round}`);
  }
  if (!Number.isInteger(choice) || choice < 0 || choice >= r.choices.length) {
    throw new RunError(400, `No choice ${choice} in round ${round}`);
  }
  if (!Number.isFinite(req.ms)) throw new RunError(400, 'ms must be a number');

  const key = keys.run(plate.number, userId);
  let hash = await redis.hGetAll(key);
  const answered = (): PickResult | null => {
    const p = parsePick(hash[pickField(round)]);
    if (p === null) return null;
    return {
      duplicate: true,
      round,
      correct: p.choice === r.answer,
      pick: { choice: p.choice, ms: p.ms },
      run: toView(plate, hash, null),
      tip: null,
    };
  };
  // A retry of the last round whose first request stored the pick but died before
  // the finish: finish now (finishRun is idempotent through `doneAt`).
  const finishIfDue = async (r0: PickResult): Promise<PickResult> => {
    if (round !== plate.rounds.length - 1 || hash.doneAt !== undefined) return r0;
    const done = await finishRun(plate, userId, username, nowMs);
    return { ...r0, run: done.run };
  };
  const dup = answered();
  if (dup !== null) return finishIfDue(dup);

  const picks = readPicks(hash);
  if (round !== picks.length) {
    throw new RunError(
      409,
      `Round ${round} is out of order; next is ${picks.length}`
    );
  }

  // No start recorded (a client that skipped /api/run/start): start now, so
  // round 1 gets only the slack.
  if (hash.startedAt === undefined) {
    await redis.hSetNX(key, 'startedAt', String(nowMs));
  }
  const startedAt = Number(hash.startedAt ?? nowMs);
  const prev = round === 0 ? null : (picks[round - 1] ?? null);
  const prevAt = prev === null ? startedAt : prev.pickedAt;
  const pickedAt = pickTime(req.sentAt, prevAt, nowMs);
  const allowance =
    FLOOR_ALLOWANCE_MS + (prev?.tipped === true ? TIP_ALLOWANCE_MS : 0);
  const ms = clampRoundMs(req.ms, pickedAt - prevAt, allowance);
  const stored = `${choice},${ms},${nowMs},${pickedAt}`;

  const won = await redis.hSetNX(key, pickField(round), `${stored},0`);
  await touch(plate, userId);
  hash = await redis.hGetAll(key);
  if (won === 0) {
    const lost = answered();
    if (lost !== null) return finishIfDue(lost);
  }

  const correct = choice === r.answer;
  const kind = tipKindFor(r);
  const tip = !correct && (await claimTip(userId, kind, nowMs)) ? kind : null;
  // Only the winning write gets here; the next round's floor allows for the
  // time spent reading the tip.
  if (tip !== null)
    await redis.hSet(key, { [pickField(round)]: `${stored},1` });

  // Only the write that won counts toward the stats (PLAN §2.5), and only
  // while the plate is open: old plates are practice (§9.35).
  if (nowMs < plateClosesAt(plate.date)) {
    await countPick(plate, r.slot, userId, { choice, ms });
  }

  if (round === plate.rounds.length - 1) {
    const done = await finishRun(plate, userId, username, nowMs);
    return {
      duplicate: false,
      round,
      correct,
      pick: { choice, ms },
      run: done.run,
      tip,
    };
  }
  return {
    duplicate: false,
    round,
    correct,
    pick: { choice, ms },
    run: toView(plate, hash, null),
    tip,
  };
};

/**
 * The leaderboard's fallback disc (PLAN §2.6): the colour of the player's
 * best-matched round, read as the finale's if they got it, else the last
 * round they lit, else the plate's featured colour.
 */
export const discHex = (plate: Plate, picks: readonly StoredPick[]): string => {
  for (let i = picks.length - 1; i >= 0; i--) {
    const r = plate.rounds[i];
    if (r !== undefined && picks[i]?.choice === r.answer) {
      return r.choices[r.answer]?.hex ?? plate.featured;
    }
  }
  return plate.featured;
};

/**
 * Caches the Reddit avatar on `user:{id}.avatar` (PLAN §2.6). Soft-fails: a
 * board row without one gets the disc.
 */
const cacheAvatar = async (userId: string, username: string): Promise<void> => {
  try {
    const url = await reddit.getSnoovatarUrl(username);
    if (url === undefined || url === '') {
      await redis.hDel(keys.user(userId), ['avatar']);
    } else {
      await redis.hSet(keys.user(userId), { avatar: url });
    }
  } catch (error) {
    console.warn(`No avatar for ${username}:`, error);
  }
};

export type FinishResult = { run: RunView; streak: StreakView };

/**
 * Closes a run once all rounds are picked. Idempotent: `doneAt` is written
 * with `hSetNX`, and only the call that writes it updates the board, the
 * distribution and the streak. Late finishes (after the plate closed) are
 * stored but count for neither (PLAN §2.6 streak rule).
 */
export const finishRun = async (
  plate: Plate,
  userId: string,
  username: string,
  nowMs: number
): Promise<FinishResult> => {
  const key = keys.run(plate.number, userId);
  const before = await redis.hGetAll(key);
  if (readPicks(before).length < plate.rounds.length) {
    throw new RunError(409, 'Run is not complete');
  }
  const won = (await redis.hSetNX(key, 'doneAt', String(nowMs))) === 1;
  const hash = await redis.hGetAll(key);
  const view = toView(plate, hash, null);

  if (won) {
    await redis.hSet(key, {
      lit: String(view.lit),
      score: String(view.score),
      ms: String(view.ms),
    });
    await touch(plate, userId);
    await redis.hSet(keys.user(userId), {
      name: username,
      disc: discHex(plate, view.picks),
    });
    await cacheAvatar(userId, username);
    if (view.onTime) {
      const choices = view.picks.map((p) => p.choice);
      const finale = finaleCorrect(plate, choices);
      await addToBoard(plate, userId, { ...view, finaleCorrect: finale });
      const streak = await recordStreakDay(userId, plate.date);
      await redis.hSet(keys.user(userId), {
        streak: String(streak.current),
        streakDate: plate.date,
      });
      await redis.hIncrBy(keys.user(userId), 'plays', 1);
      if (finale) await recordBossWin(plate, userId);
      await refreshFlair(plate, userId, username);
    }
  }

  const [standing, streak] = await Promise.all([
    view.onTime ? getStanding(plate.number, userId) : Promise.resolve(null),
    getStreak(userId, plateDateAt(nowMs)),
  ]);
  return { run: { ...view, standing }, streak };
};

const DAY_MS = 86_400_000;

/** The run as stored, with its standing once finished on time. */
const runNow = async (plate: Plate, userId: string): Promise<RunView> =>
  (await getRun(plate, userId)) ?? toView(plate, await readHash(plate, userId), null);

/**
 * A run played logged out on this plate, sent after login (M12). Replayed
 * through `startRun` and `recordPick` at the times the picks were made, so
 * the clamps, tips, stats, streak and the on-time rule all apply as if it
 * had been played logged in. Refused (400) unless the times are in order,
 * within this plate's day and not in the future, and only while the plate
 * is open, so it can't fill in a missed day. If this account already has a
 * run here, that run stands (`kept`). Marked `migrated` on the run.
 */
export const migrateRun = async (
  plate: Plate,
  userId: string,
  username: string,
  nowMs: number,
  req: { startedAt: number; picks: { round: number; choice: number; ms: number; sentAt: number }[] }
): Promise<{ status: 'migrated' | 'kept'; run: RunView }> => {
  const closes = plateClosesAt(plate.date);
  if (nowMs >= closes) throw new RunError(409, 'This plate has closed');
  const existing = await readHash(plate, userId);
  if (Object.keys(existing).length > 0) {
    return { status: 'kept', run: await runNow(plate, userId) };
  }
  const opens = closes - DAY_MS;
  const { startedAt, picks } = req;
  const bad = (why: string): never => {
    throw new RunError(400, `Run not migrated: ${why}`);
  };
  if (!Number.isFinite(startedAt) || startedAt < opens || startedAt > nowMs) bad('start time');
  if (picks.length > plate.rounds.length) bad('too many picks');
  let prev = startedAt;
  picks.forEach((p, i) => {
    if (p.round !== i) bad('rounds out of order');
    if (!Number.isFinite(p.sentAt) || p.sentAt < prev || p.sentAt > nowMs) bad('pick times');
    prev = p.sentAt;
  });

  await startRun(plate, userId, startedAt);
  for (const p of picks) {
    await recordPick(plate, userId, username, p.sentAt, {
      round: p.round,
      choice: p.choice,
      ms: p.ms,
      sentAt: p.sentAt,
    });
  }
  await redis.hSet(keys.run(plate.number, userId), { migrated: '1' });
  return { status: 'migrated', run: await runNow(plate, userId) };
};
