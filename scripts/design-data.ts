/**
 * `npm run design:data`
 *
 * Style round S1 (PLAN §5.2). Writes the real engine colours the design pages
 * draw (`design/data.js`), then measures every candidate's surround tokens
 * (`design/*.tokens.css`) and writes `design/SURROUND.md`.
 *
 * The pages in `design/` are standalone: they never import from `src`, they
 * read `window.CULORI` from the generated file.
 *
 * Plates used: № 1 (Mon 23 Nov, bridge week) for the start and match frames,
 * № 9 (Tue 1 Dec, triangle week) for the S1 harmony frame and the result card.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GAME_NAME } from '../src/shared/config';
import {
  deltaEOKHex,
  hexToOklab,
  hexToOklch,
  oklchToHex,
  srgbToLinear,
} from '../src/shared/color/oklab';
import { hexToRgb } from '../src/shared/color/hex';
import { generatePlate } from '../src/shared/engine/plate';
import { NAMED_COLORS } from '../src/shared/palette';
import { createRng, randInt, shuffle } from '../src/shared/rng';
import { scoreRun, type RoundPick } from '../src/shared/engine/scoring';
import type {
  HarmonyRound,
  MatchRound,
  Plate,
  Round,
} from '../src/shared/types';

const DESIGN = resolve('design');

/** Hue at 12 o'clock, as in `plates-preview.ts`: yellow up, warm clockwise. */
const TOP_HUE = 110;
/** Surround rule (PLAN §5.2): OKLCH chroma at most this, both themes. */
const SURROUND_MAX_C = 0.03;
/** Tokens for surfaces that touch game colours. */
const SURROUND = /^--(ground|card|mullion)/;

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const dateLabel = (p: Plate): string => {
  const [, m, d] = p.date.split('-').map(Number);
  return `${DAY_NAMES[p.weekday] ?? ''} ${d ?? ''} ${MONTHS[(m ?? 1) - 1] ?? ''}`;
};

const clock = (ms: number): string => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const answerHex = (r: Round): string => r.choices[r.answer]?.hex ?? '#000000';

const LABELS: Record<string, string> = {
  bridge: 'Finish the bridge',
  triangle: 'Finish the triangle',
  square: 'Finish the square',
};

/**
 * A plausible run through a plate: correct except `misses`, with round times
 * in ms. Gives the header state before each round and the final result.
 */
type Path = { misses: readonly number[]; ms: readonly number[] };

const picksFor = (path: Path): RoundPick[] =>
  path.ms.map((ms, i) => ({ correct: !path.misses.includes(i + 1), ms }));

/** Header before round `slot` (1-based): score, multiplier, clock and pips. */
const headerAt = (plate: Plate, path: Path, slot: number) => {
  const before = picksFor(path).slice(0, slot - 1);
  const done = scoreRun(before);
  // What a correct pick here would add, at this round's time.
  const ifCorrect = scoreRun([
    ...before,
    { correct: true, ms: path.ms[slot - 1] ?? 5000 },
  ]);
  return {
    plate: plate.number,
    slot,
    score: done.score,
    multiplier: done.nextMultiplierTenths / 10,
    clock: clock(done.ms),
    gain: ifCorrect.score - done.score,
    multiplierAfter: ifCorrect.nextMultiplierTenths / 10,
    pips: plate.rounds.map((r, i) =>
      i < slot - 1
        ? { state: path.misses.includes(i + 1) ? 'miss' : 'lit', hex: answerHex(r) }
        : { state: i === slot - 1 ? 'now' : 'todo', hex: answerHex(r) }
    ),
  };
};

/**
 * How a pick differs from the goal, in words (PLAN §9.10): the one or two
 * largest of OKLab's three axes, which follow the eye's own opponent channels
 * (light–dark, red–green, yellow–blue), plus a size word from ΔE_OK.
 */
const describeMiss = (goal: string, pick: string): string => {
  const g = hexToOklab(goal);
  const p = hexToOklab(pick);
  const axes = [
    { d: p.l - g.l, up: 'lighter', down: 'darker' },
    { d: p.a - g.a, up: 'redder', down: 'greener' },
    { d: p.b - g.b, up: 'yellower', down: 'bluer' },
  ];
  const max = Math.max(...axes.map((x) => Math.abs(x.d)));
  const big = axes
    .filter((x) => Math.abs(x.d) >= 0.55 * max)
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))
    .slice(0, 2)
    .map((x) => (x.d > 0 ? x.up : x.down));
  // Red and blue together read as purple, not as two words.
  const words =
    big.includes('redder') && big.includes('bluer')
      ? ['more purple']
      : big;
  const dE = deltaEOKHex(goal, pick);
  const size = dE <= 0.045 ? 'A touch' : dE <= 0.09 ? 'A bit' : 'Clearly';
  return `${size} ${words.join(' and ')}`;
};

const matchFrame = (plate: Plate, path: Path, slots: number[]) =>
  slots.map((slot) => {
    const r = plate.rounds[slot - 1];
    if (r?.kind !== 'match') throw new Error(`Round ${slot} is not a match`);
    const m: MatchRound = r;
    return {
      header: headerAt(plate, path, slot),
      label: 'Match this colour',
      tier: m.tier,
      goal: m.goal.hex,
      goalName: m.goalName,
      answer: m.answer,
      choices: m.choices.map((c) => ({
        hex: c.hex,
        // The miss reveal shows ΔE_OK × 100, rounded (PLAN §2.3).
        miss: Math.round(deltaEOKHex(m.goal.hex, c.hex) * 100),
        diff: describeMiss(m.goal.hex, c.hex),
      })),
    };
  });

/**
 * Ring colours have no names of their own. For the S1 round two's
 * name-on-reveal idea, the nearest entry of the named pool stands in, with
 * its distance so the gap is visible (PLAN §9.7).
 */
const nearestName = (hex: string): { name: string; dE: number } => {
  let best = { name: '', dE: Infinity };
  for (const n of NAMED_COLORS) {
    const dE = deltaEOKHex(hex, n.hex);
    if (dE < best.dE) best = { name: n.name, dE };
  }
  return { name: best.name, dE: Math.round(best.dE * 1000) / 1000 };
};

/** Position of the answer in its hue run, 0 = most anticlockwise. */
const runRank = (r: HarmonyRound): number => {
  const off = (h: number): number => ((h - r.socket + 540) % 360) - 180;
  const order = r.choices.map((c) => off(c.h)).sort((a, b) => a - b);
  return order.indexOf(off(r.choices[r.answer]?.h ?? r.socket));
};

const harmonyFrame = (plate: Plate, path: Path, slots: number[]) =>
  slots.map((slot) => {
    const r = plate.rounds[slot - 1];
    if (r?.kind !== 'harmony') throw new Error(`Round ${slot} is not harmony`);
    const h: HarmonyRound = r;
    return {
      header: headerAt(plate, path, slot),
      label: LABELS[h.shape] ?? 'Finish the shape',
      shape: h.shape,
      scaffold: h.scaffold,
      delta: h.delta,
      socket: h.socket,
      socketHex: answerHex(h),
      socketName: nearestName(answerHex(h)),
      corners: h.corners.map((c) => ({ hex: c.hex, h: c.h })),
      answer: h.answer,
      runRank: runRank(h),
      runLength: h.choices.length,
      choices: h.choices.map((c) => ({ hex: c.hex, h: c.h })),
    };
  });

const ringHexes = (l: number, c: number, step: number): string[] =>
  Array.from({ length: 360 / step }, (_, i) =>
    oklchToHex({ l, c, h: i * step + step / 2 })
  );

// ---------------------------------------------------------------- plates

const p1 = generatePlate('2026-11-23');
const p9 = generatePlate('2026-12-01');

const path1: Path = {
  misses: [8, 10],
  ms: [3900, 4400, 6300, 5800, 7200, 8600, 7900, 11800, 8400, 12300, 9100, 10600],
};
const path9: Path = {
  misses: [7, 10],
  ms: [4200, 5100, 6800, 7400, 6900, 9800, 11200, 7600, 9400, 12600, 8800, 10400],
};

const firstHarmony = p1.rounds.find((r) => r.kind === 'harmony');
if (firstHarmony?.kind !== 'harmony') throw new Error('No harmony on № 1');
const ring = firstHarmony.ring;
const run9 = scoreRun(picksFor(path9));

// ---------------------------------------------------------------- board

/**
 * Sample leaderboards (PLAN §9.12). The names are invented for the mock-up,
 * and avatars are discs in a ring colour: the real board shows Reddit
 * avatars from `getSnoovatarUrl`, and this disc is the fallback for users
 * without one (§2.6).
 */
const SAMPLE_NAMES = [
  'ochre_owl', 'tealtuesday', 'mossgarden', 'lumen88', 'gouache_gal',
  'sepia_tone', 'fernweh', 'cobalt_kid', 'dustyrose', 'paperlantern',
  'umber_ella', 'saltmarsh', 'mintcondition', 'periwinkle_pat',
];
const ordinal = (n: number): string => {
  const t = n % 100;
  const suffix =
    t >= 11 && t <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
};
const boardRng = createRng('design:board');
const sampleBoard = (
  top: number,
  step: [number, number],
  sub: (i: number) => string
) => {
  let score = top;
  const names = shuffle(boardRng, SAMPLE_NAMES).slice(0, 10);
  return names.map((name, i) => {
    const row = {
      rank: i + 1,
      name,
      colour: oklchToHex({ l: 0.72, c: 0.12, h: randInt(boardRng, 0, 360) }),
      streak: randInt(boardRng, 1, 10),
      score,
      sub: sub(i),
    };
    score -= randInt(boardRng, step[0], step[1]);
    return row;
  });
};
const run9Time = (i: number): string => clock(64000 + i * 7300 + randInt(boardRng, 0, 4000));

const data = {
  game: GAME_NAME,
  topHue: TOP_HUE,
  ring: { l: ring.l, c: ring.c, step: 5, hexes: ringHexes(ring.l, ring.c, 5) },
  start: {
    plate: p1.number,
    dateLabel: dateLabel(p1),
    shape: p1.shape,
    // The week's shape on a small ring: round 5 (S0) of the day, filled in.
    vertices: [
      ...firstHarmony.corners.map((c) => ({ hex: c.hex, h: c.h })),
      { hex: answerHex(firstHarmony), h: firstHarmony.socket },
    ],
    played: '1,204 played',
  },
  match: {
    plateLabel: `Plate № ${p1.number} · ${dateLabel(p1)}`,
    rounds: matchFrame(p1, path1, [3, 7, 10]),
  },
  harmony: {
    plateLabel: `Plate № ${p9.number} · ${dateLabel(p9)}`,
    // R9 is the bridge review with the answer at the end of its run; R12 is
    // the triangle finale with it second of four (PLAN §2.3: not always mid).
    rounds: harmonyFrame(p9, path9, [9, 12]),
  },
  result: {
    plate: p9.number,
    dateLabel: dateLabel(p9),
    score: run9.score,
    lit: run9.lit,
    time: clock(run9.ms),
    streak: 9,
    windows: p9.rounds.map((r, i) => ({
      hex: answerHex(r),
      lit: !path9.misses.includes(i + 1),
      kind: r.kind,
    })),
    featured: p9.featured,
    // Sample copy: the real ~40 lines are written in M5 for approval.
    line: 'Ten windows lit. The other two are still deciding.',
    standing: '41st of 1,204 · 62% got the finale',
    top: [p9.rounds[0], p9.rounds[4], p9.rounds[2]].map((r) =>
      r === undefined ? '#888888' : answerHex(r)
    ),
  },
  // The day's colour to name: the finale's answer (PLAN §2.7). Names, authors
  // and votes are samples (§9.13).
  naming: {
    plate: p9.number,
    hex: p9.featured,
    leading: [
      { name: 'Old Brass', by: 'gouache_gal', votes: 42 },
      { name: 'Dijon', by: 'fernweh', votes: 31 },
      { name: 'Late Wheat', by: 'saltmarsh', votes: 18 },
    ],
    suggestion: 'Mustard Field',
    closes: 'Crowned at 09:00 UTC',
  },
  board: {
    plate: p9.number,
    tabs: {
      today: {
        label: 'Today',
        caption: `Plate № ${p9.number} · ${dateLabel(p9)}`,
        fastest: `Fastest: u/lumen88, 1:04`,
        rows: sampleBoard(2915, [20, 110], run9Time),
        you: { rank: 41, of: '1,204', place: `${ordinal(41)} of 1,204`, score: run9.score, sub: clock(run9.ms), streak: 9 },
      },
      week: {
        label: 'This week',
        caption: 'Mon 30 Nov – Sun 6 Dec · 2 plates so far',
        fastest: null,
        rows: sampleBoard(5790, [40, 210], () => '2 of 2'),
        you: { rank: 87, of: '1,530', place: `${ordinal(87)} of 1,530`, score: 3091, sub: '2 of 2', streak: 9 },
      },
      all: {
        label: 'All time',
        caption: 'Since Plate № 1 · Mon 23 Nov',
        fastest: null,
        rows: sampleBoard(25930, [150, 900], (i) => `${9 - (i > 6 ? 1 : 0)} plates`),
        you: { rank: 112, of: '2,977', place: `${ordinal(112)} of 2,977`, score: 13840, sub: '9 plates', streak: 9 },
      },
    },
  },
};

writeFileSync(
  resolve(DESIGN, 'data.js'),
  `// Generated by \`npm run design:data\` from the shared engine. Do not edit.\n` +
    `window.CULORI = ${JSON.stringify(data, null, 2)};\n`
);
console.log(
  `design/data.js: № ${p1.number} (${p1.date}) and № ${p9.number} (${p9.date}); ` +
    `result ${run9.score} · ${run9.lit}/12 in ${clock(run9.ms)}`
);
for (const m of data.match.rounds) {
  console.log(
    `  match R${m.header.slot}: ` +
      m.choices
        .map((c, i) => (i === m.answer ? '(answer)' : `${c.diff} (${c.miss})`))
        .join(' · ')
  );
}
for (const h of data.harmony.rounds) {
  console.log(
    `  harmony R${h.header.slot} ${h.shape} S${h.scaffold} δ ${h.delta}°: ` +
      `answer ${h.runRank + 1} of ${h.runLength} in its hue run; ` +
      `nearest name ${h.socketName.name} at ΔE ${h.socketName.dE}`
  );
}

// ---------------------------------------------------------------- surround

type Token = { name: string; hex: string };

/** `--name: #rrggbb;` pairs inside the first block whose selector matches. */
const block = (css: string, selector: RegExp): Token[] => {
  const m = selector.exec(css);
  if (m === null) return [];
  const open = css.indexOf('{', m.index);
  const close = css.indexOf('}', open);
  const body = css.slice(open + 1, close);
  return [...body.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)].map(
    ([, name, hex]) => ({ name: name ?? '', hex: hex ?? '' })
  );
};

const luminance = (hex: string): number => {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  );
};

const contrast = (x: string, y: string): number => {
  const [a, b] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return ((a ?? 0) + 0.05) / ((b ?? 0) + 0.05);
};

const lines: string[] = [
  '# Surround chroma (style round S1)',
  '',
  'Generated by `npm run design:data`. Rule (PLAN §5.2): every ground that touches chips or the ring has OKLCH C ≤ 0.03, in both themes. Measured with `src/shared/color/oklab.ts` on the token hexes in `design/tokens.css` (the pick, Lantern) and `design/*.tokens.css` (the other candidates). Measured tokens are every surface a game colour sits on: `--ground*` (page, stage, tray), `--card` (Swatch\'s paint-card strip) and `--mullion` (Window\'s pane frame). Ink and muted-ink columns are WCAG 2 contrast against each surface (M11 wants ≥ 4.5).',
  '',
  '| Candidate | Theme | Token | Hex | L | C | h | C ≤ 0.03 | Ink | Muted ink |',
  '|---|---|---|---|---|---|---|---|---|---|',
];
let failures = 0;
const files = readdirSync(DESIGN)
  .filter((f) => f.endsWith('.tokens.css') || f === 'tokens.css')
  .sort();
for (const file of files) {
  const css = readFileSync(resolve(DESIGN, file), 'utf8');
  // tokens.css is the pick (Lantern); the others are the round-one candidates.
  const name = file === 'tokens.css' ? 'lantern' : file.replace('.tokens.css', '');
  const themes: [string, Token[]][] = [
    ['light', block(css, /\[data-theme="light"\]\s*\{/)],
    ['dark', block(css, /\[data-theme="dark"\]\s*\{/)],
  ];
  for (const [theme, tokens] of themes) {
    const ink = tokens.find((t) => t.name === '--ink')?.hex;
    const ink2 = tokens.find((t) => t.name === '--ink-2')?.hex;
    for (const t of tokens.filter((k) => SURROUND.test(k.name))) {
      const { l, c, h } = hexToOklch(t.hex);
      const ok = c <= SURROUND_MAX_C;
      if (!ok) failures++;
      lines.push(
        `| ${name} | ${theme} | \`${t.name}\` | \`${t.hex}\` | ${l.toFixed(3)} | ${c.toFixed(4)} | ${c < 0.002 ? '—' : h.toFixed(0)} | ${ok ? 'yes' : '**no**'} | ${ink === undefined ? '—' : contrast(ink, t.hex).toFixed(1)} | ${ink2 === undefined ? '—' : contrast(ink2, t.hex).toFixed(1)} |`
      );
    }
  }
}
lines.push('');
writeFileSync(resolve(DESIGN, 'SURROUND.md'), lines.join('\n'));
console.log(lines.slice(4).join('\n'));
if (failures > 0) {
  console.error(`${failures} ground token(s) over C ${SURROUND_MAX_C}`);
  process.exitCode = 1;
}
