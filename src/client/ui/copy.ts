/**
 * Every word the run shows (PLAN §5.2 Voice: labels only, plus the tips of
 * §5.1). Tip lines are from S1 round four and five (PLAN §9.9, §9.10).
 */
import type { TipKind } from '../../shared/api';
import type { Plate, Shape } from '../../shared/types';

export const STAGE_LABEL: Record<Shape, string> = {
  bridge: 'Finish the bridge',
  triangle: 'Finish the triangle',
  square: 'Finish the square',
  fan: 'Continue the fan',
  arrow: 'Finish the arrow',
  stair: 'Finish the stair',
  crossing: 'Finish the crossing',
};

export const MATCH_LABEL = 'Match this colour';

export type Tip = { title: string; lines: string[] };

const UNDER_THE_DOT =
  'The answer is the colour the ring shows under the empty dot.';

/** One per round kind. Fan, Arrow, Stair and Crossing are written in M8. */
export const TIPS: Partial<Record<TipKind, Tip>> = {
  match: {
    title: 'How colours differ',
    lines: [
      'Any two colours differ in three ways: lighter or darker, redder or greener, yellower or bluer. Your eye compares them along the same three.',
      'The closest chips differ by just a touch on one of them.',
    ],
  },
  bridge: {
    title: 'Bridge: complementary colours',
    lines: [
      'A bridge joins two colours straight across the wheel. Side by side, each makes the other look stronger.',
      UNDER_THE_DOT,
    ],
  },
  triangle: {
    title: 'Triangle: a triad',
    lines: [
      'Three colours a third of the wheel apart. They are as far from each other as three hues can be, so none takes over.',
      UNDER_THE_DOT,
    ],
  },
  square: {
    title: 'Square: a tetrad',
    lines: [
      'Four colours a quarter of the wheel apart: two pairs of opposites. Rich, but one of them should lead.',
      UNDER_THE_DOT,
    ],
  },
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
