/**
 * The prologue (PLAN §2.4, §5.1, §9.11, §9.55): three unscored rounds before
 * a first-timer's first run on a Friday, Saturday or Sunday plate.
 *  1. Two chips, one plainly right: teaches the tap.
 *  2. Four chips: a miss shows the two colours edge to edge, the reveal.
 *  3. The week's shape at S0, three chips: the shape points at the answer.
 * Seeded by the plate's date, so everyone's prologue that day is the same,
 * and from its own seed, so it never repeats a real round.
 */
import { DEFAULT_PALETTE, PALETTES } from '../config';
import { createRng } from '../rng';
import type { Plate, Round, Weekday } from '../types';
import { generateHarmonyRound } from './rounds/harmony';
import { generateMatchRound } from './rounds/match';

/** Friday, Saturday and Sunday: the hard days a newcomer may start on. */
export const prologueDay = (weekday: Weekday): boolean => weekday >= 4;

const TRIES = 10;

export const prologueRounds = (plate: Plate): Round[] | null => {
  const palette = PALETTES[plate.palette] ?? PALETTES[DEFAULT_PALETTE];
  if (palette === undefined) return null;
  // Never one of the plate's own answers: the warm-up gives nothing away.
  const plateAnswers = plate.rounds.flatMap((r) => (r.choices[r.answer]?.hex ?? []));
  const used: string[] = [...plateAnswers];
  let first = null;
  let second = null;
  let third = null;
  for (let t = 0; t < TRIES && (first === null || second === null || third === null); t++) {
    const seed = `prologue:${plate.date}:${t}`;
    const rng = createRng(seed);
    first ??= generateMatchRound(rng, { slot: 1, tier: 'easy', target: 0.97, chipCount: 2, plateSeed: seed, usedAnswers: used });
    if (first !== null && !used.includes(first.goal.hex)) used.push(first.goal.hex);
    second ??= generateMatchRound(rng, { slot: 2, tier: 'easy', target: 0.9, chipCount: 4, plateSeed: seed, usedAnswers: used });
    const shape = generateHarmonyRound(rng, {
      slot: 3,
      shape: plate.shape,
      scaffold: 0,
      target: 0.92,
      ring: { l: palette.ringL, c: palette.ringC },
      chipCount: 3,
      plateSeed: seed,
    });
    if (third === null && shape !== null && !plateAnswers.includes(shape.choices[shape.answer]?.hex ?? '')) third = shape;
  }
  return first === null || second === null || third === null ? null : [first, second, third];
};
