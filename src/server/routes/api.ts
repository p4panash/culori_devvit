import { Hono, type Context as HonoContext } from 'hono';
import { context } from '@devvit/web/server';
import type {
  ErrorResponse,
  FinishResponse,
  InitResponse,
  PickResponse,
  StartResponse,
} from '../../shared/api';
import { plateClosesAt, plateDateAt } from '../../shared/engine/calendar';
import type { Plate } from '../../shared/types';
import { getPlate } from '../core/plates';
import { plateNumberForPost } from '../core/posts';
import {
  RunError,
  finishRun,
  getRun,
  getTipsSeen,
  recordPick,
  startRun,
} from '../core/runs';
import { getStreak } from '../core/streaks';

export const api = new Hono();

const fail = (
  c: HonoContext,
  status: 400 | 401 | 404 | 409 | 500,
  message: string
) => c.json<ErrorResponse>({ type: 'error', message }, status);

const platePost = async (): Promise<{
  postId: string;
  plate: Plate | null;
} | null> => {
  const { postId } = context;
  if (postId === undefined) return null;
  const n = await plateNumberForPost(postId);
  return { postId, plate: n === null ? null : await getPlate(n) };
};

const player = (): { userId: string; username: string } | null => {
  const { userId, username } = context;
  return userId === undefined ? null : { userId, username: username ?? userId };
};

const numberField = (body: unknown, name: string): number => {
  if (typeof body !== 'object' || body === null || !(name in body))
    return Number.NaN;
  const v: unknown = Reflect.get(body, name);
  return typeof v === 'number' ? v : Number.NaN;
};

/** Runs a handler, turning `RunError` into its status and logging the rest. */
const guarded = async (
  c: HonoContext,
  fn: () => Promise<Response>
): Promise<Response> => {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof RunError) return fail(c, error.status, error.message);
    console.error(`${c.req.method} ${c.req.path} failed:`, error);
    return fail(
      c,
      500,
      error instanceof Error ? error.message : 'Server error'
    );
  }
};

api.get('/init', (c) =>
  guarded(c, async () => {
    const found = await platePost();
    if (found === null) return fail(c, 400, 'postId missing from context');
    const { postId, plate } = found;
    if (plate === null) {
      return c.json<InitResponse>({ type: 'init', status: 'no-plate', postId });
    }
    const user = player();
    const now = Date.now();
    const [run, streak, tipsSeen] =
      user === null
        ? [null, null, []]
        : await Promise.all([
            getRun(plate, user.userId),
            getStreak(user.userId, plateDateAt(now)),
            getTipsSeen(user.userId),
          ]);
    return c.json<InitResponse>({
      type: 'init',
      status: 'ok',
      postId,
      plate,
      closesAt: plateClosesAt(plate.date),
      serverNow: now,
      user,
      run,
      streak,
      tipsSeen,
    });
  })
);

/** Wraps the routes that need a logged-in player on a plate post. */
const withRun = (
  c: HonoContext,
  fn: (
    plate: Plate,
    user: { userId: string; username: string }
  ) => Promise<Response>
): Promise<Response> =>
  guarded(c, async () => {
    const found = await platePost();
    if (found?.plate == null) return fail(c, 404, 'This post has no plate');
    const user = player();
    if (user === null) return fail(c, 401, 'Log in to record a run');
    return fn(found.plate, user);
  });

api.post('/run/start', (c) =>
  withRun(c, async (plate, user) =>
    c.json<StartResponse>({
      type: 'start',
      run: await startRun(plate, user.userId, Date.now()),
    })
  )
);

api.post('/run/pick', (c) =>
  withRun(c, async (plate, user) => {
    const body: unknown = await c.req.json().catch(() => null);
    const result = await recordPick(
      plate,
      user.userId,
      user.username,
      Date.now(),
      {
        round: numberField(body, 'round'),
        choice: numberField(body, 'choice'),
        ms: numberField(body, 'ms'),
      }
    );
    return c.json<PickResponse>({ type: 'pick', ...result });
  })
);

api.post('/run/finish', (c) =>
  withRun(c, async (plate, user) => {
    const result = await finishRun(
      plate,
      user.userId,
      user.username,
      Date.now()
    );
    return c.json<FinishResponse>({ type: 'finish', ...result });
  })
);
