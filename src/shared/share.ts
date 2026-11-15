/**
 * The share text (PLAN §2.7, §9.28). The reply under Results is the score
 * line, `**2,410** points · **11/12** colours · **1:48**`, then the player's
 * own message if they add one. The share sheet (outside Reddit) adds the
 * twelve rounds as three rows of four squares: a lit round is the coloured
 * square nearest its answer, a miss is ⬛. Built from the server's stored run
 * for the comment.
 */
import { deltaEOK, hexToOklab, type Oklab } from './color/oklab';
import type { Plate } from './types';

/** Square emoji and the colour each draws as on most platforms. */
const SQUARES: readonly { emoji: string; hex: string }[] = [
  { emoji: '🟥', hex: '#DD2E44' },
  { emoji: '🟧', hex: '#F4900C' },
  { emoji: '🟨', hex: '#FDCB58' },
  { emoji: '🟩', hex: '#78B159' },
  { emoji: '🟦', hex: '#55ACEE' },
  { emoji: '🟪', hex: '#AA8ED6' },
  { emoji: '🟫', hex: '#C1694F' },
  { emoji: '⬜', hex: '#E6E7E8' },
];
export const MISS_SQUARE = '⬛';

const LABS = SQUARES.map((s) => ({ emoji: s.emoji, lab: hexToOklab(s.hex) }));

/** Lightness counts half: hue and chroma decide which square reads closest. */
const distance = (x: Oklab, y: Oklab): number =>
  deltaEOK({ ...x, l: x.l * 0.5 }, { ...y, l: y.l * 0.5 });

export const squareFor = (hex: string): string => {
  const lab = hexToOklab(hex);
  let best = LABS[0];
  for (const s of LABS) {
    if (best === undefined || distance(lab, s.lab) < distance(lab, best.lab))
      best = s;
  }
  return best?.emoji ?? MISS_SQUARE;
};

export type ShareRun = {
  /** Per round, in order: answered right or not. */
  correct: readonly boolean[];
  score: number;
  lit: number;
  ms: number;
};

const fmt = (n: number): string => n.toLocaleString('en-US');

const clock = (ms: number): string => {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const plateName = (plate: Plate): string =>
  plate.number >= 1 ? `Plate № ${plate.number}` : 'Rehearsal plate';

export const shareGrid = (
  plate: Plate,
  correct: readonly boolean[]
): string[] => {
  const cells = plate.rounds.map((r, i) =>
    correct[i] === true
      ? squareFor(r.choices[r.answer]?.hex ?? '#000000')
      : MISS_SQUARE
  );
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 4)
    rows.push(cells.slice(i, i + 4).join(''));
  return rows;
};

/** Points, colours hit and the time: `2,410 points`, `11/12 colours`, `1:48`. */
export const scoreParts = (
  plate: Plate,
  run: ShareRun
): [string, string, string] => [
  `${fmt(run.score)} points`,
  `${run.lit}/${plate.rounds.length} colours`,
  clock(run.ms),
];

export const scoreLine = (plate: Plate, run: ShareRun): string =>
  scoreParts(plate, run).join(' · ');

/** For the share sheet, outside Reddit: the plate, the score line, the grid. */
export const shareLines = (plate: Plate, run: ShareRun): string[] => [
  `Culori · ${plateName(plate)}`,
  scoreLine(plate, run),
  ...shareGrid(plate, run.correct),
];

/** The reply under Results: the score line in bold, then the player's message. */
export const shareComment = (
  plate: Plate,
  run: ShareRun,
  message: string
): string => {
  const line = scoreParts(plate, run)
    .map((part) => part.replace(/^([\d,/:]+)/, '**$1**'))
    .join(' · ');
  return message === '' ? line : `${line}\n\n${message}`;
};

// ---------------------------------------------------------------- message

export const MESSAGE_MAX = 140;

export const MESSAGE_ERRORS = {
  length: `Keep it to ${MESSAGE_MAX} characters.`,
  link: 'No links, please.',
  banned: 'Try other words.',
} as const;

export type MessageError = keyof typeof MESSAGE_ERRORS;

/** When Reddit refuses to comment as the player: nothing is posted (§9.33). */
export const NOT_AS_YOU =
  'Reddit didn’t let Culori comment as you, so nothing was posted.';

const LINK_RE =
  /https?:|www\.|\]\(|\b[a-z0-9-]+\.(?:com|net|org|io|gg|co|ly|me|xyz)\b/i;

/**
 * The optional line a player adds to their share: one line, no links, and
 * a leading `#`, `>`, `-` or `+` escaped so it can't become a heading,
 * quote or list. Banned words are the server's check.
 */
export const checkMessage = (
  raw: string
): { ok: true; text: string } | { ok: false; error: MessageError } => {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (text.length > MESSAGE_MAX) return { ok: false, error: 'length' };
  if (LINK_RE.test(text)) return { ok: false, error: 'link' };
  return { ok: true, text: text.replace(/^([#>+-])/, '\\$1') };
};
