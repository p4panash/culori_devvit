import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { rollover } from '../core/posts';

export const scheduler = new Hono();

/** `daily-rollover`, cron 0 9 * * * UTC (PLAN §3.5). */
scheduler.post('/daily-rollover', async (c) => {
  const result = await rollover(Date.now(), { allowRehearsal: false });
  console.log(`daily-rollover: ${result.status}`, JSON.stringify(result.queue));
  return c.json<TaskResponse>({});
});
