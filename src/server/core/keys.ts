/**
 * Redis keys (PLAN §3.4). Devvit Redis cannot list keys, so every collection
 * is reachable from an index: plates by number (numbers follow from dates),
 * posts through `plate:post` / `plate:byPost`.
 */

export const keys = {
  /** Hash: `queuedThrough`, `queueBlocked`, `currentPlate`. */
  cfg: 'cfg',
  /** String: plate JSON, written once (`nx`). */
  plate: (n: number) => `plate:${n}`,
  /** Hash: postId → plate number. */
  plateByPost: 'plate:byPost',
  /** Hash: plate number → postId. */
  platePost: 'plate:post',
  /** String with expiry: held while one rollover creates a post. */
  postLock: (n: number) => `lock:post:${n}`,
  /** Hash: p{k} = `choice,ms,arrivedAt`, startedAt, doneAt, lit, score, ms. */
  run: (n: number, userId: string) => `run:${n}:${userId}`,
  /** Sorted set: userId → score × 10⁶ + (999,999 − min(ms, 999,999)). */
  board: (n: number) => `lb:${n}`,
  /** Sorted set: userId → ms, runs with at least 10 lit. */
  fastest: (n: number) => `fast:${n}`,
  /** Hash: lit count → players. */
  dist: (n: number) => `dist:${n}`,
  /** Hash: `name`, `plays`, `bestStreak`, `tip:{kind}` (ms first shown), … */
  user: (userId: string) => `user:${userId}`,
  /** Bitfield: one u1 per day of the year, bit 0 = 1 January. */
  streak: (userId: string, year: number) => `streak:${userId}:${year}`,
};
