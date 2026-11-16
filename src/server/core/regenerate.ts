/**
 * "Regenerate unposted plates" (PLAN §9.36): after a generator change, stored
 * plates from today on that nobody has seen are rebuilt with the current
 * generator. A plate with a post, or with any run, is never touched.
 */
import { redis } from '@devvit/web/server';
import { QUEUE_DAYS } from '../../shared/config';
import {
  addDays,
  plateDateAt,
  unbuildableReason,
} from '../../shared/engine/calendar';
import { generatePlate } from '../../shared/engine/plate';
import { keys } from './keys';
import { getPlateForDate } from './plates';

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
 * Any sign of play: the start marker written by `startRun`, or, for runs
 * started before that marker existed, a board entry or a counted pick.
 */
export const hasRuns = async (n: number): Promise<boolean> => {
  if ((await redis.hGet(keys.plateStarted, String(n))) !== undefined)
    return true;
  if ((await redis.zCard(keys.board(n))) > 0) return true;
  return (await redis.hLen(keys.stats(n))) > 0;
};

/** How far ahead to look: the queue, with room for a longer one. */
const HORIZON_DAYS = QUEUE_DAYS * 2;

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
    const fresh = JSON.stringify(generatePlate(date));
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
