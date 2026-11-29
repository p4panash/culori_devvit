/**
 * Leaderboards (PLAN §2.6, §3.4, §9.12). Three boards, all written once per
 * run from the `doneAt` winner block in `finishRun`, so a run counts once:
 *
 * - `lb:{n}`, the plate's board: score × 10⁶ + (999,999 − min(ms, 999,999)),
 *   so order is score, then time. `fast:{n}` and `dist:{n}` beside it.
 * - `lbw:{monday}`, the week's: summed on-time score, plates in a side hash.
 * - `lba`, all time: the same since Plate № 1.
 *
 * Hidden players ("Hide me", `user.lbHidden`) stay on every board but
 * reads skip them and they don't take a place: the player behind a hidden
 * first is shown first (PLAN §9.29). A moderator
 * removal takes the run off all three boards (`removeRun`).
 */
import { redis } from '@devvit/web/server';
import type {
  BoardFlair,
  BoardPlayer,
  BoardResponse,
  BoardRow,
  BoardTab,
  Standing,
} from '../../shared/api';
import { addDays, mondayOf } from '../../shared/engine/calendar';
import { isHex } from '../../shared/color/hex';
import { FLAIR_DEFAULT_BG, flairFg, flairText, tierOf } from '../../shared/flair';
import type { Plate } from '../../shared/types';
import { keys } from './keys';

const MS_CAP = 999_999;

/** Fastest-line runs need at least this many lit (PLAN §2.6). */
export const FASTEST_MIN_LIT = 10;

/** Rows shown per board (PLAN §2.6). */
export const BOARD_ROWS = 10;

/** Read this many from the top so hidden players can be skipped. */
const BOARD_SCAN = 40;

export const boardScore = (score: number, ms: number): number =>
  score * 1_000_000 + (MS_CAP - Math.min(Math.max(0, Math.round(ms)), MS_CAP));

const unpack = (packed: number): { score: number; ms: number } => ({
  score: Math.floor(packed / 1_000_000),
  ms: MS_CAP - (packed % 1_000_000),
});

export type FinishedRun = {
  score: number;
  ms: number;
  lit: number;
  finaleCorrect: boolean;
};

/** Called once per on-time run, from the `doneAt` winner block. */
export const addToBoard = async (
  plate: Plate,
  userId: string,
  run: FinishedRun
): Promise<void> => {
  const n = plate.number;
  const monday = mondayOf(plate.date);
  await redis.zAdd(keys.board(n), {
    member: userId,
    score: boardScore(run.score, run.ms),
  });
  if (run.lit >= FASTEST_MIN_LIT) {
    await redis.zAdd(keys.fastest(n), { member: userId, score: run.ms });
  }
  await redis.hIncrBy(keys.dist(n), String(run.lit), 1);
  await redis.hIncrBy(keys.finale(n), 'n', 1);
  if (run.finaleCorrect) await redis.hIncrBy(keys.finale(n), 'c', 1);
  await redis.zIncrBy(keys.weekBoard(monday), userId, run.score);
  await redis.hIncrBy(keys.weekPlays(monday), userId, 1);
  await redis.zIncrBy(keys.allBoard, userId, run.score);
  await redis.hIncrBy(keys.allPlays, userId, 1);
};

/**
 * 1-based rank among the players others can see, or null if the user isn't
 * on the board. Hidden players ahead don't count, so whoever is behind a
 * hidden first is first (PLAN §9.29). Hidden players are looked for in the
 * top `BOARD_SCAN`; one further down is rare and still counted.
 */
const rankIn = async (key: string, userId: string): Promise<Standing | null> => {
  const [rank, of, top] = await Promise.all([
    redis.zRank(key, userId),
    redis.zCard(key),
    redis.zRange(key, 0, BOARD_SCAN - 1, { by: 'rank', reverse: true }),
  ]);
  if (rank === undefined) return null;
  const users = await Promise.all(top.map((r) => readUser(r.member)));
  const place = of - rank;
  let ahead = 0;
  let hidden = 0;
  top.forEach((r, i) => {
    if (r.member === userId || !isHidden(users[i] ?? {})) return;
    hidden += 1;
    if (i + 1 < place) ahead += 1;
  });
  return { rank: place - ahead, of: of - hidden };
};

export const getStanding = (
  n: number,
  userId: string
): Promise<Standing | null> => rankIn(keys.board(n), userId);

export const playedCount = (n: number): Promise<number> =>
  redis.zCard(keys.board(n));

/** The top `count` of a plate's board, best first, hidden included. */
export const topOfBoard = async (
  n: number,
  count: number
): Promise<{ userId: string; score: number; ms: number }[]> => {
  const rows = await redis.zRange(keys.board(n), 0, count - 1, {
    by: 'rank',
    reverse: true,
  });
  return rows.map((r) => ({ userId: r.member, ...unpack(r.score) }));
};

// ---------------------------------------------------------------- players

type UserHash = Record<string, string>;

const readUser = (userId: string): Promise<UserHash> =>
  redis.hGetAll(keys.user(userId));

/**
 * The streak stored at the last on-time finish counts while its date is the
 * live plate or the day before (the rule of `currentStreak`, PLAN §9.12).
 */
export const shownStreak = (u: UserHash, liveDate: string): number => {
  const date = u.streakDate;
  if (date === undefined || date < addDays(liveDate, -1)) return 0;
  return Number(u.streak ?? 0);
};

const DEFAULT_DISC = '#9AA0A6';

/** Avatar and fallback disc, shared by the boards and the name sheet. */
export const looks = (u: UserHash): { avatar: string | null; disc: string } => ({
  avatar: u.avatar === undefined || u.avatar === '' ? null : u.avatar,
  disc: u.disc ?? DEFAULT_DISC,
});

/** The flair a player wears (`flair` on), as `flair.ts` sets it on Reddit. */
const wornFlair = (u: UserHash): BoardFlair | null => {
  if (u.flair !== 'on') return null;
  const text = flairText(tierOf(Number(u.bestStreak ?? 0)), Number(u.bosses ?? 0));
  if (text === null) return null;
  const bg = u.flairBg !== undefined && isHex(u.flairBg) ? u.flairBg : FLAIR_DEFAULT_BG;
  return { text, bg, fg: flairFg(bg) };
};

const toPlayer = (
  userId: string,
  u: UserHash,
  liveDate: string
): BoardPlayer => ({
  name: u.name ?? userId,
  ...looks(u),
  streak: shownStreak(u, liveDate),
  flair: wornFlair(u),
});

const isHidden = (u: UserHash): boolean => u.lbHidden === '1';

export const setHidden = async (
  userId: string,
  hidden: boolean
): Promise<boolean> => {
  if (hidden) await redis.hSet(keys.user(userId), { lbHidden: '1' });
  else await redis.hDel(keys.user(userId), ['lbHidden']);
  return hidden;
};

// ---------------------------------------------------------------- reads

const boardKey = (tab: BoardTab, plate: Plate): string =>
  tab === 'today'
    ? keys.board(plate.number)
    : tab === 'week'
      ? keys.weekBoard(mondayOf(plate.date))
      : tab === 'namers'
        ? keys.namers
        : keys.allBoard;

const playsKey = (tab: BoardTab, plate: Plate): string | null =>
  tab === 'week'
    ? keys.weekPlays(mondayOf(plate.date))
    : tab === 'all'
      ? keys.allPlays
      : null;

/** Namers board score: crowns × 10⁶ + duel wins (`CROWN_WEIGHT` in names.ts). */
const NAMER_WEIGHT = 1_000_000;

/**
 * A row's numbers. Namers (M8b): crowns in `points`, duel wins in `plays`.
 */
const cells = (
  tab: BoardTab,
  raw: number,
  plays: string | undefined
): { points: number; ms: number; plays: number } => {
  if (tab === 'today') {
    const { score, ms } = unpack(raw);
    return { points: score, ms, plays: 1 };
  }
  if (tab === 'namers') {
    const n = Math.round(raw);
    return { points: Math.floor(n / NAMER_WEIGHT), ms: 0, plays: n % NAMER_WEIGHT };
  }
  return { points: Math.round(raw), ms: 0, plays: Number(plays ?? 1) };
};

/** Plates of `plate`'s week posted by `liveDate` (1–7). */
const platesInWeek = (plate: Plate, liveDate: string): number => {
  const monday = mondayOf(plate.date);
  if (mondayOf(liveDate) !== monday) return liveDate > monday ? 7 : 0;
  return Math.min(7, Math.round((Date.parse(liveDate) - Date.parse(monday)) / 86_400_000) + 1);
};

export const readBoard = async (
  plate: Plate,
  tab: BoardTab,
  userId: string | null,
  liveDate: string
): Promise<BoardResponse> => {
  const key = boardKey(tab, plate);
  const pKey = playsKey(tab, plate);
  const [top, of] = await Promise.all([
    redis.zRange(key, 0, BOARD_SCAN - 1, { by: 'rank', reverse: true }),
    redis.zCard(key),
  ]);
  const users = await Promise.all(top.map((r) => readUser(r.member)));
  const plays = pKey === null ? [] : await Promise.all(
    top.map((r) => redis.hGet(pKey, r.member))
  );

  const rows: BoardRow[] = [];
  let hiddenCount = 0;
  top.forEach((r, i) => {
    const u = users[i] ?? {};
    if (isHidden(u)) {
      // A hidden viewer still counts themselves ("1st of 3 · hidden").
      if (r.member !== userId) hiddenCount += 1;
      return;
    }
    if (rows.length >= BOARD_ROWS) return;
    rows.push({
      ...toPlayer(r.member, u, liveDate),
      rank: rows.length + 1,
      ...cells(tab, r.score, plays[i]),
    });
  });

  let fastest: BoardResponse['fastest'] = null;
  let finale: BoardResponse['finale'] = null;
  if (tab === 'today') {
    const fast = await redis.zRange(keys.fastest(plate.number), 0, BOARD_SCAN - 1, {
      by: 'rank',
    });
    for (const f of fast) {
      const u = await readUser(f.member);
      if (isHidden(u)) continue;
      fastest = { name: u.name ?? f.member, ms: f.score };
      break;
    }
    const fin = await redis.hGetAll(keys.finale(plate.number));
    finale = { n: Number(fin.n ?? 0), correct: Number(fin.c ?? 0) };
  }

  let you: BoardResponse['you'] = null;
  if (userId !== null) {
    const [u, standing, raw, myPlays] = await Promise.all([
      readUser(userId),
      rankIn(key, userId),
      redis.zScore(key, userId),
      pKey === null ? Promise.resolve(undefined) : redis.hGet(pKey, userId),
    ]);
    you = {
      ...toPlayer(userId, u, liveDate),
      rank: standing?.rank ?? null,
      ...(raw === undefined
        ? { points: 0, ms: 0, plays: 0 }
        : cells(tab, raw, myPlays ?? undefined)),
      hidden: isHidden(u),
      best: Number(u.bestStreak ?? 0),
    };
  }

  return {
    type: 'board',
    tab,
    plate: plate.number,
    monday: mondayOf(plate.date),
    weekPlates: platesInWeek(plate, liveDate),
    of: of - hiddenCount,
    rows,
    fastest,
    finale,
    you,
  };
};

// ---------------------------------------------------------------- moderation

export type RemoveResult = 'removed' | 'already' | 'not-on-board';

/**
 * "Remove from leaderboard" (PLAN §2.6, §3.7, §9.12): takes one player's run
 * on this plate off the plate board and the fastest line, and subtracts it
 * from the week and all-time sums. Marked in `lb:{n}:hidden`, so a second
 * removal is a no-op. The run itself, the streak and `dist` are kept.
 */
export const removeRun = async (
  plate: Plate,
  userId: string
): Promise<RemoveResult> => {
  const n = plate.number;
  const raw = await redis.zScore(keys.board(n), userId);
  if (raw === undefined) {
    return (await redis.hGet(keys.hidden(n), userId)) === undefined
      ? 'not-on-board'
      : 'already';
  }
  const won = await redis.hSetNX(keys.hidden(n), userId, 'removed');
  if (won === 0) return 'already';
  await takeOffBoards(plate, userId, raw);
  return 'removed';
};

/**
 * Takes a run off the plate board and the fastest line and subtracts it from
 * the week and all-time sums. Returns false if it wasn't on the plate board.
 */
export const takeOffBoards = async (
  plate: Plate,
  userId: string,
  packed?: number
): Promise<boolean> => {
  const n = plate.number;
  const raw = packed ?? (await redis.zScore(keys.board(n), userId));
  if (raw === undefined) return false;
  const { score } = unpack(raw);
  const monday = mondayOf(plate.date);
  await redis.zRem(keys.board(n), [userId]);
  await redis.zRem(keys.fastest(n), [userId]);
  const subtract = async (board: string, plays: string) => {
    const left = await redis.zIncrBy(board, userId, -score);
    const count = await redis.hIncrBy(plays, userId, -1);
    if (count <= 0) {
      await redis.zRem(board, [userId]);
      await redis.hDel(plays, [userId]);
    } else if (left < 0) {
      await redis.zAdd(board, { member: userId, score: 0 });
    }
  };
  await subtract(keys.weekBoard(monday), keys.weekPlays(monday));
  await subtract(keys.allBoard, keys.allPlays);
  return true;
};
