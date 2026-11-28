/**
 * Every word the run shows (PLAN §5.2 Voice: labels only, plus the tips of
 * §5.1). Captions replaced the tip cards on 16 Nov (HANDOFF §1).
 */
import type { TipKind } from '../../shared/api';
import type { Plate, Scaffold, Shape } from '../../shared/types';

/**
 * The stage label says what to do on the drawing, in plain words (§9.70);
 * the theory name comes in the caption after a miss.
 * Arrow, Stair and Crossing come after judging.
 */
export const STAGE_LABEL: Record<Shape, string> = {
  bridge: 'Pick the colour for the other end',
  triangle: 'Pick the colour for the empty corner',
  square: 'Pick the colour for the empty corner',
  fan: 'Pick the next colour along the fan',
  arrow: 'Finish the arrow',
  stair: 'Finish the stair',
  crossing: 'Finish the crossing',
};

export const MATCH_LABEL = 'Match this colour';

export type Tip = { title: string; lines: string[] };

/**
 * The first-miss captions (16 Nov, HANDOFF §1B): one short line on the
 * reveal, no card, no button, no stop. Harmony shows its line on every miss,
 * in the stage label's place; match shows it under the miss phrase on the
 * first miss only. Arrow, Stair and Crossing come after judging.
 */
export const CAPTIONS: Partial<Record<TipKind, string>> = {
  match: 'Same hue, same shade',
  bridge: 'Opposite: half a turn apart',
  triangle: 'A triad: a third of a turn apart',
  square: 'A tetrad: a quarter turn apart',
  fan: 'A fan: an eighth of a turn apart',
};

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** "Fri 13 Nov", from the plate's UTC date. */
export const dateLabel = (plate: Plate): string => {
  const [, m, d] = plate.date.split('-').map(Number);
  return `${DAYS[plate.weekday] ?? ''} ${d ?? ''} ${MONTHS[(m ?? 1) - 1] ?? ''}`;
};

/** Rehearsal plates before the epoch have numbers ≤ 0 (PLAN §9.3). */
export const plateLabel = (plate: Plate): string =>
  plate.number >= 1 ? `№ ${plate.number}` : 'Test';

export const plateTitle = (plate: Plate): string =>
  plate.number >= 1 ? `Plate № ${plate.number}` : 'Rehearsal plate';

export const fmt = (n: number): string => n.toLocaleString('en-US');

export const clockText = (ms: number): string => {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---------------------------------------------------------------- M5

/** The How to play card (PLAN §5.1, §9.9): three lines, each with a picture. */
export const HOW_TO: { title: string; lines: { art: HowArt; text: string }[] } = {
  title: 'How to play',
  lines: [
    { art: 'match', text: 'Tap the chip that matches the colour.' },
    { art: 'ring', text: 'On the wheel, pick the colour that finishes the shape.' },
    { art: 'pips', text: 'Sixteen rounds a day. Quick answers score more.' },
  ],
};
export type HowArt = 'match' | 'ring' | 'pips';

export const SHAPE_NAME: Record<Shape, string> = {
  bridge: 'Bridge',
  triangle: 'Triangle',
  square: 'Square',
  fan: 'Fan',
  arrow: 'Arrow',
  stair: 'Stair',
  crossing: 'Crossing',
};

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th, 21st. */
export const ordinal = (n: number): string => {
  const t = n % 100;
  const suffix =
    t >= 11 && t <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${fmt(n)}${suffix}`;
};

/** "5:12:09", or "12:09" under an hour. */
export const countdownText = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

/** "6h", or "42m" in the last hour: the countdown in the Leaderboard row (§9.62). */
export const shortCountdown = (ms: number): string => {
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)}h` : `${m}m`;
};

/** "23 Nov" from `YYYY-MM-DD`. */
export const dayMonth = (date: string): string => {
  const [, m, d] = date.split('-').map(Number);
  return `${d ?? ''} ${MONTHS[(m ?? 1) - 1] ?? ''}`;
};

/** "23–29 Nov", or "30 Nov – 6 Dec" across a month. */
export const weekRange = (monday: string, sunday: string): string =>
  monday.slice(5, 7) === sunday.slice(5, 7)
    ? `${Number(monday.slice(8, 10))}–${dayMonth(sunday)}`
    : `${dayMonth(monday)} – ${dayMonth(sunday)}`;

export const playedText = (n: number): string =>
  n === 0 ? 'No one has played yet' : `${fmt(n)} played`;

/** What each scaffold shows, in a word or two (PLAN §2.3). */
export const SCAFFOLD_NAME: Record<Scaffold, string> = {
  0: 'Lit ring',
  1: 'Fogged ring',
  2: 'Dots only',
  // Drawn as S2 since 28 Nov (§9.69, §9.70); the generator still makes them harder.
  3: 'Dots only',
  4: 'Dots only',
};
