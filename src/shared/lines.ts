/**
 * Result lines (PLAN §2.8, §5.2 Voice): one dry line per run, by result
 * band, chosen by plate number so everyone in a band sees the same line that
 * day. Deadpan, never cruel. DRAFT: awaiting approval (M5).
 */
import { ROUND_COUNT } from './config';

export type Band = 'perfect' | 'eleven' | 'ten' | 'good' | 'middle' | 'low';

export const bandFor = (lit: number): Band =>
  lit >= ROUND_COUNT
    ? 'perfect'
    : lit === 11
      ? 'eleven'
      : lit === 10
        ? 'ten'
        : lit >= 8
          ? 'good'
          : lit >= 5
            ? 'middle'
            : 'low';

export const LINES: Readonly<Record<Band, readonly string[]>> = {
  perfect: [
    'Every window lit. The building is suspicious.',
    'Twelve of twelve. Nothing to add.',
    'A clean plate. Rinse and return tomorrow.',
    'All lit. The wheel has no notes.',
    'Perfect. Try not to mention it to everyone.',
    'Twelve for twelve. Your eyes may leave early today.',
    'Nothing missed. The colours feel seen.',
  ],
  eleven: [
    'Eleven lit. One window is having a quiet night.',
    'One off perfect, which is a kind of perfect.',
    'Eleven. The twelfth will think about what it did.',
    'Nearly all of them. Nearly is a respectable word.',
    'Eleven lit. The odd one out knows who it is.',
    'One miss. It happens to wheels too.',
    'Eleven. A single colour got the better of you.',
  ],
  ten: [
    'Ten windows lit. The other two are still deciding.',
    'Ten. About what the wheel expected, and it means that kindly.',
    'Ten lit. Two colours kept their secrets.',
    'Ten of twelve. A solid evening for the building.',
    'Ten. Most players land here, and so did you.',
    'Two dark windows. Curtains, probably.',
    'Ten lit. Respectable from the street.',
  ],
  good: [
    'Most of the lights are on.',
    'A good plate with a couple of opinions in it.',
    'More lit than dark, which is the general idea.',
    'Some colours were closer than they looked.',
    'The wheel was slippery today. You held on.',
    'Decent. The hard rounds are hard on purpose.',
    'A few dark windows. Tomorrow has more.',
  ],
  middle: [
    'Half the building is home tonight.',
    'Colours are difficult. That is rather the point.',
    'The middle of the road has good views.',
    'Some lit, some resting.',
    'A mixed plate. Mixing is what colours do.',
    'The shapes were stubborn today.',
  ],
  low: [
    'The lights are mostly off. The building is saving energy.',
    'Quiet night. The wheel will still be here tomorrow.',
    'Few lit. Even the colours had an off day.',
    'A dim plate. Every streak starts somewhere.',
    'Not many windows. The view is still nice.',
  ],
};

/** The day's line for a band: the same for everyone on that plate. */
export const resultLine = (plateNumber: number, lit: number): string => {
  const pool = LINES[bandFor(lit)];
  const i =
    ((Math.abs(Math.trunc(plateNumber)) % pool.length) + pool.length) %
    pool.length;
  return pool[i] ?? '';
};
