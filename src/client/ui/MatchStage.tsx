/**
 * A colour-match round (PLAN §2.3). The target fills the stage. Its name is
 * not shown while the player judges the colour (16 Nov, HANDOFF §1A, which
 * replaces §9.16's tab): a right pick flies into the target and merges, and
 * the name comes up with the points; a miss splits the stage into Target
 * and Yours, each named where it can be, with one phrase saying how they
 * differ (§9.10) and, on the first miss, the caption under it. A colour a
 * player named says so under the label, with its name (§9.71).
 */
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import { describeMiss, nearestName } from '../../shared/color/describe';
import type { MatchRound } from '../../shared/types';
import type { RoundActions } from '../state/useGame';
import { MATCH_LABEL } from './copy';
import {
  TIMING,
  boxIn,
  enterChips,
  fadeIn,
  floatGain,
  fly,
  reducedMotion,
  scoreBox,
} from './motion';
import { soundFor } from './sound';
import { Tray } from './Tray';
import { useRound } from './useRound';

type Phase = 'play' | 'picked' | 'right' | 'wrong';

export type StageProps<R> = {
  round: R;
  actions: RoundActions;
  fx: RefObject<HTMLDivElement | null>;
};

export const MatchStage = ({ round, actions, fx }: StageProps<MatchRound>) => {
  const [phase, setPhase] = useState<Phase>('play');
  const [picked, setPicked] = useState<number | null>(null);
  const [verdict, setVerdict] = useState<'right' | 'wrong' | null>(null);
  const [points, setPoints] = useState(0);
  const [answerShown, setAnswerShown] = useState<number | null>(null);
  const goalRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const order = useMemo(() => round.choices.map((_, i) => i), [round]);

  const onEnter = useCallback(() => {
    const goal = goalRef.current;
    if (goal !== null) {
      // The colour pours in from the centre.
      goal.animate(
        reducedMotion()
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { clipPath: 'circle(0% at 50% 50%)' },
              { clipPath: 'circle(75% at 50% 50%)' },
            ],
        {
          duration: reducedMotion() ? TIMING.enterReduced : TIMING.enter,
          easing: 'cubic-bezier(.3,.7,.2,1)',
        }
      );
    }
    if (labelRef.current !== null) fadeIn(labelRef.current, 120, 300);
    enterChips(chipRefs.current.filter((c) => c !== null));
  }, []);

  const r = useRound(actions, onEnter);

  const onPick = async (choice: number, el: HTMLButtonElement) => {
    const t0 = performance.now();
    const out = actions.pick(choice);
    if (out === null) return;
    r.setLive(false);
    r.picked();
    soundFor(out.result.correct);
    setPicked(choice);
    setVerdict(out.result.correct ? 'right' : 'wrong');
    setPoints(out.result.points);
    setPhase('picked');
    if (!(await r.pause(TIMING.pick))) return;
    const layer = fx.current;
    const hex = round.choices[choice]?.hex ?? round.goal.hex;
    if (out.result.correct) {
      if (layer !== null && goalRef.current !== null) {
        const from = boxIn(layer, el);
        if (out.result.points > 0) floatGain(layer, from, scoreBox(layer), out.result.points);
        await fly(layer, from, boxIn(layer, goalRef.current), hex, '0px');
      }
      if (!(await r.pause(0))) return;
      setPhase('right');
      actions.reveal();
      if (!reducedMotion()) {
        goalRef.current?.animate(
          [{ transform: 'scale(1.035)' }, { transform: 'none' }],
          { duration: 360, easing: 'ease-out' }
        );
      }
      if (!(await r.restUntil(t0, TIMING.match.right))) return;
    } else {
      setPhase('wrong');
      setAnswerShown(round.answer);
      actions.reveal();
      if (!(await r.firstMiss('match', out.reply))) return;
      if (!(await r.restUntil(t0, TIMING.match.wrong))) return;
    }
    r.end();
  };

  const pickHex = picked === null ? null : (round.choices[picked]?.hex ?? null);
  // A distractor has no name of its own; the nearest one stands in when it
  // is close and says something the goal's name doesn't.
  const pickName = useMemo(() => {
    if (pickHex === null) return null;
    const n = nearestName(pickHex)?.name ?? null;
    return n === round.goalName ? null : n;
  }, [pickHex, round.goalName]);

  return (
    <main className="body">
      <section className={`stage stage-match is-${phase}`}>
        <div ref={goalRef} className="goal" style={{ '--c': round.goal.hex }} />
        <div ref={labelRef} className="stage-tags">
          <span className="stage-label">{MATCH_LABEL}</span>
          {round.goalBy === undefined || round.goalName === null || phase === 'wrong' ? null : (
            <span className="stage-label stage-namer">
              <b>{round.goalName}</b>, named by u/{round.goalBy}
            </span>
          )}
        </div>
        {phase === 'right' ? <span className="ripple" /> : null}
        {phase === 'right' && round.goalName !== null ? (
          <span className="goal-say">
            <span className="goal-say-name">{round.goalName}</span>
            <span className="goal-say-pts">+{points.toLocaleString('en-US')}</span>
          </span>
        ) : null}
        {phase === 'wrong' && pickHex !== null ? (
          <div className="reveal">
            <div className="reveal-half" style={{ '--c': round.goal.hex }}>
              <span className="reveal-tag">
                Target
                {round.goalName === null ? null : (
                  <span className="reveal-name">{round.goalName}</span>
                )}
              </span>
            </div>
            <div className="reveal-half" style={{ '--c': pickHex }}>
              <span className="reveal-tag">
                Yours
                {pickName === null ? null : <span className="reveal-name">≈ {pickName}</span>}
              </span>
            </div>
            <span className="reveal-diff">
              {describeMiss(round.goal.hex, pickHex)}
              {r.caption === null ? null : <span className="caption">{r.caption}</span>}
            </span>
          </div>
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
