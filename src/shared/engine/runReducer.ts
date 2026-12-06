/**
 * The run state machine (PLAN §4.2: replaces the original `useGame` hook).
 *
 * Pure: every time-dependent action carries its own timestamp `at` (ms), so the
 * reducer is deterministic and testable, and the server can replay it. The
 * clock for a round starts when the round is fully drawn, stops during the
 * feedback transition, and pauses while the page is hidden (PLAN §2.6, §5.2).
 */
import { isBossDay, scoreRun, type RoundPick, type ScoredRound } from './scoring';

export type RunStatus = 'ready' | 'playing' | 'feedback' | 'done';

export type RunResult = ScoredRound & { choice: number };

export type RunState = {
  status: RunStatus;
  /** Correct choice index per round. */
  answers: readonly number[];
  /** Number of chips per round. */
  chipCounts: readonly number[];
  /**
   * A Sunday plate: a right finale adds the boss bonus to `score`, as the
   * server's scoring does (PLAN §9.59).
   */
  boss: boolean;
  /** Index of the round on screen (0-based). */
  round: number;
  results: RunResult[];
  score: number;
  lit: number;
  /** Total clock time of finished rounds. */
  ms: number;
  /** Multiplier the current round will use, in tenths. */
  multiplierTenths: number;
  /** When the running clock last (re)started, or null if not running. */
  clockStartedAt: number | null;
  /** Clock time already banked for the current round (across pauses). */
  roundMs: number;
  /** True once the current round is fully drawn and the clock may run. */
  drawn: boolean;
  /** True while the page is hidden. */
  paused: boolean;
};

export type RunAction =
  | { type: 'start' }
  | { type: 'drawn'; at: number }
  | { type: 'pick'; choice: number; at: number }
  | { type: 'next' }
  | { type: 'pause'; at: number }
  | { type: 'resume'; at: number }
  /**
   * Rebuild from picks stored on the server (resume, other view mode).
   * `roundMs` is clock time already spent on the round in progress, carried
   * between views in local storage (PLAN §3.1); it is banked, not running.
   */
  | {
      type: 'restore';
      picks: readonly { choice: number; ms: number }[];
      roundMs?: number | undefined;
    };

/**
 * Only answers, chip counts and the weekday (for the Sunday bonus) are
 * needed, so any plate-shaped value works.
 */
export type RunPlate = {
  rounds: readonly { answer: number; choices: readonly unknown[] }[];
  weekday?: number;
};

export const createRun = (plate: RunPlate): RunState => ({
  status: 'ready',
  answers: plate.rounds.map((r) => r.answer),
  chipCounts: plate.rounds.map((r) => r.choices.length),
  boss: plate.weekday !== undefined && isBossDay({ weekday: plate.weekday }),
  round: 0,
  results: [],
  score: 0,
  lit: 0,
  ms: 0,
  multiplierTenths: scoreRun([]).nextMultiplierTenths,
  clockStartedAt: null,
  roundMs: 0,
  drawn: false,
  paused: false,
});

/** Clock reading for the current round at time `now`. */
export const currentRoundMs = (s: RunState, now: number): number =>
  s.roundMs +
  (s.clockStartedAt === null ? 0 : Math.max(0, now - s.clockStartedAt));

/** Total run clock at time `now`, for the header. */
export const runClockMs = (s: RunState, now: number): number =>
  s.ms + (s.status === 'playing' ? currentRoundMs(s, now) : 0);

/** The plate's own round count: 16, or 12 on plates made before v3. */
const totalRounds = (s: RunState): number => s.answers.length;

const withPicks = (
  s: RunState,
  picks: readonly { choice: number; ms: number }[]
): RunState => {
  const rp: RoundPick[] = picks.map((p, i) => ({
    correct: p.choice === s.answers[i],
    ms: p.ms,
  }));
  const scored = scoreRun(rp, s.answers.length, s.boss);
  const results: RunResult[] = scored.rounds.map((r, i) => ({
    ...r,
    choice: picks[i]?.choice ?? -1,
  }));
  return {
    ...s,
    results,
    score: scored.score,
    lit: scored.lit,
    ms: scored.ms,
    multiplierTenths: scored.nextMultiplierTenths,
  };
};

export const runReducer = (s: RunState, a: RunAction): RunState => {
  switch (a.type) {
    case 'start':
      return s.status === 'ready' ? { ...s, status: 'playing' } : s;

    case 'drawn':
      if (s.status !== 'playing' || s.drawn) return s;
      return { ...s, drawn: true, clockStartedAt: s.paused ? null : a.at };

    case 'pause':
      if (s.paused) return s;
      return {
        ...s,
        paused: true,
        roundMs: currentRoundMs(s, a.at),
        clockStartedAt: null,
      };

    case 'resume':
      if (!s.paused) return s;
      return {
        ...s,
        paused: false,
        clockStartedAt: s.status === 'playing' && s.drawn ? a.at : null,
      };

    case 'pick': {
      // Ignore picks outside a live round: before it is drawn, during the
      // feedback transition, while paused, or after the run.
      if (s.status !== 'playing' || !s.drawn || s.paused) return s;
      const chips = s.chipCounts[s.round] ?? 0;
      if (!Number.isInteger(a.choice) || a.choice < 0 || a.choice >= chips)
        return s;
      const ms = currentRoundMs(s, a.at);
      const picks = [
        ...s.results.map((r) => ({ choice: r.choice, ms: r.ms })),
        { choice: a.choice, ms },
      ];
      return {
        ...withPicks(s, picks),
        status: 'feedback',
        clockStartedAt: null,
        roundMs: 0,
        drawn: false,
      };
    }

    case 'next': {
      if (s.status !== 'feedback') return s;
      const round = s.round + 1;
      return round >= totalRounds(s)
        ? { ...s, status: 'done', round: totalRounds(s) - 1 }
        : { ...s, status: 'playing', round };
    }

    case 'restore': {
      const picks = a.picks.slice(0, totalRounds(s));
      const restored = withPicks(s, picks);
      const done = picks.length >= totalRounds(s);
      return {
        ...restored,
        status: done
          ? 'done'
          : picks.length > 0 || s.status !== 'ready'
            ? 'playing'
            : 'ready',
        round: done ? totalRounds(s) - 1 : picks.length,
        clockStartedAt: null,
        roundMs:
          done || a.roundMs === undefined || !Number.isFinite(a.roundMs)
            ? 0
            : Math.max(0, a.roundMs),
        drawn: false,
      };
    }
  }
};

/** The pick just made, during feedback. */
export const lastResult = (s: RunState): RunResult | undefined =>
  s.results[s.results.length - 1];
