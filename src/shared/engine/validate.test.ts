/**
 * The validator must reject each kind of broken round (PLAN §3.3). Each test
 * takes a valid plate, breaks one thing, and expects that check to fire.
 */
import { describe, expect, it } from 'vitest';
import { oklchToHex } from '../color/oklab';
import { ROUND_COUNT } from '../config';
import { generatePlate } from './plate';
import { validatePlate, type CheckName } from './validate';
import type { HarmonyRound, MatchRound, Plate, Round, Swatch } from '../types';

const base = generatePlate('2026-11-24'); // Tuesday, bridge week, 4 chips
const clone = (p: Plate): Plate => structuredClone(p);

const errorsOf = (p: Plate): CheckName[] =>
  validatePlate(p)
    .issues.filter((i) => i.level === 'error')
    .map((i) => i.check);

const swatch = (l: number, c: number, h: number): Swatch => ({
  hex: oklchToHex({ l, c, h }),
  l,
  c,
  h,
});

const replaceRound = (
  p: Plate,
  slot: number,
  f: (r: Round) => Round
): Plate => ({
  ...p,
  rounds: p.rounds.map((r) => (r.slot === slot ? f(r) : r)),
});

const firstMatch = (p: Plate): MatchRound => {
  const r = p.rounds.find((x): x is MatchRound => x.kind === 'match');
  if (r === undefined) throw new Error('no match round');
  return r;
};
const harmony = (p: Plate, slot: number): HarmonyRound => {
  const r = p.rounds.find(
    (x): x is HarmonyRound => x.kind === 'harmony' && x.slot === slot
  );
  if (r === undefined) throw new Error('no harmony round');
  return r;
};

describe('validator', () => {
  it('accepts the generated plate', () => {
    expect(errorsOf(base)).toEqual([]);
  });

  it('gamut: rejects a colour that would clip', () => {
    const m = firstMatch(base);
    const bad = swatch(0.9, 0.3, 30);
    const p = replaceRound(clone(base), m.slot, (r) => ({
      ...r,
      choices: r.choices.map((c, i) =>
        i === (r.answer + 1) % r.choices.length ? bad : c
      ),
    }));
    expect(errorsOf(p)).toContain('gamut');
  });

  it('gamut: rejects a hex that does not match its OKLCH', () => {
    const m = firstMatch(base);
    const p = replaceRound(clone(base), m.slot, (r) => ({
      ...r,
      choices: r.choices.map((c, i) =>
        i === r.answer ? c : { ...c, hex: '#000000' }
      ),
    }));
    expect(errorsOf(p)).toContain('gamut');
  });

  it('separation: rejects two near-identical distractors', () => {
    const m = firstMatch(base);
    const others = m.choices.map((_, i) => i).filter((i) => i !== m.answer);
    const [a, b] = others;
    const p = replaceRound(clone(base), m.slot, (r) => ({
      ...r,
      choices: r.choices.map((c, i) =>
        i === b && a !== undefined ? (r.choices[a] ?? c) : c
      ),
    }));
    expect(errorsOf(p)).toContain('separation');
  });

  it('band: rejects an easy round whose nearest distractor is too close', () => {
    const m = firstMatch(base);
    expect(m.tier).toBe('easy');
    const g = m.goal;
    const close = swatch(g.l + 0.02, g.c, g.h);
    const p = replaceRound(clone(base), m.slot, (r) => ({
      ...r,
      choices: r.choices.map((c, i) =>
        i === (r.answer + 1) % r.choices.length ? close : c
      ),
    }));
    expect(errorsOf(p)).toContain('band');
  });

  it('uniqueness: rejects a harmony round with two chips completing the shape', () => {
    const r = harmony(base, 5);
    const answer = r.choices[r.answer];
    if (answer === undefined) throw new Error('no answer');
    const nearTwin = swatch(r.ring.l, r.ring.c, answer.h + 2);
    const p = replaceRound(clone(base), 5, (x) => ({
      ...x,
      choices: x.choices.map((c, i) =>
        i === (x.answer + 1) % x.choices.length ? nearTwin : c
      ),
    }));
    expect(errorsOf(p)).toContain('uniqueness');
  });

  it('collision: rejects a distractor on a visible corner', () => {
    const r = harmony(base, 6);
    const corner = r.corners[0];
    if (corner === undefined) throw new Error('no corner');
    const p = replaceRound(clone(base), 6, (x) => ({
      ...x,
      choices: x.choices.map((c, i) =>
        i === (x.answer + 1) % x.choices.length ? corner : c
      ),
    }));
    expect(errorsOf(p)).toContain('collision');
  });

  it('predicted: rejects a round the observer finds far off target', () => {
    const p = replaceRound(clone(base), 1, (r) => ({ ...r, target: 0.5 }));
    expect(errorsOf(p)).toContain('predicted');
  });

  it('structure: rejects a stored prediction that does not reproduce', () => {
    const p = replaceRound(clone(base), 3, (r) => ({
      ...r,
      predicted: r.predicted + 0.01,
    }));
    expect(errorsOf(p)).toContain('structure');
  });

  it('structure: rejects a stored design that does not reproduce', () => {
    const p = replaceRound(clone(base), 5, (r) =>
      r.kind === 'harmony' ? { ...r, designed: r.designed + 0.01 } : r
    );
    expect(errorsOf(p)).toContain('structure');
  });

  it('predicted: harmony targets the design; the drawn round has ±15 (PLAN §9.5)', () => {
    // Find a round whose drawn answer position is much easier or harder than
    // its design, then put the target on the design: still valid. Move the
    // target to where the design is in tolerance but the round is not.
    const plates = ['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13'].map(
      (d) => generatePlate(d)
    );
    const found = plates.flatMap((p) =>
      p.rounds
        .filter(
          (r): r is HarmonyRound =>
            r.kind === 'harmony' && Math.abs(r.predicted - r.designed) > 0.09
        )
        .map((r) => ({ p, r }))
    )[0];
    if (found === undefined)
      throw new Error('no round with a wide position gap');
    const { p, r } = found;
    const onDesign = replaceRound(clone(p), r.slot, (x) => ({
      ...x,
      target: r.designed,
    }));
    expect(errorsOf(onDesign)).not.toContain('predicted');
    // Shift the target 7 points away from the drawn round: design still within
    // ±7, drawn round now beyond ±15.
    const away = r.designed + 0.07 * Math.sign(r.designed - r.predicted);
    const off = replaceRound(clone(p), r.slot, (x) => ({ ...x, target: away }));
    const issues = validatePlate(off).issues.filter(
      (i) => i.check === 'predicted'
    );
    expect(issues.map((i) => i.message.split(' ')[0])).toEqual(['predicted']);
  });

  it('structure: rejects a featured colour that is not the finale answer', () => {
    expect(errorsOf({ ...clone(base), featured: '#123456' })).toContain(
      'structure'
    );
  });

  it('band: rejects a finale wider than the round before it', () => {
    const before = harmony(base, ROUND_COUNT - 1);
    const p = replaceRound(clone(base), ROUND_COUNT, (r) =>
      r.kind === 'harmony' ? { ...r, delta: before.delta + 1 } : r
    );
    expect(errorsOf(p)).toContain('band');
  });

  it('variety: rejects a plate whose answers sit in too few hue zones', () => {
    const p = clone(base);
    const one = firstMatch(p).goal;
    // Every match goal and chip becomes the same colour family.
    const rounds = p.rounds.map((r): Round =>
      r.kind === 'match'
        ? {
            ...r,
            goal: one,
            choices: r.choices.map((c, i) => (i === r.answer ? one : c)),
          }
        : r
    );
    expect(errorsOf({ ...p, rounds })).toContain('variety');
  });
});

describe('repeated answers (REVIEW shared 1)', () => {
  it('rejects a plate where two rounds share an answer colour', () => {
    // Round 2's answer copied onto round 1 (both match rounds).
    const p = clone(base);
    const [r1, r2] = p.rounds;
    if (r1?.kind !== 'match' || r2?.kind !== 'match') throw new Error('rounds 1 and 2 are matches');
    const goal = r2.goal;
    const dup = {
      ...p,
      rounds: [
        { ...r1, goal, choices: r1.choices.map((c, i) => (i === r1.answer ? goal : c)) },
        ...p.rounds.slice(1),
      ],
    };
    const hexes = dup.rounds.map((r) => r.choices[r.answer]?.hex);
    expect(new Set(hexes).size).toBeLessThan(hexes.length);
    expect(errorsOf(dup)).toContain('variety');
  });
});
