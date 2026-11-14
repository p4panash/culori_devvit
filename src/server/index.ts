import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { api } from './routes/api';
import { forms, menu } from './routes/menu';
import { scheduler } from './routes/scheduler';
import { triggers } from './routes/triggers';
import { journeys } from './routes/telemetry';

const app = new Hono();
const internal = new Hono();

internal.route('/menu', menu);
internal.route('/forms', forms);
internal.route('/triggers', triggers);
internal.route('/scheduler', scheduler);

// Journeys first: `/api` has no routes under `/telemetry` (PLAN §3.6).
app.route('/api/telemetry', journeys);
app.route('/api', api);
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
