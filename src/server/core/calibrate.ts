/**
 * The calibration step (PLAN §2.5, §9.80). The simulated player that every
 * plate's dials are solved with is stored here and refitted by the weekly
 * lock from real answers, before next week's plates are built.
 *
 * For each level (colour match, and harmony S1–S4) with at least
 * `MIN_ANSWERS` on-time answers on last week's plates, observed success is
 * compared with what the model predicted for those same rounds, weighted by
 * answers. Off by more than `OFF_BY` points, that level's noise moves one
 * step: players doing worse than the model means the model sees too well,
 * so its noise goes up and the generator spaces those rounds wider. S0 is
 * never touched (the answer shows through the socket). Stored plates are
 * never rebuilt by a refit; only plates built after it use the new model.
 */
import { redis } from '@devvit/web/server';
import { DEFAULT_OBSERVER, type ObserverNoise } from '../../shared/config';
import { addDays } from '../../shared/engine/calendar';
import type { Plate } from '../../shared/types';
import { keys } from './keys';
import { getPlateForDate } from './plates';

export const MIN_ANSWERS = 50;
export const OFF_BY = 0.08;
/** One step of angle noise, degrees, and its bounds. */
export const ANGLE_STEP = 3;
export const ANGLE_RANGE: readonly [number, number] = [2, 40];
/** One step of colour noise, a factor, and its bounds (OKLab RMS). */
export const COLOUR_STEP = 1.15;
export const COLOUR_RANGE: readonly [number, number] = [0.015, 0.045];

const isNoise = (v: unknown): v is ObserverNoise =>
  typeof v === 'object' &&
  v !== null &&
  typeof Reflect.get(v, 'colourRms') === 'number' &&
  Array.isArray(Reflect.get(v, 'angleSigma'));

/** The model plates are built with now: the last refit, or the default. */
export const currentObserver = async (): Promise<ObserverNoise> => {
  const raw = await redis.get(keys.observer);
  if (raw === undefined || raw === null) return DEFAULT_OBSERVER;
  try {
    const v: unknown = JSON.parse(raw);
    if (!isNoise(v)) return DEFAULT_OBSERVER;
    return { colourRms: v.colourRms, angleSigma: v.angleSigma.map(Number) };
  } catch {
    return DEFAULT_OBSERVER;
  }
};

/** Same model: a plate with no `observer` was built with the default. */
export const sameObserver = (plate: Pick<Plate, 'observer'>, noise: ObserverNoise): boolean =>
  JSON.stringify(plate.observer ?? DEFAULT_OBSERVER) === JSON.stringify(noise);

/** One level's week: answers, right answers, and the model's expected right. */
export type LevelTally = { n: number; c: number; expected: number };

/** `match` or `S1`–`S4`. */
export type Level = 'match' | 'S1' | 'S2' | 'S3' | 'S4';

export type LevelResult = LevelTally & {
  level: Level;
  /** Observed minus predicted success, or null below `MIN_ANSWERS`. */
  gap: number | null;
  move: 'up' | 'down' | null;
};

const levelOf = (r: Plate['rounds'][number]): Level | null =>
  r.kind === 'match' ? 'match' : r.scaffold === 0 ? null : `S${r.scaffold}`;

/** Tallies one plate's on-time answers per level (`stats:{n}`). */
export const tallyPlate = (plate: Plate, stats: Record<string, string>, into: Map<Level, LevelTally>): void => {
  plate.rounds.forEach((r, i) => {
    const level = levelOf(r);
    if (level === null) return;
    const n = Number(stats[`r${i + 1}:n`] ?? 0);
    const c = Number(stats[`r${i + 1}:c`] ?? 0);
    if (!(n > 0)) return;
    const t = into.get(level) ?? { n: 0, c: 0, expected: 0 };
    t.n += n;
    t.c += Math.max(0, Math.min(n, c));
    t.expected += n * r.predicted;
    into.set(level, t);
  });
};

const clamp = (v: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, v));

/** The refit itself: pure, so it is tested without Redis. */
export const refit = (
  model: ObserverNoise,
  tallies: Map<Level, LevelTally>
): { model: ObserverNoise; results: LevelResult[] } => {
  const next: ObserverNoise = { colourRms: model.colourRms, angleSigma: [...model.angleSigma] };
  const results: LevelResult[] = [];
  for (const level of ['match', 'S1', 'S2', 'S3', 'S4'] satisfies Level[]) {
    const t = tallies.get(level) ?? { n: 0, c: 0, expected: 0 };
    const gap = t.n >= MIN_ANSWERS ? t.c / t.n - t.expected / t.n : null;
    const move = gap === null || Math.abs(gap) <= OFF_BY ? null : gap < 0 ? 'up' : 'down';
    results.push({ level, ...t, gap, move });
    if (move === null) continue;
    if (level === 'match') {
      const f = move === 'up' ? COLOUR_STEP : 1 / COLOUR_STEP;
      next.colourRms = Number(clamp(model.colourRms * f, COLOUR_RANGE).toFixed(4));
    } else {
      const k = Number(level.slice(1));
      const was = model.angleSigma[k] ?? 0;
      next.angleSigma[k] = clamp(was + (move === 'up' ? ANGLE_STEP : -ANGLE_STEP), ANGLE_RANGE);
    }
  }
  return { model: next, results };
};

export type RefitReport = {
  monday: string;
  before: ObserverNoise;
  after: ObserverNoise;
  results: LevelResult[];
  at: number;
};

/**
 * Once per week, from the lock (`lockStep`), before it builds `monday`'s
 * week: refits the model from the seven plates before it and stores the new
 * one and a report. A second call for the same week returns the first report.
 */
export const refitForWeek = async (monday: string, nowMs: number): Promise<RefitReport> => {
  const logKey = keys.calibLog(monday);
  const done = await redis.get(logKey);
  if (done !== undefined && done !== null) {
    try {
      const v: unknown = JSON.parse(done);
      if (typeof v === 'object' && v !== null && Reflect.get(v, 'monday') === monday) {
        const report: RefitReport = {
          monday,
          before: await currentObserver(),
          after: await currentObserver(),
          results: [],
          at: Number(Reflect.get(v, 'at')),
        };
        return report;
      }
    } catch {
      // fall through and refit
    }
  }
  const tallies = new Map<Level, LevelTally>();
  for (let d = 7; d >= 1; d--) {
    const plate = await getPlateForDate(addDays(monday, -d));
    if (plate === null) continue;
    tallyPlate(plate, await redis.hGetAll(keys.stats(plate.number)), tallies);
  }
  const before = await currentObserver();
  const { model: after, results } = refit(before, tallies);
  const report: RefitReport = { monday, before, after, results, at: nowMs };
  await redis.set(keys.observer, JSON.stringify(after));
  await redis.set(logKey, JSON.stringify(report));
  const moved = results.filter((r) => r.move !== null);
  console.log(
    `calibration ${monday}: ${
      moved.length === 0
        ? 'no level off by more than 8 points with 50+ answers; model kept'
        : moved.map((r) => `${r.level} ${r.move} (observed ${((r.c / r.n) * 100).toFixed(0)}% vs ${((r.expected / r.n) * 100).toFixed(0)}% predicted, ${r.n} answers)`).join('; ')
    } → angles [${after.angleSigma.join(', ')}]°, colour ${after.colourRms}`
  );
  return report;
};
