/**
 * The run loop's state (PLAN §3.1, §4.2): the shared run reducer, plus the
 * server. The client holds the plate with its answers, so feedback is
 * instant; each pick is posted in the background, one at a time and in
 * order, and retried until the server has it (PLAN §9.3).
 *
 * Inline and expanded are separate documents. Nothing is handed over in
 * memory: every pick is on the server, the round in progress keeps its clock
 * in local storage, and each view rebuilds from `/api/init`.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type {
  InitResponse,
  PickRequest,
  PickResponse,
  FlairView,
  RunView,
  StoredPick,
  TipKind,
} from '../../shared/api';
import {
  createRun,
  currentRoundMs,
  runReducer,
  type RunAction,
  type RunResult,
  type RunState,
} from '../../shared/engine/runReducer';
import { prologueDay } from '../../shared/engine/prologue';
import { isBossDay, scoreRun } from '../../shared/engine/scoring';
import type { Plate } from '../../shared/types';
import { api, type ApiResult } from './api';
import { journeyEnd, journeyRound, journeyStart } from './journeys';
import { expandView, webViewMode, type ViewMode } from './devvit';
import {
  clearClock,
  loadClock,
  clearOffline,
  loadOffline,
  loadPending,
  saveOffline,
  loadPrologueSeen,
  loadTips,
  saveClock,
  savePending,
  saveTip,
} from './storage';

type InitOk = Extract<InitResponse, { status: 'ok' }>;

export type Boot =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'no-plate' }
  | ({ kind: 'ok' } & Info);

/** What the start screen, result card and menu need from `/api/init`. */
export type Info = {
  plate: Plate;
  user: InitOk['user'];
  /** When this plate closes, on this device's clock. */
  closesAt: number;
  played: number;
  subscribed: boolean;
  subredditName: string;
  streak: InitOk['streak'];
  /** Yesterday's crowned colour name, for the start screen (PLAN §2.7). */
  yesterday: InitOk['yesterday'];
  /** Your name on the previous plate and its duels (M8b). */
  lastName: InitOk['lastName'];
  /** Permalink of this player's share comment, once shared. */
  shared: string | null;
  /** Play the three-round prologue before the run (§9.55). */
  prologue: boolean;
  /** Next week's vote, Thursday to Sunday (§9.62). */
  vote: InitOk['vote'];
  /** Flair earned and chosen (M10); updated by the result card and the menu. */
  flair: InitOk['flair'];
};

const infoOf = (d: InitOk): Info => ({
  plate: d.plate,
  user: d.user,
  closesAt: d.closesAt - (d.serverNow - Date.now()),
  played: d.played,
  subscribed: d.subscribed,
  subredditName: d.subredditName,
  streak: d.streak,
  yesterday: d.yesterday,
  lastName: d.lastName ?? null,
  shared: d.shared,
  vote: d.vote ?? null,
  flair: d.flair ?? null,
  // Logged out there is no account to remember it: this device does.
  prologue:
    d.user === null
      ? d.run === null && prologueDay(d.plate.weekday) && !loadPrologueSeen()
      : d.prologue === true,
});

export type PickOutcome = {
  result: RunResult;
  /** The server's reply, or null when logged out or it gave up. */
  reply: Promise<PickResponse | null>;
};

type Action = RunAction | { type: 'load'; state: RunState };

const reducer = (s: RunState, a: Action): RunState =>
  a.type === 'load' ? a.state : runReducer(s, a);

const EMPTY = createRun({ rounds: [] });

/** Wait for `/api/run/start` this long before starting round 1 anyway. */
const START_TIMEOUT_MS = 3000;
const RETRY_MAX_MS = 8000;
/** Journey.End waits this long for the server's score, then sends ours. */
const END_WAIT_MS = 5000;

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

type Queued = { req: PickRequest; resolve: (r: PickResponse | null) => void };

export const useGame = (
  entry: ViewMode,
  /** `/api/init`, started before React renders (see `main.tsx`). */
  initial: Promise<ApiResult<InitResponse>>
) => {
  const [boot, setBoot] = useState<Boot>({ kind: 'loading' });
  const [run, dispatch] = useReducer(reducer, EMPTY);
  /** Rounds whose result the header shows; trails the reducer in feedback. */
  const [shown, setShown] = useState(0);
  /** The pip that just changed, so it pops once. */
  const [fresh, setFresh] = useState<number | null>(null);
  /** Bumped on every rebuild from the server, so the round view remounts. */
  const [epoch, setEpoch] = useState(0);
  const [mode, setMode] = useState<ViewMode>(() => webViewMode(entry));
  /** The server's latest view of the run (trophy, standing). */
  const [serverRun, setServerRun] = useState<RunView | null>(null);

  const runRef = useRef(run);
  const plateRef = useRef<Plate | null>(null);
  const onlineRef = useRef(false);
  const busyRef = useRef(false);
  /** True after this view asked to switch, until it gets focus back. */
  const awayRef = useRef(false);
  const queueRef = useRef<Queued[]>([]);
  const pumpingRef = useRef(false);
  const tipsRef = useRef<Set<string>>(new Set());
  /** True while a panel or the menu covers the run; the clock stays stopped. */
  const holdRef = useRef(false);

  useEffect(() => {
    runRef.current = run;
  }, [run]);

  const apply = useCallback((state: RunState) => {
    runRef.current = state;
    dispatch({ type: 'load', state });
  }, []);

  // ------------------------------------------------------------ clock carry

  const bankClock = useCallback(() => {
    const s = runRef.current;
    const plate = plateRef.current;
    if (plate === null || s.status !== 'playing') return;
    saveClock({
      plate: plate.number,
      round: s.round,
      ms: Math.round(currentRoundMs(s, performance.now())),
    });
  }, []);

  // ------------------------------------------------------------ server sync

  const persistQueue = useCallback(() => {
    const plate = plateRef.current;
    if (plate === null) return;
    savePending({
      plate: plate.number,
      picks: queueRef.current.map((q) => q.req),
    });
  }, []);

  const dropQueue = useCallback(() => {
    for (const q of queueRef.current) q.resolve(null);
    queueRef.current = [];
    persistQueue();
  }, [persistQueue]);

  /**
   * Rebuilds the run from the server. `force` always rebuilds (this view
   * comes back from the other one); otherwise only when the server is ahead,
   * because another view or device played on.
   */
  const load = useCallback(
    async (
      force: boolean,
      pending?: Promise<ApiResult<InitResponse>>
    ): Promise<void> => {
      const res = await (pending ?? api.init());
      if (!res.ok) {
        if (plateRef.current === null) {
          setBoot({ kind: 'error', message: res.message });
        }
        return;
      }
      const d = res.data;
      if (d.status === 'no-plate') {
        setBoot({ kind: 'no-plate' });
        return;
      }
      // Plates are immutable: keep the object this view already has, so a
      // refetch on focus doesn't look like a new plate to the screens (the
      // start screen would replay its entry, §9.21).
      const same = plateRef.current?.number === d.plate.number;
      const plate =
        same && plateRef.current !== null ? plateRef.current : d.plate;
      setServerRun(d.run);
      plateRef.current = plate;
      onlineRef.current = d.user !== null;

      let picks: StoredPick[] = d.run?.picks ?? [];
      let started = d.run?.started ?? false;
      // A run played logged out on this plate (M12): carried into the
      // account once logged in, unless it already has a run here; resumed
      // from this device while still logged out.
      const offline = loadOffline(plate.number);
      let migrated = false;
      if (offline !== null && d.user !== null) {
        if (d.run === null && offline.picks.length > 0) {
          const moved = await api.migrate({ startedAt: offline.startedAt, picks: offline.picks });
          if (moved.ok) {
            picks = moved.data.run.picks;
            started = true;
            migrated = true;
            setServerRun(moved.data.run);
          }
        }
        clearOffline();
      } else if (offline !== null && d.user === null) {
        picks = offline.picks.map(({ choice, ms }) => ({ choice, ms }));
        started = true;
      }
      // Picks an earlier view sent but never saw confirmed go first.
      if (onlineRef.current && queueRef.current.length === 0) {
        for (const p of loadPending(plate.number)) {
          if (p.round !== picks.length) continue;
          const sent = await api.pick(p);
          if (!sent.ok) break;
          picks = sent.data.run.picks;
          setServerRun(sent.data.run);
          started = true;
        }
        savePending({ plate: plate.number, picks: [] });
      }

      const local = runRef.current;
      // A moderator reset (PLAN §9.19) leaves the server with no run while
      // this view still shows one: start over instead of keeping it.
      const wiped =
        d.user !== null && d.run === null && !migrated && local.status === 'done';
      if (!force && same && !wiped && picks.length <= local.results.length) {
        // Nothing new on the server; keep the round on screen as it is.
        setBoot({ kind: 'ok', ...infoOf(d), plate });
        return;
      }
      if (local.status === 'feedback' && !force) return;

      // Logged in, the server's record decides (a moderator reset clears it,
      // PLAN §9.19); logged out, this device's.
      tipsRef.current = new Set(
        d.user === null ? [...d.tipsSeen, ...loadTips()] : d.tipsSeen
      );
      let state = runReducer(createRun(plate), {
        type: 'restore',
        picks,
        roundMs: loadClock(plate.number, picks.length),
      });
      if (started && state.status === 'ready') {
        state = runReducer(state, { type: 'start' });
      }
      busyRef.current = false;
      apply(state);
      setShown(picks.length);
      setFresh(null);
      setEpoch((e) => e + 1);
      setBoot({ kind: 'ok', ...infoOf(d), plate });
    },
    [apply]
  );

  const pump = useCallback(async (): Promise<void> => {
    if (pumpingRef.current) return;
    pumpingRef.current = true;
    let backoff = 500;
    while (queueRef.current.length > 0) {
      const head = queueRef.current[0];
      if (head === undefined) break;
      const res = await api.pick(head.req);
      if (res.ok) {
        queueRef.current.shift();
        persistQueue();
        head.resolve(res.data);
        setServerRun(res.data.run);
        backoff = 500;
        continue;
      }
      if (res.status === 401) {
        // Logged out mid-run: keep playing on this device (M12 keeps it).
        onlineRef.current = false;
        dropQueue();
        break;
      }
      if (res.status >= 400 && res.status < 500) {
        // Out of order or invalid: the server knows better. Rebuild from it.
        console.warn('Pick rejected, resyncing:', res.message);
        dropQueue();
        pumpingRef.current = false;
        await load(true);
        return;
      }
      await wait(backoff);
      backoff = Math.min(backoff * 2, RETRY_MAX_MS);
    }
    pumpingRef.current = false;
  }, [dropQueue, load, persistQueue]);

  const send = useCallback(
    (req: PickRequest): Promise<PickResponse | null> => {
      if (!onlineRef.current) return Promise.resolve(null);
      return new Promise((resolve) => {
        queueRef.current.push({ req, resolve });
        persistQueue();
        void pump();
      });
    },
    [persistQueue, pump]
  );

  // ------------------------------------------------------------ actions

  const play = useCallback(async (): Promise<void> => {
    if (runRef.current.status !== 'ready') return;
    journeyStart();
    if (onlineRef.current) {
      // Round 1's time is clamped from the server's start, so record it
      // before the round can be answered (PLAN §9.3).
      const res = await Promise.race([
        api.start(),
        wait(START_TIMEOUT_MS).then(() => null),
      ]);
      if (res !== null && !res.ok && res.status === 401) {
        onlineRef.current = false;
      }
    }
    const plate = plateRef.current;
    if (!onlineRef.current && plate !== null) {
      saveOffline({ plate: plate.number, startedAt: Date.now(), picks: [] });
    }
    apply(runReducer(runRef.current, { type: 'start' }));
  }, [apply]);

  const drawn = useCallback(() => {
    apply(runReducer(runRef.current, { type: 'drawn', at: performance.now() }));
  }, [apply]);

  const pick = useCallback(
    (choice: number): PickOutcome | null => {
      const s = runRef.current;
      if (busyRef.current || s.status !== 'playing' || !s.drawn || s.paused) {
        return null;
      }
      const now = performance.now();
      const ms = Math.round(currentRoundMs(s, now));
      const next = runReducer(s, { type: 'pick', choice, at: now });
      const result = next.results[next.results.length - 1];
      if (next === s || result === undefined) return null;
      busyRef.current = true;
      apply(next);
      clearClock();
      const sentAt = Date.now();
      const reply = send({ round: s.round, choice, ms, sentAt });
      const plate = plateRef.current;
      if (!onlineRef.current && plate !== null) {
        const kept = loadOffline(plate.number) ?? { plate: plate.number, startedAt: sentAt - ms, picks: [] };
        if (kept.picks.length === s.round) {
          saveOffline({ ...kept, picks: [...kept.picks, { round: s.round, choice, ms, sentAt }] });
        }
      }
      const total = plateRef.current?.rounds.length ?? 0;
      const round = plateRef.current?.rounds[s.round];
      if (round !== undefined) journeyRound(s.round, total, round, result.correct);
      if (total > 0 && next.results.length === total) {
        // The server's score when it answers in time; it clamps round times.
        const local = scoreRun(next.results, total, plateRef.current !== null && isBossDay(plateRef.current)).score;
        const score = Promise.race([
          reply.then((r) => r?.run.score ?? local),
          wait(END_WAIT_MS).then(() => local),
        ]);
        journeyEnd(next.results[total - 1]?.correct ?? false, score);
      }
      return { result, reply };
    },
    [apply, send]
  );

  /** The header catches up with the pick (pip, score). */
  const reveal = useCallback(() => {
    const n = runRef.current.results.length;
    setShown(n);
    setFresh(n - 1);
  }, []);

  const next = useCallback(() => {
    busyRef.current = false;
    apply(runReducer(runRef.current, { type: 'next' }));
  }, [apply]);

  /** Whether to show the first-miss tip for `kind` (PLAN §9.11). */
  const tipSeen = useCallback((kind: TipKind): boolean => {
    return tipsRef.current.has(kind);
  }, []);
  const markTip = useCallback((kind: TipKind) => {
    tipsRef.current.add(kind);
    saveTip(kind);
  }, []);

  /** Stops the run's clock while a panel or the menu is open over it. */
  const hold = useCallback(
    (on: boolean) => {
      holdRef.current = on;
      const at = performance.now();
      apply(runReducer(runRef.current, { type: on ? 'pause' : 'resume', at }));
    },
    [apply]
  );

  /** After "Join r/…" works, the menu drops the item (PLAN §2.7). */
  const markSubscribed = useCallback(() => {
    setBoot((b) => (b.kind === 'ok' ? { ...b, subscribed: true } : b));
  }, []);
  /** The flair as the server last reported it (M10). */
  const markFlair = useCallback((flair: FlairView | null) => {
    setBoot((b) => (b.kind === 'ok' ? { ...b, flair } : b));
  }, []);
  const markShared = useCallback((permalink: string) => {
    setBoot((b) => (b.kind === 'ok' ? { ...b, shared: permalink } : b));
  }, []);

  const expand = useCallback(
    (event: MouseEvent) => {
      bankClock();
      awayRef.current = true;
      apply(
        runReducer(runRef.current, { type: 'pause', at: performance.now() })
      );
      if (!expandView(event)) {
        awayRef.current = false;
        apply(
          runReducer(runRef.current, { type: 'resume', at: performance.now() })
        );
      }
    },
    [apply, bankClock]
  );

  // ------------------------------------------------------------ lifecycle

  useEffect(() => {
    void initial.then((res) => load(true, Promise.resolve(res)));
  }, [initial, load]);

  useEffect(() => {
    const onVisibility = () => {
      setMode(webViewMode(entry));
      const now = performance.now();
      if (document.hidden) {
        bankClock();
        apply(runReducer(runRef.current, { type: 'pause', at: now }));
        return;
      }
      if (awayRef.current) return;
      if (!holdRef.current) {
        apply(runReducer(runRef.current, { type: 'resume', at: now }));
      }
      void load(false);
    };
    // Coming back from the other view: `focus` replaces the deprecated mode
    // listener (PLAN §3.2). Without our own switch it can also mean a first
    // tap in the frame, so then only a server that is ahead rebuilds.
    const onFocus = () => {
      setMode(webViewMode(entry));
      if (awayRef.current) {
        awayRef.current = false;
        void load(true).then(() => {
          if (holdRef.current) return;
          apply(
            runReducer(runRef.current, {
              type: 'resume',
              at: performance.now(),
            })
          );
        });
        return;
      }
      void load(false);
    };
    const onHide = () => bankClock();
    document.addEventListener('visibilitychange', onVisibility);
    // The host updates `devvit.webViewMode` and posts an immersive-mode
    // message when the mode changes; on mobile the same document goes from
    // expanded to inline and back without a `focus` (PLAN §9.23). A resize
    // comes with every change, so it is the backstop.
    const onModeChange = () => {
      const m = webViewMode(entry);
      setMode(m);
      if (awayRef.current && m === 'expanded') {
        // This document is the one that went full screen: carry on here.
        awayRef.current = false;
        if (!holdRef.current) {
          apply(
            runReducer(runRef.current, {
              type: 'resume',
              at: performance.now(),
            })
          );
        }
      }
    };
    const onMessage = (ev: MessageEvent) => {
      const data: unknown = ev.data;
      if (typeof data !== 'object' || data === null) return;
      if (Reflect.get(data, 'type') !== 'devvit-message') return;
      const inner: unknown = Reflect.get(data, 'data');
      if (typeof inner !== 'object' || inner === null) return;
      if (Reflect.get(inner, 'immersiveModeEvent') === undefined) return;
      onModeChange();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('message', onMessage);
    window.addEventListener('resize', onModeChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('message', onMessage);
      window.removeEventListener('resize', onModeChange);
    };
  }, [apply, bankClock, entry, load, play]);

  // Bank the round clock now and then, so a view closed without warning
  // still resumes close to where it was.
  useEffect(() => {
    if (run.status !== 'playing' || !run.drawn) return;
    const id = setInterval(bankClock, 1000);
    return () => clearInterval(id);
  }, [bankClock, run.status, run.drawn]);

  return {
    boot,
    run,
    shown,
    fresh,
    epoch,
    mode,
    serverRun,
    actions: {
      hold,
      markSubscribed,
      markFlair,
      markShared,
      play,
      drawn,
      pick,
      reveal,
      next,
      tipSeen,
      markTip,
      expand,
    },
  };
};

export type Game = ReturnType<typeof useGame>;
export type GameActions = Game['actions'];
/** What a round view needs: the run's, or a practice round's (§9.54). */
export type RoundActions = Pick<GameActions, 'drawn' | 'pick' | 'reveal' | 'next' | 'tipSeen' | 'markTip'>;
