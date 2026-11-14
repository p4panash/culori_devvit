/**
 * Per-pick stats and calibration counters (PLAN §2.5, §3.4), written on the
 * server by `/api/run/pick` for the first write of each pick only, so a
 * retry, a second view or a replay never counts twice.
 *
 * - `stats:{n}` hash, per slot 1–12: `r{s}:n` answers, `r{s}:c` right,
 *   `r{s}:pick{k}` answers on chip k, `r{s}:ms` summed clamped time.
 * - `stats:{n}:ms:{s}` sorted set, userId → clamped ms, for the median.
 * - `calib` hash, cumulative per cell: `{shape}|S{k}|{δ}:n` / `:c` for
 *   harmony rounds (δ in whole degrees), `match|{tier}:n` / `:c`.
 *
 * Only picks made while the plate is open count; a late run is practice,
 * like it is for the board (§9.35). "Reset my run" takes the counted picks
 * back out.
 */
import { redis } from '@devvit/web/server';
import { ROUND_COUNT } from '../../shared/config';
import type { Plate, Round } from '../../shared/types';
import { keys } from './keys';

/** The calibration cell a round's answers count toward. */
export const calibCell = (round: Round): string =>
  round.kind === 'match'
    ? `match|${round.tier}`
    : `${round.shape}|S${round.scaffold}|${Math.round(round.delta)}`;

/**
 * Adds (`sign` 1) or takes back (`sign` −1) one pick: the plate's per-round
 * counters, the timing set and the cumulative calibration cell.
 */
export const countPick = async (
  plate: Plate,
  slot: number,
  userId: string,
  pick: { choice: number; ms: number },
  sign: 1 | -1 = 1
): Promise<void> => {
  const round = plate.rounds[slot - 1];
  if (round === undefined) return;
  const correct = pick.choice === round.answer ? 1 : 0;
  const stats = keys.stats(plate.number);
  const cell = calibCell(round);
  const r = `r${slot}`;
  await Promise.all([
    redis.hIncrBy(stats, `${r}:n`, sign),
    redis.hIncrBy(stats, `${r}:c`, sign * correct),
    redis.hIncrBy(stats, `${r}:pick${pick.choice}`, sign),
    redis.hIncrBy(stats, `${r}:ms`, sign * pick.ms),
    redis.hIncrBy(keys.calib, `${cell}:n`, sign),
    redis.hIncrBy(keys.calib, `${cell}:c`, sign * correct),
    sign === 1
      ? redis.zAdd(keys.statsMs(plate.number, slot), { member: userId, score: pick.ms })
      : redis.zRem(keys.statsMs(plate.number, slot), [userId]),
  ]);
};

/** Median of a timing set, read by rank: the middle one, or the mean of two. */
const medianMs = async (key: string): Promise<number | null> => {
  const n = await redis.zCard(key);
  if (n === 0) return null;
  const lo = Math.floor((n - 1) / 2);
  const hi = Math.floor(n / 2);
  const rows = await redis.zRange(key, lo, hi, { by: 'rank' });
  const a = rows[0]?.score;
  const b = rows[rows.length - 1]?.score;
  if (a === undefined || b === undefined) return null;
  return Math.round((a + b) / 2);
};

export type RoundReport = {
  slot: number;
  /** `match easy`, `triangle S1 δ32`. */
  cell: string;
  n: number;
  correct: number;
  /** Share right, 0–1, or null with no answers. */
  rate: number | null;
  target: number;
  predicted: number;
  medianMs: number | null;
};

export type PlateReport = { plate: number; date: string; rounds: RoundReport[] };

const num = (v: string | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

const cellLabel = (round: Round): string =>
  round.kind === 'match'
    ? `match ${round.tier}`
    : `${round.shape} S${round.scaffold} δ${Math.round(round.delta)}`;

/** Per-round success and median time for one plate (PLAN §3.7 mod report). */
export const plateReport = async (plate: Plate): Promise<PlateReport> => {
  const hash = await redis.hGetAll(keys.stats(plate.number));
  const medians = await Promise.all(
    Array.from({ length: ROUND_COUNT }, (_, i) => medianMs(keys.statsMs(plate.number, i + 1)))
  );
  const rounds = plate.rounds.map((round, i): RoundReport => {
    const r = `r${round.slot}`;
    const n = num(hash[`${r}:n`]);
    const correct = num(hash[`${r}:c`]);
    return {
      slot: round.slot,
      cell: cellLabel(round),
      n,
      correct,
      rate: n === 0 ? null : correct / n,
      target: round.target,
      predicted: round.kind === 'harmony' ? round.designed : round.predicted,
      medianMs: medians[i] ?? null,
    };
  });
  return { plate: plate.number, date: plate.date, rounds };
};

const pct = (x: number): string => `${Math.round(100 * x)}%`;

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/**
 * One line per round for the report form and the logs: the numbers only,
 * e.g. `41/60 right (68%) · target 70%, sim 71% · median 3.4 s`. No em dash
 * (PLAN §9.28).
 */
export const roundLine = (r: RoundReport): string => {
  const aim = `target ${pct(r.target)}, sim ${pct(r.predicted)}`;
  if (r.rate === null) return `No answers yet · ${aim}`;
  const median = r.medianMs === null ? '' : ` · median ${seconds(r.medianMs)}`;
  return `${r.correct}/${r.n} right (${pct(r.rate)}) · ${aim}${median}`;
};

/** `R5 triangle S1 δ32`, the label beside each line. */
export const roundLabel = (r: RoundReport): string => `R${r.slot} ${r.cell}`;

/** Players who answered round 1, the report's headline count. */
export const answered = (report: PlateReport): number => report.rounds[0]?.n ?? 0;
