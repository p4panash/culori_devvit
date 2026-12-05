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
import { gzipSync } from 'node:zlib';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { EPOCH } from '../../src/shared/config';
import {
  addDays,
  plateClosesAt,
} from '../../src/shared/engine/calendar';
import { generatePlate } from '../../src/shared/engine/plate';
import { demoFinale } from '../../src/shared/engine/week';
import { isBossDay, scoreRun } from '../../src/shared/engine/scoring';
import {
  tipKindFor,
  type AtlasResponse,
  type CourtView,
  type MyName,
  type RunView,
  type StoredPick,
} from '../../src/shared/api';
import { plateColours, poolName } from '../../src/shared/court';
import type { Plate } from '../../src/shared/types';
import type { VoteResponse } from '../../src/shared/api';
import { THEMES } from '../../src/shared/themes';
import { flairFg } from '../../src/shared/flair';
import { MIX_ID, candidateView, daySwatches } from '../../src/shared/vote';

const ROOT = resolve('dist/client');
const PORT = Number(process.env.PORT ?? '5199');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

/**
 * The first match round's goal as a player-named colour (§9.71), with a
 * long name and author so the tag under "Match this colour" is tested at
 * its widest.
 */
const withNamer = (p: Plate): Plate => {
  const i = p.rounds.findIndex((r) => r.kind === 'match');
  return {
    ...p,
    rounds: p.rounds.map((r, j) =>
      j === i && r.kind === 'match'
        ? { ...r, goalName: 'Last Light Over the Harbour', goalBy: 'a_rather_long_username_42' }
        : r
    ),
  };
};

let plate: Plate = withNamer(generatePlate(EPOCH));
let picks: StoredPick[] = [];
/** First-miss captions claimed, as the server's `tip:{kind}` fields. */
let tips = new Set<string>();
let started = false;
/** `?late=1` on reset: an old plate's post, closed; runs don't count (§9.72). */
let late = false;

// Naming (§9.46): one fake player's name; one colour already crowned.
let mine: MyName | null = null;
/** `?crown=0` on reset: the spin's colour has no crown, so its pool name shows. */
let crownSpun = true;
/** Hide me on the boards (§9.51): two players, you first unless hidden. */
let lbHidden = false;
/** `?solo=1` on reset: you are the only player on the boards. */
let lbSolo = false;
/** `?prologue=1` on reset: this player is a first-timer (§9.55). */
let prologueOn = false;
/** `?out=1` on reset, or `/harness/login`: logged out until then (M12). */
let loggedOut = false;
let migrateCalls = 0;
/** `?flair=1` on reset: a flair is earned and not yet asked (M10). */
let flairState: 'none' | 'unasked' | 'on' | 'off' = 'none';
const flairView = () =>
  flairState === 'none'
    ? null
    : { state: flairState, text: '100 days · 12 Sunday plates', bg: plate.featured, fg: flairFg(plate.featured) };
const court = (): CourtView => {
  const lit = new Set(
    picks.flatMap((p, i) => {
      const r = plate.rounds[i];
      const hex = r?.choices[r.answer]?.hex.toUpperCase();
      return r !== undefined && hex !== undefined && p.choice === r.answer ? [hex] : [];
    })
  );
  // The spin lands on the first colour you got right, and it is crowned
  // with a long name on purpose: the line under the wheel keeps to one line.
  const spun = plateColours(plate).find((h) => lit.has(h)) ?? null;
  return {
    type: 'court',
    plate: plate.number,
    open: picks.length === plate.rounds.length,
    colour: spun,
    colours: plateColours(plate).map((hex) => ({
      hex,
      lit: lit.has(hex),
      pool: poolName(plate, hex),
      crown:
        hex === spun && crownSpun
          ? { name: 'Questionable Screensaver', by: 'a_very_long_username_indeed', votes: 12, plate: plate.number - 3 }
          : null,
    })),
    mine,
  };
};

// The colour vote (§9.62): open or locked, and this player's vote.
let voteStatus: 'open' | 'locked' | 'none' = 'open';
let voteMine: string | null = null;
const VOTE_IDS = ['sunflower', 'pop80s', 'seaglass', 'random', 'mix'];
const VOTE_TALLY: Record<string, number> = { sunflower: 18, pop80s: 31, seaglass: 22, random: 9, mix: 20 };
const VOTE_MONDAY = '2026-12-07';
const voteLink = () =>
  voteStatus === 'none'
    ? null
    : { monday: VOTE_MONDAY, status: voteStatus, permalink: null, mine: voteMine };
const vote = (): VoteResponse => {
  const tally = { ...VOTE_TALLY };
  if (voteMine !== null) tally[voteMine] = (tally[voteMine] ?? 0) + 1;
  const locked = voteStatus === 'locked';
  return {
    type: 'vote',
    monday: VOTE_MONDAY,
    status: voteStatus === 'none' ? 'preparing' : voteStatus,
    candidates: VOTE_IDS.flatMap((id) => {
      const c = candidateView(id);
      return c === null ? [] : [c];
    }),
    mine: voteMine,
    tally: locked || voteMine !== null ? tally : null,
    total: Object.values(tally).reduce((a, b) => a + b, 0),
    winner: locked ? MIX_ID : null,
    // A long theme name on purpose: the day's row keeps to one line.
    days: locked
      ? ['sunflower', 'night', 'autumn', 'pop80s'].map((id) => {
          const t = THEMES.find((x) => x.id === id);
          return { name: t?.name ?? id, swatches: daySwatches(t?.colours.map((c) => c.hex) ?? []) };
        })
      : [],
    startsWith: 15,
    locksAt: Date.parse('2026-12-06T20:00:00Z'),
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

/**
 * The week view (§9.54): days before the plate's are real (built once),
 * the plate's own day is real once the run is done, later days are demos.
 */
const weekPlates = new Map<string, Plate>();
const week = () => {
  const monday = addDays(plate.date, -plate.weekday);
  const done = picks.length === plate.rounds.length;
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const real = date < plate.date || (date === plate.date && done);
    let round = null;
    if (real) {
      const p = date === plate.date ? plate : (weekPlates.get(date) ?? generatePlate(date));
      weekPlates.set(date, p);
      const r = p.rounds[p.rounds.length - 1];
      round = r?.kind === 'harmony' ? r : null;
    } else {
      round = demoFinale(date);
    }
    return { date, weekday: i, today: date === plate.date, real, round };
  });
  return { type: 'week', monday, shape: plate.shape, days };
};

const view = (): RunView => {
  const s = scoreRun(
    picks.map((p, i) => ({
      correct: p.choice === plate.rounds[i]?.answer,
      ms: p.ms,
    })),
    plate.rounds.length,
    isBossDay(plate)
  );
  const done = picks.length === plate.rounds.length;
  return {
    started,
    done,
    picks,
    score: s.score,
    lit: s.lit,
    ms: s.ms,
    multiplierTenths: 10,
    onTime: !late,
    standing: done ? { rank: 1, of: 1 } : null,
    bossBonus: s.bossBonus,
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
      closesAt: late ? Date.now() - 3_600_000 : plateClosesAt(plate.date),
      serverNow: Date.now(),
      user: loggedOut ? null : { userId: 't2_harness', username: 'harness' },
      run: !loggedOut && started ? view() : null,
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
      prologue: prologueOn && !started,
      vote: voteLink(),
      flair: flairView(),
      lastName: {
        name: 'Questionable Screensaver',
        hex: '#B5A0C8',
        permalink: '/r/Culori_dev/comments/x/_/y/',
        crowned: true,
      },
    };
  if (path === '/api/flair') {
    const on: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'on') : undefined;
    if (typeof on === 'boolean' && flairState !== 'none') flairState = on ? 'on' : 'off';
    return { type: 'flair', flair: flairView(), applied: true };
  }
  if (path === '/api/court') return court();
  if (path === '/api/court/name') {
    const hex = field(body, 'hex');
    const name = field(body, 'name');
    mine = {
      name: typeof name === 'string' ? name : 'Cosy Moth',
      hex: typeof hex === 'string' ? hex : plate.featured,
      permalink: '/r/Culori_dev/comments/x/_/z/',
      crowned: false,
    };
    return { type: 'court-name', status: 'posted', asApp: false, court: court() };
  }
  if (path === '/api/atlas') return atlas();
  if (path.startsWith('/api/vote')) {
    if (body !== null && voteStatus === 'open') {
      const c = field(body, 'candidate');
      if (typeof c === 'string' && VOTE_IDS.includes(c)) voteMine = c;
    }
    return vote();
  }
  if (path === '/api/run/migrate') {
    migrateCalls++;
    if (!started && typeof body === 'object' && body !== null) {
      const sent: unknown = Reflect.get(body, 'picks');
      if (Array.isArray(sent)) {
        picks = sent.flatMap((p: unknown) =>
          typeof p === 'object' && p !== null
            ? [{ choice: Number(Reflect.get(p, 'choice')), ms: Number(Reflect.get(p, 'ms')) }]
            : []
        );
        started = true;
        return { type: 'migrate', status: 'migrated', run: view() };
      }
    }
    return { type: 'migrate', status: 'kept', run: view() };
  }
  if (loggedOut && path.startsWith('/api/run/')) return { type: 'error', message: 'Log in first' };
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
        { name: 'gouache_gal', avatar: null, disc: '#C58A6B', streak: 4, rank: 1, points: 3, ms: 0, plays: 11 },
        { name: 'a_very_long_username_indeed', avatar: null, disc: '#6B9AC5', streak: 0, rank: 2, points: 1, ms: 0, plays: 7 },
        { name: 'teal_deer', avatar: null, disc: '#7BC5A0', streak: 12, rank: 3, points: 0, ms: 0, plays: 1 },
      ],
      fastest: null,
      finale: null,
      you: { name: 'harness', avatar: null, disc: '#9AA0A6', streak: 3, rank: null, points: 0, ms: 0, plays: 0, hidden: false, best: 5 },
    };
  if (path === '/api/leaderboard/hide') {
    lbHidden = field(body, 'hidden') === true;
    return { type: 'hide', hidden: lbHidden };
  }
  if (path.startsWith('/api/leaderboard')) {
    const tab = new URLSearchParams(path.split('?')[1] ?? '').get('tab');
    const me = { name: 'harness', avatar: null, disc: '#9AA0A6', streak: 3, points: 900, ms: 61_000, plays: 1 };
    // A worn flair, long on purpose: it shrinks before the streak wraps (§9.81).
    const other = {
      name: 'gouache_gal',
      avatar: null,
      disc: '#C58A6B',
      streak: 4,
      points: 700,
      ms: 74_000,
      plays: 1,
      flair: { text: '100 days · 12 Sunday plates', bg: '#6f5bd0', fg: flairFg('#6f5bd0') },
    };
    const rows = (lbHidden ? (lbSolo ? [] : [other]) : lbSolo ? [me] : [me, other]).map((r, i) => ({ ...r, rank: i + 1 }));
    return {
      type: 'board',
      tab: tab === 'week' || tab === 'all' ? tab : 'today',
      plate: plate.number,
      monday: plate.date,
      weekPlates: 1,
      of: lbSolo ? 1 : 2,
      rows,
      fastest: rows[0] === undefined ? null : { name: rows[0].name, ms: rows[0].ms },
      finale: null,
      you: { ...me, rank: 1, hidden: lbHidden, best: 5 },
    };
  }
  if (path === '/api/week') return week();
  if (path === '/api/prologue') {
    prologueOn = false;
    return { type: 'ok' };
  }
  return { type: 'ok' };
};

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (url.pathname === '/harness/vote') {
    const vs = url.searchParams.get('status');
    voteStatus = vs === 'locked' || vs === 'none' ? vs : 'open';
    if (url.searchParams.get('mine') === '0') voteMine = null;
    res.end('ok');
    return;
  }
  if (url.pathname === '/harness/login') {
    loggedOut = false;
    res.end(String(migrateCalls));
    return;
  }
  if (url.pathname === '/harness/reset') {
    const date = url.searchParams.get('date') ?? EPOCH;
    plate = withNamer(generatePlate(date));
    picks = [];
    tips = new Set();
    started = false;
    mine = null;
    crownSpun = url.searchParams.get('crown') !== '0';
    lbHidden = false;
    lbSolo = url.searchParams.get('solo') === '1';
    prologueOn = url.searchParams.get('prologue') === '1';
    flairState = url.searchParams.get('flair') === '1' ? 'unasked' : 'none';
    loggedOut = url.searchParams.get('out') === '1';
    late = url.searchParams.get('late') === '1';
    migrateCalls = 0;
    const vs = url.searchParams.get('vote');
    voteStatus = vs === 'locked' || vs === 'none' ? vs : 'open';
    voteMine = null;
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
      // Compressed as Reddit serves it, so Lighthouse measures what players get.
      if (/\bgzip\b/.test(req.headers['accept-encoding'] ?? '') && /\.(js|css|html)$/.test(file)) {
        res.setHeader('content-encoding', 'gzip');
        res.end(gzipSync(data));
        return;
      }
      res.end(data);
    })
    .catch(() => {
      res.statusCode = 404;
      res.end();
    });
}).listen(PORT, () =>
  console.log(`harness on http://localhost:${PORT}/inline.html`)
);
