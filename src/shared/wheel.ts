/**
 * How the hue wheel is drawn (PLAN §2.3, §9.16). Pure geometry, shared by
 * the client's `HueRing` and `ShapeOverlay`; no DOM.
 *
 * Orientation is fixed forever: yellow (h 110) at 12 o'clock, hue falling
 * clockwise so warm colours run clockwise. Coordinates are in a 200 × 200
 * view box centred on (100, 100).
 */
import { hueDistance, normalizeHue } from './color/oklab';
import { signedOffset } from './engine/rounds/shapes';
import type { HarmonyRound } from './types';

export const TOP_HUE = 110;
export const VIEW = 200;
export const CENTRE = VIEW / 2;

/** Ring radius, band width and dot radius in view-box units (Lantern). */
export const RING_R = 70;
export const RING_BAND = 15;
export const DOT_R = 9;
/** The pick disc inside the ring (PLAN §9.9). */
export const DISC_R = RING_R - RING_BAND / 2 - 16;
/** Ring segments are this many degrees wide. */
export const SEGMENT_DEG = 5;

export type Point = { x: number; y: number };

export const ringPoint = (hue: number, r: number = RING_R): Point => {
  const a = ((TOP_HUE - hue) * Math.PI) / 180;
  return { x: CENTRE + r * Math.sin(a), y: CENTRE - r * Math.cos(a) };
};

/**
 * Vertices in perimeter order. Every inscribed shape is convex, so sorting by
 * hue walks its outline; drawing corners then socket makes a bow-tie when a
 * middle corner of the square is hidden (PLAN §9.4).
 */
export const perimeterOrder = (hues: readonly number[]): number[] =>
  [...hues].sort((a, b) => normalizeHue(a) - normalizeHue(b));

/** `x,y x,y …` for an SVG polygon or polyline. */
export const pointsAttr = (points: readonly Point[]): string =>
  points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

/**
 * Length of the outline through `points`, closed or open. Computed from the
 * points because `getTotalLength` throws on an SVG not yet in the document
 * (PLAN §9.8).
 */
export const outlineLength = (
  points: readonly Point[],
  closed: boolean
): number => {
  let sum = 0;
  const n = points.length;
  const edges = closed ? n : n - 1;
  for (let i = 0; i < edges; i++) {
    const p = points[i];
    const q = points[(i + 1) % n];
    if (p !== undefined && q !== undefined) sum += Math.hypot(q.x - p.x, q.y - p.y);
  }
  return sum;
};

/** Hues along an open path (the fan, §9.52): by offset from the first. */
export const pathOrder = (hues: readonly number[]): number[] => {
  const ref = hues[0] ?? 0;
  return [...hues].sort((a, b) => signedOffset(ref, a) - signedOffset(ref, b));
};

/**
 * The shape's outline. `open` (scaffold S3) leaves out the two edges that
 * touch the socket: only the known corners and the edges between them show.
 * A `path` shape (the fan) is never closed: its outline runs end to end, and
 * open it is just the edge between the two known corners.
 */
export const shapeOutline = (
  corners: readonly number[],
  socket: number,
  open: boolean,
  path = false
): { points: Point[]; closed: boolean } => {
  if (path) {
    const hues = pathOrder(open ? corners : [...corners, socket]);
    return { points: hues.map((h) => ringPoint(h)), closed: false };
  }
  const order = perimeterOrder([...corners, socket]);
  if (!open) return { points: order.map((h) => ringPoint(h)), closed: true };
  const at = order.findIndex((h) => hueDistance(h, socket) < 1e-6);
  // Start just after the socket and walk round to just before it.
  const walk = [...order.slice(at + 1), ...order.slice(0, Math.max(0, at))];
  return { points: walk.map((h) => ringPoint(h)), closed: false };
};

/**
 * S4's swatch row (PLAN §2.3, §9.53): the known corners in the shape's own
 * order, the missing one last. Polygons read round from just after the
 * socket; a path (the fan) reads towards the end that is continued.
 */
export const rowOrder = (
  corners: readonly number[],
  socket: number,
  path = false
): number[] => {
  const isSocket = (h: number): boolean => hueDistance(h, socket) < 1e-6;
  if (path) {
    const order = pathOrder([...corners, socket]);
    return isSocket(order[0] ?? NaN) ? order.reverse() : order;
  }
  const order = perimeterOrder([...corners, socket]);
  const at = order.findIndex(isSocket);
  return [...order.slice(at + 1), ...order.slice(0, Math.max(0, at)), socket];
};

/** The outline drawn through a placed hue (the pick, then the answer). */
export const placedOutline = (
  corners: readonly number[],
  placed: number,
  path = false
): { points: Point[]; closed: boolean } => {
  const hues = path ? pathOrder([...corners, placed]) : perimeterOrder([...corners, placed]);
  return { points: hues.map((h) => ringPoint(h)), closed: !path };
};

// ---------------------------------------------------------------- fog

/** The S1 fog's narrowest half-width (PLAN §2.3: ±50° around the socket). */
export const FOG_MIN_DEG = 50;
export const FOG_MAX_DEG = 170;
/** Slot targets at or above this keep the narrowest fog. */
export const FOG_EASY_TARGET = 0.85;
/** Slot targets at or below this fog the whole chip run. */
export const FOG_HARD_TARGET = 0.75;

/**
 * Half-width of the S1 fog for a round (decided 13 Nov, PLAN §9.16). With a
 * fixed ±50° most chip runs reach lit ring, so far distractors can be ruled
 * out against it. Harder slots fog wider: the easiest S1 rounds keep ±50°,
 * the hardest cover the whole run, (n − 1)·δ + δ/2 either side, so no chip
 * can be eliminated by eye; linear in between. Symmetric about the socket
 * and independent of where the answer sits in the run, so it gives nothing
 * away. Plates are unchanged; only the drawing depends on it.
 */
export const fogHalfWidth = (
  round: Pick<HarmonyRound, 'choices' | 'delta' | 'target'>
): number => {
  const n = round.choices.length;
  const cover = Math.max(FOG_MIN_DEG, (n - 1) * round.delta + round.delta / 2);
  const t = Math.min(
    1,
    Math.max(
      0,
      (FOG_EASY_TARGET - round.target) / (FOG_EASY_TARGET - FOG_HARD_TARGET)
    )
  );
  return Math.min(FOG_MAX_DEG, FOG_MIN_DEG + (cover - FOG_MIN_DEG) * t);
};

/** Opacity of ring at `hue` under a fog of half-width `half` at `socket`. */
export const fogOpacity = (
  hue: number,
  socket: number,
  half: number
): number => {
  const d = hueDistance(hue, socket);
  return d >= half ? 1 : Math.pow(d / half, 1.6);
};

// ---------------------------------------------------------------- tray

/**
 * Harmony chips in ring order (decided 13 Nov, PLAN §9.16), read in the same
 * direction as the arc under the socket: if the ring runs left to right
 * there (top half), the tray does too; under the socket at the bottom it
 * runs right to left, so the tray is reversed. The answer's run position is
 * uniform (PLAN §9.5), so the order shows nothing the colours don't.
 * Returns choice indices, left to right.
 */
export const trayOrder = (
  round: Pick<HarmonyRound, 'choices' | 'socket'>
): number[] => {
  const idx = round.choices.map((_, i) => i);
  const off = (i: number): number =>
    signedOffset(round.socket, round.choices[i]?.h ?? round.socket);
  // Clockwise is falling hue. Does clockwise point rightwards at the socket?
  const here = ringPoint(round.socket);
  const ahead = ringPoint(round.socket - 1);
  const clockwiseRight = ahead.x - here.x >= 0;
  // Left to right: anticlockwise-most first when clockwise runs right.
  return idx.sort((a, b) => (clockwiseRight ? off(b) - off(a) : off(a) - off(b)));
};
