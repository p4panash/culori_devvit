/**
 * The week view (PLAN §2.2, §9.17, §9.54): the seven finales of the post's
 * plate's week, Monday to Sunday. A day's real finale shows once that day
 * has closed, or once you've finished its run; any other day (today before
 * you play, and every day after) shows a demo finale with the same shape,
 * scaffold, chips and target, so the week never spoils a plate. Demos are
 * deterministic, so each is built once and kept in Redis.
 */
import { redis } from '@devvit/web/server';
import type { WeekDay, WeekResponse } from '../../shared/api';
import { DEFAULT_PALETTE, FINALE_SLOT } from '../../shared/config';
import { addDays, dateInfo, mondayOf } from '../../shared/engine/calendar';
import { demoFinale } from '../../shared/engine/week';
import type { HarmonyRound, Plate } from '../../shared/types';
import { keys } from './keys';
import { getPlateForDate } from './plates';
import { getRun } from './runs';

const DEMO_TTL_SECONDS = 21 * 86_400;

const isHarmonyRound = (v: unknown): v is HarmonyRound =>
  typeof v === 'object' && v !== null && Reflect.get(v, 'kind') === 'harmony';

/**
 * The demo finale for `date` in `palette`, from Redis or built and kept.
 * Dawn's keep the old key; other palettes' get their own (PLAN §9.57).
 */
export const cachedDemo = async (date: string, palette: string = DEFAULT_PALETTE): Promise<HarmonyRound | null> => {
  const key = palette === DEFAULT_PALETTE ? keys.demo(date) : `${keys.demo(date)}:${palette}`;
  const raw = await redis.get(key);
  if (raw !== undefined && raw !== '') {
    const parsed: unknown = JSON.parse(raw);
    if (isHarmonyRound(parsed)) return parsed;
  }
  const round = demoFinale(date, palette);
  if (round !== null) {
    await redis.set(key, JSON.stringify(round));
    await redis.expire(key, DEMO_TTL_SECONDS);
  }
  return round;
};

const finaleOf = (plate: Plate): HarmonyRound | null => {
  const r = plate.rounds[FINALE_SLOT - 1];
  return r?.kind === 'harmony' ? r : null;
};

/** May this player see `date`'s real finale yet? */
const shown = async (date: string, liveDate: string, userId: string | null): Promise<Plate | null> => {
  if (date > liveDate) return null;
  const plate = await getPlateForDate(date);
  if (plate === null) return null;
  if (date < liveDate) return plate;
  if (userId === null) return null;
  const run = await getRun(plate, userId);
  return run?.done === true ? plate : null;
};

export const readWeek = async (
  plate: Plate,
  userId: string | null,
  liveDate: string
): Promise<WeekResponse> => {
  const monday = mondayOf(plate.date);
  const days = await Promise.all(
    Array.from({ length: 7 }, async (_, i): Promise<WeekDay> => {
      const date = addDays(monday, i);
      const real = await shown(date, liveDate, userId);
      const round = real === null ? await cachedDemo(date, plate.palette) : finaleOf(real);
      return { date, weekday: dateInfo(date).weekday, today: date === liveDate, real: real !== null, round };
    })
  );
  return { type: 'week', monday, shape: plate.shape, days };
};
