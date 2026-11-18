/**
 * The prologue (PLAN §2.4, §5.1, §9.11, §9.55): three unscored warm-up
 * rounds before a first-timer's first run on a Friday, Saturday or Sunday
 * plate: two chips to learn the tap, four to see the reveal, then the
 * week's shape on a lit ring. Skip is always there. Then the run starts.
 */
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { prologueRounds } from '../../shared/engine/prologue';
import type { Plate, Round } from '../../shared/types';
import { journeyTap } from '../state/journeys';
import { usePracticeActions } from '../state/practice';
import { HarmonyStage } from './HarmonyStage';
import { MatchStage } from './MatchStage';

const Step = ({
  round,
  fx,
  onDone,
}: {
  round: Round;
  fx: RefObject<HTMLDivElement | null>;
  onDone: () => void;
}) => {
  const actions = usePracticeActions(round, onDone);
  return round.kind === 'match' ? (
    <MatchStage round={round} actions={actions} fx={fx} />
  ) : (
    <HarmonyStage round={round} actions={actions} fx={fx} />
  );
};

export const Prologue = ({
  plate,
  fx,
  onDone,
}: {
  plate: Plate;
  fx: RefObject<HTMLDivElement | null>;
  onDone: () => void;
}) => {
  const rounds = useMemo(() => prologueRounds(plate) ?? [], [plate]);
  const [i, setI] = useState(0);
  const round = rounds[i];
  // Nothing to warm up with: straight on to the run.
  useEffect(() => {
    if (rounds.length === 0) onDone();
  }, [rounds, onDone]);
  if (round === undefined) return null;
  return (
    <>
      <header className="hd hd-warm">
        <span className="warm-t">
          Warm-up <span className="warm-n">{i + 1} of {rounds.length}</span>
        </span>
        <span className="hd-gap" />
        <button
          className="warm-skip"
          type="button"
          onClick={() => {
            journeyTap('prologue', 'skip');
            onDone();
          }}
        >
          Skip
        </button>
      </header>
      <Step key={i} round={round} fx={fx} onDone={() => {
          if (i + 1 < rounds.length) {
            setI(i + 1);
            return;
          }
          journeyTap('prologue', 'done');
          onDone();
        }} />
    </>
  );
};
