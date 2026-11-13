import type { ShapeDef } from './shapes';

/**
 * Tetradic harmony: a square in the ring (PLAN §2.3). Any corner may be
 * hidden; the chip run must stay inside the 180° arc between the socket's two
 * neighbouring corners, which caps δ at 36° with four chips (PLAN §9.4).
 */
export const SQUARE: ShapeDef = { shape: 'square', offsets: [0, 90, 180, 270] };
