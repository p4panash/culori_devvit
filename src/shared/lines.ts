/**
 * Result lines (PLAN §2.8, §5.2 Voice): one dry line per run, by result
 * band, chosen by plate number so everyone in a band sees the same line that
 * day. Deadpan, never cruel. DRAFT: awaiting approval (M5).
 */
export type Band = 'perfect' | 'oneOff' | 'twoOff' | 'good' | 'middle' | 'low';

/**
 * The band for `lit` of `total` rounds (16 from generator v3, 12 before),
 * so the same lines read right on either. No line names a number of rounds.
 */
export const bandFor = (lit: number, total: number): Band =>
  lit >= total
    ? 'perfect'
    : lit === total - 1
      ? 'oneOff'
      : lit === total - 2
        ? 'twoOff'
        : lit >= Math.ceil((total * 2) / 3)
          ? 'good'
          : lit >= Math.ceil((total * 5) / 12)
            ? 'middle'
            : 'low';

export const LINES: Readonly<Record<Band, readonly string[]>> = {
  perfect: [
    'Every window lit. The building is suspicious.',
    'All of them. Nothing to add.',
    'A clean plate. Rinse and return tomorrow.',
    'All lit. The wheel has no notes.',
    'Perfect. Try not to mention it to everyone.',
    'Every one. Your eyes may leave early today.',
    'Nothing missed. The colours feel seen.',
  ],
  oneOff: [
    'All but one lit. One window is having a quiet night.',
    'One off perfect, which is a kind of perfect.',
    'All but one. The last will think about what it did.',
    'Nearly all of them. Nearly is a respectable word.',
    'One dark window. The odd one out knows who it is.',
    'One miss. It happens to wheels too.',
    'A single colour got the better of you.',
  ],
  twoOff: [
    'Two windows dark. They are still deciding.',
    'About what the wheel expected, and it means that kindly.',
    'Two colours kept their secrets.',
    'Two short. A solid evening for the building.',
    'Two off. Plenty of players land here, and so did you.',
    'Two dark windows. Curtains, probably.',
    'Nearly all lit. Respectable from the street.',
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
export const resultLine = (plateNumber: number, lit: number, total: number): string => {
  const pool = LINES[bandFor(lit, total)];
  const i = ((Math.abs(Math.trunc(plateNumber)) % pool.length) + pool.length) % pool.length;
  return pool[i] ?? '';
};
