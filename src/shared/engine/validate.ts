/**
 * Plate validation (PLAN §3.3). Errors reject the plate and the generator
 * tries the next attempt; warnings are shown on the contact sheet only.
 * Colour vision is measured by `npm run cvd:report`, not enforced (PLAN §9.65).
 */
import {
  FINALE_SLOT,
  GENERATOR_VERSION,
  matchBand,
  ROUND_COUNT,
  SEPARATION,
  ROUND_TOLERANCE,
  TARGET_TOLERANCE,
  VARIETY,
  chipCountFor,
  MIX_SLOTS,
  THEMED_WEEKDAYS,
  slotScaffold,
  slotSpecs,
  DEFAULT_OBSERVER,
} from '../config';
import { ringMaxChroma, isInGamut } from '../color/gamut';
import { getHueZone } from '../color/hsl';
import {
  deltaEOKHex,
  hexToOklab,
  hueDistance,
  oklchToHex,
} from '../color/oklab';
import type { HarmonyRound, MatchRound, Plate, Round, Swatch } from '../types';
import { dayShape, otherShapes, plateSeed } from './calendar';
import { predictRound, withObserver } from './observer';
import { designedRate } from './rounds/harmony';
import { medoidIndex } from './rounds/match';
import { themeById } from '../themes';
import { completions, gapFor, shapeDef, validPositions } from './rounds/shapes';

export type CheckName =
  | 'structure'
  | 'gamut'
  | 'separation'
  | 'band'
  | 'uniqueness'
  | 'collision'
  | 'predicted'
  | 'variety'
  | 'heuristic';

export type Issue = {
  level: 'error' | 'warning';
  check: CheckName;
  /** 1–12, or null for plate-level issues. */
  slot: number | null;
  message: string;
};

export type PlateReport = { ok: boolean; issues: Issue[] };

const EPS = 1e-9;
const fmt = (x: number): string => x.toFixed(3);

const swatchesOf = (r: Round): Swatch[] =>
  r.kind === 'match' ? [r.goal, ...r.choices] : [...r.corners, ...r.choices];

const ringCache = new Map<number, number>();
const cachedRingMax = (l: number): number => {
  const hit = ringCache.get(l);
  if (hit !== undefined) return hit;
  const v = ringMaxChroma(l);
  ringCache.set(l, v);
  return v;
};

const checkGamut = (r: Round, out: Issue[]): void => {
  const err = (message: string): void => {
    out.push({ level: 'error', check: 'gamut', slot: r.slot, message });
  };
  for (const s of swatchesOf(r)) {
    if (!isInGamut(s)) err(`${s.hex} clips in sRGB`);
    if (oklchToHex(s) !== s.hex) err(`${s.hex} does not match its OKLCH`);
  }
  if (r.kind === 'harmony') {
    if (cachedRingMax(r.ring.l) < r.ring.c) {
      err(`ring L ${r.ring.l} C ${r.ring.c} is not in gamut at every hue`);
    }
    for (const s of swatchesOf(r)) {
      if (Math.abs(s.l - r.ring.l) > EPS || Math.abs(s.c - r.ring.c) > EPS) {
        err(`${s.hex} is off the ring`);
      }
    }
  }
};

const checkSeparation = (r: Round, out: Issue[]): void => {
  r.choices.forEach((x, i) => {
    r.choices.forEach((y, j) => {
      if (j <= i) return;
      const d = deltaEOKHex(x.hex, y.hex);
      const involvesAnswer = i === r.answer || j === r.answer;
      const min = involvesAnswer ? SEPARATION.floor : SEPARATION.distractors;
      if (d < min) {
        out.push({
          level: 'error',
          check: 'separation',
          slot: r.slot,
          message: `chips ${x.hex} and ${y.hex} are ΔE ${fmt(d)} apart (< ${min})`,
        });
      }
    });
  });
};

const checkMatch = (r: MatchRound, out: Issue[]): void => {
  const answerHex = r.choices[r.answer]?.hex;
  const same = r.choices.filter((c) => c.hex === r.goal.hex).length;
  if (answerHex !== r.goal.hex || same !== 1) {
    out.push({
      level: 'error',
      check: 'uniqueness',
      slot: r.slot,
      message: 'exactly one chip must equal the goal, at the answer index',
    });
  }
  const nearest = Math.min(
    ...r.choices
      .filter((_, i) => i !== r.answer)
      .map((c) => deltaEOKHex(r.goal.hex, c.hex))
  );
  const [lo, hi] = matchBand(r.tier, r.target);
  if (nearest < lo || nearest > hi) {
    out.push({
      level: 'error',
      check: 'band',
      slot: r.slot,
      message: `nearest distractor ΔE ${fmt(nearest)} outside ${r.tier} band [${lo}, ${hi}]`,
    });
  }
  if (Math.abs(nearest - r.nearest) > 1e-4) {
    out.push({
      level: 'error',
      check: 'structure',
      slot: r.slot,
      message: `stored nearest ΔE ${r.nearest} ≠ measured ${fmt(nearest)}`,
    });
  }
};

/** Run position of the answer among the chips, sorted by hue offset from it. */
const answerRunPosition = (r: HarmonyRound): number => {
  const offsets = r.choices.map((c) => {
    const d = ((c.h - r.socket + 540) % 360) - 180;
    return Math.round(d);
  });
  return offsets.filter((o) => o < 0).length;
};

const checkHarmony = (r: HarmonyRound, out: Issue[]): void => {
  const issue = (
    level: Issue['level'],
    check: CheckName,
    message: string
  ): void => {
    out.push({ level, check, slot: r.slot, message });
  };
  const def = shapeDef(r.shape);
  const known = r.corners.map((c) => c.h);
  const tol = r.delta / 2;

  const gap = gapFor(def);
  if (r.delta < gap.min || r.delta > gap.max) {
    issue('error', 'band', `δ ${r.delta}° outside [${gap.min}°, ${gap.max}°]`);
  }
  if (known.length !== def.offsets.length - 1) {
    issue(
      'error',
      'structure',
      `${r.shape} needs ${def.offsets.length - 1} visible corners`
    );
  }
  const answer = r.choices[r.answer];
  if (answer === undefined || hueDistance(answer.h, r.socket) > 1e-6) {
    issue('error', 'structure', 'answer chip is not at the socket hue');
  }
  const valid = completions(def, known, tol);
  if (!valid.some((h) => hueDistance(h, r.socket) <= tol)) {
    issue('error', 'uniqueness', 'socket does not complete the shape');
  }
  const satisfying = r.choices.filter((c) =>
    valid.some((h) => hueDistance(h, c.h) <= tol)
  ).length;
  if (satisfying !== 1) {
    issue(
      'error',
      'uniqueness',
      `${satisfying} chips complete the shape (need exactly 1)`
    );
  }
  r.choices.forEach((c, i) => {
    if (i === r.answer) return;
    for (const k of known) {
      const d = hueDistance(c.h, k);
      if (d < tol - 1e-6) {
        issue(
          'error',
          'collision',
          `chip ${c.hex} is ${d.toFixed(1)}° from a visible corner (< δ/2)`
        );
      }
    }
  });
  // Spacing between neighbouring chips must be exactly δ (a run of hues).
  const sorted = r.choices
    .map((c) => ((c.h - r.socket + 540) % 360) - 180)
    .sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) {
    const gap = (sorted[i] ?? 0) - (sorted[i - 1] ?? 0);
    if (Math.abs(gap - r.delta) > 0.01) {
      issue(
        'error',
        'structure',
        `chip hues are not a run of δ ${r.delta}° steps`
      );
      break;
    }
  }
  // Heuristic: if only middle run positions were possible, a player who knows
  // that could rule the end chips out.
  const positions = validPositions(
    def,
    known,
    r.socket,
    r.choices.length,
    r.delta
  );
  if (!positions.includes(answerRunPosition(r))) {
    issue('error', 'collision', 'chip run crosses or touches a visible corner');
  }
  const ends = [0, r.choices.length - 1];
  if (!positions.some((p) => ends.includes(p))) {
    issue(
      'warning',
      'heuristic',
      `at δ ${r.delta}° the answer can never be an end chip (position ${answerRunPosition(r)})`
    );
  }
};

const checkPredicted = (r: Round, seed: string, out: Issue[]): void => {
  const p = predictRound(r, seed);
  if (p !== r.predicted) {
    out.push({
      level: 'error',
      check: 'structure',
      slot: r.slot,
      message: `stored prediction ${r.predicted} ≠ recomputed ${p}`,
    });
  }
  const off = (label: string, x: number, tol: number): void => {
    if (Math.abs(x - r.target) <= tol + EPS) return;
    out.push({
      level: 'error',
      check: 'predicted',
      slot: r.slot,
      message: `${label} ${(x * 100).toFixed(1)}% vs target ${(r.target * 100).toFixed(1)}% (±${Math.round(tol * 100)})`,
    });
  };
  if (r.kind === 'match') {
    off('predicted', p, TARGET_TOLERANCE);
    return;
  }
  // Harmony (PLAN §9.5): the design, averaged over answer positions, must hit
  // the target; the round as drawn only has to stay inside the backstop.
  const d = designedRate(r, seed);
  if (d !== r.designed) {
    out.push({
      level: 'error',
      check: 'structure',
      slot: r.slot,
      message: `stored design ${r.designed} ≠ recomputed ${d}`,
    });
  }
  off('designed', d, TARGET_TOLERANCE);
  off('predicted', p, ROUND_TOLERANCE);
};

const checkStructure = (plate: Plate, out: Issue[]): void => {
  const err = (message: string, slot: number | null = null): void => {
    out.push({ level: 'error', check: 'structure', slot, message });
  };
  if (plate.generatorVersion !== GENERATOR_VERSION)
    err('generator version mismatch');
  if (plate.seed !== plateSeed(plate.date, plate.attempt))
    err('seed does not match date and attempt');
  if (plate.chipCount !== chipCountFor(plate.weekday))
    err('chip count does not match the weekday');
  if (plate.rounds.length !== ROUND_COUNT)
    err(`${plate.rounds.length} rounds, need ${ROUND_COUNT}`);
  if (plate.shape !== dayShape(plate.date)) err(`shape ${plate.shape}, the day wants ${dayShape(plate.date)}`);
  const others = otherShapes(plate.shape);
  const mix = plate.mix ?? [];
  if (mix.length !== MIX_SLOTS.length || others.some((s) => !mix.includes(s)) || new Set(mix).size !== mix.length) {
    err(`mixed shapes ${mix.join(', ')}, want each of ${others.join(', ')} once`);
  }
  const specs = slotSpecs(plate.weekday, plate.shape);
  plate.rounds.forEach((r, i) => {
    const spec = specs[i];
    if (spec === undefined || spec.slot !== r.slot) {
      err(`round ${i + 1} has slot ${r.slot}`, r.slot);
      return;
    }
    if (spec.kind !== r.kind || spec.target !== r.target) {
      err(
        `round does not follow the slot spec (${spec.kind}, ${spec.target})`,
        r.slot
      );
    }
    if (spec.kind === 'match' && r.kind === 'match' && spec.tier !== r.tier) {
      err(`tier ${r.tier}, slot wants ${spec.tier}`, r.slot);
    }
    if (spec.kind === 'harmony' && r.kind === 'harmony') {
      const want = spec.role === 'mix' ? mix[MIX_SLOTS.indexOf(spec.slot)] : plate.shape;
      if (r.shape !== want)
        err(`shape ${r.shape}, slot wants ${want ?? 'none'}`, r.slot);
      const scaffold = slotScaffold(spec, r.shape);
      if (scaffold !== r.scaffold)
        err(`scaffold S${r.scaffold}, slot wants S${scaffold}`, r.slot);
    }
    if (r.choices.length !== plate.chipCount)
      err(`${r.choices.length} chips`, r.slot);
    if (r.answer < 0 || r.answer >= r.choices.length)
      err('answer index out of range', r.slot);
  });
  const finale = plate.rounds.find((r) => r.slot === FINALE_SLOT);
  if (finale?.choices[finale.answer]?.hex !== plate.featured) {
    err('featured colour is not the finale answer');
  }
};

const checkPlateLevel = (plate: Plate, out: Issue[]): void => {
  const answers = plate.rounds.flatMap((r) => {
    const a = r.choices[r.answer];
    return a === undefined ? [] : [a.hex];
  });
  if (new Set(answers).size < answers.length) {
    out.push({
      level: 'error',
      check: 'variety',
      slot: null,
      message: 'two rounds share an answer colour',
    });
  }
  // A themed day's match answers share a theme on purpose (§9.61): count
  // the harmony answers only, against a lower bar.
  const theme = plate.theme === undefined ? undefined : themeById(plate.theme);
  const counted = theme === undefined
    ? answers
    : plate.rounds.flatMap((r) => (r.kind === 'harmony' ? [r.choices[r.answer]?.hex ?? ''] : []));
  const need = theme === undefined ? VARIETY.minZones : VARIETY.themedMinZones;
  const zones = new Set(counted.map((h) => getHueZone(h, VARIETY.zones)));
  if (zones.size < need) {
    out.push({
      level: 'error',
      check: 'variety',
      slot: null,
      message: `${theme === undefined ? 'answers' : 'harmony answers'} cover ${zones.size} of ${VARIETY.zones} hue zones (need ${need})`,
    });
  }
  if (plate.theme !== undefined) {
    if (theme === undefined) {
      out.push({ level: 'error', check: 'structure', slot: null, message: `unknown theme ${plate.theme}` });
    } else if (plate.weekday >= THEMED_WEEKDAYS) {
      out.push({ level: 'error', check: 'structure', slot: null, message: 'a theme on a Friday to Sunday plate' });
    } else {
      const allowed = new Set(theme.colours.map((c) => c.hex.toUpperCase()));
      for (const r of plate.rounds) {
        if (r.kind === 'match' && !allowed.has(r.goal.hex.toUpperCase())) {
          out.push({ level: 'error', check: 'structure', slot: r.slot, message: `goal ${r.goal.hex} is not in ${theme.name}` });
        }
      }
    }
  }
  const matches = plate.rounds.filter((r) => r.kind === 'match');
  const medoid = matches.filter(
    (r) => medoidIndex(r.choices.map((c) => hexToOklab(c.hex))) === r.answer
  ).length;
  if (matches.length > 0 && medoid / matches.length > 0.5) {
    out.push({
      level: 'warning',
      check: 'heuristic',
      slot: null,
      message: `the answer is the middle chip in ${medoid} of ${matches.length} match rounds`,
    });
  }
  const finale = plate.rounds.find((r) => r.slot === FINALE_SLOT);
  const r11 = plate.rounds.find((r) => r.slot === FINALE_SLOT - 1);
  if (
    finale?.kind === 'harmony' &&
    r11?.kind === 'harmony' &&
    finale.delta > r11.delta
  ) {
    out.push({
      level: 'error',
      check: 'band',
      slot: FINALE_SLOT,
      message: `finale δ ${finale.delta}° is wider than round 11's ${r11.delta}° (the finale must be tighter)`,
    });
  }
};

export const validateRound = (r: Round, seed: string): Issue[] => {
  const out: Issue[] = [];
  checkGamut(r, out);
  checkSeparation(r, out);
  if (r.kind === 'match') checkMatch(r, out);
  else checkHarmony(r, out);
  checkPredicted(r, seed, out);
  return out;
};

export const validatePlate = (plate: Plate): PlateReport =>
  // Replayed with the simulated player the plate was built with (§9.80).
  withObserver(plate.observer ?? DEFAULT_OBSERVER, () => {
    const issues: Issue[] = [];
    checkStructure(plate, issues);
    for (const r of plate.rounds) issues.push(...validateRound(r, plate.seed));
    checkPlateLevel(plate, issues);
    return { ok: !issues.some((i) => i.level === 'error'), issues };
  });
