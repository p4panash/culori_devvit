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
  MIX_SLOTS,
  PALETTES,
  THEMED_WEEKDAYS,
  chipCountFor,
  slotScaffold,
  slotSpecs,
  DEFAULT_OBSERVER,
  type ObserverNoise,
  type Palette,
} from '../config';
import { createRng, shuffle, type Rng } from '../rng';
import type { Plate, Round, Shape } from '../types';
import { dateInfo, dayShape, otherShapes, plateSeed } from './calendar';
import { generateHarmonyRound } from './rounds/harmony';
import { generateMatchRound } from './rounds/match';
import { themeById } from '../themes';
import { withObserver } from './observer';
import { validatePlate } from './validate';

export type PlateOptions = {
  palette?: string;
  /**
   * The crowned-colour pool, in pool order: `pool:order` read up to the
   * week's `poolVersion` (PLAN §9.57). Absent or empty is pool 0.
   */
  pool?: readonly string[];
  /**
   * The day's colour theme id (PLAN §9.61). Used Monday to Thursday only:
   * the match goals come from its colours. Ignored Friday to Sunday.
   */
  theme?: string | null;
  /**
   * The simulated player to solve the dials with (§9.80): the server's
   * current refit. Absent is `DEFAULT_OBSERVER`.
   */
  observer?: ObserverNoise;
};

const sameNoise = (a: ObserverNoise, b: ObserverNoise): boolean => JSON.stringify(a) === JSON.stringify(b);

export const resolvePalette = (id: string): Palette => {
  const p = PALETTES[id];
  if (p === undefined) throw new Error(`Unknown palette ${id}`);
  return p;
};

/**
 * One attempt, without validation. Null when a round could not be built.
 * Solved with `options.observer`; a plate built with anything but the default
 * records it, so the validator replays the same player (§9.80).
 */
export const buildPlate = (date: string, attempt: number, options: PlateOptions = {}): Plate | null => {
  const noise = options.observer ?? DEFAULT_OBSERVER;
  const plate = withObserver(noise, () => buildWith(date, attempt, options));
  if (plate === null || sameNoise(noise, DEFAULT_OBSERVER)) return plate;
  return { ...plate, observer: { colourRms: noise.colourRms, angleSigma: [...noise.angleSigma] } };
};

const buildWith = (
  date: string,
  attempt: number,
  options: PlateOptions
): Plate | null => {
  const palette = resolvePalette(options.palette ?? DEFAULT_PALETTE);
  const { number, week, weekday } = dateInfo(date);
  const shape = dayShape(date);
  const seed = plateSeed(date, attempt);
  const rng: Rng = createRng(seed);
  // Each other shape once, in a drawn order, in the mix slots (§9.58).
  const mix: Shape[] = shuffle(rng, otherShapes(shape)).slice(0, MIX_SLOTS.length);
  const mixFor = (slot: number): Shape => mix[MIX_SLOTS.indexOf(slot)] ?? shape;
  const chipCount = chipCountFor(weekday);
  const specs = slotSpecs(weekday, shape);
  const ring = { l: palette.ringL, c: palette.ringC };
  const pool = options.pool ?? [];
  const themeId = weekday < THEMED_WEEKDAYS ? (options.theme ?? null) : null;
  const theme = themeId === null ? undefined : themeById(themeId);
  if (themeId !== null && theme === undefined) throw new Error(`Unknown theme ${themeId}`);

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
      shape: spec.role === 'mix' ? mixFor(spec.slot) : shape,
      scaffold: slotScaffold(spec, spec.role === 'mix' ? mixFor(spec.slot) : shape),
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
      ...(theme !== undefined ? { theme: theme.colours } : pool.length > 0 ? { crowned: pool } : {}),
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
    mix,
    palette: palette.id,
    // Only when there is a pool, so plates before M9 stay byte-identical.
    ...(pool.length > 0 ? { poolVersion: pool.length } : {}),
    ...(theme === undefined ? {} : { theme: theme.id }),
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

export type GenerateStep =
  | { kind: 'plate'; plate: Plate }
  | { kind: 'paused'; next: number }
  | { kind: 'failed' };

/**
 * `generatePlate`, resumable (PLAN §9.57): tries attempts from `from` on and
 * stops early when `stop()` says so, returning the next attempt to try. Run
 * to the end from 0 it finds the same plate `generatePlate` does. A failing
 * day costs all 50 attempts (15–20 s on a laptop), more than one 30 s request
 * can be trusted with, so the dry-run and the weekly lock go a few attempts
 * at a time.
 */
export const generateFrom = (
  date: string,
  options: PlateOptions,
  from: number,
  stop: () => boolean
): GenerateStep => {
  for (let attempt = from; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > from && stop()) return { kind: 'paused', next: attempt };
    const plate = buildPlate(date, attempt, options);
    if (plate !== null && validatePlate(plate).ok) return { kind: 'plate', plate };
  }
  return { kind: 'failed' };
};
