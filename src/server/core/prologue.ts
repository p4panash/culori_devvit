/**
 * Who gets the prologue (PLAN §2.4, §9.11, §9.55): on a Friday, Saturday or
 * Sunday plate, a player who has never started a run (`joined`) and has
 * never been shown it (`onboarded`). Shown at most once per account: the
 * client marks it as it starts, with `hSetNX`.
 */
import { redis } from '@devvit/web/server';
import { prologueDay } from '../../shared/engine/prologue';
import type { Plate } from '../../shared/types';
import { keys } from './keys';

export const needsPrologue = async (plate: Plate, userId: string): Promise<boolean> => {
  if (!prologueDay(plate.weekday)) return false;
  const [joined, onboarded] = await Promise.all([
    redis.hGet(keys.user(userId), 'joined'),
    redis.hGet(keys.user(userId), 'onboarded'),
  ]);
  return joined === undefined && onboarded === undefined;
};

export const markPrologue = async (userId: string, nowMs: number): Promise<void> => {
  await redis.hSetNX(keys.user(userId), 'onboarded', String(nowMs));
};
