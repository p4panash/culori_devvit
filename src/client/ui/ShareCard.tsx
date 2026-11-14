/**
 * Share (PLAN §2.7, §9.28): a card over the tray with the score line as it
 * will post and two choices, each its own button whose label says what it
 * does. "Comment as u/…" opens Reddit's form for an optional message, then
 * replies under the stickied Results comment as the player; "Share
 * elsewhere" is the native share sheet, with the grid.
 */
import { useEffect, useRef, useState } from 'react';
import type { RunState } from '../../shared/engine/runReducer';
import { MESSAGE_ERRORS, MESSAGE_MAX, checkMessage, plateName, scoreParts, shareLines } from '../../shared/share';
import { api } from '../state/api';
import { askText, askToPostAsUser, openPermalink, shareElsewhere, toast } from '../state/devvit';
import type { Info } from '../state/useGame';
import { reducedMotion } from './motion';

export const ShareCard = ({
  info,
  run,
  onShared,
  onClose,
}: {
  info: Info;
  run: RunState;
  onShared: (permalink: string) => void;
  onClose: () => void;
}) => {
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const { plate } = info;
  const mine = { correct: run.results.map((r) => r.correct), score: run.score, lit: run.lit, ms: run.ms };
  const parts = scoreParts(plate, mine);

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!closing) return;
    const id = setTimeout(onClose, reducedMotion() ? 0 : 180);
    return () => clearTimeout(id);
  }, [closing, onClose]);

  const username = info.user?.username ?? 'you';
  const comment = async (event: MouseEvent) => {
    if (info.shared !== null) {
      openPermalink(info.shared);
      return;
    }
    setBusy(true);
    await askToPostAsUser(event);
    let value = '';
    let problem = '';
    for (;;) {
      const text = await askText({
        title: 'Comment under Results',
        description: problem === '' ? `${parts.join(' · ')}. Add a message if you like.` : problem,
        label: 'Message (optional)',
        helpText: `Up to ${MESSAGE_MAX} characters, no links`,
        value,
        accept: `Comment as u/${username}`,
        required: false,
      });
      if (text === null) break;
      value = text;
      const check = checkMessage(text);
      if (!check.ok) {
        problem = MESSAGE_ERRORS[check.error];
        continue;
      }
      const res = await api.share(text);
      if (!res.ok) {
        toast(res.status === 0 ? 'Could not reach Reddit; try again' : res.message);
        break;
      }
      if (res.data.status === 'rejected') {
        problem = res.data.message;
        continue;
      }
      onShared(res.data.permalink);
      toast(
        res.data.status === 'already'
          ? 'Already shared'
          : res.data.asApp
            ? 'Posted under Results, credited to you'
            : 'Posted under Results'
      );
      setClosing(true);
      break;
    }
    setBusy(false);
  };

  const elsewhere = async () => {
    if (await shareElsewhere(`${plateName(plate)} · Culori`, shareLines(plate, mine).join('\n'))) {
      setClosing(true);
    }
    else toast('Sharing isn’t available here');
  };

  return (
    <div
      className={`tip share${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-label="Share"
    >
      <p className="tip-title">Share your plate</p>
      <p className="share-score" aria-label={parts.join(', ')}>
        {parts.map((part) => {
          const [num = '', ...label] = part.split(' ');
          return (
            <span key={part}>
              <b>{num}</b>
              {label.length > 0 ? ` ${label.join(' ')}` : null}
            </span>
          );
        })}
      </p>
      <p className="share-note">Posts under Results, with a message if you add one.</p>
      <div className="share-acts">
        <button
          ref={first}
          className="act act-primary"
          type="button"
          disabled={busy || closing}
          onClick={(e) => void comment(e.nativeEvent)}
        >
          {info.shared === null ? `Comment as u/${username}` : 'See your comment'}
        </button>
        <button className="act" type="button" disabled={busy || closing} onClick={() => void elsewhere()}>
          Share elsewhere
        </button>
      </div>
      <button className="more" type="button" onClick={() => setClosing(true)}>
        Not now
      </button>
    </div>
  );
};
