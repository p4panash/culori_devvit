/**
 * "Regenerate unposted plates" (PLAN §9.36): after a generator change, stored
 * plates from today on that nobody has seen are rebuilt with the current
 * generator. A plate with a post, or with any run, is never touched.
 */
import { redis } from '@devvit/web/server';
import { MAX_ATTEMPTS } from '../../shared/config';
import {
  addDays,
  plateDateAt,
  unbuildableReason,
} from '../../shared/engine/calendar';
import { buildPlate, generatePlate } from '../../shared/engine/plate';
import { validatePlate } from '../../shared/engine/validate';
import { keys } from './keys';
import { buildForDate, getPlate, getPlateForDate } from './plates';
import { syncPool } from './pool';
import { getWeekConfig, inputsOf, optionsFor, resolveThemes, setWeekConfig, themeOn, type WeekConfig } from './weekConfig';

export type RegenerateReport = {
  /** Plate numbers rewritten with the current generator. */
  regenerated: number[];
  /** Plates left alone because they have a post. */
  posted: number[];
  /** Plates left alone because someone has started a run on them. */
  played: number[];
  /** Plates already identical to what the current generator makes. */
  current: number[];
};

/**
 * Any run on the plate now: a player in `plate:runs:{n}` (written by
 * `startRun`, removed by "Reset my run"), or, for runs started before that
 * key existed, a board entry or a stats count above zero. `plate:started`
 * is not used: it records the first start ever and survives resets, so a
 * reset plate looked played forever (PLAN §9.45).
 */
export const hasRuns = async (n: number): Promise<boolean> => {
  if ((await redis.hLen(keys.plateRuns(n))) > 0) return true;
  if ((await redis.zCard(keys.board(n))) > 0) return true;
  const stats = await redis.hGetAll(keys.stats(n));
  return Object.values(stats).some((v) => Number(v) !== 0);
};

/**
 * How far ahead to look. The queue now runs to the week's end, but plates
 * queued 14 days ahead before M9, and test weeks, can reach further.
 */
const HORIZON_DAYS = 28;

export const regenerateUnposted = async (
  nowMs: number
): Promise<RegenerateReport> => {
  const report: RegenerateReport = {
    regenerated: [],
    posted: [],
    played: [],
    current: [],
  };
  const start = plateDateAt(nowMs);
  for (let i = 0; i < HORIZON_DAYS; i++) {
    const date = addDays(start, i);
    const stored = await getPlateForDate(date);
    if (stored === null) continue;
    const n = stored.number;
    if ((await redis.hGet(keys.platePost, String(n))) !== undefined) {
      report.posted.push(n);
      continue;
    }
    if (await hasRuns(n)) {
      report.played.push(n);
      continue;
    }
    if (unbuildableReason(date) !== null) continue;
    // Same palette and pool as before: only the generator changes (§9.57).
    const fresh = JSON.stringify(generatePlate(date, await optionsFor(inputsOf(stored))));
    if (fresh === JSON.stringify(stored)) {
      report.current.push(n);
      continue;
    }
    await redis.set(keys.plate(n), fresh);
    report.regenerated.push(n);
  }
  return report;
};

/** The toast: no em dash, it is shown on Reddit. */
export const regenerateToast = (r: RegenerateReport): string => {
  const skipped = r.posted.length + r.played.length;
  const parts = [
    `Regenerated ${r.regenerated.length} plate${r.regenerated.length === 1 ? '' : 's'}`,
    `skipped ${skipped} (${r.posted.length} posted, ${r.played.length} played)`,
  ];
  if (r.current.length > 0) parts.push(`${r.current.length} already current`);
  return `${parts.join(', ')}.`;
};

export type RerollResult =
  | { status: 'rerolled'; plate: number; attempt: number }
  | { status: 'missing' | 'played' | 'exhausted'; plate: number };

/**
 * "Reroll a plate's colours" (PLAN §9.45): rebuilds one stored plate from
 * the next seed attempts (`attempt + 1` onward) with the current generator,
 * keeping the first that passes validation. The shape, week and slot table
 * stay; the colours and their dials change. Allowed on a posted plate (the
 * post reads the new one), refused once anyone has played it, since stored
 * picks would then point at other colours.
 */
export const rerollPlate = async (n: number): Promise<RerollResult> => {
  const stored = await getPlate(n);
  if (stored === null) return { status: 'missing', plate: n };
  if (await hasRuns(n)) return { status: 'played', plate: n };
  const before = JSON.stringify(stored);
  const options = await optionsFor(inputsOf(stored));
  for (let attempt = stored.attempt + 1; attempt <= stored.attempt + MAX_ATTEMPTS; attempt++) {
    const fresh = buildPlate(stored.date, attempt, options);
    if (fresh === null || !validatePlate(fresh).ok) continue;
    const json = JSON.stringify(fresh);
    if (json === before) continue;
    await redis.set(keys.plate(n), json);
    return { status: 'rerolled', plate: n, attempt };
  }
  return { status: 'exhausted', plate: n };
};

/** The toast: no em dash, it is shown on Reddit. */
export const rerollToast = (r: RerollResult): string => {
  switch (r.status) {
    case 'rerolled':
      return `Plate ${r.plate} has new colours (attempt ${r.attempt}). Reopen its post to see them.`;
    case 'missing':
      return `There is no stored plate ${r.plate}.`;
    case 'played':
      return `Plate ${r.plate} has runs, so its colours stay. On r/Culori_dev, reset your run first.`;
    case 'exhausted':
      return `No other valid colours found for plate ${r.plate}.`;
  }
};

// ---------------------------------------------------------------- test palettes

export type PaintReport = {
  /** Dates rebuilt in the palette. */
  painted: string[];
  /** Dates left alone: posted as the day's plate, or played. */
  kept: string[];
  /** Dates not reached in this call's time; run it again to finish. */
  left: string[];
};

/** Time one call may spend repainting before it stops (a form request has 30 s). */
const PAINT_BUDGET_MS = 18_000;

/**
 * r/Culori_dev only (PLAN §9.57, §9.61): gives the week from `monday` a test
 * config with `choice` (a theme id, `random` or `mix`) and rebuilds its
 * plates that have no day's post and no runs, so a test week can be played
 * in any theme. The weekly lock overwrites a test config. A day its theme
 * can't build gets none.
 */
export const paintWeek = async (monday: string, choice: string, nowMs: number): Promise<PaintReport> => {
  const poolVersion = await syncPool();
  const recent = (await getWeekConfig(addDays(monday, -7)))?.themes ?? [];
  const themes = resolveThemes(choice, monday, recent);
  const config: WeekConfig = { monday, choice, themes, poolVersion, source: 'test', at: nowMs, cursor: null, kept: [], fallback: [] };
  await setWeekConfig(config);
  const report: PaintReport = { painted: [], kept: [], left: [] };
  const deadline = Date.now() + PAINT_BUDGET_MS;
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    if (unbuildableReason(date) !== null) continue;
    if (Date.now() >= deadline) {
      report.left.push(date);
      continue;
    }
    const stored = await getPlateForDate(date);
    if (stored !== null && (stored.theme ?? null) === themeOn(config, date) && (stored.poolVersion ?? 0) === poolVersion) continue;
    if (stored !== null) {
      const posted = (await redis.hGet(keys.platePost, String(stored.number))) !== undefined;
      if (posted || (await hasRuns(stored.number))) {
        report.kept.push(date);
        continue;
      }
    }
    const fresh = await buildForDate(date);
    await redis.set(keys.plate(fresh.number), JSON.stringify(fresh));
    report.painted.push(date);
  }
  return report;
};
