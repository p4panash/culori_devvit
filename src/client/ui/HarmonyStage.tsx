/**
 * A harmony round (PLAN §2.3): the shape on the hue ring with one empty
 * socket. The picked chip flies to its true place on the ring and the shape
 * is drawn through it: even when right, lopsided when wrong, and then the
 * right chip glides in and the shape trues up. A disc of the picked colour
 * fills the ring; on a miss it splits into Answer and Yours (PLAN §9.9).
 *
 * Scaffolds: S0 lit ring (the answer shows through the socket), S1 fogged
 * round the socket (wider on harder slots, §9.16), S2 dots only, S3 open
 * shape with no socket. S4, the Sunday boss (§9.53): no wheel at all, just
 * the shape's glyph over its known colours in a row and an empty slot; the
 * pick flies into the slot, then the wheel assembles and reveals as usual.
 */
import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { nearestName } from '../../shared/color/describe';
import { normalizeHue } from '../../shared/color/oklab';
import { shapeDef } from '../../shared/engine/rounds/shapes';
import type { HarmonyRound } from '../../shared/types';
import {
  DOT_R,
  RING_R,
  TOP_HUE,
  VIEW,
  fogHalfWidth,
  outlineLength,
  placedOutline,
  ringPoint,
  rowOrder,
  shapeOutline,
  trayOrder,
} from '../../shared/wheel';
import { ShapeGlyph } from './bits';
import { CAPTIONS, SHAPE_NAME, STAGE_LABEL } from './copy';
import {
  Dot,
  PickDisc,
  RingBand,
  RingSvg,
  ShapeOverlay,
  Socket,
  type Disc,
} from './HueRing';
import { ringSegments } from './segments';
import type { StageProps } from './MatchStage';
import {
  TIMING,
  boxIn,
  enterChips,
  fadeIn,
  floatGain,
  fly,
  reducedMotion,
  scoreBox,
  type Box,
} from './motion';
import { Tray } from './Tray';
import { useRound } from './useRound';

/** Disc labels never render under 14 px (PLAN §5.2, §9.9). */
const MIN_LABEL_PX = 14;
const LABEL_UNITS = 11.5;

type Placed = { hue: number; hex: string; ghost: boolean };

export const HarmonyStage = ({ round, actions, fx }: StageProps<HarmonyRound>) => {
  const glow = `glow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const svgRef = useRef<SVGSVGElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const chipRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const slotRef = useRef<HTMLSpanElement>(null);

  const segments = useMemo(() => ringSegments(round.ring), [round.ring]);
  const order = useMemo(() => trayOrder(round), [round]);
  const answerHex = round.choices[round.answer]?.hex ?? '#000000';
  const name = useMemo(() => nearestName(answerHex), [answerHex]);
  const cornerHues = useMemo(() => round.corners.map((c) => c.h), [round.corners]);
  const s = round.scaffold;
  const rule = CAPTIONS[round.shape];
  const fog = s === 1 ? { socket: round.socket, half: fogHalfWidth(round) } : null;

  const [picked, setPicked] = useState<number | null>(null);
  const [verdict, setVerdict] = useState<'right' | 'wrong' | null>(null);
  const [answerShown, setAnswerShown] = useState<number | null>(null);
  /** The hue drawn in place of the socket, once something is placed. */
  const [through, setThrough] = useState<number | null>(null);
  const [lopsided, setLopsided] = useState(false);
  const [trued, setTrued] = useState(false);
  const [right, setRight] = useState(false);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [disc, setDisc] = useState<Disc | null>(null);
  const [labelSize, setLabelSize] = useState(LABEL_UNITS);
  // The fan is an open path, not a polygon (§9.52).
  const path = shapeDef(round.shape).path === true;
  /** S4: the swatch row until the pick lands, then the wheel. */
  const row = s === 4;
  const [assembled, setAssembled] = useState(false);
  const rowHues = useMemo(
    () => (row ? rowOrder(cornerHues, round.socket, path) : []),
    [row, cornerHues, round.socket, path]
  );

  const outline = useMemo(
    () =>
      through === null
        ? // The whole shape, with the empty corner, at every level (§9.69).
          shapeOutline(cornerHues, round.socket, false, path)
        : placedOutline(cornerHues, through, path),
    [cornerHues, round.socket, through, path]
  );

  const onEnter = useCallback(() => {
    const svg = svgRef.current;
    if (svg === null) return;
    if (reducedMotion()) {
      fadeIn(svg, 0, TIMING.enterReduced);
    } else {
      // The ring sweeps clockwise from 12 o'clock; hue falls clockwise.
      for (const seg of svg.querySelectorAll<SVGPathElement>('.ring-seg')) {
        const op = Number(seg.dataset.op ?? '1');
        if (op === 0) continue;
        const mid = Number(seg.dataset.mid ?? '0');
        const turn = normalizeHue(TOP_HUE - mid) / 360;
        seg.animate([{ opacity: 0 }, { opacity: op }], {
          duration: 180,
          delay: turn * 240,
          easing: 'ease-out',
          fill: 'backwards',
        });
      }
      // The shape draws itself. Perimeter from the points (PLAN §9.8).
      const shape = svg.querySelector('.shape');
      if (shape !== null) {
        const len = outlineLength(outline.points, outline.closed);
        shape.animate(
          [
            { strokeDasharray: `${len}`, strokeDashoffset: `${len}` },
            { strokeDasharray: `${len}`, strokeDashoffset: '0' },
          ],
          { duration: 280, delay: 140, easing: 'ease-in-out', fill: 'backwards' }
        );
      }
      svg.querySelectorAll('.dots > g').forEach((d, i) =>
        d.animate(
          [{ scale: 0 }, { scale: 1.25, offset: 0.7 }, { scale: 1 }],
          { duration: 200, delay: 160 + i * 20, easing: 'ease-out', fill: 'backwards' }
        )
      );
    }
    if (labelRef.current !== null) fadeIn(labelRef.current, 120, 300);
    enterChips(chipRefs.current.filter((c) => c !== null));
    // Only the first outline is drawn on; later ones just change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const r = useRound(actions, onEnter);

  /** A dot-sized box on the ring at `hue`, in the effects layer. */
  const dotBox = (layer: HTMLElement, hue: number): Box | null => {
    const svg = svgRef.current;
    if (svg === null) return null;
    const box = boxIn(layer, svg);
    const k = box.w / VIEW;
    const p = ringPoint(hue);
    const rad = DOT_R * k;
    return { x: box.x + p.x * k - rad, y: box.y + p.y * k - rad, w: rad * 2, h: rad * 2 };
  };

  const onPick = async (choice: number, el: HTMLButtonElement) => {
    const t0 = performance.now();
    const out = actions.pick(choice);
    if (out === null) return;
    const pick = round.choices[choice];
    if (pick === undefined) return;
    r.setLive(false);
    r.picked();
    setPicked(choice);
    setVerdict(out.result.correct ? 'right' : 'wrong');
    if (!(await r.pause(TIMING.pick))) return;

    const layer = fx.current;
    const svg = svgRef.current;
    if (svg !== null) {
      const px = svg.getBoundingClientRect().width;
      if (px > 0) setLabelSize(Math.max(LABEL_UNITS, (MIN_LABEL_PX * VIEW) / px));
    }
    if (layer !== null) {
      const from = boxIn(layer, el);
      if (out.result.correct && out.result.points > 0) floatGain(layer, from, scoreBox(layer), out.result.points);
      const slot = row ? slotRef.current : null;
      const to = slot !== null ? boxIn(layer, slot) : dotBox(layer, pick.h);
      if (to !== null) await fly(layer, from, to, pick.hex, slot !== null ? '10px' : '50%');
    }
    if (!(await r.pause(0))) return;
    if (row) {
      // The wheel assembles: track, corners and the open shape, then the pick.
      setAssembled(true);
      if (!(await r.pause(reducedMotion() ? 150 : TIMING.assemble))) return;
    }

    // The pick lands: the shape is drawn through it and the ring lights.
    setPlaced([{ hue: pick.h, hex: pick.hex, ghost: false }]);
    setThrough(pick.h);
    setDisc({ kind: 'one', hex: pick.hex });
    actions.reveal();

    if (out.result.correct) {
      setRight(true);
      if (!(await r.restUntil(t0, TIMING.harmony.right))) return;
      r.end();
      return;
    }

    setLopsided(true);
    if (!(await r.pause(reducedMotion() ? 250 : TIMING.lopsided))) return;
    // The right chip glides in and the shape trues up.
    setAnswerShown(round.answer);
    const answerChip = chipRefs.current[round.answer];
    if (layer !== null && answerChip) {
      const to = dotBox(layer, round.socket);
      if (to !== null) await fly(layer, boxIn(layer, answerChip), to, answerHex, '50%');
    }
    if (!(await r.pause(0))) return;
    setPlaced([
      { hue: pick.h, hex: pick.hex, ghost: true },
      { hue: round.socket, hex: answerHex, ghost: false },
    ]);
    setThrough(round.socket);
    setLopsided(false);
    setTrued(true);
    setDisc({ kind: 'split', answer: answerHex, pick: pick.hex });
    if (!(await r.firstMiss(round.shape, out.reply))) return;
    if (!(await r.restUntil(t0, TIMING.harmony.wrong))) return;
    r.end();
  };

  const landed = through !== null;
  // Before the pick: S0 lit, S1 fogged, S2+ no band. After: lit everywhere.
  const lit: boolean | 'fog' = landed ? true : s === 0 ? true : s === 1 ? 'fog' : false;
  const shapeClass = [
    lopsided ? 'is-lopsided' : '',
    trued ? 'is-trued' : '',
    right ? 'is-right' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <main className="body">
      <section className="stage stage-harmony">
        <div className={`ring-box${row && !assembled ? ' is-away' : ''}`}>
          <RingSvg ref={svgRef} glow={glow} label={`${STAGE_LABEL[round.shape]} on the hue ring`}>
            {s >= 2 ? (
              <circle className="ring-track" cx={VIEW / 2} cy={VIEW / 2} r={RING_R} />
            ) : null}
            <RingBand segments={segments} fog={fog} lit={lit} />
            {disc === null ? null : <PickDisc disc={disc} labelSize={labelSize} />}
            <ShapeOverlay points={outline.points} closed={outline.closed} className={shapeClass} />
            <g className="dots">
              {round.corners.map((c) => (
                <Dot key={c.h} hue={c.h} hex={c.hex} glow={glow} />
              ))}
              <Socket hue={round.socket} open={s === 0} gone={right || trued} />
              {placed.map((p) => (
                <Dot
                  key={p.hue}
                  hue={p.hue}
                  hex={p.hex}
                  glow={glow}
                  className={p.ghost ? 'is-ghost' : 'is-placed'}
                />
              ))}
            </g>
          </RingSvg>
        </div>
        {row && !assembled ? (
          <div
            className="swatch-row"
            role="img"
            aria-label={`${SHAPE_NAME[round.shape]}: ${rowHues.length - 1} colours and one missing`}
          >
            <ShapeGlyph shape={round.shape} size={44} />
            <div className="swatch-cells" style={{ '--n': rowHues.length }}>
              {rowHues.map((h, i) => {
                const corner = round.corners.find((c) => c.h === h);
                return corner === undefined ? (
                  <span key={`slot-${i}`} ref={slotRef} className="swatch-cell is-slot" />
                ) : (
                  <span key={corner.hex} className="swatch-cell" style={{ '--c': corner.hex }} />
                );
              })}
            </div>
          </div>
        ) : null}
        {/* On a miss the label gives way to the shape's rule (HANDOFF §1B). */}
        <span ref={labelRef} className={`stage-label${trued && rule !== undefined ? ' is-rule' : ''}`}>
          {trued && rule !== undefined ? rule : STAGE_LABEL[round.shape]}
        </span>
        {right ? <span className="ripple" /> : null}
        {landed && name !== null ? (
          <span className="name-tag">
            <span className="name-dot" style={{ '--c': answerHex }} />≈ {name.name}
          </span>
        ) : null}
      </section>
      <Tray
        choices={round.choices}
        order={order}
        live={r.live}
        picked={picked}
        verdict={verdict}
        answer={answerShown}
        chipRefs={chipRefs}
        onPick={(c, el) => void onPick(c, el)}
      />
    </main>
  );
};
