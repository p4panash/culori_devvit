import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';
import { removeRun } from '../core/leaderboard';
import { getPlate } from '../core/plates';
import { plateNumberForPost, repostPlate, rollover } from '../core/posts';
import { canReset, resetRun } from '../core/reset';

export const menu = new Hono();

/**
 * "Post today's plate now" (PLAN §3.7 mod overrides): the same idempotent
 * rollover as the scheduler, but allowed to post a rehearsal plate before the
 * epoch so the dev subreddit can play (PLAN §9.3).
 */
menu.post('/post-plate', async (c) => {
  try {
    const result = await rollover(Date.now(), { allowRehearsal: true });
    const queue = result.queue.blocked
      ? ` Queue stops at ${result.queue.blocked.date} (${result.queue.blocked.reason}).`
      : '';
    switch (result.status) {
      case 'created':
      case 'exists':
        return c.json<UiResponse>({
          showToast: `${result.status === 'created' ? 'Posted' : 'Already posted'}: plate ${result.plate}.${queue}`,
          navigateTo: postUrl(result.postId),
        });
      case 'busy':
        return c.json<UiResponse>({
          showToast: 'Another rollover is posting it; try again in a minute',
        });
      case 'pre-epoch':
      case 'unbuildable':
        return c.json<UiResponse>({
          showToast: `No plate can be built for ${result.date}.${queue}`,
        });
    }
  } catch (error) {
    console.error('post-plate failed:', error);
    return c.json<UiResponse>({
      showToast: 'Posting the plate failed; see the logs',
    });
  }
});

const postUrl = (postId: string): string =>
  `https://reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/**
 * "Repost today's plate" (PLAN §9.19): a fresh post for the live plate. The
 * old post keeps working; runs belong to the plate, not the post.
 */
menu.post('/repost-plate', async (c) => {
  try {
    const result = await repostPlate(Date.now());
    switch (result.status) {
      case 'created':
        return c.json<UiResponse>({
          showToast: `Reposted plate ${result.plate}${result.previous === null ? '' : '; the old post still works'}`,
          navigateTo: postUrl(result.postId),
        });
      case 'busy':
        return c.json<UiResponse>({
          showToast: 'Another rollover is posting it; try again in a minute',
        });
      case 'unbuildable':
        return c.json<UiResponse>({
          showToast: `No plate can be built for ${result.date}`,
        });
    }
  } catch (error) {
    console.error('repost-plate failed:', error);
    return c.json<UiResponse>({ showToast: 'Reposting failed; see the logs' });
  }
});

/**
 * "Reset my run on this plate" (PLAN §9.19): for testing, deletes the
 * moderator's own run and what it counted, so the post starts over. Refused
 * for real plates in the public subreddit.
 */
menu.post('/reset-my-run', async (c) => {
  try {
    const { postId, userId } = context;
    const n = postId === undefined ? null : await plateNumberForPost(postId);
    const plate = n === null ? null : await getPlate(n);
    if (plate === null) {
      return c.json<UiResponse>({ showToast: 'This post has no plate' });
    }
    if (userId === undefined) {
      return c.json<UiResponse>({ showToast: 'Log in first' });
    }
    if (!canReset(plate.number, context.subredditName ?? '')) {
      return c.json<UiResponse>({
        showToast: 'Runs on real plates can’t be reset here',
      });
    }
    const result = await resetRun(plate, userId);
    return c.json<UiResponse>({
      showToast:
        result === 'reset'
          ? 'Your run and tips are reset. Tap the post (or reopen it) to play again.'
          : 'You have no run on this plate',
    });
  } catch (error) {
    console.error('reset-my-run failed:', error);
    return c.json<UiResponse>({ showToast: 'Resetting failed; see the logs' });
  }
});

export const REMOVE_FORM = 'removeFromBoard';

/**
 * "Remove from leaderboard" on a plate post (PLAN §2.6, §3.7): asks which
 * player, then `/internal/forms/remove-from-board` takes their run off the
 * plate, week and all-time boards.
 */
menu.post('/remove-from-board', async (c) => {
  const n =
    context.postId === undefined
      ? null
      : await plateNumberForPost(context.postId);
  if (n === null) {
    return c.json<UiResponse>({ showToast: 'This post has no plate' });
  }
  return c.json<UiResponse>({
    showForm: {
      name: REMOVE_FORM,
      form: {
        title: 'Remove from leaderboard',
        description:
          'Takes the player’s run on this plate off today’s, this week’s and the all-time board. Their streak is kept.',
        acceptLabel: 'Remove',
        fields: [
          { type: 'string', name: 'username', label: 'Username, without u/', required: true },
          { type: 'string', name: 'plate', label: 'Plate number', defaultValue: String(n), required: true },
        ],
      },
    },
  });
});

const field = (body: unknown, name: string): string => {
  if (typeof body !== 'object' || body === null) return '';
  const v: unknown = Reflect.get(body, name);
  return typeof v === 'string' ? v.trim() : '';
};

export const forms = new Hono();

forms.post('/remove-from-board', async (c) => {
  try {
    const body: unknown = await c.req.json().catch(() => null);
    const username = field(body, 'username').replace(/^u\//, '');
    const plate = await getPlate(Number(field(body, 'plate')));
    if (plate === null || username === '') {
      return c.json<UiResponse>({ showToast: 'Need a username and a plate number' });
    }
    const user = await reddit.getUserByUsername(username);
    if (user === undefined) {
      return c.json<UiResponse>({ showToast: `No user u/${username}` });
    }
    const result = await removeRun(plate, user.id);
    const text =
      result === 'removed'
        ? `Removed u/${username} from plate ${plate.number}’s boards`
        : result === 'already'
          ? `u/${username} was already removed`
          : `u/${username} isn’t on plate ${plate.number}’s board`;
    return c.json<UiResponse>({ showToast: text });
  } catch (error) {
    console.error('remove-from-board failed:', error);
    return c.json<UiResponse>({ showToast: 'Removing failed; see the logs' });
  }
});
