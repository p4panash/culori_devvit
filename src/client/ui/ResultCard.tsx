/**
 * The result card (PLAN §2.8, §9.13, §9.15): today's sixteen windows lighting
 * in order, then the score as a sticker with `14/16 in 1:48` and the streak
 * (and, on a Sunday, the boss: beaten, with its bonus, or missed). One result
 * line, the Leaderboard row (top three avatars, your rank; §9.32), the
 * finale share and countdown, then Comment your score (Reddit's form,
 * §9.31) with a share icon beside it and "Name a colour, win a crown",
 * which spins the hue ring for one of the colours you got right and
 * names it (§9.47). Once a flair is earned and not yet asked, "Wear it
 * as flair" takes the finale line's place (M10). Every button keeps its
 * label on one line.
 * It is also the played state on a later visit, with the countdown.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { BoardResponse, RunView } from '../../shared/api';
import type { RunState } from '../../shared/engine/runReducer';
import { isBossDay } from '../../shared/engine/scoring';
import type { Plate } from '../../shared/types';
import { api } from '../state/api';
import { askLogin, openPermalink } from '../state/devvit';
import { THEMES } from '../../shared/themes';
import { journeyTap } from '../state/journeys';
import type { Info } from '../state/useGame';
import {
  Avatar,
  ChevronIcon,
  CrownIcon,
  FreeIcon,
  ShapeGlyph,
  ShareIcon,
} from './bits';
import { Naming } from './Naming';
import { commentScore, shareScore } from './commentScore';
import { SCORING } from '../../shared/config';
import { clockText, countdownText, fmt, ordinal } from './copy';
import { Vote } from './Vote';
import { Flair, FlairChip } from './Flair';
import type { FlairView } from '../../shared/api';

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

/** The vote line's dots: the first colour of the first four themes. */
const VOTE_DOTS: readonly string[] = THEMES.slice(0, 4).flatMap((t) =>
  t.colours[0] === undefined ? [] : [t.colours[0].hex]
);

const finaleText = (b: BoardResponse): string | null => {
  const fin = b.finale;
  if (fin === null || fin.n === 0) return null;
  return `${Math.round((100 * fin.correct) / fin.n)}% got the finale`;
};

export const ResultCard = ({
  info,
  run,
  serverRun,
  sideOpen,
  side,
  onBoard,
  onCloseSide,
  onFree,
  onShared,
  onFlair,
}: {
  info: Info;
  run: RunState;
  serverRun: RunView | null;
  /**
   * True while the leaderboard or Named colours occupies the card's place
   * (PLAN §9.15, §9.72).
   */
  sideOpen: boolean;
  /** That panel, drawn in the card's place when open. */
  side: ReactNode;
  /** The standing row: opens the leaderboard, or closes it. */
  onBoard: () => void;
  onCloseSide: () => void;
  /** Free play (§9.72): unlimited, unscored rounds. */
  onFree: () => void;
  onShared: (permalink: string) => void;
  /** The flair as the server reports it after this run (M10). */
  onFlair: (flair: FlairView | null) => void;
}) => {
  const [busy, setBusy] = useState(false);
  const [naming, setNaming] = useState(false);
  const [voting, setVoting] = useState(false);
  const [flairing, setFlairing] = useState(false);
  const { plate } = info;
  const loggedIn = info.user !== null;
  const today = useToday();
  const now = useNow(1000);
  const left = info.closesAt - now;

  const streak = today?.you?.streak ?? info.streak?.current ?? null;
  const total = plate.rounds.length;
  const finaleLit = run.results[total - 1]?.correct ?? false;
  const boss = isBossDay(plate) && loggedIn && serverRun?.onTime === true;
  // Finished after the plate closed: kept, but on no board and no streak (§9.35, §9.72).
  const late = loggedIn && serverRun?.done === true && !serverRun.onTime;
  const top = today?.rows.slice(0, 3) ?? [];
  const finale = today === null ? null : finaleText(today);
  const vote = info.vote;
  // A finish can earn a flair: ask the server once the run is in (M10).
  const synced = serverRun?.done === true;
  useEffect(() => {
    if (!loggedIn || !synced) return;
    let live = true;
    void api.flair().then((res) => {
      if (live && res.ok) onFlair(res.data.flair);
    });
    return () => {
      live = false;
    };
  }, [loggedIn, synced, onFlair]);
  const offer = info.flair?.state === 'unasked' ? info.flair : null;

  const openVote = () => {
    if (!loggedIn) {
      askLogin();
      return;
    }
    journeyTap('vote_open', 'card');
    if (sideOpen) onCloseSide();
    setNaming(false);
    setFlairing(false);
    setVoting(true);
  };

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

  const freeButton = (
    <button
      className="act act-free"
      type="button"
      onClick={() => {
        journeyTap('free_play', 'card');
        onFree();
      }}
    >
      <FreeIcon />
      Free play
    </button>
  );

  const card = (
    <section className="stage stage-result">
      <div className="res-hero">
        <div
          className="windows"
          role="img"
          aria-label={`${run.lit} of ${total} lit`}
          style={{ '--rows': Math.ceil(total / 4) }}
        >
          {run.results.map((res, i) => (
            <span
              key={i}
              className="win"
              data-lit={res.correct ? '1' : '0'}
              style={{ '--c': answerHex(plate, i), '--i': i }}
            />
          ))}
        </div>
        <div className="sticker">
          <span className="big">{fmt(run.score)}</span>
          {/* One row: lit and time, streak, and on a Sunday its glyph (§9.76). */}
          <span className="sub">
            <span className="sub-lit">
              {run.lit}/{total} in {clockText(run.ms)}
            </span>
            {streak === null ? null : (
              <span className="sub-streak">Streak {streak}</span>
            )}
            {boss && finaleLit ? (
              <span className="sub-trophy" style={{ '--c': plate.featured }}>
                <ShapeGlyph shape={plate.shape} size={18} />
                Sunday plate +{SCORING.bossBonus}
              </span>
            ) : boss && !finaleLit ? (
              <span
                className="sub-trophy is-empty"
                aria-label="Sunday plate missed"
              >
                <ShapeGlyph shape={plate.shape} size={18} />
              </span>
            ) : null}
          </span>
        </div>
      </div>
      {/* The anchor row: beside a wide card it lines up with Comment your score (§9.78). */}
      <button
        className="standing"
        type="button"
        onClick={onBoard}
        disabled={today === null}
      >
        <span className="avatars">
          {top.map((p) => (
            <Avatar
              key={`${p.rank}:${p.name}`}
              p={p}
              className="av"
              initial={false}
            />
          ))}
        </span>
        <span className="standing-t">
          <b>Leaderboard</b>
          {late
            ? ' · Late, not ranked'
            : today === null
              ? null
              : ` · ${rankText(today, loggedIn)}`}
        </span>
        <ChevronIcon />
      </button>
      <div className="res-foot">
        {offer !== null ? (
          // Asked once, in the finale line's place, until answered (M10).
          <button
            className="flair-line"
            type="button"
            onClick={() => {
              if (sideOpen) onCloseSide();
              setNaming(false);
              setVoting(false);
              setFlairing(true);
            }}
          >
            <FlairChip flair={offer} />
            <span className="flair-ask">
              Wear it<span className="flair-ask-long"> as flair</span>
            </span>
            <ChevronIcon />
          </button>
        ) : null}
        {/* The footer: one quiet line, the finale's share and the countdown (§9.76). */}
        <p className="res-meta">
          {offer !== null || finale === null ? null : (
            <>
              <span className="finale">{finale}</span>
              <span className="res-dot" aria-hidden="true">
                ·
              </span>
            </>
          )}
          <span className="countdown" aria-label="Time to the next plate">
            {left > 0
              ? `Next plate in ${countdownText(left)}`
              : 'The next plate is up'}
          </span>
        </p>
      </div>
    </section>
  );

  return (
    <main className="body body-result">
      {sideOpen ? (
        side
      ) : flairing && offer !== null && info.user !== null ? (
        <Flair
          flair={offer}
          username={info.user.username}
          subredditName={info.subredditName}
          onDone={onFlair}
          onClose={() => setFlairing(false)}
        />
      ) : voting && vote !== null ? (
        <Vote
          monday={vote.monday}
          loggedIn={loggedIn}
          onClose={() => setVoting(false)}
        />
      ) : naming && info.user !== null ? (
        <Naming
          username={info.user.username}
          synced={serverRun?.done === true}
          onClose={() => setNaming(false)}
        />
      ) : (
        card
      )}
      {/* With a panel in the card's place, short posts drop Free play to give it room (§9.76). */}
      <section
        className={`tray tray-result${sideOpen || naming || voting || flairing ? ' has-panel' : ''}`}
      >
        {loggedIn ? (
          <div className="actions">
            <div className="act-top">
              {freeButton}
              <div className="act-pair" data-n={vote === null ? 1 : 2}>
                <button
                  className="act act-name"
                  type="button"
                  onClick={() => {
                    journeyTap('names_open');
                    if (sideOpen) onCloseSide();
                    setVoting(false);
                    setFlairing(false);
                    setNaming(true);
                  }}
                >
                  <CrownIcon className="act-crown" />
                  <span className="ct-long">Name a colour, win a crown</span>
                  <span className="ct-short" aria-hidden="true">
                    Name it, win a crown
                  </span>
                  <span className="pair-short" aria-hidden="true">
                    Name a colour
                  </span>
                </button>
                {vote === null ? null : (
                  // Thursday to Sunday, for every finisher whatever the score (§9.61, §9.62, §9.73).
                  <button
                    className="act act-vote"
                    type="button"
                    onClick={openVote}
                  >
                    <span className="vote-dots" aria-hidden="true">
                      {VOTE_DOTS.map((hex) => (
                        <i key={hex} style={{ background: hex }} />
                      ))}
                    </span>
                    <span className="pair-long">
                      {vote.status === 'locked'
                        ? "See next week's colours"
                        : "Vote next week's colours"}
                    </span>
                    <span className="pair-short" aria-hidden="true">
                      {vote.status === 'locked'
                        ? 'Next week'
                        : 'Vote next week'}
                    </span>
                  </button>
                )}
              </div>
            </div>
            {/* Comment your score last, at the bottom of the tray (§9.74). */}
            <div className="act-row">
              <button
                className="act act-primary"
                type="button"
                disabled={busy}
                onClick={(e) => void comment(e.nativeEvent)}
              >
                {info.shared === null
                  ? 'Comment your score'
                  : 'See your comment'}
              </button>
              <button
                className="act act-icon"
                type="button"
                aria-label="Share elsewhere"
                title="Share elsewhere"
                disabled={busy}
                onClick={() => {
                  journeyTap('share_sheet');
                  void shareScore(info);
                }}
              >
                <ShareIcon />
              </button>
            </div>
          </div>
        ) : (
          <div className="actions actions-one">
            <div className="act-top">{freeButton}</div>
            <button
              className="act act-primary act-anchor"
              type="button"
              onClick={askLogin}
            >
              Log in to keep your streak
            </button>
          </div>
        )}
      </section>
    </main>
  );
};
