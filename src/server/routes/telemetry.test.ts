import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { tipClosedDetail } from '../../shared/journeys';
import { formShapeLine, journeys } from './telemetry';

const test = createDevvitTest();

const post = (path: string, body?: unknown) =>
  journeys.request(`/journey/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const json = async (res: Response): Promise<Record<string, unknown>> => {
  const body: unknown = await res.json();
  if (typeof body !== 'object' || body === null) throw new Error('not an object');
  return Object.fromEntries(Object.entries(body));
};

const journeyIdOf = async (res: Response): Promise<string> => {
  const id = (await json(res)).journeyId;
  if (typeof id !== 'string') throw new Error('no journey id');
  return id;
};

test('a run is one journey: start, a progress per round, an end', async ({ mocks }) => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const start = await post('start');
  expect(start.status).toBe(200);
  const journeyId = await journeyIdOf(start);

  const progress = await post('progress', {
    journeyId,
    progress: 5 / 12,
    action: 'round',
    actionDetails: 'r05|triangle|s1|d32|hit',
  });
  expect(progress.status).toBe(200);
  expect((await json(progress)).receipt).toBeDefined();

  const end = await post('end', {
    journeyId,
    complete: true,
    game: { win: true, score: 2410 },
  });
  expect(end.status).toBe(200);

  const recorded = mocks.telemetry.getJourney(journeyId);
  expect(recorded?.progressEvents).toHaveLength(1);
  expect(recorded?.progressEvents[0]).toMatchObject({
    action: 'round',
    actionDetails: 'r05|triangle|s1|d32|hit',
  });
  expect(recorded?.endRequest).toMatchObject({ complete: true, game: { win: true, score: 2410 } });

  // Every receipt is logged with its status, for `devvit logs`.
  const lines = log.mock.calls.map((c) => String(c[0]));
  expect(lines.some((l) => /^journey start JOURNEY_RECEIPT_/.test(l))).toBe(true);
  expect(lines.some((l) => /^journey progress JOURNEY_RECEIPT_\S+ 0\.42 r05\|/.test(l))).toBe(true);
  expect(lines.some((l) => /^journey end JOURNEY_RECEIPT_\S+ win=true score=2410$/.test(l))).toBe(true);
});

test('interactions and app ready pass through with their receipts', async ({ mocks }) => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const journeyId = await journeyIdOf(await post('start'));
  const res = await post('interaction', {
    journeyId,
    action: 'leaderboard_open',
    actionDetails: 'card',
  });
  expect(res.status).toBe(200);
  expect(mocks.telemetry.getJourney(journeyId)?.interactionEvents[0]).toMatchObject({
    action: 'leaderboard_open',
    actionDetails: 'card',
  });

  const ready = await post('app-ready');
  expect(ready.status).toBe(200);
  expect(mocks.telemetry.getAppReadyEvents()).toHaveLength(1);
});

test('the 16 Nov actions pass: tip_closed with its seconds, colours_open', async ({ mocks }) => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const journeyId = await journeyIdOf(await post('start'));
  const detail = tipClosedDetail('how', 12_400);
  expect(detail).toBe('how|s12');
  expect((await post('interaction', { journeyId, action: 'tip_closed', actionDetails: detail })).status).toBe(200);
  expect((await post('interaction', { journeyId, action: 'colours_open' })).status).toBe(200);
  expect(mocks.telemetry.getJourney(journeyId)?.interactionEvents).toMatchObject([
    { action: 'tip_closed', actionDetails: 'how|s12' },
    { action: 'colours_open' },
  ]);
  expect(tipClosedDetail('how', 600_000)).toBe('how|s99');
});

test('unknown actions and free text are refused before they reach Reddit', async ({ mocks }) => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const journeyId = await journeyIdOf(await post('start'));
  const cases: [string, unknown][] = [
    ['interaction', { journeyId, action: 'u/somebody' }],
    ['interaction', { journeyId, action: 'name_submit', actionDetails: 'Dusty Plum' }],
    ['interaction', { journeyId, action: 'join', actionDetails: 'x'.repeat(41) }],
    ['progress', { journeyId, progress: 0.5, action: 'level', actionDetails: 'r01' }],
    ['progress', { journeyId, progress: 1.5, action: 'round' }],
    ['progress', { progress: 0.5, action: 'round' }],
    ['end', { journeyId, game: { win: 'yes', score: 1 } }],
    ['end', { journeyId, complete: 'true' }],
  ];
  for (const [path, body] of cases) {
    const res = await post(path, body);
    expect(res.status, JSON.stringify(body)).toBe(400);
    expect((await json(res)).receipt).toMatchObject({ status: 'JOURNEY_RECEIPT_INVALID' });
  }
  const recorded = mocks.telemetry.getJourney(journeyId);
  expect(recorded?.interactionEvents ?? []).toHaveLength(0);
  expect(recorded?.progressEvents ?? []).toHaveLength(0);
  expect(recorded?.endRequest).toBeUndefined();
  const refused = log.mock.calls.filter((c) => String(c[0]).includes('JOURNEY_RECEIPT_INVALID'));
  expect(refused).toHaveLength(cases.length);
});

test('naming actions pass: names_open, name_submit new/challenge, atlas_open; the dropped ones are refused', async ({ mocks }) => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const journeyId = await journeyIdOf(await post('start'));
  const taps: [string, string | undefined][] = [
    ['names_open', undefined],
    ['name_submit', 'new'],
    ['name_submit', 'challenge'],
    ['atlas_open', undefined],
  ];
  for (const [action, actionDetails] of taps) {
    const body = actionDetails === undefined ? { journeyId, action } : { journeyId, action, actionDetails };
    expect((await post('interaction', body)).status, action).toBe(200);
  }
  expect(mocks.telemetry.getJourney(journeyId)?.interactionEvents.map((e) => e.action)).toEqual(
    taps.map(([a]) => a)
  );
  for (const action of ['duel_vote', 'name_spin']) {
    expect((await post('interaction', { journeyId, action })).status, action).toBe(400);
  }
});

test('form-shape logs a blank form reply’s shape, cut to a safe alphabet', async () => {
  expect(formShapeLine('Name #8B7355', 'text: keys stringValue fieldType missing')).toBe(
    'form-shape Name #8B7355: text: keys stringValue fieldType missing'
  );
  expect(formShapeLine('x', '(' + 'y'.repeat(500))?.length).toBe('form-shape x: '.length + 400);
  expect(formShapeLine(1, 'x')).toBeNull();
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const res = await journeys.request('/form-shape', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ form: 'Name #8B7355', shape: 'results empty' }),
  });
  expect(res.status).toBe(200);
  expect(log).toHaveBeenCalledWith('form-shape Name #8B7355: results empty');
  log.mockRestore();
  const bad = await journeys.request('/form-shape', { method: 'POST', body: 'nope' });
  expect(bad.status).toBe(400);
});
