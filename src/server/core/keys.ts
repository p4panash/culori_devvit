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
  /** Sorted set: commentId → createdAt ms, every name on the plate. */
  names: (n: number) => `names:${n}`,
  /** Sorted set: commentId → createdAt ms, the names for one colour (M8b). */
  namesFor: (n: number, colour: string) => `names:${n}:${colour}`,
  /** Hash: userId → commentId (`hSetNX`: one name per player per plate). */
  nameUsers: (n: number) => `names:${n}:users`,
  /** Hash: normalised name → commentId, per colour (duplicate check). */
  nameNorm: (n: number, colour: string) => `names:${n}:${colour}:norm`,
  /**
   * Hash: `userId`, `username`, `text`, `norm`, `plate`, `colour`, `source`
   * (`cards` / `typed`), `permalink`, `createdAt`, `duels`, `wins`,
   * `disqualified`. Deleted with its comment.
   */
  name: (commentId: string) => `name:${commentId}`,
  /** Hash, before M8b: plate number → the featured colour's crown JSON. Read only. */
  named: 'named',
  /** Hash: colour id → crown JSON (`CrownedName` plus the namer's userId). */
  crowned: 'crowned',
  /** Sorted set: colour id → plate number it was crowned on. The Colour Atlas. */
  atlas: 'atlas',
  /** Sorted set: userId → crowns × 10⁶ + duel wins. The Namers board. */
  namers: 'namers',
  /**
   * Hash: `colour` (spin), `redrawn`, `d{k}` (duel k: `idA,idB,colourId`),
   * `v{k}` (side picked), `a{k}` (`agreed,others` at the vote). One per
   * player per plate, so a reload serves the same spin, hand and duels.
   */
  court: (n: number, userId: string) => `court:${n}:${userId}`,
  /** Hash: side id → votes, one per pair of names judged on a plate. */
  pair: (n: number, a: string, b: string) => `pair:${n}:${a < b ? `${a}|${b}` : `${b}|${a}`}`,

  // ---------------------------------------------------------------- M7
  /** Hash, per slot s = 1–12: `r{s}:n`, `r{s}:c`, `r{s}:pick{k}`, `r{s}:ms`. */
  stats: (n: number) => `stats:${n}`,
  /** Sorted set: userId → clamped ms on slot s, for the median. */
  statsMs: (n: number, slot: number) => `stats:${n}:ms:${slot}`,
  /** Hash: `{shape}|S{k}|{δ}:n` / `:c` and `match|{tier}:n` / `:c`, all plates. */
  calib: 'calib',
};
