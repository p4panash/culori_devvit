/**
 * The trophy shelf (PLAN §2.6): one slot per shape in calendar order,
 * filled in its plate colour with the week when earned, a blank outline
 * when missed or still to come. Opened from the header menu.
 */
import { useEffect, useState } from 'react';
import type { TrophySlot } from '../../shared/api';
import { api } from '../state/api';
import { ShapeGlyph } from './bits';
import { SHAPE_NAME, dayMonth, weekRange } from './copy';
import { CloseIcon } from './RunHeader';

const status = (s: TrophySlot): string => {
  switch (s.state) {
    case 'earned':
      return `Won ${dayMonth(s.trophy?.date ?? s.sunday)}`;
    case 'missed':
      return 'Missed';
    case 'open':
      return 'Boss on Sunday';
    case 'upcoming':
      return 'To come';
  }
};

export const Trophies = ({ onClose }: { onClose: () => void }) => {
  const [slots, setSlots] = useState<TrophySlot[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void api.trophies().then((res) => {
      if (!live) return;
      if (res.ok) setSlots(res.data.slots);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const won = slots?.filter((s) => s.state === 'earned').length ?? 0;
  return (
    <div className="panel panel-under" aria-label="Trophies">
      <header className="hd hd-board">
        <span className="lb-title">Trophies</span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Close trophies" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      <div className="shelf">
        <p className="lb-caption">
          {slots === null
            ? failed
              ? 'Could not load the shelf'
              : 'Loading…'
            : `Win a week’s Sunday finale to take its shape. ${won} of ${slots.length}.`}
        </p>
        <ol className="shelf-list">
          {(slots ?? []).map((s) => (
            <li
              key={s.week}
              className="shelf-slot"
              data-state={s.state}
              style={s.trophy === null ? undefined : { '--c': s.trophy.hex }}
            >
              <span className="shelf-glyph">
                <ShapeGlyph shape={s.shape} size={36} />
              </span>
              <span className="shelf-name">{SHAPE_NAME[s.shape]}</span>
              <span className="shelf-week">{weekRange(s.monday, s.sunday)}</span>
              <span className="shelf-status">{status(s)}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
};
