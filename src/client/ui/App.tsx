/**
 * One game UI in two sizes (PLAN §3.1, §5.2): the same App is mounted by the
 * inline entry (default) and the expanded one. Start screen, run, result
 * card; the header menu opens the leaderboard and the trophy shelf.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { GAME_NAME, ROUND_COUNT } from '../../shared/config';
import { runClockMs } from '../../shared/engine/runReducer';
import { scoreRun } from '../../shared/engine/scoring';
import type { Plate } from '../../shared/types';
import type { InitResponse } from '../../shared/api';
import type { ApiResult } from '../state/api';
import { api } from '../state/api';
import { toast, type ViewMode } from '../state/devvit';
import { loadSound, saveSound } from '../state/storage';
import { journeyReady, journeyTap } from '../state/journeys';
import { useGame, type Game } from '../state/useGame';
import { plateLabel } from './copy';
import { Leaderboard } from './Leaderboard';
import { Menu, type MenuItem } from './Menu';
import { ResultCard } from './ResultCard';
import { StartScreen } from './StartScreen';
import { Trophies } from './Trophies';
import { Atlas } from './Atlas';
import { Court } from './Court';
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

type Panel = 'board' | 'trophies' | 'atlas' | 'court' | null;

/** Stage and tray side by side from 600 px (PLAN §5.2, §9.15). */
const WIDE = '(min-width: 600px)';
const useWide = (): boolean => {
  const query = () => {
    try {
      return window.matchMedia(WIDE).matches;
    } catch {
      return false;
    }
  };
  const [wide, setWide] = useState(query);
  useEffect(() => {
    const onResize = () => setWide(query());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return wide;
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
  const wide = useWide();
  const [panel, setPanel] = useState<Panel>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sound, setSound] = useState(loadSound);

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

  const onPick = async (item: MenuItem) => {
    setMenuOpen(false);
    switch (item) {
      case 'leaderboard':
        journeyTap('leaderboard_open', 'menu');
        setPanel('board');
        return;
      case 'trophies':
        setPanel('trophies');
        return;
      case 'atlas':
        journeyTap('atlas_open');
        setPanel('atlas');
        return;
      case 'sound':
        saveSound(!sound);
        setSound(!sound);
        toast(sound ? 'Sound off' : 'Sound on. The sounds themselves arrive in a later update.');
        return;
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
  };

  const menu =
    menuOpen && boot.kind === 'ok' ? (
      <Menu
        sound={sound}
        join={
          boot.user === null || boot.subscribed || boot.subredditName === ''
            ? null
            : `Join r/${boot.subredditName}`
        }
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
  const shownScore = scoreRun(run.results.slice(0, game.shown));
  const loggedIn = boot.user !== null;

  // The board on a wide result card takes only the card's half (§9.15).
  const halfBoard = panel === 'board' && wide && run.status === 'done';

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
  if (panel === 'trophies') {
    return frame(
      <>
        {top}
        <Trophies onClose={closePanel} />
      </>
    );
  }
  if (panel === 'atlas') {
    return frame(
      <>
        {top}
        <Atlas onClose={closePanel} />
      </>
    );
  }
  if (panel === 'court' && run.status === 'done' && boot.user !== null) {
    return frame(
      <>
        {top}
        <Court username={boot.user.username} onClose={closePanel} />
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
  if (run.status === 'ready') {
    return frame(
      <>
        {top}
        <StartScreen info={boot} onPlay={actions.play} />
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
          boardOpen={halfBoard}
          board={
            <Leaderboard plate={plate} loggedIn={loggedIn} wide onClose={closePanel} />
          }
          onBoard={() => {
            if (!halfBoard) journeyTap('leaderboard_open', 'card');
            setPanel(halfBoard ? null : 'board');
          }}
          onName={() => {
            journeyTap('names_open');
            setPanel('court');
          }}
          onShared={actions.markShared}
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
