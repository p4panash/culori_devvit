/**
 * The vote post and its pin (PLAN §9.62), Random and Mix skipping last
 * week's themes, and the vote link for the menu and the result card.
 */
import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { THEMED_WEEKDAYS } from '../../shared/config';
import { THEMES } from '../../shared/themes';
import { MIX_ID, RANDOM_ID } from '../../shared/vote';
import { keys } from './keys';
import { castVote, getVote, lockStep, paletteWork, releaseVotePin, voteLink, voteView, voteWeekOf } from './vote';
import { getWeekConfig, resolveThemes, setWeekConfig } from './weekConfig';
import { votePostTitle, type PostPort } from './votePost';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 240_000 });

const at = (iso: string): number => Date.parse(iso);
const NEXT = '2026-11-30';
const THURSDAY = at('2026-11-26T09:00:30Z');

type FakePosts = PostPort & { submitted: string[]; pins: Map<string, 1 | 2>; failSubmit: boolean; failPin: boolean };

/** Reddit's posts and pin slots, in memory. */
const fakePosts = (pinned: Record<string, 1 | 2> = {}): FakePosts => {
  const fake: FakePosts = {
    submitted: [],
    pins: new Map(Object.entries(pinned)),
    failSubmit: false,
    failPin: false,
    submit: async (title) => {
      if (fake.failSubmit) throw new Error('submit refused');
      fake.submitted.push(title);
      const id = `t3_vote${fake.submitted.length}`;
      return { id, permalink: `/r/Culori_dev/comments/vote${fake.submitted.length}/` };
    },
    pinned: async () => [...fake.pins.keys()],
    pin: async (id, slot) => {
      if (fake.failPin) throw new Error('no permission');
      for (const [k, v] of fake.pins) if (v === slot) fake.pins.delete(k);
      fake.pins.set(id, slot);
    },
    unpin: async (id) => {
      fake.pins.delete(id);
    },
  };
  return fake;
};

/** Today's plate post in slot 1, as the rollover leaves it. */
const livePlate = async (postId: string): Promise<void> => {
  await redis.hSet(keys.cfg, { currentPlate: '4' });
  await redis.hSet(keys.platePost, { '4': postId });
};

test('the title names the week, never "Daily", and has no em dash', () => {
  expect(votePostTitle(NEXT)).toBe("Next week's colours · 30 Nov – 6 Dec");
  expect(votePostTitle('2026-12-07')).toBe("Next week's colours · 7 Dec – 13 Dec");
  expect(votePostTitle(NEXT)).not.toContain('—');
});

test('Thursday posts the vote once, records it, and pins it in slot 2 over the explainer', async () => {
  await livePlate('t3_plate4');
  const posts = fakePosts({ t3_plate4: 1, t3_explainer: 2 });
  const r = await paletteWork(THURSDAY, { budgetMs: 120_000, posts });
  expect(r).toMatchObject({ phase: 'open', opened: true });
  expect(posts.submitted).toEqual(["Next week's colours · 30 Nov – 6 Dec"]);
  const vote = await getVote(NEXT);
  expect(vote).toMatchObject({ status: 'open', postId: 't3_vote1', permalink: '/r/Culori_dev/comments/vote1/', pinned: true });
  expect(posts.pins.get('t3_vote1')).toBe(2);
  expect(posts.pins.get('t3_plate4')).toBe(1);
  expect(posts.pins.has('t3_explainer')).toBe(false);
  expect(await redis.hGet(keys.cfg, 'explainerPost')).toBe('t3_explainer');

  // The watchdog's later runs don't post again.
  await paletteWork(at('2026-11-26T10:15:00Z'), { posts });
  await paletteWork(at('2026-11-28T10:15:00Z'), { posts });
  expect(posts.submitted).toHaveLength(1);
});

test('a refused submit is retried by the next run; a refused pin is soft', async () => {
  const posts = fakePosts();
  posts.failSubmit = true;
  await paletteWork(THURSDAY, { budgetMs: 120_000, posts });
  expect((await getVote(NEXT))?.postId).toBeNull();

  posts.failSubmit = false;
  posts.failPin = true;
  await paletteWork(at('2026-11-26T10:15:00Z'), { posts });
  const vote = await getVote(NEXT);
  expect(vote).toMatchObject({ postId: 't3_vote1', pinned: false });
});

test('Monday gives slot 2 back to the explainer, once', async () => {
  await livePlate('t3_plate4');
  const posts = fakePosts({ t3_plate4: 1, t3_explainer: 2 });
  await paletteWork(THURSDAY, { budgetMs: 120_000, posts });
  // Sunday: still pinned.
  await releaseVotePin(at('2026-11-29T21:00:00Z'), posts);
  expect(posts.pins.get('t3_vote1')).toBe(2);
  await releaseVotePin(at('2026-11-30T09:00:10Z'), posts);
  expect(posts.pins.has('t3_vote1')).toBe(false);
  expect(posts.pins.get('t3_explainer')).toBe(2);
  expect((await getVote(NEXT))?.pinned).toBe(false);
  // Idempotent: a second rollover leaves the pins alone.
  posts.pins.delete('t3_explainer');
  await releaseVotePin(at('2026-11-30T10:15:00Z'), posts);
  expect(posts.pins.has('t3_explainer')).toBe(false);
});

test('the vote link: none before Thursday, open with your vote, locked until Monday', async () => {
  expect(await voteLink(at('2026-11-25T12:00:00Z'), null)).toBeNull();
  const posts = fakePosts();
  await paletteWork(THURSDAY, { budgetMs: 120_000, posts });
  expect(await voteLink(at('2026-11-26T12:00:00Z'), 't2_a')).toEqual({
    monday: NEXT, status: 'open', permalink: '/r/Culori_dev/comments/vote1/', mine: null,
  });
  await castVote(NEXT, 't2_a', MIX_ID, at('2026-11-27T12:00:00Z'));
  expect((await voteLink(at('2026-11-27T12:00:00Z'), 't2_a'))?.mine).toBe(MIX_ID);
  expect((await voteLink(at('2026-11-27T12:00:00Z'), null))?.mine).toBeNull();

  let guard = 0;
  while ((await lockStep(NEXT, at('2026-11-29T20:00:30Z'), () => false)) === 'more' && ++guard < 50);
  expect((await voteLink(at('2026-11-29T22:00:00Z'), 't2_a'))?.status).toBe('locked');
  expect(await voteLink(at('2026-11-30T09:00:10Z'), 't2_a')).toBeNull();

  // The locked view lists each day's theme with a few of its colours.
  const view = await voteView(NEXT, 't2_a');
  expect(view.days).toHaveLength(THEMED_WEEKDAYS);
  for (const d of view.days) expect(d.swatches.length).toBeGreaterThan(0);
});

test('Random and Mix skip last week’s themes, unless that leaves too few', () => {
  const recent = THEMES.slice(0, 4).map((t) => t.id);
  for (const monday of ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2027-01-04']) {
    for (const id of resolveThemes(RANDOM_ID, monday, recent)) expect(recent).not.toContain(id);
    const mix = resolveThemes(MIX_ID, monday, recent);
    expect(new Set(mix).size).toBe(THEMED_WEEKDAYS);
    for (const id of mix) expect(recent).not.toContain(id);
  }
  const most = THEMES.slice(0, THEMES.length - 2).map((t) => t.id);
  expect(new Set(resolveThemes(MIX_ID, NEXT, most)).size).toBe(THEMED_WEEKDAYS);
});

test('the lock resolves Mix away from the live week’s themes', async () => {
  const live = resolveThemes(MIX_ID, '2026-11-23');
  await setWeekConfig({ monday: '2026-11-23', choice: MIX_ID, themes: live, poolVersion: 0, source: 'vote', at: 0, cursor: null, kept: [], fallback: [] });
  await paletteWork(THURSDAY, { budgetMs: 120_000, posts: fakePosts() });
  await castVote(NEXT, 't2_a', MIX_ID, at('2026-11-27T12:00:00Z'));
  await lockStep(NEXT, at('2026-11-29T20:00:30Z'), () => true);
  const themes = (await getWeekConfig(NEXT))?.themes ?? [];
  expect(themes).toHaveLength(THEMED_WEEKDAYS);
  for (const id of themes) expect(live).not.toContain(id);
});

test('/api/vote reads the vote post’s own week, so an old vote post keeps showing its result', () => {
  const now = at('2026-12-03T12:00:00Z');
  expect(voteWeekOf(undefined, { vote: NEXT }, now)).toBe(NEXT);
  expect(voteWeekOf('2026-12-14', { vote: NEXT }, now)).toBe('2026-12-14');
  expect(voteWeekOf(undefined, { plate: 4 }, now)).toBe('2026-12-07');
  expect(voteWeekOf(undefined, undefined, now)).toBe('2026-12-07');
  expect(voteWeekOf('nope', { vote: 'x' }, now)).toBe('2026-12-07');
});
