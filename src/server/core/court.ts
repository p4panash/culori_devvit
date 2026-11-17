/**
 * Name Court (PLAN §9.42, §9.43): one step on the result card. The spin
 * lands on one of today's colours with no crowned name; a hand of five
 * cards (one redraw) or the blank card makes a name, posted as a comment by
 * the player; three duels per player per plate ("Which fits?") rank the
 * names, each answered with the share of earlier judges who agreed.
 *
 * Everything a player is dealt is stored in `court:{n}:{userId}` the first
 * time it is dealt: the spin's colour, the redraw, and each duel, served
 * one at a time once the previous one is judged. A reload or a second view
 * reads them back, so it can't farm a new colour, hand or duel.
 *
 * The duels are open to every player who finished the run, whether or not
 * they posted a name: Devvit's rules forbid making commenting a condition
 * of using the app (§9.43).
 */
import { redis } from '@devvit/web/server';
import type {
  AtlasResponse,
  CourtNameRequest,
  CourtView,
  DuelSide,
  DuelView,
  NameSource,
} from '../../shared/api';
import { deltaEOKHex } from '../../shared/color/oklab';
import { DUELS_PER_PLATE, colourId, plateColours } from '../../shared/court';
import { cardName, drawHand } from '../../shared/deck';
import { plateClosesAt } from '../../shared/engine/calendar';
import { NAME_ERRORS, normaliseName } from '../../shared/names';
import { NAMED_COLORS } from '../../shared/palette';
import { createRng, shuffle } from '../../shared/rng';
import type { Plate } from '../../shared/types';
import type { CommentPort } from './comments';
import { keys } from './keys';
import {
  allCrowns,
  countDuel,
  crownFor,
  myEntry,
  myNameOf,
  readEntry,
  suggestName,
} from './names';
import { RunError, getRun } from './runs';

/** Court and pair hashes expire like runs, 60 days after the last write. */
const KEEP_SECONDS = 60 * 24 * 3600;
/** Names read per colour when serving a duel. */
const SERVE_SCAN = 50;
/** Atlas entries per read. */
export const ATLAS_PAGE = 120;

type User = { userId: string; username: string };

/** A duel as stored: two side ids (comment, `pool:{i}`, `crown:{colour}`). */
type Served = { a: string; b: string; colour: string };

const parseServed = (raw: string | undefined): Served | null => {
  const [a, b, colour] = (raw ?? '').split(',');
  return a && b && colour ? { a, b, colour } : null;
};

const pairOf = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const isOpen = (plate: Plate, nowMs: number): boolean => nowMs < plateClosesAt(plate.date);

/** Today's colours with no crown yet: the spin's stops. */
const nameable = async (plate: Plate): Promise<string[]> => {
  const out: string[] = [];
  for (const hex of plateColours(plate)) {
    if ((await crownFor(hex)) === null) out.push(hex);
  }
  return out;
};

// ---------------------------------------------------------------- sides

type Side = { id: string; name: string; norm: string; by: string | null };

/** Palette and crowned names nearest a colour, for quiet colours (§9.42). */
const fillIns = (hex: string, crowns: Awaited<ReturnType<typeof allCrowns>>): Side[] =>
  [
    ...NAMED_COLORS.map((c, i) => ({ id: `pool:${i}`, name: c.name, by: null, hex: c.hex })),
    ...crowns
      .filter((c) => colourId(c.hex) !== colourId(hex))
      .map((c) => ({ id: `crown:${colourId(c.hex)}`, name: c.name, by: c.by, hex: c.hex })),
  ]
    .map((s) => ({ ...s, dE: deltaEOKHex(hex, s.hex), norm: normaliseName(s.name) }))
    .sort((x, y) => x.dE - y.dE)
    .map(({ id, name, by, norm }) => ({ id, name, by, norm }));

/** A side as shown now: a deleted or disqualified name reads as removed. */
const resolveSide = async (id: string): Promise<DuelSide> => {
  if (id.startsWith('t1_')) {
    const e = await readEntry(id);
    return e === null || e.disqualified
      ? { name: 'Removed name', by: null }
      : { name: e.text, by: e.username };
  }
  if (id.startsWith('pool:')) {
    const c = NAMED_COLORS[Number(id.slice(5))];
    return { name: c?.name ?? 'Unnamed', by: null };
  }
  const c = await crownFor(id.slice(6));
  return c === null ? { name: 'Removed name', by: null } : { name: c.name, by: c.by };
};

// ---------------------------------------------------------------- serving

type Candidate = Side & { hex: string; duels: number };

const candidatesFor = async (plate: Plate, hex: string, userId: string): Promise<Candidate[]> => {
  const ids = await redis.zRange(keys.namesFor(plate.number, colourId(hex)), 0, SERVE_SCAN - 1, {
    by: 'rank',
  });
  const out: Candidate[] = [];
  for (const { member } of ids) {
    const e = await readEntry(member);
    if (e === null || e.disqualified || e.userId === userId) continue;
    out.push({
      id: e.commentId,
      name: e.text,
      norm: normaliseName(e.text),
      by: e.username,
      hex,
      duels: e.duels,
    });
  }
  return out;
};

/**
 * Picks duel `k` for this player: the least-judged name (not their own) on
 * a colour they haven't judged yet, against the least-judged other name
 * for that colour, or, when it has none, the nearest palette or crowned
 * name. With no player names at all, two fill-ins on one of today's
 * colours, so a duel is always available. Never a pair already judged.
 */
export const serveDuel = async (
  plate: Plate,
  userId: string,
  k: number,
  served: readonly Served[]
): Promise<Served | null> => {
  const rng = createRng(`duel:${plate.number}:${userId}:${k}`);
  const judged = new Set(served.map((d) => pairOf(d.a, d.b)));
  const used = new Set(served.map((d) => d.colour));
  const colours = await nameable(plate);
  if (colours.length === 0) return null;
  const crowns = await allCrowns();
  const all = (await Promise.all(colours.map((hex) => candidatesFor(plate, hex, userId)))).flat();
  const weight = new Map(
    all.map((c) => [c.id, c.duels + (used.has(colourId(c.hex)) ? 1000 : 0) + rng() * 0.5])
  );
  const by = (x: Candidate, y: Candidate) => (weight.get(x.id) ?? 0) - (weight.get(y.id) ?? 0);
  const sides = (a: Side, b: Side, hex: string): Served =>
    rng() < 0.5
      ? { a: a.id, b: b.id, colour: colourId(hex) }
      : { a: b.id, b: a.id, colour: colourId(hex) };

  for (const first of [...all].sort(by)) {
    const rival = all
      .filter(
        (o) =>
          o.hex === first.hex &&
          o.id !== first.id &&
          o.norm !== first.norm &&
          !judged.has(pairOf(first.id, o.id))
      )
      .sort(by)[0];
    if (rival !== undefined) return sides(first, rival, first.hex);
    const fill = fillIns(first.hex, crowns).find(
      (f) => f.norm !== first.norm && !judged.has(pairOf(first.id, f.id))
    );
    if (fill !== undefined) return sides(first, fill, first.hex);
  }

  const fresh = colours.filter((hex) => !used.has(colourId(hex)));
  const pool = shuffle(rng, fresh.length > 0 ? fresh : colours);
  for (const hex of pool) {
    const fills = fillIns(hex, crowns);
    for (let i = 0; i < fills.length; i++) {
      for (let j = i + 1; j < Math.min(fills.length, i + 4); j++) {
        const a = fills[i];
        const b = fills[j];
        if (a && b && a.norm !== b.norm && !judged.has(pairOf(a.id, b.id))) {
          return sides(a, b, hex);
        }
      }
    }
  }
  return null;
};

// ---------------------------------------------------------------- reading

const servedOf = (h: Record<string, string>): Served[] => {
  const out: Served[] = [];
  for (let k = 0; k < DUELS_PER_PLATE; k++) {
    const d = parseServed(h[`d${k}`]);
    if (d === null) break;
    out.push(d);
  }
  return out;
};

const voteOf = (raw: string | undefined): 0 | 1 | null =>
  raw === '0' ? 0 : raw === '1' ? 1 : null;

const duelView = async (d: Served, k: number, h: Record<string, string>): Promise<DuelView> => {
  const [a, b] = await Promise.all([resolveSide(d.a), resolveSide(d.b)]);
  const [agreed, others] = (h[`a${k}`] ?? '').split(',').map(Number);
  return {
    hex: `#${d.colour}`,
    sides: [a, b],
    vote: voteOf(h[`v${k}`]),
    agreement:
      agreed === undefined || others === undefined || !Number.isFinite(agreed + others)
        ? null
        : { agreed, others },
  };
};

/**
 * The court as this player sees it. When the court is open and every duel
 * served so far is judged, the next one is served and stored.
 */
export const readCourt = async (plate: Plate, userId: string, nowMs: number): Promise<CourtView> => {
  const n = plate.number;
  const key = keys.court(n, userId);
  const [h, run, stops, entry] = await Promise.all([
    redis.hGetAll(key),
    getRun(plate, userId),
    nameable(plate),
    myEntry(n, userId),
  ]);
  const open = isOpen(plate, nowMs) && run?.done === true;
  const served = servedOf(h);
  const allJudged = served.every((_, k) => h[`v${k}`] !== undefined);
  if (open && allJudged && served.length < DUELS_PER_PLATE) {
    const next = await serveDuel(plate, userId, served.length, served);
    if (next !== null) {
      const field = `d${served.length}`;
      await redis.hSetNX(key, field, `${next.a},${next.b},${next.colour}`);
      await redis.expire(key, KEEP_SECONDS);
      const stored = parseServed(await redis.hGet(key, field));
      if (stored !== null) served.push(stored);
    }
  }
  const draw = h.redrawn === undefined ? 0 : 1;
  return {
    type: 'court',
    plate: n,
    open,
    nameable: stops,
    colour: h.colour === undefined ? null : `#${h.colour}`,
    draw,
    hand: h.colour === undefined ? [] : drawHand(n, userId, draw),
    mine: entry === null ? null : myNameOf(entry, plate),
    duels: await Promise.all(served.map((d, k) => duelView(d, k, h))),
    duelsMax: DUELS_PER_PLATE,
  };
};

const mustBeOpen = async (plate: Plate, userId: string, nowMs: number): Promise<void> => {
  if (!isOpen(plate, nowMs)) throw new RunError(409, NAME_ERRORS.closed);
  const run = await getRun(plate, userId);
  if (run?.done !== true) throw new RunError(409, 'Finish the plate first');
};

// ---------------------------------------------------------------- actions

/** The spin: lands once per player per plate, on a colour with no crown. */
export const spin = async (plate: Plate, userId: string, nowMs: number): Promise<CourtView> => {
  await mustBeOpen(plate, userId, nowMs);
  const key = keys.court(plate.number, userId);
  if ((await redis.hGet(key, 'colour')) === undefined) {
    const stops = await nameable(plate);
    const rng = createRng(`spin:${plate.number}:${userId}`);
    const hex = stops[Math.floor(rng() * stops.length)];
    if (hex === undefined) throw new RunError(409, 'Every colour today already has a name');
    await redis.hSetNX(key, 'colour', colourId(hex));
    await redis.expire(key, KEEP_SECONDS);
  }
  return readCourt(plate, userId, nowMs);
};

/** The one redraw, before a name is posted. */
export const redraw = async (plate: Plate, userId: string, nowMs: number): Promise<CourtView> => {
  await mustBeOpen(plate, userId, nowMs);
  const key = keys.court(plate.number, userId);
  if ((await redis.hGet(key, 'colour')) === undefined) throw new RunError(409, NAME_ERRORS.spin);
  if ((await myEntry(plate.number, userId)) !== null) throw new RunError(409, NAME_ERRORS.once);
  await redis.hSetNX(key, 'redrawn', '1');
  return readCourt(plate, userId, nowMs);
};

export type CourtNameResult =
  | { status: 'posted'; court: CourtView; asApp: boolean }
  | { status: 'rejected'; message: string };

const isCourtNameRequest = (v: unknown): v is CourtNameRequest => {
  if (typeof v !== 'object' || v === null) return false;
  const source: unknown = Reflect.get(v, 'source');
  if (source === 'typed') return typeof Reflect.get(v, 'name') === 'string';
  const cards: unknown = Reflect.get(v, 'cards');
  return (
    source === 'cards' &&
    Array.isArray(cards) &&
    cards.length === 2 &&
    cards.every((c) => typeof c === 'string')
  );
};

/**
 * Posts the player's name for the spin's colour: two cards from their
 * current hand, or typed on the blank card. Card names are built here from
 * the stored hand, never taken from the client as text.
 */
export const nameColour = async (
  port: CommentPort,
  plate: Plate,
  postId: string,
  user: User,
  body: unknown,
  nowMs: number
): Promise<CourtNameResult> => {
  await mustBeOpen(plate, user.userId, nowMs);
  if (!isCourtNameRequest(body)) throw new RunError(400, 'Pick two cards or type a name');
  const colour = await redis.hGet(keys.court(plate.number, user.userId), 'colour');
  if (colour === undefined) return { status: 'rejected', message: NAME_ERRORS.spin };
  let raw: string;
  let source: NameSource;
  if (body.source === 'cards') {
    const redrawn = await redis.hGet(keys.court(plate.number, user.userId), 'redrawn');
    const hand = drawHand(plate.number, user.userId, redrawn === undefined ? 0 : 1);
    const [a, b] = body.cards.map((w) => hand.find((c) => c.word === w));
    if (a === undefined || b === undefined || a === b) {
      return { status: 'rejected', message: NAME_ERRORS.hand };
    }
    raw = cardName(a, b);
    source = 'cards';
  } else {
    raw = body.name;
    source = 'typed';
  }
  const r = await suggestName(port, plate, postId, user, raw, `#${colour}`, source, nowMs);
  if (r.status === 'rejected') return r;
  return { status: 'posted', asApp: r.asApp, court: await readCourt(plate, user.userId, nowMs) };
};

/**
 * Judges duel `k`. The first vote on it stands; a repeat changes nothing.
 * The agreement is read before this vote is added, so it counts only the
 * players who judged the pair before you.
 */
export const voteDuel = async (
  plate: Plate,
  userId: string,
  body: unknown,
  nowMs: number
): Promise<CourtView> => {
  await mustBeOpen(plate, userId, nowMs);
  const k = typeof body === 'object' && body !== null ? Reflect.get(body, 'duel') : null;
  const pick = typeof body === 'object' && body !== null ? Reflect.get(body, 'pick') : null;
  if (typeof k !== 'number' || !Number.isInteger(k) || (pick !== 0 && pick !== 1)) {
    throw new RunError(400, 'Pick one of the two names');
  }
  const key = keys.court(plate.number, userId);
  const d = parseServed(await redis.hGet(key, `d${k}`));
  if (d === null) throw new RunError(400, 'No such duel');
  if ((await redis.hSetNX(key, `v${k}`, String(pick))) === 1) {
    const [winner, loser] = pick === 0 ? [d.a, d.b] : [d.b, d.a];
    const pair = keys.pair(plate.number, d.a, d.b);
    const before = await redis.hGetAll(pair);
    const others = Object.values(before).reduce((s, v) => s + Number(v), 0);
    const agreed = Number(before[winner] ?? 0);
    await redis.hIncrBy(pair, winner, 1);
    await redis.expire(pair, KEEP_SECONDS);
    await redis.hSet(key, { [`a${k}`]: `${agreed},${others}` });
    await countDuel(winner, loser);
  }
  return readCourt(plate, userId, nowMs);
};

// ---------------------------------------------------------------- atlas

/** The Colour Atlas: every crowned colour, newest plate first. */
export const readAtlas = async (): Promise<AtlasResponse> => {
  const [ids, count] = await Promise.all([
    redis.zRange(keys.atlas, 0, ATLAS_PAGE - 1, { by: 'rank', reverse: true }),
    redis.zCard(keys.atlas),
  ]);
  const crowns = await Promise.all(ids.map((r) => crownFor(r.member)));
  const entries = crowns
    .filter((c) => c !== null)
    .map((c) => ({ hex: c.hex, name: c.name, by: c.by, plate: c.plate, date: c.date }));
  return { type: 'atlas', entries, count };
};
