import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { EPOCH } from '../../shared/config';
import { plateDateAt } from '../../shared/engine/calendar';
import { redditComments } from '../core/comments';
import { tallyClosed } from '../core/names';
import { getPostId, rollover } from '../core/posts';
import { plateNumberFor } from '../core/plates';
import { resultsAfterPost } from '../core/results';
import { paletteWork, releaseVotePin, scheduleMore } from '../core/vote';

export const scheduler = new Hono();

/** Time the daily rollover leaves for palette work after posting. */
const ROLLOVER_PALETTE_BUDGET_MS = 8_000;

/**
 * Crown yesterday's colour names first (one per colour named, by upvotes; a
 * crown is taken only by beating its votes, §9.46), so the new plate's start
 * screen can show it, then post the new plate and its stickied Results
 * comment. Shared by `daily-rollover` and the watchdog.
 */
export const dailyRollover = async (now: number): Promise<void> => {
  try {
    const tally = await tallyClosed(redditComments, now);
    console.log(
      `names-tally: plate ${tally.plate}: ${tally.crowned.length} crowned (${tally.crowned.map((c) => c.hex).join(' ')}), ${tally.kept} kept their crown, ${tally.already} already`
    );
  } catch (error) {
    console.error('names-tally failed:', error);
  }
  const result = await rollover(now, { allowRehearsal: false });
  console.log(`daily-rollover: ${result.status}`, JSON.stringify(result.queue));
  if (result.status === 'created' || result.status === 'exists') {
    await resultsAfterPost(redditComments, result.postId, result.plate);
  }
  try {
    await releaseVotePin(now);
  } catch (error) {
    console.error('vote unpin failed:', error);
  }
};

/** Palette work due now (PLAN §9.57), carried on by `palette-work` if it runs long. */
const work = async (now: number, budgetMs?: number): Promise<void> => {
  try {
    const r = await paletteWork(now, budgetMs === undefined ? {} : { budgetMs });
    if (r.result !== 'idle') console.log(`palette-work: ${r.phase} ${r.monday} ${r.result}${r.opened ? ', vote opened' : ''}`);
    if (r.result === 'more') await scheduleMore(Date.now());
  } catch (error) {
    console.error('palette-work failed:', error);
  }
};

/**
 * `daily-rollover`, cron 0 5 * * * UTC (`ROLLOVER_HOUR_UTC`, §9.79) (PLAN §3.5). Then the palette work:
 * on Wednesday it starts the dry-run, on Thursday it opens the vote.
 */
scheduler.post('/daily-rollover', async (c) => {
  const now = Date.now();
  await dailyRollover(now);
  await work(now, ROLLOVER_PALETTE_BUDGET_MS);
  return c.json<TaskResponse>({});
});

/** `weekly-lock`, cron 0 20 * * 0 UTC: closes the vote and builds next week. */
scheduler.post('/weekly-lock', async (c) => {
  await work(Date.now());
  return c.json<TaskResponse>({});
});

/** `palette-work`, one-off: carries on a dry-run or lock that hit its budget. */
scheduler.post('/palette-work', async (c) => {
  await work(Date.now());
  return c.json<TaskResponse>({});
});

/**
 * `watchdog`, cron 15 * * * * UTC (PLAN §3.5): if the live plate has no post
 * (from Plate № 1 on), run the rollover, which also builds a missing plate
 * with the week's palette or, failing that, the default one. Then carry on
 * any palette work that is due or unfinished: a dry-run, an opening, or a
 * lock (re-run after Sunday 20:00 until next week's plates exist).
 */
export const watchdog = async (now: number): Promise<void> => {
  const date = plateDateAt(now);
  if (date >= EPOCH && (await getPostId(plateNumberFor(date))) === null) {
    console.warn(`watchdog: no post for ${date}; running the rollover`);
    try {
      await dailyRollover(now);
    } catch (error) {
      console.error('watchdog rollover failed:', error);
    }
  }
  await work(now);
};

scheduler.post('/watchdog', async (c) => {
  await watchdog(Date.now());
  return c.json<TaskResponse>({});
});
