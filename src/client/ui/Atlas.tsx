/**
 * Named colours (the Colour Atlas, then the Swatch Book, renamed §9.72;
 * §9.42): every crowned colour, newest first, with its name, its namer and
 * the plate's date. It grows each day at the rollover: what this community has
 * named so far. Opened from the header menu; on the result card it takes
 * the card's place, like the leaderboard (§9.72).
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { AtlasResponse } from '../../shared/api';
import { ROLLOVER_TEXT } from '../../shared/config';
import { api } from '../state/api';
import { dayMonth, fmt } from './copy';
import { CloseIcon } from './RunHeader';

export const Atlas = ({
  wide,
  onClose,
}: {
  wide: boolean;
  onClose: () => void;
}) => {
  const [atlas, setAtlas] = useState<AtlasResponse | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void api.atlas().then((res) => {
      if (!live) return;
      if (res.ok) setAtlas(res.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const n = atlas?.count ?? 0;
  const head: ReactNode = (
    <>
      <span className="lb-title">Named colours</span>
      <span className="hd-gap" />
      <button
        className="hd-btn"
        type="button"
        aria-label="Close named colours"
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </>
  );
  const content = (
    <div className="atlas">
      <p className="lb-caption">
        {atlas === null
          ? ' '
          : n === 0
            ? 'No colour has a crowned name yet'
            : `${fmt(n)} ${n === 1 ? 'colour' : 'colours'} named by players`}
      </p>
      <ol className="atlas-list">
        {atlas === null ? (
          <li className="lb-empty">
            {failed ? 'Could not load the named colours' : 'Loading…'}
          </li>
        ) : atlas.entries.length === 0 ? (
          <li className="lb-empty">
            Names are crowned at {ROLLOVER_TEXT}: the most upvoted name wins.
          </li>
        ) : (
          atlas.entries.map((e, j) => (
            <li
              key={e.hex}
              className="atlas-row"
              style={{ '--c': e.hex, '--j': Math.min(j, 12) }}
            >
              <span className="atlas-swatch" aria-hidden="true" />
              <span className="atlas-t">
                <span className="atlas-name">{e.name}</span>
                <span className="atlas-by">
                  u/{e.by} · {dayMonth(e.date)}
                </span>
              </span>
              <span className="atlas-hex">{e.hex.toUpperCase()}</span>
            </li>
          ))
        )}
      </ol>
    </div>
  );
  if (wide) {
    return (
      <section
        className="stage lb-panel atlas-panel"
        aria-label="Named colours"
      >
        <div className="lb-panel-head">{head}</div>
        {content}
      </section>
    );
  }
  return (
    <div className="panel panel-under" aria-label="Named colours">
      <header className="hd hd-board">{head}</header>
      {content}
    </div>
  );
};
