/**
 * Today's colours (16 Nov, HANDOFF §1A): the plate's twelve answers by name,
 * opened from the result card's windows and drawn in the card's place. Match
 * goals carry their own name; harmony answers get the nearest named colour
 * with ≈, as on the ring, or none. Naming happens in Name Court, whose
 * spin picks which of these colours you name (§9.42).
 */
import { useMemo } from 'react';
import type { RunState } from '../../shared/engine/runReducer';
import type { Plate } from '../../shared/types';
import { colourRows } from './colourRows';
import { CloseIcon } from './RunHeader';

export const Colours = ({
  plate,
  run,
  onClose,
}: {
  plate: Plate;
  run: RunState;
  onClose: () => void;
}) => {
  const rows = useMemo(() => colourRows(plate, run), [plate, run]);
  return (
    <section className="stage colours" aria-label="Today’s colours">
      <div className="colours-head">
        <span className="lb-title">Today’s colours</span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Close today’s colours" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      <ol className="colours-list">
        {rows.map((c, i) => (
          <li key={i} className="colours-row" data-lit={c.lit ? '1' : '0'} style={{ '--c': c.hex, '--j': i }}>
            <span className="colours-swatch" aria-hidden="true" />
            <span className="colours-name">
              {c.name === null ? (
                <span className="colours-none">Unnamed</span>
              ) : (
                `${c.near ? '≈ ' : ''}${c.name}`
              )}
            </span>
            <span className="colours-mark">{c.lit ? 'Right' : 'Missed'}</span>
          </li>
        ))}
      </ol>
    </section>
  );
};
