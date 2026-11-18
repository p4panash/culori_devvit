/**
 * Request and response bodies for `/api/*` (PLAN §3.1). The client receives
 * the whole plate, answers included, so feedback is instant; the server keeps
 * its own copy and re-scores every run from it.
 */
import type { PoolName } from './court';
import type { HarmonyRound, Plate, Round, Shape, Weekday } from './types';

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
  /**
   * The Sunday boss bonus in `score` (PLAN §9.59): `SCORING.bossBonus` when
   * this run's Sunday finale was right, else 0.
   */
  bossBonus: number;
};

/**
 * `namers` (M8b): ranked by crowned names, then names posted. Its rows
 * carry crowns in `points` and names posted in `plays`; `ms` is 0.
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
      /** This player's name on the previous plate (M8b). */
      lastName: MyName | null;
      /** Play the three-round prologue first (§9.55). False when logged out: the client decides. */
      prologue: boolean;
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

/** Your name on a plate. */
export type MyName = {
  name: string;
  hex: string;
  permalink: string;
  /** It holds its colour's crown. */
  crowned: boolean;
};

/** A colour's current crown, with its comment's upvotes now. */
export type ColourCrown = {
  name: string;
  by: string;
  votes: number;
  /** The plate it was crowned on. */
  plate: number;
};

/** One of today's colours in the naming list (PLAN §9.46). */
export type CourtColour = {
  hex: string;
  /** You got this round right: the spin lands on one of these. */
  lit: boolean;
  /** Its crown from any plate, or null. A new name must beat its votes. */
  crown: ColourCrown | null;
  /** Its name before any crown: the round's own, or the nearest (`near`). */
  pool: PoolName | null;
};

/** Naming on this plate, for this player (PLAN §9.42, §9.46). */
export type CourtView = {
  type: 'court';
  plate: number;
  /** Until the plate closes, and only after the run is finished. */
  open: boolean;
  /** The spin's colour: one you got right, fixed per player and plate. */
  colour: string | null;
  /** Today's colours, once each, in round order. */
  colours: CourtColour[];
  mine: MyName | null;
};

/** Name the spin's colour: a typed name. */
export type CourtNameRequest = { hex: string; name: string };

export type CourtNameResponse =
  | { type: 'court-name'; status: 'posted'; court: CourtView; asApp: boolean }
  | { type: 'court-name'; status: 'rejected'; message: string };

export type AtlasEntry = {
  hex: string;
  name: string;
  by: string;
  plate: number;
  date: string;
};

/** The Swatch Book: every crowned colour, newest first (PLAN §9.42). */
export type AtlasResponse = { type: 'atlas'; entries: AtlasEntry[]; count: number };

/**
 * One day of the week view (PLAN §9.54): its finale, real once the day is
 * closed or you've played it, otherwise a demo with the same shape,
 * scaffold, chips and target. Null if no demo could be built.
 */
export type WeekDay = {
  date: string;
  weekday: Weekday;
  /** The live plate's day. */
  today: boolean;
  real: boolean;
  round: HarmonyRound | null;
};

export type WeekResponse = { type: 'week'; monday: string; shape: Shape; days: WeekDay[] };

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

// ---------------------------------------------------------------- M9 vote

/** One palette on the vote post, with what the strip needs to draw it. */
export type VoteCandidate = {
  id: string;
  name: string;
  /** Ring colours at the palette's L and C, eight hues 45° apart. */
  strip: string[];
  /** The paper tone on Lantern's light and dark grounds. */
  paper: { light: string; dark: string };
};

export type VoteStatus = 'preparing' | 'open' | 'locked';

export type VoteResponse = {
  type: 'vote';
  /** Monday of the week the vote decides. */
  monday: string;
  status: VoteStatus;
  candidates: VoteCandidate[];
  /** The candidate you voted for, or null. */
  mine: string | null;
  /**
   * Votes per candidate id: shown once you've voted, and to everyone after
   * the lock (PLAN §9.57); null otherwise.
   */
  tally: Record<string, number> | null;
  /** The winning palette's id, after the lock. */
  winner: string | null;
  /** Plate № of the decided week's Monday ("Starts Monday with Plate № 8"). */
  startsWith: number;
  /** When the vote locks, ms. */
  locksAt: number;
};

export type VoteRequest = { candidate: string };
