/**
 * Boss trophies (PLAN §2.6): a correct Sunday finale, on time, earns that
 * week's trophy. One field per week in `trophies:{userId}`, written with
 * `hSetNX`, so it is awarded once whatever calls it.
 */
import { redis } from '@devvit/web/server';
import type { Trophy, TrophySlot } from '../../shared/api';
import { EPOCH, SHAPE_CALENDAR } from '../../shared/config';
import { addDays, plateClosesAt } from '../../shared/engine/calendar';
import type { Plate, Shape } from '../../shared/types';
import { keys } from './keys';

const SUNDAY = 6;

const isShape = (s: string): s is Shape =>
  SHAPE_CALENDAR.some((x) => x === s);

const parse = (week: number, raw: string | undefined): Trophy | null => {
  if (raw === undefined) return null;
  const [shape, hex, date] = raw.split(',');
  if (shape === undefined || hex === undefined || date === undefined) return null;
  return isShape(shape) ? { week, shape, hex, date } : null;
};

/** Whether this plate is a boss plate: the week's Sunday. */
export const isBossPlate = (plate: Plate): boolean => plate.weekday === SUNDAY;

export const finaleCorrect = (
  plate: Plate,
  choices: readonly number[]
): boolean => {
  const last = plate.rounds.length - 1;
  const r = plate.rounds[last];
  return r !== undefined && choices[last] === r.answer;
};

/** Awards the week's trophy. Returns true only for the call that wrote it. */
export const awardTrophy = async (
  plate: Plate,
  userId: string
): Promise<boolean> => {
  const won = await redis.hSetNX(
    keys.trophies(userId),
    String(plate.week),
    `${plate.shape},${plate.featured},${plate.date}`
  );
  if (won === 1) await redis.hIncrBy(keys.user(userId), 'trophies', 1);
  return won === 1;
};

/** The trophy this plate earned the player, if it's a boss plate they won. */
export const trophyFor = async (
  plate: Plate,
  userId: string
): Promise<Trophy | null> => {
  if (!isBossPlate(plate)) return null;
  const t = parse(
    plate.week,
    await redis.hGet(keys.trophies(userId), String(plate.week))
  );
  return t !== null && t.date === plate.date ? t : null;
};

/**
 * The shelf: one slot per calendar week in order. Earned slots carry the
 * trophy; a week whose Sunday has closed without one is missed; the live
 * week is open; later weeks are upcoming.
 */
export const shelf = async (
  userId: string | null,
  nowMs: number
): Promise<TrophySlot[]> => {
  const earned =
    userId === null ? {} : await redis.hGetAll(keys.trophies(userId));
  return SHAPE_CALENDAR.map((shape, week) => {
    const monday = addDays(EPOCH, week * 7);
    const sunday = addDays(monday, 6);
    const trophy = parse(week, earned[String(week)]);
    const state: TrophySlot['state'] =
      trophy !== null
        ? 'earned'
        : nowMs >= plateClosesAt(sunday)
          ? 'missed'
          : nowMs >= plateClosesAt(addDays(monday, -1))
            ? 'open'
            : 'upcoming';
    return { week, shape, monday, sunday, state, trophy };
  });
};
