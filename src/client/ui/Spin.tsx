/**
 * The naming spin (PLAN §9.44, §9.47): the colours you got right today sit
 * on the hue ring at their own hues, as in a harmony round's reveal. A
 * marker runs two turns round the band and stops on one; the centre fills
 * with it. The server picks the colour (seeded per player and plate), so
 * the spin only shows where it landed. An SVG with a square viewBox, so it
 * stays a circle in every frame. Reduced motion: the marker jumps.
 */
import { useEffect, useMemo, useState } from 'react';
import { hexToOklch } from '../../shared/color/oklab';
import { CENTRE, DISC_R, DOT_R, ringPoint } from '../../shared/wheel';
import { CrownIcon } from './bits';
import { Dot, PickDisc, RingBand, RingSvg } from './HueRing';
import { reducedMotion } from './motion';
import { ringSegments } from './segments';

/** The spin's travel, short (§9.42). */
const SPIN_MS = 1400;
/** Whole turns the marker makes before it settles. */
const TURNS = 2;
/** The ring the colours sit on: mid lightness and chroma, like a round's. */
const SPIN_RING = { l: 0.74, c: 0.12 };
const GLOW = 'spin-glow';

const hueOf = (hex: string): number => hexToOklch(hex).h;

export const Spin = ({
  stops,
  colour,
  current,
  busy,
  onName,
}: {
  /** The colours you got right, in round order. */
  stops: readonly string[];
  /** Where the spin lands. */
  colour: string;
  /**
   * What the colour is called now, shown under the wheel once it lands: its
   * crown (with the upvotes to beat), or its name before any crown (§9.49).
   */
  current: { name: string; line: string | null; crowned: boolean } | null;
  busy: boolean;
  onName: (event: MouseEvent) => void;
}) => {
  const segments = useMemo(() => ringSegments(SPIN_RING), []);
  // Reduced motion: it has landed from the first frame.
  const [still] = useState(reducedMotion);
  const [marker, setMarker] = useState<number | null>(still ? hueOf(colour) : null);
  const [landed, setLanded] = useState(still);

  useEffect(() => {
    if (still) return;
    const to = hueOf(colour);
    const from = to + TURNS * 360 + 120;
    const t0 = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / SPIN_MS);
      setMarker(from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
      else setLanded(true);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [colour, still]);

  const at = marker === null ? null : ringPoint(marker);
  return (
    <div className="spin">
      <p className="spin-lede">
        {landed ? 'Your colour. Best name wins a crown.' : 'Spinning your colours…'}
      </p>
      <div className="spin-box">
        <RingSvg ref={null} glow={GLOW} label="The colours you got right today">
          <RingBand segments={segments} fog={null} lit />
          <g className="dots">
            {stops.map((hex) => (
              <Dot
                key={hex}
                hue={hueOf(hex)}
                hex={hex}
                glow={GLOW}
                {...(landed && hex === colour ? { className: 'is-placed' } : {})}
              />
            ))}
          </g>
          {at === null ? null : <circle className="spin-marker" cx={at.x} cy={at.y} r={DOT_R + 5} />}
          {landed ? (
            <PickDisc disc={{ kind: 'one', hex: colour }} labelSize={14} />
          ) : (
            <circle className="spin-hub" cx={CENTRE} cy={CENTRE} r={DISC_R} />
          )}
        </RingSvg>
      </div>
      {current !== null ? (
        <p className="spin-crown" data-on={landed ? '1' : '0'}>
          <span className="spin-crown-name">
            <span className="spin-now">Now:</span>
            {current.crowned ? <CrownIcon className="act-crown" /> : null}
            <span className="spin-cut">{current.name}</span>
          </span>
          {current.line === null ? null : <span className="spin-crown-by">{current.line}</span>}
        </p>
      ) : null}
      <button
        className="act act-primary spin-go"
        type="button"
        disabled={!landed || busy}
        onClick={(e) => onName(e.nativeEvent)}
      >
        Name {colour.toUpperCase()}
      </button>
    </div>
  );
};
