import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { redditComments } from '../core/comments';
import { tallyClosed } from '../core/names';
import { rollover } from '../core/posts';
import { resultsAfterPost } from '../core/results';

export const scheduler = new Hono();

/**
 * `daily-rollover`, cron 0 9 * * * UTC (PLAN §3.5): crown yesterday's colour
 * names first (one per colour named, by upvotes; a crown is taken only by
 * beating its votes, §9.46), so the new plate's start screen can show it, then post the new
 * plate and its stickied Results comment.
 */
scheduler.post('/daily-rollover', async (c) => {
  const now = Date.now();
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
  return c.json<TaskResponse>({});
});
