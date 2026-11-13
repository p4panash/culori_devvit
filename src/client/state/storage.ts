/**
 * `localStorage`, carefully (PLAN §3.1, §9.11). Every read and write is
 * wrapped: storage can be blocked, full or partitioned, and the game must
 * work without it. Nothing here is the source of truth; the server is.
 */
import type { PickRequest, TipKind } from '../../shared/api';

const PREFIX = 'culori:';

const read = (key: string): unknown => {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
};

const write = (key: string, value: unknown): void => {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage blocked or full: carry on without it.
  }
};

const drop = (key: string): void => {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    // As above.
  }
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

const isNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------- round clock

/**
 * Clock time spent on the round in progress, so a reload or the other view
 * (inline ↔ expanded) resumes it instead of restarting it (PLAN §3.1).
 */
export type ClockCarry = { plate: number; round: number; ms: number };

export const saveClock = (c: ClockCarry): void => write('clock', c);

/** Banked ms for `round` of `plate`, or undefined if none is stored for it. */
export const loadClock = (plate: number, round: number): number | undefined => {
  const v = read('clock');
  if (!isRecord(v) || !isNum(v.plate) || !isNum(v.round) || !isNum(v.ms)) {
    return undefined;
  }
  return v.plate === plate && v.round === round ? Math.max(0, v.ms) : undefined;
};

export const clearClock = (): void => drop('clock');

// ---------------------------------------------------------------- picks

/**
 * Picks sent but not yet confirmed. A view that closes mid-request (expand,
 * collapse, reload) leaves them here; the next view sends them first. The
 * server stores the first write of each round, so a repeat is harmless.
 */
export type Pending = { plate: number; picks: PickRequest[] };

const isPick = (v: unknown): v is PickRequest =>
  isRecord(v) && isNum(v.round) && isNum(v.choice) && isNum(v.ms);

export const savePending = (p: Pending): void =>
  p.picks.length === 0 ? drop('pending') : write('pending', p);

export const loadPending = (plate: number): PickRequest[] => {
  const v = read('pending');
  if (!isRecord(v) || v.plate !== plate || !Array.isArray(v.picks)) return [];
  return v.picks.filter(isPick);
};

// ---------------------------------------------------------------- tips

/**
 * Tips seen on this device. The server's `tip:*` fields are the record for a
 * logged-in player (PLAN §9.11); this covers logged-out play and a pick
 * whose reply is slow.
 */
export const loadTips = (): string[] => {
  const v = read('tips');
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
};

export const saveTip = (kind: TipKind): void => {
  const seen = new Set(loadTips());
  seen.add(kind);
  write('tips', [...seen]);
};

// ---------------------------------------------------------------- settings

/** Sound on or off (PLAN §3.7: off until chosen). The synth is M12. */
export const loadSound = (): boolean => read('sound') === true;
export const saveSound = (on: boolean): void => write('sound', on);

// ---------------------------------------------------------------- autoplay

/**
 * Set by the inline view when Play opens the expanded one (PLAN §9.20), so
 * the expanded view starts round 1 instead of showing the start screen.
 * Only honoured for a few seconds.
 */
const AUTOPLAY_MS = 20_000;

export const saveAutoplay = (plate: number): void =>
  write('autoplay', { plate, at: Date.now() });

export const clearAutoplay = (): void => drop('autoplay');

/** True once if `plate`'s autoplay is fresh; clears it either way. */
export const takeAutoplay = (plate: number): boolean => {
  const v = read('autoplay');
  drop('autoplay');
  return (
    isRecord(v) &&
    v.plate === plate &&
    isNum(v.at) &&
    Date.now() - v.at < AUTOPLAY_MS
  );
};
