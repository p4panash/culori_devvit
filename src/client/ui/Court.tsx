/**
 * Name Court (PLAN §9.42–§9.44): the one naming step on the result card.
 *
 * 1. Spin: today's colours with no crowned name sit on the hue ring; a
 *    marker runs round it and stops on one (reduced motion: it jumps).
 * 2. Hand: five word cards; tap two to make the name, adjective first. One
 *    redraw. The blank card types a name in Reddit's own form instead.
 * 3. Comment as u/you: the name posts as a comment by the player. The
 *    label and the line above it say so before anything is posted. The
 *    most upvoted name per colour is crowned at 09:00 UTC.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CourtView } from '../../shared/api';
import { hexToOklch } from '../../shared/color/oklab';
import { CENTRE, DISC_R, DOT_R, ringPoint } from '../../shared/wheel';
import { cardName, type Card } from '../../shared/deck';
import { NAME_ERRORS, NAME_MAX, checkName } from '../../shared/names';
import { api } from '../state/api';
import { askText, askToPostAsUser, openPermalink, toast } from '../state/devvit';
import { journeyTap } from '../state/journeys';
import { reducedMotion, wait } from './motion';
import { Dot, PickDisc, RingBand, RingSvg } from './HueRing';
import { CloseIcon } from './RunHeader';
import { ringSegments } from './segments';

/** The spin's travel, short (§9.42). */
const SPIN_MS = 1200;
/** Whole turns the marker makes before it settles. */
const TURNS = 2;
/** The ring the colours sit on: mid lightness and chroma, like a round's. */
const SPIN_RING = { l: 0.74, c: 0.12 };
const GLOW = 'ct-glow';

const hueOf = (hex: string): number => hexToOklch(hex).h;

/**
 * Today's unnamed colours as dots on the hue ring, at their own hues, as in
 * a harmony round's reveal. The spin is a marker travelling clockwise
 * (falling hue) round the band and stopping on the chosen dot; the centre
 * then fills with that colour. An SVG with a square viewBox, so it stays a
 * circle in every frame.
 */
const Spin = ({ court, onLanded }: { court: CourtView; onLanded: (c: CourtView) => void }) => {
  const [marker, setMarker] = useState<number | null>(null);
  const [landed, setLanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const segments = useMemo(() => ringSegments(SPIN_RING), []);
  const stops = court.nameable;

  const travel = (to: number) =>
    new Promise<void>((done) => {
      const from = to + TURNS * 360 + 120;
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / SPIN_MS);
        const ease = 1 - (1 - t) ** 3;
        setMarker(from + (to - from) * ease);
        if (t < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });

  const spin = async () => {
    journeyTap('name_spin');
    setBusy(true);
    const res = await api.spin();
    if (!res.ok) {
      setBusy(false);
      toast(res.status === 0 ? 'Could not reach Reddit; try again' : res.message);
      return;
    }
    const hex = res.data.colour;
    if (hex !== null) {
      if (!reducedMotion()) await travel(hueOf(hex));
      else setMarker(hueOf(hex));
      setLanded(hex);
      await wait(reducedMotion() ? 300 : 650);
    }
    onLanded(res.data);
  };

  const at = marker === null ? null : ringPoint(marker);
  return (
    <div className="ct-body ct-spin">
      <p className="ct-lede">Spin for one of today’s colours that has no name yet.</p>
      <div className="ct-ring-box">
        <RingSvg ref={null} glow={GLOW} label="Today’s colours with no name yet">
          <RingBand segments={segments} fog={null} lit />
          <g className="dots">
            {stops.map((hex) => (
              <Dot
                key={hex}
                hue={hueOf(hex)}
                hex={hex}
                glow={GLOW}
                {...(landed === hex ? { className: 'is-placed' } : {})}
              />
            ))}
          </g>
          {at === null ? null : (
            <circle className="ct-marker" cx={at.x} cy={at.y} r={DOT_R + 5} />
          )}
          {landed === null ? (
            <circle className="ct-hub" cx={CENTRE} cy={CENTRE} r={DISC_R} />
          ) : (
            <PickDisc disc={{ kind: 'one', hex: landed }} labelSize={14} />
          )}
        </RingSvg>
      </div>
      <button className="act act-primary ct-go" type="button" disabled={busy} onClick={() => void spin()}>
        Spin
      </button>
    </div>
  );
};

const Hand = ({
  court,
  username,
  onChange,
}: {
  court: CourtView;
  username: string;
  onChange: (c: CourtView) => void;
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
      <button className="more ct-skip" type="button" disabled={busy || court.draw > 0} onClick={() => void redraw()}>
        {court.draw > 0 ? 'Redrawn' : 'Redraw once'}
      </button>
    </div>
  );
};

/** After posting, or when there is nothing left to name. */
const Done = ({ court, onClose }: { court: CourtView; onClose: () => void }) => {
  const mine = court.mine;
  if (mine === null) {
    return (
      <div className="ct-body ct-done">
        <p className="ct-lede">
          {!court.open ? NAME_ERRORS.closed : 'Every colour today already has a name. See them in the Colour Atlas.'}
        </p>
        <button className="act ct-go" type="button" onClick={onClose}>
          Close
        </button>
      </div>
    );
  }
  return (
    <div className="ct-body ct-done">
      <span className="ct-dot ct-dot-big" style={{ '--c': mine.hex }} aria-hidden="true" />
      <p className="ct-big">{mine.name}</p>
      <p className="ct-lede">
        {mine.crowned
          ? 'Crowned. It is in the Colour Atlas with your name.'
          : 'Posted as your comment. The most upvoted name for this colour is crowned at 09:00 UTC and goes in the Colour Atlas with your name.'}
      </p>
      <button className="act act-primary ct-go" type="button" onClick={() => openPermalink(mine.permalink)}>
        See your comment
      </button>
      <button className="more ct-skip" type="button" onClick={onClose}>
        Close
      </button>
    </div>
  );
};

export const Court = ({ username, onClose }: { username: string; onClose: () => void }) => {
  const [court, setCourt] = useState<CourtView | null>(null);
  const [failed, setFailed] = useState(false);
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

  const naming = court !== null && court.open && court.mine === null && court.nameable.length > 0;
  const phase = court === null ? 'loading' : !naming ? 'done' : court.colour === null ? 'spin' : 'hand';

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
          <Spin court={court} onLanded={setCourt} />
        ) : phase === 'hand' ? (
          <Hand court={court} username={username} onChange={setCourt} />
        ) : (
          <Done court={court} onClose={onClose} />
        )}
      </div>
    </div>
  );
};
