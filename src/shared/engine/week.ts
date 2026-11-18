/**
 * The week view's demo finales (PLAN §2.2, §9.17, §9.54). A day the player
 * may not see yet (today before they've played it, and every later day)
 * shows a stand-in finale: the same shape, scaffold, chip count and target
 * as the real one, from a seed of its own, so it never gives away the
 * real plate. Never stored as a plate, never scored.
 */
import {
  DEFAULT_PALETTE,
  FINALE_SLOT,
  GENERATOR_VERSION,
  PALETTES,
  chipCountFor,
  slotSpecs,
} from '../config';
import { createRng } from '../rng';
import type { HarmonyRound } from '../types';
import { dateInfo, dayShape, mondayOf } from './calendar';
import { generateHarmonyRound } from './rounds/harmony';
import { validateRound } from './validate';

/** Tries per day before giving up (each is one harmony round). */
const DEMO_ATTEMPTS = 20;

export const demoSeed = (date: string, attempt: number): string =>
  `demo:v${GENERATOR_VERSION}:${mondayOf(date)}:${dateInfo(date).weekday}:${attempt}`;

/**
 * The stand-in finale for `date` in the week's palette, or null if none
 * validates. The seed doesn't name the palette, so dawn's demos are as before.
 */
export const demoFinale = (date: string, paletteId: string = DEFAULT_PALETTE): HarmonyRound | null => {
  const { weekday } = dateInfo(date);
  const shape = dayShape(date);
  const spec = slotSpecs(weekday, shape).find((s) => s.slot === FINALE_SLOT);
  const palette = PALETTES[paletteId] ?? PALETTES[DEFAULT_PALETTE];
  if (spec?.kind !== 'harmony' || palette === undefined) return null;
  for (let attempt = 0; attempt < DEMO_ATTEMPTS; attempt++) {
    const seed = demoSeed(date, attempt);
    const r = generateHarmonyRound(createRng(seed), {
      slot: FINALE_SLOT,
      shape,
      scaffold: spec.scaffold,
      target: spec.target,
      ring: { l: palette.ringL, c: palette.ringC },
      chipCount: chipCountFor(weekday),
      plateSeed: seed,
    });
    if (r !== null && validateRound(r, seed).every((i) => i.level !== 'error')) return r;
  }
  return null;
};
