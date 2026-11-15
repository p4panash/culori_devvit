# Correctness review of `src/` (16 Nov 2026)

Three read-only reviews, one per slice, run with the Fable model at commit `08621f4` (before the M7b changes). **Confirmed** means traced line by line or reproduced with a throwaway test outside the repo; **plausible** means the reasoning holds but nothing was reproduced. Line numbers are at `08621f4`.

**Fixed on `remote/16-nov`** (each with a test that failed first):

- **S1**, round-12 retry never finishes: `e7289ed`.
- **Sh1**, repeated answers: `b93fe27`.

Everything else is open.

## (a) `src/shared`

Determinism checked (29 dates generated twice, and four plates across processes: identical). No `Math.random`, `Date.now` or locale use in the engine. Scoring boundaries, multiplier and finale match §2.6. The calendar is consistent at the 09:00 UTC rollover.

| # | Where | What goes wrong | Status |
|---|---|---|---|
| Sh1 | `engine/plate.ts:57-76`, `engine/validate.ts:331` | Two harmony rounds on one plate can have the same answer colour: match goals are de-duplicated, harmony sockets are not. Under v1, 11 of 126 attempts were affected (e.g. `buildPlate('2026-11-23', 2)` had slots 5 and 6 both `#BE8EDB`); under v2, attempt 0 of 10 Dec. When it hits slot 12, the featured colour has already been answered | **Confirmed. Fixed**: the validator now errors, so the generator moves on to the next attempt |
| Sh2 | `engine/scoring.ts:33` with `server/core/runs.ts:40,137` | The 400 ms bonus floor is beaten by a 150 ms wait: report `ms: 400` with a 150 ms gap and the clamp keeps 400, so the bonus is full. 3,075 in about 1.8 s of wall time | Confirmed (trace). Open: design (see S3) |
| Sh3 | same | The clamp is an upper bound only: take 60 s and report 400 ms for full bonus and a 0.4 s "Fastest" contribution | Confirmed (trace). Open: design (§2.6 accepts that a modified client can cheat; this is weaker than "clamps round times to its own clock" suggests) |

Design questions and nits:

- `engine/rounds/shapes.ts:81`: with four chips, triangle at S2/S3 and square at S1 never put the answer at an end chip (0 of 300). With `trayOrder` in ring order, a player who knows this guesses at 50%, not 25%. The validator only warns.
- `engine/plate.ts:63`, `validate.ts:362`: the Sunday boss δ equals round 11's on every Sunday checked; the validator rejects only `>` although its message (and §2.6) says "tighter".
- `engine/calendar.ts:41,66`: pre-epoch dates build with number 0 / week −1 and a Sunday S4 boss; check how trophy and week keys treat negative weeks (see S10).
- `palette.ts`: 4 of 199 named colours can never be a goal (`makeSwatch` returns null after rounding): Dandelion `#FFDB58`, Light Pink `#FFB6C1`, Olive `#808000`, Peach Puff `#FFDAB9`. Confirmed.
- `scoring.ts:71`: a NaN `ms` makes the run total NaN (only reachable through the client's `restore`; the server rejects it).
- `scoring.ts:56`: the finale doubles after rounding (412, not 411); client and server agree.
- `runReducer.ts:148`: client ms is fractional, server rounds, so 399.5–399.99 ms shows bonus 0 locally and 50 on the server.
- `validate.ts:285`: `number`, `week`, `weekday`, `shape`, `review` aren't checked against `date`.
- `share.ts:120`: only a leading `# > - +` is escaped; `* `, `1. ` and `u/name` still format or ping.
- `lines.ts:80`: `Math.abs(plateNumber)` gives rehearsal plate −3 plate 3's line.

## (b) `src/server`

| # | Where | What goes wrong | Status |
|---|---|---|---|
| S1 | `core/runs.ts:219-262` | Round 12 is stored with `hSetNX`; if `countPick`, `claimTip` or `finishRun` then throws, the client gets 500 and retries; the retry is a duplicate and the duplicate path never finished the run. 12 picks, not done, not on the board, no streak or trophy | **Confirmed (test). Fixed**: the duplicate (and lost-race) path now calls `finishRun` when round 12 is stored and `doneAt` is missing |
| S2 | `core/runs.ts:333-360`, `core/leaderboard.ts:54-75` | `finishRun` claims `doneAt` first, then does about 15 awaits, including a Reddit call (`cacheAvatar`) before the board write. Any throw in between and the retry skips the rest (on `lb:{n}` but missing from week/all-time, no `plays`, streak 0, no trophy) | Confirmed (test). **Open**: the fix is a restructure (a `counted` flag written last, or making each step idempotent, and `cacheAvatar` last). Worth doing next, together with S1 |
| S3 | `core/runs.ts:139-142` | Round times are bounded above only; see Sh2/Sh3. A floor such as `ms ≥ gap − allowance` is possible | Confirmed (test). Open: **your call** (below) |
| S4 | `core/runs.ts:236-237` with the client's serial pump | Picks queued offline and flushed together arrive one round-trip apart: honest 2 s rounds stored as 350 ms each (no bonus, 2,100 instead of 3,075), or with ≥150 ms round trips, slow rounds stored as ~450 ms (full bonus, ~13 s total). Airplane mode gives full bonus without a modified client | Confirmed (test). Open: needs the client to send its pick time, or the server to trust queued picks differently. Design |
| S5 | `core/results.ts:86-118` | Two views sharing at once (or a retry after a lost response) post two score comments: check, post, then `hSetNX` | Confirmed (test). Open: reserve with `hSetNX(shared, userId, 'pending')` before posting, as names do |
| S6 | `core/posts.ts:139-142,172-176`, `core/results.ts:38-40` | Locks are `incrBy` then a separate `expire`; if the request dies between, the lock never expires and rollover/repost answer `busy` forever, shares "Setting up the Results comment" forever | Confirmed (trace). Open: use `set(lock, '1', { nx: true, expiration })`. A stuck key needs a manual `del` |
| S7 | `core/names.ts:123-162`, `core/results.ts:140-143` | If Reddit posts the name under the app account and `port.edit` throws, the reservation is released but the comment is already live and unindexed; a retry posts a second | Confirmed (test). Open. A crash after the `'pending'` writes can also lock the user out (plausible) |
| S8 | `core/comments.ts:53-61`, `core/names.ts:195,286-297` | `get` turns any Reddit error into `null`, which the tally reads as "deleted"; the tally runs once and a crown is never replaced | Plausible. Open |
| S9 | `core/results.ts:135-141` | Every share error maps to "Reddit didn't let Culori comment as you", rate limits included; a deleted stickied Results comment leaves `results:byPost` pointing at it, so every later share fails | Plausible. Open |
| S10 | `core/leaderboard.ts:71-74`, `runs.ts:353-359`, `trophies.ts:37-48` | Rehearsal plates (number ≤ 0) count toward all-time, trophies (field `-2`) and streaks. §2.6 says all-time counts "since Plate № 1" | Confirmed (test). Open: matters only if rehearsals are posted in r/Culori; **your call** whether to exclude them |

Keys that never expire: only `run:*` (60 days) and `names:{n}:top` (60 s) do. `stats:{n}:ms:{1..12}` (12 sorted-set members per player per plate, kept only for a median) grows fastest against the 100 MB quota; `lb:{n}`, `fast:{n}`, `dist`, `fin`, `lb:{n}:hidden`, `shared:{n}`, `names:{n}*`, `name:{id}`, `lbw:{monday}*` too. After a run expires, the old post looks unplayed while the board still lists the player. The new `plate:started` hash (M7b) is one small field per plate.

`devvit.json`: all menu items, forms, triggers and the scheduler task match their routes (now including "Regenerate unposted plates"). §3.5's `watchdog` and `weekly-lock` jobs aren't registered yet. `routes/scheduler.ts:23` has no catch, so one failed 09:00 rollover means no plate until a moderator posts. The same happens if cron fires a moment before 09:00:00, because `plateDateAt` still returns yesterday.

AGENTS.md: `routes/triggers.ts:40` `c.req.json<OnCommentDeleteRequest>()` is an unchecked assertion through a generic. `isPlate` and `isScored` check fewer fields than they claim. No `as` casts, interfaces or default exports.

Design questions and nits: naming needs no finished run, and share accepts late runs (intended?). `player()` falls back to the userId as username, which adds "Shared by u/t2_…". A duplicate round-12 response can return `done: false` while the winner is still writing. A first-miss tip is lost if the request fails after `claimTip`. `tallyNames` has no lock against a moderator crown. `leadingScored` reads only the first 20 names. In remove-from-board, an empty plate field becomes plate 0. The 500 path returns the raw `error.message`. `createPlatePost` can create a duplicate post if it fails after `submitCustomPost` and before the `plate:post` write.

## (c) `src/client`

All findings are from tracing; nothing was run.

| # | Where | What goes wrong | Status |
|---|---|---|---|
| C1 | `ui/App.tsx:238-253`, `ui/useRound.ts:99-101`, `state/useGame.ts:327` | Opening Leaderboard or Trophies from the menu during feedback (0.7–2.2 s, or unlimited while a first-miss tip is open) unmounts the stage; `r.pause()` returns false, so `next()` never runs. After closing, the chips come back but `pick()` returns null forever. Only a reload rescues it | Confirmed (trace). Open: needs a UI change and the headless layout harness to test (see ANIMATIONS.md §4). **Highest-value client fix** |
| C2 | `state/useGame.ts:206-216` | A failed replay of a pending pick breaks out of the loop and then `savePending({ picks: [] })` erases it; the player re-answers a round whose answer they've seen | Confirmed (trace). Open |
| C3 | `state/useGame.ts:490-494,144-153` | The 1 s clock-bank interval runs in a paused or away view (no `paused`/`awayRef` check), so inline overwrites expanded's banked clock | Confirmed in code; impact plausible (desktop, inline alive behind expanded). Open |
| C4 | `state/useGame.ts:235-244`, `runReducer.ts:170-188` | A rebuild from the server starts from `createRun` with `paused: false`, so a hidden tab or open menu counts time | Confirmed (trace). Open |
| C5 | `state/useGame.ts:437-442,183-187,261-267` | Return from expanded with a failed init still dispatches `resume` on stale state; the server's `duplicate: true` replies are ignored, so local score, pips and result diverge | Confirmed (trace). Open |
| C6 | `state/useGame.ts:203,223,235` | Logged out, any forced load rebuilds from no picks: expand or return wipes the run (maybe the known M12 gap) | Confirmed in code. Open |
| C7 | `state/useGame.ts:157-164`, `state/storage.ts:74-75` | `culori:pending` is shared by both documents; inline finishing its queue drops expanded's undelivered pick | Plausible. Open |
| C8 | `state/useGame.ts:275-281` | Any 4xx drops the queue and resyncs, so a 429/408 discards a revealed pick | Plausible. Open |
| C9 | `state/useGame.ts:199 vs 265` | An init that started before the final pick but arrives after it overwrites the finished view (loses `onTime`, trophy) | Plausible, narrow. Open |
| C10 | `ui/ResultCard.tsx:30-42,87,118-121` | The board is fetched once at mount (stale "Not ranked"); the sticker shows the local score, which can differ from the server's clamped one | Plausible. Open |

AGENTS.md: `module.d.ts:5` uses `interface CSSProperties` (needed for module augmentation; an unavoidable exception). `state/api.ts:54` `const data: T = await res.json()` is an unvalidated `any → T`, a cast in effect. Otherwise no casts, default exports, `window.location`, `alert`, inline scripts or `@devvit/public-api`.

Nits: inline rebuilds only on `focus` after expanded closes, so the first tap is swallowed. `requestExpandedMode` failing silently leaves the run paused until focus. `hold(false)` restarts the clock before the 420 ms remount entry ends. Double loads (StrictMode, focus plus visibilitychange) double-bump `epoch`. `play` is an unused effect dep (`useGame.ts:486`). The tip promise never resolves if the stage unmounts. Journeys fire before server confirmation. `/api/run/finish` is never called by the client.
