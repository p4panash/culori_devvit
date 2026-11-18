/**
 * The Swatch Book (the Swatch Book until PLAN §9.60; §9.42): every crowned colour, newest first, with
 * its name, its namer and the plate's date. It grows each day at 09:00 UTC:
 * what this community has named so far. Opened from the header menu.
 */
import { useEffect, useState } from 'react';
import type { AtlasResponse } from '../../shared/api';
import { api } from '../state/api';
import { dayMonth, fmt } from './copy';
import { CloseIcon } from './RunHeader';

export const Atlas = ({ onClose }: { onClose: () => void }) => {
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
  return (
    <div className="panel panel-under" aria-label="Swatch Book">
      <header className="hd hd-board">
        <span className="lb-title">Swatch Book</span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Close the Swatch Book" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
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
            <li className="lb-empty">{failed ? 'Could not load the Swatch Book' : 'Loading…'}</li>
          ) : atlas.entries.length === 0 ? (
            <li className="lb-empty">Names are crowned at 09:00 UTC: the most upvoted name wins.</li>
          ) : (
            atlas.entries.map((e, j) => (
              <li key={e.hex} className="atlas-row" style={{ '--c': e.hex, '--j': Math.min(j, 12) }}>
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
    </div>
  );
};
