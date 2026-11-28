/**
 * Flair (PLAN §2.6, M10). Earned by beating a Sunday boss (`user.bosses`,
 * §9.59) or by a streak tier: 10, 30 or 100 days, read from `bestStreak`,
 * so flair never steps down when a streak breaks. Opt-in and asked once
 * (the Devvit rules want consent before changing a redditor's account):
 * `user.flair` is absent until the player answers, then `on` or `off`.
 *
 * The background is the plate colour of the latest award, remembered in
 * `flairBg` when an award first appears (`flairTier` / `flairBosses` hold
 * the awards last seen). Every Reddit call soft-fails: if flair is off in
 * the subreddit, the game goes on and the choice isn't stored.
 */
import { context, reddit, redis } from '@devvit/web/server';
import type { FlairState, FlairView } from '../../shared/api';
import { isHex } from '../../shared/color/hex';
import { flairFg, flairText, tierOf } from '../../shared/flair';
import type { Plate } from '../../shared/types';
import { keys } from './keys';

export { flairFg, flairText, tierOf };

/** Background before any award has a colour of its own. */
const DEFAULT_BG = '#6f5bd0';


export type FlairPort = {
  set: (username: string, text: string, bg: string, fg: 'dark' | 'light') => Promise<void>;
  remove: (username: string) => Promise<void>;
};

const subreddit = (): string => {
  const name = context.subredditName;
  if (name === undefined) throw new Error('No subreddit in context');
  return name;
};

export const redditFlair: FlairPort = {
  set: async (username, text, bg, fg) => {
    await reddit.setUserFlair({
      subredditName: subreddit(),
      username,
      text,
      backgroundColor: bg,
      textColor: fg,
    });
  },
  remove: async (username) => {
    await reddit.removeUserFlair(subreddit(), username);
  },
};

const num = (v: string | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

const stateOf = (v: string | undefined): FlairState =>
  v === 'on' ? 'on' : v === 'off' ? 'off' : 'unasked';

/** The latest beaten boss's colour (`bosses:{id}` holds `shape,hex` by date). */
const latestBossHex = async (userId: string): Promise<string | null> => {
  const all = await redis.hGetAll(keys.bosses(userId));
  const latest = Object.keys(all).sort().pop();
  const hex = latest === undefined ? undefined : all[latest]?.split(',')[1];
  return hex !== undefined && isHex(hex) ? hex : null;
};

const viewOf = async (userId: string, u: Record<string, string>): Promise<FlairView | null> => {
  const text = flairText(tierOf(num(u.bestStreak)), num(u.bosses));
  if (text === null) return null;
  const stored = u.flairBg;
  const bg = stored !== undefined && isHex(stored) ? stored : ((await latestBossHex(userId)) ?? DEFAULT_BG);
  return { state: stateOf(u.flair), text, bg, fg: flairFg(bg) };
};

/** What this player has earned and chosen; null while nothing is earned. */
export const getFlair = async (userId: string): Promise<FlairView | null> =>
  viewOf(userId, await redis.hGetAll(keys.user(userId)));

const apply = async (port: FlairPort, username: string, v: FlairView): Promise<boolean> => {
  try {
    await port.set(username, v.text, v.bg, v.fg);
    return true;
  } catch (error) {
    console.warn(`flair: set for u/${username} refused:`, error);
    return false;
  }
};

/**
 * The player's answer, from the result card's offer or the menu. Turning it
 * on applies the flair now; if Reddit refuses, nothing is stored and
 * `applied` is false. Turning it off removes the flair (soft) and is stored.
 */
export const chooseFlair = async (
  userId: string,
  username: string,
  on: boolean,
  port: FlairPort = redditFlair
): Promise<{ flair: FlairView | null; applied: boolean }> => {
  const view = await getFlair(userId);
  if (on) {
    if (view === null) return { flair: null, applied: false };
    const applied = await apply(port, username, view);
    if (!applied) return { flair: view, applied };
    await redis.hSet(keys.user(userId), { flair: 'on' });
    return { flair: { ...view, state: 'on' }, applied };
  }
  if (view?.state === 'on') {
    try {
      await port.remove(username);
    } catch (error) {
      console.warn(`flair: remove for u/${username} refused:`, error);
    }
  }
  await redis.hSet(keys.user(userId), { flair: 'off' });
  return { flair: view === null ? null : { ...view, state: 'off' }, applied: true };
};

/**
 * After an on-time finish (and after "Reset my run"): notes a new award and
 * its colour (this plate's), and if the player wears flair, updates it when
 * its text or colour changed. Never throws.
 */
export const refreshFlair = async (
  plate: Plate,
  userId: string,
  username: string,
  port: FlairPort = redditFlair
): Promise<FlairView | null> => {
  try {
    const u = await redis.hGetAll(keys.user(userId));
    const tier = tierOf(num(u.bestStreak));
    const bosses = num(u.bosses);
    const newAward = tier > num(u.flairTier) || bosses > num(u.flairBosses);
    const before = await viewOf(userId, u);
    const next: Record<string, string> = { flairTier: String(tier), flairBosses: String(bosses) };
    if (newAward) next.flairBg = plate.featured;
    await redis.hSet(keys.user(userId), next);
    const view = await viewOf(userId, { ...u, ...next });
    if (view?.state === 'on' && (view.text !== before?.text || view.bg !== before.bg)) {
      await apply(port, username, view);
    } else if (view === null && before?.state === 'on') {
      // A reset took the only award away: take the flair off, keep the choice.
      await port.remove(username).catch(() => undefined);
    }
    return view;
  } catch (error) {
    console.warn('flair: refresh failed:', error);
    return null;
  }
};

/**
 * "Reset my run" (testing only): takes the flair off Reddit if it was on and
 * forgets the choice and the awards seen, so the offer comes back.
 */
export const forgetFlair = async (userId: string, port: FlairPort = redditFlair): Promise<void> => {
  const u = await redis.hGetAll(keys.user(userId));
  if (u.flair === 'on' && u.name !== undefined) {
    await port.remove(u.name).catch((error: unknown) => console.warn('flair: remove on reset refused:', error));
  }
  await redis.hDel(keys.user(userId), ['flair', 'flairTier', 'flairBosses', 'flairBg']);
};
