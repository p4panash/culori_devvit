/**
 * One game UI in two sizes (PLAN §3.1, §5.2): the same App is mounted by the
 * inline entry (default) and the expanded one. M4 is the run loop; the start
 * screen and result card here are placeholders until M5.
 */
import { useRef, type MouseEvent, type ReactNode } from 'react';
import { GAME_NAME, ROUND_COUNT } from '../../shared/config';
import { runClockMs } from '../../shared/engine/runReducer';
import { scoreRun } from '../../shared/engine/scoring';
import type { Plate } from '../../shared/types';
import type { InitResponse } from '../../shared/api';
import type { ApiResult } from '../state/api';
import { toast, type ViewMode } from '../state/devvit';
import { useGame, type Game } from '../state/useGame';
import { clockText, dateLabel, fmt, plateLabel, plateTitle } from './copy';
import { HarmonyStage } from './HarmonyStage';
import { MatchStage } from './MatchStage';
import { HeaderControls, RunHeader, type Pip } from './RunHeader';

const answerHex = (plate: Plate, i: number): string => {
  const r = plate.rounds[i];
  return r?.choices[r.answer]?.hex ?? '#000000';
};

const pipsFor = (game: Game, plate: Plate): Pip[] =>
  Array.from({ length: ROUND_COUNT }, (_, i) => {
    const hex = answerHex(plate, i);
    if (i < game.shown) {
      return { state: game.run.results[i]?.correct ? 'lit' : 'miss', hex };
    }
    const now = game.run.status !== 'ready' && i === game.run.round;
    return { state: now ? 'now' : 'todo', hex };
  });

const onMenu = (e: MouseEvent) => {
  e.preventDefault();
  // The menu (leaderboard, trophies, settings) arrives with M5 (PLAN §9.13).
  toast('The menu arrives with the result card');
};

export const App = ({
  entry,
  initial,
}: {
  entry: ViewMode;
  initial: Promise<ApiResult<InitResponse>>;
}) => {
  const game = useGame(entry, initial);
  const fx = useRef<HTMLDivElement>(null);
  const { boot, run, actions } = game;

  const controls = {
    mode: game.mode,
    onExpand: (e: MouseEvent) => actions.expand(e.nativeEvent),
    onCollapse: (e: MouseEvent) => actions.collapse(e.nativeEvent),
    onMenu,
  };

  const frame = (children: ReactNode) => (
    <div className="app-wrap" data-mode={game.mode}>
      <div className="app" data-mode={game.mode}>
        {children}
        <div ref={fx} className="fx" aria-hidden="true" />
      </div>
    </div>
  );

  if (boot.kind === 'loading') {
    return <div className="boot" aria-label="Loading">{GAME_NAME}</div>;
  }
  if (boot.kind !== 'ok') {
    const text =
      boot.kind === 'no-plate'
        ? 'This post has no plate. A moderator can post today’s from the subreddit menu.'
        : `Could not load the plate (${boot.message}). Close the post and open it again.`;
    return frame(
      <>
        <header className="hd">
          <span className="wordmark">{GAME_NAME}</span>
          <span className="hd-gap" />
          <HeaderControls {...controls} />
        </header>
        <main className="body">
          <section className="stage">
            <p className="note">{text}</p>
          </section>
        </main>
      </>
    );
  }

  const { plate } = boot;
  const shownScore = scoreRun(run.results.slice(0, game.shown));

  if (run.status === 'ready') {
    // M5 replaces this with the start screen (PLAN §2.1, §9.8).
    return frame(
      <>
        <header className="hd">
          <span className="wordmark">{GAME_NAME}</span>
          <span className="hd-gap" />
          <HeaderControls {...controls} />
        </header>
        <main className="body">
          <section className="stage stage-hello">
            <h1 className="hello-word">{GAME_NAME}</h1>
            <p className="hello-meta">
              {plateTitle(plate)} · {dateLabel(plate)}
            </p>
          </section>
          <section className="tray tray-start">
            <button className="play" type="button" onClick={() => void actions.play()}>
              Play
            </button>
            {boot.user === null ? (
              <p className="played">Logged out: this run won’t be saved</p>
            ) : null}
          </section>
        </main>
      </>
    );
  }

  const header = (
    <RunHeader
      {...controls}
      plate={plateLabel(plate)}
      pips={pipsFor(game, plate)}
      fresh={game.fresh}
      score={shownScore.score}
      multiplierTenths={run.status === 'done' ? null : shownScore.nextMultiplierTenths}
      clock={(now) => runClockMs(run, now)}
      running={run.status === 'playing' && run.drawn && !run.paused}
      round={run.round}
    />
  );

  if (run.status === 'done') {
    // M5 replaces this with the result card (PLAN §2.8).
    return frame(
      <>
        {header}
        <main className="body">
          <section className="stage stage-hello">
            <div className="windows" aria-label={`${run.lit} of ${ROUND_COUNT} lit`}>
              {run.results.map((res, i) => (
                <span
                  key={i}
                  className="win"
                  data-lit={res.correct ? '1' : '0'}
                  style={{ '--c': answerHex(plate, i) }}
                />
              ))}
            </div>
            <span className="big">{fmt(run.score)}</span>
            <p className="sub">
              {run.lit}/{ROUND_COUNT} in {clockText(run.ms)}
            </p>
          </section>
          <section className="tray tray-start">
            <p className="note">Next plate at 09:00 UTC.</p>
          </section>
        </main>
      </>
    );
  }

  const round = plate.rounds[run.round];
  const key = `${game.epoch}:${run.round}`;
  return frame(
    <>
      {header}
      {round === undefined ? null : round.kind === 'match' ? (
        <MatchStage key={key} round={round} actions={actions} fx={fx} />
      ) : (
        <HarmonyStage key={key} round={round} actions={actions} fx={fx} />
      )}
    </>
  );
};
