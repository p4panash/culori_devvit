/**
 * Engine types shared by server and client (PLAN §3.1, §4.2).
 *
 * A plate is plain JSON: the server stores it immutably and the client renders
 * it. Every colour carries both the OKLCH the engine reasoned about and the
 * `#RRGGBB` the UI paints, and `hex === oklchToHex({ l, c, h })` always holds.
 */

/** Harmony shapes in calendar order (PLAN §2.4). Only `BUILT_SHAPES` generate. */
export type Shape =
  'bridge' | 'triangle' | 'square' | 'fan' | 'arrow' | 'stair' | 'crossing';

/** S0 lit ring … S4 swatches (PLAN §2.3). */
export type Scaffold = 0 | 1 | 2 | 3 | 4;

/** Monday = 0 … Sunday = 6, in UTC. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type MatchTier = 'easy' | 'medium' | 'hard' | 'hardest';

/** A colour as the engine stores it: OKLCH (rounded to 4 dp) plus its hex. */
export type Swatch = { hex: string; l: number; c: number; h: number };

/** The perceptual wheel a harmony round is drawn on: one L and one C. */
export type Ring = { l: number; c: number };

type RoundBase = {
  /** 1–12. */
  slot: number;
  choices: Swatch[];
  /** Index into `choices`. */
  answer: number;
  /** Slot target success rate, 0–1 (PLAN §2.2). */
  target: number;
  /** Simulated observer success rate, 0–1 (PLAN §2.5). */
  predicted: number;
};

export type MatchRound = RoundBase & {
  kind: 'match';
  tier: MatchTier;
  /** The colour to match; `choices[answer]` has the same hex. */
  goal: Swatch;
  /** Name from the named-colour pool, or null. */
  goalName: string | null;
  /**
   * Index in the crowned-colour pool when the goal came from it (PLAN §9.57).
   * Its name is not stored: the server fills `goalName` from the live crown
   * when it serves the plate, so a name a moderator removes never sticks.
   * Absent for goals from the static pool.
   */
  goalPool?: number;
  /**
   * Who named the goal, for a goal from the crowned-colour pool: the
   * crown's author, filled with `goalName` when the plate is served and
   * shown under "Match this colour" (§9.71).
   */
  goalBy?: string;
  /** ΔE_OK from the goal to the nearest distractor, measured on the hexes. */
  nearest: number;
};

export type HarmonyRound = RoundBase & {
  kind: 'harmony';
  shape: Shape;
  scaffold: Scaffold;
  ring: Ring;
  /** Visible corners, in shape order, without the hidden one. */
  corners: Swatch[];
  /** Hue of the hidden corner; equals `choices[answer].h`. */
  socket: number;
  /** Hue gap δ in degrees between neighbouring chips. */
  delta: number;
  /**
   * Simulated success averaged over every valid answer position at this δ
   * (PLAN §9.5). δ is solved on this, so spacing says nothing about where the
   * answer sits; `predicted` is the round as drawn.
   */
  designed: number;
};

export type Round = MatchRound | HarmonyRound;

export type Plate = {
  generatorVersion: number;
  /** `YYYY-MM-DD`, the UTC date the plate posts. */
  date: string;
  /** Plate № (1 on the epoch date). */
  number: number;
  weekday: Weekday;
  /** 0-based week since the epoch. */
  week: number;
  /** The shape of the day (v4) or of the week (before v4). */
  shape: Shape;
  /**
   * The other shapes mixed into slots 6, 9 and 11, in slot order (PLAN
   * §9.58, generator v4). Absent on earlier plates.
   */
  mix?: Shape[];
  /** Before v4: the shape of the review round, or null in week 1. */
  review?: Shape | null;
  palette: string;
  /**
   * How many crowned colours the generator's goal pool had (PLAN §9.13,
   * §9.57). The pool is append-only, so this plus the date and the palette
   * regenerates the plate. Absent means 0: every plate before M9.
   */
  poolVersion?: number;
  /**
   * The colour theme its match goals came from (PLAN §9.61), Monday to
   * Thursday of a themed week. Absent means the full mixed pool.
   */
  theme?: string;
  /**
   * The simulated player it was built with, when the Sunday lock has refitted
   * it away from `DEFAULT_OBSERVER` (§9.80). Absent: the default. The
   * validator replays with it.
   */
  observer?: { colourRms: number; angleSigma: number[] };
  seed: string;
  attempt: number;
  chipCount: number;
  rounds: Round[];
  /** Hex of the finale's answer: the day's featured colour (PLAN §2.7). */
  featured: string;
};
