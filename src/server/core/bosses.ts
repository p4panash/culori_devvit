/**
 * Sunday bosses beaten (PLAN §9.59, replaces the trophies of §2.6). A right
 * Sunday finale, on time, adds the boss bonus to the score (in `scoreRun`)
 * and is recorded here once per plate, for the flair M10 will give. One
 * field per Sunday in `bosses:{userId}`, written with `hSetNX`, and a count
 * in `user:{id}.bosses`.
 */
import { redis } from '@devvit/web/server';
import { isBossDay } from '../../shared/engine/scoring';
import type { Plate } from '../../shared/types';
import { keys } from './keys';

export const finaleCorrect = (plate: Plate, choices: readonly number[]): boolean => {
  const last = plate.rounds.length - 1;
  const r = plate.rounds[last];
  return r !== undefined && choices[last] === r.answer;
};

/** Records a beaten boss. True only for the call that wrote it. */
export const recordBossWin = async (plate: Plate, userId: string): Promise<boolean> => {
  if (!isBossDay(plate)) return false;
  const won = await redis.hSetNX(keys.bosses(userId), plate.date, `${plate.shape},${plate.featured}`);
  if (won === 1) await redis.hIncrBy(keys.user(userId), 'bosses', 1);
  return won === 1;
};

/** Forgets a beaten boss on this plate ("Reset my run"). */
export const forgetBossWin = async (plate: Plate, userId: string): Promise<void> => {
  if ((await redis.hGet(keys.bosses(userId), plate.date)) === undefined) return;
  await redis.hDel(keys.bosses(userId), [plate.date]);
  await redis.hIncrBy(keys.user(userId), 'bosses', -1);
};

/** Sunday bosses this player has beaten. */
export const bossesBeaten = async (userId: string): Promise<number> =>
  Number((await redis.hGet(keys.user(userId), 'bosses')) ?? 0);
