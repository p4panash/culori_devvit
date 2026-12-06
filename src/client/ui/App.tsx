/**
 * One game UI in two sizes (PLAN §3.1, §5.2): the same App is mounted by the
 * inline entry (default) and the expanded one. Start screen, run, result
 * card; the header menu opens the leaderboard and Named colours.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { GAME_NAME } from '../../shared/config';
import { runClockMs } from '../../shared/engine/runReducer';
import { isBossDay, scoreRun } from '../../shared/engine/scoring';
import type { Plate } from '../../shared/types';
import type { InitResponse } from '../../shared/api';
import type { ApiResult } from '../state/api';
import { api } from '../state/api';
import { openPermalink, toast, type ViewMode } from '../state/devvit';
import { loadSound, savePrologueSeen, saveSound } from '../state/storage';
import { journeyReady, journeyTap } from '../state/journeys';
import { useGame, type Game } from '../state/useGame';
import { plateLabel } from './copy';
import { Leaderboard } from './Leaderboard';
import { Prologue } from './Prologue';
import { setFlair } from '../state/flair';
import { Menu, type MenuItem } from './Menu';
import { ResultCard } from './ResultCard';
import { StartScreen } from './StartScreen';
import { Atlas } from './Atlas';
import { FreePlay } from './FreePlay';
import { Vote } from './Vote';
import { HarmonyStage } from './HarmonyStage';
import { MatchStage } from './MatchStage';
import { HeaderControls, RunHeader, type Pip } from './RunHeader';
import { setSoundOn } from './sound';

const answerHex = (plate: Plate, i: number): string => {
  const r = plate.rounds[i];
  return r?.choices[r.answer]?.hex ?? '#000000';
};

const pipsFor = (game: Game, plate: Plate): Pip[] =>
  Array.from({ length: plate.rounds.length }, (_, i) => {
    const hex = answerHex(plate, i);
    if (i < game.shown) {
      return { state: game.run.results[i]?.correct ? 'lit' : 'miss', hex };
    }
    const now = game.run.status !== 'ready' && i === game.run.round;
    return { state: now ? 'now' : 'todo', hex };
  });

type Panel = 'board' | 'atlas' | 'vote' | null;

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
  const [panel, setPanel] = useState<Panel>(null);
  /** The prologue is on screen; `warmed` once it has been (§9.55). */
  const [warmup, setWarmup] = useState(false);
  const [warmed, setWarmed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Free play is on screen (§9.72). */
  const [free, setFree] = useState(false);
  const [sound, setSound] = useState(loadSound);
  useEffect(() => setSoundOn(sound), [sound]);

  // A panel or the menu over a round stops its clock (PLAN §9.15).
  const covering = menuOpen || panel !== null;
  const wasCovering = useRef(false);
  const { hold } = actions;
  useEffect(() => {
    if (covering === wasCovering.current) return;
    wasCovering.current = covering;
    hold(covering);
  }, [covering, hold]);

  // App.Ready: the game is interactive, in either view (PLAN §3.6).
  useEffect(() => {
    if (boot.kind === 'ok') journeyReady();
  }, [boot.kind]);

  const onMenu = useCallback(
    (e: MouseEvent) => {
      e.preventDefault();
      if (!menuOpen) journeyTap('menu_open');
      setMenuOpen(!menuOpen);
    },
    [menuOpen]
  );
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const closePanel = useCallback(() => setPanel(null), []);

  const toggleSound = () => {
    journeyTap('sound', sound ? 'off' : 'on');
    saveSound(!sound);
    setSound(!sound);
  };

  const onPick = async (item: MenuItem) => {
    setMenuOpen(false);
    switch (item) {
      case 'leaderboard':
        journeyTap('leaderboard_open', 'menu');
        setPanel('board');
        return;
      case 'atlas':
        journeyTap('atlas_open');
        setPanel('atlas');
        return;
      case 'vote': {
        journeyTap('vote_open', 'menu');
        const link = boot.kind === 'ok' ? boot.vote : null;
        // The vote post; if it isn't up, the same vote here (§9.62).
        if (link?.permalink != null) openPermalink(link.permalink);
        else setPanel('vote');
        return;
      }
      case 'sound':
        toggleSound();
        return;
      case 'flair': {
        if (boot.kind !== 'ok' || boot.flair === null) return;
        const next = await setFlair(boot.flair.state !== 'on', boot.subredditName);
        if (next !== null) actions.markFlair(next);
        return;
      }
      case 'join': {
        const res = await api.subscribe();
        if (res.ok) {
          journeyTap('join');
          actions.markSubscribed();
          toast(boot.kind === 'ok' ? `Joined r/${boot.subredditName}` : 'Joined');
        } else {
          toast('Could not join; try again');
        }
        return;
      }
    }
  };

  const controls = {
    mode: game.mode,
    onExpand: (e: MouseEvent) => {
      journeyTap('expand');
      actions.expand(e.nativeEvent);
    },
    onMenu,
    sound,
    onSound: toggleSound,
  };

  const menu =
    menuOpen && boot.kind === 'ok' ? (
      <Menu
        join={
          boot.user === null || boot.subscribed || boot.subredditName === ''
            ? null
            : `Join r/${boot.subredditName}`
        }
        vote={boot.vote !== null}
        sound={sound}
        flair={boot.flair === null ? null : boot.flair.state === 'on'}
        onPick={(item) => void onPick(item)}
        onClose={closeMenu}
      />
    ) : null;

  const frame = (children: ReactNode) => (
    <div className="app-wrap" data-mode={game.mode}>
      <div className="app" data-mode={game.mode} data-screen={run.status}>
        {children}
        {menu}
        <div ref={fx} className="fx" aria-hidden="true" />
      </div>
    </div>
  );

  if (boot.kind === 'loading') {
    return (
      <div className="boot" aria-label="Loading">
        {Array.from({ length: 14 }, (_, i) => (
          <i key={i} className="boot-dot" />
        ))}
        <span className="boot-name">{GAME_NAME}</span>
      </div>
    );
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
  const shownScore = scoreRun(run.results.slice(0, game.shown), plate.rounds.length, isBossDay(plate));
  const loggedIn = boot.user !== null;

  // On the result card the board takes the card's place at every size, so
  // the tray (Name a colour) stays in view (§9.15, §9.51).
  const halfBoard = panel === 'board' && run.status === 'done';
  // On the result card these take the card's place, the tray beside them (§9.72).
  const halfSide = (panel === 'board' || panel === 'atlas') && run.status === 'done';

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

  // Full panels sit under the screen's own header: the plate, the score,
  // expand and the menu stay in reach (PLAN §9.29, §9.30).
  const top =
    run.status === 'ready' ? (
      <header className="hd hd-start">
        <span className="hd-gap" />
        <HeaderControls {...controls} />
      </header>
    ) : (
      header
    );
  if (panel === 'vote' && boot.vote !== null) {
    return frame(
      <>
        {top}
        <main className="body body-vote">
          <Vote monday={boot.vote.monday} loggedIn={loggedIn} onClose={closePanel} />
        </main>
      </>
    );
  }
  if (panel === 'atlas' && !halfSide) {
    return frame(
      <>
        {top}
        <Atlas wide={false} onClose={closePanel} />
      </>
    );
  }
  if (panel === 'board' && !halfBoard) {
    return frame(
      <>
        {top}
        <Leaderboard plate={plate} loggedIn={loggedIn} wide={false} onClose={closePanel} />
      </>
    );
  }
  if (free) {
    return frame(<FreePlay fx={fx} onClose={() => setFree(false)} />);
  }
  if (run.status === 'ready' && warmup) {
    return frame(
      <Prologue
        plate={plate}
        fx={fx}
        onDone={() => {
          setWarmup(false);
          void actions.play();
        }}
      />
    );
  }
  if (run.status === 'ready') {
    return frame(
      <>
        {top}
        <StartScreen
          info={boot}
          onPlay={async () => {
            // A first-timer on a hard day warms up first, once (§9.55).
            if (boot.prologue && !warmed) {
              setWarmed(true);
              savePrologueSeen();
              if (loggedIn) void api.prologue();
              journeyTap('prologue', 'start');
              setWarmup(true);
              return;
            }
            await actions.play();
          }}
          onFree={() => setFree(true)}
        />
      </>
    );
  }

  if (run.status === 'done') {
    return frame(
      <>
        {header}
        <ResultCard
          info={boot}
          run={run}
          serverRun={game.serverRun}
          sideOpen={halfSide}
          side={
            panel === 'atlas' ? (
              <Atlas wide onClose={closePanel} />
            ) : (
              <Leaderboard plate={plate} loggedIn={loggedIn} wide onClose={closePanel} />
            )
          }
          onCloseSide={closePanel}
          onFree={() => {
            setPanel(null);
            setFree(true);
          }}
          onBoard={() => {
            if (!halfBoard) journeyTap('leaderboard_open', 'card');
            setPanel(halfBoard ? null : 'board');
          }}
          onShared={actions.markShared}
          onFlair={actions.markFlair}
        />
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
