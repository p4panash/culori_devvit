/** The rows of Today's colours (`Colours.tsx`). */
import { nearestName } from '../../shared/color/describe';
import { FINALE_SLOT } from '../../shared/config';
import type { RunState } from '../../shared/engine/runReducer';
import type { Plate, Round } from '../../shared/types';

export type Row = { hex: string; name: string | null; near: boolean; lit: boolean; finale: boolean };

const answerHex = (r: Round): string => r.choices[r.answer]?.hex ?? '#000000';

/** A round's answer and the name to show for it. */
export const colourRows = (plate: Plate, run: RunState): Row[] =>
  plate.rounds.map((r, i) => {
    const hex = answerHex(r);
    const own = r.kind === 'match' ? r.goalName : null;
    const near = own === null ? (nearestName(hex)?.name ?? null) : null;
    return {
      hex,
      name: own ?? near,
      near: own === null && near !== null,
      lit: run.results[i]?.correct ?? false,
      finale: r.slot === FINALE_SLOT,
    };
  });
