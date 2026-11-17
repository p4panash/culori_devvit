/**
 * The daily plate (PLAN §3.3): 16 rounds (12 before v3) generated from
 * `plate:v{generatorVersion}:{YYYY-MM-DD}:{attempt}`, validated, and
 * regenerated with the next attempt until every check passes.
 */
import {
  DEFAULT_PALETTE,
  FINALE_SLOT,
  GENERATOR_VERSION,
  MAX_ATTEMPTS,
  PALETTES,
  SHAPE_CALENDAR,
  chipCountFor,
  slotSpecs,
  type Palette,
} from '../config';
import { createRng, pick, type Rng } from '../rng';
import type { Plate, Round, Shape } from '../types';
import { dateInfo, plateSeed, weekShapes } from './calendar';
import { generateHarmonyRound } from './rounds/harmony';
import { generateMatchRound } from './rounds/match';
import { validatePlate } from './validate';

export type PlateOptions = {
  /** Shape per week from the epoch. Defaults to `SHAPE_CALENDAR`. */
  calendar?: readonly Shape[];
  palette?: string;
};

const resolvePalette = (id: string): Palette => {
  const p = PALETTES[id];
  if (p === undefined) throw new Error(`Unknown palette ${id}`);
  return p;
};

/** One attempt, without validation. Null when a round could not be built. */
export const buildPlate = (
  date: string,
  attempt: number,
  options: PlateOptions = {}
): Plate | null => {
  const calendar = options.calendar ?? SHAPE_CALENDAR;
  const palette = resolvePalette(options.palette ?? DEFAULT_PALETTE);
  const { number, week, weekday } = dateInfo(date);
  const { shape, earlier } = weekShapes(week, calendar);
  const seed = plateSeed(date, attempt);
  const rng: Rng = createRng(seed);
  const review = earlier.length > 0 ? pick(rng, earlier) : null;
  const chipCount = chipCountFor(weekday);
  const specs = slotSpecs(weekday, review !== null, shape);
  const ring = { l: palette.ringL, c: palette.ringC };

  const bySlot = new Map<number, Round>();
  const answers: string[] = [];
  const answerHex = (r: Round): string => r.choices[r.answer]?.hex ?? '';

  // Harmony rounds first: their answers are fixed by geometry, and the match
  // goals are then steered towards the hue zones the plate still lacks.
  for (const spec of specs) {
    if (spec.kind !== 'harmony') continue;
    const r11 = bySlot.get(FINALE_SLOT - 1);
    const r = generateHarmonyRound(rng, {
      ...(spec.slot === FINALE_SLOT && r11?.kind === 'harmony'
        ? { maxDelta: r11.delta }
        : {}),
      slot: spec.slot,
      shape: spec.role === 'review' && review !== null ? review : shape,
      scaffold: spec.scaffold,
      target: spec.target,
      ring,
      chipCount,
      plateSeed: seed,
    });
    if (r === null) return null;
    bySlot.set(spec.slot, r);
    answers.push(answerHex(r));
  }
  for (const spec of specs) {
    if (spec.kind !== 'match') continue;
    const r = generateMatchRound(rng, {
      slot: spec.slot,
      tier: spec.tier,
      target: spec.target,
      chipCount,
      plateSeed: seed,
      usedAnswers: answers,
      weekday,
    });
    if (r === null) return null;
    bySlot.set(spec.slot, r);
    answers.push(answerHex(r));
  }

  const rounds = specs.flatMap((s) => {
    const r = bySlot.get(s.slot);
    return r === undefined ? [] : [r];
  });
  const finale = bySlot.get(FINALE_SLOT);
  if (finale === undefined || rounds.length !== specs.length) return null;

  return {
    generatorVersion: GENERATOR_VERSION,
    date,
    number,
    weekday,
    week,
    shape,
    review,
    palette: palette.id,
    seed,
    attempt,
    chipCount,
    rounds,
    featured: answerHex(finale),
  };
};

/** The plate for a date: the first attempt that passes every check. */
export const generatePlate = (
  date: string,
  options: PlateOptions = {}
): Plate => {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const plate = buildPlate(date, attempt, options);
    if (plate !== null && validatePlate(plate).ok) return plate;
  }
  throw new Error(`No valid plate for ${date} in ${MAX_ATTEMPTS} attempts`);
};
