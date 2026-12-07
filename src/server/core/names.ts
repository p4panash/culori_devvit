/**
 * Colour names (PLAN §2.7, §9.42). A name is a top-level comment by the
 * player, so Reddit's report and removal tools apply; the app keeps an
 * index of them per plate and per colour. Since M8b a player names one of
 * today's colours they got right, crowned or not, in a typed name (§9.46).
 * Votes are the comments' upvotes.
 *
 * At rollover the tally takes each named colour of the plate that just
 * closed: its most upvoted name (earliest on ties) is crowned if the colour
 * has no crown, or if it has more upvotes than the current crown's comment
 * has now (a crown whose comment is gone always yields). Moderators
 * can crown or disqualify by hand, and a deleted comment takes its entry,
 * its text and any crown with it (`onCommentDelete`).
 */
import { redis } from '@devvit/web/server';
import type { CrownedName, MyName } from '../../shared/api';
import { colourId, plateColours, poolName } from '../../shared/court';
import { addDays, dateInfo, plateClosesAt, plateDateAt } from '../../shared/engine/calendar';
import { EPOCH } from '../../shared/config';
import { NAME_ERRORS, checkName, nameCommentText, suggestedBy, type NowName } from '../../shared/names';
import { NOT_AS_YOU } from '../../shared/share';
import type { Plate } from '../../shared/types';
import { isBannedName } from './banned';
import type { CommentInfo, CommentPort } from './comments';
import { keys } from './keys';
import { swatchUrl } from './swatch';
import { getPlate } from './plates';
import { postAsUser } from './results';

/** The tally reads every name, in parallel batches of this many. */
const TALLY_BATCH = 20;
/** Comfortably inside the 30 s request limit at hackathon scale (§9.28). */
export const TALLY_MAX = 400;
/** Namers board: crowns × this + names posted. */
export const CROWN_WEIGHT = 1_000_000;

export type Entry = {
  commentId: string;
  userId: string;
  username: string;
  text: string;
  plate: number;
  /** Upper-case `#RRGGBB`. Names from before M8b are the featured colour's. */
  hex: string | null;
  permalink: string;
  createdAt: number;
  disqualified: boolean;
};

export const readEntry = async (commentId: string): Promise<Entry | null> => {
  const h = await redis.hGetAll(keys.name(commentId));
  if (h.userId === undefined || h.text === undefined) return null;
  return {
    commentId,
    userId: h.userId,
    username: h.username ?? h.userId,
    text: h.text,
    plate: Number(h.plate),
    hex: h.colour === undefined ? null : `#${h.colour}`,
    permalink: h.permalink ?? '',
    createdAt: Number(h.createdAt ?? 0),
    disqualified: h.disqualified === '1',
  };
};

const entryHex = (e: Entry, plate: Plate): string => e.hex ?? plate.featured.toUpperCase();

/** Your name, and whether it holds its colour's crown. */
export const myNameOf = async (e: Entry, plate: Plate): Promise<MyName> => ({
  name: e.text,
  hex: entryHex(e, plate),
  permalink: e.permalink,
  crowned: (await crownFor(entryHex(e, plate)))?.commentId === e.commentId,
})

/** The player's name on a plate, or null. */
export const myEntry = async (n: number, userId: string): Promise<Entry | null> => {
  const id = await redis.hGet(keys.nameUsers(n), userId);
  return id === undefined || id === 'pending' ? null : readEntry(id);
};

// ---------------------------------------------------------------- crowns

/** A crown as stored: what the client sees, plus the namer's id. */
type CrownRecord = CrownedName & { userId: string };

const str = (v: object, k: string): boolean => typeof Reflect.get(v, k) === 'string';

const isCrownRecord = (v: unknown): v is CrownRecord =>
  typeof v === 'object' &&
  v !== null &&
  ['name', 'by', 'hex', 'commentId', 'userId', 'date'].every((k) => str(v, k)) &&
  typeof Reflect.get(v, 'plate') === 'number';

const parseCrown = (raw: string | undefined | null): CrownRecord | null => {
  if (raw === undefined || raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return isCrownRecord(v) ? v : null;
  } catch {
    return null;
  }
};

const publicCrown = (c: CrownRecord): CrownedName => ({
  plate: c.plate,
  name: c.name,
  by: c.by,
  hex: c.hex,
  commentId: c.commentId,
  byMod: c.byMod,
  date: c.date,
});

export const crownFor = async (hex: string): Promise<CrownRecord | null> =>
  parseCrown(await redis.hGet(keys.crowned, colourId(hex)));

/** Every crown. */
export const allCrowns = async (): Promise<CrownRecord[]> =>
  Object.values(await redis.hGetAll(keys.crowned))
    .map(parseCrown)
    .filter((c) => c !== null);

/** Crown JSON written before M8b (`named`, by plate) had no `userId`/`date`. */
const legacyCrown = async (n: number): Promise<CrownedName | null> => {
  const raw = await redis.hGet(keys.named, String(n));
  if (raw === undefined) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (
      typeof v !== 'object' ||
      v === null ||
      !['name', 'by', 'hex', 'commentId'].every((k) => str(v, k))
    )
      return null;
    return {
      plate: n,
      name: String(Reflect.get(v, 'name')),
      by: String(Reflect.get(v, 'by')),
      hex: String(Reflect.get(v, 'hex')),
      commentId: String(Reflect.get(v, 'commentId')),
      byMod: Reflect.get(v, 'byMod') === true,
      date: addDays(EPOCH, n - 1),
    };
  } catch {
    return null;
  }
};

/** Plate `n`'s featured colour's crown: the start screen's "Yesterday" line. */
export const getCrowned = async (n: number): Promise<CrownedName | null> => {
  const plate = await getPlate(n);
  if (plate === null) return legacyCrown(n);
  const c = await crownFor(plate.featured);
  if (c !== null && c.plate === n) return publicCrown(c);
  // Any colour on the plate can be named (M8b), so yesterday's crown is
  // often not the featured colour's (§9.90): the first crowned, in round order.
  return (await crownsOn(plate))[0] ?? legacyCrown(n);
};

/** Plate `n`'s crowns, one per colour named on it. */
export const crownsOn = async (plate: Plate): Promise<CrownedName[]> => {
  const out: CrownedName[] = [];
  for (const hex of plateColours(plate)) {
    const c = await crownFor(hex);
    if (c !== null && c.plate === plate.number) out.push(publicCrown(c));
  }
  return out;
};

const bumpNamer = async (userId: string, by: number): Promise<void> => {
  if (by === 0) return;
  const left = await redis.zIncrBy(keys.namers, userId, by);
  if (left <= 0) await redis.zRem(keys.namers, [userId]);
};

/** Crowns `e` for its colour, replacing (and debiting) any earlier crown. */
const writeCrown = async (plate: Plate, e: Entry, byMod: boolean): Promise<CrownedName> => {
  const hex = entryHex(e, plate);
  const old = await crownFor(hex);
  if (old?.commentId === e.commentId) return publicCrown(old);
  const c: CrownRecord = {
    plate: plate.number,
    name: e.text,
    by: e.username,
    hex,
    commentId: e.commentId,
    byMod,
    date: plate.date,
    userId: e.userId,
  };
  await redis.hSet(keys.crowned, { [colourId(hex)]: JSON.stringify(c) });
  await redis.zAdd(keys.atlas, { member: colourId(hex), score: plate.number });
  if (old !== null) await bumpNamer(old.userId, -CROWN_WEIGHT);
  await bumpNamer(e.userId, CROWN_WEIGHT);
  return publicCrown(c);
};

/** Drops the crown on `hex` if it is this comment's. */
const uncrown = async (hex: string, commentId: string): Promise<void> => {
  const c = await crownFor(hex);
  if (c?.commentId !== commentId) return;
  await redis.hDel(keys.crowned, [colourId(hex)]);
  await redis.zRem(keys.atlas, [colourId(hex)]);
  await bumpNamer(c.userId, -CROWN_WEIGHT);
};

// ---------------------------------------------------------------- suggest

export type SuggestResult =
  | { status: 'posted'; entry: Entry; asApp: boolean }
  | { status: 'rejected'; message: string };

const reject = (message: string): SuggestResult => ({ status: 'rejected', message });

/** Until the plate closes, for a colour of this plate with no crown yet. */
/**
 * Until the plate closes, for a colour of this plate. A crowned colour can
 * be named again: the new name has to beat the crown's upvotes (§9.46).
 */
export const namingOpen = (plate: Plate, hex: string, nowMs: number): boolean =>
  nowMs < plateClosesAt(plate.date) && plateColours(plate).includes(hex.toUpperCase());

/**
 * Checks the name, reserves it (one per player per plate, no duplicates
 * per colour), then posts it as a top-level comment by the player. The
 * reservations are released if the comment can't be posted.
 */
export const suggestName = async (
  port: CommentPort,
  plate: Plate,
  postId: string,
  user: { userId: string; username: string },
  raw: string,
  hex: string,
  nowMs: number
): Promise<SuggestResult> => {
  const n = plate.number;
  const colour = colourId(hex);
  if (!namingOpen(plate, hex, nowMs)) return reject(NAME_ERRORS.closed);
  const check = checkName(raw);
  if (!check.ok) return reject(NAME_ERRORS[check.error]);
  if (isBannedName(check.name)) return reject(NAME_ERRORS.banned);

  if ((await redis.hSetNX(keys.nameUsers(n), user.userId, 'pending')) === 0) {
    return reject(NAME_ERRORS.once);
  }
  if ((await redis.hSetNX(keys.nameNorm(n, colour), check.norm, 'pending')) === 0) {
    await redis.hDel(keys.nameUsers(n), [user.userId]);
    return reject(NAME_ERRORS.taken);
  }
  const release = async () => {
    await redis.hDel(keys.nameUsers(n), [user.userId]);
    await redis.hDel(keys.nameNorm(n, colour), [check.norm]);
  };

  let posted: { comment: CommentInfo; asApp: boolean } | null;
  try {
    const crown = await crownFor(`#${colour}`);
    const pool = poolName(plate, `#${colour}`);
    const now: NowName | null =
      crown !== null
        ? { name: crown.name, how: 'crowned' }
        : pool === null
          ? null
          : { name: pool.name, how: pool.near ? 'near' : 'named' };
    const round = plate.rounds.findIndex((r) => r.choices[r.answer]?.hex.toUpperCase() === `#${colour}`) + 1;
    posted = await postAsUser(
      port,
      postId,
      nameCommentText(check.name, `#${colour}`, round, now),
      user.username,
      suggestedBy,
      await swatchUrl(`#${colour}`)
    );
  } catch (error) {
    await release();
    throw error;
  }
  if (posted === null) {
    await release();
    return reject(NOT_AS_YOU);
  }
  const { comment } = posted;
  const createdAt = comment.createdAt || nowMs;
  await redis.hSet(keys.name(comment.id), {
    userId: user.userId,
    username: user.username,
    text: check.name,
    norm: check.norm,
    plate: String(n),
    colour,
    permalink: comment.permalink,
    createdAt: String(createdAt),
  });
  await redis.zAdd(keys.names(n), { member: comment.id, score: createdAt });
  await redis.zAdd(keys.namesFor(n, colour), { member: comment.id, score: createdAt });
  await redis.hSet(keys.nameUsers(n), { [user.userId]: comment.id });
  await redis.hSet(keys.nameNorm(n, colour), { [check.norm]: comment.id });
  await bumpNamer(user.userId, 1);
  const entry = await readEntry(comment.id);
  if (entry === null) throw new Error(`Name ${comment.id} vanished`);
  return { status: 'posted', asApp: posted.asApp, entry };
};

// ---------------------------------------------------------------- tally

type Scored = Entry & { votes: number };

/** Live, not disqualified entries with their comment scores. */
const scoreEntries = async (port: CommentPort, ids: readonly string[]): Promise<Scored[]> => {
  const out: Scored[] = [];
  for (let i = 0; i < ids.length; i += TALLY_BATCH) {
    const batch = ids.slice(i, i + TALLY_BATCH);
    const read = await Promise.all(
      batch.map(async (id) => {
        const e = await readEntry(id);
        if (e === null || e.disqualified) return null;
        const c = await port.get(id);
        if (c === null || c.gone) return null;
        return { ...e, votes: c.score };
      })
    );
    for (const r of read) if (r !== null) out.push(r);
  }
  return out;
};

/** The crowning order: most upvoted first, earliest on ties. */
export const crownOrder = (a: Scored, b: Scored): number =>
  b.votes - a.votes || a.createdAt - b.createdAt;

/**
 * `crowned`: new crowns. `already`: colours already crowned on this plate
 * (a moderator's crown, or a second tally). `kept`: colours whose crown
 * from an earlier plate beat this plate's best name.
 */
export type TallyResult = { crowned: CrownedName[]; already: number; kept: number };

/**
 * Crowns every colour of the plate that has names and no crown yet.
 * Idempotent: a crown, the tally's or a moderator's, is never replaced, and
 * a colour crowned on an earlier plate is skipped.
 */
export const tallyNames = async (port: CommentPort, plate: Plate): Promise<TallyResult> => {
  const ids = (await redis.zRange(keys.names(plate.number), 0, TALLY_MAX - 1, { by: 'rank' })).map(
    (r) => r.member
  );
  const byColour = new Map<string, Scored[]>();
  for (const s of await scoreEntries(port, ids)) {
    const hex = entryHex(s, plate);
    byColour.set(hex, [...(byColour.get(hex) ?? []), s]);
  }
  const result: TallyResult = { crowned: [], already: 0, kept: 0 };
  for (const [hex, entries] of byColour) {
    const [winner] = entries.sort(crownOrder);
    if (winner === undefined) continue;
    const held = await crownFor(hex);
    if (held !== null && held.plate === plate.number) {
      result.already += 1;
      continue;
    }
    if (held !== null && winner.votes <= (await crownVotes(port, held.commentId))) {
      result.kept += 1;
      continue;
    }
    result.crowned.push(await writeCrown(plate, winner, false));
  }
  return result;
};

/**
 * A crown's comment score now. A crown whose comment is gone (deleted or
 * removed) counts as no votes, so any challenger takes it.
 */
export const crownVotes = async (port: CommentPort, commentId: string): Promise<number> => {
  const c = await port.get(commentId);
  return c === null || c.gone ? Number.NEGATIVE_INFINITY : c.score;
};

/** At rollover: tally the plate that just closed (yesterday's). */
export const tallyClosed = async (
  port: CommentPort,
  nowMs: number
): Promise<TallyResult & { plate: number }> => {
  const n = dateInfo(addDays(plateDateAt(nowMs), -1)).number;
  const plate = await getPlate(n);
  if (plate === null) return { crowned: [], already: 0, kept: 0, plate: n };
  return { ...(await tallyNames(port, plate)), plate: n };
};

// ---------------------------------------------------------------- moderation

export type ModResult = { status: 'done'; name: string; plate: number } | { status: 'not-a-name' };

/** "Crown this colour name": replaces any crown for that colour. */
export const crownByMod = async (
  commentId: string,
  plateFor: (n: number) => Promise<Plate | null>
): Promise<ModResult> => {
  const e = await readEntry(commentId);
  const plate = e === null || !Number.isInteger(e.plate) ? null : await plateFor(e.plate);
  if (e === null || plate === null) return { status: 'not-a-name' };
  if (e.disqualified) {
    await redis.hDel(keys.name(commentId), ['disqualified']);
    await bumpNamer(e.userId, 1);
  }
  await writeCrown(plate, { ...e, disqualified: false }, true);
  return { status: 'done', name: e.text, plate: plate.number };
};

const hexOf = async (e: Entry): Promise<string> => {
  if (e.hex !== null) return e.hex;
  const plate = await getPlate(e.plate);
  return plate?.featured.toUpperCase() ?? '';
};

/**
 * "Disqualify this colour name": out of the tally and off the Namers
 * board, and its crown, if it had one, withdrawn. The
 * comment itself stays on Reddit (removing it is the moderator's ordinary
 * tool). The player's one name for the plate stays used.
 */
export const disqualify = async (commentId: string): Promise<ModResult> => {
  const e = await readEntry(commentId);
  if (e === null || !Number.isInteger(e.plate)) return { status: 'not-a-name' };
  if (!e.disqualified) {
    await redis.hSet(keys.name(commentId), { disqualified: '1' });
    await bumpNamer(e.userId, -1);
  }
  await uncrown(await hexOf(e), commentId);
  return { status: 'done', name: e.text, plate: e.plate };
};

/**
 * `onCommentDelete`: the author deleted it, or a moderator removed it. The
 * entry goes entirely, text included (Devvit rules: delete the content,
 * ids may stay), so the player may name again and the name is free.
 */
export const removeName = async (commentId: string): Promise<boolean> => {
  const e = await readEntry(commentId);
  if (e === null || !Number.isInteger(e.plate)) return false;
  const n = e.plate;
  const hex = await hexOf(e);
  const colour = colourId(hex);
  const norm = await redis.hGet(keys.name(commentId), 'norm');
  await redis.zRem(keys.names(n), [commentId]);
  await redis.zRem(keys.namesFor(n, colour), [commentId]);
  if ((await redis.hGet(keys.nameUsers(n), e.userId)) === commentId) {
    await redis.hDel(keys.nameUsers(n), [e.userId]);
  }
  if (norm !== undefined) {
    for (const key of [keys.nameNorm(n, colour), `names:${n}:norm`]) {
      if ((await redis.hGet(key, norm)) === commentId) await redis.hDel(key, [norm]);
    }
  }
  if (!e.disqualified) await bumpNamer(e.userId, -1);
  await uncrown(hex, commentId);
  const legacy = await legacyCrown(n);
  if (legacy?.commentId === commentId) await redis.hDel(keys.named, [String(n)]);
  await redis.del(keys.name(commentId));
  return true;
};
