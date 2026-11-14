/**
 * Naming the day's colour (PLAN §2.7, §9.13). A suggestion is a top-level
 * comment by the player, so Reddit's report and removal tools apply; the app
 * only keeps an index of them. Votes are the comments' scores. At rollover
 * the tally crowns the highest-scored live comment (earliest wins ties);
 * moderators can crown or disqualify by hand, and a deleted comment drops
 * out (`onCommentDelete`).
 */
import { redis } from '@devvit/web/server';
import type { CrownedName, LeadingName, NamesResponse } from '../../shared/api';
import { addDays, dateInfo, plateClosesAt, plateDateAt } from '../../shared/engine/calendar';
import {
  NAME_ERRORS,
  checkName,
  nameCommentText,
  suggestedBy,
} from '../../shared/names';
import { NOT_AS_YOU, plateName } from '../../shared/share';
import type { Plate } from '../../shared/types';
import { isBannedName } from './banned';
import type { CommentInfo, CommentPort } from './comments';
import { keys } from './keys';
import { looks } from './leaderboard';
import { getPlate } from './plates';
import { postAsUser } from './results';

/** Names read per sheet open and per tally (PLAN §9.13). */
export const NAMES_SCAN = 20;
/** The tally reads every name, in parallel batches of this many. */
const TALLY_BATCH = 20;
/** Comfortably inside the 30 s request limit at hackathon scale (§9.28). */
export const TALLY_MAX = 400;
const TOP_TTL_SECONDS = 60;
const SHOWN = 3;

type Entry = {
  commentId: string;
  userId: string;
  username: string;
  text: string;
  createdAt: number;
  disqualified: boolean;
};

const readEntry = async (commentId: string): Promise<Entry | null> => {
  const h = await redis.hGetAll(keys.name(commentId));
  if (h.userId === undefined || h.text === undefined) return null;
  return {
    commentId,
    userId: h.userId,
    username: h.username ?? h.userId,
    text: h.text,
    createdAt: Number(h.createdAt ?? 0),
    disqualified: h.disqualified === '1',
  };
};

// ---------------------------------------------------------------- crowned

const isCrowned = (v: unknown): v is CrownedName =>
  typeof v === 'object' &&
  v !== null &&
  typeof Reflect.get(v, 'name') === 'string' &&
  typeof Reflect.get(v, 'by') === 'string' &&
  typeof Reflect.get(v, 'hex') === 'string' &&
  typeof Reflect.get(v, 'commentId') === 'string' &&
  typeof Reflect.get(v, 'plate') === 'number';

export const getCrowned = async (n: number): Promise<CrownedName | null> => {
  const raw = await redis.hGet(keys.named, String(n));
  if (raw === undefined) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return isCrowned(v) ? v : null;
  } catch {
    return null;
  }
};

const writeCrowned = async (c: CrownedName): Promise<void> => {
  await redis.hSet(keys.named, { [String(c.plate)]: JSON.stringify(c) });
};

const crownedOf = (plate: Plate, e: Entry, byMod: boolean): CrownedName => ({
  plate: plate.number,
  name: e.text,
  by: e.username,
  hex: plate.featured,
  commentId: e.commentId,
  byMod,
});

// ---------------------------------------------------------------- suggest

export type SuggestResult =
  | { status: 'posted'; name: LeadingName; asApp: boolean }
  | { status: 'rejected'; message: string };

const reject = (message: string): SuggestResult => ({ status: 'rejected', message });

export const namingOpen = async (plate: Plate, nowMs: number): Promise<boolean> =>
  nowMs < plateClosesAt(plate.date) && (await getCrowned(plate.number)) === null;

/**
 * Checks the name, reserves it (one per player, no duplicates), then posts
 * it as a top-level comment by the player. The reservations are released if
 * the comment can't be posted.
 */
export const suggestName = async (
  port: CommentPort,
  plate: Plate,
  postId: string,
  user: { userId: string; username: string },
  raw: string,
  nowMs: number
): Promise<SuggestResult> => {
  const n = plate.number;
  if (!(await namingOpen(plate, nowMs))) return reject(NAME_ERRORS.closed);
  const check = checkName(raw);
  if (!check.ok) return reject(NAME_ERRORS[check.error]);
  if (isBannedName(check.name)) return reject(NAME_ERRORS.banned);

  if ((await redis.hSetNX(keys.nameUsers(n), user.userId, 'pending')) === 0) {
    return reject(NAME_ERRORS.once);
  }
  if ((await redis.hSetNX(keys.nameNorm(n), check.norm, 'pending')) === 0) {
    await redis.hDel(keys.nameUsers(n), [user.userId]);
    return reject(NAME_ERRORS.taken);
  }

  let posted: { comment: CommentInfo; asApp: boolean } | null;
  try {
    posted = await postAsUser(
      port,
      postId,
      nameCommentText(check.name, plateName(plate)),
      user.username,
      suggestedBy
    );
  } catch (error) {
    await redis.hDel(keys.nameUsers(n), [user.userId]);
    await redis.hDel(keys.nameNorm(n), [check.norm]);
    throw error;
  }
  if (posted === null) {
    await redis.hDel(keys.nameUsers(n), [user.userId]);
    await redis.hDel(keys.nameNorm(n), [check.norm]);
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
    createdAt: String(createdAt),
  });
  await redis.zAdd(keys.names(n), { member: comment.id, score: createdAt });
  await redis.hSet(keys.nameUsers(n), { [user.userId]: comment.id });
  await redis.hSet(keys.nameNorm(n), { [check.norm]: comment.id });
  await redis.del(keys.namesTop(n));
  return {
    status: 'posted',
    asApp: posted.asApp,
    name: {
      commentId: comment.id,
      name: check.name,
      by: user.username,
      ...looks(await redis.hGetAll(keys.user(user.userId))),
      votes: Math.max(1, comment.score),
      permalink: comment.permalink,
      mine: true,
    },
  };
};

// ---------------------------------------------------------------- leading

type Scored = Entry & { votes: number; permalink: string };

/** Live, not disqualified entries with their comment scores. */
const scoreEntries = async (
  port: CommentPort,
  ids: readonly string[]
): Promise<Scored[]> => {
  const out: Scored[] = [];
  for (let i = 0; i < ids.length; i += TALLY_BATCH) {
    const batch = ids.slice(i, i + TALLY_BATCH);
    const read = await Promise.all(
      batch.map(async (id) => {
        const e = await readEntry(id);
        if (e === null || e.disqualified) return null;
        const c = await port.get(id);
        if (c === null || c.gone) return null;
        return { ...e, votes: c.score, permalink: c.permalink };
      })
    );
    for (const r of read) if (r !== null) out.push(r);
  }
  return out;
};

const byVotes = (a: Scored, b: Scored): number =>
  b.votes - a.votes || a.createdAt - b.createdAt;

const isScored = (v: unknown): v is Scored =>
  typeof v === 'object' &&
  v !== null &&
  typeof Reflect.get(v, 'commentId') === 'string' &&
  typeof Reflect.get(v, 'votes') === 'number';

/** The first `NAMES_SCAN` names by time, scored and sorted; cached 60 s. */
const leadingScored = async (port: CommentPort, n: number): Promise<Scored[]> => {
  const cached = await redis.get(keys.namesTop(n));
  if (cached !== undefined) {
    try {
      const v: unknown = JSON.parse(cached);
      if (Array.isArray(v) && v.every(isScored)) return v;
    } catch {
      // Recompute below.
    }
  }
  const ids = (await redis.zRange(keys.names(n), 0, NAMES_SCAN - 1, { by: 'rank' })).map(
    (r) => r.member
  );
  const scored = (await scoreEntries(port, ids)).sort(byVotes);
  await redis.set(keys.namesTop(n), JSON.stringify(scored), {
    expiration: new Date(Date.now() + TOP_TTL_SECONDS * 1000),
  });
  return scored;
};

/** Avatars are read fresh, not cached with the scores. */
const toLeading = async (s: Scored, userId: string | null): Promise<LeadingName> => ({
  commentId: s.commentId,
  name: s.text,
  by: s.username,
  ...looks(await redis.hGetAll(keys.user(s.userId))),
  votes: s.votes,
  permalink: s.permalink,
  mine: s.userId === userId,
});

/** What the name sheet shows (PLAN §9.13). */
export const readNames = async (
  port: CommentPort,
  plate: Plate,
  userId: string | null,
  nowMs: number
): Promise<NamesResponse> => {
  const n = plate.number;
  const [scored, count, crowned, mineId] = await Promise.all([
    leadingScored(port, n),
    redis.zCard(keys.names(n)),
    getCrowned(n),
    userId === null ? Promise.resolve(undefined) : redis.hGet(keys.nameUsers(n), userId),
  ]);
  const top = scored.slice(0, SHOWN);
  const mine = scored.find((s) => s.commentId === mineId);
  const shown = mine !== undefined && !top.includes(mine) ? [...top, mine] : top;
  return {
    type: 'names',
    plate: n,
    hex: plate.featured,
    leading: await Promise.all(shown.map((s) => toLeading(s, userId))),
    count,
    crowned,
    mine: mineId !== undefined,
    open: nowMs < plateClosesAt(plate.date) && crowned === null,
  };
};

// ---------------------------------------------------------------- tally

export type TallyResult =
  | { status: 'crowned'; crowned: CrownedName }
  | { status: 'already'; crowned: CrownedName }
  | { status: 'none' };

/**
 * Crowns the plate's highest-scored live name, earliest on ties (PLAN §2.7).
 * Idempotent: a crown, the tally's or a moderator's, is never replaced.
 */
export const tallyNames = async (port: CommentPort, plate: Plate): Promise<TallyResult> => {
  const existing = await getCrowned(plate.number);
  if (existing !== null) return { status: 'already', crowned: existing };
  const ids = (
    await redis.zRange(keys.names(plate.number), 0, TALLY_MAX - 1, { by: 'rank' })
  ).map((r) => r.member);
  const [winner] = (await scoreEntries(port, ids)).sort(byVotes);
  if (winner === undefined) return { status: 'none' };
  const crowned = crownedOf(plate, winner, false);
  await writeCrowned(crowned);
  return { status: 'crowned', crowned };
};

/** At rollover: tally the plate that just closed (yesterday's). */
export const tallyClosed = async (
  port: CommentPort,
  nowMs: number
): Promise<TallyResult & { plate: number }> => {
  const n = dateInfo(addDays(plateDateAt(nowMs), -1)).number;
  const plate = await getPlate(n);
  if (plate === null) return { status: 'none', plate: n };
  return { ...(await tallyNames(port, plate)), plate: n };
};

// ---------------------------------------------------------------- moderation

export type ModResult =
  | { status: 'done'; name: string; plate: number }
  | { status: 'not-a-name' };

/** "Crown this colour name": replaces any crown for that plate. */
export const crownByMod = async (
  commentId: string,
  plateFor: (n: number) => Promise<Plate | null>
): Promise<ModResult> => {
  const e = await readEntry(commentId);
  const plateNo = Number(await redis.hGet(keys.name(commentId), 'plate'));
  const plate = Number.isInteger(plateNo) ? await plateFor(plateNo) : null;
  if (e === null || plate === null) return { status: 'not-a-name' };
  if (e.disqualified) await redis.hDel(keys.name(commentId), ['disqualified']);
  await writeCrowned(crownedOf(plate, e, true));
  await redis.del(keys.namesTop(plate.number));
  return { status: 'done', name: e.text, plate: plate.number };
};

/** Drops a crown that pointed at this comment. */
const uncrown = async (n: number, commentId: string): Promise<void> => {
  const c = await getCrowned(n);
  if (c?.commentId === commentId) await redis.hDel(keys.named, [String(n)]);
};

/**
 * "Disqualify this colour name": out of the list and the tally, and its
 * crown, if it had one, is withdrawn. The comment itself stays on Reddit
 * (removing it is the moderator's ordinary tool). The name stays reserved.
 */
export const disqualify = async (commentId: string): Promise<ModResult> => {
  const h = await redis.hGetAll(keys.name(commentId));
  const n = Number(h.plate);
  if (h.text === undefined || !Number.isInteger(n)) return { status: 'not-a-name' };
  await redis.hSet(keys.name(commentId), { disqualified: '1' });
  await uncrown(n, commentId);
  await redis.del(keys.namesTop(n));
  return { status: 'done', name: h.text, plate: n };
};

/**
 * `onCommentDelete`: the author deleted it, or a moderator removed it.
 * The entry goes entirely, so the player may suggest again and the name is
 * free for someone else (PLAN §3.7).
 */
export const removeName = async (commentId: string): Promise<boolean> => {
  const h = await redis.hGetAll(keys.name(commentId));
  const n = Number(h.plate);
  if (h.text === undefined || !Number.isInteger(n)) return false;
  await redis.zRem(keys.names(n), [commentId]);
  if (h.userId !== undefined && (await redis.hGet(keys.nameUsers(n), h.userId)) === commentId) {
    await redis.hDel(keys.nameUsers(n), [h.userId]);
  }
  if (h.norm !== undefined && (await redis.hGet(keys.nameNorm(n), h.norm)) === commentId) {
    await redis.hDel(keys.nameNorm(n), [h.norm]);
  }
  await uncrown(n, commentId);
  await redis.del(keys.name(commentId));
  await redis.del(keys.namesTop(n));
  return true;
};
