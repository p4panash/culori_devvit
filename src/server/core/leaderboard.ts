/**
 * Per-plate leaderboard (PLAN §2.6, §3.4). One sorted-set score orders runs
 * by score, then by time: score × 10⁶ + (999,999 − min(ms, 999,999)).
 */
import { redis } from '@devvit/web/server';
import type { Standing } from '../../shared/api';
import { keys } from './keys';

const MS_CAP = 999_999;

/** Fastest-line runs need at least this many lit (PLAN §2.6). */
export const FASTEST_MIN_LIT = 10;

export const boardScore = (score: number, ms: number): number =>
  score * 1_000_000 + (MS_CAP - Math.min(Math.max(0, Math.round(ms)), MS_CAP));

export const addToBoard = async (
  n: number,
  userId: string,
  run: { score: number; ms: number; lit: number }
): Promise<void> => {
  await redis.zAdd(keys.board(n), {
    member: userId,
    score: boardScore(run.score, run.ms),
  });
  if (run.lit >= FASTEST_MIN_LIT) {
    await redis.zAdd(keys.fastest(n), { member: userId, score: run.ms });
  }
  await redis.hIncrBy(keys.dist(n), String(run.lit), 1);
};

/** 1-based rank from the top, or null if the user isn't on the board. */
export const getStanding = async (
  n: number,
  userId: string
): Promise<Standing | null> => {
  const [rank, of] = await Promise.all([
    redis.zRank(keys.board(n), userId),
    redis.zCard(keys.board(n)),
  ]);
  return rank === undefined ? null : { rank: of - rank, of };
};

/** The top `count` user ids, best first. */
export const topOfBoard = async (
  n: number,
  count: number
): Promise<{ userId: string; score: number; ms: number }[]> => {
  const rows = await redis.zRange(keys.board(n), 0, count - 1, {
    by: 'rank',
    reverse: true,
  });
  return rows.map((r) => ({
    userId: r.member,
    score: Math.floor(r.score / 1_000_000),
    ms: MS_CAP - (r.score % 1_000_000),
  }));
};
