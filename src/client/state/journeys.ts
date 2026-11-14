/**
 * Journeys from the client (PLAN §3.6, `JOURNEY_MAP.md`). One journey is
 * one plate run. Every call here is made from the click handler of the tap
 * it describes, never on a view; App.Ready is the one event the docs tie to
 * load.
 *
 * The telemetry client loads on first use, so the inline first paint
 * doesn't carry it, and calls go out one at a time in order, so a round's
 * progress is always sent before the run's end. Nothing here throws, and
 * each receipt's status goes to the console (the server logs them too).
 */
import type { TelemetryClient } from '@devvit/analytics/client/reddit';
import { ROUND_COUNT } from '../../shared/config';
import { ROUND_ACTION, roundDetail, type JourneyAction } from '../../shared/journeys';
import type { Round } from '../../shared/types';

type Receipt = { receipt: { status: string } };

let client: Promise<TelemetryClient | null> | null = null;

const telemetry = (): Promise<TelemetryClient | null> => {
  client ??= import('@devvit/analytics/client/reddit').then(
    (m) => m.telemetry,
    (error: unknown) => {
      console.info('Journeys unavailable:', error);
      return null;
    }
  );
  return client;
};

let queue: Promise<void> = Promise.resolve();

const send = (event: string, call: (t: TelemetryClient) => Promise<Receipt>): void => {
  queue = queue.then(async () => {
    try {
      const t = await telemetry();
      if (t === null) return;
      const res = await call(t);
      console.info(`journey ${event}: ${res.receipt.status}`);
    } catch (error) {
      console.info(`journey ${event} failed:`, error);
    }
  });
};

let readySent = false;

/** The game is interactive in this view (once per document). */
export const journeyReady = (): void => {
  if (readySent) return;
  readySent = true;
  send('app-ready', (t) => t.appReady());
};

/** The Play tap. Reuses a journey a reload or the other view left open. */
export const journeyStart = (): void => {
  send('start', (t) => t.startJourney());
};

/** After each answered round: `progress` (i+1)/12 and the round's cell. */
export const journeyRound = (index: number, round: Round, correct: boolean): void => {
  send('progress', (t) =>
    t.progress({
      progress: (index + 1) / ROUND_COUNT,
      action: ROUND_ACTION,
      actionDetails: roundDetail(round, correct),
    })
  );
};

/** Round 12 answered: `win` is the finale, `score` the run's. */
export const journeyEnd = (win: boolean, score: Promise<number>): void => {
  send('end', async (t) => t.endJourney({ complete: true, game: { win, score: await score } }));
};

export const journeyTap = (action: JourneyAction, details?: string): void => {
  send(`interaction ${action}`, (t) =>
    t.interaction(details === undefined ? { action } : { action, actionDetails: details })
  );
};
