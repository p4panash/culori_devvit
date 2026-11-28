/**
 * The vote post (PLAN §9.14, §9.62): one a week, created once the vote is
 * open (Thursday's 05:00 rollover, or "Open colour vote now" in
 * r/Culori_dev). It takes pin slot 2 from Thursday to Sunday, the explainer's
 * slot, and Monday's rollover gives slot 2 back to the explainer.
 *
 * Reddit is reached through `PostPort`, so the tests can stand in for
 * submitting and pinning (the test harness's Reddit mock throws on sticky).
 * Pinning is cosmetic and soft-fails; posting is retried by the watchdog,
 * because `postId` stays null until a post exists.
 */
import { context, reddit, redis } from '@devvit/web/server';
import { GAME_NAME } from '../../shared/config';
import { addDays, dateInfo } from '../../shared/engine/calendar';
import { keys } from './keys';
import { shortDate } from './posts';

export type PostPort = {
  /** Submits the vote post for the week from `monday`. */
  submit: (title: string, monday: string) => Promise<{ id: string; permalink: string }>;
  /** Ids of the subreddit's pinned posts. */
  pinned: () => Promise<string[]>;
  pin: (id: string, slot: 1 | 2) => Promise<void>;
  unpin: (id: string) => Promise<void>;
};

const t3 = (id: string): `t3_${string}` => `t3_${id.replace(/^t3_/, '')}`;

/** How many hot posts to scan for pins: pinned posts lead the listing. */
const PIN_SCAN = 4;

export const redditPosts: PostPort = {
  submit: async (title, monday) => {
    const post = await reddit.submitCustomPost({
      title,
      entry: 'vote',
      postData: { vote: monday },
      textFallback: {
        text: `${GAME_NAME} · ${title}. Vote for the colours of next Monday to Thursday: open this post in the Reddit app or on new Reddit.`,
      },
    });
    return { id: post.id, permalink: post.permalink };
  },
  pinned: async () => {
    const subredditName = context.subredditName;
    if (subredditName === undefined) return [];
    const posts = await reddit.getHotPosts({ subredditName, limit: PIN_SCAN, pageSize: PIN_SCAN }).all();
    return posts.filter((p) => p.stickied).map((p) => p.id);
  },
  pin: async (id, slot) => {
    await (await reddit.getPostById(t3(id))).sticky(slot);
  },
  unpin: async (id) => {
    await (await reddit.getPostById(t3(id))).unsticky();
  },
};

/** "Next week's colours · 30 Nov – 6 Dec"; never "Daily…" (PLAN §1). No em dash. */
export const votePostTitle = (monday: string): string => {
  const day = (date: string): string => shortDate({ date, weekday: dateInfo(date).weekday }).replace(/^\S+ /, '');
  return `Next week's colours · ${day(monday)} – ${day(addDays(monday, 6))}`;
};

/** The live plate's post, which keeps slot 1. */
const livePlatePost = async (): Promise<string | null> => {
  const n = await redis.hGet(keys.cfg, 'currentPlate');
  if (n === undefined) return null;
  return (await redis.hGet(keys.platePost, n)) ?? null;
};

/**
 * Pins the vote post in slot 2. Whatever else was pinned there (not the
 * live plate's post) is remembered as the explainer, to pin back on Monday.
 * Soft-fails: returns whether the pin took.
 */
export const pinVotePost = async (port: PostPort, voteId: string): Promise<boolean> => {
  try {
    const plateId = await livePlatePost();
    const other = (await port.pinned()).find((id) => id !== voteId && id !== plateId);
    if (other !== undefined) await redis.hSet(keys.cfg, { explainerPost: other });
  } catch (error) {
    console.warn('Could not read the pinned posts:', error);
  }
  try {
    await port.pin(voteId, 2);
    return true;
  } catch (error) {
    console.warn(`Could not pin the vote post ${voteId}:`, error);
    return false;
  }
};

/** Monday: the vote post leaves slot 2 and the explainer goes back. Soft-fails. */
export const unpinVotePost = async (port: PostPort, voteId: string): Promise<void> => {
  try {
    await port.unpin(voteId);
  } catch (error) {
    console.warn(`Could not unpin the vote post ${voteId}:`, error);
  }
  const explainer = await redis.hGet(keys.cfg, 'explainerPost');
  if (explainer === undefined) return;
  try {
    await port.pin(explainer, 2);
  } catch (error) {
    console.warn(`Could not pin the explainer ${explainer} again:`, error);
  }
};
