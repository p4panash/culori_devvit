/**
 * A colour-match round (PLAN §2.3). The target fills the stage, its name on
 * a tab at the foot (shown during the round, decided 13 Nov, §9.16). A right
 * pick flies into the target and merges; a miss splits the stage into
 * Target and Yours with one phrase saying how they differ (§9.10).
 */
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import { describeMiss } from '../../shared/color/describe';
import type { MatchRound } from '../../shared/types';
import type { GameActions } from '../state/useGame';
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
import { TipCard } from './TipCard';
import { Tray } from './Tray';
import { useRound } from './useRound';

type Phase = 'play' | 'picked' | 'right' | 'wrong';

export type StageProps<R> = {
  round: R;
  actions: GameActions;
  fx: RefObject<HTMLDivElement | null>;
};

export const MatchStage = ({ round, actions, fx }: StageProps<MatchRound>) => {
  const [phase, setPhase] = useState<Phase>('play');
  const [picked, setPicked] = useState<number | null>(null);
  const [verdict, setVerdict] = useState<'right' | 'wrong' | null>(null);
  const goalRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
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
    setPicked(choice);
    setVerdict(out.result.correct ? 'right' : 'wrong');
    setPhase('picked');
    if (!(await r.pause(TIMING.pick))) return;
    const layer = fx.current;
    const hex = round.choices[choice]?.hex ?? round.goal.hex;
    if (out.result.correct) {
      if (layer !== null && goalRef.current !== null) {
        const from = boxIn(layer, el);
        floatGain(layer, from, scoreBox(layer), out.result.points);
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
      actions.reveal();
      if (!(await r.maybeTip('match', out.reply, TIMING.tipDelay.match))) return;
      if (!(await r.restUntil(t0, TIMING.match.wrong))) return;
    }
    r.end();
  };

  const pickHex = picked === null ? null : (round.choices[picked]?.hex ?? null);

  return (
    <main className="body">
      <section className={`stage stage-match is-${phase}`}>
        <div ref={goalRef} className="goal" style={{ '--c': round.goal.hex }}>
          {round.goalName === null ? null : (
            <span className="goal-name">{round.goalName}</span>
          )}
        </div>
        <span ref={labelRef} className="stage-label">
          {MATCH_LABEL}
        </span>
        {phase === 'right' ? <span className="ripple" /> : null}
        {phase === 'wrong' && pickHex !== null ? (
          <div className="reveal">
            <div className="reveal-half" style={{ '--c': round.goal.hex }}>
              <span className="reveal-tag">Target</span>
            </div>
            <div className="reveal-half" style={{ '--c': pickHex }}>
              <span className="reveal-tag">Yours</span>
            </div>
            <span className="reveal-diff">{describeMiss(round.goal.hex, pickHex)}</span>
          </div>
        ) : null}
      </section>
      <Tray
        choices={round.choices}
        order={order}
        live={r.live}
        picked={picked}
        verdict={verdict}
        answer={null}
        dim={r.tip !== null}
        chipRefs={chipRefs}
        onPick={(c, el) => void onPick(c, el)}
      />
      {r.tip === null ? null : <TipCard tip={r.tip} onClose={r.onTipClose} />}
    </main>
  );
};
