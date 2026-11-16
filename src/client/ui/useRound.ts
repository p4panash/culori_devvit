/**
 * What every round view shares: the entry (the clock starts when it ends,
 * PLAN §9.8), cancellation if the view unmounts mid-feedback, the first-miss
 * tip (PLAN §9.11), and feedback timing measured from the tap with the tip's
 * time left out.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PickResponse, TipKind } from '../../shared/api';
import type { GameActions } from '../state/useGame';
import { TIPS, type Tip } from './copy';
import { TIMING, reducedMotion, wait } from './motion';

/** Give the server this long to say whether the tip is ours. */
const TIP_REPLY_MS = 900;

export const useRound = (actions: GameActions, onEnter: () => void) => {
  const alive = useRef(true);
  const [live, setLive] = useState(false);
  const [tip, setTip] = useState<Tip | null>(null);
  const closeTip = useRef<(() => void) | null>(null);
  const tipMs = useRef(0);
  const enterRef = useRef(onEnter);
  /** Picked but not yet ended: an unmount must still finish the round. */
  const pending = useRef(false);
  const actionsRef = useRef(actions);

  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  useEffect(() => {
    enterRef.current = onEnter;
  }, [onEnter]);

  useEffect(() => {
    alive.current = true;
    enterRef.current();
    const id = setTimeout(
      () => {
        if (!alive.current) return;
        setLive(true);
        actions.drawn();
      },
      reducedMotion() ? TIMING.enterReduced : TIMING.enter
    );
    return () => {
      alive.current = false;
      clearTimeout(id);
      // A panel opened during feedback unmounts this view (REVIEW C1): finish
      // the round so the next one comes up when the panel closes.
      if (pending.current) {
        pending.current = false;
        closeTip.current?.();
        actionsRef.current.reveal();
        actionsRef.current.next();
      }
    };
    // Once per mount: the parent keys each round view by round and epoch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Resolves false if the view went away: stop the sequence. */
  const pause = useCallback(async (ms: number): Promise<boolean> => {
    if (ms > 0) await wait(ms);
    return alive.current;
  }, []);

  /**
   * After a miss: show the tip if this account hasn't had it. The server's
   * reply decides when it comes in time; otherwise local knowledge does.
   */
  const maybeTip = useCallback(
    async (
      kind: TipKind,
      reply: Promise<PickResponse | null>,
      delay: number
    ): Promise<boolean> => {
      const card = TIPS[kind];
      const seen = actions.tipSeen(kind);
      actions.markTip(kind);
      if (card === undefined || seen) return alive.current;
      const t0 = performance.now();
      const r = await Promise.race([
        reply,
        wait(TIP_REPLY_MS).then(() => undefined),
      ]);
      const show = r === undefined || r === null ? true : r.tip === kind;
      if (!(await pause(delay - (performance.now() - t0)))) return false;
      if (!show) return true;
      const opened = performance.now();
      await new Promise<void>((resolve) => {
        closeTip.current = resolve;
        setTip(card);
      });
      setTip(null);
      tipMs.current += performance.now() - opened;
      return pause(TIMING.afterTip);
    },
    [actions, pause]
  );

  const onTipClose = useCallback(() => {
    closeTip.current?.();
    closeTip.current = null;
  }, []);

  /** Waits out the rest of `total` ms from `t0`, not counting the tip. */
  const restUntil = useCallback(
    (t0: number, total: number): Promise<boolean> =>
      pause(total - (performance.now() - t0 - tipMs.current)),
    [pause]
  );

  /** Call right after a pick is accepted. */
  const picked = useCallback(() => {
    pending.current = true;
  }, []);

  const end = useCallback(() => {
    if (!alive.current) return;
    pending.current = false;
    actions.next();
  }, [actions]);

  return {
    live,
    setLive,
    picked,
    tip,
    onTipClose,
    pause,
    maybeTip,
    restUntil,
    end,
  };
};
