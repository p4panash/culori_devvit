/**
 * Flair (PLAN §2.6, M10): the offer, in the result card's place. Asked once,
 * the first time a Sunday plate or a streak tier (10, 30, 100 days) is
 * earned, because the Devvit rules want consent before changing someone's
 * account. "Wear it" applies the flair; "No thanks" is remembered. Either
 * can be changed later from the header menu.
 */
import { useState } from 'react';
import type { FlairView } from '../../shared/api';
import { setFlair } from '../state/flair';
import { CloseIcon } from './RunHeader';

/** The flair as Reddit draws it: a rounded tag beside the name. */
export const FlairChip = ({ flair, big }: { flair: FlairView; big?: boolean }) => (
  <span
    className={big === true ? 'flair-chip is-big' : 'flair-chip'}
    data-fg={flair.fg}
    style={{ '--c': flair.bg }}
  >
    {flair.text}
  </span>
);

export const Flair = ({
  flair,
  username,
  subredditName,
  onDone,
  onClose,
}: {
  flair: FlairView;
  username: string;
  subredditName: string;
  onDone: (flair: FlairView | null) => void;
  onClose: () => void;
}) => {
  const [busy, setBusy] = useState(false);
  const answer = async (on: boolean) => {
    setBusy(true);
    const next = await setFlair(on, subredditName);
    setBusy(false);
    if (next === null) return;
    onDone(next);
    onClose();
  };
  return (
    <section className="flair" aria-label="Your flair">
      <div className="vote-head">
        <h2 className="vote-h">You earned a flair</h2>
        <button className="hd-btn" type="button" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      <p className="flair-preview">
        <span className="flair-user">u/{username}</span>
        <FlairChip flair={flair} big />
      </p>
      <p className="flair-copy">
        Shown beside your name in r/{subredditName}. It grows with each Sunday plate you clear and your best
        streak: 10, 30 and 100 days.
      </p>
      <div className="flair-acts">
        <button className="act act-primary" type="button" disabled={busy} onClick={() => void answer(true)}>
          Wear it
        </button>
        <button className="act" type="button" disabled={busy} onClick={() => void answer(false)}>
          No thanks
        </button>
      </div>
      <p className="flair-foot">You can change this in the menu.</p>
    </section>
  );
};
