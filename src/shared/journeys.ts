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
  /** Name today's colour: a suggestion was posted. Details `user` / `app`. */
  'name_submit',
  /** The name sheet opened from the result card. */
  'names_open',
  /** The leaderboard opened. Details `card` (the row) / `menu`. */
  'leaderboard_open',
  /** The trophy shelf opened from the menu. */
  'trophies_open',
  /** The header menu opened. */
  'menu_open',
  /** "How to play" on the start screen. */
  'how_open',
  /** Join r/…: the subscribe worked. */
  'join',
  /** Sound toggled in the menu. Details `on` / `off`. */
  'sound_toggle',
  /** Hide me on the leaderboard. Details `on` / `off`. */
  'hide_toggle',
  /** The header's full-screen button. Collapse is Reddit's own (§9.29). */
  'expand',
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
