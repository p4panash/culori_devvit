import { Hono } from 'hono';
import type { OnCommentDeleteRequest, TriggerResponse } from '@devvit/web/shared';
import { removeName } from '../core/names';
import { rollover } from '../core/posts';

export const triggers = new Hono();

/**
 * Install and upgrade both fill the queue (PLAN §3.3) and post the live plate
 * if it's past the epoch. Upgrades matter: once a new shape is built, the
 * next upload extends the queue past it.
 */
const fillAndPost = async (): Promise<TriggerResponse> => {
  try {
    const result = await rollover(Date.now(), { allowRehearsal: false });
    const { through, blocked } = result.queue;
    return {
      status: 'success',
      message: `Rollover ${result.status}; queued through ${through ?? 'nothing'}${blocked ? `, blocked at ${blocked.date}: ${blocked.reason}` : ''}`,
    };
  } catch (error) {
    console.error('Install/upgrade rollover failed:', error);
    return { status: 'error', message: 'Rollover failed' };
  }
};

triggers.post('/on-app-install', async (c) =>
  c.json<TriggerResponse>(await fillAndPost())
);
triggers.post('/on-app-upgrade', async (c) =>
  c.json<TriggerResponse>(await fillAndPost())
);

/**
 * A deleted comment takes its colour name with it (PLAN §2.7, §3.7), which
 * honours deletions. Comments that aren't names are ignored.
 */
triggers.post('/on-comment-delete', async (c) => {
  try {
    const body = await c.req.json<OnCommentDeleteRequest>();
    const removed = await removeName(body.commentId);
    if (removed) console.log(`Name ${body.commentId} removed after delete`);
  } catch (error) {
    console.error('on-comment-delete failed:', error);
  }
  return c.json<TriggerResponse>({});
});
