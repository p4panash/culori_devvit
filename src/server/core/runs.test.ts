import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { ROUND_COUNT, SCORING } from '../../shared/config';
import { MAX_SCORE, scoreRun } from '../../shared/engine/scoring';
import type { Plate } from '../../shared/types';
import { keys } from './keys';
import { boardScore, getStanding, topOfBoard } from './leaderboard';
import { ensurePlate } from './plates';
import {
  CLAMP_SLACK_MS,
  FLOOR_ALLOWANCE_MS,
  SENT_AT_WINDOW_MS,
  pickTime,
  RunError,
  finishRun,
  getRun,
  getTipsSeen,
  recordPick,
  startRun,
} from './runs';
import { tipKindFor } from '../../shared/api';
import { currentStreak, getStreak } from './streaks';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const at = (iso: string): number => Date.parse(iso);
/** Plate № 1, Monday 23 Nov; it closes at 09:00 UTC on 24 Nov. */
const DAY1 = '2026-11-23';
const OPEN = at('2026-11-23T12:00:00Z');

type Step = { correct: boolean; ms: number; gap?: number };

const choiceFor = (plate: Plate, round: number, correct: boolean): number => {
  const r = plate.rounds[round];
  if (r === undefined) throw new Error(`no round ${round}`);
  return correct ? r.answer : (r.answer + 1) % r.choices.length;
};

/** Starts a run at `startMs` and picks each step; `gap` defaults to ms + 700. */
const play = async (
  plate: Plate,
  userId: string,
  startMs: number,
  steps: Step[]
) => {
  await startRun(plate, userId, startMs);
  let now = startMs;
  let last;
  for (const [k, s] of steps.entries()) {
    now += s.gap ?? s.ms + 700;
    last = await recordPick(plate, userId, userId, now, {
      round: k,
      choice: choiceFor(plate, k, s.correct),
      ms: s.ms,
    });
  }
  return { last, now };
};

const allCorrect = (ms: number): Step[] =>
  Array.from({ length: ROUND_COUNT }, () => ({ correct: true, ms }));

test('a double pick keeps the first answer', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_a', OPEN);
  const wrong = choiceFor(plate, 0, false);
  const first = await recordPick(plate, 't2_a', 'a', OPEN + 2000, {
    round: 0,
    choice: wrong,
    ms: 1500,
  });
  expect(first.duplicate).toBe(false);
  expect(first.correct).toBe(false);

  const again = await recordPick(plate, 't2_a', 'a', OPEN + 2500, {
    round: 0,
    choice: choiceFor(plate, 0, true),
    ms: 100,
  });
  expect(again.duplicate).toBe(true);
  expect(again.correct).toBe(false);
  expect(again.pick).toEqual({ choice: wrong, ms: 1500 });
  expect(again.run.picks).toHaveLength(1);
});

test('concurrent picks of the same round store exactly one', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_a', OPEN);
  const results = await Promise.all(
    [0, 1].map((choice) =>
      recordPick(plate, 't2_a', 'a', OPEN + 2000, {
        round: 0,
        choice,
        ms: 1000,
      })
    )
  );
  expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
  const run = await getRun(plate, 't2_a');
  expect(run?.picks).toHaveLength(1);
});

test('picks must come in order and be valid', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_a', OPEN);
  const pick = (round: number, choice: number) =>
    recordPick(plate, 't2_a', 'a', OPEN + 1000, { round, choice, ms: 500 });
  await expect(pick(1, 0)).rejects.toMatchObject({ status: 409 });
  await expect(pick(0, 9)).rejects.toMatchObject({ status: 400 });
  await expect(pick(ROUND_COUNT, 0)).rejects.toBeInstanceOf(RunError);
  await expect(
    finishRun(plate, 't2_a', 'a', OPEN + 2000)
  ).rejects.toMatchObject({ status: 409 });
});

test('round times are clamped to the server clock', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_a', OPEN);
  // Claims 20 s, but only 2 s of wall clock passed: stored as 2 s + slack.
  const slow = await recordPick(plate, 't2_a', 'a', OPEN + 2000, {
    round: 0,
    choice: choiceFor(plate, 0, true),
    ms: 20_000,
  });
  expect(slow.pick.ms).toBe(2000 + CLAMP_SLACK_MS);
  // A negative claim becomes 0, which earns no quick bonus (< 400 ms).
  const neg = await recordPick(plate, 't2_a', 'a', OPEN + 4500, {
    round: 1,
    choice: choiceFor(plate, 1, true),
    ms: -50,
  });
  expect(neg.pick.ms).toBe(0);
  // An honest claim under the wall clock is kept as sent.
  const ok = await recordPick(plate, 't2_a', 'a', OPEN + 10_500, {
    round: 2,
    choice: choiceFor(plate, 2, true),
    ms: 4200,
  });
  expect(ok.pick.ms).toBe(4200);
});

test('a script answering instantly gets no quick bonus', async () => {
  const plate = await ensurePlate(DAY1);
  // Twelve correct picks 50 ms apart, each claiming 2 s.
  const { last } = await play(
    plate,
    't2_bot',
    OPEN,
    Array.from({ length: ROUND_COUNT }, () => ({
      correct: true,
      ms: 2000,
      gap: 50,
    }))
  );
  expect(last?.run.picks.every((p) => p.ms === 50 + CLAMP_SLACK_MS)).toBe(true);
  // 300 ms is under the 400 ms bonus floor: base points and multiplier only.
  expect(50 + CLAMP_SLACK_MS).toBeLessThan(SCORING.minBonusMs);
  expect(last?.run.score).toBe(
    scoreRun(
      Array.from({ length: ROUND_COUNT }, () => ({ correct: true, ms: 16_000 }))
    ).score
  );
});

test('a perfect fast run scores the 4,275 maximum', async () => {
  const plate = await ensurePlate(DAY1);
  const { last } = await play(plate, 't2_a', OPEN, allCorrect(2500));
  expect(MAX_SCORE).toBe(4275);
  expect(last?.run.score).toBe(4275);
  expect(last?.run.lit).toBe(16);
  expect(last?.run.done).toBe(true);
});

test('the server re-scores from stored picks; a miss resets the multiplier', async () => {
  const plate = await ensurePlate(DAY1);
  const steps: Step[] = allCorrect(5000).map((s, i) =>
    i === 4 ? { ...s, correct: false } : s
  );
  await startRun(plate, 't2_a', OPEN);
  let now = OPEN;
  for (const [k, s] of steps.entries()) {
    now += s.ms + 700;
    const r = await recordPick(plate, 't2_a', 'a', now, {
      round: k,
      choice: choiceFor(plate, k, s.correct),
      ms: s.ms,
    });
    // ×1.0 on round 1, ×1.4 going into round 5, back to ×1.0 after the miss.
    if (k === 3) expect(r.run.multiplierTenths).toBe(14);
    if (k === 4) expect(r.run.multiplierTenths).toBe(10);
    if (k === 5) expect(r.run.multiplierTenths).toBe(11);
  }
  const run = await getRun(plate, 't2_a');
  expect(run?.score).toBe(scoreRun(steps).score);
  expect(run?.lit).toBe(ROUND_COUNT - 1);
  expect(await redis.hGet(keys.run(1, 't2_a'), 'score')).toBe(
    String(scoreRun(steps).score)
  );
});

test('finishing twice counts once', async () => {
  const plate = await ensurePlate(DAY1);
  const { now } = await play(plate, 't2_a', OPEN, allCorrect(2500));
  const again = await finishRun(plate, 't2_a', 'a', now + 5000);
  expect(again.run.score).toBe(4275);
  expect(await redis.hGetAll(keys.dist(1))).toEqual({ '16': '1' });
  expect(await redis.hGet(keys.user('t2_a'), 'plays')).toBe('1');
  expect(await redis.zCard(keys.board(1))).toBe(1);
});

test('ranking orders by score, then by time', async () => {
  const plate = await ensurePlate(DAY1);
  await play(plate, 't2_fast', OPEN, allCorrect(2500)); // 4,275, 40 s
  await play(plate, 't2_slow', OPEN, allCorrect(2900)); // 4,275, 46.4 s
  const miss: Step[] = allCorrect(2500).map((s, i) =>
    i === 0 ? { ...s, correct: false } : s
  );
  await play(plate, 't2_miss', OPEN, miss);

  expect(await getStanding(1, 't2_fast')).toEqual({ rank: 1, of: 3 });
  expect(await getStanding(1, 't2_slow')).toEqual({ rank: 2, of: 3 });
  expect(await getStanding(1, 't2_miss')).toEqual({ rank: 3, of: 3 });
  expect(await getStanding(1, 't2_nobody')).toBeNull();

  const top = await topOfBoard(1, 10);
  expect(top.map((r) => r.userId)).toEqual(['t2_fast', 't2_slow', 't2_miss']);
  expect(top[0]).toMatchObject({ score: 4275, ms: 40_000 });
  expect(await redis.zScore(keys.fastest(1), 't2_fast')).toBe(40_000);
  expect(boardScore(100, 2_000_000)).toBe(100_000_000);
});

test('a run finished after the plate closes is kept but not counted', async () => {
  const plate = await ensurePlate(DAY1);
  const { last } = await play(
    plate,
    't2_late',
    at('2026-11-24T08:59:45Z'),
    allCorrect(2500)
  );
  expect(last?.run.done).toBe(true);
  expect(last?.run.onTime).toBe(false);
  expect(last?.run.standing).toBeNull();
  expect(await redis.zCard(keys.board(1))).toBe(0);
  expect(await currentStreak('t2_late', '2026-11-24')).toBe(0);
});

test('streak bits: consecutive days count, a missed day resets, best is kept', async () => {
  const u = 't2_streak';
  const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-27'];
  for (const date of dates) {
    const plate = await ensurePlate(date);
    await play(plate, u, at(`${date}T12:00:00Z`), allCorrect(2500));
  }
  // 23–25 is three days; 26 was missed; 27 starts again.
  expect(await getStreak(u, '2026-11-27')).toEqual({ current: 1, best: 3 });
  // On the 28th, before playing, the streak from the 27th is still alive.
  expect(await currentStreak(u, '2026-11-28')).toBe(1);
  // On the 29th it has lapsed, but the best stays.
  expect(await getStreak(u, '2026-11-29')).toEqual({ current: 0, best: 3 });
  // Bit 326 (23 Nov, 0-based day of year) is the one set for Plate № 1.
  const buf = await redis.getBuffer(keys.streak(u, 2026));
  const byte = buf?.[326 >> 3] ?? 0;
  expect((byte >> (7 - (326 & 7))) & 1).toBe(1);
});

test('streaks run across the new year', async () => {
  const u = 't2_ny';
  // Write bits directly; plates that far out need the remix calendar.
  await redis.bitfield(keys.streak(u, 2026), 'set', 'u1', 364, 1); // 31 Dec
  await redis.bitfield(keys.streak(u, 2027), 'set', 'u1', 0, 1); // 1 Jan
  expect(await currentStreak(u, '2027-01-01')).toBe(2);
});

test('a first-miss tip is claimed once per account and kind', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_tip', OPEN);
  const firstHarmony = plate.rounds.findIndex((r) => r.kind === 'harmony');
  const tips: (string | null)[] = [];
  let now = OPEN;
  for (let k = 0; k <= firstHarmony + 1; k++) {
    now += 3000;
    // Miss the first two match rounds and the first two harmony rounds.
    const r = plate.rounds[k];
    const miss = k < 2 || k === firstHarmony || k === firstHarmony + 1;
    const res = await recordPick(plate, 't2_tip', 'tip', now, {
      round: k,
      choice: choiceFor(plate, k, !miss),
      ms: 2000,
    });
    tips.push(res.tip);
    if (!miss) expect(res.tip).toBeNull();
    if (r !== undefined && k === firstHarmony) {
      expect(res.tip).toBe(tipKindFor(r));
    }
  }
  expect(tips[0]).toBe('match');
  expect(tips[1]).toBeNull();
  // The next harmony round is a mixed-in shape (§9.58): its first miss claims its own tip.
  const mixed = plate.rounds[firstHarmony + 1];
  if (mixed?.kind !== 'harmony' || mixed.shape === plate.shape) throw new Error('slot 6 should be a mixed shape');
  expect(tips[firstHarmony + 1]).toBe(tipKindFor(mixed));
  expect([...(await getTipsSeen('t2_tip'))].sort()).toEqual(['match', plate.shape, mixed.shape].sort());

  // A duplicate of a missed round never claims anything.
  const dup = await recordPick(plate, 't2_tip', 'tip', now + 3000, {
    round: 0,
    choice: choiceFor(plate, 0, false),
    ms: 2000,
  });
  expect(dup.duplicate).toBe(true);
  expect(dup.tip).toBeNull();

  // Another plate: the account has already seen the match tip.
  const plate2 = await ensurePlate('2026-11-24');
  await startRun(plate2, 't2_tip', OPEN + 86_400_000);
  const next = await recordPick(plate2, 't2_tip', 'tip', OPEN + 86_403_000, {
    round: 0,
    choice: choiceFor(plate2, 0, false),
    ms: 2000,
  });
  expect(next.tip).toBeNull();
  // Someone else still gets theirs.
  await startRun(plate2, 't2_other', OPEN + 86_400_000);
  const other = await recordPick(plate2, 't2_other', 'o', OPEN + 86_403_000, {
    round: 0,
    choice: choiceFor(plate2, 0, false),
    ms: 2000,
  });
  expect(other.tip).toBe('match');
});

test('concurrent misses from two views show the tip once', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_two', OPEN);
  const results = await Promise.all(
    [0, 1].map(() =>
      recordPick(plate, 't2_two', 'two', OPEN + 2000, {
        round: 0,
        choice: choiceFor(plate, 0, false),
        ms: 1000,
      })
    )
  );
  expect(results.filter((r) => r.tip === 'match')).toHaveLength(1);
});

test('a retry of the last round finishes a run whose first finish failed (REVIEW S1)', async () => {
  const plate = await ensurePlate(DAY1);
  const steps = allCorrect(2000);
  // All but the last pick through the API, then the last stored as if the
  // request had died after the pick's write and before finishRun.
  const { now } = await play(plate, 't2_crash', OPEN, steps.slice(0, ROUND_COUNT - 1));
  const last = ROUND_COUNT - 1;
  await redis.hSet(keys.run(plate.number, 't2_crash'), {
    [`p${last}`]: `${choiceFor(plate, last, true)},2000,${now + 2700}`,
  });
  const retry = await recordPick(plate, 't2_crash', 't2_crash', now + 3000, {
    round: last,
    choice: choiceFor(plate, last, true),
    ms: 2000,
  });
  expect(retry.duplicate).toBe(true);
  expect(retry.run.done).toBe(true);
  expect(await getStanding(plate.number, 't2_crash')).not.toBeNull();
});

test('a round can be reported at most FLOOR_ALLOWANCE_MS under the wall clock', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_slow', OPEN);
  // Took 30 s, claims 0.4 s for the full quick bonus.
  const r = await recordPick(plate, 't2_slow', 't2_slow', OPEN + 30_000, {
    round: 0,
    choice: choiceFor(plate, 0, true),
    ms: 400,
  });
  expect(r.pick.ms).toBe(30_000 - FLOOR_ALLOWANCE_MS);
});

test('picks queued offline keep their own timing through sentAt', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_off', OPEN);
  // Honest 2 s rounds, 2.7 s apart with feedback. The last four are made
  // during a drop-out and delivered together, 100 ms apart, once the
  // connection is back.
  const back = OPEN + ROUND_COUNT * 2700 + 500;
  let last;
  for (let k = 0; k < ROUND_COUNT; k++) {
    const sentAt = OPEN + (k + 1) * 2700;
    const cut = ROUND_COUNT - 4;
    const arrives = k < cut ? sentAt + 50 : back + (k - cut) * 100;
    last = await recordPick(plate, 't2_off', 't2_off', arrives, {
      round: k,
      choice: choiceFor(plate, k, true),
      ms: 2000,
      sentAt,
    });
  }
  expect(last?.run.picks.every((p) => p.ms === 2000)).toBe(true);
  expect(last?.run.score).toBe(MAX_SCORE);
});

test('a sentAt older than the window, or in the future, is ignored', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_old', OPEN);
  const now = OPEN + 60_000;
  expect(pickTime(now - SENT_AT_WINDOW_MS - 1, OPEN, now)).toBe(now);
  expect(pickTime(now + 5, OPEN, now)).toBe(now);
  expect(pickTime(OPEN - 1, OPEN, now)).toBe(now);
  expect(pickTime(now - 1000, OPEN, now)).toBe(now - 1000);
  expect(pickTime(undefined, OPEN, now)).toBe(now);
});

test('the round after a tipped miss allows for reading the tip', async () => {
  const plate = await ensurePlate(DAY1);
  await startRun(plate, 't2_tip2', OPEN);
  const miss = await recordPick(plate, 't2_tip2', 't2_tip2', OPEN + 3000, {
    round: 0,
    choice: choiceFor(plate, 0, false),
    ms: 2500,
  });
  expect(miss.tip).not.toBeNull();
  // 15 s reading the tip, then a 2 s round: kept as reported.
  const next = await recordPick(plate, 't2_tip2', 't2_tip2', OPEN + 20_000, {
    round: 1,
    choice: choiceFor(plate, 1, true),
    ms: 2000,
  });
  expect(next.pick.ms).toBe(2000);
});
