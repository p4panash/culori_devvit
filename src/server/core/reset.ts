/**
 * "Reset my run on this plate": a moderator's testing tool, so a plate can be
 * played again (PLAN §9.19). It deletes the run and undoes everything the
 * finish counted: the three boards, the fastest line, `dist`, `fin`, `plays`,
 * the streak day and a trophy won on this plate, and it clears the
 * first-miss tip flags so they show again. It also forgets the player's
 * share and colour name on this plate (PLAN §9.28) and its Name Court spin
 * and duels (§9.43), so they can be tried again; the comments stay on Reddit for a moderator to remove. `bestStreak` is left alone
 * (there's no history to recompute it from).
 *
 * Allowed on rehearsal plates anywhere, and on real plates only outside the
 * public subreddit, so nobody can replay a live plate there for a better
 * score.
 */
import { redis } from '@devvit/web/server';
import { FINALE_SLOT } from '../../shared/config';
import { addDays, plateClosesAt } from '../../shared/engine/calendar';
import type { Plate } from '../../shared/types';
import { keys } from './keys';
import { takeOffBoards } from './leaderboard';
import { removeName } from './names';
import { TIP_KINDS, tipField } from './runs';
import { countPick } from './stats';
import { currentStreak, unmarkDay } from './streaks';
import { trophyFor } from './trophies';

/** The public subreddit (PLAN §1); resets are refused there for real plates. */
export const PUBLIC_SUBREDDIT = 'Culori';

export const canReset = (plateNumber: number, subredditName: string): boolean =>
  plateNumber < 1 || subredditName.toLowerCase() !== PUBLIC_SUBREDDIT.toLowerCase();

export type ResetResult = 'reset' | 'no-run';

export const resetRun = async (
  plate: Plate,
  userId: string
): Promise<ResetResult> => {
  await redis.hDel(keys.shared(plate.number), [userId]);
  const named = await redis.hGet(keys.nameUsers(plate.number), userId);
  if (named !== undefined) {
    if (!(await removeName(named))) await redis.hDel(keys.nameUsers(plate.number), [userId]);
  }
  // Name Court's spin, hand and duels start over too. Votes already cast
  // stay counted on the names they judged.
  await redis.del(keys.court(plate.number, userId));

  const key = keys.run(plate.number, userId);
  const hash = await redis.hGetAll(key);
  if (Object.keys(hash).length === 0) return 'no-run';

  const doneAt = hash.doneAt === undefined ? null : Number(hash.doneAt);
  const counted = doneAt !== null && doneAt < plateClosesAt(plate.date);
  if (counted) {
    await takeOffBoards(plate, userId);
    await redis.hDel(keys.hidden(plate.number), [userId]);
    if (hash.lit !== undefined) {
      await redis.hIncrBy(keys.dist(plate.number), hash.lit, -1);
    }
    await redis.hIncrBy(keys.finale(plate.number), 'n', -1);
    const finale = plate.rounds[FINALE_SLOT - 1];
    const pick = hash[`p${FINALE_SLOT - 1}`]?.split(',')[0];
    if (finale !== undefined && Number(pick) === finale.answer) {
      await redis.hIncrBy(keys.finale(plate.number), 'c', -1);
    }
    await redis.hIncrBy(keys.user(userId), 'plays', -1);

    const trophy = await trophyFor(plate, userId);
    if (trophy !== null) {
      await redis.hDel(keys.trophies(userId), [String(plate.week)]);
      await redis.hIncrBy(keys.user(userId), 'trophies', -1);
    }

    await unmarkDay(userId, plate.date);
    const user = await redis.hGetAll(keys.user(userId));
    if (user.streakDate === plate.date) {
      const before = addDays(plate.date, -1);
      const streak = await currentStreak(userId, before);
      if (streak > 0) {
        await redis.hSet(keys.user(userId), {
          streak: String(streak),
          streakDate: before,
        });
      } else {
        await redis.hDel(keys.user(userId), ['streak', 'streakDate']);
      }
    }
  }
  // The picks that counted (made while the plate was open) come back out of
  // the per-round stats and calibration cells.
  const closesAt = plateClosesAt(plate.date);
  for (const round of plate.rounds) {
    const [choice, ms, at] = (hash[`p${round.slot - 1}`] ?? '').split(',').map(Number);
    if (choice === undefined || ms === undefined || at === undefined) continue;
    if (!Number.isFinite(choice + ms + at) || at >= closesAt) continue;
    await countPick(plate, round.slot, userId, { choice, ms }, -1);
  }
  await redis.del(key);
  // Testing needs the first-miss tips again too (PLAN §9.11's planned
  // "Reset my tutorial flags", folded in here).
  await redis.hDel(keys.user(userId), [...TIP_KINDS.map(tipField), 'joined', 'onboarded']);
  return 'reset';
};
