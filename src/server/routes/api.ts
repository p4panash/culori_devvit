import { Hono, type Context as HonoContext } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  AtlasResponse,
  CourtNameResponse,
  CourtView,
  ShareResponse,
  BoardResponse,
  BoardTab,
  HideResponse,
  SubscribeResponse,
  FlairResponse,
  MigrateRequest,
  MigrateResponse,
  ErrorResponse,
  FinishResponse,
  InitResponse,
  PickResponse,
  StartResponse,
  VoteResponse,
  WeekResponse,
} from '../../shared/api';
import { plateClosesAt, plateDateAt } from '../../shared/engine/calendar';
import type { Plate } from '../../shared/types';
import { hintOf, plateForPost } from '../core/posts';
import {
  RunError,
  finishRun,
  migrateRun,
  getRun,
  getTipsSeen,
  recordPick,
  startRun,
} from '../core/runs';
import { getStreak } from '../core/streaks';
import { chooseFlair, getFlair } from '../core/flair';
import { keys } from '../core/keys';
import { playedCount, readBoard, setHidden } from '../core/leaderboard';
import { redditComments } from '../core/comments';
import { getCrowned, myEntry, myNameOf } from '../core/names';
import { getPlate } from '../core/plates';
import { nameColour, readAtlas, readCourt } from '../core/court';
import { getShared, shareRun } from '../core/results';
import { readWeek } from '../core/week';
import { markPrologue, needsPrologue } from '../core/prologue';
import { withPoolNames } from '../core/pool';
import { VoteError, castVote, voteLink, voteView, voteWeekOf } from '../core/vote';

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
  return {
    postId,
    plate: await plateForPost(postId, hintOf(context.postData)),
  };
};

const player = (): { userId: string; username: string } | null => {
  const { userId, username } = context;
  return userId === undefined ? null : { userId, username: username ?? userId };
};

/** `{ startedAt, picks: [{ round, choice, ms, sentAt }] }`, or null. */
const migrateBody = (body: unknown): MigrateRequest | null => {
  if (typeof body !== 'object' || body === null) return null;
  const picks: unknown = Reflect.get(body, 'picks');
  if (!Array.isArray(picks)) return null;
  const out: MigrateRequest['picks'] = [];
  for (const p of picks) {
    const pick = {
      round: numberField(p, 'round'),
      choice: numberField(p, 'choice'),
      ms: numberField(p, 'ms'),
      sentAt: numberField(p, 'sentAt'),
    };
    if (!Object.values(pick).every(Number.isFinite)) return null;
    out.push(pick);
  }
  return { startedAt: numberField(body, 'startedAt'), picks: out };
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
    const { postId } = found;
    // Goals from the crowned pool get their colour's current name (§9.57).
    const plate = found.plate === null ? null : await withPoolNames(found.plate);
    if (plate === null) {
      return c.json<InitResponse>({ type: 'init', status: 'no-plate', postId });
    }
    const user = player();
    const now = Date.now();
    const playedP = playedCount(plate.number);
    const yesterdayP = getCrowned(plate.number - 1);
    const [run, streak, tipsSeen, subscribed, shared, lastName, prologue, flair] =
      user === null
        ? [null, null, [], false, null, null, false, null]
        : await Promise.all([
            getRun(plate, user.userId),
            getStreak(user.userId, plateDateAt(now)),
            getTipsSeen(user.userId),
            redis
              .hGet(keys.user(user.userId), 'subscribed')
              .then((v) => v !== undefined),
            getShared(plate.number, user.userId).then(
              (r) => r?.permalink ?? null
            ),
            lastNameOf(plate.number - 1, user.userId),
            needsPrologue(plate, user.userId),
            getFlair(user.userId),
          ]);
    const voteP = voteLink(now, user?.userId ?? null);
    const [played, yesterday, vote] = await Promise.all([playedP, yesterdayP, voteP]);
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
      played,
      subscribed,
      subredditName: context.subredditName ?? '',
      yesterday,
      shared,
      lastName,
      prologue,
      vote,
      flair,
    });
  })
);

/** The prologue has started: never again for this account (§9.55). */
api.post('/prologue', (c) =>
  guarded(c, async () => {
    const user = player();
    if (user === null) return fail(c, 401, 'Log in to record a run');
    await markPrologue(user.userId, Date.now());
    return c.json({ type: 'ok' });
  })
);

/** The player's name on plate `n`, for "Your X was crowned" on the start screen. */
const lastNameOf = async (n: number, userId: string) => {
  const [entry, plate] = await Promise.all([myEntry(n, userId), getPlate(n)]);
  return entry === null || plate === null ? null : myNameOf(entry, plate);
};

/** Wraps the routes that need a logged-in player on a plate post. */
const withRun = (
  c: HonoContext,
  fn: (
    plate: Plate,
    user: { userId: string; username: string },
    postId: string
  ) => Promise<Response>
): Promise<Response> =>
  guarded(c, async () => {
    const found = await platePost();
    if (found?.plate == null) return fail(c, 404, 'This post has no plate');
    const user = player();
    if (user === null) return fail(c, 401, 'Log in to record a run');
    return fn(found.plate, user, found.postId);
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
        sentAt: numberField(body, 'sentAt'),
      }
    );
    return c.json<PickResponse>({ type: 'pick', ...result });
  })
);

/** A logged-out run on this plate, after login (M12). */
api.post('/run/migrate', (c) =>
  withRun(c, async (plate, user) => {
    const body: unknown = await c.req.json().catch(() => null);
    const req = migrateBody(body);
    if (req === null) return fail(c, 400, 'Expected { startedAt, picks }');
    const result = await migrateRun(plate, user.userId, user.username, Date.now(), req);
    return c.json<MigrateResponse>({ type: 'migrate', ...result });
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

const TABS: readonly BoardTab[] = ['today', 'week', 'all', 'namers'];
const isTab = (t: string | undefined): t is BoardTab =>
  TABS.some((x) => x === t);

/** Today / This week / All time for this post's plate (PLAN §9.12). */
api.get('/leaderboard', (c) =>
  guarded(c, async () => {
    const found = await platePost();
    if (found?.plate == null) return fail(c, 404, 'This post has no plate');
    const tab = c.req.query('tab');
    if (!isTab(tab)) return fail(c, 400, 'tab must be today, week, all or namers');
    const board = await readBoard(
      found.plate,
      tab,
      player()?.userId ?? null,
      plateDateAt(Date.now())
    );
    return c.json<BoardResponse>(board);
  })
);

/** "Hide me": off every board for others; your own row still shows. */
api.post('/leaderboard/hide', (c) =>
  guarded(c, async () => {
    const user = player();
    if (user === null) return fail(c, 401, 'Log in first');
    const body: unknown = await c.req.json().catch(() => null);
    const want =
      typeof body === 'object' && body !== null && Reflect.get(body, 'hidden');
    const hidden = await setHidden(user.userId, want === true);
    return c.json<HideResponse>({ type: 'hide', hidden });
  })
);


/** Flair earned and chosen (M10): the result card's offer and the menu. */
api.get('/flair', (c) =>
  guarded(c, async () => {
    const user = player();
    if (user === null) return fail(c, 401, 'Log in first');
    const flair = await getFlair(user.userId);
    return c.json<FlairResponse>({ type: 'flair', flair, applied: flair?.state === 'on' });
  })
);

/** Wear the flair or take it off: `{ on }`. Asked once, changeable in the menu. */
api.post('/flair', (c) =>
  guarded(c, async () => {
    const user = player();
    if (user === null) return fail(c, 401, 'Log in first');
    const body: unknown = await c.req.json().catch(() => null);
    const on = typeof body === 'object' && body !== null ? Reflect.get(body, 'on') : undefined;
    if (typeof on !== 'boolean') return fail(c, 400, 'on must be true or false');
    const result = await chooseFlair(user.userId, user.username, on);
    return c.json<FlairResponse>({ type: 'flair', ...result });
  })
);

/** "Join r/…" from the menu: its own action, never merged (PLAN §2.7). */
api.post('/subscribe', (c) =>
  guarded(c, async () => {
    const user = player();
    if (user === null) return fail(c, 401, 'Log in first');
    await reddit.subscribeToCurrentSubreddit();
    await redis.hSet(keys.user(user.userId), {
      subscribed: String(Date.now()),
    });
    return c.json<SubscribeResponse>({ type: 'subscribe', subscribed: true });
  })
);

// ---------------------------------------------------------------- M8b

const jsonBody = (c: HonoContext): Promise<unknown> => c.req.json().catch(() => null);

/** Naming on this plate: today's colours, lit or not, with their crowns (§9.46). */
api.get('/court', (c) =>
  withRun(c, async (plate, user) =>
    c.json<CourtView>(await readCourt(redditComments, plate, user.userId, Date.now()))
  )
);

/** A typed name for a colour you got right, posted as a top-level comment by the player. */
api.post('/court/name', (c) =>
  withRun(c, async (plate, user, postId) => {
    const result = await nameColour(
      redditComments,
      plate,
      postId,
      user,
      await jsonBody(c),
      Date.now()
    );
    return c.json<CourtNameResponse>({ type: 'court-name', ...result });
  })
);

/** The week view (PLAN §9.54): the seven finales of this post's week. */
api.get('/week', (c) =>
  guarded(c, async () => {
    const found = await platePost();
    if (found?.plate == null) return fail(c, 404, 'This post has no plate');
    const week = await readWeek(found.plate, player()?.userId ?? null, plateDateAt(Date.now()));
    return c.json<WeekResponse>(week);
  })
);

/** The Swatch Book: open to everyone, logged in or not. */
api.get('/atlas', (c) =>
  guarded(c, async () => c.json<AtlasResponse>(await readAtlas()))
);

/** Share: the score and an optional message, replying under Results as the player. */
api.post('/share', (c) =>
  withRun(c, async (plate, user, postId) => {
    const body: unknown = await c.req.json().catch(() => null);
    const raw =
      typeof body === 'object' && body !== null
        ? Reflect.get(body, 'message')
        : null;
    const result = await shareRun(
      redditComments,
      plate,
      postId,
      user,
      typeof raw === 'string' ? raw : ''
    );
    switch (result.status) {
      case 'not-done':
        return fail(c, 409, 'Finish the plate first');
      case 'busy':
        return fail(
          c,
          409,
          'Setting up the Results comment; try again in a moment'
        );
      default:
        return c.json<ShareResponse>({ type: 'share', ...result });
    }
  })
);

// ---------------------------------------------------------------- M9 vote

const voteMonday = (c: HonoContext): string =>
  voteWeekOf(c.req.query('monday'), context.postData, Date.now());

/** Next week's palette (PLAN §2.7, §9.57). Open to logged-out players. */
api.get('/vote', (c) =>
  guarded(c, async () => c.json<VoteResponse>(await voteView(voteMonday(c), player()?.userId ?? null)))
);

/** One tap votes; tapping another candidate moves the vote, until the lock. */
api.post('/vote', (c) =>
  guarded(c, async () => {
    const user = player();
    if (user === null) return fail(c, 401, 'Log in to vote');
    const body: unknown = await c.req.json().catch(() => null);
    const candidate: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'candidate') : null;
    if (typeof candidate !== 'string') return fail(c, 400, 'candidate missing');
    const monday = voteMonday(c);
    try {
      await castVote(monday, user.userId, candidate, Date.now());
    } catch (error) {
      if (error instanceof VoteError) return fail(c, error.status, error.message);
      throw error;
    }
    return c.json<VoteResponse>(await voteView(monday, user.userId));
  })
);
