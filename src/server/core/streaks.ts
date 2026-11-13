/**
 * Streaks (PLAN §2.6): one bit per plate date in a yearly bitfield, the
 * pattern of Reddit's streak guide. A bit is set only when a run finishes
 * before its plate closes. The current streak counts back from the live
 * plate; if the live plate isn't done yet, from the day before, so a streak
 * stays alive until the player misses a whole day.
 */
import { redis } from '@devvit/web/server';
import type { StreakView } from '../../shared/api';
import { addDays, dayNumber } from '../../shared/engine/calendar';
import { keys } from './keys';

/** How far back the current streak is counted. */
const MAX_SCAN_DAYS = 800;

export const dayOfYear = (date: string): { year: number; index: number } => {
  const year = Number(date.slice(0, 4));
  return { year, index: dayNumber(date) - dayNumber(`${year}-01-01`) };
};

/** Redis bit order: offset 0 is the most significant bit of byte 0. */
const bitAt = (buf: Buffer | undefined, index: number): boolean => {
  if (buf === undefined) return false;
  const byte = buf[index >> 3];
  return byte !== undefined && ((byte >> (7 - (index & 7))) & 1) === 1;
};

export const markDay = async (userId: string, date: string): Promise<void> => {
  const { year, index } = dayOfYear(date);
  await redis.bitfield(keys.streak(userId, year), 'set', 'u1', index, 1);
};

/** Clears a day's bit (a reset run on a test plate). */
export const unmarkDay = async (userId: string, date: string): Promise<void> => {
  const { year, index } = dayOfYear(date);
  await redis.bitfield(keys.streak(userId, year), 'set', 'u1', index, 0);
};

/** Reads bits through one buffer per year. */
const dayReader = (userId: string) => {
  const years = new Map<number, Buffer | undefined>();
  return async (date: string): Promise<boolean> => {
    const { year, index } = dayOfYear(date);
    if (!years.has(year)) {
      years.set(year, await redis.getBuffer(keys.streak(userId, year)));
    }
    return bitAt(years.get(year), index);
  };
};

export const currentStreak = async (
  userId: string,
  liveDate: string
): Promise<number> => {
  const played = dayReader(userId);
  let date = (await played(liveDate)) ? liveDate : addDays(liveDate, -1);
  let n = 0;
  while (n < MAX_SCAN_DAYS && (await played(date))) {
    n++;
    date = addDays(date, -1);
  }
  return n;
};

export const getStreak = async (
  userId: string,
  liveDate: string
): Promise<StreakView> => {
  const [current, best] = await Promise.all([
    currentStreak(userId, liveDate),
    redis.hGet(keys.user(userId), 'bestStreak'),
  ]);
  return { current, best: Math.max(current, Number(best ?? 0)) };
};

/** Marks the day, then raises `bestStreak` if the current streak passed it. */
export const recordStreakDay = async (
  userId: string,
  date: string
): Promise<StreakView> => {
  await markDay(userId, date);
  const view = await getStreak(userId, date);
  await redis.hSet(keys.user(userId), { bestStreak: String(view.best) });
  return view;
};
