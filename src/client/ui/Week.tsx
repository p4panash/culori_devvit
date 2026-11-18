/**
 * The week view (PLAN §2.2, §9.17, §9.54), from the header menu: the seven
 * finales of this post's week side by side, so the Monday-to-Sunday ramp
 * shows at once (three chips on Monday, the ring fogging and then gone,
 * the target falling). Tap a day to try its finale; nothing is scored.
 * Days you can't see yet are demos with the same shape, scaffold, chips
 * and target, so the week never spoils a plate.
 */
import { useEffect, useState, type RefObject } from 'react';
import type { WeekDay, WeekResponse } from '../../shared/api';
import type { HarmonyRound } from '../../shared/types';
import { api } from '../state/api';
import { journeyTap } from '../state/journeys';
import { usePracticeActions } from '../state/practice';
import { ShapeGlyph } from './bits';
import { SCAFFOLD_NAME, SHAPE_NAME } from './copy';
import { HarmonyStage } from './HarmonyStage';
import { CloseIcon } from './RunHeader';

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const dayOfMonth = (date: string): number => Number(date.slice(8, 10));

type Tried = Partial<Record<string, boolean>>;

const Practice = ({
  day,
  round,
  fx,
  onDone,
}: {
  day: WeekDay;
  round: HarmonyRound;
  fx: RefObject<HTMLDivElement | null>;
  onDone: (correct: boolean | null) => void;
}) => {
  const actions = usePracticeActions(round, (correct) => onDone(correct));
  return (
    <>
      <header className="hd hd-board">
        <span className="lb-title">{DAY[day.weekday]}’s finale</span>
        <span className="week-free">Not scored</span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Back to the week" onClick={() => onDone(null)}>
          <CloseIcon />
        </button>
      </header>
      <HarmonyStage round={round} actions={actions} fx={fx} />
    </>
  );
};

export const Week = ({ fx, onClose }: { fx: RefObject<HTMLDivElement | null>; onClose: () => void }) => {
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<WeekDay | null>(null);
  const [tried, setTried] = useState<Tried>({});

  useEffect(() => {
    let live = true;
    void api.week().then((res) => {
      if (!live) return;
      if (res.ok) setWeek(res.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, []);

  if (open !== null && open.round !== null) {
    return (
      <div className="panel panel-under week-play" aria-label="Practice finale">
        <Practice
          key={open.date}
          day={open}
          round={open.round}
          fx={fx}
          onDone={(correct) => {
            if (correct !== null) setTried((t) => ({ ...t, [open.date]: correct }));
            setOpen(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="panel panel-under" aria-label="This week">
      <header className="hd hd-board">
        <span className="lb-title">This week</span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Close the week" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      <div className="week">
        <p className="lb-caption week-cap">
          {week === null ? (
            ' '
          ) : (
            <>
              <ShapeGlyph shape={week.shape} size={20} />
              {SHAPE_NAME[week.shape]} week · each day’s finale, not scored
            </>
          )}
        </p>
        <ol className="week-list">
          {week === null ? (
            <li className="lb-empty">{failed ? 'Could not load the week' : 'Loading…'}</li>
          ) : (
            week.days.map((d, j) => {
              const r = d.round;
              const mark = tried[d.date];
              return (
                <li key={d.date} style={{ '--j': j }}>
                  <button
                    className="week-row"
                    type="button"
                    disabled={r === null}
                    data-today={d.today ? '1' : '0'}
                    onClick={() => {
                      journeyTap('week_try', `d${d.weekday}`);
                      setOpen(d);
                    }}
                  >
                    <span className="week-day">
                      <b>{DAY[d.weekday]}</b>
                      <span>{dayOfMonth(d.date)}</span>
                    </span>
                    <span className="week-t">
                      <span className="week-level">{r === null ? 'Not ready' : SCAFFOLD_NAME[r.scaffold]}</span>
                      <span className="week-sub">
                        {r === null ? '' : `${r.choices.length} chips`}
                        {d.today ? ' · today' : ''}
                      </span>
                    </span>
                    {mark === undefined ? null : (
                      <span className="week-mark" data-right={mark ? '1' : '0'} aria-label={mark ? 'Right' : 'Missed'}>
                        {mark ? '✓' : '✗'}
                      </span>
                    )}
                    <span className="week-pct">
                      {r === null ? '' : `${Math.round(r.target * 100)}%`}
                      <span className="week-pct-l">get it</span>
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ol>
      </div>
    </div>
  );
};
