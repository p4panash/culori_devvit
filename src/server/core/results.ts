/**
 * The stickied "Results" comment and sharing a run under it (PLAN §2.7).
 * Devvit's rule: "For generic score comments, reply to a sticky comment."
 *
 * One Results comment per post, not per plate: a repost (§9.19) is a new
 * post and gets its own. It's made after the rollover posts the plate, and
 * on the first share if that failed or the post predates M6.
 */
import { redis } from '@devvit/web/server';
import { MESSAGE_ERRORS, NOT_AS_YOU, checkMessage, plateName, shareComment } from '../../shared/share';
import type { Plate } from '../../shared/types';
import type { CommentPort } from './comments';
import { keys } from './keys';
import { getPlate } from './plates';
import { isBannedName } from './banned';
import { getRun } from './runs';

const LOCK_SECONDS = 30;

export const resultsText = (plate: Plate): string =>
  `**Results · ${plateName(plate)}**\n\nFinish the plate in the post above, then tap **Comment your score** to post it as a reply here.`;

export const getResultsComment = async (postId: string): Promise<string | null> =>
  (await redis.hGet(keys.resultsByPost, postId)) ?? null;

/**
 * The post's Results comment, made once (a short lock stops two requests
 * both posting). Null if another request holds the lock right now.
 */
export const ensureResultsComment = async (
  port: CommentPort,
  postId: string,
  plate: Plate
): Promise<string | null> => {
  const existing = await getResultsComment(postId);
  if (existing !== null) return existing;
  const lock = keys.resultsLock(postId);
  if ((await redis.incrBy(lock, 1)) !== 1) return null;
  try {
    await redis.expire(lock, LOCK_SECONDS);
    const raced = await getResultsComment(postId);
    if (raced !== null) return raced;
    const comment = await port.submit(postId, resultsText(plate), 'APP');
    await redis.hSet(keys.resultsByPost, { [postId]: comment.id });
    try {
      await port.sticky(comment.id);
    } catch (error) {
      // Cosmetic, like pinning the post; replies still work (PLAN §9.28).
      console.warn(`Could not sticky the Results comment on ${postId}:`, error);
    }
    return comment.id;
  } finally {
    await redis.del(lock);
  }
};

export type SharedRef = { id: string; permalink: string };

export const getShared = async (n: number, userId: string): Promise<SharedRef | null> => {
  const raw = await redis.hGet(keys.shared(n), userId);
  if (raw === undefined) return null;
  const [id = '', permalink = ''] = raw.split('|');
  return { id, permalink };
};

export type ShareResult =
  | { status: 'posted' | 'already'; permalink: string; asApp: boolean }
  | { status: 'rejected'; message: string }
  | { status: 'not-done' | 'busy' };

/** Appended when the reply had to go out as the app (PLAN §3.7). */
export const sharedBy = (username: string): string => `\n\nShared by u/${username}`;

/**
 * Posts the player's score line and optional message as a reply to the
 * Results comment, as the player. The score comes from the server's stored
 * run, never the client's. Once per plate.
 */
export const shareRun = async (
  port: CommentPort,
  plate: Plate,
  postId: string,
  user: { userId: string; username: string },
  message = ''
): Promise<ShareResult> => {
  const already = await getShared(plate.number, user.userId);
  if (already !== null) return { status: 'already', permalink: already.permalink, asApp: false };
  const run = await getRun(plate, user.userId);
  if (run === null || !run.done) return { status: 'not-done' };
  const said = checkMessage(message);
  if (!said.ok) return { status: 'rejected', message: MESSAGE_ERRORS[said.error] };
  if (said.text !== '' && isBannedName(said.text)) {
    return { status: 'rejected', message: MESSAGE_ERRORS.banned };
  }

  const parent = await ensureResultsComment(port, postId, plate);
  if (parent === null) return { status: 'busy' };

  const text = shareComment(
    plate,
    {
      correct: run.picks.map((p, i) => p.choice === plate.rounds[i]?.answer),
      score: run.score,
      lit: run.lit,
      ms: run.ms,
    },
    said.text
  );
  const posted = await postAsUser(port, parent, text, user.username, sharedBy);
  if (posted === null) return { status: 'rejected', message: NOT_AS_YOU };
  const ref = `${posted.comment.id}|${posted.comment.permalink}`;
  const won = await redis.hSetNX(keys.shared(plate.number), user.userId, ref);
  if (won === 0) {
    // A second view shared at the same moment; keep the first.
    const first = await getShared(plate.number, user.userId);
    return { status: 'already', permalink: first?.permalink ?? posted.comment.permalink, asApp: false };
  }
  return { status: 'posted', permalink: posted.comment.permalink, asApp: posted.asApp };
};

/**
 * Comments as the player. If Reddit refuses (the player declined, or no
 * grant), nothing is posted and this is null: posting it from the app
 * would go against the player's choice (PLAN §9.33). If Reddit posts it
 * under the app's name instead (an unapproved app, for anyone but its
 * owner), it is edited to add "Suggested by u/…" / "Shared by u/…".
 */
export const postAsUser = async (
  port: CommentPort,
  parentId: string,
  text: string,
  username: string,
  credit: (username: string) => string,
  /** A media URL to show under the text (a name's swatch). */
  image: string | null = null
): Promise<{ comment: Awaited<ReturnType<CommentPort['submit']>>; asApp: boolean } | null> => {
  let comment;
  try {
    comment = await port.submit(parentId, text, 'USER', image);
  } catch (error) {
    console.warn('Comment as the user refused; nothing posted:', error);
    return null;
  }
  if (comment.authorName.toLowerCase() !== username.toLowerCase()) {
    await port.edit(comment.id, text + credit(username), image);
    return { comment, asApp: true };
  }
  return { comment, asApp: false };
};

/**
 * After a rollover or a menu action posts a plate: its Results comment.
 * Soft-fails; the first share makes it otherwise.
 */
export const resultsAfterPost = async (
  port: CommentPort,
  postId: string,
  n: number
): Promise<void> => {
  try {
    const plate = await getPlate(n);
    if (plate !== null) await ensureResultsComment(port, postId, plate);
  } catch (error) {
    console.warn(`Results comment for plate ${n} failed:`, error);
  }
};
