/**
 * Journeys vocabulary (PLAN §3.6, `JOURNEY_MAP.md`). One journey is one plate
 * run. The client fires events on the tap that commits an action, never on
 * a view; the server's telemetry routes accept only the names and the
 * detail format below, so no username or free text can reach Reddit's
 * telemetry even from a modified client.
 */
import type { Round } from './types';

/** `Journey.Interaction` actions this app sends. */
export const JOURNEY_ACTIONS = [
  /** Comment your score: the comment was posted. Details `user` / `app`. */
  'share_comment',
  /** The share icon beside it: the share sheet or the clipboard. */
  'share_sheet',
  /**
   * A colour name was posted as the player's comment. Details `new` (the
   * colour had no crown) / `challenge` (it had one, §9.46).
   */
  'name_submit',
  /** "Name a colour, win a crown" on the result card. */
  'names_open',
  /** Named colours (was the Swatch Book, §9.72) opened from the header menu. */
  'atlas_open',
  /** "This week" from the header menu (§9.54). Retired 28 Nov (§9.71); still accepted from older views. */
  'week_open',
  /** A day's finale tried in the week view. Details `d0`–`d6` (Mon–Sun). Retired with it. */
  'week_try',
  /** The prologue (§9.55). Details `start` (Play), `skip`, `done` (all three rounds). */
  'prologue',
  /** The leaderboard opened. Details `card` (the row) / `menu`. */
  'leaderboard_open',
  /** The header menu opened. */
  'menu_open',
  /** "How to play" on the start screen. */
  'how_open',
  /**
   * A tip card's "Got it". Details `how|s12`: which card and whole seconds
   * on screen, capped at 99. Only How to play is a card since 16 Nov.
   */
  'tip_closed',
  /** The result card's windows: Today's colours by name. */
  'colours_open',
  /** Join r/…: the subscribe worked. */
  'join',
  /** Hide me on the leaderboard. Details `on` / `off`. */
  'hide_toggle',
  /** The header's full-screen button. Collapse is Reddit's own (§9.29). */
  'expand',
  /** A tap on the colour vote that counted. Details `theme` / `random` / `mix` (§9.62). */
  'vote',
  /**
   * The vote opened from the game. Details `card` (the result card's line,
   * opened in place) / `menu` (the header menu, to the vote post).
   */
  'vote_open',
  /** Flair (M10): the result card's offer or the menu. Details `on` / `off`. */
  'flair',
  /** Free play opened (§9.72). Details `start` (start screen) / `card` (result card). */
  'free_play',
  /** The header's sound button (§9.71). Details `on` / `off`. */
  'sound',
] as const;

export type JourneyAction = (typeof JOURNEY_ACTIONS)[number];

const ACTIONS: ReadonlySet<string> = new Set<string>(JOURNEY_ACTIONS);

/** `Journey.Progress` action, one per answered round. */
export const ROUND_ACTION = 'round';

export const isJourneyAction = (s: string): s is JourneyAction => ACTIONS.has(s);

/**
 * Detail strings: lower-case letters, digits, `_` and `|`, at most 40
 * characters. Wide enough for `r05|triangle|s1|d32|hit`, too narrow for a
 * name or a sentence.
 */
const DETAIL = /^[a-z0-9_|]{1,40}$/;

export const isJourneyDetail = (s: string): boolean => DETAIL.test(s);

/** `how|s12`: a tip card and its whole seconds on screen, at most 99. */
export const tipClosedDetail = (card: 'how', ms: number): string =>
  `${card}|s${Math.min(99, Math.max(0, Math.floor(ms / 1000)))}`;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * `Journey.Progress` details for an answered round: slot, kind, the dial and
 * the outcome, e.g. `r05|triangle|s1|d32|hit` or `r02|match|easy|miss`.
 */
export const roundDetail = (round: Round, correct: boolean): string => {
  const outcome = correct ? 'hit' : 'miss';
  const slot = `r${pad2(round.slot)}`;
  if (round.kind === 'match') return `${slot}|match|${round.tier}|${outcome}`;
  return `${slot}|${round.shape}|s${round.scaffold}|d${Math.round(round.delta)}|${outcome}`;
};
