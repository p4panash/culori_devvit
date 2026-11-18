/**
 * Dates, plate numbers and the weekly shape calendar. All dates are UTC
 * `YYYY-MM-DD` strings; the plate's identity is its date, not the player's clock.
 */
import {
  BUILT_SHAPES,
  EPOCH,
  GENERATOR_VERSION,
  ROLLOVER_HOUR_UTC,
  SHAPE_ROTATION,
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
 * The shape of the day (PLAN §9.58): `SHAPE_ROTATION` in turn from the
 * epoch, Plate № 1 first. Rehearsal dates before the epoch count back.
 */
export const dayShape = (date: string): Shape => {
  const n = SHAPE_ROTATION.length;
  const offset = dayNumber(date) - dayNumber(EPOCH);
  const shape = SHAPE_ROTATION[((offset % n) + n) % n];
  if (shape === undefined) throw new Error('Empty shape rotation');
  return shape;
};

/** The built shapes other than the day's, mixed into its middle rounds. */
export const otherShapes = (shape: Shape): Shape[] => SHAPE_ROTATION.filter((s) => s !== shape);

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
 * Why `generatePlate(date)` cannot build this date, or null if it can: a
 * shape in the rotation has no generator. With every day drawing on the
 * same built shapes (PLAN §9.58) this is null for every date; it stays so
 * a shape added to the rotation before its generator is caught.
 */
export const unbuildableReason = (_date: string): string | null => {
  const missing = SHAPE_ROTATION.filter((s) => !BUILT_SHAPES.includes(s));
  return missing.length === 0 ? null : `no generator for ${missing.join(', ')}`;
};

/** The Monday of a plate date's Monday–Sunday week (PLAN §9.12). */
export const mondayOf = (date: string): string =>
  addDays(date, -dateInfo(date).weekday);
