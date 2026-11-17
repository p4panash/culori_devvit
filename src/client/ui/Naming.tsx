/**
 * Naming (PLAN §9.47), opened from "Name a colour, win a crown" in the
 * card's place. The spin lands on one of the colours you got right (missed
 * ones aren't on the wheel); **Name** opens Reddit's own form, one text box,
 * posted as your comment. If the colour already has a crown, the line under
 * the wheel and the form say how many upvotes it has, which yours must beat
 * by 09:00 UTC. One name per plate; after it, the panel shows your name.
 */
import { useEffect, useState } from 'react';
import type { CourtView } from '../../shared/api';
import { NAME_ERRORS, NAME_MAX, checkName } from '../../shared/names';
import { api } from '../state/api';
import { askText, askToPostAsUser, openPermalink, toast } from '../state/devvit';
import { journeyTap } from '../state/journeys';
import { CloseIcon } from './RunHeader';
import { Spin } from './Spin';

const upvotes = (n: number): string => `${n} ${n === 1 ? 'upvote' : 'upvotes'}`;

export const Naming = ({
  username,
  synced,
  onClose,
}: {
  username: string;
  /** The server has every pick: until then naming isn't open there. */
  synced: boolean;
  onClose: () => void;
}) => {
  const [court, setCourt] = useState<CourtView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!synced) return;
    let live = true;
    void api.court().then((res) => {
      if (!live) return;
      if (res.ok) setCourt(res.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [synced]);

  const colour = court?.colour ?? null;
  const landed = court?.colours.find((c) => c.hex === colour) ?? null;
  const crown = landed?.crown ?? null;
  const pool = landed?.pool ?? null;
  const current =
    crown !== null
      ? { name: crown.name, line: `${upvotes(crown.votes)} to beat · u/${crown.by}`, crowned: true }
      : pool === null
        ? null
        : pool.near
          ? { name: `≈ ${pool.name}`, line: 'The nearest named colour. Give it its own.', crowned: false }
          : { name: pool.name, line: 'Its name today. Yours can take its place.', crowned: false };
  const stops = court?.colours.filter((c) => c.lit).map((c) => c.hex) ?? [];
  const mine = court?.mine ?? null;

  const name = async (event: MouseEvent, hex: string) => {
    setBusy(true);
    await askToPostAsUser(event);
    let value = '';
    let problem = '';
    for (;;) {
      const text = await askText({
        title: `Name ${hex}`,
        description:
          problem !== ''
            ? problem
            : crown === null
              ? 'Posts as a comment by you on this post. The most upvoted name is crowned at 09:00 UTC and goes in the Colour Atlas.'
              : `Crowned now: ${crown.name}, by u/${crown.by}, ${upvotes(crown.votes)}. Posts as a comment by you; it takes the crown at 09:00 UTC with more upvotes.`,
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
      const res = await api.nameColour({ hex, name: check.name });
      if (!res.ok) {
        toast(res.status === 0 ? 'Could not reach Reddit; try again' : res.message);
        break;
      }
      if (res.data.status === 'rejected') {
        const m = res.data.message;
        if (m === NAME_ERRORS.once || m === NAME_ERRORS.closed || m === NAME_ERRORS.spun) {
          toast(m);
          break;
        }
        problem = m;
        continue;
      }
      journeyTap('name_submit', crown === null ? 'new' : 'challenge');
      toast(res.data.asApp ? 'Posted as a comment, credited to you' : 'Posted as a comment');
      setCourt(res.data.court);
      break;
    }
    setBusy(false);
  };

  const body = (() => {
    if (court === null) {
      return <p className="naming-note">{failed ? 'Could not open naming' : 'Loading…'}</p>;
    }
    if (mine !== null) {
      return (
        <div className="naming-done">
          <span className="naming-dot" style={{ '--c': mine.hex }} aria-hidden="true" />
          <p className="naming-big">{mine.name}</p>
          <p className="naming-note">
            {mine.crowned
              ? 'Crowned. It is in the Colour Atlas with your name.'
              : 'Posted as your comment. The most upvoted name for this colour is crowned at 09:00 UTC and goes in the Colour Atlas with your name.'}
          </p>
          <button className="act act-primary naming-go" type="button" onClick={() => openPermalink(mine.permalink)}>
            See your comment
          </button>
        </div>
      );
    }
    if (!court.open || colour === null) {
      return (
        <p className="naming-note">
          {!court.open ? NAME_ERRORS.closed : 'Nothing to name today: the spin needs a colour you got right.'}
        </p>
      );
    }
    return (
      <Spin
        stops={stops}
        colour={colour}
        current={current}
        busy={busy}
        onName={(e) => void name(e, colour)}
      />
    );
  })();

  return (
    <section className="stage naming" aria-label="Name a colour">
      <div className="naming-head">
        <span className="lb-title">Name a colour</span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Close naming" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      {body}
    </section>
  );
};
