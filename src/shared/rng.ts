/**
 * Seeded randomness for the shared engine.
 *
 * Every function in `src/shared` that needs randomness takes an `Rng` argument.
 * `Math.random` is banned here by lint, so the same seed always yields the same
 * plate. Seeds are strings hashed with cyrb128 into the 128-bit state of sfc32
 * (both by bryc, public domain: https://github.com/bryc/code/blob/master/jshash/PRNGs.md).
 */

/** Returns a float in [0, 1). */
export type Rng = () => number;

/** 128-bit string hash, returned as four unsigned 32-bit words. */
export const cyrb128 = (str: string): [number, number, number, number] => {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
};

/** Small Fast Counter PRNG (sfc32) over a 128-bit state. */
export const sfc32 = (a: number, b: number, c: number, d: number): Rng => {
  let s0 = a | 0;
  let s1 = b | 0;
  let s2 = c | 0;
  let s3 = d | 0;
  return () => {
    const t = (((s0 + s1) | 0) + s3) | 0;
    s3 = (s3 + 1) | 0;
    s0 = s1 ^ (s1 >>> 9);
    s1 = (s2 + (s2 << 3)) | 0;
    s2 = (s2 << 21) | (s2 >>> 11);
    s2 = (s2 + t) | 0;
    return (t >>> 0) / 4294967296;
  };
};

/** Creates a generator from a string seed, e.g. `plate:v1:2026-11-23:0`. */
export const createRng = (seed: string): Rng => {
  const [a, b, c, d] = cyrb128(seed);
  return sfc32(a, b, c, d);
};

/** Float in [min, max). */
export const randRange = (rng: Rng, min: number, max: number): number =>
  min + rng() * (max - min);

/** Integer in [min, maxExclusive). */
export const randInt = (rng: Rng, min: number, maxExclusive: number): number =>
  min + Math.floor(rng() * (maxExclusive - min));

/** One element chosen uniformly. Throws on an empty array. */
export const pick = <T>(rng: Rng, items: readonly T[]): T => {
  const item = items[randInt(rng, 0, items.length)];
  if (item === undefined) {
    throw new Error('pick: empty array');
  }
  return item;
};

/** Fisher–Yates shuffle into a new array. Ported from the original's `shuffleArray`. */
export const shuffle = <T>(rng: Rng, items: readonly T[]): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(rng, 0, i + 1);
    const a = out[i];
    const b = out[j];
    if (a === undefined || b === undefined) continue;
    out[i] = b;
    out[j] = a;
  }
  return out;
};
