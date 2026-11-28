/**
 * Free play (PLAN §9.72): round after round until you close it, with no
 * points, no clock and nothing sent to the server. Opened from the start
 * screen and the result card. It runs on the same round views as a run,
 * with the practice actions, and a staircase picks the next round's level.
 */
import { useMemo, useState, type RefObject } from 'react';
import { FREE_START_LEVEL, freeRound, freeStep, type FreeState } from '../../shared/engine/freePlay';
import { usePracticeActions } from '../state/practice';
import type { Round } from '../../shared/types';
import { HarmonyStage } from './HarmonyStage';
import { MatchStage } from './MatchStage';
import { CloseIcon } from './RunHeader';

/** Recent answers kept out of the next goals. */
const RECENT = 12;

const Step = ({
  round,
  fx,
  onDone,
}: {
  round: Round;
  fx: RefObject<HTMLDivElement | null>;
  onDone: (correct: boolean) => void;
}) => {
  const actions = usePracticeActions(round, onDone);
  return round.kind === 'match' ? (
    <MatchStage round={round} actions={actions} fx={fx} />
  ) : (
    <HarmonyStage round={round} actions={actions} fx={fx} />
  );
};

export const FreePlay = ({ fx, onClose }: { fx: RefObject<HTMLDivElement | null>; onClose: () => void }) => {
  // A new session each time it opens: different rounds every visit.
  const [seed] = useState(() => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
  const [n, setN] = useState(0);
  const [stair, setStair] = useState<FreeState>({ level: FREE_START_LEVEL, run: 0 });
  const [right, setRight] = useState(0);
  const [used, setUsed] = useState<string[]>([]);
  const round = useMemo(() => freeRound(seed, n, stair.level, used), [seed, n, stair.level, used]);

  const done = (correct: boolean) => {
    const hex = round?.choices[round.answer]?.hex;
    if (hex !== undefined) setUsed((u) => [...u.slice(-(RECENT - 1)), hex]);
    if (correct) setRight((r) => r + 1);
    setStair((s) => freeStep(s, correct));
    setN((x) => x + 1);
  };

  return (
    <>
      <header className="hd hd-warm">
        <span className="warm-t">
          Free play
          <span className="warm-n">{n === 0 ? 'not scored' : `${right} of ${n} right`}</span>
        </span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Close free play" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      {round === null ? (
        <main className="body">
          <p className="lb-empty">Could not make a round. Close and try again.</p>
        </main>
      ) : (
        <Step key={n} round={round} fx={fx} onDone={done} />
      )}
    </>
  );
};
