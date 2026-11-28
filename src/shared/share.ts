/**
 * The share text (PLAN §2.7, §9.28, §9.67). The reply under Results is the
 * score line, `**2,410** points · **14/16** colours · **1:48**`, then the
 * player's own message if they add one. The share sheet (outside Reddit) is
 * a few lines of plain text: the plate, the score in words, the day's result
 * line and an invitation. No emoji grid (dropped 28 Nov): squares rounded to
 * seven emoji colours said little about a colour game. Reddit adds the
 * post's link itself.
 */
import { resultLine } from './lines';
import { isBossDay } from './engine/scoring';
import type { Plate } from './types';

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

/** Points, colours hit and the time: `2,410 points`, `14/16 colours`, `1:48`. */
export const scoreParts = (plate: Plate, run: ShareRun): [string, string, string] => [
  `${fmt(run.score)} points`,
  `${run.lit}/${plate.rounds.length} colours`,
  clock(run.ms),
];

export const scoreLine = (plate: Plate, run: ShareRun): string =>
  scoreParts(plate, run).join(' · ');

/**
 * For the share sheet, outside Reddit:
 *
 *     Culori · Plate № 6
 *     I got 9 of 16 colours in 0:52 · 1,698 points
 *     Not many windows. The view is still nice.
 *     A new plate of colours every day on r/Culori. How many can you see?
 *
 * On a Sunday, a beaten boss is part of the score line.
 */
export const shareLines = (plate: Plate, run: ShareRun, subredditName: string): string[] => {
  const total = plate.rounds.length;
  const boss = isBossDay(plate) && run.correct[total - 1] === true ? ' · beat the Sunday boss' : '';
  const where = subredditName === '' ? 'on Reddit' : `on r/${subredditName}`;
  return [
    `Culori · ${plateName(plate)}`,
    `I got ${run.lit} of ${total} colours in ${clock(run.ms)} · ${fmt(run.score)} points${boss}`,
    resultLine(plate.number, run.lit, total),
    `A new plate of colours every day ${where}. How many can you see?`,
  ];
};

/** The reply under Results: the score line in bold, then the player's message. */
export const shareComment = (plate: Plate, run: ShareRun, message: string): string => {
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
export const NOT_AS_YOU = 'Reddit didn’t let Culori comment as you, so nothing was posted.';

const LINK_RE = /https?:|www\.|\]\(|\b[a-z0-9-]+\.(?:com|net|org|io|gg|co|ly|me|xyz)\b/i;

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
