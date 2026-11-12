import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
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
