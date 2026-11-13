/**
 * Request and response bodies for `/api/*` (PLAN §3.1). The client receives
 * the whole plate, answers included, so feedback is instant; the server keeps
 * its own copy and re-scores every run from it.
 */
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
};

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
    }
  | { type: 'init'; status: 'no-plate'; postId: string };

export type StartResponse = { type: 'start'; run: RunView };

export type PickRequest = {
  /** 0-based round index; must be the next unanswered round. */
  round: number;
  choice: number;
  /** Client clock for the round (pauses while hidden, stops in feedback). */
  ms: number;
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

export type ErrorResponse = { type: 'error'; message: string };
