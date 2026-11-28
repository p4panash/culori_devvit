/**
 * Daily rollover (PLAN §3.5): top up the queue, then create the live plate's
 * post unless `plate:post` already has one. Safe to run any number of times:
 * a short Redis lock stops two concurrent runs from both posting, and the
 * `plate:post` check stops a later run.
 *
 * Plates dated before the epoch are rehearsals. The scheduler never posts
 * them; the moderator menu action can, so the dev subreddit can play before
 * Plate № 1 (PLAN §9.3).
 */
import { reddit, redis } from '@devvit/web/server';
import { GAME_NAME } from '../../shared/config';
import {
  addDays,
  dateInfo,
  mondayOf,
  plateDateAt,
  unbuildableReason,
} from '../../shared/engine/calendar';
import type { Plate } from '../../shared/types';
import { uploadShareImage } from './shareImage';
import { keys } from './keys';
import { ensurePlate, getPlate, topUpQueue, type QueueReport } from './plates';

const LOCK_SECONDS = 60;

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "Thu 26 Nov" for a plate date. */
export const shortDate = (plate: Pick<Plate, 'date' | 'weekday'>): string => {
  const month = MONTHS[Number(plate.date.slice(5, 7)) - 1] ?? '';
  return `${WEEKDAYS[plate.weekday] ?? ''} ${Number(plate.date.slice(8, 10))} ${month}`;
};

/** "Plate № 14 · Thu 26 Nov"; never "Daily Color …" (PLAN §1). */
export const postTitle = (plate: Plate): string =>
  plate.number >= 1
    ? `Plate № ${plate.number} · ${shortDate(plate)}`
    : `Rehearsal plate · ${shortDate(plate)}`;

export type RolloverResult =
  | {
      status: 'created' | 'exists';
      plate: number;
      postId: string;
      queue: QueueReport;
    }
  | { status: 'busy'; plate: number; queue: QueueReport }
  | { status: 'pre-epoch' | 'unbuildable'; date: string; queue: QueueReport };

export const getPostId = async (n: number): Promise<string | null> =>
  (await redis.hGet(keys.platePost, String(n))) ?? null;

export const plateNumberForPost = async (
  postId: string
): Promise<number | null> => {
  const n = await redis.hGet(keys.plateByPost, postId);
  return n === undefined ? null : Number(n);
};

/** The plate number a post was created with (`postData.plate`), if any. */
export const hintOf = (postData: unknown): number | null => {
  if (typeof postData !== 'object' || postData === null) return null;
  const n: unknown = Reflect.get(postData, 'plate');
  return typeof n === 'number' && Number.isInteger(n) ? n : null;
};

/**
 * A post's plate in one round trip on the request path (PLAN §9.27): the
 * plate named by the post's `postData` is read alongside the post → plate
 * lookup, which stays the authority. If they disagree, the lookup wins at
 * the cost of a second read.
 */
export const plateForPost = async (
  postId: string,
  hint: number | null
): Promise<Plate | null> => {
  const [n, hinted] = await Promise.all([
    plateNumberForPost(postId),
    hint === null ? Promise.resolve(null) : getPlate(hint),
  ]);
  if (n === null) return null;
  return n === hint ? hinted : getPlate(n);
};

const createPlatePost = async (plate: Plate): Promise<string> => {
  // The share image (M12): link previews and compact-feed thumbnails.
  const shareImageUrl = await uploadShareImage(plate);
  const post = await reddit.submitCustomPost({
    title: postTitle(plate),
    entry: 'default',
    ...(shareImageUrl === null ? {} : { styles: { shareImageUrl } }),
    postData: { plate: plate.number, date: plate.date },
    textFallback: {
      text: `${GAME_NAME} · ${postTitle(plate)}. A daily colour game: open this post in the Reddit app or on new Reddit to play.`,
    },
  });
  await redis.hSet(keys.platePost, { [String(plate.number)]: post.id });
  await redis.hSet(keys.plateByPost, { [post.id]: String(plate.number) });
  await redis.hSet(keys.cfg, { currentPlate: String(plate.number) });
  try {
    await post.sticky(1);
  } catch (error) {
    // Pinning is cosmetic; the app may lack the permission in a test sub.
    console.warn(`Could not pin plate ${plate.number}:`, error);
  }
  return post.id;
};

export const rollover = async (
  nowMs: number,
  options: { allowRehearsal: boolean }
): Promise<RolloverResult> => {
  const queue = await topUpQueue(nowMs);
  const date = plateDateAt(nowMs);
  const { number } = dateInfo(date);

  const existing = await getPostId(number);
  if (existing !== null) {
    return { status: 'exists', plate: number, postId: existing, queue };
  }
  if (number < 1 && !options.allowRehearsal) {
    return { status: 'pre-epoch', date, queue };
  }
  if (unbuildableReason(date) !== null) {
    return { status: 'unbuildable', date, queue };
  }
  const plate = await ensurePlate(date);

  const lock = keys.postLock(number);
  const holders = await redis.incrBy(lock, 1);
  if (holders !== 1) return { status: 'busy', plate: number, queue };
  try {
    await redis.expire(lock, LOCK_SECONDS);
    const raced = await getPostId(number);
    if (raced !== null) {
      return { status: 'exists', plate: number, postId: raced, queue };
    }
    const postId = await createPlatePost(plate);
    return { status: 'created', plate: number, postId, queue };
  } finally {
    await redis.del(lock);
  }
};

export type RepostResult =
  | { status: 'created'; plate: number; postId: string; previous: string | null }
  | { status: 'busy'; plate: number }
  | { status: 'unbuildable'; date: string };

/**
 * "Repost today's plate" (PLAN §9.19): a new post for the live plate, even if
 * it already has one (deleted, broken, or for a fresh start in the dev sub).
 * The new post becomes the plate's post and is pinned; the old one keeps
 * working, because `plate:byPost` still maps it. Runs, streaks and boards
 * belong to the plate number, not the post, so nothing is lost.
 */
export const repostPlate = async (nowMs: number): Promise<RepostResult> => {
  await topUpQueue(nowMs);
  const date = plateDateAt(nowMs);
  if (unbuildableReason(date) !== null) return { status: 'unbuildable', date };
  const plate = await ensurePlate(date);
  const lock = keys.postLock(plate.number);
  if ((await redis.incrBy(lock, 1)) !== 1) {
    return { status: 'busy', plate: plate.number };
  }
  try {
    await redis.expire(lock, LOCK_SECONDS);
    const previous = await getPostId(plate.number);
    const postId = await createPlatePost(plate);
    return { status: 'created', plate: plate.number, postId, previous };
  } finally {
    await redis.del(lock);
  }
};

// ---------------------------------------------------------------- test weeks

/** Weeks offered to "Post a test week": this one and the next few that build. */
const TEST_WEEKS_AHEAD = 6;

export type TestWeek = { monday: string; label: string };

/**
 * The weeks "Post a test week" can post (§9.56): from the live plate's
 * week on, while every day of the week has a generator.
 */
export const testWeeks = (nowMs: number): TestWeek[] => {
  const first = mondayOf(plateDateAt(nowMs));
  const out: TestWeek[] = [];
  for (let k = 0; k < TEST_WEEKS_AHEAD; k++) {
    const monday = addDays(first, 7 * k);
    const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    if (days.some((d) => unbuildableReason(d) !== null)) break;
    const sun = addDays(monday, 6);
    const rehearsal = dateInfo(sun).number < 1 ? ' · rehearsal' : '';
    out.push({ monday, label: `${shortDate(dateOnly(monday))} to ${shortDate(dateOnly(sun))}${rehearsal}` });
  }
  return out;
};

const dateOnly = (date: string): Pick<Plate, 'date' | 'weekday'> => ({ date, weekday: dateInfo(date).weekday });

export type TestWeekResult = { posted: { date: string; plate: number; postId: string }[] };

/**
 * "Post a test week" (§9.56), r/Culori_dev only: one post per day of the
 * week starting `monday`, Sunday first so Monday sits on top of New. Each
 * plays its day's real plate, but it is not the day's post: it isn't
 * pinned, isn't recorded as the plate's post and doesn't move
 * `currentPlate`, so the daily rollover still posts as usual.
 */
export const postTestWeek = async (monday: string): Promise<TestWeekResult> => {
  const posted: TestWeekResult['posted'] = [];
  for (let i = 6; i >= 0; i--) {
    const plate = await ensurePlate(addDays(monday, i));
    const post = await reddit.submitCustomPost({
      title: `${postTitle(plate)} · test`,
      entry: 'default',
      postData: { plate: plate.number, date: plate.date },
      textFallback: {
        text: `${GAME_NAME} · ${postTitle(plate)}, a test post. Open it in the Reddit app or on new Reddit to play.`,
      },
    });
    await redis.hSet(keys.plateByPost, { [post.id]: String(plate.number) });
    posted.push({ date: plate.date, plate: plate.number, postId: post.id });
  }
  return { posted };
};

