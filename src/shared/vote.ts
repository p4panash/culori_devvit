/**
 * What the vote draws for each choice (PLAN §2.7, §9.61): a theme as its
 * swatches, Random as a question mark, Mix as a few swatches from several
 * themes.
 */
import type { VoteCandidate } from './api';
import { THEMES, themeById } from './themes';

/** Swatches shown per theme: enough to read its character. */
export const THEME_SWATCHES = 12;

/** Ids of the two choices that aren't themes. Kept in step with the server's. */
export const RANDOM_ID = 'random';
export const MIX_ID = 'mix';

const spread = <T>(items: readonly T[], n: number): T[] =>
  items.length <= n ? [...items] : Array.from({ length: n }, (_, i) => items[Math.floor((i * items.length) / n)]).flatMap((x) => (x === undefined ? [] : [x]));

/** Swatches per day on the locked vote: a short row beside the day's theme. */
export const DAY_SWATCHES = 6;

export const daySwatches = (hexes: readonly string[]): string[] => spread(hexes, DAY_SWATCHES);

export const candidateView = (id: string): VoteCandidate | null => {
  if (id === RANDOM_ID) {
    return { id, kind: 'random', name: 'Random', blurb: 'One theme, drawn at the lock', swatches: [] };
  }
  if (id === MIX_ID) {
    // Two from each theme, thinned to the strip's length: every theme shows.
    const swatches = THEMES.flatMap((t) => spread(t.colours, 2).map((c) => c.hex));
    return { id, kind: 'mix', name: 'Mix', blurb: 'A different theme each day', swatches: spread(swatches, THEME_SWATCHES) };
  }
  const theme = themeById(id);
  if (theme === undefined) return null;
  return {
    id,
    kind: 'theme',
    name: theme.name,
    blurb: theme.blurb,
    swatches: spread(theme.colours, THEME_SWATCHES).map((c) => c.hex),
  };
};
