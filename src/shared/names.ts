/**
 * Colour-name rules (PLAN §2.7, §9.13), shared so the client can check a
 * name before posting and the server checks it again. Messages are the ones
 * written for the name sheet.
 */

export const NAME_MIN = 2;
export const NAME_MAX = 24;
export const NAME_WORDS = 3;

export const NAME_ERRORS = {
  /**
   * Nothing arrived although the form requires the field: the Reddit iOS
   * app drops a word that GBoard has not committed yet (still underlined,
   * suggestions showing). A space or a picked suggestion commits it.
   */
  empty: 'The name did not come through. Tap space after it, then Comment.',
  length: 'Use 2 to 24 letters.',
  chars: 'Letters, spaces, hyphens and apostrophes only.',
  words: 'Three words at most.',
  taken: 'Someone already gave this colour that name. Upvote theirs instead.',
  banned: 'Pick another name.',
  once: 'One name per plate.',
  closed: 'Naming for this plate has closed.',
  spun: 'Name the colour your spin landed on.',
} as const;

export type NameError = keyof typeof NAME_ERRORS;

/** Letters (any script), joined by single spaces, hyphens or apostrophes. */
const NAME_RE = /^\p{L}+(?:[ '’-]\p{L}+)*$/u;

/** Trims, collapses inner spaces, and makes curly apostrophes straight. */
export const tidyName = (raw: string): string =>
  raw.trim().replace(/\s+/g, ' ').replace(/’/g, "'");

/**
 * The duplicate key: lower case, accents dropped, letters only, so
 * "Dusty Plum", "dusty-plum" and "Dústy plum" are one name.
 */
export const normaliseName = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}]/gu, '');

export type NameCheck =
  | { ok: true; name: string; norm: string }
  | { ok: false; error: NameError };

/**
 * Format rules only: length, characters, words. Banned words (the
 * `@2toad/profanity` lists, server only, so the inline bundle stays small),
 * duplicates, one-per-player and closing are the server's.
 */
export const checkName = (raw: string): NameCheck => {
  const name = tidyName(raw);
  if (name === '') return { ok: false, error: 'empty' };
  const letters = name.replace(/[^\p{L}]/gu, '').length;
  if (name.length > NAME_MAX || letters < NAME_MIN) {
    return { ok: false, error: 'length' };
  }
  if (!NAME_RE.test(name)) return { ok: false, error: 'chars' };
  if (name.split(' ').length > NAME_WORDS) return { ok: false, error: 'words' };
  return { ok: true, name, norm: normaliseName(name) };
};

/** What a colour is called when it is named again (§9.49). */
export type NowName = { name: string; how: 'crowned' | 'named' | 'near' };

/**
 * The comment a name posts (PLAN §9.50): the name as its headline, then one
 * line placing the colour (round, hex, what it is called now), then the
 * swatch image (§9.48). The plate is the post it sits on.
 *
 *     **Dusty Plum**
 *
 *     Round 7 · #9AA56A · now Moss
 */
export const nameCommentText = (name: string, hex: string, round: number, now: NowName | null = null): string => {
  const was =
    now === null
      ? ''
      : now.how === 'crowned'
        ? ` · crown: ${now.name}`
        : now.how === 'named'
          ? ` · now ${now.name}`
          : ` · ≈ ${now.name}`;
  return `**${name}**\n\nRound ${round} · ${hex.toUpperCase()}${was}`;
};

/** Appended when the comment had to go out as the app (PLAN §3.7). */
export const suggestedBy = (username: string): string =>
  `\n\nSuggested by u/${username}`;
