/**
 * Name Court (PLAN §9.42, §9.43): the one naming step on the result card.
 *
 * 1. Spin: the wheel of today's colours with no crowned name turns and
 *    lands on one (reduced motion: it is simply there).
 * 2. Hand: five word cards; tap two to make the name, adjective first. One
 *    redraw. The blank card types a name in Reddit's own form instead.
 * 3. Comment as u/you: the name posts as a comment by the player. The
 *    label and the line above it say so before anything is posted.
 * 4. Three duels, "Which fits?", each answered with the share of earlier
 *    judges who agreed. Open to everyone who finished: "Skip to duels"
 *    leaves naming out (Devvit's rules: commenting never gates anything).
 */
import { useEffect, useRef, useState } from 'react';
import type { CourtView, DuelView } from '../../shared/api';
import { agreementText } from '../../shared/court';
import { cardName, type Card } from '../../shared/deck';
import { NAME_ERRORS, NAME_MAX, checkName } from '../../shared/names';
import { api } from '../state/api';
import { askText, askToPostAsUser, toast } from '../state/devvit';
import { journeyTap } from '../state/journeys';
import { reducedMotion, wait } from './motion';
import { CloseIcon } from './RunHeader';

/** The spin's turn, short (§9.42). */
const SPIN_MS = 1200;
const TURNS = 3;

const wheelOf = (hexes: readonly string[]): string => {
  const step = 360 / Math.max(1, hexes.length);
  return `conic-gradient(${hexes.map((h, i) => `${h} ${i * step}deg ${(i + 1) * step}deg`).join(', ')})`;
};

/** The rotation that brings colour `i` of `n` under the pointer at the top. */
const landing = (i: number, n: number): number => TURNS * 360 + 360 - ((i + 0.5) * 360) / n;

const Spin = ({
  court,
  onLanded,
  onSkip,
}: {
  court: CourtView;
  onLanded: (c: CourtView) => void;
  onSkip: () => void;
}) => {
  const [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false);
  const stops = court.nameable;
  const spin = async () => {
    journeyTap('name_spin');
    setBusy(true);
    const res = await api.spin();
    if (!res.ok) {
      setBusy(false);
      toast(res.status === 0 ? 'Could not reach Reddit; try again' : res.message);
      return;
    }
    const i = res.data.colour === null ? -1 : stops.indexOf(res.data.colour);
    if (i >= 0 && !reducedMotion()) {
      setTurn(landing(i, stops.length));
      await wait(SPIN_MS + 150);
    }
    onLanded(res.data);
  };
  return (
    <div className="ct-body ct-spin">
      <p className="ct-lede">Spin for one of today’s colours that has no name yet.</p>
      <div className="ct-wheel-box">
        <span className="ct-pointer" aria-hidden="true" />
        <div
          className="ct-wheel"
          aria-hidden="true"
          style={{ background: wheelOf(stops), transform: `rotate(${turn}deg)` }}
        />
        <span className="ct-hub" aria-hidden="true" />
      </div>
      <button className="act act-primary ct-go" type="button" disabled={busy} onClick={() => void spin()}>
        Spin
      </button>
      <button className="more ct-skip" type="button" disabled={busy} onClick={onSkip}>
        Skip to the duels
      </button>
    </div>
  );
};

const Hand = ({
  court,
  username,
  onChange,
  onSkip,
}: {
  court: CourtView;
  username: string;
  onChange: (c: CourtView) => void;
  onSkip: () => void;
}) => {
  const [picked, setPicked] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const hex = court.colour ?? '#000000';
  const [a, b] = picked;
  const name = a !== undefined && b !== undefined ? cardName(a, b) : null;

  const tap = (c: Card) => {
    setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c].slice(-2)));
  };

  const posted = (res: Awaited<ReturnType<typeof api.nameColour>>, source: 'cards' | 'typed'): string | null => {
    if (!res.ok) {
      toast(res.status === 0 ? 'Could not reach Reddit; try again' : res.message);
      return null;
    }
    if (res.data.status === 'rejected') return res.data.message;
    journeyTap('name_submit', source);
    toast(res.data.asApp ? 'Posted as a comment, credited to you' : 'Posted as a comment');
    onChange(res.data.court);
    return null;
  };

  const comment = async (event: MouseEvent) => {
    if (a === undefined || b === undefined) return;
    setBusy(true);
    await askToPostAsUser(event);
    const problem = posted(await api.nameColour({ source: 'cards', cards: [a.word, b.word] }), 'cards');
    if (problem !== null) toast(problem);
    setBusy(false);
  };

  /** The blank card: today's typed path, in Reddit's form (§9.28). */
  const type = async (event: MouseEvent) => {
    setBusy(true);
    await askToPostAsUser(event);
    let value = '';
    let problem = '';
    for (;;) {
      const text = await askText({
        title: `Name ${hex.toUpperCase()}`,
        description:
          problem === ''
            ? 'Your name posts as a comment by you on this post. Names are crowned at 09:00 UTC.'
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
      const res = await api.nameColour({ source: 'typed', name: check.name });
      const message = posted(res, 'typed');
      if (message === null) break;
      if (message === NAME_ERRORS.once || message === NAME_ERRORS.closed) {
        toast(message);
        break;
      }
      problem = message;
    }
    setBusy(false);
  };

  const redraw = async () => {
    setBusy(true);
    const res = await api.redraw();
    setBusy(false);
    if (res.ok) {
      setPicked([]);
      onChange(res.data);
    } else toast(res.message);
  };

  return (
    <div className="ct-body ct-hand">
      <div className="ct-colour">
        <span className="ct-dot" style={{ '--c': hex }} aria-hidden="true" />
        <span className="ct-colour-t">
          <b>Name this colour</b>
          <span className="ct-hex">{hex.toUpperCase()}</span>
        </span>
      </div>
      <p className={`ct-name${name === null ? ' is-empty' : ''}`} aria-live="polite">
        {name ?? 'Pick two cards'}
      </p>
      <div className="ct-cards" role="group" aria-label="Your cards">
        {court.hand.map((c) => (
          <button
            key={c.word}
            className="ct-card"
            type="button"
            aria-pressed={picked.includes(c)}
            disabled={busy}
            onClick={() => tap(c)}
          >
            {c.word}
          </button>
        ))}
        <button
          className="ct-card ct-blank"
          type="button"
          disabled={busy}
          aria-label="Type a name"
          onClick={(e) => void type(e.nativeEvent)}
        >
          <span className="ct-long">Type a name</span>
          <span className="ct-short" aria-hidden="true">
            Type one
          </span>
        </button>
      </div>
      <p className="ct-note">Posts as a comment by u/{username} on this post</p>
      <button
        className="act act-primary ct-go"
        type="button"
        disabled={busy || name === null}
        onClick={(e) => void comment(e.nativeEvent)}
      >
        Comment as u/{username}
      </button>
      <div className="ct-links">
        <button className="more" type="button" disabled={busy || court.draw > 0} onClick={() => void redraw()}>
          {court.draw > 0 ? 'Redrawn' : 'Redraw once'}
        </button>
        <button className="more" type="button" onClick={onSkip}>
          Skip to the duels
        </button>
      </div>
    </div>
  );
};

const DuelCard = ({ d, busy, onVote }: { d: DuelView; busy: boolean; onVote: (pick: 0 | 1) => void }) => (
  <>
    <div className="ct-swatch" style={{ '--c': d.hex }} aria-label={`The colour ${d.hex}`} />
    <p className="ct-ask">Which fits?</p>
    <div className="ct-sides">
      {d.sides.map((s, i) => (
        <button
          key={i}
          className="ct-side"
          type="button"
          aria-pressed={d.vote === i}
          data-other={d.vote !== null && d.vote !== i ? '1' : '0'}
          disabled={busy || d.vote !== null}
          onClick={() => onVote(i === 0 ? 0 : 1)}
        >
          <span className="ct-side-name">{s.name}</span>
          <span className="ct-side-by">{s.by === null ? 'Palette name' : `u/${s.by}`}</span>
        </button>
      ))}
    </div>
  </>
);

const Duels = ({ court, onChange, onClose }: { court: CourtView; onChange: (c: CourtView) => void; onClose: () => void }) => {
  const firstOpen = court.duels.findIndex((d) => d.vote === null);
  const [pos, setPos] = useState(firstOpen === -1 ? court.duels.length : firstOpen);
  const [busy, setBusy] = useState(false);
  const d = court.duels[pos];
  const mine = court.mine;

  const vote = async (pick: 0 | 1) => {
    journeyTap('duel_vote', `d${pos + 1}`);
    setBusy(true);
    const res = await api.vote(pos, pick);
    setBusy(false);
    if (res.ok) onChange(res.data);
    else toast(res.status === 0 ? 'Could not reach Reddit; try again' : res.message);
  };

  if (d !== undefined) {
    const last = pos + 1 >= court.duelsMax;
    return (
      <div className="ct-body ct-duel">
        <p className="ct-step">
          Duel {pos + 1} of {court.duelsMax}
        </p>
        <DuelCard d={d} busy={busy} onVote={(p) => void vote(p)} />
        <p className="ct-agree" aria-live="polite">
          {d.agreement === null ? ' ' : agreementText(d.agreement)}
        </p>
        <button
          className="act act-primary ct-go"
          type="button"
          disabled={d.vote === null}
          onClick={() => setPos(pos + 1)}
        >
          {last ? 'Done' : 'Next duel'}
        </button>
      </div>
    );
  }

  const judged = court.duels.filter((x) => x.vote !== null).length;
  const done = judged >= court.duelsMax;
  return (
    <div className="ct-body ct-done">
      <p className="ct-big">{done ? 'Duels judged' : court.open ? 'No duels yet' : 'Closed'}</p>
      <p className="ct-lede">
        {!done && court.open ? (
          'Nobody else has a name in yet. Try again later.'
        ) : !done ? (
          NAME_ERRORS.closed
        ) : mine === null ? (
          'Thanks. Names are crowned at 09:00 UTC; see them in the Colour Atlas.'
        ) : (
          <>
            Your <em>{mine.name}</em> is in other players’ duels now. Its record shows on
            tomorrow’s start screen.
          </>
        )}
      </p>
      <button className="act ct-go" type="button" onClick={onClose}>
        Close
      </button>
    </div>
  );
};

export const Court = ({ username, onClose }: { username: string; onClose: () => void }) => {
  const [court, setCourt] = useState<CourtView | null>(null);
  const [failed, setFailed] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void api.court().then((res) => {
      if (!live) return;
      if (res.ok) setCourt(res.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const naming =
    court !== null && court.open && court.mine === null && !skipped && court.nameable.length > 0;
  const phase = court === null ? 'loading' : !naming ? 'duels' : court.colour === null ? 'spin' : 'hand';

  useEffect(() => {
    if (reducedMotion() || phase === 'loading') return;
    body.current?.firstElementChild?.animate(
      [
        { opacity: 0, translate: '0 10px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 280, easing: 'cubic-bezier(.2,.9,.3,1)' }
    );
  }, [phase]);

  return (
    <div className="panel panel-under" aria-label="Name Court">
      <header className="hd hd-board">
        <span className="lb-title">Name Court</span>
        <span className="hd-gap" />
        <button className="hd-btn" type="button" aria-label="Close Name Court" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      <div ref={body} className="ct" data-phase={phase}>
        {court === null ? (
          <p className="ct-lede ct-body">{failed ? 'Could not open Name Court' : 'Loading…'}</p>
        ) : phase === 'spin' ? (
          <Spin court={court} onLanded={setCourt} onSkip={() => setSkipped(true)} />
        ) : phase === 'hand' ? (
          <Hand court={court} username={username} onChange={setCourt} onSkip={() => setSkipped(true)} />
        ) : (
          <Duels court={court} onChange={setCourt} onClose={onClose} />
        )}
      </div>
    </div>
  );
};
