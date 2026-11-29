/**
 * `npm run calib:compare [-- --from YYYY-MM-DD --days N --now 0,8,15,22,30 --sigma 0,8,15,15,15]`
 *
 * The calibration step's what-if (PLAN §2.5, §9.80): generates the same
 * plates with one angle noise (`--now`, the model before §9.80) and another (`--sigma`), and
 * prints, for every harmony round at S2 or above, the hue gap δ and the
 * designed success each model gives, plus the attempts each plate took.
 * Nothing is stored.
 */
import { DEFAULT_OBSERVER } from '../src/shared/config';
import { addDays, dateInfo } from '../src/shared/engine/calendar';
import { generatePlate } from '../src/shared/engine/plate';
import type { Plate } from '../src/shared/types';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const from = arg('from') ?? '2026-11-30';
const days = Number(arg('days') ?? 28);
const next = (arg('sigma') ?? '0,8,15,15,15').split(',').map(Number);
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const build = (sigma: number[], date: string): { plate: Plate | null; ms: number } => {
  const t = performance.now();
  try {
    const observer = { colourRms: DEFAULT_OBSERVER.colourRms, angleSigma: sigma };
    return { plate: generatePlate(date, { observer }), ms: performance.now() - t };
  } catch {
    return { plate: null, ms: performance.now() - t };
  }
};

const current = (arg('now') ?? '0,8,15,22,30').split(',').map(Number);
console.log(`angle noise now [${current.join(', ')}]°, proposed [${next.join(', ')}]°\n`);
console.log('date        day  slot shape     S  target | now: δ   designed | new: δ   designed');
const gaps: { now: number[]; new: number[] } = { now: [], new: [] };
let failedNow = 0;
let failedNew = 0;
for (let d = 0; d < days; d++) {
  const date = addDays(from, d);
  const a = build(current, date);
  const b = build(next, date);
  if (a.plate === null) failedNow++;
  if (b.plate === null) failedNew++;
  const wd = dateInfo(date).weekday;
  const head = `${date}  ${DAY[wd]}`;
  if (a.plate === null || b.plate === null) {
    console.log(`${head}  ${a.plate === null ? 'NO PLATE now ' : ''}${b.plate === null ? 'NO PLATE new' : ''}`);
    continue;
  }
  console.log(`${head}  attempts now ${a.plate.attempt} (${(a.ms / 1000).toFixed(1)} s), new ${b.plate.attempt} (${(b.ms / 1000).toFixed(1)} s)`);
  a.plate.rounds.forEach((r, i) => {
    const s = b.plate?.rounds[i];
    if (r.kind !== 'harmony' || s?.kind !== 'harmony' || r.scaffold < 2) return;
    gaps.now.push(r.delta);
    gaps.new.push(s.delta);
    console.log(
      `                 ${String(r.slot).padStart(4)} ${r.shape.padEnd(9)} ${r.scaffold}  ${r.target.toFixed(2)}   |      ${r.delta.toFixed(0).padStart(3)}°  ${r.predicted.toFixed(2)}     |      ${s.delta.toFixed(0).padStart(3)}°  ${s.predicted.toFixed(2)}`
    );
  });
}
const mean = (xs: number[]): number => xs.reduce((x, y) => x + y, 0) / Math.max(1, xs.length);
console.log(`\nmean δ at S2+: now ${mean(gaps.now).toFixed(1)}°, new ${mean(gaps.new).toFixed(1)}°`);
console.log(`plates that failed to generate: now ${failedNow}, new ${failedNew}`);
