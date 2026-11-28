// Colour-vision report (M11): for each plate from FROM to TO, the closest
// distractor to the answer in every match round, as protan, deutan and
// tritan players see it (Machado 2009). `npm run cvd:report [-- FROM TO]`.
import { CVD_KINDS, cvdDeltaE } from '../src/shared/color/cvd';
import { deltaEOKHex } from '../src/shared/color/oklab';
import { addDays } from '../src/shared/engine/calendar';
import { generatePlate } from '../src/shared/engine/plate';
import { CVD_MIN_DELTA_E } from '../src/shared/config';

const from = process.argv[2] ?? '2026-11-23';
const to = process.argv[3] ?? '2027-01-10';
let rounds = 0;
let under = 0;
const worst: { date: string; slot: number; kind: string; de: number; normal: number }[] = [];
for (let d = from; d <= to; d = addDays(d, 1)) {
  const plate = generatePlate(d);
  for (const r of plate.rounds) {
    if (r.kind !== 'match') continue;
    rounds++;
    const ans = r.choices[r.answer]?.hex ?? r.goal.hex;
    let low = Infinity;
    let lowKind = '';
    let normal = Infinity;
    r.choices.forEach((c, i) => {
      if (i === r.answer) return;
      normal = Math.min(normal, deltaEOKHex(ans, c.hex));
      for (const k of CVD_KINDS) {
        const de = cvdDeltaE(ans, c.hex, k);
        if (de < low) {
          low = de;
          lowKind = k;
        }
      }
    });
    if (low < CVD_MIN_DELTA_E) {
      under++;
      worst.push({ date: d, slot: r.slot, kind: lowKind, de: low, normal });
    }
  }
}
worst.sort((a, b) => a.de - b.de);
console.log(`${rounds} match rounds, ${under} with a distractor under ΔE ${CVD_MIN_DELTA_E} for some deficiency`);
for (const w of worst.slice(0, 40))
  console.log(`${w.date} r${w.slot} ${w.kind} ΔE ${w.de.toFixed(4)} (normal vision ${w.normal.toFixed(4)})`);
