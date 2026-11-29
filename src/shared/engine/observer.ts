/**
 * The simulated player (PLAN §2.5).
 *
 * Match: the observer sees the goal and every chip with independent Gaussian
 * noise in OKLab and picks the chip nearest the goal. Harmony: it estimates the
 * socket's hue with Gaussian angle noise set by the scaffold level, imagines
 * the ring colour there (with colour noise), and picks the nearest chip.
 *
 * Predictions are seeded, so the validator reproduces the generator's numbers
 * exactly.
 */
import { OBSERVER, type ObserverNoise } from '../config';
import { hexToOklab, oklchToOklab, type Oklab } from '../color/oklab';
import { createRng, type Rng } from '../rng';
import type { Round, Ring, Scaffold } from '../types';

/** Standard normal sampler (Box–Muller, both outputs used). */
export const createGaussian = (rng: Rng): (() => number) => {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    const u = 1 - rng(); // (0, 1], keeps log finite
    const v = rng();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
};

/**
 * Runs `fn` with the simulated player set to `noise` (§9.80), then puts the
 * old one back. Generation and validation are synchronous, so nothing else
 * can run in between. Undefined leaves the model as it is.
 */
export const withObserver = <T>(noise: ObserverNoise | undefined, fn: () => T): T => {
  if (noise === undefined) return fn();
  const colour = OBSERVER.colourRms;
  const angles = [...OBSERVER.angleSigma];
  OBSERVER.colourRms = noise.colourRms;
  OBSERVER.angleSigma.splice(0, OBSERVER.angleSigma.length, ...noise.angleSigma);
  try {
    return fn();
  } finally {
    OBSERVER.colourRms = colour;
    OBSERVER.angleSigma.splice(0, OBSERVER.angleSigma.length, ...angles);
  }
};

/** Per-axis σ for OKLab noise: the configured RMS radius split over 3 axes. */
export const colourSigma = (): number => OBSERVER.colourRms / Math.sqrt(3);

export const angleSigma = (scaffold: Scaffold): number =>
  OBSERVER.angleSigma[scaffold] ?? 0;

/** Index of the chip nearest to `seen`, each chip seen with fresh noise. */
const nearestNoisy = (
  seen: Oklab,
  choices: readonly Oklab[],
  sigma: number,
  gauss: () => number
): number => {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < choices.length; i++) {
    const c = choices[i];
    if (c === undefined) continue;
    const dl = c.l + sigma * gauss() - seen.l;
    const da = c.a + sigma * gauss() - seen.a;
    const db = c.b + sigma * gauss() - seen.b;
    const d = dl * dl + da * da + db * db;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
};

export const simulateMatch = (
  goal: Oklab,
  choices: readonly Oklab[],
  answer: number,
  trials: number,
  rng: Rng
): number => {
  const gauss = createGaussian(rng);
  const sigma = colourSigma();
  let hits = 0;
  for (let t = 0; t < trials; t++) {
    const seen = {
      l: goal.l + sigma * gauss(),
      a: goal.a + sigma * gauss(),
      b: goal.b + sigma * gauss(),
    };
    if (nearestNoisy(seen, choices, sigma, gauss) === answer) hits++;
  }
  return hits / trials;
};

export const simulateHarmony = (
  ring: Ring,
  socket: number,
  choices: readonly Oklab[],
  answer: number,
  scaffold: Scaffold,
  trials: number,
  rng: Rng
): number => {
  const gauss = createGaussian(rng);
  const sigma = colourSigma();
  const angle = angleSigma(scaffold);
  let hits = 0;
  for (let t = 0; t < trials; t++) {
    const imagined = oklchToOklab({
      l: ring.l,
      c: ring.c,
      h: socket + angle * gauss(),
    });
    const seen = {
      l: imagined.l + sigma * gauss(),
      a: imagined.a + sigma * gauss(),
      b: imagined.b + sigma * gauss(),
    };
    if (nearestNoisy(seen, choices, sigma, gauss) === answer) hits++;
  }
  return hits / trials;
};

/** Seed for a round's stored prediction. The validator uses the same one. */
export const observerSeed = (plateSeed: string, slot: number): string =>
  `${plateSeed}:obs:${slot}`;

/** Success rates are stored to 3 dp so plate JSON stays short and stable. */
export const roundRate = (p: number): number => Math.round(p * 1000) / 1000;

/** Predicted success of a finished round, from the hexes the UI paints. */
export const predictRound = (
  round: Round,
  plateSeed: string,
  trials: number = OBSERVER.trials
): number => {
  const rng = createRng(observerSeed(plateSeed, round.slot));
  const choices = round.choices.map((s) => hexToOklab(s.hex));
  const p =
    round.kind === 'match'
      ? simulateMatch(
          hexToOklab(round.goal.hex),
          choices,
          round.answer,
          trials,
          rng
        )
      : simulateHarmony(
          round.ring,
          round.socket,
          choices,
          round.answer,
          round.scaffold,
          trials,
          rng
        );
  return roundRate(p);
};
