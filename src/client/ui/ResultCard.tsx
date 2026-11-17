/**
 * The result card (PLAN §2.8, §9.13, §9.15): today's twelve windows lighting
 * in order (a button: Today's colours by name, HANDOFF §1A), then the score as a sticker with `10/12 in 1:48` and the streak
 * (and, on a won Sunday, the week's trophy as its last line). One result
 * line, the Leaderboard row (top three avatars, your rank; §9.32), the
 * finale share and countdown, then Comment your score (Reddit's form,
 * §9.31) with a share icon beside it and Name a colour (Name Court,
 * §9.42). Every button keeps its label on one line.
 * It is also the played state on a later visit, with the countdown.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { BoardResponse, RunView } from '../../shared/api';
import { FINALE_SLOT, ROUND_COUNT } from '../../shared/config';
import { plateColours } from '../../shared/court';
import { resultLine } from '../../shared/lines';
import type { RunState } from '../../shared/engine/runReducer';
import type { Plate } from '../../shared/types';
import { api } from '../state/api';
import { askLogin, openPermalink } from '../state/devvit';
import { journeyTap } from '../state/journeys';
import type { Info } from '../state/useGame';
import { Avatar, ChevronIcon, ShapeGlyph, ShareIcon } from './bits';
import { Colours } from './Colours';
import { commentScore, shareScore } from './commentScore';
import { SHAPE_NAME, clockText, countdownText, fmt, ordinal } from './copy';

const answerHex = (plate: Plate, i: number): string => {
  const r = plate.rounds[i];
  return r?.choices[r.answer]?.hex ?? '#000000';
};

const useNow = (every: number): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
};

/** Today's board once, for the standing line and the streak. */
const useToday = (): BoardResponse | null => {
  const [board, setBoard] = useState<BoardResponse | null>(null);
  useEffect(() => {
    let live = true;
    void api.board('today').then((res) => {
      if (live && res.ok) setBoard(res.data);
    });
    return () => {
      live = false;
    };
  }, []);
  return board;
};

/** The leaderboard row's rank: `41st of 1,204`, or how many played. */
const rankText = (b: BoardResponse, loggedIn: boolean): string => {
  const rank = b.you?.rank ?? null;
  if (loggedIn && rank !== null) return `${ordinal(rank)} of ${fmt(b.of)}`;
  if (loggedIn) return 'Not ranked';
  return `${fmt(b.of)} played`;
};

const finaleText = (b: BoardResponse): string | null => {
  const fin = b.finale;
  if (fin === null || fin.n === 0) return null;
  return `${Math.round((100 * fin.correct) / fin.n)}% got the finale`;
};

export const ResultCard = ({
  info,
  run,
  serverRun,
  boardOpen,
  board,
  onBoard,
  onName,
  onShared,
}: {
  info: Info;
  run: RunState;
  serverRun: RunView | null;
  /** True while the wide board occupies the card's half (PLAN §9.15). */
  boardOpen: boolean;
  /** The wide board, drawn in the card's place when open. */
  board: ReactNode;
  onBoard: () => void;
  /** Opens Name Court (PLAN §9.42). */
  onName: () => void;
  onShared: (permalink: string) => void;
}) => {
  const [busy, setBusy] = useState(false);
  const [colours, setColours] = useState(false);
  const { plate } = info;
  const loggedIn = info.user !== null;
  const today = useToday();
  const now = useNow(1000);
  const left = info.closesAt - now;

  const streak = today?.you?.streak ?? info.streak?.current ?? null;
  const finaleLit = run.results[FINALE_SLOT - 1]?.correct ?? false;
  const boss = plate.weekday === 6 && loggedIn && serverRun?.onTime === true;
  const trophy = serverRun?.trophy ?? null;
  const top = today?.rows.slice(0, 3) ?? [];
  const finale = today === null ? null : finaleText(today);
  /** The button's dot: today's colours as a tiny wheel, Name Court's spin. */
  const wheel = `conic-gradient(${plateColours(plate).join(', ')})`;

  const comment = async (event: Event) => {
    if (info.shared !== null) {
      openPermalink(info.shared);
      return;
    }
    setBusy(true);
    const permalink = await commentScore(event, info, run);
    setBusy(false);
    if (permalink !== null) onShared(permalink);
  };

  const card = (
    <section className="stage stage-result">
      <button
        className="windows"
        type="button"
        aria-label={`${run.lit} of ${ROUND_COUNT} lit. Today’s colours`}
        onClick={() => {
          journeyTap('colours_open');
          setColours(true);
        }}
      >
        {run.results.map((res, i) => (
          <span
            key={i}
            className="win"
            data-lit={res.correct ? '1' : '0'}
            style={{ '--c': answerHex(plate, i), '--i': i }}
          />
        ))}
      </button>
      <div className="sticker">
        <span className="big">{fmt(run.score)}</span>
        <span className="sub">
          <span className="sub-lit">
            {run.lit}/{ROUND_COUNT} in {clockText(run.ms)}
          </span>
          {streak === null ? null : <span className="sub-streak">Streak {streak}</span>}
        </span>
        {boss && trophy !== null ? (
          <span className="sub-trophy" style={{ '--c': trophy.hex }}>
            <ShapeGlyph shape={trophy.shape} size={20} />
            {SHAPE_NAME[trophy.shape]} trophy
          </span>
        ) : boss && !finaleLit ? (
          <span className="sub-trophy is-empty" aria-label="Boss missed">
            <ShapeGlyph shape={plate.shape} size={20} />
          </span>
        ) : null}
      </div>
      <p className="line">{resultLine(plate.number, run.lit)}</p>
      <button
        className="standing"
        type="button"
        onClick={onBoard}
        disabled={today === null}
      >
        <span className="avatars">
          {top.map((p) => (
            <Avatar key={`${p.rank}:${p.name}`} p={p} className="av" />
          ))}
        </span>
        <span className="standing-t">
          <b>Leaderboard</b>
          {today === null ? null : ` · ${rankText(today, loggedIn)}`}
        </span>
        <ChevronIcon />
      </button>
      {finale === null ? null : <p className="finale">{finale}</p>}
      <p className="countdown" aria-label="Time to the next plate">
        {left > 0 ? `Next plate in ${countdownText(left)}` : 'The next plate is up'}
      </p>
    </section>
  );

  return (
    <main className="body body-result">
      {boardOpen ? (
        board
      ) : colours ? (
        <Colours
          plate={plate}
          run={run}
          onClose={() => setColours(false)}
        />
      ) : (
        card
      )}
      <section className="tray tray-result">
        {loggedIn ? (
          <div className="actions">
            <div className="act-row">
              <button
                className="act act-primary"
                type="button"
                disabled={busy}
                onClick={(e) => void comment(e.nativeEvent)}
              >
                {info.shared === null ? 'Comment your score' : 'See your comment'}
              </button>
              <button
                className="act act-icon"
                type="button"
                aria-label="Share elsewhere"
                title="Share elsewhere"
                disabled={busy}
                onClick={() => {
                  journeyTap('share_sheet');
                  void shareScore(info, run);
                }}
              >
                <ShareIcon />
              </button>
            </div>
            <button className="act act-name" type="button" onClick={onName}>
              <span className="act-swatch act-wheel" style={{ '--c': plate.featured, '--w': wheel }} />
              Name a colour
            </button>
          </div>
        ) : (
          <div className="actions actions-one">
            <button className="act act-primary" type="button" onClick={askLogin}>
              Log in to keep your streak
            </button>
          </div>
        )}
      </section>
    </main>
  );
};
