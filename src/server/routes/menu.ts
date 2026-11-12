import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { rollover } from '../core/posts';

export const menu = new Hono();

/**
 * "Post today's plate now" (PLAN §3.7 mod overrides): the same idempotent
 * rollover as the scheduler, but allowed to post a rehearsal plate before the
 * epoch so the dev subreddit can play (PLAN §9.3).
 */
menu.post('/post-plate', async (c) => {
  try {
    const result = await rollover(Date.now(), { allowRehearsal: true });
    const queue = result.queue.blocked
      ? ` Queue stops at ${result.queue.blocked.date} (${result.queue.blocked.reason}).`
      : '';
    switch (result.status) {
      case 'created':
      case 'exists':
        return c.json<UiResponse>({
          showToast: `${result.status === 'created' ? 'Posted' : 'Already posted'}: plate ${result.plate}.${queue}`,
          navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${result.postId.replace(/^t3_/, '')}`,
        });
      case 'busy':
        return c.json<UiResponse>({
          showToast: 'Another rollover is posting it; try again in a minute',
        });
      case 'pre-epoch':
      case 'unbuildable':
        return c.json<UiResponse>({
          showToast: `No plate can be built for ${result.date}.${queue}`,
        });
    }
  } catch (error) {
    console.error('post-plate failed:', error);
    return c.json<UiResponse>({
      showToast: 'Posting the plate failed; see the logs',
    });
  }
});
