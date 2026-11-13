/**
 * `npm run plates:preview [-- --from YYYY-MM-DD --days N --out FILE]`
 *
 * Writes an HTML contact sheet of upcoming plates (PLAN §3.3): every round's
 * colours, ΔE or δ, designed and predicted versus target success, and
 * validator warnings.
 * Defaults: 28 plates from today or the epoch, whichever is later, written to
 * dist/plates-preview.html.
 *
 * Weeks whose shape has no generator yet (M8) use a built shape as a stand-in,
 * labelled on the sheet.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  EPOCH,
  ROUND_TOLERANCE,
  SHAPE_CALENDAR,
  TARGET_TOLERANCE,
} from '../src/shared/config';
import {
  deltaEOKHex,
  hueGapDeltaE,
  oklchToHex,
} from '../src/shared/color/oklab';
import {
  addDays,
  dateInfo,
  dayNumber,
  withBuiltShapes,
} from '../src/shared/engine/calendar';
import { generatePlate } from '../src/shared/engine/plate';
import { validatePlate, type Issue } from '../src/shared/engine/validate';
import type {
  HarmonyRound,
  MatchRound,
  Plate,
  Round,
} from '../src/shared/types';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const today = new Date().toISOString().slice(0, 10);
const from =
  arg('from') ?? (dayNumber(today) > dayNumber(EPOCH) ? today : EPOCH);
const days = Number(arg('days') ?? '28');
const out = resolve(arg('out') ?? 'dist/plates-preview.html');

/** Hue at 12 o'clock; hue decreases clockwise so warm colours run clockwise. */
const TOP_HUE = 110;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pct = (x: number): string => `${Math.round(x * 100)}%`;
const title = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const ringPoint = (h: number, r: number, c: number): [number, number] => {
  const a = ((TOP_HUE - h) * Math.PI) / 180;
  return [c + r * Math.sin(a), c - r * Math.cos(a)];
};

const ringSvg = (r: HarmonyRound): string => {
  const size = 132;
  const c = size / 2;
  const R = 44;
  const parts: string[] = [];
  for (let h = 0; h < 360; h += 5) {
    const [x1, y1] = ringPoint(h, R, c);
    const [x2, y2] = ringPoint(h + 5.5, R, c);
    const hex = oklchToHex({ l: r.ring.l, c: r.ring.c, h: h + 2.5 });
    const opacity = r.scaffold === 0 ? 1 : r.scaffold === 1 ? 0.55 : 0.12;
    parts.push(
      `<path d="M${x1.toFixed(1)},${y1.toFixed(1)} A${R},${R} 0 0,0 ${x2.toFixed(1)},${y2.toFixed(1)}" stroke="${hex}" stroke-width="9" fill="none" opacity="${opacity}"/>`
    );
  }
  // Sorted by hue: corners-then-socket would draw a square as a bow-tie
  // whenever a middle corner is hidden. Every shape inscribed in the ring is
  // convex, so hue order is perimeter order.
  const verts = [...r.corners.map((k) => k.h), r.socket].sort((x, y) => x - y);
  const poly = verts
    .map((h) => ringPoint(h, R, c))
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  parts.push(
    `<polygon points="${poly}" fill="none" stroke="var(--ink)" stroke-width="1" opacity="0.6"/>`
  );
  for (const k of r.corners) {
    const [x, y] = ringPoint(k.h, R, c);
    parts.push(
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="${k.hex}" stroke="var(--ink)" stroke-width="1"/>`
    );
  }
  const [sx, sy] = ringPoint(r.socket, R, c);
  parts.push(
    `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="7" fill="var(--bg)" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="2 2"/>`
  );
  r.choices.forEach((ch, i) => {
    const [x, y] = ringPoint(ch.h, R + 17, c);
    const isAnswer = i === r.answer;
    parts.push(
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isAnswer ? 6 : 5}" fill="${ch.hex}" stroke="var(--ink)" stroke-width="${isAnswer ? 2 : 0.75}"/>`
    );
  });
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${r.shape} on the ring">${parts.join('')}</svg>`;
};

const chipRow = (r: Round, label: (i: number) => string): string =>
  `<div class="chips">${r.choices
    .map(
      (ch, i) =>
        `<div class="chip${i === r.answer ? ' answer' : ''}"><span class="sw" style="background:${ch.hex}"></span><span class="lab">${label(i)}</span></div>`
    )
    .join('')}</div>`;

const matchBody = (r: MatchRound): string =>
  `<div class="goal" style="background:${r.goal.hex}" title="${esc(r.goalName ?? '')}"></div>` +
  chipRow(r, (i) => {
    const ch = r.choices[i];
    if (ch === undefined || i === r.answer) return '✓';
    return String(Math.round(deltaEOKHex(r.goal.hex, ch.hex) * 1000) / 10);
  }) +
  `<div class="meta">nearest ΔE ${(r.nearest * 100).toFixed(1)} · ${esc(r.goalName ?? '')}</div>`;

const harmonyBody = (r: HarmonyRound): string =>
  `<div class="ring">${ringSvg(r)}</div>` +
  chipRow(r, (i) => {
    const ch = r.choices[i];
    if (ch === undefined || i === r.answer) return '✓';
    const d = Math.round(((ch.h - r.socket + 540) % 360) - 180);
    return `${d > 0 ? '+' : ''}${d}°`;
  }) +
  `<div class="meta">δ ${r.delta}° · ΔE ${(hueGapDeltaE(r.ring.c, r.delta) * 100).toFixed(1)}</div>`;

const roundCard = (r: Round, issues: Issue[]): string => {
  const head =
    r.kind === 'match'
      ? `${r.slot} · match ${r.tier}`
      : `${r.slot} · ${r.shape} S${r.scaffold}${r.slot === 12 ? ' · finale' : ''}`;
  // Harmony rounds are judged on their design (PLAN §9.5); match on the round.
  const judged = r.kind === 'harmony' ? r.designed : r.predicted;
  const off = Math.abs(judged - r.target);
  const cls =
    off > TARGET_TOLERANCE
      ? 'bad'
      : off > TARGET_TOLERANCE * 0.7
        ? 'near'
        : 'good';
  const mine = issues.filter((i) => i.slot === r.slot);
  return `<article class="round ${r.kind}${r.slot === 12 ? ' finale' : ''}">
  <header>${esc(head)}</header>
  ${r.kind === 'match' ? matchBody(r) : harmonyBody(r)}
  <div class="pred ${cls}">${r.kind === 'harmony' ? `design <b>${pct(r.designed)}</b> · as drawn ${pct(r.predicted)}` : `predicted <b>${pct(r.predicted)}</b>`} · target ${pct(r.target)}</div>
  ${mine.map((i) => `<div class="issue ${i.level}">${i.level === 'error' ? '✗' : '!'} ${esc(i.message)}</div>`).join('')}
</article>`;
};

const realCalendar = SHAPE_CALENDAR;
const calendar = withBuiltShapes(SHAPE_CALENDAR);

type Entry = { plate: Plate; issues: Issue[]; standIn: string | null };
const entries: Entry[] = [];
for (let i = 0; i < days; i++) {
  const date = addDays(from, i);
  const { week } = dateInfo(date);
  const plate = generatePlate(date, { calendar });
  const real = realCalendar[Math.max(0, week)];
  entries.push({
    plate,
    issues: validatePlate(plate).issues,
    standIn: real !== undefined && real !== plate.shape ? real : null,
  });
}

const plateSection = ({ plate, issues, standIn }: Entry): string => {
  const expected = plate.rounds.reduce((a, r) => a + r.predicted, 0);
  const plateIssues = issues.filter((i) => i.slot === null);
  const d = new Date(`${plate.date}T00:00:00Z`);
  const dateLabel = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `<section class="plate" id="p${plate.number}">
  <h2>Plate № ${plate.number} <span>· ${DAY_NAMES[plate.weekday]} ${dateLabel} · ${title(plate.shape)}${standIn ? ` <em>(stand-in for ${title(standIn)}, M8)</em>` : ''}${plate.review ? ` · review ${title(plate.review)}` : ''} · ${plate.chipCount} chips · attempt ${plate.attempt}</span></h2>
  <p class="sub">Featured <span class="dot" style="background:${plate.featured}"></span> ${plate.featured} · expected ${expected.toFixed(1)}/12 lit${plateIssues.map((i) => ` · <span class="issue ${i.level}">${esc(i.message)}</span>`).join('')}</p>
  <div class="grid">${plate.rounds.map((r) => roundCard(r, issues)).join('')}</div>
</section>`;
};

// Summary across the sheet.
const slotRows = Array.from({ length: 12 }, (_, s) => {
  const rs = entries.flatMap((e) =>
    e.plate.rounds.filter((r) => r.slot === s + 1)
  );
  const mean = (f: (r: Round) => number): number =>
    rs.reduce((a, r) => a + f(r), 0) / Math.max(1, rs.length);
  const judged = (r: Round): number =>
    r.kind === 'harmony' ? r.designed : r.predicted;
  const worst = Math.max(...rs.map((r) => Math.abs(judged(r) - r.target)));
  const worstDrawn = Math.max(
    ...rs.map((r) => Math.abs(r.predicted - r.target))
  );
  return `<tr><td>${s + 1}</td><td>${pct(mean((r) => r.target))}</td><td>${pct(mean(judged))}</td><td>${(worst * 100).toFixed(1)}</td><td>${(worstDrawn * 100).toFixed(1)}</td></tr>`;
}).join('');

const dayRows = DAY_NAMES.map((name, wd) => {
  const ps = entries.filter((e) => e.plate.weekday === wd).map((e) => e.plate);
  const deltaOf = (p: Plate, slot: number): number => {
    const r = p.rounds.find((x) => x.slot === slot);
    return r?.kind === 'harmony' ? r.delta : NaN;
  };
  const avg = (xs: number[]): string =>
    xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(0) : '–';
  const finale = ps[0]?.rounds.find((r) => r.slot === 12);
  const r11 = ps[0]?.rounds.find((r) => r.slot === 11);
  return `<tr><td>${name}</td><td>${r11?.kind === 'harmony' ? `S${r11.scaffold} · ${pct(r11.target)}` : '–'}</td><td>${avg(ps.map((p) => deltaOf(p, 11)))}°</td><td>${finale?.kind === 'harmony' ? `S${finale.scaffold} · ${pct(finale.target)}` : '–'}</td><td>${avg(ps.map((p) => deltaOf(p, 12)))}°</td><td>${ps.length ? (ps.reduce((a, p) => a + p.rounds.reduce((b, r) => b + r.predicted, 0), 0) / ps.length).toFixed(1) : '–'}</td></tr>`;
}).join('');

const errors = entries.reduce(
  (a, e) => a + e.issues.filter((i) => i.level === 'error').length,
  0
);
const warnings = entries.reduce(
  (a, e) => a + e.issues.filter((i) => i.level === 'warning').length,
  0
);
const attempts = entries.reduce((a, e) => a + e.plate.attempt, 0);

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Plate contact sheet</title>
<style>
:root { --bg: #ececec; --card: #f6f6f6; --ink: #222; --muted: #666; --line: #cfcfcf; --bad: #b3261e; --near: #8a6100; --good: #2e6b34; color-scheme: light; }
@media (prefers-color-scheme: dark) { :root { --bg: #1d1d1d; --card: #262626; --ink: #e6e6e6; --muted: #9a9a9a; --line: #3a3a3a; --bad: #ff8a80; --near: #e0b860; --good: #8fd19e; color-scheme: dark; } }
* { box-sizing: border-box; }
body { margin: 0; padding: 24px 16px 64px; background: var(--bg); color: var(--ink); font: 14px/1.4 ui-sans-serif, system-ui, sans-serif; }
h1 { font-size: 20px; margin: 0 0 4px; }
.lede { color: var(--muted); margin: 0 0 16px; max-width: 70ch; }
table { border-collapse: collapse; margin: 0 24px 16px 0; font-variant-numeric: tabular-nums; }
td, th { border-bottom: 1px solid var(--line); padding: 3px 10px 3px 0; text-align: left; }
.tables { display: flex; flex-wrap: wrap; }
.plate { margin-top: 28px; }
.plate h2 { font-size: 16px; margin: 0; }
.plate h2 span { font-weight: 400; color: var(--muted); }
.sub { margin: 2px 0 8px; color: var(--muted); }
.dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; vertical-align: -1px; border: 1px solid var(--line); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.round { background: var(--card); border: 1px solid var(--line); border-radius: 6px; padding: 8px; min-width: 0; }
.round.finale { outline: 2px solid var(--ink); outline-offset: -2px; }
.round header { font-weight: 600; font-size: 12px; margin-bottom: 6px; }
.goal { height: 64px; border-radius: 4px; border: 1px solid var(--line); }
.ring { display: flex; justify-content: center; }
.chips { display: flex; gap: 4px; margin-top: 6px; }
.chip { flex: 1; text-align: center; min-width: 0; }
.chip .sw { display: block; height: 28px; border-radius: 3px; border: 1px solid var(--line); }
.chip.answer .sw { outline: 2px solid var(--ink); outline-offset: 1px; }
.chip .lab { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
.meta { font-size: 11px; color: var(--muted); margin-top: 4px; overflow-wrap: anywhere; }
.pred { font-size: 12px; margin-top: 4px; font-variant-numeric: tabular-nums; }
.pred.bad { color: var(--bad); } .pred.near { color: var(--near); } .pred.good { color: var(--good); }
.issue { font-size: 11px; margin-top: 3px; }
.issue.error { color: var(--bad); } .issue.warning { color: var(--near); }
</style>
</head>
<body>
<h1>Plate contact sheet</h1>
<p class="lede">${entries.length} plates from ${from}, generator v${entries[0]?.plate.generatorVersion ?? '?'}. Every plate shown passed validation (${errors} errors, ${warnings} warnings, ${attempts} regenerations in total). Match chips show ΔE_OK × 100 from the goal; harmony chips show their hue offset from the socket. The answer is outlined. Predicted success is the simulated observer (2,000 trials). Harmony rounds show the design (averaged over every valid answer position, which is what δ is solved on and what must be within ±${TARGET_TOLERANCE * 100}) and the round as drawn (within ±${ROUND_TOLERANCE * 100}); expected lit uses the round as drawn. Green within 70% of the ±${TARGET_TOLERANCE * 100}-point tolerance, amber near its edge. Ring opacity hints at the scaffold (S0 lit, S1 faded, S2+ hidden); the real fog and dot-only views are M4.</p>
<div class="tables">
<table><thead><tr><th>Slot</th><th>Target</th><th>Mean design</th><th>Worst miss (pts)</th><th>Worst as drawn</th></tr></thead><tbody>${slotRows}</tbody></table>
<table><thead><tr><th>Day</th><th>R11</th><th>R11 δ</th><th>Finale</th><th>Finale δ</th><th>Expected lit</th></tr></thead><tbody>${dayRows}</tbody></table>
</div>
${entries.map(plateSection).join('\n')}
</body>
</html>
`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(
  `Wrote ${entries.length} plates to ${out} (${errors} errors, ${warnings} warnings)`
);
