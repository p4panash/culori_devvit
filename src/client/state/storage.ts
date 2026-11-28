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

// ---------------------------------------------------------------- logged out

/**
 * A run played logged out (M12): kept on this device so a reload resumes it,
 * and sent once (`/api/run/migrate`) the next time the player is logged in
 * on the same plate. Times are this device's clock (`Date.now()`).
 */
export type OfflineRun = {
  plate: number;
  startedAt: number;
  picks: { round: number; choice: number; ms: number; sentAt: number }[];
};

const isOfflinePick = (v: unknown): v is OfflineRun['picks'][number] =>
  isRecord(v) && isNum(v.round) && isNum(v.choice) && isNum(v.ms) && isNum(v.sentAt);

export const loadOffline = (plate: number): OfflineRun | null => {
  const v = read('offline');
  if (!isRecord(v) || v.plate !== plate || !isNum(v.startedAt) || !Array.isArray(v.picks)) return null;
  return { plate, startedAt: v.startedAt, picks: v.picks.filter(isOfflinePick) };
};

export const saveOffline = (run: OfflineRun): void => write('offline', run);
export const clearOffline = (): void => drop('offline');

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

/** Sound on or off: on until the player turns it off (§9.71; the cues are `ui/sound.ts`). */
export const loadSound = (): boolean => read('sound') !== false;
export const saveSound = (on: boolean): void => write('sound', on);

/** The prologue was shown on this device (logged out, §9.55). */
export const loadPrologueSeen = (): boolean => read('prologue') === true;
export const savePrologueSeen = (): void => write('prologue', true);
