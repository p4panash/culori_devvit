/**
 * The original `useGame` renderHook tests (chromatic-valley gameLogic.test.ts),
 * rewritten against the pure reducer. Lives, levels and countdown tests are
 * dropped with those mechanics.
 */
import { describe, expect, it } from 'vitest';
import { SCORING } from '../config';
import { scoreRun } from './scoring';
import {
  createRun,
  currentRoundMs,
  runClockMs,
  runReducer,
  type RunAction,
  type RunState,
} from './runReducer';

// Answers 0,1,2,0,1,2…, three chips per round.
const plate = {
  rounds: Array.from({ length: 12 }, (_, i) => ({
    answer: i % 3,
    choices: [0, 1, 2].map(() => ({ hex: '#808080', l: 0.6, c: 0, h: 0 })),
  })),
};
const answerOf = (i: number): number => i % 3;
const wrongOf = (i: number): number => (i + 1) % 3;

const run = (
  actions: RunAction[],
  from: RunState = createRun(plate)
): RunState => actions.reduce(runReducer, from);

/** Draw round, pick after `ms`, advance. */
const play = (s: RunState, choice: number, ms: number, at = 0): RunState =>
  run(
    [
      { type: 'drawn', at },
      { type: 'pick', choice, at: at + ms },
      { type: 'next' },
    ],
    s
  );

describe('run reducer: initial state', () => {
  it('starts ready with nothing scored', () => {
    const s = createRun(plate);
    expect(s.status).toBe('ready');
    expect(s.round).toBe(0);
    expect(s.score).toBe(0);
    expect(s.lit).toBe(0);
    expect(s.multiplierTenths).toBe(10);
  });

  it('start moves to playing; the clock waits for the round to be drawn', () => {
    const s = run([{ type: 'start' }]);
    expect(s.status).toBe('playing');
    expect(s.clockStartedAt).toBeNull();
    expect(runClockMs(s, 5000)).toBe(0);
  });
});

describe('run reducer: answers', () => {
  it('a correct answer scores, lights a window and raises the multiplier', () => {
    const s = run([
      { type: 'start' },
      { type: 'drawn', at: 1000 },
      { type: 'pick', choice: answerOf(0), at: 3000 },
    ]);
    expect(s.status).toBe('feedback');
    expect(s.score).toBe(150);
    expect(s.lit).toBe(1);
    expect(s.multiplierTenths).toBe(11);
    expect(s.results[0]).toMatchObject({ choice: 0, correct: true, ms: 2000 });
  });

  it('a wrong answer scores 0 and resets the multiplier', () => {
    let s = run([{ type: 'start' }]);
    s = play(s, answerOf(0), 1000);
    s = play(s, answerOf(1), 1000);
    expect(s.multiplierTenths).toBe(12);
    s = run(
      [
        { type: 'drawn', at: 0 },
        { type: 'pick', choice: wrongOf(2), at: 1000 },
      ],
      s
    );
    expect(s.results[2]?.points).toBe(0);
    expect(s.results[2]?.correct).toBe(false);
    expect(s.multiplierTenths).toBe(10);
    expect(s.lit).toBe(2);
  });

  it('ignores picks while showing feedback (the original processing guard)', () => {
    const s = run([
      { type: 'start' },
      { type: 'drawn', at: 0 },
      { type: 'pick', choice: 0, at: 500 },
    ]);
    const again = runReducer(s, { type: 'pick', choice: 1, at: 600 });
    expect(again).toBe(s);
  });

  it('ignores picks when not playing, before the round is drawn, or out of range', () => {
    const ready = createRun(plate);
    expect(runReducer(ready, { type: 'pick', choice: 0, at: 1 })).toBe(ready);
    const undrawn = run([{ type: 'start' }]);
    expect(runReducer(undrawn, { type: 'pick', choice: 0, at: 1 })).toBe(
      undrawn
    );
    const drawn = run([{ type: 'drawn', at: 0 }], undrawn);
    expect(runReducer(drawn, { type: 'pick', choice: 3, at: 1 })).toBe(drawn);
    expect(runReducer(drawn, { type: 'pick', choice: -1, at: 1 })).toBe(drawn);
  });

  it('finishes after 12 rounds with the maximum for a perfect fast run', () => {
    let s = run([{ type: 'start' }]);
    for (let i = 0; i < 12; i++) s = play(s, answerOf(i), 2500, i * 10_000);
    expect(s.status).toBe('done');
    expect(s.score).toBe(3075);
    expect(s.lit).toBe(12);
    expect(s.ms).toBe(12 * 2500);
    expect(runReducer(s, { type: 'pick', choice: 0, at: 0 })).toBe(s);
  });
});

describe('run reducer: clock', () => {
  it('stops while the page is hidden', () => {
    const s = run([
      { type: 'start' },
      { type: 'drawn', at: 0 },
      { type: 'pause', at: 1000 },
      { type: 'resume', at: 61_000 },
      { type: 'pick', choice: 0, at: 62_000 },
    ]);
    expect(s.results[0]?.ms).toBe(2000);
  });

  it('does not start a round hidden in the background', () => {
    let s = run([
      { type: 'start' },
      { type: 'pause', at: 0 },
      { type: 'drawn', at: 10 },
    ]);
    expect(currentRoundMs(s, 5000)).toBe(0);
    s = run(
      [
        { type: 'resume', at: 5000 },
        { type: 'pick', choice: 0, at: 6000 },
      ],
      s
    );
    expect(s.results[0]?.ms).toBe(1000);
  });

  it('does not count the feedback transition', () => {
    let s = run([{ type: 'start' }]);
    s = play(s, 0, 1000, 0);
    expect(runClockMs(s, 999_999)).toBe(1000);
  });
});

describe('run reducer: restore', () => {
  it('rebuilds score and position from stored picks', () => {
    const picks = [
      { choice: answerOf(0), ms: 2000 },
      { choice: wrongOf(1), ms: 4000 },
      { choice: answerOf(2), ms: 15000 },
    ];
    const s = runReducer(createRun(plate), { type: 'restore', picks });
    expect(s.status).toBe('playing');
    expect(s.round).toBe(3);
    expect(s.lit).toBe(2);
    expect(s.score).toBe(150 + 0 + 100);
    expect(s.ms).toBe(21000);
  });

  it('a full restore is done', () => {
    const picks = Array.from({ length: 12 }, (_, i) => ({
      choice: answerOf(i),
      ms: 1000,
    }));
    const s = runReducer(createRun(plate), { type: 'restore', picks });
    expect(s.status).toBe('done');
    expect(s.score).toBe(3075);
  });

  it('carries the round in progress clock, banked until drawn', () => {
    const picks = [{ choice: answerOf(0), ms: 2000 }];
    let s = runReducer(createRun(plate), {
      type: 'restore',
      picks,
      roundMs: 1500,
    });
    expect(s.roundMs).toBe(1500);
    expect(runClockMs(s, 50_000)).toBe(3500);
    s = run([{ type: 'drawn', at: 10_000 }], s);
    expect(currentRoundMs(s, 10_400)).toBe(1900);
    s = run([{ type: 'pick', choice: answerOf(1), at: 10_400 }], s);
    expect(s.results[1]?.ms).toBe(1900);
  });

  it('ignores a carried clock that is missing, negative or for a done run', () => {
    const one = [{ choice: answerOf(0), ms: 2000 }];
    expect(
      runReducer(createRun(plate), { type: 'restore', picks: one, roundMs: -5 })
        .roundMs
    ).toBe(0);
    expect(
      runReducer(createRun(plate), {
        type: 'restore',
        picks: one,
        roundMs: Number.NaN,
      }).roundMs
    ).toBe(0);
    const all = Array.from({ length: 12 }, (_, i) => ({
      choice: answerOf(i),
      ms: 1000,
    }));
    expect(
      runReducer(createRun(plate), {
        type: 'restore',
        picks: all,
        roundMs: 900,
      }).roundMs
    ).toBe(0);
  });
});

describe('run reducer: the Sunday bonus (PLAN §9.59)', () => {
  const playAll = (s: RunState, finaleRight: boolean): RunState => {
    let out = run([{ type: 'start' }], s);
    for (let i = 0; i < 12; i++) {
      out = play(out, i === 11 && !finaleRight ? wrongOf(i) : answerOf(i), 2000, i * 10_000);
    }
    return out;
  };
  const picks = (finaleRight: boolean) =>
    Array.from({ length: 12 }, (_, i) => ({ correct: i < 11 || finaleRight, ms: 2000 }));

  it('adds the bonus to the score when Sunday\'s finale is right, as the server does', () => {
    const s = playAll(createRun({ ...plate, weekday: 6 }), true);
    expect(s.score).toBe(scoreRun(picks(true), 12).score + SCORING.bossBonus);
    expect(s.score).toBe(scoreRun(picks(true), 12, true).score);
  });

  it('adds nothing when the finale is missed', () => {
    const s = playAll(createRun({ ...plate, weekday: 6 }), false);
    expect(s.score).toBe(scoreRun(picks(false), 12).score);
  });

  it('adds nothing on other days', () => {
    const s = playAll(createRun({ ...plate, weekday: 2 }), true);
    expect(s.score).toBe(scoreRun(picks(true), 12).score);
  });
});
