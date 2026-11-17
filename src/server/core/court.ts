/**
 * Naming (PLAN §9.42–§9.47): one step on the result card. A spin on the hue
 * ring lands on one of today's colours the player got right, and they name
 * it in a typed name, posted as a comment by the player. A colour that already has a crown can be named
 * again; the new name takes the crown at rollover only with more upvotes
 * than the crown's comment has then. One name per player per plate.
 *
 * (Name Court's spin, word cards and duels were built on 17 Nov and
 * dropped the same day as more than naming needs, §9.44 and §9.46.)
 */
import { redis } from '@devvit/web/server';
import type { AtlasResponse, CourtColour, CourtView } from '../../shared/api';
import { plateColours, poolName } from '../../shared/court';
import { plateClosesAt } from '../../shared/engine/calendar';
import { NAME_ERRORS } from '../../shared/names';
import { createRng } from '../../shared/rng';
import type { Plate } from '../../shared/types';
import type { CommentPort } from './comments';
import { keys } from './keys';
import { crownFor, crownVotes, myEntry, myNameOf, suggestName } from './names';
import { RunError, getRun } from './runs';

/** Atlas entries per read. */
export const ATLAS_PAGE = 120;

type User = { userId: string; username: string };

/** Hexes of the rounds this run got right, upper case. */
const litColours = async (plate: Plate, userId: string): Promise<Set<string>> => {
  const run = await getRun(plate, userId);
  const lit = new Set<string>();
  run?.picks.forEach((p, i) => {
    const r = plate.rounds[i];
    const hex = r?.choices[r.answer]?.hex.toUpperCase();
    if (r !== undefined && hex !== undefined && p.choice === r.answer) lit.add(hex);
  });
  return lit;
};

/**
 * The spin's colour: one of the colours this run got right, picked by a
 * seed of the plate and the player, so a reload or a second view lands on
 * the same one. Null when the run got none right.
 */
export const spinColour = (plate: Plate, userId: string, lit: Set<string>): string | null => {
  const stops = plateColours(plate).filter((hex) => lit.has(hex));
  const rng = createRng(`spin:${plate.number}:${userId}`);
  return stops[Math.floor(rng() * stops.length)] ?? null;
};

const isOpen = async (plate: Plate, userId: string, nowMs: number): Promise<boolean> =>
  nowMs < plateClosesAt(plate.date) && (await getRun(plate, userId))?.done === true;

/** Today's colours for this player: lit or not, and each one's crown. */
export const readCourt = async (
  port: CommentPort,
  plate: Plate,
  userId: string,
  nowMs: number
): Promise<CourtView> => {
  const [lit, open, entry] = await Promise.all([
    litColours(plate, userId),
    isOpen(plate, userId, nowMs),
    myEntry(plate.number, userId),
  ]);
  const colours = await Promise.all(
    plateColours(plate).map(async (hex): Promise<CourtColour> => {
      const held = await crownFor(hex);
      const votes = held === null ? null : await crownVotes(port, held.commentId);
      return {
        hex,
        lit: lit.has(hex),
        pool: poolName(plate, hex),
        crown:
          held === null || votes === null || !Number.isFinite(votes)
            ? null
            : { name: held.name, by: held.by, votes, plate: held.plate },
      };
    })
  );
  return {
    type: 'court',
    plate: plate.number,
    open,
    colour: spinColour(plate, userId, lit),
    colours,
    mine: entry === null ? null : await myNameOf(entry, plate),
  };
};

export type CourtNameResult =
  | { status: 'posted'; court: CourtView; asApp: boolean }
  | { status: 'rejected'; message: string };

const textField = (body: unknown, name: string): string | null => {
  if (typeof body !== 'object' || body === null) return null;
  const v: unknown = Reflect.get(body, name);
  return typeof v === 'string' ? v : null;
};

/**
 * Posts the player's name for the spin's colour, as a
 * top-level comment by the player.
 */
export const nameColour = async (
  port: CommentPort,
  plate: Plate,
  postId: string,
  user: User,
  body: unknown,
  nowMs: number
): Promise<CourtNameResult> => {
  if (!(await isOpen(plate, user.userId, nowMs))) {
    throw new RunError(
      409,
      nowMs < plateClosesAt(plate.date) ? 'Finish the plate first' : NAME_ERRORS.closed
    );
  }
  const hex = textField(body, 'hex')?.toUpperCase() ?? null;
  const name = textField(body, 'name');
  if (hex === null || name === null) throw new RunError(400, 'Need a colour and a name');
  if (hex !== spinColour(plate, user.userId, await litColours(plate, user.userId))) {
    return { status: 'rejected', message: NAME_ERRORS.spun };
  }
  const r = await suggestName(port, plate, postId, user, name, hex, nowMs);
  if (r.status === 'rejected') return r;
  return {
    status: 'posted',
    asApp: r.asApp,
    court: await readCourt(port, plate, user.userId, nowMs),
  };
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
