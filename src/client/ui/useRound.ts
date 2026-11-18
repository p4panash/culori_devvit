/**
 * What every round view shares: the entry (the clock starts when it ends,
 * PLAN §9.8), cancellation if the view unmounts mid-feedback, the first-miss
 * caption (PLAN §9.11; a caption, not a card, since 16 Nov), and feedback
 * timing measured from the tap, held longer while a caption is up.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PickResponse, TipKind } from '../../shared/api';
import type { RoundActions } from '../state/useGame';
import { CAPTIONS } from './copy';
import { TIMING, reducedMotion, wait } from './motion';

/** Give the server this long to say whether the caption is ours. */
const TIP_REPLY_MS = 900;

export const useRound = (actions: RoundActions, onEnter: () => void) => {
  const alive = useRef(true);
  const [live, setLive] = useState(false);
  /** The first-miss caption, while this round shows it. */
  const [caption, setCaption] = useState<string | null>(null);
  /** Extra feedback time, so the caption can be read. */
  const extraMs = useRef(0);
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
   * After a miss: caption it if this account hasn't had the caption for
   * `kind`. The server's reply decides when it comes in time; otherwise
   * local knowledge does. Nothing to close: the feedback just holds longer.
   */
  const firstMiss = useCallback(
    async (kind: TipKind, reply: Promise<PickResponse | null>): Promise<boolean> => {
      const line = CAPTIONS[kind];
      const seen = actions.tipSeen(kind);
      actions.markTip(kind);
      if (line === undefined || seen) return alive.current;
      const r = await Promise.race([
        reply,
        wait(TIP_REPLY_MS).then(() => undefined),
      ]);
      if (!alive.current) return false;
      const show = r === undefined || r === null ? true : r.tip === kind;
      if (show) {
        extraMs.current += TIMING.captionHold;
        setCaption(line);
      }
      return true;
    },
    [actions]
  );

  /** Waits out the rest of `total` ms from `t0`, plus any caption time. */
  const restUntil = useCallback(
    (t0: number, total: number): Promise<boolean> =>
      pause(total + extraMs.current - (performance.now() - t0)),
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
    caption,
    pause,
    firstMiss,
    restUntil,
    end,
  };
};
