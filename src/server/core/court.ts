/**
 * Name Court (PLAN §9.42–§9.44): one naming step on the result card. The
 * spin lands on one of today's colours with no crowned name; a hand of
 * five cards (one redraw) or the blank card makes a name, posted as a
 * comment by the player. Comment upvotes crown it at rollover. (Three
 * duels per player were built and then dropped on 17 Nov as too much,
 * §9.44.)
 *
 * The spin's colour and the redraw are stored in `court:{n}:{userId}` the
 * first time, so a reload or a second view can't farm a new colour or hand.
 */
import { redis } from '@devvit/web/server';
import type { AtlasResponse, CourtNameRequest, CourtView, NameSource } from '../../shared/api';
import { colourId, plateColours } from '../../shared/court';
import { cardName, drawHand } from '../../shared/deck';
import { plateClosesAt } from '../../shared/engine/calendar';
import { NAME_ERRORS } from '../../shared/names';
import { createRng } from '../../shared/rng';
import type { Plate } from '../../shared/types';
import type { CommentPort } from './comments';
import { keys } from './keys';
import { crownFor, myEntry, myNameOf, suggestName } from './names';
import { RunError, getRun } from './runs';

/** Court hashes expire like runs, 60 days after the last write. */
const KEEP_SECONDS = 60 * 24 * 3600;
/** Atlas entries per read. */
export const ATLAS_PAGE = 120;

type User = { userId: string; username: string };

const isOpen = (plate: Plate, nowMs: number): boolean => nowMs < plateClosesAt(plate.date);

/** Today's colours with no crown yet: the spin's stops. */
const nameable = async (plate: Plate): Promise<string[]> => {
  const out: string[] = [];
  for (const hex of plateColours(plate)) {
    if ((await crownFor(hex)) === null) out.push(hex);
  }
  return out;
};

// ---------------------------------------------------------------- reading

/** The court as this player sees it. */
export const readCourt = async (plate: Plate, userId: string, nowMs: number): Promise<CourtView> => {
  const n = plate.number;
  const [h, run, stops, entry] = await Promise.all([
    redis.hGetAll(keys.court(n, userId)),
    getRun(plate, userId),
    nameable(plate),
    myEntry(n, userId),
  ]);
  const draw = h.redrawn === undefined ? 0 : 1;
  return {
    type: 'court',
    plate: n,
    open: isOpen(plate, nowMs) && run?.done === true,
    nameable: stops,
    colour: h.colour === undefined ? null : `#${h.colour}`,
    draw,
    hand: h.colour === undefined ? [] : drawHand(n, userId, draw),
    mine: entry === null ? null : await myNameOf(entry, plate),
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
