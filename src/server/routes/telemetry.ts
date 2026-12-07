/**
 * Journeys (PLAN §3.6): the five routes the client in
 * `@devvit/analytics/client/reddit` posts to, under `/api/telemetry`.
 * The package's own `createTelemetryRouter()` is an Express router and this
 * server is Hono, so these mirror it over the same server `telemetry`
 * client. They also refuse any action or detail outside `shared/journeys.ts`
 * (no usernames, no free text) and log every receipt, so `devvit logs`
 * shows what Reddit did with each event.
 */
import { Hono, type Context as HonoContext } from 'hono';
import { telemetry } from '@devvit/analytics/server/reddit';
import {
  ROUND_ACTION,
  isJourneyAction,
  isJourneyDetail,
} from '../../shared/journeys';

export const journeys = new Hono();

type Receipt = { status: string; message: string };

const INVALID: Receipt = {
  status: 'JOURNEY_RECEIPT_INVALID',
  message: 'Invalid: Event payload was not recorded.',
};
const UNSPECIFIED: Receipt = {
  status: 'JOURNEY_RECEIPT_UNSPECIFIED',
  message: 'Unknown: Telemetry recording status could not be confirmed.',
};

/** One line per event in `devvit logs`: event, status, then what was sent. */
export const logReceipt = (event: string, receipt: Receipt, detail = ''): void => {
  console.log(`journey ${event} ${receipt.status}${detail === '' ? '' : ` ${detail}`}`);
};

const bad = (c: HonoContext, event: string, error: string) => {
  logReceipt(event, INVALID, `refused: ${error}`);
  return c.json({ error, receipt: INVALID }, 400);
};

const failed = (c: HonoContext, event: string, error: unknown) => {
  console.error(`journey ${event} failed:`, error);
  logReceipt(event, UNSPECIFIED);
  return c.json({ error: 'Internal server error', receipt: UNSPECIFIED }, 500);
};

const bodyOf = async (c: HonoContext): Promise<Record<string, unknown> | null> => {
  const body: unknown = await c.req.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) out[k] = v;
  return out;
};

const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v : null;

/** `undefined` when absent, null when present but not a valid detail. */
const detailOf = (v: unknown): string | null | undefined => {
  if (v === undefined) return undefined;
  return typeof v === 'string' && isJourneyDetail(v) ? v : null;
};

journeys.post('/journey/start', async (c) => {
  try {
    const res = await telemetry.startJourney();
    logReceipt('start', res.receipt);
    if (res.journeyId === '') {
      return c.json({ error: 'Telemetry journey id missing', receipt: res.receipt }, 500);
    }
    return c.json(res);
  } catch (error) {
    return failed(c, 'start', error);
  }
});

journeys.post('/journey/progress', async (c) => {
  const body = await bodyOf(c);
  if (body === null) return bad(c, 'progress', 'Expected a JSON object body.');
  const journeyId = text(body.journeyId);
  const progress = body.progress;
  const details = detailOf(body.actionDetails);
  if (journeyId === null) return bad(c, 'progress', 'journeyId is required.');
  if (typeof progress !== 'number' || !(progress >= 0 && progress <= 1)) {
    return bad(c, 'progress', 'progress must be between 0 and 1.');
  }
  if (body.action !== ROUND_ACTION) return bad(c, 'progress', 'Unknown action.');
  if (details === null) return bad(c, 'progress', 'Unknown actionDetails.');
  try {
    const res = await telemetry.journeyProgress({
      journeyId,
      progress,
      action: ROUND_ACTION,
      ...(details === undefined ? {} : { actionDetails: details }),
    });
    logReceipt('progress', res.receipt, `${progress.toFixed(2)} ${details ?? ''}`.trim());
    return c.json(res);
  } catch (error) {
    return failed(c, 'progress', error);
  }
});

journeys.post('/journey/interaction', async (c) => {
  const body = await bodyOf(c);
  if (body === null) return bad(c, 'interaction', 'Expected a JSON object body.');
  const action = text(body.action);
  const details = detailOf(body.actionDetails);
  if (body.journeyId !== undefined && typeof body.journeyId !== 'string') {
    return bad(c, 'interaction', 'journeyId must be a string.');
  }
  if (action === null || !isJourneyAction(action)) {
    return bad(c, 'interaction', 'Unknown action.');
  }
  if (details === null) return bad(c, 'interaction', 'Unknown actionDetails.');
  try {
    const res = await telemetry.journeyInteraction({
      journeyId: text(body.journeyId) ?? '',
      action,
      actionDetails: details ?? '',
    });
    logReceipt('interaction', res.receipt, `${action} ${details ?? ''}`.trim());
    return c.json(res);
  } catch (error) {
    return failed(c, 'interaction', error);
  }
});

journeys.post('/journey/end', async (c) => {
  const body = await bodyOf(c);
  if (body === null) return bad(c, 'end', 'Expected a JSON object body.');
  const journeyId = text(body.journeyId);
  const complete = body.complete;
  const game: unknown = body.game;
  if (journeyId === null) return bad(c, 'end', 'journeyId is required.');
  if (complete !== undefined && typeof complete !== 'boolean') {
    return bad(c, 'end', 'complete must be a boolean.');
  }
  let result: { win: boolean; score: number } | undefined;
  if (game !== undefined) {
    if (typeof game !== 'object' || game === null) return bad(c, 'end', 'game must be an object.');
    const win: unknown = Reflect.get(game, 'win');
    const score: unknown = Reflect.get(game, 'score');
    if (typeof win !== 'boolean') return bad(c, 'end', 'game.win must be a boolean.');
    if (typeof score !== 'number' || !Number.isFinite(score)) {
      return bad(c, 'end', 'game.score must be a number.');
    }
    result = { win, score };
  }
  try {
    const res = await telemetry.endJourney({
      journeyId,
      complete: complete ?? false,
      ...(result === undefined ? {} : { game: result }),
    });
    logReceipt(
      'end',
      res.receipt,
      result === undefined ? '' : `win=${result.win} score=${result.score}`
    );
    return c.json(res);
  } catch (error) {
    return failed(c, 'end', error);
  }
});

journeys.post('/journey/app-ready', async (c) => {
  try {
    const res = await telemetry.appReady();
    logReceipt('app-ready', res.receipt);
    return c.json(res);
  } catch (error) {
    return failed(c, 'app-ready', error);
  }
});

/**
 * The shape of a form reply that came back blank (PLAN §9.88), one line in
 * `devvit logs`. The client sends field keys, types and lengths, never the
 * text; anything else is cut to a safe alphabet and 400 characters.
 */
export const formShapeLine = (form: unknown, shape: unknown): string | null => {
  if (typeof form !== 'string' || typeof shape !== 'string') return null;
  const safe = (s: string, n: number) => s.replace(/[^\w #:;,."=-]/g, '?').slice(0, n);
  return `form-shape ${safe(form, 40)}: ${safe(shape, 400)}`;
};

journeys.post('/form-shape', async (c) => {
  const body = await bodyOf(c);
  const line = body === null ? null : formShapeLine(body.form, body.shape);
  if (line === null) return c.json({ error: 'Expected form and shape strings.' }, 400);
  console.log(line);
  return c.json({ ok: true });
});
