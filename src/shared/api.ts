/**
 * Request and response bodies for `/api/*` (PLAN §3.1). The client receives
 * the whole plate, answers included, so feedback is instant; the server keeps
 * its own copy and re-scores every run from it.
 */
import type { Card } from './deck';
import type { Plate, Round, Shape } from './types';

/**
 * A first-miss tip, one per round kind: match, and each harmony shape
 * (PLAN §5.1, §9.11). Stored as `user:{id}.tip:{kind}`.
 */
export type TipKind = 'match' | Shape;

export const tipKindFor = (round: Round): TipKind =>
  round.kind === 'match' ? 'match' : round.shape;

/** A pick as the server stored it: `ms` is the clamped round time. */
export type StoredPick = { choice: number; ms: number };

/** Place on the plate's leaderboard, 1-based. */
export type Standing = { rank: number; of: number };

export type StreakView = { current: number; best: number };

export type RunView = {
  started: boolean;
  done: boolean;
  picks: StoredPick[];
  /** Server-computed from `picks` with the shared `scoreRun`. */
  score: number;
  lit: number;
  ms: number;
  /** Multiplier the next round would use, in tenths. */
  multiplierTenths: number;
  /** Counted for the board and the streak: finished before the plate closed. */
  onTime: boolean;
  /** Set once the run is done and on time. */
  standing: Standing | null;
  /** The week's boss trophy, when this run's Sunday finale earned it. */
  trophy: Trophy | null;
};

/** A boss trophy: the Sunday finale of a week, answered right (PLAN §2.6). */
export type Trophy = {
  /** 0-based week since the epoch. */
  week: number;
  shape: Shape;
  /** The finale's colour (the plate's featured hex). */
  hex: string;
  /** The Sunday plate's date. */
  date: string;
};

/** One slot on the shelf per calendar week, in order (PLAN §2.6). */
export type TrophySlot = {
  week: number;
  shape: Shape;
  /** Monday and Sunday of the week, `YYYY-MM-DD`. */
  monday: string;
  sunday: string;
  state: 'earned' | 'missed' | 'open' | 'upcoming';
  trophy: Trophy | null;
};

export type TrophiesResponse = { type: 'trophies'; slots: TrophySlot[] };

/**
 * `namers` (M8b): ranked by crowned names, then duel wins. Its rows carry
 * crowns in `points` and duel wins in `plays`; `ms` is 0.
 */
export type BoardTab = 'today' | 'week' | 'all' | 'namers';

export type BoardPlayer = {
  name: string;
  /** Cached `getSnoovatarUrl`, or null: the client draws a disc instead. */
  avatar: string | null;
  /** Hex for the fallback disc. */
  disc: string;
  /** Current streak, 0 once a whole day is missed (PLAN §9.12). */
  streak: number;
};

export type BoardRow = BoardPlayer & {
  /** 1-based among visible players: a hidden player ahead doesn't take a place. */
  rank: number;
  points: number;
  /** Today: total ms. Week and all time: plates counted. */
  ms: number;
  plays: number;
};

export type BoardResponse = {
  type: 'board';
  tab: BoardTab;
  plate: number;
  /** Monday of the plate's week, and plates posted in it so far. */
  monday: string;
  weekPlates: number;
  /** Players on this board (hidden ones included). */
  of: number;
  rows: BoardRow[];
  /** Today only: fastest run with at least 10 lit. */
  fastest: { name: string; ms: number } | null;
  /** Today only: on-time finishers and how many got the finale. */
  finale: { n: number; correct: number } | null;
  /** Null when logged out. `rank` is null when not on this board. */
  you:
    | (BoardPlayer & {
        rank: number | null;
        points: number;
        ms: number;
        plays: number;
        hidden: boolean;
        best: number;
      })
    | null;
};

export type HideRequest = { hidden: boolean };
export type HideResponse = { type: 'hide'; hidden: boolean };
export type SubscribeResponse = { type: 'subscribe'; subscribed: boolean };

export type InitResponse =
  | {
      type: 'init';
      status: 'ok';
      postId: string;
      plate: Plate;
      /** Epoch ms when the next plate posts and this one stops counting. */
      closesAt: number;
      serverNow: number;
      /** Null when logged out; logged-out runs stay on the client (M12). */
      user: { userId: string; username: string } | null;
      run: RunView | null;
      streak: StreakView | null;
      /** Tips this account has already been shown (PLAN §9.11). */
      tipsSeen: TipKind[];
      /** On-time finishers so far, for the start screen. */
      played: number;
      /** Whether "Join r/…" was used; the menu hides it after (PLAN §2.7). */
      subscribed: boolean;
      subredditName: string;
      /** The previous plate's crowned colour name, if any (PLAN §2.7). */
      yesterday: CrownedName | null;
      /** This player's share comment on this plate, if already shared. */
      shared: string | null;
      /** This player's name on the previous plate and its duels (M8b). */
      lastName: MyName | null;
    }
  | { type: 'init'; status: 'no-plate'; postId: string };

export type StartResponse = { type: 'start'; run: RunView };

export type PickRequest = {
  /** 0-based round index; must be the next unanswered round. */
  round: number;
  choice: number;
  /** Client clock for the round (pauses while hidden, stops in feedback). */
  ms: number;
  /**
   * Wall-clock time of the tap (`Date.now()`), so picks queued offline and
   * delivered together are timed when they were made. The server trusts it
   * only within a short window before arrival.
   */
  sentAt?: number;
};

export type PickResponse = {
  type: 'pick';
  /** True when this round was already answered; the stored pick stands. */
  duplicate: boolean;
  round: number;
  correct: boolean;
  /** The stored pick for `round`: the first one ever written. */
  pick: StoredPick;
  run: RunView;
  /**
   * Set on a miss when this pick was the first ever to claim the tip for its
   * round kind, so it shows once per account across views and devices.
   */
  tip: TipKind | null;
};

export type FinishResponse = {
  type: 'finish';
  run: RunView;
  streak: StreakView;
};

// ---------------------------------------------------------------- M6

/** A plate's crowned colour name (`named`, PLAN §2.7). */
export type CrownedName = {
  plate: number;
  name: string;
  by: string;
  hex: string;
  commentId: string;
  /** Set by a moderator's "Crown this colour name" rather than the tally. */
  byMod: boolean;
  /** The plate's date, `YYYY-MM-DD`. */
  date: string;
};

// ---------------------------------------------------------------- M8b

/** One side of a duel: a player's name, or a palette or crowned name. */
export type DuelSide = {
  name: string;
  /** The namer, or null for a palette name. */
  by: string | null;
};

/**
 * Others who judged the same pair before you: how many, and how many of
 * them picked what you picked ("68% agreed with you", PLAN §9.42).
 */
export type Agreement = { agreed: number; others: number };

export type DuelView = {
  hex: string;
  sides: [DuelSide, DuelSide];
  /** The side you picked, once voted. */
  vote: 0 | 1 | null;
  agreement: Agreement | null;
};

/** Your name on a plate, with its duel record so far. */
export type MyName = {
  name: string;
  hex: string;
  permalink: string;
  source: NameSource;
  wins: number;
  duels: number;
};

export type NameSource = 'cards' | 'typed';

/** Name Court on this plate, for this player (PLAN §9.42). */
export type CourtView = {
  type: 'court';
  plate: number;
  /** Until the plate closes, and only after the run is finished. */
  open: boolean;
  /** Today's colours with no crowned name yet: where the spin can land. */
  nameable: string[];
  /** Where your spin landed, or null before the spin. */
  colour: string | null;
  /** 0, or 1 after the one redraw. */
  draw: number;
  /** Five cards once spun, empty before. */
  hand: Card[];
  mine: MyName | null;
  /** Duels served so far, oldest first; the last may wait for your vote. */
  duels: DuelView[];
  /** Duels per player per plate. */
  duelsMax: number;
};

export type CourtNameRequest =
  | { source: 'cards'; cards: [string, string] }
  | { source: 'typed'; name: string };

export type CourtNameResponse =
  | { type: 'court-name'; status: 'posted'; court: CourtView; asApp: boolean }
  | { type: 'court-name'; status: 'rejected'; message: string };

export type DuelVoteRequest = { duel: number; pick: 0 | 1 };

export type AtlasEntry = {
  hex: string;
  name: string;
  by: string;
  plate: number;
  date: string;
};

/** The Colour Atlas: every crowned colour, newest first (PLAN §9.42). */
export type AtlasResponse = { type: 'atlas'; entries: AtlasEntry[]; count: number };

export type ShareRequest = { message: string };

export type ShareResponse =
  | {
      type: 'share';
      status: 'posted' | 'already';
      permalink: string;
      asApp: boolean;
    }
  | { type: 'share'; status: 'rejected'; message: string };

export type ErrorResponse = { type: 'error'; message: string };
