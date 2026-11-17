/**
 * Name Court rules shared by client and server (PLAN §9.42–§9.44).
 */
import { nearestName } from './color/describe';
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

/**
 * What a colour is called before any crown (PLAN §9.49): a match round's own
 * goal name, else the nearest name in the pool (`near`), else null.
 */
export type PoolName = { name: string; near: boolean };

export const poolName = (plate: Plate, hex: string): PoolName | null => {
  const up = hex.toUpperCase();
  for (const r of plate.rounds) {
    if (r.kind === 'match' && r.goalName !== null && r.choices[r.answer]?.hex.toUpperCase() === up) {
      return { name: r.goalName, near: false };
    }
  }
  const near = nearestName(up);
  return near === null ? null : { name: near.name, near: true };
};

/** The Redis id of a colour: its hex without `#`, upper case. */
export const colourId = (hex: string): string => hex.replace(/^#/, '').toUpperCase();
