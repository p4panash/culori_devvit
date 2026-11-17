/**
 * Name Court rules shared by client and server (PLAN §9.42, §9.43).
 */
import type { Agreement } from './api';
import type { Plate } from './types';

/** Duels each player judges per plate. */
export const DUELS_PER_PLATE = 3;

/** An entry needs this many duels before its win rate can crown it. */
export const CROWN_MIN_DUELS = 5;

/**
 * Today's colours in slot order, each once: every round's answer (match
 * goals, harmony answers, the finale). Upper-case `#RRGGBB`.
 */
export const plateColours = (plate: Plate): string[] => {
  const out: string[] = [];
  for (const r of plate.rounds) {
    const hex = r.choices[r.answer]?.hex.toUpperCase();
    if (hex !== undefined && !out.includes(hex)) out.push(hex);
  }
  return out;
};

/** The Redis id of a colour: its hex without `#`, upper case. */
export const colourId = (hex: string): string => hex.replace(/^#/, '').toUpperCase();

/**
 * "68% agreed with you", or, when nobody judged the pair before you,
 * "First to judge this pair". Never a made-up number.
 */
export const agreementText = (a: Agreement): string =>
  a.others === 0
    ? 'First to judge this pair'
    : `${Math.round((100 * a.agreed) / a.others)}% agreed with you`;

/** "Your *Cursed Tuesday* won 9 of 12 duels" on the next start screen. */
export const duelRecord = (wins: number, duels: number): string =>
  `won ${wins} of ${duels} ${duels === 1 ? 'duel' : 'duels'}`;
