/**
 * Layout harness (REMOTE_REPORT 16 Nov): serves the built client from
 * dist/client and answers `/api/*` from memory with a real generated plate,
 * so the run screens can be opened and screenshotted without Devvit.
 *
 *   npm run build && npm run harness   → http://localhost:5199/inline.html
 *
 * `?date=YYYY-MM-DD` picks the plate (default: the epoch). Not for
 * production: one fake user, no Redis, nothing persisted.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { EPOCH, ROUND_COUNT, SHAPE_CALENDAR } from '../../src/shared/config';
import {
  plateClosesAt,
  withBuiltShapes,
} from '../../src/shared/engine/calendar';
import { generatePlate } from '../../src/shared/engine/plate';
import { scoreRun } from '../../src/shared/engine/scoring';
import { tipKindFor, type RunView, type StoredPick } from '../../src/shared/api';
import type { Plate } from '../../src/shared/types';

const ROOT = resolve('dist/client');
const PORT = Number(process.env.PORT ?? '5199');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

const calendar = withBuiltShapes(SHAPE_CALENDAR);
let plate: Plate = generatePlate(EPOCH, { calendar });
let picks: StoredPick[] = [];
/** First-miss captions claimed, as the server's `tip:{kind}` fields. */
let tips = new Set<string>();
let started = false;

const view = (): RunView => {
  const s = scoreRun(
    picks.map((p, i) => ({
      correct: p.choice === plate.rounds[i]?.answer,
      ms: p.ms,
    }))
  );
  const done = picks.length === ROUND_COUNT;
  return {
    started,
    done,
    picks,
    score: s.score,
    lit: s.lit,
    ms: s.ms,
    multiplierTenths: 10,
    onTime: true,
    standing: done ? { rank: 1, of: 1 } : null,
    trophy: null,
  };
};

const json = (body: unknown): string => JSON.stringify(body);

const api = (path: string, body: unknown): unknown => {
  if (path.startsWith('/api/init'))
    return {
      type: 'init',
      status: 'ok',
      postId: 't3_harness',
      plate,
      closesAt: plateClosesAt(plate.date),
      serverNow: Date.now(),
      user: { userId: 't2_harness', username: 'harness' },
      run: started ? view() : null,
      streak: { current: 3, best: 5 },
      tipsSeen: [],
      played: 42,
      subscribed: false,
      subredditName: 'Culori_dev',
      yesterday: null,
      shared: null,
    };
  if (path === '/api/run/start') {
    started = true;
    return { type: 'start', run: view() };
  }
  if (path === '/api/run/pick') {
    const round =
      typeof body === 'object' && body !== null
        ? Reflect.get(body, 'round')
        : -1;
    const choice =
      typeof body === 'object' && body !== null
        ? Reflect.get(body, 'choice')
        : -1;
    const ms =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'ms') : 0;
    const r = typeof round === 'number' ? plate.rounds[round] : undefined;
    if (r === undefined || typeof choice !== 'number' || typeof ms !== 'number')
      return { error: 'bad pick' };
    const duplicate = round !== picks.length;
    if (!duplicate) picks = [...picks, { choice, ms: Math.round(ms) }];
    const stored = picks[typeof round === 'number' ? round : 0] ?? {
      choice,
      ms,
    };
    const correct = stored.choice === r.answer;
    const kind = tipKindFor(r);
    const tip = !duplicate && !correct && !tips.has(kind) ? kind : null;
    if (tip !== null) tips.add(kind);
    return {
      type: 'pick',
      duplicate,
      round,
      correct,
      pick: stored,
      run: view(),
      tip,
    };
  }
  if (path.startsWith('/api/leaderboard'))
    return {
      type: 'board',
      tab: 'today',
      plate: plate.number,
      monday: plate.date,
      weekPlates: 1,
      of: 0,
      rows: [],
      fastest: null,
      finale: null,
      you: null,
    };
  if (path === '/api/trophies') return { type: 'trophies', slots: [] };
  return { type: 'ok' };
};

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (url.pathname === '/harness/reset') {
    const date = url.searchParams.get('date') ?? EPOCH;
    plate = generatePlate(date, { calendar });
    picks = [];
    tips = new Set();
    started = false;
    res.end('ok');
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    let raw = '';
    req.on('data', (c: Buffer) => (raw += c.toString()));
    req.on('end', () => {
      const body: unknown = raw === '' ? null : JSON.parse(raw);
      res.setHeader('content-type', 'application/json');
      res.end(json(api(url.pathname, body)));
    });
    return;
  }
  const file = normalize(
    join(ROOT, url.pathname === '/' ? 'inline.html' : url.pathname)
  );
  if (!file.startsWith(ROOT)) {
    res.statusCode = 403;
    res.end();
    return;
  }
  readFile(file)
    .then((data) => {
      res.setHeader(
        'content-type',
        TYPES[extname(file)] ?? 'application/octet-stream'
      );
      res.end(data);
    })
    .catch(() => {
      res.statusCode = 404;
      res.end();
    });
}).listen(PORT, () =>
  console.log(`harness on http://localhost:${PORT}/inline.html`)
);
