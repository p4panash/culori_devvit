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
import {
  tipKindFor,
  type AtlasResponse,
  type CourtView,
  type DuelView,
  type MyName,
  type RunView,
  type StoredPick,
} from '../../src/shared/api';
import { DUELS_PER_PLATE, plateColours } from '../../src/shared/court';
import { cardName, drawHand } from '../../src/shared/deck';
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

// Name Court (M8b): one fake player's spin, hand, name and duels.
const USER = 't2_harness';
let colour: string | null = null;
let redrawn = false;
let mine: MyName | null = null;
let votes: (0 | 1)[] = [];
/** Long names on purpose: the duel buttons must keep them on one line. */
const DUEL_NAMES: [string, string | null, string, string | null][] = [
  ['Questionable Screensaver', 'gouache_gal', 'Sage Mist', null],
  ['Cursed Tuesday', 'teal_deer', 'Feral Pistachio', 'pistachio_enjoyer'],
  ['Damp Sock', 'moss_and_moths', 'Lukewarm Toast', 'sleepy_owl'],
];

const court = (): CourtView => {
  const colours = plateColours(plate);
  const duels: DuelView[] = [];
  for (let k = 0; k < Math.min(DUELS_PER_PLATE, votes.length + 1); k++) {
    const [a, by, b, byB] = DUEL_NAMES[k] ?? ['Cosy Moth', null, 'Sage Mist', null];
    const vote = votes[k] ?? null;
    duels.push({
      hex: colours[(k * 4 + 1) % colours.length] ?? plate.featured,
      sides: [
        { name: a, by },
        { name: b, by: byB },
      ],
      vote,
      agreement: vote === null ? null : k === 0 ? { agreed: 0, others: 0 } : { agreed: 7, others: 11 },
    });
  }
  return {
    type: 'court',
    plate: plate.number,
    open: picks.length === ROUND_COUNT,
    nameable: colours,
    colour,
    draw: redrawn ? 1 : 0,
    hand: colour === null ? [] : drawHand(plate.number, USER, redrawn ? 1 : 0),
    mine,
    duels,
    duelsMax: DUELS_PER_PLATE,
  };
};

const atlas = (): AtlasResponse => {
  const names = ['Feral Pistachio', 'Cursed Tuesday', 'Questionable Screensaver', 'Damp Sock', 'Smol Comet'];
  const entries = plateColours(plate)
    .slice(0, names.length)
    .map((hex, i) => ({
      hex,
      name: names[i] ?? 'Cosy Moth',
      by: ['gouache_gal', 'teal_deer', 'a_very_long_username_indeed', 'moss_and_moths', 'x'][i] ?? 'x',
      plate: plate.number - i - 1,
      date: plate.date,
    }));
  return { type: 'atlas', entries, count: entries.length };
};

const field = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined;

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
      yesterday: {
        plate: plate.number - 1,
        name: 'Weathered Driftwood',
        by: 'gouache_gal',
        hex: '#8FA3A8',
        commentId: 't1_y',
        byMod: false,
        date: plate.date,
      },
      shared: null,
      lastName: {
        name: 'Questionable Screensaver',
        hex: '#B5A0C8',
        permalink: '/r/Culori_dev/comments/x/_/y/',
        source: 'cards',
        wins: 9,
        duels: 12,
      },
    };
  if (path === '/api/court') return court();
  if (path === '/api/court/spin') {
    colour = plateColours(plate)[3] ?? plate.featured;
    return court();
  }
  if (path === '/api/court/redraw') {
    redrawn = true;
    return court();
  }
  if (path === '/api/court/name') {
    const hand = drawHand(plate.number, USER, redrawn ? 1 : 0);
    const cards = field(body, 'cards');
    const [a, b] = Array.isArray(cards) ? cards.map((w) => hand.find((c) => c.word === w)) : [];
    const typed = field(body, 'name');
    const name = a !== undefined && b !== undefined ? cardName(a, b) : typeof typed === 'string' ? typed : 'Cosy Moth';
    mine = {
      name,
      hex: colour ?? plate.featured,
      permalink: '/r/Culori_dev/comments/x/_/z/',
      source: field(body, 'source') === 'typed' ? 'typed' : 'cards',
      wins: 0,
      duels: 0,
    };
    return { type: 'court-name', status: 'posted', asApp: false, court: court() };
  }
  if (path === '/api/court/vote') {
    const k = field(body, 'duel');
    const pick = field(body, 'pick');
    if (k === votes.length && (pick === 0 || pick === 1)) votes = [...votes, pick];
    return court();
  }
  if (path === '/api/atlas') return atlas();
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
  if (path.startsWith('/api/leaderboard?tab=namers'))
    return {
      type: 'board',
      tab: 'namers',
      plate: plate.number,
      monday: plate.date,
      weekPlates: 1,
      of: 3,
      rows: [
        { name: 'gouache_gal', avatar: null, disc: '#C58A6B', streak: 4, rank: 1, points: 3, ms: 0, plays: 41 },
        { name: 'a_very_long_username_indeed', avatar: null, disc: '#6B9AC5', streak: 0, rank: 2, points: 1, ms: 0, plays: 17 },
        { name: 'teal_deer', avatar: null, disc: '#7BC5A0', streak: 12, rank: 3, points: 0, ms: 0, plays: 1 },
      ],
      fastest: null,
      finale: null,
      you: { name: 'harness', avatar: null, disc: '#9AA0A6', streak: 3, rank: null, points: 0, ms: 0, plays: 0, hidden: false, best: 5 },
    };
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
    colour = null;
    redrawn = false;
    mine = null;
    votes = [];
    res.end('ok');
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    let raw = '';
    req.on('data', (c: Buffer) => (raw += c.toString()));
    req.on('end', () => {
      const body: unknown = raw === '' ? null : JSON.parse(raw);
      res.setHeader('content-type', 'application/json');
      res.end(json(api(url.pathname + url.search, body)));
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
