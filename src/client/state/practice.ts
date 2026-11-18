/**
 * Unscored rounds played in the browser alone (PLAN §9.54): the week view's
 * finales, and later the prologue. The same round views as a run, with
 * actions that score nothing, send nothing and keep no clock.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { Round } from '../../shared/types';
import type { RoundActions } from './useGame';

export const usePracticeActions = (
  round: Round,
  onDone: (correct: boolean) => void
): RoundActions => {
  const picked = useRef<boolean | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  return useMemo(
    () => ({
      drawn: () => undefined,
      pick: (choice: number) => {
        if (picked.current !== null) return null;
        const correct = choice === round.answer;
        picked.current = correct;
        return {
          result: { correct, ms: 0, points: 0, multiplierTenths: 10, bonus: 0, choice },
          reply: Promise.resolve(null),
        };
      },
      reveal: () => undefined,
      next: () => done.current(picked.current === true),
      // No first-miss captions in practice: the shape's rule still shows on a miss.
      tipSeen: () => true,
      markTip: () => undefined,
    }),
    [round]
  );
};
