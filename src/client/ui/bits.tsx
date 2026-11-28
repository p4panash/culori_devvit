/**
 * Small pieces the start screen, result card, leaderboard and shelf share:
 * the shape glyphs, avatars, and the How to play pictures.
 */
import { useState } from 'react';
import type { Ring, Shape } from '../../shared/types';
import { TOP_HUE } from '../../shared/wheel';
import type { BoardPlayer } from '../../shared/api';
import type { HowArt } from './copy';
import { ringHex } from './ring';

// ---------------------------------------------------------------- glyphs

const G = 20;
const GR = 14;
const pt = (deg: number, r = GR): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [G + r * Math.sin(a), G - r * Math.cos(a)];
};
const poly = (degs: number[]): string =>
  degs.map((d) => pt(d).map((v) => v.toFixed(2)).join(',')).join(' ');

/** Each shape drawn as it sits on the wheel (PLAN §2.3): the trophy glyph. */
export const ShapeGlyph = ({ shape, size = 40 }: { shape: Shape; size?: number }) => {
  const body = (() => {
    switch (shape) {
      case 'bridge':
        return <polyline points={poly([0, 180])} />;
      case 'triangle':
        return <polygon points={poly([0, 120, 240])} />;
      case 'square':
        return <polygon points={poly([45, 135, 225, 315])} />;
      case 'fan':
        return <polyline points={poly([-45, 0, 45])} />;
      case 'arrow':
        return <polygon points={poly([0, 150, 210])} />;
      case 'stair':
        return (
          <>
            {[GR, 8, 2].map((d) => (
              <circle key={d} cx={G} cy={G - d} r={2.6} className="glyph-dot" />
            ))}
          </>
        );
      case 'crossing':
        return (
          <>
            <polyline points={poly([0, 180])} />
            <polyline points={poly([30, 210])} />
          </>
        );
    }
  })();
  return (
    <svg className="glyph" viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <circle cx={G} cy={G} r={GR} className="glyph-ring" />
      <g className="glyph-shape">{body}</g>
    </svg>
  );
};

// ---------------------------------------------------------------- avatars

/** 1, 2 and 3 get a gold, silver and bronze ring (PLAN §9.28). */
export type Medal = 1 | 2 | 3;

/** Share elsewhere: a box with an arrow out of it, like the header icons. */
export const ShareIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
    {['M10 2.5v10', 'M6.5 6 10 2.5 13.5 6', 'M6 9H4v8.5h12V9h-2'].map((d) => (
      <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
    ))}
  </svg>
);

/** Free play (§9.73): an infinity sign, rounds without end. */
export const FreeIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
    <path
      d="M10 10c-1.6-2.4-3-3.4-4.5-3.4a3.4 3.4 0 0 0 0 6.8c1.5 0 2.9-1 4.5-3.4s3-3.4 4.5-3.4a3.4 3.4 0 0 1 0 6.8c-1.5 0-2.9-1-4.5-3.4z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    />
  </svg>
);

/** "Opens": a small chevron after a row's label. */
export const ChevronIcon = () => (
  <svg className="chev" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
    <path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const CrownIcon = ({ className = 'av-crown' }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 16" aria-hidden="true">
    <path d="M2 14 1 3l6 5 5-7 5 7 6-5-1 11z" />
  </svg>
);

/**
 * The Reddit avatar if the web view can load it, else a disc in a ring
 * colour with the initial (PLAN §2.6, §9.12). Whether Reddit's image host
 * loads inside the web view is a play-test item (§9). A medal adds a ring;
 * the crown sits on top of the avatar (the leading colour name).
 */
export const Avatar = ({
  p,
  className = 'lb-av',
  medal = null,
  crown = false,
  initial = true,
}: {
  p: Pick<BoardPlayer, 'name' | 'avatar' | 'disc'>;
  className?: string;
  medal?: Medal | null;
  crown?: boolean;
  /** The letter when there's no picture; off on the result card's 22 px dots. */
  initial?: boolean;
}) => {
  const [broken, setBroken] = useState(false);
  const img = p.avatar !== null && !broken;
  const cls = `${className}${img ? ' has-img' : ''}${medal === null ? '' : ` medal medal-${medal}`}`;
  const face = (
    <span className={cls} style={{ '--c': p.disc }} aria-hidden="true">
      {img ? (
        <img src={p.avatar ?? ''} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : initial ? (
        p.name.charAt(0).toUpperCase()
      ) : null}
    </span>
  );
  if (!crown) return face;
  return (
    <span className="av-crowned" aria-hidden="true">
      {face}
      <CrownIcon />
    </span>
  );
};

// ---------------------------------------------------------------- how to play

export const HowArtPic = ({ kind, ring }: { kind: HowArt; ring: Ring }) => {
  if (kind === 'match') {
    return (
      <span className="tip-art art-match" aria-hidden="true">
        <span className="am-goal" style={{ '--c': ringHex(ring, 160) }} />
        <span className="am-chips">
          {[140, 160, 185].map((h) => (
            <span key={h} style={{ '--c': ringHex(ring, h) }} />
          ))}
        </span>
      </span>
    );
  }
  if (kind === 'pips') {
    return (
      <span className="tip-art art-pips" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} style={{ '--c': ringHex(ring, TOP_HUE - i * 30) }} />
        ))}
      </span>
    );
  }
  const arcs = [];
  for (let k = 0; k < 360; k += 10) {
    const [x1, y1] = pt(k, 15);
    const [x2, y2] = pt(k + 10.5, 15);
    arcs.push(
      <path
        key={k}
        d={`M${x1} ${y1} A15 15 0 0 1 ${x2} ${y2}`}
        stroke={ringHex(ring, TOP_HUE - k - 5)}
        strokeWidth={4}
        fill="none"
      />
    );
  }
  const corners = [0, 120, 240].map((d) => pt(d, 15));
  return (
    <svg className="tip-art" viewBox="0 0 40 40" aria-hidden="true">
      {arcs}
      <polygon
        points={corners.map((c) => c.join(',')).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
      />
      {corners.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={3.2}
          fill={i === 0 ? 'var(--ground)' : ringHex(ring, TOP_HUE - i * 120)}
          stroke="currentColor"
          strokeWidth={1}
          strokeDasharray={i === 0 ? '1.5 1' : undefined}
        />
      ))}
    </svg>
  );
};
