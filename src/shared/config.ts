/**
 * Slot targets, dials, palettes and the shape calendar (PLAN §2.2, §2.4, §2.5,
 * §2.6). Changing anything that alters generated plates means bumping
 * `GENERATOR_VERSION`; stored plates are immutable, so old days never change.
 */
import type { MatchTier, Scaffold, Shape, Weekday } from './types';

/** The only place the name appears in code (PLAN §6.1). */
export const GAME_NAME = 'Culori';

/**
 * Part of the seed:`plate:v{GENERATOR_VERSION}:{date}:{attempt}` (PLAN §3.3).
 * 3: sixteen rounds (PLAN §9.45).
 * 4: a shape of the day with the other shapes mixed in, not one a week (§9.58).
 */
export const GENERATOR_VERSION = 4;

/** Date of Plate № 1, a Monday (PLAN §2.4, first public week). */
export const EPOCH = '2026-11-23';

/**
 * Rounds in a plate the generator makes now (16 since v3, PLAN §9.45).
 * Plates stored before v3 have 12, so play, scoring and the server read
 * `plate.rounds.length`; this constant is the generator's and the default.
 */
export const ROUND_COUNT = 16;

/**
 * A new plate posts at this hour UTC (PLAN §2.1). Between midnight and this
 * hour the current plate is still yesterday's.
 */
export const ROLLOVER_HOUR_UTC = 9;


/** Regenerate with `attempt + 1` up to this many times (PLAN §3.3). */
export const MAX_ATTEMPTS = 50;

/** The last round counts double and supplies the featured colour. */
export const FINALE_SLOT = ROUND_COUNT;

// ---------------------------------------------------------------- calendar

/** Every harmony shape the game knows (PLAN §2.4). */
export const ALL_SHAPES: readonly Shape[] = [
  'bridge',
  'triangle',
  'square',
  'fan',
  'arrow',
  'stair',
  'crossing',
];

/** Shapes with a generator. Arrow, Stair and Crossing come after judging. */
export const BUILT_SHAPES: readonly Shape[] = ['bridge', 'triangle', 'square', 'fan'];

/**
 * The shape of the day (PLAN §9.58, decided 18 Nov: shapes are mixed, not one
 * a week). Days take these in turn from the epoch, so Plate № 1 is Bridge.
 * Seven days over four shapes means each weekday meets every shape within
 * four weeks. A new shape joins by being appended, which only moves the
 * plates generated after it.
 */
export const SHAPE_ROTATION: readonly Shape[] = BUILT_SHAPES;

// ---------------------------------------------------------------- palettes

/** An OKLCH hue arc, `from` to `to` going up (it may wrap past 360). */
export type HueArc = { from: number; to: number };

export type Palette = {
  id: string;
  /** Shown on the vote post. */
  name: string;
  /** Ring lightness and chroma for every harmony colour (PLAN §2.3). */
  ringL: number;
  ringC: number;
  /**
   * Hue arc the match goals lean towards: `REGION_SHARE` of goal draws come
   * from it while the plate's variety rule still holds (PLAN §9.57). None
   * means no lean, and no extra rng draw, so dawn's plates are unchanged.
   */
  region?: HueArc;
  /**
   * Paper tone: the tint of the ground, as an OKLCH hue and chroma laid on
   * Lantern's own ground lightness. C 0 is Lantern's neutral ground. Kept at
   * C ≤ 0.015 so it never acts as a coloured surround (PLAN §5.2).
   */
  paper: { h: number; c: number };
};

/** Share of match-goal draws taken from a palette's region. */
export const REGION_SHARE = 0.4;

/**
 * Every palette the vote can offer, in rotation order (PLAN §9.57). A
 * palette's values never change once it has been offered: plates store only
 * its id, so a changed palette would no longer regenerate them. A new look
 * gets a new id. C 0.12 at L 0.72 fits every hue with 0.0024 of headroom
 * (PLAN §9.1); the most any ring can have is 0.126 at L 0.74, and Fan week
 * fails below about C 0.12 (§9.57), which the dry-run catches per week.
 * Values are provisional until the owner has played them (test weeks).
 */
export const PALETTES: Readonly<Record<string, Palette>> = {
  dawn: { id: 'dawn', name: 'Dawn', ringL: 0.72, ringC: 0.12, paper: { h: 0, c: 0 } },
  noon: {
    id: 'noon',
    name: 'Noon',
    ringL: 0.76,
    ringC: 0.12,
    region: { from: 70, to: 115 },
    paper: { h: 85, c: 0.012 },
  },
  tide: {
    id: 'tide',
    name: 'Tide',
    ringL: 0.74,
    ringC: 0.12,
    region: { from: 195, to: 260 },
    paper: { h: 230, c: 0.012 },
  },
  moss: {
    id: 'moss',
    name: 'Moss',
    ringL: 0.74,
    ringC: 0.12,
    region: { from: 120, to: 170 },
    paper: { h: 145, c: 0.01 },
  },
  ember: {
    id: 'ember',
    name: 'Ember',
    ringL: 0.68,
    ringC: 0.115,
    region: { from: 15, to: 60 },
    paper: { h: 30, c: 0.012 },
  },
  dusk: {
    id: 'dusk',
    name: 'Dusk',
    ringL: 0.64,
    ringC: 0.105,
    region: { from: 285, to: 335 },
    paper: { h: 305, c: 0.012 },
  },
};

/** Rotation order for the vote's candidates (PLAN §9.57). */
export const PALETTE_ORDER: readonly string[] = ['dawn', 'noon', 'tide', 'moss', 'ember', 'dusk'];

export const DEFAULT_PALETTE = 'dawn';

/** Candidates offered on each vote post (PLAN §9.57). */
export const VOTE_CANDIDATES = 3;

// ---------------------------------------------------------------- dials

/**
 * Nearest-distractor ΔE_OK band per match tier (PLAN §2.5 dial 0.18 → 0.035).
 * The generator solves for the ΔE inside the band that best hits the slot's
 * target success; the band says what each tier is allowed to look like.
 */
export const MATCH_BANDS: Readonly<
  Record<MatchTier, readonly [number, number]>
> = {
  easy: [0.08, 0.18],
  medium: [0.05, 0.1],
  hard: [0.04, 0.07],
  hardest: [0.03, 0.05],
};

/**
 * Weekday ramp on match targets (PLAN §9.36): Monday as the slot table, then
 * `stepPerDay` lower each day to Sunday, never below `floor`. `floor` is about
 * what the hardest band's low end (ΔE 0.03) reaches with four chips against
 * the simulated player, so the solver can still hit every ramped target.
 */
export const MATCH_RAMP = { stepPerDay: 0.02, floor: 0.66 };

/** The Monday target of each tier: a slot below it has been ramped. */
export const MATCH_BASE_TARGET: Readonly<Record<MatchTier, number>> = {
  easy: 0.95,
  medium: 0.88,
  hard: 0.775,
  hardest: 0.675,
};

/** A match slot's target on `weekday` (0 Monday … 6 Sunday). */
export const rampedTarget = (target: number, weekday: Weekday): number =>
  Math.max(
    Math.min(target, MATCH_RAMP.floor),
    Math.round((target - MATCH_RAMP.stepPerDay * weekday) * 1000) / 1000
  );

/**
 * The ΔE band a match round may use. A ramped slot keeps its tier's upper end
 * but may go down to the hardest band's low end, so a Sunday easy round can be
 * harder than a Monday one (PLAN §9.36).
 */
export const matchBand = (
  tier: MatchTier,
  target: number
): readonly [number, number] => {
  const band = MATCH_BANDS[tier];
  return target < MATCH_BASE_TARGET[tier]
    ? [MATCH_BANDS.hardest[0], band[1]]
    : band;
};

/**
 * Further distractors sit at these multiples of the nearest one's ΔE, drawn
 * uniformly in each range: the 2nd and 3rd distractor.
 */
export const MATCH_SPREAD: readonly (readonly [number, number])[] = [
  [1.25, 1.6],
  [1.6, 2.2],
];

/**
 * Same-family distractors (PLAN §9.36). Each distractor's direction from the
 * goal is drawn in the goal's own frame: lightness (L), chroma (radial, at the
 * goal's hue) and hue (tangential). `hueWeight` scales the tangential part of
 * the draw, and `maxHueDeg` is the largest hue offset any distractor may show
 * (checked on the final hexes), so easy tiers can wander a little and the
 * hardest stays in the goal's hue.
 */
export type MatchCone = {
  chromaWeight: number;
  hueWeight: number;
  maxHueDeg: number;
};

export const MATCH_CONES: Readonly<Record<MatchTier, MatchCone>> = {
  easy: { chromaWeight: 1, hueWeight: 0.5, maxHueDeg: 40 },
  medium: { chromaWeight: 1, hueWeight: 0.3, maxHueDeg: 25 },
  hard: { chromaWeight: 1, hueWeight: 0.15, maxHueDeg: 12 },
  hardest: { chromaWeight: 1, hueWeight: 0.04, maxHueDeg: 5 },
};

/**
 * Cones narrow through the week (PLAN §9.36, decided 16 Nov: "Mondays can be
 * easy, then tighten gradually"): the hue weight and the hue limit shrink by
 * `MATCH_CONE_TIGHTEN` a day, so Sunday allows about half of Monday's.
 */
export const MATCH_CONE_TIGHTEN = 0.08;

export const coneFor = (tier: MatchTier, weekday: Weekday): MatchCone => {
  const base = MATCH_CONES[tier];
  const k = 1 - MATCH_CONE_TIGHTEN * weekday;
  return {
    chromaWeight: base.chromaWeight,
    hueWeight: base.hueWeight * k,
    maxHueDeg: base.maxHueDeg * k,
  };
};

/**
 * Goals under `chroma` are greys and near-greys: distractors move in lightness
 * and along the goal's own faint tint only (`chromaWeight`), never in a new
 * hue. Every distractor stays under `maxChroma`, and where both are tinted
 * (above `tinted`) within `maxHueDeg` of the goal's tint.
 */
export const GREY_GOAL = {
  chroma: 0.03,
  chromaWeight: 0.35,
  maxChroma: 0.05,
  tinted: 0.012,
  maxHueDeg: 30,
};

/** Hue gap δ between neighbouring harmony chips, degrees (PLAN §2.3). */
export const HUE_GAP: { min: number; max: number } = { min: 20, max: 60 };

/** Choice separation (PLAN §3.3): every pair ≥ floor, distractor pairs ≥ min. */
export const SEPARATION = { floor: 0.03, distractors: 0.04 };

/** Monday uses three chips, other days four (PLAN §2.3). */
export const chipCountFor = (weekday: Weekday): number =>
  weekday === 0 ? 3 : 4;

/** Scaffold of rounds 6 and 11 is driven by this; Mon S0 … Sat–Sun S3. */
export const DAY_SCAFFOLD: readonly Scaffold[] = [0, 1, 1, 2, 2, 3, 3];

/** Finale scaffold: as the day, except S4 on Sunday (PLAN §2.3 table). */
export const FINALE_SCAFFOLD: readonly Scaffold[] = [0, 1, 1, 2, 2, 3, 4];

/**
 * Shapes whose week runs one scaffold level lower from S2 up (PLAN §9.4).
 * With four chips the square's run must fit in the 180° between the socket's
 * neighbours, so δ stops at 36° and the answer sits mid-run; the simulated
 * player then can't reach the S2+ targets. Its Thu–Fri play at S1, Sat–Sun at
 * S2 and the Sunday boss at S3. The fan's chips stop at 30° for the same
 * reason (§9.52). Review rounds (always S1) are unaffected.
 */
export const SCAFFOLD_RELIEF: readonly Shape[] = ['square', 'fan'];

/** A week-shape scaffold after `SCAFFOLD_RELIEF`: S0 and S1 never move. */
export const weekScaffold = (shape: Shape, level: Scaffold): Scaffold => {
  if (!SCAFFOLD_RELIEF.includes(shape)) return level;
  return level === 4 ? 3 : level === 3 ? 2 : level === 2 ? 1 : level;
};

/** Finale target success, Mon 85% → Sun 55% (PLAN §2.2). */
export const FINALE_TARGET: readonly number[] = [
  0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55,
];

/**
 * The day's-level harmony rounds before the finale (slots 14 and 15) sit 10
 * points above it, capped at round 5's 92%, so the finale is always the
 * hardest harmony round of the day (PLAN §9.2).
 */
export const dayTarget = (weekday: Weekday): number =>
  Math.min(0.92, (FINALE_TARGET[weekday] ?? 0.55) + 0.1);

/**
 * What a slot asks for once the day is known. A harmony slot is either the
 * day's shape (`day`) or one of the other shapes mixed in (`mix`). A mix
 * slot's `scaffold` is the level before `weekScaffold`: the generator and
 * the validator apply it for whichever shape the slot gets.
 */
export type SlotSpec =
  | { kind: 'match'; slot: number; tier: MatchTier; target: number }
  | {
      kind: 'harmony';
      slot: number;
      role: 'day' | 'mix';
      scaffold: Scaffold;
      target: number;
    };

/** Slots that mix in the other shapes, in order (PLAN §9.58). */
export const MIX_SLOTS: readonly number[] = [6, 9, 11];

/**
 * The 16-round arc for one day whose shape is `shape` (PLAN §2.2, §9.45,
 * §9.58): nine match rounds and seven harmony rounds, easy to hard. The
 * day's shape is taught at S0 early (slot 5), the other built shapes come
 * once each in the middle (6, 9, 11), and the day's shape closes the run
 * twice at the day's level before the finale.
 */
export const slotSpecs = (weekday: Weekday, shape: Shape): SlotSpec[] => {
  const dayLevel: Scaffold = DAY_SCAFFOLD[weekday] ?? 0;
  const day = weekScaffold(shape, dayLevel);
  const finale = weekScaffold(shape, FINALE_SCAFFOLD[weekday] ?? 0);
  const below: Scaffold = dayLevel === 0 ? 0 : dayLevel === 1 ? 0 : dayLevel === 2 ? 1 : 2;
  const match = (slot: number, tier: MatchTier, target: number): SlotSpec => ({
    kind: 'match',
    slot,
    tier,
    target: rampedTarget(target, weekday),
  });
  const harmony = (
    slot: number,
    role: 'day' | 'mix',
    scaffold: Scaffold,
    target: number
  ): SlotSpec => ({ kind: 'harmony', slot, role, scaffold, target });
  return [
    match(1, 'easy', 0.95),
    match(2, 'easy', 0.95),
    match(3, 'medium', 0.88),
    match(4, 'medium', 0.88),
    harmony(5, 'day', 0, 0.92),
    harmony(6, 'mix', below, 0.85),
    match(7, 'medium', 0.85),
    match(8, 'hard', 0.775),
    harmony(9, 'mix', below, 0.82),
    match(10, 'hard', 0.775),
    harmony(11, 'mix', 1, 0.8),
    match(12, 'hard', 0.75),
    match(13, 'hardest', 0.675),
    harmony(14, 'day', day, dayTarget(weekday)),
    harmony(15, 'day', day, dayTarget(weekday)),
    harmony(FINALE_SLOT, 'day', finale, FINALE_TARGET[weekday] ?? 0.55),
  ];
};

/** A slot's scaffold once its shape is known. */
export const slotScaffold = (spec: Extract<SlotSpec, { kind: 'harmony' }>, shape: Shape): Scaffold =>
  spec.role === 'mix' ? weekScaffold(shape, spec.scaffold) : spec.scaffold;

// ---------------------------------------------------------------- observer

/**
 * The simulated player (PLAN §2.5). `colourRms` is the RMS length of the 3-D
 * OKLab noise vector, so each axis gets colourRms / √3 ≈ 0.0144. Angle noise
 * is the socket-position error per scaffold level, in degrees.
 */
export const OBSERVER = {
  colourRms: 0.025,
  angleSigma: [0, 8, 15, 22, 30] satisfies readonly number[],
  /** Trials for the stored prediction and the validator. */
  trials: 2000,
  /** Trials per step while the generator searches a dial. */
  tuneTrials: 600,
};

/**
 * Predicted success must be within this of the slot target (PLAN §2.5). For
 * harmony rounds it applies to the designed success, averaged over answer
 * positions (PLAN §9.5).
 */
export const TARGET_TOLERANCE = 0.07;

/**
 * Backstop for a harmony round as drawn: its own predicted success must be
 * within this of the target, which rejects only the extreme position draws
 * (PLAN §9.5).
 */
export const ROUND_TOLERANCE = 0.15;

/** Answers must cover at least `minZones` of `zones` HSL hue zones (PLAN §3.3). */
export const VARIETY = { zones: 6, minZones: 5 };

// ---------------------------------------------------------------- scoring

/** PLAN §2.6. Multiplier is kept in integer tenths so ×1.1 is exact. */
export const SCORING = {
  base: 100,
  quickBonus: 50,
  /** Full bonus at or under this. */
  quickFullMs: 5000,
  /** Bonus reaches zero here, linearly from `quickFullMs`. */
  quickZeroMs: 15000,
  /** Rounds faster than this get no bonus (PLAN §2.6, cheating). */
  minBonusMs: 400,
  multiplierStartTenths: 10,
  multiplierStepTenths: 1,
  multiplierMaxTenths: 20,
  finaleFactor: 2,
  /**
   * Added once, unmultiplied, when the Sunday boss (Sunday's finale) is
   * answered right (PLAN §9.59: replaces the trophy). A perfect finale is
   * worth 600, so this is most of another.
   */
  bossBonus: 500,
};

/** Sunday: the boss day (PLAN §2.2, §9.59). */
export const BOSS_WEEKDAY = 6;
