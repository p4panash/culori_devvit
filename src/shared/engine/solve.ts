/**
 * Dial search. Success rises with the dial (ΔE or δ), so the generator walks
 * the dial to the value whose simulated success is closest to the slot target.
 * Each evaluation reuses the same seed (common random numbers), which keeps the
 * simulated curve monotone enough for bisection.
 */

/** Index into ascending `values` whose `success` is closest to `target`. */
export const solveDiscrete = (
  values: readonly number[],
  target: number,
  success: (v: number) => number
): number => {
  const at = (i: number): number => success(values[i] ?? NaN);
  let lo = 0;
  let hi = values.length - 1;
  if (hi < 0) return -1;
  const sLo = at(lo);
  if (sLo >= target || hi === 0) return lo;
  const sHi = at(hi);
  if (sHi <= target) return hi;
  let loS = sLo;
  let hiS = sHi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    const s = at(mid);
    if (s < target) {
      lo = mid;
      loS = s;
    } else {
      hi = mid;
      hiS = s;
    }
  }
  return target - loS <= hiS - target ? lo : hi;
};

/** Value in [lo, hi] whose `success` is closest to `target`, by bisection. */
export const solveContinuous = (
  lo: number,
  hi: number,
  target: number,
  success: (v: number) => number,
  steps: number = 10
): number => {
  if (success(lo) >= target) return lo;
  if (success(hi) <= target) return hi;
  let a = lo;
  let b = hi;
  for (let i = 0; i < steps; i++) {
    const mid = (a + b) / 2;
    if (success(mid) < target) a = mid;
    else b = mid;
  }
  return (a + b) / 2;
};
