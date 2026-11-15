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
  /**
   * Hash: plate number → ms of the first run started on it (`hSetNX`). Lets
   * "Regenerate unposted plates" refuse a plate anyone has played.
   */
  plateStarted: 'plate:started',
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
  /**
   * Hash: `name`, `plays`, `bestStreak`, `streak`, `streakDate`, `avatar`,
   * `disc`, `lbHidden`, `subscribed`, `tip:{kind}` (ms first shown), …
   */
  user: (userId: string) => `user:${userId}`,
  /** Sorted set: userId → summed on-time score for the Monday–Sunday week. */
  weekBoard: (monday: string) => `lbw:${monday}`,
  /** Hash: userId → plates counted on that week's board. */
  weekPlays: (monday: string) => `lbw:${monday}:plays`,
  /** Sorted set: userId → summed on-time score since Plate № 1. */
  allBoard: 'lba',
  /** Hash: userId → plates counted on the all-time board. */
  allPlays: 'lba:plays',
  /** Hash: userId → `removed` (moderator) for a plate; never re-added. */
  hidden: (n: number) => `lb:${n}:hidden`,
  /** Hash: `n` on-time finishers, `c` of them got the finale. */
  finale: (n: number) => `fin:${n}`,
  /** Hash: week index → `shape,hex,date` for each boss trophy earned. */
  trophies: (userId: string) => `trophies:${userId}`,
  /** Bitfield: one u1 per day of the year, bit 0 = 1 January. */
  streak: (userId: string, year: number) => `streak:${userId}:${year}`,

  // ---------------------------------------------------------------- M6
  /** Hash: postId → the app's stickied "Results" comment on that post. */
  resultsByPost: 'results:byPost',
  /** String with expiry: held while one request posts a Results comment. */
  resultsLock: (postId: string) => `lock:results:${postId}`,
  /** Hash: userId → the share comment, one per player per plate. */
  shared: (n: number) => `shared:${n}`,
  /** Sorted set: commentId → createdAt ms, every suggested name. */
  names: (n: number) => `names:${n}`,
  /** Hash: userId → commentId (`hSetNX`: one name per player). */
  nameUsers: (n: number) => `names:${n}:users`,
  /** Hash: normalised name → commentId (duplicate check). */
  nameNorm: (n: number) => `names:${n}:norm`,
  /** String with 60 s expiry: the leading names with their votes. */
  namesTop: (n: number) => `names:${n}:top`,
  /** Hash: `userId`, `username`, `text`, `plate`, `createdAt`, `disqualified`. */
  name: (commentId: string) => `name:${commentId}`,
  /** Hash: plate number → crowned name JSON (`CrownedName`). */
  named: 'named',

  // ---------------------------------------------------------------- M7
  /** Hash, per slot s = 1–12: `r{s}:n`, `r{s}:c`, `r{s}:pick{k}`, `r{s}:ms`. */
  stats: (n: number) => `stats:${n}`,
  /** Sorted set: userId → clamped ms on slot s, for the median. */
  statsMs: (n: number, slot: number) => `stats:${n}:ms:${slot}`,
  /** Hash: `{shape}|S{k}|{δ}:n` / `:c` and `match|{tier}:n` / `:c`, all plates. */
  calib: 'calib',
};
