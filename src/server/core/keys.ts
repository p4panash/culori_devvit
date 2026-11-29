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
  /**
   * Hash: userId → ms the run started, one per run on plate `n`. "Reset my
   * run" removes the player, so a reset plate counts as unplayed again
   * (`plate:started` alone never forgets, PLAN §9.45).
   */
  plateRuns: (n: number) => `plate:runs:${n}`,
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
   * `disc`, `lbHidden`, `subscribed`, `tip:{kind}` (ms first shown),
   * `bosses`, `flair` (`on` / `off`; absent = not asked), `flairTier`,
   * `flairBosses`, `flairBg` (the awards last seen and their colour), …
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
  /**
   * Hash: Sunday plate date → `shape,hex`, each boss beaten (PLAN §9.59).
   * Replaces `trophies:{id}`, which is no longer read.
   */
  bosses: (userId: string) => `bosses:${userId}`,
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
   * Hash: `userId`, `username`, `text`, `norm`, `plate`, `colour`,
   * `permalink`, `createdAt`,
   * `disqualified`. Deleted with its comment.
   */
  name: (commentId: string) => `name:${commentId}`,
  /** Hash, before M8b: plate number → the featured colour's crown JSON. Read only. */
  named: 'named',
  /** Hash: colour id → crown JSON (`CrownedName` plus the namer's userId). */
  crowned: 'crowned',
  /** Sorted set: colour id → plate number it was crowned on. The Swatch Book. */
  atlas: 'atlas',
  /** String: a day's week-view demo finale, JSON (PLAN §9.54). 21-day TTL. */
  demo: (date: string) => `demo:${date}`,
  /** Sorted set: userId → crowns × 10⁶ + names posted. The Namers board. */
  namers: 'namers',

  // ---------------------------------------------------------------- M9
  /**
   * Hash: pool index → crowned hex (`#RRGGBB`). Append-only: an entry is
   * never changed or removed, so a plate's `poolVersion` (a prefix length)
   * always names the same colours (PLAN §9.57).
   */
  poolOrder: 'pool:order',
  /** Hash: colour id → pool index (`hSetNX` reserves the colour first). */
  poolByHex: 'pool:byHex',
  /** String counter: entries handed out in `pool:order`. */
  poolLen: 'pool:len',
  /**
   * String: JSON `WeekConfig` for the Monday–Sunday week from `monday`:
   * palette, `poolVersion`, where it came from, and the lock's progress.
   */
  week: (monday: string) => `week:${monday}`,
  /** String: JSON `VoteRecord` for the vote deciding the week from `monday`. */
  vote: (monday: string) => `vote:${monday}`,
  /** Hash: userId → candidate id, one vote each (may be moved until the lock). */
  voters: (monday: string) => `vote:${monday}:voters`,
  /** Hash: candidate id → votes. */
  tally: (monday: string) => `vote:${monday}:tally`,
  /** String with expiry: held while one invocation does palette work. */
  paletteLock: 'lock:palette',
  /** String with expiry: held while one vote of this user is counted. */
  voteLock: (monday: string, userId: string) => `lock:vote:${monday}:${userId}`,

  // ---------------------------------------------------------------- M7
  /** Hash, per slot s = 1–12: `r{s}:n`, `r{s}:c`, `r{s}:pick{k}`, `r{s}:ms`. */
  stats: (n: number) => `stats:${n}`,
  /** Sorted set: userId → clamped ms on slot s, for the median. */
  statsMs: (n: number, slot: number) => `stats:${n}:ms:${slot}`,
  /** Hash: `{shape}|S{k}|{δ}:n` / `:c` and `match|{tier}:n` / `:c`, all plates. */
  calib: 'calib',

  // ---------------------------------------------------------------- §9.80
  /** String, JSON `ObserverNoise`: the simulated player plates are built with now. */
  observer: 'calib:observer',
  /** String, JSON `RefitReport`: the Sunday lock's refit for the week from `monday`. */
  calibLog: (monday: string) => `calib:log:${monday}`,
};
