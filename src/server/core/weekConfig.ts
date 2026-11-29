/**
 * Each week's colour themes and pool (PLAN §9.14, §9.57, §9.61). The weekly
 * lock writes a week's config before generating its plates; every other path
 * that builds a plate (the rollover, test weeks, regenerate, reroll) reads
 * it, so a plate built late still gets its day's theme.
 *
 * `choice` is what won the vote: a theme id, `random` or `mix`. `themes` is
 * that choice resolved into Monday to Thursday (Friday to Sunday are never
 * themed). A week with no config (every week before M9, and a week whose lock
 * never ran) has no themes and pool 0, which is what the old queue built.
 */
import { currentObserver } from './calibrate';
import { redis } from '@devvit/web/server';
import { THEMED_WEEKDAYS } from '../../shared/config';
import { createRng, pick, shuffle } from '../../shared/rng';
import { dateInfo, mondayOf } from '../../shared/engine/calendar';
import type { PlateOptions } from '../../shared/engine/plate';
import { THEMES, themeById } from '../../shared/themes';
import { MIX_ID, RANDOM_ID } from '../../shared/vote';
import { keys } from './keys';
import { readPool } from './pool';

/**
 * `vote`: the vote's winner. `kept`: nobody voted, or no vote ran, so the
 * week has no theme. `test`: a moderator's test week in r/Culori_dev, which
 * the lock overwrites.
 */
export type WeekSource = 'vote' | 'kept' | 'test';

export type WeekConfig = {
  monday: string;
  /** What won: a theme id, `random`, `mix`, or null for no theme. */
  choice: string | null;
  /** The theme of Monday to Thursday, in order; empty for none. */
  themes: string[];
  poolVersion: number;
  source: WeekSource;
  /** When it was written, ms. */
  at: number;
  /** The lock's progress: the next date and attempt, null once done. */
  cursor: { date: string; attempt: number; fallback: boolean } | null;
  /** Dates the lock left alone because they were posted or played. */
  kept: string[];
  /** Dates built with no theme because their theme failed. */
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
  const choice: unknown = Reflect.get(v, 'choice');
  const poolVersion: unknown = Reflect.get(v, 'poolVersion');
  const source: unknown = Reflect.get(v, 'source');
  const at: unknown = Reflect.get(v, 'at');
  if (typeof monday !== 'string' || typeof poolVersion !== 'number' || !isSource(source)) return null;
  return {
    monday,
    choice: typeof choice === 'string' ? choice : null,
    themes: strings(Reflect.get(v, 'themes')),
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

/**
 * A vote choice as Monday to Thursday's themes. `random` is one theme, `mix`
 * a different one each day, both drawn from a seed of the week, so a lock
 * that runs twice resolves them the same way. Both skip `recent` (last
 * week's themes, §9.62), unless that leaves too few to draw from.
 */
export const resolveThemes = (choice: string | null, monday: string, recent: readonly string[] = []): string[] => {
  if (choice === null) return [];
  const all = THEMES.map((t) => t.id);
  const fresh = all.filter((id) => !recent.includes(id));
  const ids = fresh.length >= THEMED_WEEKDAYS ? fresh : all;
  const rng = createRng(`themes:${choice}:${monday}`);
  if (choice === RANDOM_ID) {
    const one = pick(rng, ids);
    return Array.from({ length: THEMED_WEEKDAYS }, () => one);
  }
  if (choice === MIX_ID) return shuffle(rng, ids).slice(0, THEMED_WEEKDAYS);
  return themeById(choice) === undefined ? [] : Array.from({ length: THEMED_WEEKDAYS }, () => choice);
};

/** The theme and pool a day's plate is built with. */
export type DayInputs = { theme: string | null; poolVersion: number };

export const themeOn = (config: WeekConfig | null, date: string): string | null => {
  const { weekday } = dateInfo(date);
  if (weekday >= THEMED_WEEKDAYS) return null;
  const id = config?.themes[weekday] ?? null;
  // A theme taken out of `themes.ts` since the lock: that day has none.
  return id !== null && themeById(id) !== undefined ? id : null;
};

export const dayInputs = async (date: string): Promise<DayInputs> => {
  const c = await getWeekConfig(mondayOf(date));
  return { theme: themeOn(c, date), poolVersion: c?.poolVersion ?? 0 };
};

/** `generatePlate` options for these inputs, with the current simulated player (§9.80). */
export const optionsFor = async (inputs: DayInputs): Promise<PlateOptions> => ({
  theme: inputs.theme,
  pool: await readPool(inputs.poolVersion),
  observer: await currentObserver(),
});

/** The inputs a stored plate was built with (no theme and pool 0 before M9). */
export const inputsOf = (plate: { theme?: string; poolVersion?: number }): DayInputs => ({
  theme: plate.theme ?? null,
  poolVersion: plate.poolVersion ?? 0,
});
