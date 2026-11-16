/**
 * `npm run match:stats [-- --from YYYY-MM-DD --days N]`
 *
 * Plain-text numbers for match rounds (PLAN §9.36): per slot, the goal's
 * chroma, ΔE to the nearest distractor, target and predicted success, and the
 * largest hue offset of a distractor from the goal (degrees, OKLCH; "-" when
 * the goal is under C 0.03, where hue means little). Ends with per-slot means
 * over the range.
 */
import { SHAPE_CALENDAR } from '../src/shared/config';
import { hexToOklch } from '../src/shared/color/oklab';
import {
  addDays,
  dateInfo,
  withBuiltShapes,
} from '../src/shared/engine/calendar';
import { generatePlate } from '../src/shared/engine/plate';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const from = arg('from') ?? '2026-12-07';
const days = Number(arg('days') ?? '7');
const calendar = withBuiltShapes(SHAPE_CALENDAR);
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const hueGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

type Acc = {
  n: number;
  de: number;
  pred: number;
  target: number;
  hue: number;
  hueN: number;
};
const bySlot = new Map<number, Acc>();

for (let k = 0; k < days; k++) {
  const date = addDays(from, k);
  const plate = generatePlate(date, { calendar });
  console.log(`\n${date} ${DAY[dateInfo(date).weekday] ?? ''}`);
  for (const r of plate.rounds) {
    if (r.kind !== 'match') continue;
    const g = hexToOklch(r.goal.hex);
    const spread = Math.max(
      ...r.choices
        .filter((c) => c.hex !== r.goal.hex)
        .map((c) => hueGap(hexToOklch(c.hex).h, g.h))
    );
    const grey = g.c < 0.03;
    const maxC = Math.max(...r.choices.map((c) => hexToOklch(c.hex).c));
    console.log(
      `  r${String(r.slot).padStart(2, '0')} ${r.tier.padEnd(7)} goal ${r.goal.hex} C${g.c.toFixed(3)}` +
        ` ΔE ${r.nearest.toFixed(3)} target ${(r.target * 100).toFixed(1)}% pred ${(r.predicted * 100).toFixed(1)}%` +
        ` hue± ${grey ? `- (max C ${maxC.toFixed(3)})` : spread.toFixed(1)}`
    );
    const a = bySlot.get(r.slot) ?? {
      n: 0,
      de: 0,
      pred: 0,
      target: 0,
      hue: 0,
      hueN: 0,
    };
    a.n++;
    a.de += r.nearest;
    a.pred += r.predicted;
    a.target += r.target;
    if (!grey) {
      a.hue += spread;
      a.hueN++;
    }
    bySlot.set(r.slot, a);
  }
}
console.log('\nslot  mean ΔE  mean target  mean pred  mean hue± (non-grey)');
for (const [slot, a] of [...bySlot].sort((x, y) => x[0] - y[0])) {
  console.log(
    `r${String(slot).padStart(2, '0')}   ${(a.de / a.n).toFixed(3)}   ${((a.target / a.n) * 100).toFixed(1)}%       ${((a.pred / a.n) * 100).toFixed(1)}%     ${a.hueN ? (a.hue / a.hueN).toFixed(1) : '-'}`
  );
}
