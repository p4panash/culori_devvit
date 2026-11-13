/** The ring's painted band as 5° arcs (Lantern's 15-unit band, PLAN §9.7). */
import { oklchToHex } from '../../shared/color/oklab';
import type { Ring } from '../../shared/types';
import { RING_R, SEGMENT_DEG, ringPoint } from '../../shared/wheel';

export type Segment = { d: string; hex: string; mid: number };

/** 72 arcs; opaque ones overlap a hair to hide seams. */
export const ringSegments = (ring: Ring): Segment[] => {
  const out: Segment[] = [];
  for (let hue = 0; hue < 360; hue += SEGMENT_DEG) {
    const mid = hue + SEGMENT_DEG / 2;
    const lap = 0.3;
    const a = ringPoint(hue - lap);
    const b = ringPoint(hue + SEGMENT_DEG + lap);
    // Hue falls clockwise, so rising hue sweeps anticlockwise (flag 0).
    out.push({
      d: `M${a.x.toFixed(2)} ${a.y.toFixed(2)} A${RING_R} ${RING_R} 0 0 0 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`,
      hex: oklchToHex({ l: ring.l, c: ring.c, h: mid }),
      mid,
    });
  }
  return out;
};

