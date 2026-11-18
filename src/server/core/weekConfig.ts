/**
 * Each week's palette and pool (PLAN §9.14, §9.57). The weekly lock writes a
 * week's config before generating its plates; every other path that builds
 * a plate (the rollover, test weeks, the week view, regenerate, reroll)
 * reads it, so a plate built late still gets the week's palette.
 *
 * A week with no config (every week before M9, and a week whose lock never
 * ran) uses the last locked palette and pool 0, which for weeks before M9 is
 * exactly what the old queue built.
 */
import { redis } from '@devvit/web/server';
import { DEFAULT_PALETTE, PALETTES } from '../../shared/config';
import { addDays, mondayOf } from '../../shared/engine/calendar';
import type { PlateOptions } from '../../shared/engine/plate';
import { keys } from './keys';
import { readPool } from './pool';

/**
 * `vote`: the vote's winner. `kept`: nobody voted, or no vote ran, so the
 * previous palette stayed. `test`: a moderator's test week in
 * r/Culori_dev, which the lock overwrites.
 */
export type WeekSource = 'vote' | 'kept' | 'test';

export type WeekConfig = {
  monday: string;
  palette: string;
  poolVersion: number;
  source: WeekSource;
  /** When it was written, ms. */
  at: number;
  /** The lock's progress: the next date and attempt, null once done. */
  cursor: { date: string; attempt: number; fallback: boolean } | null;
  /** Dates the lock left alone because they were posted or played. */
  kept: string[];
  /** Dates built with the default palette because the week's failed. */
  fallback: string[];
};

const SOURCES: readonly string[] = ['vote', 'kept', 'test'];

const isSource = (v: unknown): v is WeekSource => typeof v === 'string' && SOURCES.includes(v);

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

const parseCursor = (v: unknown): WeekConfig['cursor'] => {
  if (typeof v !== 'object' || v === null) return null;
  const date: unknown = Reflect.get(v, 'date');
  const attempt: unknown = Reflect.get(v, 'attempt');
  const fallback: unknown = Reflect.get(v, 'fallback');
  return typeof date === 'string' && typeof attempt === 'number'
    ? { date, attempt, fallback: fallback === true }
    : null;
};

export const parseWeekConfig = (json: string | undefined): WeekConfig | null => {
  if (json === undefined || json === '') return null;
  const v: unknown = JSON.parse(json);
  if (typeof v !== 'object' || v === null) return null;
  const monday: unknown = Reflect.get(v, 'monday');
  const palette: unknown = Reflect.get(v, 'palette');
  const poolVersion: unknown = Reflect.get(v, 'poolVersion');
  const source: unknown = Reflect.get(v, 'source');
  const at: unknown = Reflect.get(v, 'at');
  if (typeof monday !== 'string' || typeof palette !== 'string' || typeof poolVersion !== 'number') return null;
  if (!isSource(source)) return null;
  return {
    monday,
    palette,
    poolVersion,
    source,
    at: typeof at === 'number' ? at : 0,
    cursor: parseCursor(Reflect.get(v, 'cursor')),
    kept: strings(Reflect.get(v, 'kept')),
    fallback: strings(Reflect.get(v, 'fallback')),
  };
};

export const getWeekConfig = async (monday: string): Promise<WeekConfig | null> =>
  parseWeekConfig(await redis.get(keys.week(monday)));

export const setWeekConfig = async (config: WeekConfig): Promise<void> => {
  await redis.set(keys.week(config.monday), JSON.stringify(config));
};

/** How far back to look for the last locked palette. */
const LOOKBACK_WEEKS = 8;

/**
 * The palette of the last week before `monday` with a config that isn't a
 * test, or the default: what an unlocked week falls back to (PLAN §3.5,
 * watchdog: "the last locked palette").
 */
export const lastLockedPalette = async (monday: string): Promise<string> => {
  for (let k = 1; k <= LOOKBACK_WEEKS; k++) {
    const c = await getWeekConfig(addDays(monday, -7 * k));
    if (c !== null && c.source !== 'test' && PALETTES[c.palette] !== undefined) return c.palette;
  }
  return DEFAULT_PALETTE;
};

/** The palette and pool a week's plates are built with. */
export type WeekInputs = { palette: string; poolVersion: number };

export const weekInputs = async (date: string): Promise<WeekInputs> => {
  const monday = mondayOf(date);
  const c = await getWeekConfig(monday);
  if (c !== null && PALETTES[c.palette] !== undefined) return { palette: c.palette, poolVersion: c.poolVersion };
  return { palette: await lastLockedPalette(monday), poolVersion: 0 };
};

/** `generatePlate` options for these inputs. */
export const optionsFor = async (inputs: WeekInputs): Promise<PlateOptions> => ({
  palette: inputs.palette,
  pool: await readPool(inputs.poolVersion),
});

/** The inputs a stored plate was built with (pool 0 before M9). */
export const inputsOf = (plate: { palette: string; poolVersion?: number }): WeekInputs => ({
  palette: plate.palette,
  poolVersion: plate.poolVersion ?? 0,
});
