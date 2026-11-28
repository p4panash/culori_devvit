/**
 * Next week's colours (PLAN §9.61, §9.62; the approved mock): three themes,
 * then Random and Mix, one row each, one tap to vote. Tallies show once you
 * have voted (a share and a thin bar on every row, your row outlined), and
 * to everyone after the lock, which names what won and each day's theme.
 *
 * Drawn in two places: the vote post (its own entrypoint, `vote.html`) and
 * the result card, in the card's place, from Thursday to Sunday. Rows fold
 * to one line when the space is short (a container query in `vote.css`).
 */
import { useEffect, useState } from 'react';
import type { VoteCandidate, VoteResponse } from '../../shared/api';
import { api } from '../state/api';
import { askLogin, toast } from '../state/devvit';
import { journeyTap } from '../state/journeys';
import { fmt } from './copy';
import { CloseIcon } from './RunHeader';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu'];

const votesText = (n: number): string => `${fmt(n)} ${n === 1 ? 'vote' : 'votes'}`;

const share = (tally: Record<string, number> | null, total: number, id: string): number | null =>
  tally === null || total === 0 ? null : Math.round((100 * Math.max(0, tally[id] ?? 0)) / total);

const Strip = ({ c, small }: { c: VoteCandidate; small?: boolean }) =>
  c.kind === 'random' ? (
    <span className="vote-strip is-random" aria-hidden="true">
      ?
    </span>
  ) : (
    <span className={small === true ? 'vote-strip is-small' : 'vote-strip'} aria-hidden="true">
      {c.swatches.map((hex, i) => (
        <i key={i} style={{ background: hex }} />
      ))}
    </span>
  );

const Row = ({
  c,
  pct,
  mine,
  busy,
  locked,
  onVote,
}: {
  c: VoteCandidate;
  pct: number | null;
  mine: boolean;
  busy: boolean;
  locked: boolean;
  onVote: (c: VoteCandidate) => void;
}) => (
  <li>
    <button
      className="vote-opt"
      type="button"
      data-mine={mine ? '1' : '0'}
      aria-pressed={mine}
      disabled={busy || locked}
      onClick={() => onVote(c)}
    >
      <span className="vote-row1">
        <span className="vote-nm">{c.name}</span>
        <span className="vote-bl">{mine ? 'Your vote' : c.blurb}</span>
        {pct === null ? null : <span className="vote-pct">{pct}%</span>}
      </span>
      <Strip c={c} />
      {pct === null ? null : (
        <span className="vote-bar" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </span>
      )}
    </button>
  </li>
);

const Locked = ({ v }: { v: VoteResponse }) => {
  const won = v.candidates.find((c) => c.id === v.winner) ?? null;
  const pct = won === null ? null : share(v.tally, v.total, won.id);
  return (
    <>
      <p className="vote-sub">The vote is closed · {votesText(v.total)}</p>
      <div className="vote-won">
        <span className="vote-row1">
          <span className="vote-nm vote-nm-big">{won === null ? 'No theme' : won.name}</span>
          <span className="vote-bl">
            {won === null ? 'Nobody voted, so every day is mixed' : pct === null ? 'won' : `won with ${pct}%`}
          </span>
        </span>
        {v.days.length === 0 ? null : (
          <ul className="vote-days">
            {v.days.map((d, i) => (
              <li key={i}>
                <b>{DAYS[i] ?? ''}</b>
                <span className="vote-day-nm">{d.name}</span>
                <span className="vote-strip is-small" aria-hidden="true">
                  {d.swatches.map((hex, k) => (
                    <i key={k} style={{ background: hex }} />
                  ))}
                </span>
              </li>
            ))}
            <li>
              <b>Fri–Sun</b>
              <span className="vote-day-nm vote-mixed">Mixed, the hardest days</span>
            </li>
          </ul>
        )}
      </div>
      <p className="vote-starts">Starts Monday with Plate № {v.startsWith}</p>
      <p className="vote-foot">Next vote opens Thursday.</p>
    </>
  );
};

export const Vote = ({
  monday,
  loggedIn,
  onClose,
}: {
  /** The week, from the result card; the vote post leaves it to its own. */
  monday?: string;
  /** False: a tap asks to log in. Null when unknown (the vote post): the server decides. */
  loggedIn: boolean | null;
  /** In the result card: the close button. */
  onClose?: () => void;
}) => {
  const [v, setV] = useState<VoteResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void api.vote(monday).then((res) => {
      if (!live) return;
      if (res.ok) setV(res.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [monday]);

  const onVote = async (c: VoteCandidate) => {
    if (loggedIn === false) {
      askLogin();
      return;
    }
    if (v === null || v.mine === c.id) return;
    setBusy(true);
    const res = await api.castVote(c.id, monday);
    setBusy(false);
    if (res.ok) {
      journeyTap('vote', c.kind);
      setV(res.data);
    } else if (res.status === 401) {
      askLogin();
    } else {
      toast(res.status === 409 ? 'This vote has closed' : 'Could not vote; try again');
    }
  };

  const head = (
    <div className="vote-head">
      <h2 className="vote-h">Next week's colours</h2>
      {onClose === undefined ? null : (
        <button className="hd-btn" type="button" aria-label="Close the vote" onClick={onClose}>
          <CloseIcon />
        </button>
      )}
    </div>
  );

  let body;
  if (v === null) {
    body = <p className="vote-sub">{failed ? 'Could not load the vote. Close it and try again.' : 'Loading…'}</p>;
  } else if (v.status === 'preparing') {
    body = <p className="vote-sub">The vote for next week opens Thursday.</p>;
  } else if (v.status === 'locked') {
    body = <Locked v={v} />;
  } else {
    body = (
      <>
        <p className="vote-sub">
          <span className="vt-long">For Monday to Thursday · locks Sunday 20:00 UTC</span>
          <span className="vt-short">Mon to Thu · locks Sun 20:00 UTC</span>
        </p>
        <ul className="vote-list">
          {v.candidates.map((c) => (
            <Row
              key={c.id}
              c={c}
              pct={share(v.tally, v.total, c.id)}
              mine={v.mine === c.id}
              busy={busy}
              locked={false}
              onVote={(cand) => void onVote(cand)}
            />
          ))}
        </ul>
        <p className="vote-foot">
          Friday to Sunday stay mixed.{' '}
          {v.mine === null ? `${votesText(v.total)} so far.` : 'Tap another to move your vote.'}
        </p>
      </>
    );
  }

  return (
    <section className="vote" aria-label="Next week's colours">
      {head}
      {body}
    </section>
  );
};
