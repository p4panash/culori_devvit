/**
 * What the vote post draws for a palette (PLAN §2.7, §9.14, §9.57): a strip
 * of ring colours at its L and C, on its paper tone.
 */
import type { VoteCandidate } from './api';
import { hexToOklch, oklchToHex } from './color/oklab';
import type { Palette } from './config';

/** Lantern's grounds (`tokens.css` `--ground`), light and dark. */
const GROUND = { light: '#e5e6e7', dark: '#0c0d0e' };

/** Hues of the strip: eight, 45° apart, from red. */
export const STRIP_HUES: readonly number[] = [25, 70, 115, 160, 205, 250, 295, 340];

/** Lantern's ground with the palette's paper tint laid on it. */
export const paperOn = (ground: string, paper: Palette['paper']): string => {
  if (paper.c === 0) return ground;
  const { l } = hexToOklch(ground);
  return oklchToHex({ l, c: paper.c, h: paper.h });
};

export const candidateView = (p: Palette): VoteCandidate => ({
  id: p.id,
  name: p.name,
  strip: STRIP_HUES.map((h) => oklchToHex({ l: p.ringL, c: p.ringC, h })),
  paper: { light: paperOn(GROUND.light, p.paper), dark: paperOn(GROUND.dark, p.paper) },
});
