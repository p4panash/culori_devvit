/**
 * Name today’s colour (PLAN §2.7, §9.13): the finale's colour at size with its
 * hex, the leading names with author and votes, "Crowned at 09:00 UTC", and
 * Suggest a name, which opens Reddit's own form. A suggestion posts as a
 * comment by the player; votes happen on the comments, and a tap on a name
 * opens its comment.
 */
import { useEffect, useRef, useState } from 'react';
import type { LeadingName, NamesResponse } from '../../shared/api';
import { NAME_ERRORS, NAME_MAX, checkName } from '../../shared/names';
import { plateName } from '../../shared/share';
import type { Plate } from '../../shared/types';
import { api } from '../state/api';
import { askLogin, askText, askToPostAsUser, openPermalink, toast } from '../state/devvit';
import { journeyTap } from '../state/journeys';
import { reducedMotion } from './motion';
import { Avatar } from './bits';
import { CloseIcon } from './RunHeader';

const votes = (n: number): string => `${n} ${n === 1 ? 'vote' : 'votes'}`;

export const NameSheet = ({
  plate,
  username,
  onClose,
}: {
  plate: Plate;
  /** Null when logged out. */
  username: string | null;
  onClose: () => void;
}) => {
  const [data, setData] = useState<NamesResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const swatch = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);

  /** Bumped after a suggestion, to read the list again. */
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    void api.names().then((res) => {
      if (!live) return;
      if (res.ok) setData(res.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [version]);

  useEffect(() => {
    if (reducedMotion()) return;
    swatch.current?.animate(
      [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }],
      { duration: 420, easing: 'cubic-bezier(.3,.7,.2,1)' }
    );
  }, []);
  useEffect(() => {
    if (reducedMotion() || data === null) return;
    [...(list.current?.children ?? [])].forEach((li, j) =>
      li.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], {
        duration: 300,
        delay: 120 + j * 50,
        easing: 'cubic-bezier(.2,.9,.3,1)',
        fill: 'backwards',
      })
    );
  }, [data]);

  const suggest = async (event: MouseEvent) => {
    if (username === null) {
      askLogin();
      return;
    }
    setBusy(true);
    await askToPostAsUser(event);
    let value = '';
    let problem = '';
    for (;;) {
      const text = await askText({
        title: `Name ${plateName(plate)}'s colour`,
        description:
          problem === ''
            ? `${plate.featured}, the colour of the finale. Your name posts as a comment; the most upvoted is crowned at 09:00 UTC.`
            : problem,
        label: 'Colour name',
        helpText: `Up to ${NAME_MAX} letters, three words at most`,
        value,
        accept: `Comment as u/${username}`,
      });
      if (text === null) break;
      value = text;
      const check = checkName(text);
      if (!check.ok) {
        problem = NAME_ERRORS[check.error];
        continue;
      }
      const res = await api.suggest(check.name);
      if (!res.ok) {
        toast(res.status === 0 ? 'Could not reach Reddit; try again' : res.message);
        break;
      }
      if (res.data.status === 'rejected') {
        problem = res.data.message;
        if (res.data.message === NAME_ERRORS.once || res.data.message === NAME_ERRORS.closed) {
          toast(res.data.message);
          break;
        }
        continue;
      }
      journeyTap('name_submit', res.data.asApp ? 'app' : 'user');
      toast(res.data.asApp ? 'Posted as a comment, credited to you' : 'Posted as a comment');
      setVersion((v) => v + 1);
      break;
    }
    setBusy(false);
  };

  const rows: LeadingName[] = data?.leading ?? [];
  const crowned = data?.crowned ?? null;
  const open = data?.open ?? true;
  const mine = data?.mine ?? false;
  /** Gold ring and crown: the crowned name, or the leader while voting runs. */
  const leader = crowned?.commentId ?? rows[0]?.commentId ?? null;
  const head = crowned !== null ? 'Crowned' : open ? 'Crowned at 09:00 UTC' : 'Closed';

  return (
    <div className="panel panel-under" aria-label="Name today’s colour">
      <header className="hd hd-board">
        <span className="lb-title">Name today’s colour</span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      <main className="nm">
        <div ref={swatch} className="nm-swatch" style={{ '--c': plate.featured }}>
          <span className="nm-hex">{plate.featured.toUpperCase()}</span>
        </div>
        <p className="nm-lede">
          {crowned !== null
            ? `${plateName(plate)}’s colour is ${crowned.name}, named by u/${crowned.by}.`
            : `The colour of ${plateName(plate)}’s finale. Suggest a name; the most upvoted is crowned at the next plate.`}
        </p>
        <p className="nm-head">
          <span>Leading names</span>
          <span className="nm-closes">{head}</span>
        </p>
        <ol ref={list} className="nm-list">
          {data === null ? (
            <li className="nm-row nm-empty">{failed ? 'Could not load the names' : 'Loading…'}</li>
          ) : rows.length === 0 ? (
            <li className="nm-row nm-empty">{open ? 'No names yet. Be the first.' : 'No names were suggested.'}</li>
          ) : (
            rows.map((r, i) => (
              <li key={r.commentId} className={`nm-row${r.mine ? ' nm-mine' : ''}`}>
                <button className="nm-open" type="button" onClick={() => openPermalink(r.permalink)}>
                  <span className="nm-rank">{r.mine ? '' : String(i + 1)}</span>
                  <Avatar
                    p={{ name: r.by, avatar: r.avatar, disc: r.disc }}
                    className="nm-av"
                    medal={r.commentId === leader ? 1 : null}
                    crown={r.commentId === leader}
                  />
                  <span className="nm-who">
                    <span className="nm-name">{r.name}</span>
                    <span className="nm-by">{r.mine ? 'Your name · posted as a comment' : `u/${r.by}`}</span>
                  </span>
                  <span className="nm-votes">{votes(r.votes)}</span>
                </button>
              </li>
            ))
          )}
        </ol>
        <button
          className="act act-primary nm-go"
          type="button"
          disabled={busy || data === null || !open || mine}
          onClick={(e) => void suggest(e.nativeEvent)}
        >
          {mine ? 'One name per plate' : !open ? head : username === null ? 'Log in to suggest a name' : 'Suggest a name'}
        </button>
      </main>
    </div>
  );
};
