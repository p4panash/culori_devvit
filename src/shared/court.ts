/**
 * Name Court rules shared by client and server (PLAN §9.42–§9.44).
 */
import type { Plate } from './types';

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
