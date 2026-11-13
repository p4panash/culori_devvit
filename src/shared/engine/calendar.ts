/**
 * Dates, plate numbers and the weekly shape calendar. All dates are UTC
 * `YYYY-MM-DD` strings; the plate's identity is its date, not the player's clock.
 */
import {
  BUILT_SHAPES,
  EPOCH,
  GENERATOR_VERSION,
  ROLLOVER_HOUR_UTC,
  SHAPE_CALENDAR,
} from '../config';
import type { Shape, Weekday } from '../types';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Days since 1970-01-01 for a `YYYY-MM-DD` UTC date. Throws on bad input. */
export const dayNumber = (date: string): number => {
  const m = DATE_RE.exec(date);
  if (m === null) throw new Error(`Not a YYYY-MM-DD date: ${date}`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const back = new Date(ms).toISOString().slice(0, 10);
  if (back !== date) throw new Error(`Not a real date: ${date}`);
  return ms / DAY_MS;
};

export const dateFromDayNumber = (n: number): string =>
  new Date(n * DAY_MS).toISOString().slice(0, 10);

export const addDays = (date: string, days: number): string =>
  dateFromDayNumber(dayNumber(date) + days);

const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

/** Plate №, 0-based week since the epoch, and Monday-based weekday. */
export const dateInfo = (
  date: string
): { number: number; week: number; weekday: Weekday } => {
  const offset = dayNumber(date) - dayNumber(EPOCH);
  // 1970-01-01 was a Thursday, weekday 3 when Monday is 0.
  const weekday = WEEKDAYS[(((dayNumber(date) + 3) % 7) + 7) % 7] ?? 0;
  return { number: offset + 1, week: Math.floor(offset / 7), weekday };
};

export const plateSeed = (date: string, attempt: number): string =>
  `plate:v${GENERATOR_VERSION}:${date}:${attempt}`;

/**
 * The calendar with every unbuilt shape replaced by built ones in turn, for
 * previews and tests until M8 builds the rest. Never used for real plates.
 */
export const withBuiltShapes = (calendar: readonly Shape[]): Shape[] =>
  calendar.map((s, i) =>
    BUILT_SHAPES.includes(s) ? s : (BUILT_SHAPES[i % BUILT_SHAPES.length] ?? s)
  );

/** This week's shape and the shapes taught in earlier weeks. */
export const weekShapes = (
  week: number,
  calendar: readonly Shape[]
): { shape: Shape; earlier: Shape[] } => {
  if (week >= calendar.length) {
    throw new Error(
      `Week ${week + 1} is past the shape calendar (remix weeks are not built)`
    );
  }
  const w = Math.max(0, week);
  const shape = calendar[w];
  if (shape === undefined) throw new Error('Empty shape calendar');
  const earlier = [...new Set(calendar.slice(0, w))].filter((s) => s !== shape);
  return { shape, earlier };
};

const HOUR_MS = 3_600_000;

/**
 * The date of the plate that is live at `nowMs`: plates roll over at
 * `ROLLOVER_HOUR_UTC`, so before that hour it is still yesterday's.
 */
export const plateDateAt = (nowMs: number): string =>
  new Date(nowMs - ROLLOVER_HOUR_UTC * HOUR_MS).toISOString().slice(0, 10);

/** When a plate's day ends: the next plate's rollover, as epoch ms. */
export const plateClosesAt = (date: string): number =>
  (dayNumber(date) + 1) * DAY_MS + ROLLOVER_HOUR_UTC * HOUR_MS;

/**
 * Why `generatePlate(date)` cannot build this date yet, or null if it can:
 * the week is past the calendar, or its shape (or a review shape) has no
 * generator. The queue stops at the first such date (PLAN §9.2).
 */
export const unbuildableReason = (
  date: string,
  calendar: readonly Shape[] = SHAPE_CALENDAR
): string | null => {
  const { week } = dateInfo(date);
  if (week >= calendar.length) return `week ${week + 1} is past the calendar`;
  const { shape, earlier } = weekShapes(week, calendar);
  const missing = [shape, ...earlier].filter((s) => !BUILT_SHAPES.includes(s));
  return missing.length === 0 ? null : `no generator for ${missing.join(', ')}`;
};

/** The Monday of a plate date's Monday–Sunday week (PLAN §9.12). */
export const mondayOf = (date: string): string =>
  addDays(date, -dateInfo(date).weekday);
