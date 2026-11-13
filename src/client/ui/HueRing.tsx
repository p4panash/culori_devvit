/**
 * The hue ring and the shape inscribed in it (PLAN §2.3), in DOM SVG. The
 * ring is a painted band of 5° segments at the round's L and C; dots ride on
 * it with a ground-coloured rim and a soft glow of their own colour.
 */
import type { ReactNode, Ref } from 'react';
import {
  CENTRE,
  DISC_R,
  DOT_R,
  RING_BAND,
  VIEW,
  fogOpacity,
  pointsAttr,
  ringPoint,
  type Point,
} from '../../shared/wheel';
import type { Segment } from './segments';

export type Fog = { socket: number; half: number } | null;

export const RingBand = ({
  segments,
  fog,
  lit,
}: {
  segments: readonly Segment[];
  fog: Fog;
  /** False hides the band (S2+ before the pick); true lifts any fog. */
  lit: boolean | 'fog';
}) => (
  <g className="ring-segs">
    {segments.map((s) => {
      const op =
        lit === false
          ? 0
          : lit === 'fog' && fog !== null
            ? fogOpacity(s.mid, fog.socket, fog.half)
            : 1;
      return (
        <path
          key={s.mid}
          className="ring-seg"
          d={s.d}
          stroke={s.hex}
          strokeWidth={RING_BAND}
          fill="none"
          data-op={op}
          data-mid={s.mid}
          style={{ opacity: op }}
        />
      );
    })}
  </g>
);

export const Dot = ({
  hue,
  hex,
  glow,
  className,
}: {
  hue: number;
  hex: string;
  glow: string;
  className?: string;
}) => {
  const p = ringPoint(hue);
  return (
    <g className={`dot${className ? ` ${className}` : ''}`}>
      <circle cx={p.x} cy={p.y} r={DOT_R + 3} fill={hex} className="halo" filter={`url(#${glow})`} />
      <circle cx={p.x} cy={p.y} r={DOT_R} fill={hex} className="dot-fill" />
    </g>
  );
};

export const Socket = ({
  hue,
  open,
  gone,
}: {
  hue: number;
  /** S0: the ring shows through it. */
  open: boolean;
  gone: boolean;
}) => {
  const p = ringPoint(hue);
  return (
    <g className={`socket${gone ? ' is-gone' : ''}`}>
      <circle cx={p.x} cy={p.y} r={DOT_R} className={`socket-ring${open ? ' is-open' : ''}`} />
    </g>
  );
};

export const ShapeOverlay = ({
  points,
  closed,
  className,
}: {
  points: readonly Point[];
  closed: boolean;
  className: string;
}) =>
  points.length < 2 ? null : closed ? (
    <polygon className={`shape ${className}`} points={pointsAttr(points)} />
  ) : (
    <polyline className={`shape ${className}`} points={pointsAttr(points)} />
  );

export type Disc =
  | { kind: 'one'; hex: string }
  | { kind: 'split'; answer: string; pick: string };

/** Inside the ring, the picked colour at size; on a miss, Answer | Yours. */
export const PickDisc = ({ disc, labelSize }: { disc: Disc; labelSize: number }) => {
  const r = DISC_R;
  if (disc.kind === 'one') {
    return (
      <g className="pick-disc">
        <circle cx={CENTRE} cy={CENTRE} r={r} fill={disc.hex} />
      </g>
    );
  }
  const label = (x: number, text: string) => (
    <text
      x={x}
      y={CENTRE + labelSize * 0.35}
      className="disc-label"
      textAnchor="middle"
      fontSize={labelSize}
    >
      {text}
    </text>
  );
  return (
    <g className="pick-disc-split">
      <path
        className="disc-half-in"
        d={`M${CENTRE} ${CENTRE - r} A${r} ${r} 0 0 0 ${CENTRE} ${CENTRE + r} Z`}
        fill={disc.answer}
      />
      <path
        d={`M${CENTRE} ${CENTRE - r} A${r} ${r} 0 0 1 ${CENTRE} ${CENTRE + r} Z`}
        fill={disc.pick}
      />
      <line x1={CENTRE} y1={CENTRE - r} x2={CENTRE} y2={CENTRE + r} className="disc-seam" />
      {label(CENTRE - r / 2, 'Answer')}
      {label(CENTRE + r / 2, 'Yours')}
    </g>
  );
};

export const RingSvg = ({
  ref,
  glow,
  label,
  children,
}: {
  ref: Ref<SVGSVGElement>;
  glow: string;
  label: string;
  children: ReactNode;
}) => (
  <svg ref={ref} viewBox={`0 0 ${VIEW} ${VIEW}`} className="ring" role="img" aria-label={label}>
    <defs>
      <filter id={glow} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="4" />
      </filter>
    </defs>
    {children}
  </svg>
);
