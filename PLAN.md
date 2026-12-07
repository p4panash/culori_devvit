# Culori on Reddit: port plan

Plan for porting [chromatic-valley](https://github.com/p4panash/chromatic-valley) (Expo/React Native) to a Devvit Web daily game for [Reddit's Game of the Day Hackathon](https://redditgameofday2026.devpost.com/). Written 2026-11-12, revised the same day after competitor play-testing (§8). The game is called **Culori** (Romanian for "colours"; decided 12 Nov, see `NAMING.md`). Deadline: **Tue 8 Dec 2026, 6:00 pm PT** ([rules §1](https://redditgameofday2026.devpost.com/rules)).

**How to read this.** Sections 1–5 are design and architecture. Section 6 is the ordered build plan for the implementing agent. Section 9 lists every API detail I could not confirm from the docs; check those against the installed package types in milestone M0 before relying on them.

**What I verified.** I read the hackathon overview and rules, the current Devvit docs (0.15.3, via the `.md` pages indexed at [llms.txt](https://developers.reddit.com/docs/llms.txt)), the React template at `reddit/devvit-template-react@d6ca73a`, and the original repo at `5d2801f`. For r/ColorPuzzleGame I could read only the subreddit's public feed (description and post list), not the game or its comments; see the note in §1. Notes on competing games come from your play-through in `COMPETITORS.md`, not from me. Research references in §2.4 are cited from memory unless marked "fetched".

---

## 1. Summary

**The game in five sentences.** Each day everyone gets the same 12-round colour plate, played against a count-up clock: match colours by eye, and complete colour harmonies drawn as shapes on a hue wheel. One harmony is taught per week, easy on Monday and hard on Sunday, with a finale round closing each run. Every completed plate extends your streak and can earn a trophy, shown as opt-in flair beside your name in the subreddit. After the run, players name the day's colour in the comments, and the top-voted name becomes canon and returns in later plates. On Sundays the community's vote picks next week's palette.

**Why it can win.**

- **It is not a clone.** Hexcodle, Hued and I Love Hue test matching or sorting. Harmony-as-geometry (a shape on the wheel with a missing corner) is a mechanic none of them have, and it teaches something real. Reddit's own r/ColorPuzzleGame is a tube-pouring sort puzzle ("pour colors between tubes until each tube contains only one color", per its subreddit description), so it shares the word "colour" and nothing else. It posts one "Daily Color Puzzle (date)" a day at about 00:30 UTC from its app account. Avoid titles that read like theirs: ours are "Plate № N", never "Daily Color …". You found three more colour-titled Reddit dailies: r/ColorMaps (four-colour map puzzle), r/HueBlocks (numbered block grid) and r/DesignerEye (another sort puzzle, by your description). None tests colour perception or harmony.
- **Reddit features are the content loop.** Comments name the colours, upvotes pick the winner, flair carries your streak and boss trophies, and the vote sets next week's palette. Nothing is themed around Reddit itself, which the brief penalises.
- **Calibration is built in.** Every plate is generated ahead, checked in a perceptual colour space, and run through a simulated player before it ships. The brief asks for "fair, and solvable with a well-calibrated difficulty curve" ([overview](https://redditgameofday2026.devpost.com/)).
- **It qualifies for both categories.** It is a port of your own IP, with a clean before/after trail (§4.3).

**Main risks.**

| Risk | Why it matters | Mitigation |
|---|---|---|
| Journeys events are dropped until the app is approved | Telemetry is allowlisted "after it has been approved in the review process" ([Journeys](https://developers.reddit.com/docs/capabilities/analytics/devvit-journeys)), and the hackathon asks you **not** to publish | Instrument fully anyway (M7, `JOURNEY_MAP.md`), keep our own per-pick stats and calibration counters in Redis for tuning (the funnel follows from run hashes and `fin:{n}`), and ask the Devvit team on Discord about hackathon allowlisting (§8) |
| Comments "as the user" post from the app account until approval | "`runAs: 'USER'` will operate from the app account unless the app owner takes the action" ([User actions](https://developers.reddit.com/docs/capabilities/server/userActions)) | If the comment comes back under the app's name, edit it to add "Shared by u/name"; if Reddit refuses, post nothing (§3.7, §9.33) |
| Judges are first-time players arriving mid-arc | A judge opening the post on 10 Dec knows no harmonies | Every run is self-contained: the shape is always drawn, and each run re-teaches the week's harmony before testing it (§2.3) |
| Harmonies stay too hard | This was the original's failure | Fading scaffolds, per-slot target success rates, and a weekly staircase adjustment from real data (§2.3–2.5) |
| Schedule | Two public weeks of dailies are needed before judging to show recurring content | Core complete by 21 Nov, first public plate Mon 23 Nov (§6) |
| Playing inline has a tight budget | Inline posts must load in under 1 s, score above 80 on Lighthouse and fit 512 px of height ([view modes](https://developers.reddit.com/docs/capabilities/server/launch_screen_and_entry_points/view_modes_entry_points)) | Static first paint, deferred game bundle, layout tested at 288×512 in M4; expanded mode is always one tap away (§3.1) |

---

## 2. Game design

### 2.1 Daily loop

1. **Start (inline).** The post shows the wordmark with the wheel's colours floating round it, "Plate № 14 · Thu 26 Nov", the player count, and one button: **Play** (decided 13 Nov, §9.8; the week's shape is no longer on the start screen).
2. **Run (inline by default).** 12 rounds, about 2–3 minutes, played in the post itself. One verb throughout: tap a chip. A clock counts up. No lives, no fail-out, no countdown. An expand control moves the run to full screen at any point and a collapse control brings it back; Syllo and Pocket Grids both work this way.
3. **Result card.** One screen: score, `10/12 in 1:48`, one dry line, streak, the day's top players, two actions (share, name the colour), and a Leaderboard link. Everything else is in the header menu (§2.8, decided 13 Nov, §9.13).
4. **Later visits.** The post shows your result, the countdown to the next plate, and from Thursday the palette vote.

**Changes from the original, and why.**

| Original | Reddit version | Reason |
|---|---|---|
| Endless run, 3 lives, 8→4 s countdown | Fixed 12 rounds, everyone finishes, count-up clock | Comparable results for all players. A countdown made perception rounds stressful rather than hard; a count-up clock, quick-answer bonus and run multiplier keep tempo in the game without ending anyone's run (decided 12 Nov, §8) |
| Harmonies unlock by lifetime score | Harmonies arrive by calendar week | Shared daily content; no player is locked out of today's plate |
| Castle grows per session | Boss trophies (Sunday finale) on an in-app shelf, plus streak and trophies as opt-in flair | The reward sits where other players see it, next to your name in the comments. Castle dropped (decided 12 Nov) |
| Tutorial overlays | None; a 3-round prologue and fading scaffolds | Brief: "contextual hints rather than overwhelming wall-of-text instructions" |

**Rollover.** A new plate posts at **09:00 UTC** (1 am PT, 4 am ET, 10 am CET), so it is waiting for the US morning and live through the European day. The plate's identity is its post, not the player's clock, which is the pattern Reddit's own streak guide uses ([Adding streaks](https://developers.reddit.com/docs/capabilities/notifications/adding-streaks)).

### 2.2 Run structure

The 12 rounds follow a fixed arc: introduce, develop, twist, conclude.

| Round | Kind | Target success | Notes |
|---|---|---|---|
| 1–2 | Colour match, easy | 95% | Warm-up |
| 3–4 | Colour match, medium | 88% | |
| 5 | Week's harmony, scaffold S0 | 92% | Always fully guided, every day |
| 6 | Week's harmony, one step below the day's level | 85% | |
| 7–8 | Colour match, hard | 75–80% | |
| 9 | Review harmony from an earlier week, S1 | 80% | Weeks 2+ only; a match round in week 1 |
| 10 | Colour match, hardest | 65–70% | |
| 11 | Week's harmony at the day's scaffold level (Sun: S3) | Finale + 10, capped at 92%: Mon 92% → Sun 65% | Was a flat 75%, which made Monday's finale easier than round 11 (§9.2) |
| 12 | **Finale**: week's harmony, day's level, tighter spacing | Mon 85% → Sun 55% | Worth double; supplies the day's featured colour. δ is never wider than round 11's |

Expected result is about 10 of 12 lit (measured in M2 over 60 plates: 10.05, from 10.3 on Monday to 9.8 on Sunday), a mean success rate near 84%. That sits close to the ~85% accuracy found optimal for learning in [Wilson et al. 2019](https://www.nature.com/articles/s41467-019-12552-4).

**Modes.** Daily is the game. **Practice** replaces Endless and Zen: pick any shape you have met, untimed and unscored, with a per-player staircase on scaffold level. Practice rounds are generated on the client from the shared engine. Old plates stay playable from their posts as practice; they do not affect streaks or the day's stats.

**Week view** (requested 13 Nov, §9.17). One screen showing the seven days of the current week side by side, each playable as unscored practice, so the Monday-to-Sunday ramp is visible at once: three chips on Monday, the ring fogging wider and then disappearing, the finale target falling from 85% to 55%. It is also the demo for judges and the video (§7). Days already played are the real plates. Days still to come must not spoil tomorrow's plate or the Sunday boss, so they use a **demo copy of the week**: same shape, scaffolds, chip counts and slot targets, generated from a separate seed (`demo:v{generatorVersion}:{mondayDate}`), never stored as a plate and never scored.

### 2.3 Harmonies: making them perceivable

**Diagnosis.** Your hypothesis is right, and the code shows two further causes.

1. **Knowledge, not perception.** A triadic round shows two swatches and four candidate swatches (`HarmonyChallenge.tsx`). To answer, you must know that "triadic" means +120° and rotate hue in your head. Nothing on screen shows the relationship.
2. **The wheel is not perceptual.** Harmonies are built by rotating HSL hue at fixed S and L. A triad from hue 60° at L 52 comes out with OKLab lightness 0.88, 0.82 and 0.65, so the three colours do not look like a balanced set.
3. **Distractor spacing is uneven.** `colorDistance` is Euclidean distance in HSL, which is not perceptual. I measured a +15° HSL hue step at S 75, L 52: it is ΔE_OK 0.031 near green and 0.128 near cyan, a fourfold difference in visibility for the "same" difficulty.

**Fix, part one: a perceptual wheel.** Generate all harmony colours in OKLCH at one lightness and one chroma per palette, then convert to sRGB hex ([Oklab, Ottosson 2020](https://bottosson.github.io/posts/oklab/), fetched). I checked the sRGB gamut: the largest chroma available at every hue is 0.119 at L 0.70, 0.122 at L 0.72 and 0.127 at L 0.75, limited by cyan near h 200 (measured in M1, `gamut.test.ts`). So a ring at L 0.72, C 0.12 is fully in gamut, evenly light, and equal angles are equal perceived steps. With constant L and C, the distance between two hues δ apart is `2·C·sin(δ/2)`, which makes difficulty a single dial:

| Hue gap δ at C 0.12 | 15° | 20° | 30° | 45° | 60° |
|---|---|---|---|---|---|
| ΔE_OK | 0.031 | 0.042 | 0.062 | 0.092 | 0.120 |

The look is soft and pastel, close to the original's Monument Valley palette. One consequence to accept: on the perceptual wheel the colour opposite yellow (h 110, `#A9AB4A` at L 0.72) is periwinkle (h 290, `#A497EA`), not the violet of the art-school RYB wheel; pure blue (h ≈ 265) sits about 25° clockwise past 6 o'clock (measured in S1, §9.6). The field guide should say so in one line.

**Fix, part two: the wheel is the question.** Harmony rounds show a hue ring with the harmony drawn as a shape inscribed in it. Known corners are filled dots in their colours. One corner is an empty socket. The player picks the chip that belongs in the socket. The wheel's orientation is fixed forever (yellow at 12 o'clock, warm colours clockwise, periwinkle at 6; `TOP_HUE` 110 in `plates-preview.ts`) so that players build a spatial memory of where hues live. The same ring appears in the wordmark, the loader and the result card.

| Harmony | Shape on the ring | In-game label | Hidden corner |
|---|---|---|---|
| Complementary | **Bridge**: a diameter | "Finish the bridge" | Either end |
| Triadic | **Triangle**: equilateral | "Finish the triangle" | Any corner |
| Tetradic | **Square** | "Finish the square" | Any corner |
| Analogous | **Fan**: three dots 45° apart joined by a path (was 30°, §9.52) | "Continue the fan" | Either end; the mirrored position is excluded from the choices |
| Split-complementary | **Arrow**: narrow isosceles, base plus 150° and 210° | "Finish the arrow" | Either base corner |
| Monochromatic | **Stair**: steps along one spoke from rim towards centre, same hue, stepping lightness | "Finish the stair" | Any step |
| Double-complementary | **Crossing**: two bridges 30° apart | "Finish the crossing" | Any corner |

The theory name ("Triad") appears after the player's first correct answer for that shape, as a quiet caption, and then in the field guide. It also appears in the one-time tip after the first miss on that shape (decided 13 Nov, §9.9). Players meet the thing before its name.

**Feedback teaches the geometry.** On a pick, the chosen chip flies to its true position on the ring and the shape is drawn through it. A right answer makes a regular shape that settles with a soft chord. A wrong answer makes a visibly lopsided shape; then the correct chip glides in and the shape trues up. No text. The lopsided shape is the explanation.

**Match rounds reveal the miss.** On a wrong match, the pick and the target fill the stage edge to edge, labelled Target and Yours, with one short phrase saying how they differ: a size word ("A touch", "A bit", "Clearly") and the one or two largest of lighter/darker, redder/greener, yellower/bluer, e.g. "A bit lighter and yellower" (decided 13 Nov, §9.10; was ΔE_OK × 100 as a number). A right answer simply merges into the target.

**Scaffold levels.** The same round is harder or easier depending on how much of the wheel is shown. This is fading of worked examples (Renkl & Atkinson's work on example-to-problem transitions; from memory).

| Level | What is shown | Skill used | Finale day |
|---|---|---|---|
| S0 Lit ring | Full ring, shape, socket. The answer colour is visible on the ring under the socket | Match a chip to a place on the ring | Mon |
| S1 Fogged arc | Ring fades out around the socket: ±50° on easy slots, widening on harder ones until it covers the whole chip run (§9.16) | Extrapolate the gradient | Tue, Wed |
| S2 Dots only | No ring. Known corners at their positions, shape outline with socket | Recall which hues live where | Thu, Fri |
| S3 Open shape | ~~Known corners and their edges only; no socket marker~~ **Drawn as S2 since 28 Nov** (§9.69): full outline and the empty corner | Complete the shape mentally | Sat |
| S4 Swatches | ~~Plain swatches in a row plus a small shape icon; the wheel assembles after the answer~~ **Drawn as S2 since 28 Nov** (§9.70): the wheel with the shape and its empty corner | The original game's format | Sun finale only (not in Square week, §9.4) |

**Square relief.** Square weeks run one scaffold level lower from S2 up: Thu–Fri at S1, Sat–Sun at S2, and the Sunday boss at S3. With four chips the square's δ can't exceed 36°, and the simulated player can't reach the S2+ targets below that (§9.4; decided 12 Nov). `SCAFFOLD_RELIEF` in `config.ts` lists the shapes this applies to.

**Distractors.** Choices differ from the answer in hue only, same L and C. The chips are a run of hues δ apart with the answer at a random position in the run, so neither spacing nor rank gives it away (a literal ±δ set with three chips always puts the answer in the middle). The run stays inside the arc between the socket's neighbouring corners and never jumps over a corner. δ is solved per round for the slot's target success, between 20° and 60°, capped further by the shape: the run must fit between the socket's neighbours, so with four chips a square stops at 36° (ends allowed to 25.7°) and a triangle at 48° (ends to 34°); 20° is ΔE 0.042, twice the 0.02 just-noticeable difference used for ΔE_OK in CSS Color 4 (from memory). Monday uses three chips, other days four.

### 2.4 Teaching arc

**Within a run.** Round 5 is always S0 and round 6 is one step below the day's level, so every run re-teaches the week's shape before rounds 11 and 12 test it. A player who first arrives on a Sunday still gets two guided repetitions.

**Within a week.** The finale climbs S0 → S4 from Monday to Sunday (S0 → S3 in Square week, §2.3) while its target success falls from 85% to 55%, the same rhythm as the NYT crossword's Monday-to-Saturday ramp. δ does not tighten across the week: the generator solves it for the target, and as the scaffold hides more of the ring it has to stay roughly level to hold the target (finale mean δ 23–28° every day in M2, §9.2). Within a day the finale's δ is always at most round 11's.

**Across weeks.** One new shape per week, ordered by geometric simplicity. Earlier shapes return in round 9.

| Week (Mon–Sun) | Shape | Note |
|---|---|---|
| 23–29 Nov | Bridge | First public week |
| 30 Nov–6 Dec | Triangle | |
| 7–13 Dec | Square | Submission 8 Dec; judging 9–16 Dec |
| 14–20 Dec | Fan | |
| 21–27 Dec | Arrow | |
| 28 Dec–3 Jan | Stair | |
| 4–10 Jan | Crossing | |
| After | Remix weeks: two shapes alternate, finales at S3–S4 | |

**First-time players.** A three-round unscored prologue (about 15 seconds): a two-chip match that cannot be failed, a four-chip match that shows the reveal, and one S0 round of the week's shape. **Only on Friday, Saturday and Sunday plates, and only for a player who has never started a run** (decided 13 Nov, §9.11). Someone whose first plate is Monday–Thursday never sees it: those days are easy enough to learn by playing, and they won't be first-timers by Friday. The server decides and records it, so it shows at most once per account. This is the only per-player difference; the plate itself is identical for everyone.

**What I borrowed.**

| Source | Idea used |
|---|---|
| Wordle | One puzzle a day, feedback is the tutorial, spoiler-free share grid |
| NYT Crossword | Difficulty rises through the week |
| I Love Hue | No instructional text; the gradient itself is the hint |
| Duolingo | Learn the pattern by doing before naming it; streak as the retention loop; difficulty tuned to a target success rate ([Birdbrain](https://blog.duolingo.com/learning-how-to-help-you-learn-introducing-birdbrain/), fetched for existence only) |
| Nintendo, Koichi Hayashida | Four-step level structure: introduce, develop, twist, conclude ([Game Developer](https://www.gamedeveloper.com/design/koichi-hayashida-s-4-step-level-design)) |
| Syllo (Reddit) | One streak bit per day in Redis, keyed to the post date ([Adding streaks](https://developers.reddit.com/docs/capabilities/notifications/adding-streaks)) |

### 2.5 Calibration

**Dials.**

| Dial | Range | Applies to |
|---|---|---|
| Nearest-distractor ΔE_OK | Band per tier: easy 0.08–0.18, medium 0.05–0.10, hard 0.04–0.07, hardest 0.03–0.05; never below 0.03. Solved values in M2: 0.082, 0.054, 0.043, 0.035 | Colour match |
| Hue gap δ | 20°–60°, solved per round | Harmony |
| Scaffold level | S0 → S4 | Harmony |
| Chip count | 3 (Monday) or 4 | Both |

The day-of-week band shift (Mon +20%, Sun −15%) is dropped: slot targets are fixed per slot, so shifting the bands would only push predicted success outside its ±7 points. The weekly ramp comes from the scaffold level, the finale target and Monday's three chips (§9.2).

**Before any real data: a simulated player.** For each round, run 2,000 simulated answers. The observer perceives each colour with Gaussian noise in OKLab (RMS radius 0.025 to start, so σ ≈ 0.0144 per axis) and, for harmony rounds, estimates the socket angle with noise set by scaffold (S0 0°, S1 8°, S2 15°, S3 22°, S4 30° to start; S3 and S4 at 15° since §9.80). It picks the nearest chip. The generator searches each round's dial (ΔE or δ) for the value whose simulated success is closest to the slot target; the stored prediction is seeded so the validator reproduces it exactly. A plate is accepted only if every round's predicted success rate falls within ±7 points of its slot target in §2.2. For harmony rounds that is the **designed** success, averaged over every valid answer position at the round's δ (δ is solved on it, so spacing doesn't reveal where the answer sits); the round as drawn must be within ±15 (§9.5, decided 13 Nov).

**With real data.** Each pick increments Redis counters for its cell (`harmony | scaffold | δ`, or the ΔE band for match rounds). Every Sunday, before generating the next week:

1. For each cell with at least 50 answers, compare observed success with the target.
2. If it is off by more than 8 points, move that slot's δ by one 5° step (or its ΔE band by one step) in the correcting direction.
3. Refit the observer's noise values so the simulation tracks reality.

**What Journeys contributes.** The Journeys dashboard reports daily aggregates only: start rate, completion rate, sessions per user and median session duration ([Journeys dashboard](https://developers.reddit.com/docs/capabilities/analytics/journeys-dashboard)). Use those for the funnel. Targets: start rate above 60%, completion above 85%, median session 2–3 minutes. Per-round tuning comes from our own Redis counters, because Journeys does not expose per-event breakdowns.

### 2.6 Scoring, streaks, trophies

**Score.** Every run ends in one score, shown with windows lit and time: `2,410 · 10/12 in 1:48`. Players rank by score. (Decided 12 Nov; this replaces the earlier lit-then-time ranking.)

| Part | Rule |
|---|---|
| Base | 100 for a correct round, 0 for a miss |
| Quick bonus | Up to +50 on a correct round: full within 5 s, falling in a straight line to zero at 15 s (changed 16 Nov from 3 s and 12 s, §9.36), measured from when the round is fully drawn |
| Run multiplier | Starts at ×1.0 and rises by 0.1 with each consecutive correct answer, capped at ×2.0. A miss resets it to ×1.0. This is what a miss costs beyond its own round, in place of lives |
| Finale | Round 12 counts double |
| Maximum | 3,075 (twelve correct, all within 5 s) |

The running score and the current multiplier sit in the header next to the clock. On a correct answer the points earned rise from the chip into the score. The clock counts up, is always visible, pauses when the page is hidden and has no limit.

**Leaderboard.** Three tabs, **Today**, **This week** and **All time** (decided 13 Nov, §9.12), opened from the Leaderboard link on the result card (which replaced "More", §9.13) or by tapping the standing line. Today is the plate's board, ranked as below. This week sums each player's on-time scores over the plates of the current Monday–Sunday week, with plates played ("2 of 2") under the points. All time sums every on-time score since Plate № 1, with plates played. Every row shows the player's current streak ("8-day streak").

- **Rows.** Rank, Reddit avatar, username, current streak, score, and time (Today) or plates played (week, all time). Top 10, then your own row, always pinned at the foot, with your rank ("41st of 1,204"). Inline, the top 10 scroll inside the list while the tabs and your row stay put; expanded, all ten fit.
- **Avatars.** `reddit.getSnoovatarUrl(username)` on the server, cached per user when a run finishes. It returns nothing for users without an avatar; they get a disc in the colour of their best-matched round.
- **Fastest.** One line above the board: "Fastest: u/x, 1:12". Only runs with at least 10 windows lit qualify, so random tapping cannot take it.
- **Live.** The board refetches every 15 s while it is open. Devvit has a realtime capability, but polling is enough here and has fewer parts to fail.
- **Who appears.** Logged-in players only. The first time a player finishes, the result card says "You're on today's board" with a "Hide me" control; hidden players keep their rank privately.
- **Cheating.** The client holds the answers, and in a match round the right chip has the same hex as the target, so a script can score perfectly. No design prevents that in a perception game. The board therefore carries limits: the server re-scores every run, clamps round times to its own clock, discards any round answered in under 400 ms from the bonus, and moderators get a "Remove from leaderboard" action. I recommended against a named board for this reason; you chose it for the Reddit feel, which is a fair trade at hackathon scale.

**Streak.** A plate counts for the streak if finished before the next plate posts. Storage follows the Syllo pattern: one bit per day in a yearly bitfield. A missed day resets the current streak; trophies already earned are kept, and the best streak is stored (`user:{id}.bestStreak`).

**Trophies: boss rounds only** (decided 12 Nov). The boss is the **Sunday finale**: round 12 of the week's last plate, at S4 (S3 in Square week) with the tightest spacing (§2.4). Answering it correctly earns that week's trophy, a glyph for the week's shape (╱ Bridge, △ Triangle, □ Square, and so on). That makes one chance a week, one trophy per shape, and in remix weeks a trophy for the pair. Nothing else earns a trophy: not streak length, not play count, not score. Old Sunday plates replayed as practice do not count.

- **In app.** A trophy shelf, opened from the header menu: one slot per shape in calendar order, filled in its plate colour with the week and date when earned, a blank outline when missed or still to come. On the Sunday result card, a correct finale shows the new trophy as the sticker's last line. A missed boss shows the empty slot and nothing more, in keeping with the game's single dry line.
- **Flair.** Opt-in, asked once, the first time a player earns a trophy or a streak flair, because the Devvit rules require consent "before making any modification to redditors' accounts" ([Devvit rules](https://developers.reddit.com/docs/devvit_rules)). Text is the highest streak tier reached plus earned glyphs, e.g. `30 days · ╱ △ □`, or just `╱ △` with no tier yet. Background is the plate colour of the most recent award (boss win or tier).
- **Streak flairs** (decided 12 Nov). Tiers at **10, 30 and 100** consecutive days. A tier is earned once and kept when the streak breaks (it reads from `bestStreak`, not the current streak), so flair never steps down. The tiers appear in flair only; they are not trophies and do not go on the shelf. The current streak itself shows in app on the result card.
- These are in-game trophies; apps cannot award Reddit profile trophies (no such API in the 0.15.3 types).

**Rewards, complete list.** In-app boss trophies, the per-plate leaderboard, and flair (boss glyphs plus streak tiers at 10, 30, 100 days). Plus the credit for a crowned colour name (§2.7). Nothing else is planned.

### 2.7 Community features

**Name today's colour.** The featured colour is the finale's answer.

- The result card has a button, "Name this colour" (kept over "Name this palette": one colour is easier to name, a crowned name returns as a single match target, and the palette has its own vote; §9.13). It opens an in-app sheet first: the colour at full size with its hex, the three leading names with author and votes, "Crowned at 09:00 UTC", and **Suggest a name**, which opens a native form (`showForm`) with one text field and a submit button labelled "Comment as u/you", so no typing happens inside the inline post. Submitting posts a top-level comment as the user: `**Dusty Plum** — my name for Plate № 14's colour`.
- This matches the rule that user-entered text shown in the app must be published "with reportable, actionable attribution — such as posts or comments submitted as the user" ([Devvit rules, user actions](https://developers.reddit.com/docs/devvit_rules)).
- Validation: 2–24 characters, at most three words, letters, spaces, hyphen and apostrophe only, no links or usernames (the character rule already excludes them), banned words from `@2toad/profanity` in twelve languages, whole words only (§9.28), one name per user per plate, duplicates rejected with "already suggested, go upvote it".
- At rollover a scheduler job reads each stored comment's `score`, skips removed or deleted ones, and crowns the highest (earliest wins ties). The winner is shown on the next day's start state ("Yesterday: *Dusty Plum*, named by u/x") and joins the pool of named colours used as colour-match targets in later plates, with credit.
- Moderators get two comment menu actions: "Crown this colour name" and "Disqualify this colour name". An `onCommentDelete` trigger removes the entry, which honours user deletions.

**Share result.** A button posts the grid as a reply to the app's stickied "Results" comment, as the user. The rules require exactly this: "For generic score comments, reply to a sticky comment." Lit rounds use the nearest coloured square emoji for that round's hue; misses are black.

```
Plate № 14 · 2,410 · 10/12 in 1:48 · streak 6
🟧🟩🟦🟪
🟨⬛🟥🟦
🟩🟪⬛🟧
```

A second button opens the native share sheet (`showShareSheet`) for off-Reddit sharing. Both sit on a card that Share opens, with the grid as it will post (§9.28).

**Next week's palette.** A palette is the light the valley is seen in: ring lightness and chroma, the hue region favoured in match rounds, and the paper tone. **It has its own post, one a week** (decided 13 Nov, §9.14): on Thursday at 09:00 UTC the rollover also creates "Next week's palette · 30 Nov – 6 Dec", showing three or four candidates as swatch strips. One tap votes; one vote per user. The header menu's "Next week's palette" item opens that post (`navigateTo`). Each candidate gets a dry-run generation of the full week when the vote opens, so any winner is known to work. The vote locks Sunday 20:00 UTC, the post then shows the winner, and **only then are next week's plates generated**, with the winning palette and every colour name crowned so far.

**Subscribe.** A separate "Join r/…" item in the header menu, shown until used. The rules forbid merging it with any other action.

### 2.8 End screen

One card, no sequence of screens (the brief: "Don't overwhelm players with multiple end screens").

One result, two actions.

1. Today's 12 rounds lighting in order, then the result as a sticker: the score large, `10/12 in 1:48` beneath it, and the streak.
2. One result line in a dry voice, picked by result band. The tone is deadpan and never cruel. About 40 lines, all our own, hand-written, kept in `shared/lines.ts`, and chosen by plate number so everyone in a band sees the same line that day. The line is also the first line of the share comment.
3. Standing: the avatars of the day's top three, then "41st of 1,204 · 62% got the finale". Tapping it opens the leaderboard.
4. Two buttons: **Share** and **Name this colour**.
5. **Leaderboard**, a quiet link under the buttons (it replaced "More", decided 13 Nov, §9.13). Trophies, the distribution, the palette vote, Practice, the field guide and Join are in the header menu.

For logged-out players, the two buttons are replaced by "Log in to keep your streak", which calls `showLoginPrompt` at this natural stopping point as the [logged-out guide](https://developers.reddit.com/docs/guides/logged-out-users) recommends. Their run is kept in `localStorage` and migrated on the next load.

---

## 3. Architecture

### 3.1 Split

| Layer | Runs | Contents |
|---|---|---|
| `src/shared` | Both | Pure TypeScript: colour maths, seeded PRNG, round generators, validator, simulated observer, scoring, types. No DOM, no Devvit imports |
| `src/server` | Devvit serverless Node, Hono | Plate storage, runs, streaks, stats, Reddit API calls, scheduler, menu, triggers |
| `src/client` | Webview iframe | One game UI (React 19) mounted by two entrypoints: `inline` (default) and `expanded` |

The client calls `/api/*` with `fetch`; the server has a 30 s request limit, 4 MB payload, no streaming or websockets, and the client cannot make external requests ([Devvit Web](https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview)). So fonts are bundled, and sound is synthesised with WebAudio.

**Inline and expanded.** The default entrypoint is the game itself, played in the post. The header's expand control calls `requestExpandedMode(event, 'expanded')`; in expanded mode the same control calls `exitExpandedMode(event)`. The two modes are separate documents, so nothing is handed over in memory: every pick is already stored on the server, and each view asks `/api/init` for the run and resumes at the current round with the stored clock. Time spent on the round in progress is carried in `localStorage`, falling back to restarting that round's time. To meet the inline budget, `inline.html` paints the start state from static HTML and inlined CSS, and the game bundle loads deferred. If Lighthouse is under 80 in M4, alias React to Preact for the inline entry before cutting features. (Measured in M4: 98 with gzip, 89 without; React stays, §9.16.) Unconfirmed picks are also kept in `localStorage` and sent first by the next view, because a view can close mid-request (§9.16).

**Answers and trust.** The client receives the full plate, including answers, so feedback is instant. Each pick is also posted to the server in the background and locked there on first write. The server re-scores from its own stored plate, and clamps each reported round time to the wall-clock time since the previous pick (plus 250 ms for network jitter, §9.3). This stops replays and instant scripted answers from earning the quick bonus; it does not stop a script that waits half a second per round, or someone reading hex values, which no perception game can.

**Colour output.** The engine emits sRGB hex strings, and the UI paints game colours from those, never from CSS `oklch()`. That keeps colours identical across standard and wide-gamut screens.

### 3.2 Devvit features used

| Feature | API | Doc |
|---|---|---|
| Custom post, two entrypoints | `reddit.submitCustomPost({ title, entry, postData, textFallback, styles })` | [Creating a custom post](https://developers.reddit.com/docs/capabilities/creating_custom_post) |
| Inline ↔ expanded | `requestExpandedMode(event, 'expanded')`, `getWebViewMode()`, `exitExpandedMode(event)` from `@devvit/web/client`. All return `void`, need a trusted event, and `exitExpandedMode` throws when already inline. Detect the return to inline with `window` `focus` (the mode listener is deprecated) | [Launch screen customization](https://developers.reddit.com/docs/capabilities/server/launch_screen_and_entry_points/launch_screen_customization) |
| Native form for the colour name | `showForm` from `@devvit/web/client` | [Forms](https://developers.reddit.com/docs/capabilities/client/forms) |
| Post data (2 KB) | `postData` on create; `context.postData` on client | [Post data](https://developers.reddit.com/docs/capabilities/server/post-data) |
| Redis | `redis` from `@devvit/web/server`: strings, hashes, sorted sets, `bitfield`, `hSetNX`, `watch/multi/exec` | [Redis](https://developers.reddit.com/docs/capabilities/server/redis) |
| Scheduler | `scheduler.tasks` in `devvit.json`; `scheduler.runJob`, `listJobs`, `cancelJob` | [Scheduler](https://developers.reddit.com/docs/capabilities/server/scheduler) |
| Triggers | `onAppInstall`, `onAppUpgrade`, `onCommentDelete` | [Triggers](https://developers.reddit.com/docs/capabilities/server/triggers) |
| Menu actions | `menu.items` with `location`, `forUserType`, `endpoint`; respond with `UiResponse` | [Menu actions](https://developers.reddit.com/docs/capabilities/client/menu-actions) |
| Comment as user | `reddit.submitComment({ id, text, runAs: 'USER' })`; `permissions.reddit: { "enable": true, "scope": "user", "asUser": ["SUBMIT_COMMENT"] }`. The schema calls `asUser` "not currently in use", but without it the call throws "UserActions plugin is not enabled" (play-test, §9.28). Client can check the grant first with `canRunAsUser(event)` from `@devvit/web/client` | [User actions](https://developers.reddit.com/docs/capabilities/server/userActions) |
| Subscribe | `reddit.subscribeToCurrentSubreddit()` | same |
| Avatars | `reddit.getSnoovatarUrl(username)` → URL or `undefined` | [RedditClient](https://developers.reddit.com/docs/api/redditapi/RedditClient/classes/RedditClient) |
| Read votes | `reddit.getCommentById(id)` → `comment.score`, `comment.removed` | [Comment](https://developers.reddit.com/docs/api/redditapi/models/classes/Comment) |
| Sticky comment | `comment.distinguish(true)` | same |
| Flair | `reddit.setUserFlair({ subredditName, username, text, backgroundColor, textColor })`; `textColor` is `'dark'` or `'light'`, `backgroundColor` a hex like `#FFC0CB` | [RedditClient](https://developers.reddit.com/docs/api/redditapi/RedditClient/classes/RedditClient) |
| Pin the daily | `post.sticky(1)` | [Post](https://developers.reddit.com/docs/api/redditapi/models/classes/Post) |
| Journeys | `telemetry` from `@devvit/analytics/client/reddit` (0.15.3: `appReady`, `startJourney`, `progress`, `interaction`, `endJourney`, `getActiveJourneyId`, `setJourneyId`, `clearJourneyId`), each returning `{ receipt: { status, message } }`; `permissions.journeys: true`. `createTelemetryRouter()` is an **Express** router, so M7 serves the same five routes from Hono over the server `telemetry` client (§9.34). Installed in M7 | [Journeys](https://developers.reddit.com/docs/capabilities/analytics/devvit-journeys) |
| Sharing | `showShareSheet({ title, text, data })` (`data` at most 1,024 characters), `getShareData()` | [Logged-out guide](https://developers.reddit.com/docs/guides/logged-out-users) |
| Share image | `media.upload({ url: dataUrl, type: 'image' })`, then `styles.shareImageUrl` (under `styles` in both `submitCustomPost` and `devvit.json`) | [Media uploads](https://developers.reddit.com/docs/capabilities/server/media-uploads) |
| Text fallback | `textFallback: { text }` for old Reddit and search | [Text fallback](https://developers.reddit.com/docs/capabilities/server/text_fallback) |
| Tests | `createDevvitTest()` from `@devvit/test/server/vitest` (`@devvit/test@0.15.3`, a dev dependency since M3; not in the template) | [Testing](https://developers.reddit.com/docs/guides/tools/devvit_test) |

Not used: payments, realtime, HTTP fetch, push notifications (gated beta for established games).

`devvit.json` sketch:

```json
{
  "name": "culori-game",
  "post": { "dir": "dist/client", "entrypoints": {
    "default": { "entry": "inline.html", "height": "tall",
      "styles": { "backgroundColor": "#RRGGBBAA", "backgroundColorDark": "#RRGGBBAA" } },
    "expanded": { "entry": "expanded.html" } } },
  "server": { "dir": "dist/server", "entry": "index.cjs" },
  "permissions": { "redis": true, "media": true, "journeys": true,
    "reddit": { "enable": true, "scope": "user", "asUser": ["SUBMIT_COMMENT"] } },
  "dev": { "subreddit": "Culori_dev" }
}
```

Checked against the 0.15.3 schema in M0: `"inline"` is deprecated and has no effect (every entrypoint shows inline and any can be expanded); `name` is 3–20 characters matching `^[a-z][a-z0-9-]*$`; entrypoint `styles` takes `backgroundColor`, `backgroundColorDark` (both eight-digit `#RRGGBBAA`), `height` (`short`, `regular`, `tall` or 72–512 px) and `shareImageUrl`.

### 3.3 Determinism and the plate pipeline

**PRNG.** `sfc32` seeded from a `cyrb128` hash of `plate:v{generatorVersion}:{YYYY-MM-DD}:{attempt}`. Every function in the engine takes an `rng` argument. A lint rule bans `Math.random` in `src/shared`.

**Pipeline**, run on the server by the weekly job and on install:

1. Read the week's config: shape, palette, per-slot dials.
2. For each date, generate 12 rounds from the seed.
3. Validate (below). On failure, increment `attempt` and regenerate, up to 50 times.
4. Store the finished plate as JSON. Stored plates are immutable, so later engine changes never alter a published or queued day.
5. Keep 14 plates queued, counting the live one, as far as built shapes reach (§9.3). **From M9: plates exist only through the end of the current week.** `weekly-lock` generates the next Monday–Sunday after the vote locks, using the winning palette and the colour-name pool as of that moment (§9.14).

**Validation checks per round.**

| Check | Rule |
|---|---|
| Gamut | Every colour is in sRGB without clipping |
| Separation | Every pair of distractors is at least ΔE_OK 0.04 apart; the answer and any distractor at least 0.03 (the hardest band reaches 0.03, so 0.04 cannot apply to answer pairs) |
| Band | Match: answer-to-nearest-distractor distance is inside the tier's band. Harmony: δ in 20°–60°, and the finale's δ at most round 11's |
| Uniqueness | Exactly one choice satisfies the harmony within δ/2; mirrored valid positions are excluded. Match: exactly one chip equals the goal |
| Collision | No distractor within δ/2 of a visible corner's colour, and the chip run does not cross a corner |
| Predicted success | Simulated observer is within ±7 points of the slot target, and the stored prediction reproduces from its seed. Harmony: the designed success (averaged over answer positions) within ±7 and reproducing; the round as drawn within ±15 (§9.5) |
| Structure | Slots follow §2.2 for the weekday, every hex equals its stored OKLCH, the featured colour is the finale answer |
| Colour-vision | Match rounds: answer and every distractor stay at least ΔE 0.025 apart under protan, deutan and tritan simulation ([Machado et al. 2009](https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html)) |
| Variety | Across the plate, answers cover at least five of six hue zones (reuses the original's hue-zone logic) |

A dev script, `npm run plates:preview`, writes an HTML contact sheet of the next 28 plates (from today or the epoch, whichever is later) to `dist/plates-preview.html`, with each round's ΔE or δ, predicted success and any warnings, for you to eyeball. Flags: `-- --from YYYY-MM-DD --days N --out FILE`. Warnings flag patterns a player could exploit (the answer is the middle chip in most match rounds; at this δ the answer can never be an end chip); they do not reject the plate.

### 3.4 Redis schema

Devvit Redis cannot list keys, so every collection has an index ([Redis key design](https://developers.reddit.com/docs/capabilities/server/redis)). Storage for unpublished apps is 100 MB per installation; this schema stays far under it.

| Key | Type | Contents |
|---|---|---|
| `cfg` | hash | `currentPlate`, `queuedThrough`, `queueBlocked` (first unbuildable date and why). (The Results comment moved to `results:byPost`, §9.28.) Epoch and generator version are code constants; each plate carries its own `generatorVersion` |
| `plate:{n}` | string | Plate JSON: date, week, shape, palette, 12 rounds with answers, featured hex |
| `plate:byPost` | hash | `postId → n` |
| `plate:post` | hash | `n → postId` |
| `lock:post:{n}` | string | `incrBy` lock, 60 s expiry, held while one rollover creates the post |
| `week:{isoWeek}` | string | Shape, palette id, per-slot dials |
| `run:{n}:{userId}` | hash | `p0…p11`, each `choice,ms,arrivedAt` in one field written with `hSetNX` (ms is the clamped round time), `startedAt`, `doneAt` (`hSetNX`, gates the board and streak), `lit`, `score`, `ms` (total). Expires 60 days after the last write |
| `lb:{n}` | sorted set | `userId → score × 10⁶ + (999,999 − min(ms, 999,999))`, so order is score, then time; top 10 via `zRange` in reverse, rank via `zRank` / `zCard` |
| `fast:{n}` | sorted set | `userId → ms`, only runs with at least 10 lit |
| `lbw:{mondayDate}` | sorted set | `userId → total on-time score` for that Monday–Sunday week, `zIncrBy` once per finished run (§9.12) |
| `lbw:{mondayDate}:plays`, `lba:plays` | hash | `userId → plates counted`, `hIncrBy` alongside |
| `lba` | sorted set | `userId → total on-time score` since Plate № 1 |
| `lb:{n}:hidden` | hash | `userId → removed` for runs a moderator took off the boards (guards a second removal). "Hide me" is `user:{id}.lbHidden`, one flag for every board (§9.18) |
| `fin:{n}` | hash | `n` on-time finishers, `c` of them got the finale ("62% got the finale") |
| `trophies:{id}` | hash | week index → `shape,hex,date`, one `hSetNX` per boss win |
| `dist:{n}` | hash | `lit count → players` |
| `stats:{n}` | hash | Per slot s = 1–12: `r{s}:n` answers, `r{s}:c` right, `r{s}:pick{k}` answers on chip k, `r{s}:ms` summed clamped time. First write of each pick only, made before the plate closes (late runs are practice, §9.35); "Reset my run" subtracts what counted (§9.34) |
| `stats:{n}:ms:{s}` | sorted set | `userId → clamped ms` on slot s, so the report reads an exact median by rank |
| `calib` | hash | Cumulative per cell: `{shape}|S{k}|{δ}:n` and `:c` (δ in whole degrees); `match|{tier}:n` and `:c` (`easy`, `medium`, `hard`, `hardest`) |
| `user:{id}` | hash | `name`, `avatar` (cached URL), `disc` (fallback avatar colour), `lbHidden`, `subscribed` (Join used), `joined` (ms of the first run start, `hSetNX`), `onboarded` (ms the prologue was shown, `hSetNX`), `tip:match`, `tip:bridge`, `tip:triangle`, … (ms each first-miss tip was shown, `hSetNX`), `plays` (plates completed), `streak` and `streakDate` (current streak as of the last finished plate, for board rows), `bestStreak`, `trophies`, `flairOptIn`, `glyphs`, `cvd`, `sound` (§9.11) |
| `streak:{id}:{year}` | bitfield | One `u1` per day of year, offset 0 = 1 January, keyed by the plate's date |
| `mastery:{id}` | hash | Per shape: seen, correct, practice scaffold level |
| `results:byPost` | hash | `postId → commentId` of the app's stickied Results comment, one per post (§9.28) |
| `shared:{n}` | hash | `userId → commentId|permalink`, one share comment per player per plate (`hSetNX`) |
| `names:{n}` | sorted set | `commentId → createdAt`, every name on the plate |
| `names:{n}:{colour}` | sorted set | The names for one colour (colour id = hex without `#`, M8b) |
| `names:{n}:users` | hash | `userId → commentId` (`hSetNX` enforces one name per player per plate) |
| `names:{n}:{colour}:norm` | hash | `normalisedName → commentId` (duplicate check, per colour) |
| `name:{commentId}` | hash | `userId`, `username`, `text`, `norm`, `plate`, `colour`, `source` (`cards`/`typed`), `permalink`, `createdAt`, `duels`, `wins`, `disqualified`. Deleted with its comment |
| `named` | hash | Before M8b: `n → crown JSON` for the featured colour. Read only now |
| `crowned` | hash | `colour → {plate, name, by, hex, commentId, byMod, date, userId}`: canon colour names, one per colour (M8b) |
| `atlas` | sorted set | `colour → plate number` crowned on: the Colour Atlas |
| `namers` | sorted set | `userId → crowns × 10⁶ + duel wins`: the Namers board |
| `court:{n}:{userId}` | hash | `colour` (spin), `redrawn`, `d{k}` (duel k: `idA,idB,colour`), `v{k}` (side picked), `a{k}` (`agreed,others`). 60-day expiry |
| `pair:{n}:{a}|{b}` | hash | `side id → votes` for one pair of names (ids sorted). 60-day expiry |
| `vote:{week}` | string | Candidates JSON and status |
| `vote:{week}:voters` | hash | `userId → candidateId`, one vote each, movable until the lock (§9.57) |
| `week:{monday}` | string | `WeekConfig` JSON: palette, `poolVersion`, source, lock cursor (§9.57) |
| `pool:order`, `pool:byHex`, `pool:len` | hash, hash, string | The append-only crowned-colour pool (§9.57) |
| `vote:{week}:tally` | hash | `candidateId → count` (`hIncrBy`) |

### 3.5 Scheduler jobs

The live plate at any moment is the one dated `now − 9 h` (UTC), so between midnight and 09:00 it is still yesterday's. A plate closes at 09:00 UTC the day after its date, whether or not the next post exists yet. Install and upgrade triggers run the same rollover as `daily-rollover`, so an upload that adds a shape also extends the queue.

Limit is 10 recurring jobs per installation; this uses three, plus the one-off `palette-work` that carries on a dry-run or lock past its time budget (§9.57).

| Task | Cron (UTC, see §9) | Does |
|---|---|---|
| `daily-rollover` | `0 9 * * *` | Top up the plate queue. Create the live plate's post if `plate:post` has no entry (idempotent, locked). Pin it (soft-fail). Built in M3. M6: first crowns the plate that just closed (the tally, inline), then posts, then adds the stickied Results comment (§9.28) |
| `weekly-lock` | `0 20 * * 0` | Close the vote, run the calibration step, write next week's config, snapshot the colour-name pool, generate and validate the week's seven plates, update the vote post with the winner. The vote post itself is created by `daily-rollover` on Thursdays (§9.14) |
| `watchdog` | `15 * * * *` | If today's post is missing, run the rollover. After Sunday 20:00, if next week's plates are missing, run `weekly-lock` again (idempotent). If a plate is still missing at its rollover, generate that one day with the last locked palette, so a failed vote never costs a plate |
| ~~`names-tally`~~ | (not a job, §9.28) | Runs inside `daily-rollover`: reads up to 400 names in parallel batches of 20, crowns the winner. A cursor job is only needed past a few hundred names a plate |

### 3.6 Journeys events

A journey is one plate run. `Journey.Start` must be "an explicit user action (like pressing 'Play')" and events fire on `touchEnd`/`click`, never on views ([guidelines](https://developers.reddit.com/docs/capabilities/analytics/devvit-journeys)). Built in M7; the full map for Reddit's review is `JOURNEY_MAP.md`. Names and the detail format live in `src/shared/journeys.ts`.

| Event | When | Payload |
|---|---|---|
| `App.Ready` | The game is interactive, once per view (inline and expanded are separate documents) | none |
| `Journey.Start` | Player taps Play | none |
| `Journey.Progress` | After each answered round | `progress: (i+1)/12`, `action: "round"`, `actionDetails: "r05|triangle|s1|d32|hit"` or `"r02|match|easy|miss"` |
| `Journey.Interaction` | `share_comment` (Comment your score, once posted; `user`/`app`), `share_sheet` (the share icon beside it), `name_submit` (Name Court, once posted; `cards`/`typed`), `names_open` (Name Court opened), `name_spin`, `duel_vote` (`d1`–`d3`), `atlas_open`, `leaderboard_open` (the Leaderboard row in the result card, `card`, or the menu, `menu`), `menu_open`, `how_open`, `join`, `hide_toggle` (`on`/`off`), `expand`. Later milestones add `vote`, `practice_start`, `cvd_toggle`, `flair_optin` | `action`, optional `actionDetails` |
| `Journey.End` | Round 12 answered | `complete: true`, `game: { win: finaleCorrect, score }` (the server's score if it answers within 5 s, else the client's) |

**Collapse is not logged.** The game is inline by default and full screen shows no collapse button of ours; Reddit's own control does it (§9.29), so only `expand` is a tap we see. `more_open` from the first draft is `menu_open`.

No usernames or free text go in any field: the server routes accept only the listed actions and details matching `^[a-z0-9_|]{1,40}$`, and refuse the rest as `JOURNEY_RECEIPT_INVALID` before the plugin. Each call's receipt status is logged on the server (`journey <event> <status> …`) and in the browser console; until the app is allowlisted the expected status is `JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED` ([receipts](https://developers.reddit.com/docs/capabilities/analytics/journeys-receipts)). Journey maps "must be reviewed and approved prior to activation", so the repo carries `JOURNEY_MAP.md` ready to submit.

### 3.7 Moderation and compliance

| Concern | Handling |
|---|---|
| Free-text names | Never shown in-app unless they exist as a Reddit comment by the user, so Reddit's report and removal tools apply. Removed or deleted comments drop out at tally and on `onCommentDelete` |
| Comments as the player | Every comment is posted with `runAs: 'USER'`. If Reddit refuses (the player declined, or no grant), **nothing is posted** and the form says so; a suggested name's reservation is released (§9.33). If Reddit returns the comment under the app's name (an unapproved app, for anyone but its owner), it is edited to add a separate credit line, "Shared by u/name" or "Suggested by u/name" (no em dash, §9.28) |
| Consent | Every user action has its own button whose label says it posts as the user; nothing is automatic; none gates play |
| Leaderboard | Shows only username and avatar, which are already public on Reddit. Players can hide themselves; moderators can remove an entry |
| Mod overrides | Comment menu: crown, disqualify. Post menu: remove a player from the leaderboard. Subreddit menu: post today's plate now, repost, **Calibration report** (M7: pick a plate, see per-round success, target, simulated success and median time), regenerate queue and open or lock vote (later) |
| Inline rules | Tap only, no scroll, `touch-action: pan-y`, first paint under 1 s, Lighthouse above 80 ([view modes](https://developers.reddit.com/docs/capabilities/server/launch_screen_and_entry_points/view_modes_entry_points), [scroll traps](https://developers.reddit.com/docs/guides/best-practices/scroll-traps)) |
| Sound | Off until a tap, mute button, muted on `visibilitychange` |
| README | Root `README.md` describing the game and how to play (required by both the hackathon rules and the Devvit rules) |

---

## 4. Project structure and port map

### 4.1 Tree

```
culori_devvit/
├── devvit.json
├── README.md            # player-facing, required for submission
├── PORTING.md           # before/after trail
├── JOURNEY_MAP.md
├── design/              # style-round candidates (S1)
├── scripts/             # plates-preview.ts; ts-resolve.mjs lets Node run the TS directly
└── src/
    ├── shared/
    │   ├── color/       # hex.ts, hsl.ts (ported), oklab.ts, gamut.ts, cvd.ts (M11)
    │   ├── rng.ts
    │   ├── palette.ts   # 199 named colours from the original: match-goal pool
    │   ├── engine/      # rounds/{match,harmony,shapes,bridge,triangle,…}.ts
    │   │                # plate.ts, calendar.ts, validate.ts, observer.ts, solve.ts,
    │   │                # swatch.ts, scoring.ts, runReducer.ts
    │   ├── config.ts    # slot targets, dials, palettes, shape calendar, scoring
    │   ├── names.ts     # validation and normalisation
    │   ├── lines.ts     # hand-written result lines
    │   ├── api.ts       # request and response types
    │   └── types.ts
    ├── server/
    │   ├── index.ts
    │   ├── routes/      # api.ts, scheduler.ts, menu.ts, forms.ts, triggers.ts
    │   └── core/        # plates.ts, runs.ts, streaks.ts, stats.ts, names.ts,
    │                    # votes.ts, flair.ts, posts.ts, calibrate.ts
    └── client/
        ├── inline.html, inline.tsx       # default entry; static first paint
        ├── expanded.html, expanded.tsx   # same App, full screen
        ├── main.tsx     # mount(entry); starts /api/init before React renders
        ├── styles/      # tokens.css (copy of design/tokens.css), fonts.css, game.css
        ├── fonts/       # fraunces.woff2, manrope.woff2 + OFL licences
        ├── state/       # useGame.ts, api.ts, storage.ts, devvit.ts; telemetry.ts (M7)
        ├── audio/synth.ts                # M12
        └── ui/          # App, RunHeader, MatchStage, HarmonyStage, HueRing (ring, dots, ShapeOverlay,
                         # pick disc), Tray, TipCard, useRound, motion, copy, segments (M4);
                         # StartScreen, ResultCard, Leaderboard, Trophies, Menu, bits, ring (M5);
                         # FieldGuide, Practice, Prologue later
                         # (shared/wheel.ts holds the ring geometry, shared/color/describe.ts the words)
```

### 4.2 File-by-file map

| Original | Status | Destination and change |
|---|---|---|
| `src/utils/colorUtils.ts` | Adapted | `shared/color/hsl.ts`. Conversions as-is. Every `Math.random()` replaced by an `rng` parameter. `colorDistance` renamed `hslDistance` and kept only for the legacy tests. Harmony helpers reimplemented on OKLCH in `engine/rounds` |
| `src/types/index.ts` | Adapted | `shared/types.ts`. Round types kept; `timeLeft` replaced by elapsed `ms`; `scaffold`, `Plate`, `Run` added; screen and tutorial types dropped |
| `src/constants/theme.ts` | Split | `GAME_CONFIG` and `HARMONY_CONFIG` → `shared/config.ts`, with unlock thresholds replaced by the calendar. Named palettes kept as the seed pool for match targets. UI colours rewritten as `tokens.css` |
| `src/hooks/useGame.ts` | Adapted and rewritten | Eight round generators → pure functions in `engine/rounds`. Scoring → `engine/scoring.ts`. Countdown, lives, level ramp, unlock logic dropped. State machine rewritten as `runReducer.ts` |
| `src/hooks/useStorage.ts` | Rewritten | Redis through the API; `localStorage` only for logged-out runs |
| `src/hooks/useSound.ts`, `SoundContext.tsx` | Rewritten | WebAudio synth; `expo-av` assets dropped |
| `src/hooks/useHaptics.ts` | Rewritten | `navigator.vibrate` where available |
| `src/hooks/useTutorial.ts`, `TutorialOverlay`, `ContextualTutorial`, `HarmonyIntroduction`, `HarmonyUnlockBanner` | Dropped | Replaced by prologue and scaffolds |
| `ColorWheel.tsx`, `ColorWheelChallenge.tsx` | Rewritten | `HueRing` and `ShapeOverlay` in DOM SVG |
| `HarmonyChallenge.tsx`, `HarmonyPalette.tsx` | Rewritten | `HarmonyStage` |
| `ColorMatchChallenge.tsx`, `TargetColor.tsx`, `ColorButton.tsx` | Rewritten | `MatchStage`, `Chip` |
| `Monument.tsx`, `MiniCastle.tsx`, `ProgressiveCastle.tsx` | Dropped | Castle removed (decided 12 Nov); rewards are boss trophies, the leaderboard and flair |
| `GameHeader.tsx` | Rewritten | `RunHeader` with 12 window pips, clock, expand, menu |
| `Timer.tsx` | Rewritten | `RunClock`: counts up, no limit |
| `Feedback.tsx`, `StreakCelebration.tsx` | Rewritten | Folded into stage animations and the result card |
| `LivesIndicator.tsx`, `BackgroundShapes.tsx`, `ComplementaryScreen.tsx` | Dropped | No lives; decorative backgrounds compete with the game colours |
| `ZenModeSelector.tsx` | Adapted | Shape picker in `Practice` |
| `StartScreen`, `GameScreen`, `ResultScreen`, `StatsScreen`, `ScoreHistoryScreen` | Rewritten | `StartScreen`, run view, `ResultCard`, `Leaderboard`, `Trophies` (the More sheet was dropped, §9.13) |
| `__tests__/colorUtils.test.ts` (37 tests) | As-is, then extended | Done in M1: `shared/color/hsl.test.ts` on Vitest, against `hsl.ts` with an injected rng |
| `__tests__/gameLogic.test.ts` (33 tests) | Adapted | Config, scoring and difficulty tests ported; `renderHook` tests rewritten against the reducer |
| `app/`, Expo, EAS, Metro, Babel config | Dropped | |

### 4.3 Before/after trail

1. `git init` in this directory. Commit 1: the React template, unmodified (`reddit/devvit-template-react@d6ca73a`).
2. Commit 2: the planning docs. Tag it `port-baseline`.
3. The original code is **not** copied in (decided 12 Nov). The original repo is public, so `PORTING.md` links to `chromatic-valley@5d2801f71f6a579173b2e704a7a37edd8e2a1ac9` (last commit 2026-01-21), and each file is ported straight from the local clone at `~/Personal Projects/color_picker_game`. Each ported file gets a row in `PORTING.md`'s map.
4. Everything after the tag is hackathon work. At submission `PORTING.md` gets the output of `git diff --stat port-baseline..HEAD`.
5. The original repo is not touched.

---

## 5. Onboarding and visual design

### 5.1 Onboarding

There are no instruction screens, with two exceptions decided 13 Nov (§9.8, §9.9): a **How to play** card behind a "How to play" button under Play on the start screen (three lines, each with a small picture; never opens by itself), and one **tip** after the player's first miss of each round kind (match, and each harmony shape), saying in two short lines what the round trains and why the answer is right. Each miss tip shows once per player; all cards cover the tray (at 512 px high a two-line tip is taller than the tray and also covers the stage's lower third, §9.16), stop the clock and close with "Got it". Otherwise the only text a new player reads before playing is the Play button and the stage labels ("Match this colour", "Finish the bridge").

| Moment | What teaches |
|---|---|
| Start state | Play, and a How to play button under it |
| Prologue round 1 | Two chips, one obviously right. Teaches the verb |
| Prologue round 2 | Four chips. A miss shows the two colours edge to edge, which teaches the reveal |
| Prologue round 3 | Ring draws itself, bridge extends to a pulsing socket. Teaches "the shape points at the answer" |
| New shape (round 5, any day) | S0, so it is a colour match to a place on the ring |
| Wrong harmony answer | Lopsided shape, then the true one |
| Hesitation (6 s idle) | Socket pulses and the ring beneath it brightens once. No text |
| Shape's name | Appears after the first correct answer |
| Field guide | Blank outlines for unmet shapes; fills in as you go |

### 5.2 Visual direction

**The look is not decided.** It is chosen in a style round (milestone S1, §6) from three candidates built as static pages. The winner's tokens then apply everywhere. Nothing in the engine, the server or the component structure depends on the choice, so S1 runs in parallel with M2.

**Style round.** Each candidate draws the same four frames with real engine colours: inline start, a match round, a harmony round at S1, and the result card. Each frame is shown at 390×512 (inline on a phone), 720×512 (inline on desktop) and 390×844 (expanded), in light and dark. The pages are live, not flat images: tapping a chip plays the pick, the correct state and the miss state, because movement and the way a correct answer is marked are part of what you are choosing. Output is one HTML page per candidate in `design/`, plus one page showing all three side by side. You pick one, or one with named borrowings from another. The wordmark is **Culori** (`GAME_NAME`, decided 12 Nov). **Built 13 Nov** in `design/` from Plates № 1 and № 9 (§9.6); the pick is yours.

Each candidate starts from this game's own objects (the wheel, the shapes, the numbered plates), not from another game. The screenshots in `visual_references/` record what you liked while play-testing; they are not style sources, and no candidate should resemble them.

| Candidate | Starting point | Description |
|---|---|---|
| A. Instrument | The wheel as a measuring tool | Fine drawn line on a neutral ground. Game colours are the only colour on screen. Precise, quiet, numerals in a mono face |
| B. Swatch | The chip as a physical paint card | Flat solid blocks, heavy type, pieces that look placed by hand. Bold and tactile |
| C. Window | The 12 lit rounds of a result | Dark-first. Colour appears as light: the target fills the stage, the UI recedes, the result is one large numeral |

These are briefs, not specifications. The designing agent may push each one further, provided the three stay clearly different from each other.

**Rules every candidate must meet.**

- **Surround.** Every surface a game colour sits on (the grounds, and any card strip or frame that is part of a chip) is near-neutral (OKLCH chroma at most 0.03) in both themes, because a tinted surround shifts how the game colours look. S1 measures this for each candidate. Chips keep a hairline border so light colours keep an edge.
- **Theme.** Follow `prefers-color-scheme`, and set `styles.backgroundColor` and `backgroundColorDark` on the post so there is no flash while the iframe loads.
- **Type.** At most two self-hosted, subset faces with open licences (external font requests are blocked). Sizes use `clamp()`; nothing below 14 px.
- **Header.** At most three controls: clock, expand or collapse, menu. Below 360 px wide the 12 pips drop to a 10 px strip under the header (decided 13 Nov, §9.16). The menu holds Leaderboard, Trophies, Next week's palette (from Thursday), Practice, Field guide, Hue marks, Sound and Join r/Culori (its own item, never merged, §2.7) (§9.13).
- **Pop-ups: only those in §5.1** (decided 13 Nov, §9.8–§9.9): How to play, opened from its button on the start screen, and one tip after the first miss of each round kind (per harmony shape). Never modal over the stage, a miss tip never more than once, no coach marks pointing at controls.
- **Avoid.** Tailwind defaults (remove Tailwind from the template; write CSS against tokens), rounded-card-with-shadow layouts, gradient buttons, emoji as icons, Snoo or any Reddit iconography.

**Layout, the same for every candidate.** One game UI runs in two sizes. Inline is the default; expanding is the player's choice and can be undone (§3.1).

- **Inline (tall, 512 px high, 288–880 px wide).** Three bands: header 40 px (plate number, 12 pips, score with multiplier, clock, expand, menu), stage about 270 px (target swatch or ring), tray about 180 px (chips at least 56 px, 2×2 or one row). Before play the stage shows the week's shape on a small ring, with Play, and "1,204 played". After play it shows the result card. Everything fits; nothing scrolls. From 600 px wide, stage and tray sit side by side.
- **Expanded.** The same three bands sized in `dvh`, chips at least 72 px. On desktop the layout reflows to use the width up to 960 px. The header's expand control becomes collapse.

**Motion and sound.** CSS transitions and the Web Animations API only; no animation library. Match rounds: correct 700 ms to the next, wrong 1,400 ms (the original's 2,500 ms felt long). Harmony rounds run longer so the picked colour can be seen: correct 1,200 ms, wrong 2,200 ms (decided 13 Nov, §9.9). The clock stops during these transitions. `prefers-reduced-motion` swaps movement for fades. Each hue maps to a pitch, so a completed shape plays as a chord.

**Voice.** The game speaks once per run, in one dry line on the result card (§2.8). Everything else is labels. The lines are written by hand, not generated at run time, and you approve the list.

**Colour-vision mode.** A setting called "Hue marks". Each chip and ring dot carries a small glyph for its hue family (six families, six shapes), so red and green can never be confused, while telling two nearby hues apart still takes the eye. Combined with the validator's simulated-deficiency check on match rounds, every plate is solvable in this mode. The marks are drawn in the chosen style's own line so they read as part of the design.

---

## 6. Implementation plan

Each milestone is sized for one agent session and ends with `npm run test:types`, lint and tests green. Core is complete at the end of M5. N0 and S1 run beside the build and each ends with a decision from you.

| # | Milestone | Target | Acceptance criteria |
|---|---|---|---|
| N0 | Name brainstorm | **Done 12 Nov** | **Culori.** `NAMING.md` has both rounds. r/Culori (private until launch) and r/Culori_dev created; app slug `culori-game` |
| M0 | Scaffold and trail | **Done 12 Nov** | Template commit, planning-docs commit, `port-baseline` tag, `PORTING.md` (no `legacy/` copy, §4.3). `npm run dev` shows the template post in r/Culori_dev under the final slug `culori-game`. §9 checked against installed types and a live probe; plan corrected |
| M1 | Colour core | **Done 12 Nov** | `oklab.ts`, `gamut.ts`, `rng.ts`, `hsl.ts` (plus `hex.ts`). 37 legacy colour tests pass on Vitest (`npm test`). New tests: hex↔OKLCH round-trip within 1/255; `deltaEOK` matches reference values; same seed gives same sequence; no `Math.random` in `shared` |
| S1 | Style round | **Done 13 Nov.** **D. Lantern picked** (§9.7), with a new start screen, tips and motion (§9.8–§9.10), prologue rule (§9.11) and leaderboard (§9.12) | Three candidates from §5.2 as static pages in `design/`, four frames each at three sizes, light and dark, using colours generated from the engine (`npm run design:data`; plates from M2, not M1). Surround chroma measured and reported per candidate (`design/SURROUND.md`). After your pick: `tokens.css` and the winner's font files (two for A or C, one for B) committed |
| M2 | Engine | **Done 12 Nov** | Match plus Bridge and Triangle generators, S0–S2 (the engine also emits S3–S4 rounds; see §9.2). `validate.ts`, `observer.ts`, `plate.ts`, `scoring.ts`, `runReducer.ts`. Same date always yields a byte-identical plate. 60 generated plates all pass validation. `plates:preview` writes the contact sheet |
| M3 | Server | **Done 12 Nov** (§9.3); Square generator **done 12 Nov** (§9.4) | Plate queue in Redis on install, filled only as far as built shapes reach (§9.2). **Then build the Square generator** (decided 12 Nov), so the queue reaches Square week (7 Dec) before launch. Done: the queue now runs through 13 Dec and stops at Fan (14 Dec). `/api/init`, `/api/run/start` (added, §9.3), `/api/run/pick`, `/api/run/finish`. Round times stored and clamped to server wall-clock; score computed on the server. Rollover creates one post per day and is idempotent when run twice. Menu action "post today's plate now". Server tests with `@devvit/test` cover double picks, re-scoring, multiplier reset on a miss, the 3,075 maximum, ranking, and streak bits |
| M4 | Run loop, inline and expanded | **Built 13 Nov** (§9.16); your play-test and the inline/expanded call are pending | A full plate is playable **inline** on a phone: `MatchStage`, `HarmonyStage` with `HueRing` and `ShapeOverlay`, chip-to-ring feedback, match-miss reveal, 12 pips, count-up clock, running score and multiplier. Expand and collapse both work and resume at the same round with the same clock. No scroll inline at 288×512, 390×512 and 880×512, or expanded at 320×568 and 390×844. Inline first paint under 1 s and Lighthouse above 80. Reload mid-run resumes. First-miss tips shown once per account (`tip:*` fields, §9.11). **Decision point:** you play it both ways and confirm inline stays the default |
| M5 | Start, result, streak | **Built 13 Nov** (§9.18); your play-test, the result lines and three calls are pending | Inline start and played states. Result card with sticker, result line, standing, Share and Name buttons, the Leaderboard link, and the header menu (§9.13). The leaderboard: Today, This week and All time tabs, avatars, streaks, your pinned row, fastest line, 15 s refresh, Hide me (§9.12). Result lines drafted for your approval. Streak and best streak persist across days. Trophy shelf from the header menu; a correct Sunday finale awards the week's trophy (once, idempotent) and shows it on the result card. r/Culori set up (description, sidebar, flair) and made public; Plate № 1 queued for Monday. **Core complete** |
| M6 | Community | **Done 14 Nov** (§9.28; play-test feedback §9.29–§9.33) | Share-as-comment under the stickied Results comment. Name sheet (colour, leading names, Suggest a name; §9.13) and name submission through `showForm` with validation, duplicate handling and app-account fallback. Tally job crowns a winner; the next start state shows it. Crown and disqualify menu actions. `onCommentDelete` removes entries |
| M7 | Telemetry and stats | **Done 14 Nov** (§9.34); the receipt check on Reddit is yours | All events in §3.6 fire with receipts logged. Redis `stats` and `calib` counters written per pick. Mod "calibration report" shows per-round success and median time for any plate. `JOURNEY_MAP.md` written |
| M7b | Harder and longer | **Engine part done 16 Nov** (§9.38, remote session); feedback beat and animations written up in `ANIMATIONS.md`, not built | Same-family match distractors; weekday ramp on match targets; quick bonus full at ≤5 s, zero at 15 s; `GENERATOR_VERSION` 2; mod action "Regenerate unposted plates"; a feedback beat after each pick and the first Chromatic Valley animations, each with a reduced-motion path. Acceptance: the contact sheet shows greys with grey distractors and blues with blue ones; simulated run time and success per slot reported before and after; layout rules hold. Not in it: more rounds, observer refit (your calls) |
| M8 | Full harmony arc (**trimmed 17 Nov, §9.42:** Fan, S3/S4 rendering, prologue and week view only; Arrow, Stair, Crossing, remixes, field guide and practice move after judging) | **Built 18 Nov** (§9.52–§9.55): Fan at 45° with relief, S4 swatch row, week view, prologue. Was planned Wed–Fri 25–27 Nov | Remaining four shapes (Square built 12 Nov, §9.4; Fan is needed before the queue reaches 14 Dec: by the 1 Dec rollover while the 14-day queue lasts, or by the Sun 13 Dec lock once M9's weekly generation is live, §9.14); S3 and S4 rendering (the engine already generates them); remix weeks past 10 Jan; prologue (Fri–Sun only, for players with no `joined`; §9.11); field guide; practice with per-player staircase; shape-name reveal; **week view** (§2.2, §9.17). Each shape has generator tests for uniqueness and mirrored-answer exclusion |
| M8b | Name Court (decided 17 Nov, §9.42) | **Built 17 Nov** (§9.43), **simplified 17 Nov** (§9.44–§9.51); your play-test on Reddit is pending | As built: a spin over the colours you got right picks one; one text box names it, posted as your comment with a swatch and its current name; most upvotes by 09:00 UTC wins the crown, and a crowned colour must be beaten on upvotes. Colour Atlas and the Namers tab. No cards and no duels (dropped, §9.44) |
| M9 | Palette vote and weekly lock | **Built 18 Nov**: server side (§9.57), colour themes (§9.61), the vote post, menu item and result-card line (§9.62). Your play-test on r/Culori_dev is pending (pinning, §9.62). Was Tue–Wed 1–2 Dec (moved 17 Nov, §9.42) | Weekly vote **post** created Thursday by `daily-rollover` (new post kind; entry or `postData` in `devvit.json`). Three or four candidates, each dry-run for the full week at opening. One vote per user enforced; voting by tap in the vote post, which the header menu links to. `weekly-lock` picks the winner, runs the calibration step, snapshots the name pool and generates next week; the queue switches from 14 days to "through Sunday" (`QUEUE_DAYS` retired). Crowned names enter the match pool via a stored `poolVersion` (§9.13–§9.14) |
| M10 | Flair | **Built 28 Nov** (§9.63); your play-test on r/Culori_dev is pending (whether the app may set flair there). Was Mon 30 Nov | Opt-in prompt on the first Sunday boss beaten (`user:{id}.bosses`, §9.59; trophies are gone) or the first streak tier (10 days); tiers at 10, 30, 100 from `bestStreak`, and the boss count shown in the flair; flair text and colour set; opt-out removes it. Fails soft if flair is disabled in the subreddit |
| M11 | Accessibility | **Done 28 Nov** (§9.64, §9.65): keyboard play, chip names, contrast audited at 4.5:1 in both themes, reduced motion. Colour-vision floor and Hue marks **dropped** (§9.65). Was Tue–Wed 1–2 Dec | Hue marks mode. Colour-vision check in the validator. Keyboard play (1–4, Enter) on desktop. Every chip has an accessible name. Text contrast at least 4.5:1 in both themes. Reduced-motion path |
| M12 | Polish | **Built 28 Nov** (§9.66): share image, logged-out runs kept and migrated, watchdog (built in M9), Lighthouse 95–96. **Yours:** the manual pass on devices. Was Thu–Sun 3–6 Dec | (Sound synth moved to later, if needed, §9.36.) Share image per plate. Logged-out flow with login prompt and migration. Watchdog job. Manual pass on iOS app, Android app, mobile web and desktop in both themes, inline and expanded. Lighthouse re-run |
| M13 | Submission | Mon 7 Dec | Checklist in §7 complete. Tuesday 8 Dec is buffer only |

Running from Monday 23 Nov: check the day's post each morning, read the calibration report, and note any change made in `PORTING.md`. That log is evidence for the "significantly updated" explanation.

### 6.0 Handoff: how to run this plan

Planning is finished. From here each row of the table is one session with an implementing model.

**Session prompt.** Start every session with: "Read `PLAN.md`. Do milestone M‹n› only. Stop when its acceptance criteria pass, list anything in the plan you found to be wrong, and correct the plan." The agent should not start the next milestone on its own.

**Order for the next four days.**

1. **N0, today or Fri 13 Nov.** Give §6.1 to a small model. No code. You read `NAMING.md` and pick by Fri 20 Nov.
2. **M0, Fri 13 Nov.** Needs you first: a Reddit developer account, `npx devvit login`, a private dev subreddit, and Node 24. Then the agent scaffolds.
3. **M1, Sat 14 Nov.** Colour core.
4. **S1, Sat–Sun 14–15 Nov,** in a separate session from M2. You open the three pages in `design/` on your phone and pick by Mon 16 Nov.
5. **M2, Sun–Mon 15–16 Nov.** Engine. Open the contact sheet from `npm run plates:preview` and check the plates look fair.

**Which model.** A mid-tier model is enough for N0, M0, M1, M3, M6, M7, M9, M10 and M13. Use the strongest model you have for M2 (the validator and simulated player are where subtle errors hide), S1 (taste), and M4 (the feel of the run and the inline budget).

**Your checkpoints.** Name by 20 Nov. Style by 16 Nov. Inline versus expanded default at M4. Result lines at M5. Create the public subreddit at M5. From 23 Nov, a look at each morning's post.

### 6.1 Naming brief (N0)

**Decided 12 Nov: Culori** (see `NAMING.md`). The brief below is kept for the record. The code must still not depend on the name: one `GAME_NAME` constant, no name in file paths, Redis keys or the PRNG seed, and post titles are "Plate № N" whatever the game is called.

Give the brainstorming model this brief:

- **The game.** A daily colour-perception game on Reddit. Players match colours by eye and complete harmonies drawn as shapes on a hue wheel. Each day adds a storey to a personal tower. The community names each day's colour.
- **Avoid.** "Hue", "Color" or "Colour", "Chromatic", "Valley", and anything ending in "-dle". Reddit already has r/ColorPuzzleGame, r/ColorMaps, r/HueBlocks and r/DesignerEye; the web has Hued, Huedle, Hexcodle, Colorfle, Colordle and Dialed.
- **Must work as** a subreddit name (letters, digits and underscores, 21 characters at most), a Devvit app slug (confirm the length limit in M0), and a spoken word ("have you done today's …?").
- **Directions to explore.** The wheel and its shapes; the eye and judgement; the tower and its lit windows; plates and printing; the act of naming colours.
- **Rejected already.** Undertone, Wheelwright, Kindred.
- **Output.** Twenty candidates with one line of reasoning each. Then five finalists, each checked for: subreddit free, no game of that name on Reddit, the App Store or Google Play, and no trademark that is obvious from a search.

---

## 7. Submission checklist

**Required by the rules** ([rules §5](https://redditgameofday2026.devpost.com/rules)).

- [ ] App uploaded with `devvit upload`, **not** published. App listing link: `developers.reddit.com/apps/culori-game`.
- [ ] Public subreddit with **fewer than 200 members**, app installed, with a link to the subreddit and to one post running the game.
- [ ] `README.md` in the app root describing the game and how to play, written for non-developers.
- [ ] Text description of features and functionality.
- [ ] Port declared in the submission ("Make sure to note your game is a port when you submit").
- [ ] Explanation of how the project was significantly updated during the submission period.

**Optional but worth doing.**

- [ ] Video under one minute on YouTube. Judges "may choose to judge based solely on the text description, images, and video".
- [ ] Public repository link.
- [ ] Developer feedback survey (separate $200 prize).

**Subreddit setup.**

- [ ] User flair enabled; app account has flair and post permissions.
- [ ] Today's plate pinned; a pinned text post explaining the weekly rhythm, the naming rule and the vote.
- [ ] Post flair for Plate, Announcement and Feedback.
- [ ] At least two weeks of daily posts visible, with named colours and one completed palette vote.
- [ ] Sidebar: one-paragraph description, link to the original repo, how to report a problem.

**"Significant update" write-up.** Lead with the comparison, then the list.

- Platform: Expo/React Native app to Devvit Web; new server, Redis persistence, scheduler.
- Format: endless countdown run to a shared daily plate with weekly rhythm, playable in the feed.
- Colour model: HSL to OKLCH with perceptual validation.
- Harmonies: swatch quiz to shapes on a wheel with fading scaffolds.
- New: weekly boss trophies, flair, colour naming, palette vote, share grid, colour-vision mode, telemetry.
- Evidence: `port-baseline` tag, `PORTING.md`, diff statistics, commit dates.

**What to show judges.** The demo link should be the current day's post. A judge who plays once must meet, in order: a one-tap start, the prologue, one new shape taught and tested, the result card, and one community action. The **week view** (§2.2) shows the difficulty ramp in one place, for the video and for a judge who plays only once. The pinned post and the visible history of named colours carry the "Daily Content" and "Reddit-y" criteria for judges who do not return a second day.

---

## 8. Decisions and open questions

**Decided on 12 Nov** after you played the competitors (`COMPETITORS.md`, `visual_references/`).

| Topic | Decision |
|---|---|
| Timer | A visible count-up clock. No countdown, no time limit |
| Lives | None. A miss scores zero and resets the run multiplier (§2.6) |
| Score | Points with a quick-answer bonus and a run multiplier; maximum 3,075 (§2.6) |
| Leaderboard | Named top 10 per plate with Reddit avatars, score and time, refreshed while open (§2.6) |
| Visual style | Chosen in the style round S1 from three candidates (§5.2) |
| Full screen | Inline is the default. Expand and collapse are always available. Reviewed at M4 once you can play both |
| Name | **Culori**, Romanian for "colours". Subreddits r/Culori and r/Culori_dev; app slug `culori-game` (§6.1, `NAMING.md`) |
| Round count | 12 for launch; tuned from completion data after the first week |
| Tower and rewards | **Tower dropped** (12 Nov). **Rewards are in-app trophies, the leaderboard and flair** (decided 12 Nov). Trophies only for the boss round, the Sunday finale, one per shape (§2.6), on a shelf opened from the header menu; flair shows boss glyphs plus streak tiers at 10, 30 and 100 days (kept once reached). Streak tiers are flair only, not trophies; no swatch book. References in §6.1 (naming brief) are historical |

**Answered 28 Nov.**

1. **Rollover hour.** Not 09:00 UTC in the long run, but it stays at 09:00 UTC for now; the new hour is still to be chosen.
2. **Journeys allowlisting.** Yes: ask in the Devvit Discord (message drafted 28 Nov, posted by you).
3. **Was the original public as a playable build?** Yes: a web export on GitHub Pages (`p4panash.github.io/chromatic-valley`), deployed 19–21 Jan 2026, not since. Recorded in `PORTING.md`.
4. **Public repo.** Yes: `p4panash/culori_devvit` made public 28 Nov.
5. **Result lines.** The 39 drafts in `src/shared/lines.ts` are approved as written.
6. **All time.** Ranked by total points (§9.12, §9.18), confirmed.
7. **Calibration step in the Sunday lock (M9 decision 6).** After everything else (M10–M12), before submission.

---

## 9. Verified in M0 (12 Nov 2026, Devvit 0.15.3)

Checked against the installed package types, the `devvit.json` JSON schema, and a live playtest of `culori-game` in r/Culori_dev. "Playtest later" items can only be settled once the feature exists; each is assigned to the milestone that builds it.

| Item | Result | Status |
|---|---|---|
| App slug | Created on the web at developers.reddit.com/new (the CLI's `devvit init` hands off to it); immutable. Schema: 3–20 characters, `^[a-z][a-z0-9-]*$`. `culori` was taken, so the slug is **`culori-game`**. No throwaway slug; dev and launch use the same app | Confirmed |
| Returning from expanded mode | Types: `exitExpandedMode(event)` returns `void`, throws if already inline; `addWebViewModeListener` is deprecated in favour of `window` `focus`. Refresh the run on `focus` and `visibilitychange`. Whether the inline view also reloads: playtest in M4 | Partly confirmed; playtest in M4 |
| `showForm` from an inline view | Exported from `@devvit/web/client`; returns `{ action: SUBMITTED, values }` or `CANCELED`. Behaviour over an inline post on iOS/Android/web: playtest in M6 | Playtest in M6 |
| Avatar images in the webview | `getSnoovatarUrl(username): Promise<string \| undefined>` confirmed. Whether the webview may load the image host: playtest in M5; fallback is the coloured disc | Playtest in M5 |
| Cron timezone | **UTC.** A probe task with cron `15 16 * * *` fired at 16:15:57Z (local machine is UTC+2). Server `Intl` timezone is also UTC | Confirmed |
| Inline entrypoint config | `"inline"` is **deprecated and has no effect**: every entrypoint shows inline and any can be expanded. Drop it. `height` and `styles` per entrypoint | Confirmed; plan corrected |
| `@devvit/analytics` | Exists at 0.15.3: `./client/reddit`, `./server/reddit`, `./server/reddit/test`. Client `telemetry` has `appReady()`, `startJourney`, `progress`, `interaction`, `endJourney`, `getActiveJourneyId`, `setJourneyId`, `clearJourneyId`. Not installed until M7 | Confirmed |
| `showLoginPrompt` import | `@devvit/web/client` re-exports all of `@devvit/client`; import everything from `@devvit/web/client` | Confirmed |
| `shareImageUrl` placement | Under `styles`, both in `devvit.json` entrypoints and in `submitCustomPost` (`CustomPostStylesInput`) | Confirmed |
| Comment as the user | Needs `"asUser": ["SUBMIT_COMMENT"]` next to `"scope": "user"`, then `runAs: 'USER'`. The schema says `asUser` is "not currently in use", but the server refuses `runAs: 'USER'` without it ("UserActions plugin is not enabled"), as the docs say. Unapproved apps comment as the user only for the app owner; everyone else gets the app account. Client has `canRunAsUser(event)` | Corrected after the first play-test |
| Flair | `setUserFlair({ subredditName, username, text, cssClass, textColor: 'dark' \| 'light', backgroundColor: '#RRGGBB' \| 'transparent' })`. Text length and app permission: playtest in M10 | Types confirmed; playtest in M10 |
| `comment.score`, `comment.removed` | Both are getters on `Comment`. Whether `score` is populated for the app: playtest in M6 | Playtest in M6 |
| `comment.distinguish(true)` | `distinguish(makeSticky?: boolean)` exists. Works on an app-authored comment: playtest in M6 | Playtest in M6 |
| `node:zlib` on the server | **Available**: `deflateSync` and `crc32` both work in the live server. The share PNG can be encoded there | Confirmed |
| Server framework | Hono (template). The template's `AGENTS.md` mentions tRPC, but there is none | Confirmed |
| Node version | Template `engines` says `>=24.0.0`; its `.nvmrc` pins 24.18.0. Use `nvm use` | Confirmed |
| Share sheet | `showShareSheet` `data` is capped at 1,024 characters | New |
| npm | npm 11 holds back package install scripts by default (esbuild, protobufjs). Build, types and lint pass without them; don't approve them unless something breaks | New |

### 9.1 Found in M1 (12 Nov 2026)

| Item | Result |
|---|---|
| Legacy test count | The original `colorUtils.test.ts` has **37** tests, not 30. All pass, unchanged apart from rng injection |
| Ring gamut | Widest full ring: C 0.119 at L 0.70, 0.1224 at L 0.72, 0.1275 at L 0.75 (plan said 0.118 and 0.126). The limit is cyan, h ≈ 200. C 0.12 at L 0.72 has 0.0024 of headroom |
| HSL step unevenness (§2.3) | Confirmed: +15° at S 75, L 52 is ΔE_OK 0.031 at h 120 and 0.128 at h 180. The extremes are wider still: 0.012 at h 111, 0.131 at h 182 |
| Triad lightness (§2.3) | Confirmed: HSL hues 60/180/300 at S 75, L 52 give OKLab L 0.879, 0.824, 0.648 |
| Test setup | Vitest 5.0.5 with its own `vitest.config.ts` (keeps the Devvit Vite plugin out). Tests are type-checked by `tools/tsconfig.test.json`, which adds Node types; `tsconfig.shared.json` excludes `*.test.ts`. `npm test` runs everything, `npm test -- <name>` one file. `type-check` is an alias of `test:types` to match `AGENTS.md`. The template's `test:unit` (node:test) was removed |
| `Math.random` ban | `no-restricted-properties` in `src/shared` (lint) plus a test that scans `src/shared` sources with comments stripped |
| PRNG golden values | `rng.test.ts` freezes the first five outputs for `plate:v1:2026-11-23:0`. If it ever fails, every stored-plate assumption is broken; bump `generatorVersion` instead of editing the test |

### 9.2 Found in M2 (12 Nov 2026)

Numbers are from 60 consecutive plates from 23 Nov (`plate.test.ts`), with built shapes standing in for weeks that need M8.

| Item | Result |
|---|---|
| Observer σ (§2.5) | **Plan was ambiguous.** Read as 0.025 per OKLab axis, the hardest match at ΔE 0.035 is 42% with four chips, far below its 65–70% target. Read as the RMS radius of the noise (0.0144 per axis), the solved dials land on the plan's own values: the hardest tier averages ΔE 0.035. Defined as the RMS radius in `config.ts` |
| Easy match ΔE 0.18 (§2.5) | Never needed: at ΔE 0.08 the observer already scores 98–99%, inside 95% ± 7. The easy band is 0.08–0.18 so easy rounds still look easy; the solver sits at its floor |
| Day-of-week shift (§2.5) | **Dropped.** With fixed per-slot targets a +20% / −15% ΔE shift would push predicted success outside ±7. The weekly ramp is the scaffold level, the finale target and Monday's three chips. Kept dropped (decided 12 Nov). If Monday match rounds should ever be easier, shift the match targets instead (say +3 points Monday, −3 Sunday) |
| Round 11 target (§2.2) | **Plan was inconsistent.** A flat 75% made Monday's finale (85%) easier and wider-spaced than round 11, against "tighter spacing". Now finale + 10, capped at 92%: Mon 92, Tue 90, Wed 85, Thu 80, Fri 75, Sat 70, Sun 65. Kept (decided 12 Nov) |
| Finale "tighter spacing" | Enforced: the finale's δ is capped at round 11's, and the validator rejects a wider one. Held on all 60 plates |
| "δ tightens through the week" (§2.4) | **Not true under the observer.** Holding a target as the scaffold hides more of the ring keeps δ roughly level. Finale mean δ: Mon 23°, Tue 28°, Wed 26°, Thu 26°, Fri 25°, Sat 28°, Sun 26°. Round 6 widens from 24° (Mon) to 48° (Sun). The difficulty is in the scaffold, not in δ |
| Answer position in the run | Matters a lot at S3–S4: an answer at the end of the chip run is far easier than one in the middle, because any overshoot still lands on it. The δ solver compensates, so δ varies widely within a slot (Sunday finale 20°–46°). **Superseded by §9.5**: compensating per position made spacing reveal position, so δ is now solved on success averaged over positions |
| Distractor layout (§2.3) | **Plan's "±δ and ±2δ" is exploitable**: with three chips it always puts the answer in the middle. Chips are now a run of hues δ apart with the answer at a uniformly random valid position |
| Separation vs band (§3.3) | **Plan contradicted itself**: "every pair ≥ 0.04" conflicts with the hardest band reaching 0.035. Now distractor pairs ≥ 0.04 and answer pairs ≥ 0.03 |
| δ 20° at C 0.12 | Is ΔE 0.0417, so after hex rounding two neighbouring chips can fall just under 0.04 and the plate regenerates. 10 of 60 plates needed a second attempt, at most 3 |
| Triangle with four chips | A run of four fits between the two visible corners only up to δ 48°, and above δ 34° only the middle two positions fit, so the answer is never an end chip. The bridge allows ends up to δ 51°. The sheet warns on these (42 of 293 harmony rounds); a player would need to know the rule to use it |
| Match "middle chip" | With random distractor directions the answer is usually the chip in the middle of the others. The generator now picks the answer as the medoid at chance rate (1 in n). Measured: 21% with three chips, 32% with four |
| Scaffolds S3–S4 | The engine generates them already: a scaffold changes only the observer's angle noise and how the UI draws the round. M8's S3–S4 work is rendering. Sunday's round 11 is S3 (S4 is finale-only, §2.3) |
| Shape calendar vs queue | Square week starts 7 Dec, and the generator throws for shapes it can't build. A 14-day queue from 23 Nov needs Square by about 23 Nov, before M8's slot (25–27 Nov). Decided 12 Nov: M3 queues only as far as built shapes reach, and the Square generator is built right after M3, before launch (done, §9.4). The calendar ends 10 Jan; remix weeks must exist by then |
| 60-plate test | 60 days from 23 Nov run past the 7-week calendar. Tests and the preview use `withBuiltShapes`, which stands in built shapes for unbuilt weeks (cycling through `BUILT_SHAPES`, so the stand-ins move whenever a shape is added); the sheet labels them. Real plates never use it |
| Expected result | 10.05 of 12 lit, not 9.6 (the plan's own targets add up to about 9.9) |
| Determinism | Byte-identical per JS engine. `Math.sin`, `cbrt` and `pow` may differ in the last bit between V8 and JavaScriptCore, so plates must be generated on the server only (Node) and stored; client-generated practice rounds don't need to match. A golden SHA-256 of Plate № 1 is frozen in `plate.test.ts`; if it changes, bump `GENERATOR_VERSION` |
| Sub-seeds | Generation uses one rng from the plate seed. The observer uses `{seed}:obs:{slot}` and the dial search `{seed}:tune:{slot}` (same noise for every step, so success rises smoothly with the dial) |
| Speed and size | About 85 ms per plate on an M-series Mac, including validation; 28 plates in 2.5 s. Plate JSON is 4.5–5.3 KB |
| Named colours | The original's four palettes hold 212 entries, 199 unique. Ported to `shared/palette.ts` as the match-goal pool. Stored hexes can differ from the original's by 1/255, because every colour is rounded to 4 dp in OKLCH and re-encoded |
| Running TS scripts | No `tsx` needed: Node 24 strips types, and `scripts/ts-resolve.mjs` resolves the extensionless imports. Scripts are type-checked by `tools/tsconfig.scripts.json` |
| Original `gameLogic.test.ts` | Its scoring and difficulty tests check formulas that no longer exist (level bonus, countdown), so they're not ported. Its hook tests (streak, reset on miss, processing guard, not-playing guard) are rewritten against `runReducer` |

### 9.3 Found in M3 (12 Nov 2026)

| Item | Result |
|---|---|
| `@devvit/test` | **Not in the template.** Added `@devvit/test@0.15.3` as a dev dependency. Its Redis mock covers everything §3.4 uses (`bitfield`, `getBuffer`, `hSetNX`, sorted sets, `watch/multi`). Its Reddit mock implements `submitCustomPost` but throws on `sticky`, so pinning is soft-fail and only a playtest can confirm it. Test fixtures carry a user and a subreddit but no `postId`, so core functions take ids and `nowMs` as arguments and the routes stay thin |
| Before the epoch | **Plan didn't say what the dev sub plays before 23 Nov.** Dates before the epoch get plate numbers ≤ 0 and are **rehearsal plates**, titled "Rehearsal plate · Thu 12 Nov". They're queued like any other day, but only the moderator menu action posts them, never the scheduler or the install trigger, so r/Culori can't get one by accident |
| Round 1 has no clamp anchor | **The plan's three endpoints left round 1 unclamped**: nothing marks when play began. Added `POST /api/run/start` (writes `startedAt` with `hSetNX`; call it on Play, the same moment as `Journey.Start`). A pick without a start is anchored to its own arrival, which leaves round 1 only the slack |
| What clamping stops | **Overstated in §3.1.** Clamping only caps the claimed time at the real gap, so it can't stop a script that waits 0.5–3 s per round and claims the full bonus. It does stop instant answers: the slack is **250 ms**, below the 400 ms bonus floor, so twelve picks 50 ms apart earn no quick bonus. Honest clients aren't clamped, because their round clock stops for the 700/1,400 ms feedback transition and the wall clock doesn't. The moderator "Remove from leaderboard" action (§3.7) remains the real defence; **no milestone builds it yet**, so it should be added to M5 |
| `p{k}` and `t{k}` | **Can't be locked together** as two fields. Each pick is now one `hSetNX` field, `p{k}` = `choice,ms,arrivedAt`, so the first write wins whole. The arrival time anchors the next round's clamp. Concurrent picks of the same round store exactly one (tested) |
| Picks in order | A pick must be for the next unanswered round, or it gets 409. A pick for an answered round returns the stored one with `duplicate: true`. The M4 client should therefore send picks one at a time, in order, and retry on failure |
| Finish | The pick for round 12 finishes the run on the server, so the board and streak don't depend on the client calling `/api/run/finish`. That call is idempotent: `doneAt` is written with `hSetNX`, and only the call that writes it touches the board, the distribution, `plays` and the streak |
| Streak deadline | "Finished before the next plate posts" is implemented as **before 09:00 UTC the day after the plate's date**, a fixed time, so a late rollover never extends a day. Late runs are stored (`onTime: false`) but count for neither the board nor the streak, which matches "old plates are practice" |
| Current streak | Not defined in the plan for "today not played yet". It counts back from the live plate if that's done, otherwise from the day before, so the streak survives until a whole day is missed. It also crosses year keys (tested) |
| Board details | `lb:{n}` as planned. Rank is `zCard − zRank`, ties on the combined score fall back to member order. `fast:{n}` and `dist:{n}` are written at finish; `user:{id}.plays` counts on-time runs only |
| Concurrent rollovers | Need a lock as well as the `plate:post` check: two rollovers at the same instant would both see no post. `lock:post:{n}` is taken with `incrBy` (the winner sees 1) and expires after 60 s, so a crash can't wedge it |
| Install and upgrade | Both run the rollover (fill the queue; post the live plate if past the epoch). **Upgrade was missing from the plan.** Until the weekly job exists (M9), uploading a build with a new shape is what extends the queue, along with the next daily rollover |
| Queue reach | 14 plates from the live one. With Square built (§9.4) the queue reaches 13 Dec: full 14 days through the 30 Nov rollover, then shorter each day until Fan ships (7 days on 7 Dec, one on 13 Dec). `cfg.queueBlocked` names the first unbuildable date and the menu action's toast repeats it |
| Post title | "Plate № 14 · Thu 26 Nov", date formatted in UTC by hand (no locale). Text fallback names the game and says to open the post in the app or on new Reddit |
| `permissions.redis` | The schema's default is `false`; now set explicitly, along with `reddit.enable` |
| Template removed | Counter API, `useCounter`, the example form, and the "Create a new post" menu item (it made posts with no plate). `/api/init` on such a post returns `status: 'no-plate'`. `game.tsx` is now a bare **server probe** (plain swatches and buttons, a double-pick button, the server's score and rank) for trying M3 in r/Culori_dev; M4 replaces it. The splash entry is still the template's |
| Not in M3 | Results comment and `names-tally` (M6), watchdog (M12), leaderboard endpoint and avatars (M5), `stats`/`calib` counters (M7), mod "remove from leaderboard" (unassigned; suggest M5). `"inline": true` in `devvit.json` is still there (deprecated, harmless; M4 replaces the entrypoints) |
| Speed | Filling 14 plates takes about 1 s in tests on an M-series Mac. On Devvit it is unmeasured; check the install trigger's log line in the first playtest. The 30 s request limit leaves room |
| Type-checking server tests | `tools/tsconfig.test.json` now references `tsconfig.server.json`; without it, `tsc --build` rejects test imports of server files (TS6307) |


### 9.4 Found in Square (12 Nov 2026)

Numbers are from the seven real Square-week plates (7–13 Dec, `plate.test.ts`), the 60-plate run, and 280 generated square rounds (`square.test.ts`), measured before the solver change in §9.5. §9.5 has the current figures.

| Item | Result |
|---|---|
| Square geometry | `SQUARE` is offsets 0/90/180/270 in `rounds/square.ts`, registered in `SHAPES` and `BUILT_SHAPES`. Nothing else was forked: `completions`, `validPositions`, the observer and the validator take it as they are. The mirrored square through three corners is the same square, so there is exactly one completion |
| δ ceiling | **Plan didn't account for it.** The run must sit inside the 180° between the socket's two neighbours, at least δ/2 clear of each. With four chips, end positions fit only up to **δ 25.7°**, the middle two up to **36°**, and nothing above. With three chips (Monday), ends fit to 36° and the middle to 60°. For comparison: triangle 34°/48°, bridge 51° |
| S2+ targets unreachable | **Plan was wrong for the square.** At δ ≤ 36° with the answer mid-run, the simulated player tops out at about 86% (S1), 69% (S2), 55% (S3) and 44% (S4). Thursday's R11 (80% at S2), Saturday's R6 (85% at S2) and R11 (70% at S3), and Sunday's R11 (65% at S3) are out of reach, so Thu and Sat failed all 50 attempts. Three chips would lift the cap but make the answer always the middle chip above 36°. **Decided 12 Nov: square weeks run one scaffold level lower from S2 up** (`SCAFFOLD_RELIEF`, `weekScaffold` in `config.ts`): Mon S0, Tue–Fri S1, Sat–Sun S2, Sunday boss S3. Review rounds stay S1. `slotSpecs` now takes the week's shape; bridge and triangle get the same specs as before |
| Sunday boss in Square week | S3, not S4: there's no swatch-row boss that week. §2.3, §2.4 and §2.6 updated |
| Square week, per plate | Expected lit Mon 10.42, Tue 10.26, Wed 10.13, Thu 10.06, Fri 9.92, Sat 9.86, Sun 9.90. Attempts 0, 0, 0, 0, 1, 1, 3. Finale δ Mon 23°, Tue 32°, Wed 29°, Thu 27°, Fri 24°, Sat 31°, Sun 20°; R11 δ 27°, 36°, 36°, 33°, 29°, 36°, 33° |
| Square week, per slot | Every round is within the ±7 points. Worst misses: R12 7.0 points (Sun boss, 62% against 55%), R11 4.6, R9 4.4, R10 4.1; every other slot under 4. R11 sits on the 36° cap on Tue, Wed and Sat |
| Answer position | **Weaker than the plan wants.** In 20 of the 24 Tue–Sun square rounds the answer can never be an end chip, against 42 of 293 harmony rounds before (mostly triangles). The sheet warns on each one. Monday (three chips) is unaffected |
| Spacing reveals position | **Fixed 13 Nov, §9.5.** **New, and not square-only.** Geometry allows any position at small δ, but the δ solver then couples spacing and position. A middle answer at small δ is too hard for the target, so tight runs end up with the answer on an end chip, and wide runs with it in the middle. Measured over 280 square rounds: with four chips, rounds at δ ≤ 25° had the answer at an end 59 times out of 60, and every round above 25° had it in the middle (as it must). The triangle has the same coupling, but its higher cap hides it. The fix belongs in the shared solver (for example, draw the position after solving δ, or reject positions whose best δ is off target), so it's left for M8 and noted here |
| Regeneration bias | **Mostly removed by §9.5** (regeneration now selects on the design, which doesn't depend on the draw; only the ±15 backstop can still reject a draw). The validator's ±7 check plus regeneration keeps the attempts whose position draw happened to make the target reachable. The Sunday boss passed on attempt 3 with an end-chip answer at δ 20°. Selection by success is a mild version of the coupling above |
| Hidden corner | The generator draws any of the four corners, but under quarter-turn symmetry the hidden index can't be read back from a stored round (hidden 0 and hidden 3 look identical). Tests replay the draw instead. Nothing stored depends on it |
| Drawing the shape | The contact sheet drew corners then socket, which made a bow-tie whenever a middle corner of the square was hidden. Now sorted by hue (every inscribed shape is convex). **M4's `ShapeOverlay` must do the same**, or insert the socket in shape order |
| Stored plates | Unchanged by the square itself: the golden SHA-256 of Plate № 1 held, and all 14 bridge- and triangle-week plates were byte-identical. **§9.5 then changed every plate** (re-frozen golden, still `GENERATOR_VERSION` 1, pre-launch) |
| 60-plate test | Stand-ins cycle through three built shapes now, so week 3 onward changed: weeks 3, 6, 8 and 9 are square, weeks 4 and 7 bridge, week 5 triangle. Days 1–14 are unchanged. Mean lit is still 10.05 (by weekday 10.31 → 9.80); 14 of 60 plates regenerate (was 10), at most 5 attempts (was 3). Finale mean δ by weekday 24°, 30°, 27°, 25°, 24°, 32°, 27° |
| Queue | From the 30 Nov rollover the queue holds 30 Nov–13 Dec and isn't blocked yet, because the 14-day window ends exactly on 13 Dec. The **1 Dec** rollover is the first to report `2026-12-14: no generator for fan`. (The session brief expected the block from 30 Nov; that was one day early.) Fan must ship before 1 Dec to keep 14 days queued, and before 14 Dec at the latest |
| Plan's "M8 adds the other five" | Now four: fan, arrow, stair, crossing |

### 9.5 Found in the δ solver fix (13 Nov 2026)

| Item | Result |
|---|---|
| The tell, measured | A player who learned "tight spacing → end chip, wide → middle" (by chip count and 4° δ bucket over the 60 plates) and chose only among that pair: S0–S1 no gain, S2 74% → 78%, **S3 64% → 84%, S4 60% → 82%**. That's only +0.06 lit per plate overall, but it lands on Saturday's and Sunday's rounds and the boss |
| "Solve δ per position" doesn't fix it | **Plan (§9.4, and my suggestion to you) was wrong.** An end answer always needs tighter spacing than a middle one to hit the same target, so any per-position solve keeps the link. The only fix is to choose δ without knowing the drawn position |
| What changed | `generateHarmonyRound` solves δ on `designedSuccess`: simulated success averaged over every valid run position at that δ (common random numbers, 600 trials). The position is then drawn uniformly among those valid at δ, as before. The round stores `designed` (2,000 trials, seed `{seed}:design:{slot}`) beside `predicted` (the round as drawn) |
| Validator (decided 13 Nov) | Harmony: `designed` must reproduce and be within ±7 of target (`TARGET_TOLERANCE`), and `predicted` within ±15 (`ROUND_TOLERANCE`) as a backstop against extreme draws. Match rounds are unchanged (±7 on `predicted`). Expected lit still sums `predicted` |
| After the fix | The learned rule now costs the player points (81% naive → 65%). With four chips at δ 20–27°, the answer is at an end in 15 of 41 rounds, against 65 of 74 before (two of four positions are ends, so 50% is uniform where all fit). `square.test.ts` checks the end share stays between 30% and 70% |
| Residual tell: geometry | Above the end limit (square 25.7°, triangle 34°, bridge 51° with four chips) only middle positions fit, and the sheet warns. A player who knows the limits gains +2 at S0, +3 at S1, +6 at S2, **+8 at S3, +9 at S4** (+0.17 lit per plate). Removing it would mean a different chip layout, not a solver change. Averaging pushes square δ up, so **23 of the 24 Tue–Sun square rounds are now middle-only** (was 20) |
| Cost: per-round spread | Rounds as drawn now sit off target by S0 −10/+6, S1 −12/+9, S2 −12/+10, S3 −12/+12, S4 −14/+14 points; 55 of 293 harmony rounds are outside ±7. A Sunday boss can play roughly 40%–70% around its 55% design. Over the 60 plates mean lit is unchanged at 10.04 (per plate 9.6–10.6; by weekday 10.36, 10.21, 10.12, 10.05, 9.96, 9.79, 9.74) |
| Regeneration | Fewer: 6 of 60 plates regenerate (was 14), at most 2 attempts (was 5), because selecting on the design no longer waits for a lucky position draw. Finale mean δ by weekday 25°, 30°, 27°, 28°, 24°, 30°, 36° |
| Square week now | Expected lit 10.56, 10.17, 10.02, 9.96, 9.79, 9.84, 9.61 (Mon–Sun). Attempts 0, 0, 0, 0, 1, 0, 0. Finale δ 25°, 32°, 29°, 27°, 20°, 30°, 33°; R11 δ 31°, 36°, 36°, 33°, 29°, 36°, 33°. Worst design miss per slot 5.6 points (R10, a match round); worst harmony design miss 4.7 (R11). Worst as drawn: R9 10.5 (Tue triangle review, 73% against 80%), R12 10.1 (Fri finale at δ 20°, 55% against 65%). The Sunday boss is δ 33°, design 51%, as drawn 52% |
| Stored plates | **Every plate changed**, including Plate № 1: the golden SHA-256 is re-frozen. `GENERATOR_VERSION` stays 1 because nothing is public yet. **r/Culori_dev still holds plates from the old generator** (queued in M3 playtests), and they stay as they are (immutable, and nothing re-validates stored plates). There's no moderator action to drop a queue yet (§3.7's "regenerate queue" isn't built). Reinstall the app in the dev sub, or add that action, before relying on dev plates matching the code. r/Culori gets only new plates |
| Contact sheet | Harmony cards show the design (judged on ±7, coloured by it) and the round as drawn; the slot table has worst design miss and worst as drawn |

### 9.6 Found in S1 (13 Nov 2026)

Pages: `design/index.html` (side by side) and `design/{instrument,swatch,window}.html`, run from a static server; colours from `npm run design:data` (`scripts/design-data.ts`), which also writes `design/SURROUND.md`. Plates № 1 (Mon 23 Nov) for start and match, № 9 (Tue 1 Dec) for the S1 harmony frame (R9 bridge review, answer 4th of 4 in its hue run; R12 triangle finale, answer 2nd of 4) and the result card (1,568 · 10/12 in 1:40 from a scripted run through the shared `scoreRun`).

| Item | Result |
|---|---|
| Name | §5.2's "placeholder until N0" was stale; the wordmark is Culori. S1 also ran after M3, not beside M2, so the S1 row's "colours from M1" now reads "from the engine" |
| Surround | All 22 measured surfaces pass in both themes; the highest is C 0.0059 (Window's dark pane frame). **Plan's rule was too narrow**: it named only "the ground", but Swatch's paint-card strip and Window's pane frame also touch game colours, so they're measured too and the rule now says "every surface a game colour sits on". Muted text is ≥ 4.7:1 on every surface, ink ≥ 11.7:1 |
| Post background (§5.2 Theme) | `backgroundColor` / `backgroundColorDark` = the winner's `--ground`: A `#f4f5f5` / `#121415`, B `#e9e9e6` / `#1a1a19`, C `#e5e6e7` / `#0c0d0e` |
| "Blue at 6" (§2.3) | **Plan was wrong.** At L 0.72, C 0.12 with yellow (h 110) at 12, 6 o'clock is h 290, periwinkle `#A497EA`; blue (h 265, `#80A3F0`) is ~25° further clockwise. §2.3's "yellow sits opposite blue" corrected the same way |
| S1 fog vs the chip run | **Plan gap, affects M4/M8.** The fog hides ±50° around the socket, but a four-chip run with the answer at an end reaches 3δ from it: 84° at δ 28° (Plate № 9 R9), and at the end-position limits of §9.4 up to 77° (square), 102° (triangle) and 153° (bridge). The far distractors then sit on lit or barely fogged ring, so a player can rule them out by eye, which the observer (angle noise only) doesn't model. Seen in the pages, not measured. Either widen the fog to cover the run (≥ (n−1)·δ + δ/2) or model elimination in the observer before trusting S1 targets. **Decided in M4: the fog widens on harder slots (§9.16)** |
| Header at 288 px (M4) | **Won't fit.** Minimum header width with plate, 12 pips, score × multiplier, clock and two controls at 14 px: A 320, B 372, C 348 px. M4's 288×512 check needs a narrow rule (e.g. pips move to a 4 px strip under the header, or the multiplier hides below 360 px). **Decided in M4: the pip strip (§9.16)** |
| Bands are per frame | 40 / 270 / 180 fits play rounds. The result card needs a shorter tray (124 px inline, 26 cqh expanded) or its standing line overflows at 390×512; the start frame's tray is mostly empty. Treat the split as per screen, not global |
| Feedback timing | 700 ms for a correct round must include the chip's flight: pick 140 + flight 300 + rest 260. A harmony miss in 1,400: pick 140, flight 300, lopsided 380, answer's flight 300, rest 280. Both feel short on a phone; check in M4 before changing §5.2 |
| Tray order | Not specified. Stored choices are shuffled; the pages show them in stored order, so hue order in the tray is random. M4 should decide (stored order keeps run position hidden; hue order reads as a gradient for S1). **Decided in M4: harmony chips in ring order, match chips stored (§9.16)** |
| Type | All OFL 1.1, Latin subset plus № − × · δ Δ ă ș ț, WOFF2, licences beside them in `design/fonts/`. A: Instrument Sans 28 KB + JetBrains Mono 19 KB. B: Bricolage Grotesque 67 KB (one face; width 75–100, weight 400–800, opsz pinned at 24). C: Fraunces 55 KB (SOFT 50, WONK 0, opsz 72–144, weight 200–600) + Manrope 22 KB. B and C are heavy for the 1 s inline budget; preload or trim weights in M4 |
| Motion | Web Animations API and CSS transitions only; a reduced-motion path swaps movement for fades. Glow in C is an SVG blur of the game colours themselves, not a tinted surround |
| Contrast of the "dark window" | A shows a miss as an empty hairline window, B as black, C as an unlit pane (`--miss`); the share grid's black squares (§2.7) only match B |
| Not in S1 | Hue marks, the 6 s hesitation pulse, sound, S0/S2–S4 rendering. All belong to their milestones (the More sheet was later dropped, §9.13) |

### 9.7 Found in S1 round two (13 Nov 2026)

You preferred C (Window) and asked for a mix with three things from B (Swatch): the painted ring band, the bold header text, and colour names on the match round (also wanted after a harmony pick). Swatch's tilt is out ("a bit derpy"), and so are its square pips. Built as **D. Lantern** (`design/lantern.*`). It has Window's tokens, layout and type (Fraunces + Manrope), Swatch's 15-unit ring band with round glowing dots, and a header and labels at weight 700–800. The match target's name sits on a tab at the foot of the stage. After a harmony pick, a tab shows the answer's name. Nothing is rotated. A–C are kept for reference.

| Item | Result |
|---|---|
| Ring colours have no names | **Plan gap.** Names exist only for match goals (the 199-colour pool, §9.2). Around the L 0.72 / C 0.12 ring, the nearest pool name is ΔE 0.013–0.073 away (median 0.047; only 58% of 5° steps are under 0.05). Both of Plate № 9's harmony answers come out as "Goldenrod" (ΔE 0.045 and 0.048). D shows it as "≈ Goldenrod". A real source is needed before M4 ships names on the ring: crowned community names (§2.7) as they accumulate, a hue-family fallback, or no name when the nearest is over about 0.03. **Decided in M4: ≈ nearest only within 0.05 (§9.16)** |
| Name visible during a match round | A possible hint the plan doesn't consider. The goal's name is shown before the pick (as Swatch did). Chips differ by ΔE 0.03–0.08, so a name rarely separates them, but a hue word ("Sky Blue" against a greener distractor) could help on medium rounds. Alternative: show the name only in the feedback, like the harmony tab. Your call in M4. **Decided in M4: during the round (§9.16)** |
| Surround | D uses Window's grounds unchanged. All pass, C ≤ 0.0059 (`design/SURROUND.md`) |
| Header | Bold text costs 2 px: minimum header width 350 px (C was 348). The 288 px problem in §9.6 is unchanged |
| Start frame | With the wide band the plate number can't sit inside the ring (the week's shape crosses it), so D puts "Plate № 1 · Mon 23 Nov" under the ring |
| Files after a pick of D | `design/tokens.css`, plus `fonts/fraunces.woff2` (55 KB) and `fonts/manrope.woff2` (22 KB) |

### 9.8 Found in S1 round three (13 Nov 2026)

**Decided 13 Nov:** you picked **D. Lantern**. You also asked for tutorial pop-ups (on the first screen and after the first miss), simple modern motion, and a start screen showing only the name and some animated colours. All of it is built into D only (`design/frames.js` behind `LOOK.lantern` flags, `design/lantern.css`). A–C are unchanged.

| Item | Result |
|---|---|
| Pop-ups vs the plan | **The plan said none** (§5.1, §5.2 "No pop-ups"). Now there are three, each shown once per player: **How to play** on the first start screen (match, wheel, twelve rounds, each line with a small picture drawn from the ring), **"Off by N"** after the first match miss, and **"The shape is always even"** after the first harmony miss. The card covers the tray, so nothing can be picked behind it, the clock stays stopped, and it closes on "Got it". §5.1 and §5.2 updated |
| Prologue overlap | **Open question.** §2.4's three-round unscored prologue and the How to play card now teach the same thing. Keep both, or drop the prologue and rely on the card plus the round-5 S0 harmony? Dropping it saves about 15 seconds and an M8 task |
| "Seen" storage | Tips must be per player and survive reloads and both views (inline, expanded). Store `seenTips` on the server user record (or `localStorage` for logged-out players). The design pages keep them only per frame, so a reload shows them again |
| Start screen | The name in Fraunces with 14 ring colours (evenly spaced hues, never today's answers, so nothing is primed) on an ellipse round it. They spring out from the name, then each drifts and breathes out of step. On Play they gather into the name before round 1 arrives. The week's shape and the small ring are gone from the start, so §2.1 is updated. The weekly shape still appears in round 5 |
| Motion added | Round entry: the match colour pours in as a circle from the centre, the harmony ring sweeps clockwise from 12 o'clock, the shape draws itself, corner dots pop, chips rise in turn. Correct: a soft ring spreads from the stage. Score rolls up, pips pop. Tip cards slide up. All Web Animations API (including the individual `translate` and `scale` properties) and CSS transitions; under reduced motion each is skipped or becomes a fade |
| Round clock | The entry takes 420 ms. The clock (and the quick bonus, §2.6) must start when it ends, as the plan already says ("measured from when the round is fully drawn"). The pages do this; M4 must keep the server's clamp slack (§9.3) above it. **Corrected in M4 (§9.16):** the entry adds to the server's headroom, it doesn't eat into it, so the slack stays 250 ms |
| Inline budget | The start screen is 14 absolutely placed spans, 29 WAAPI animations and no images. Infinite animations should pause when the post scrolls out of view (`IntersectionObserver` → `animation.pause()`) to keep the feed light; not done in the pages |
| `getTotalLength` | Throws on an SVG that isn't in the document yet. The draw-on computes the shape's perimeter from its points instead. M4's `ShapeOverlay` should do the same |
| Files | `design/tokens.css`, `fonts/fraunces.woff2`, `fonts/manrope.woff2` (77 KB together); committed 13 Nov |

### 9.9 Found in S1 round four (13 Nov 2026)

Your feedback on round three: How to play should sit behind a button, not open by itself. The miss messages should say briefly what the round trains and why the answer is right. On the wheel the picked colour was only a quick flash. All three changes are in D only.

| Item | Result |
|---|---|
| How to play | A "How to play" text button under Play and the player count. It opens the same card; nothing opens by itself, so the start screen stays just the name, the colours and Play. The card no longer needs a "seen" flag; the miss tips still do (§9.8) |
| Miss tips | Two short lines each, theory first, then the practical rule. Match: "Off by N. That is how far apart the two colours look. Below 2, most eyes can't tell two colours apart; the hardest rounds go down to 3. / Matching trains you to see small shifts in hue, lightness and saturation." Harmony, **one per shape** (seen per shape, not per kind): Bridge ("complementary colours… side by side, each makes the other look stronger"), Triangle ("a triad… as far from each other as three hues can be, so none takes over"), Square ("a tetrad… two pairs of opposites"), each followed by "The answer is the colour the ring shows under the empty dot." Fan, Arrow, Stair and Crossing need their lines written in M8 |
| Theory name on a miss | **Plan change.** §2.3 kept the name ("Triad") until the first correct answer; the miss tip now names it too. §2.3 updated. Your call whether the first-correct caption stays as well |
| ΔE claim in the match tip | "Below 2" is the ΔE_OK 0.02 just-noticeable difference the plan already uses (§2.3, from memory, not verified). "Down to 3" is the hardest tier's floor (§2.5). If M7's data shows otherwise, change the copy |
| Picked colour on the wheel | The placed dot now swells to 1.3× and stays. Inside the ring, a disc of the picked colour scales in. On a miss the disc splits: **Answer** on the left, **Yours** on the right, labelled in one dark ink (`--on-colour`, `#16181a`), which reads on every ring colour because they all sit at L 0.72. The ≈ name tag stays below |
| Harmony timing | **Plan change.** 700 / 1,400 ms left the disc on screen for about a quarter of a second. Harmony rounds now take 1,200 ms after a correct pick and 2,200 ms after a miss. Match rounds keep 700 / 1,400. §5.2 updated. Over a plate this adds about 3 s to a run with 5 harmony rounds, and the clock is stopped during feedback, so scores don't change |
| Text floor | The disc labels are SVG text at 11.5 user units, which renders at ≥ 14 px at every frame size (the ring is at least 250 px across). M4 must keep the ring at least that large or set the labels in px |

### 9.10 Found in S1 round five (13 Nov 2026)

You found "Off by 8" meaningless: a ΔE number says nothing to most players. In D the miss reveal now says **how** the colours differ, in words.

| Item | Result |
|---|---|
| The phrase | `describeMiss` in `scripts/design-data.ts` (moves to `src/shared` in M4). It takes OKLab's three axes (pick − target): L as lighter/darker, a as redder/greener, b as yellower/bluer. It names the one or two largest (any within 55% of the largest), and says "more purple" when redder and bluer come together. The size word comes from ΔE_OK: ≤ 0.045 "A touch", ≤ 0.09 "A bit", above that "Clearly". Plate № 1 gives "A bit lighter and yellower", "A touch redder and lighter", "A touch bluer" |
| Why these words | OKLab's axes follow the eye's opponent channels (light–dark, red–green, yellow–blue), so the phrase names the channel the player misjudged. The first-miss tip ("How colours differ") now teaches exactly that: "Any two colours differ in three ways… Your eye compares them along the same three." The old "Below 2 / down to 3" ΔE copy is gone. §9.9's claim note no longer applies |
| Layout | The two halves are labelled Target and Yours (dark ink on colour, `--on-colour`). The phrase sits on a ground-coloured pill in the middle; the goal's name stays on its tab |
| Not changed | ΔE stays the engine's internal measure (bands, validator, observer, calibration). A–C still show the number, for comparison |
| Words for colour-blind players | Untested. "Redder/greener" is the axis a red–green deficient player can't judge. With Hue marks on (M11), the phrase should probably lead with lightness when the miss is mostly on a, or say "a different hue". Check in M11 |
| Harmony misses | Unchanged: the split disc (Answer / Yours) already shows it; an angle in degrees would be as opaque as ΔE was |

### 9.11 Prologue and "shown once" state (decided 13 Nov 2026)

You decided to keep the prologue, but only for a first-time player on a hard day. Someone whose first plate is Monday–Thursday never sees it. Someone whose first plate is Friday, Saturday or Sunday does.

| Item | Result |
|---|---|
| Is anything saved today? | **No.** The M3 server writes only `user:{id}.name` and `plays` (on-time finishes). `onboarded` and `joined` were in §3.4's schema but nothing writes them, and nothing stores the tips. The design pages keep "seen" in memory only. Miss tips are for every first-time-per-shape miss on any weekday; only the prologue is limited to Fri–Sun (confirmed 13 Nov) |
| First-time player | **Never started a run on any plate**, not "never finished one". `joined` is written with `hSetNX` on the player's first `/api/run/start`, so it is set before round 1 on any day. A Monday starter gets `joined` on Monday and is no longer first-time by Friday |
| Who gets the prologue | `/api/init` returns `prologue: true` only when `joined` and `onboarded` are both unset and the plate's weekday is Fri, Sat or Sun. The client plays it before round 1. `POST /api/run/start` then writes `joined`, and a new `prologueSeen` flag on that call writes `onboarded`, both with `hSetNX`. A reload mid-prologue shows it again (nothing is written until Play); after round 1 starts it never returns |
| Prologue content | Its harmony round uses the **week's shape**, not always the Bridge, so a Friday-of-Triangle-week newcomer meets triangles (was "one S0 Bridge") |
| Tips | Each first-miss tip is a `tip:{kind}` field (`match`, `bridge`, `triangle`, …), written with `hSetNX` by `/api/run/pick` when it returns a miss. The response says `tip: 'bridge'` only if that write won. Two views (inline and expanded) or two devices can't both show it. How to play is a button, so it needs no state |
| Logged-out players | Same flags in `localStorage` (try/catch, as §3.1), merged into `user:{id}` on login with `hSetNX` so a server flag is never cleared. If storage is blocked they may see a prologue or a tip twice; acceptable |
| Moderators and testers | The rehearsal plates (§9.3) use the same flags, so a tester who played a rehearsal plate is no longer first-time. A mod menu action "Reset my tutorial flags" (`hDel` of `joined`, `onboarded`, `tip:*` for the caller) is needed to test it; assign to M8 |
| Judges | A judge whose first visit falls on Wed 9 Dec (Square week, Wednesday) gets no prologue: How to play and the round-5 S0 harmony are their teaching. From Fri 11 Dec they would get it |

### 9.12 Leaderboard design (decided 13 Nov 2026)

Built in D as a fifth frame (`#board-…` in `design/lantern.html`; also opened by tapping the standing line on the result card, and closed with ×). It uses sample data, labelled as such in `scripts/design-data.ts`.

| Item | Result |
|---|---|
| Tabs | **Today / This week / All time** on a sliding segmented control. Today is the plate board of §2.6 (score, then time; "Fastest" line). This week and All time are new: points summed over on-time runs, ranked by points, with plates played under them |
| Rows | Rank (Fraunces numeral; the top three in ink and their avatars lit), avatar, `u/name`, "N-day streak" under the name, points and time or plates on the right. Your row is pinned at the foot with "41st of 1,204", whatever the tab. Names ellipsize; no row wraps at 390 px |
| Avatars | Real ones come from `getSnoovatarUrl`, cached on `user:{id}.avatar` at finish (§2.6). Whether the webview may load that image host is still the M5 playtest (§9 M0 table). The mock shows the fallback for everyone: a disc in a ring colour with the initial in `--on-colour` |
| Streak in rows | **New read cost.** Computing ten current streaks per fetch from the bitfields every 15 s is wasteful. Store `streak` and `streakDate` on `user:{id}` when a run finishes. Show `streak` if `streakDate` is the live plate or the day before, else 0 (the same rule as §9.3's current streak) |
| Week and all-time boards | **Plan gap: neither existed.** `lbw:{mondayDate}` and `lba` sorted sets, `zIncrBy` by the run's score inside the same `doneAt` winner block that writes `lb:{n}` (§9.3), so a run counts once. Plays per board in a side hash. Hidden players (`lb:{n}:hidden`) and moderator removals must apply to all three. Remove-from-leaderboard on a plate also subtracts that run from the week and all-time sums |
| Fairness | All time rewards playing every day as much as playing well, which suits a daily game, and the streak shown beside it says why someone is high. If it should reward skill instead, rank by average score over at least 7 plates. Your call; the design works for either |
| Inline fit | At 390 × 512 six rows show and the list scrolls inside itself, with the tabs and your row fixed. §5.2's "nothing scrolls" was written for the run; the board is the exception |
| Wide frames (decided 13 Nov, §9.15) | From 600 px wide the board replaces only the result card's half; Share, Name this colour and the Leaderboard link stay on the right, the link marked as open and toggling back. Narrow frames (and expanded on a phone) still give it the whole screen |
| Motion | Rows rise in on open and on each tab change, the tab thumb slides, and the top three avatars glow. Reduced motion skips all of it |

D (Lantern) is the pick, with the start screen, tips, motion, worded miss reveal and leaderboard above; §9.13 finishes it. 

### 9.13 Result card and naming (decided 13 Nov 2026)

| Item | Result |
|---|---|
| "More" dropped | You found "More" meaningless on the result card. It's now **Leaderboard** (a quiet link under Share and Name this colour); tapping the standing line still opens it too. The rest of the More sheet moves to the header menu: Leaderboard, Trophies, Next week's palette (from Thursday), Practice, Field guide, Hue marks, Sound, Join r/Culori. The header keeps its three controls. §2.1, §2.6, §2.7, §2.8, §5.2, M5, M6 and M9 updated |
| Colour or palette | **Name this colour** (my call, as you left it to me). The crowned name rejoins the pool as one match target, which only works for a single colour. A single colour is also easier to name and argue about in comments. Palettes already have their weekly vote (§2.7) |
| Name sheet (new) | The plan went straight from the button to `showForm`. Now the button opens an in-app sheet first, so the player sees what they're naming and what's already leading: the finale colour large with its hex, a one-line explanation (hidden at 390 × 512), "Leading names" with author and votes, "Crowned at 09:00 UTC", and **Suggest a name** |
| The form | Still Reddit's native `showForm`: title "Name Plate № 9's colour", one field, help line, "Comment as u/you". The design draws a plain stand-in labelled as such, because the real form can't be styled. The validation messages are written: "Use 2 to 24 letters.", "Letters, spaces, hyphens and apostrophes only.", "Three words at most.", "Already suggested. Upvote it in the comments instead." (banned words and links are checked on the server, M6) |
| After submitting | Your name tops the list as "Your name · posted as a comment", and the button becomes "One name per plate" (disabled), matching the one-per-user rule |
| Leading names | **New read.** The sheet needs the top three names with votes. Read `names:{n}` and each comment's `score` (§2.7, the tally job's read) on open, capped at the top 20 by `createdAt` until scores are known, and cache it for 60 s. Votes still happen on Reddit's comments; tapping a name should `navigateTo` its comment (M6) |
| Crowned names in plates | **Plan gap, affects M6.** §2.7 says a crowned name "joins the pool of named colours used as colour-match targets", but `generateMatchRound` reads the static `NAMED_COLORS`, and §3.3 promises the same date always yields a byte-identical plate. A pool that grows from Redis breaks that. Fix: plate generation takes the pool as an input, the plate stores which pool it used (a `poolVersion` count; crowned names are only ever appended), and `validate` regenerates with that pool. Plates are queued 14 days ahead, so a name crowned today first appears as a target about two weeks later. The goal tab then reads "Old Brass · named by u/gouache_gal" |
| Crowned names on the wheel | Every featured colour is a ring colour (the finale's answer), so crowned names slowly give the ring real names. As they accumulate they can replace the "≈ nearest pool name" stand-in after harmony picks (§9.7): use a crowned name when one lies within ΔE 0.02 of the answer, otherwise the ≈ fallback |
| Gap: yesterday's crowned name | §2.7 shows the winner on the next start state ("Yesterday: Dusty Plum, by u/x"), but the round-three start screen is only the name, colours and Play. Suggestion: one small line under the plate line, with a dot in that colour. Not built; M5's call |

**S1 is complete and committed (13 Nov).** Lantern is the final design: `design/tokens.css` (was `lantern.tokens.css`), `design/fonts/fraunces.woff2` and `design/fonts/manrope.woff2`. M4 builds the client against these tokens.

### 9.14 Weekly palette post and generation after the vote (decided 13 Nov 2026)

You decided that the palette vote gets **its own post, one per week**, and that **next week's plates are generated only after the vote closes**. That way the winning palette and the newest colour names land in the very next week, not two weeks out.

| Item | Result |
|---|---|
| Plan was half-way there | §3.5's `weekly-lock` already said "generate and validate its plates", but §3.3 and M3 keep 14 days queued, so next week was always generated long before its vote. Now there's one rule: plates exist through the end of the current week, and next week's seven are generated at Sunday 20:00 UTC. That leaves 13 hours before Monday's 09:00 post. Generation takes about 85 ms per plate (§9.2) |
| Until M9 | M3's 14-day queue (`QUEUE_DAYS`, `fillQueue` in `src/server/core/plates.ts`) stays as it is, with the default palette and the static name pool, so launch on 23 Nov doesn't depend on M9. M9 switches it over. The first vote opens Thu 26 Nov and decides 30 Nov – 6 Dec. If M9 ships after the 29 Nov lock, the week of 30 Nov keeps the default palette |
| Fan deadline relaxed | §9.4 said Fan must ship before the 1 Dec rollover to keep 14 days queued. With weekly generation, Fan is needed only for the lock on **Sun 13 Dec 20:00**, which generates 14–20 Dec. That holds only if M9 lands first; otherwise the old 1 Dec deadline stands |
| When a name reaches plates | A colour crowned at a 09:00 rollover joins the pool immediately and is in every week generated after it. The names for Mon–Sat plates (crowned Tue–Sun 09:00) make the following week. **Sunday's plate's name is crowned Monday 09:00, after the lock**, so it waits one more week. Folding the lock into Monday's 09:00 rollover would close that gap, but then the vote, the generation and the post all happen in one job with no time to spare if it fails. I recommend keeping Sunday 20:00 |
| Determinism | Unchanged in principle: a plate is still byte-identical given its date, palette and `poolVersion`, all stored on the plate (§9.13). Because only crowned names are ever appended to the pool, an old plate can always be regenerated |
| Candidates must be safe | §2.7's "generated and validated for the full week before the vote opens" becomes a **dry run** at Thursday's opening: each candidate must produce seven valid plates with the current pool, or it isn't offered. The real generation at the lock repeats it with the latest pool. The pool only adds match targets, so a failure there is very unlikely; the watchdog's one-day fallback covers it |
| The vote post | A second post kind. Same app, a `postData` flag or a new entry in `devvit.json` (AGENTS.md: register entrypoints there). Title "Next week's palette · 30 Nov – 6 Dec", never "Daily…" (§1). The inline view shows the candidates as strips with one tap to vote. After the lock it shows the winner and "Starts Monday with Plate № 8". Thursday has two posts; every other day one |
| Pinning | The plan pins today's plate and the explainer post (§7). Whether a third pin (the vote, Thu–Sun) is possible is a playtest question for M9; if not, the plate's header menu and the explainer link to it |
| Design | The vote post isn't designed yet. It should reuse Lantern's tokens: candidate strips as rows of ring colours at each candidate's L and C, its paper tone as the strip's ground, and the leaderboard's segmented look for the choice. Can be drawn in M9 |

### 9.15 Leaderboard on wide frames (decided 13 Nov 2026)

On a wide frame (720 × 512, desktop inline) the leaderboard used to cover the whole post. Now it takes only the left half, where the result card was. The actions stay on the right: Share, Name this colour, and the Leaderboard link, which shows as selected and closes the board when tapped again. The header keeps the plate's score and stopped clock. The board's own × also closes it. Below 600 px wide nothing changes: the board takes the screen, with × in its header. The run clock now ticks only during match and harmony rounds; before this, it kept counting while the board was open.

### 9.16 Found in M4 (13 Nov 2026)

The run loop is built: `src/client` is a new React app for both entries (`inline.html` as `default`, tall; `expanded.html` as `expanded`), written against `design/tokens.css` with Fraunces and Manrope self-hosted; Tailwind, the template splash and the M3 probe are gone. Checked in a local harness (the built client plus a mock `/api` running the real engine) with headless Chromium: a full plate played through at 288×512, 390×512 and 880×512 inline and 320×568 and 390×844 expanded, in dark and light, on a Monday (three chips) and a Tuesday (S1) plate. On-device behaviour inside Reddit is your play-test.

**Decided with you (13 Nov).**

| Item | Decision |
|---|---|
| Header below 360 px (§9.6) | The 12 pips drop to a 10 px strip under the header; plate, score × multiplier, clock and the two controls stay on one line. At 288 px the stage loses 10 px and the ring is still 258 px across |
| Tray order (§9.6) | Match chips in stored (shuffled) order. Harmony chips in ring order, read in the direction the arc runs under the socket: left to right when the socket is in the top half, reversed in the bottom half, so the tray mirrors the ring (`trayOrder` in `src/shared/wheel.ts`). The answer's run position is uniform (§9.5), so the order shows nothing the colours don't |
| S1 fog (§9.6) | Measured over three weeks of plates: in 34 of 36 S1 rounds at least one chip sat outside ±50°, on lit ring. **You chose: the fog widens with difficulty.** Half-width = 50° at slot targets ≥ 85%, the whole run ((n−1)·δ + δ/2, capped at 170°) at ≤ 75%, linear between. Symmetric about the socket, so it doesn't reveal position. Drawing only: plates are unchanged. Tested: every chip of every S1 round with target ≤ 75% sits under fog. The observer still models plain S1 noise, so S1 rounds now likely play harder than predicted on hard slots and slightly easier on easy ones; M7's `calib` counters should check it |
| Match target's name (§9.7) | Shown during the round, on its tab, as designed |
| Names after a harmony pick (§9.7) | "≈ nearest pool name" only when it is within ΔE 0.05 (42 of 72 ring hues; within 0.03 it would be 11), otherwise no tag. `nearestName` in `src/shared/color/describe.ts`. Crowned names replace it from M6 |

**Plan corrections and gaps.**

| Item | Result |
|---|---|
| Entry timing (§9.8) | **The design's entry wasn't finished at 420 ms**: the shape drew from 260 to 640 ms and the dots popped until about 860 ms, while the clock started at 420. M4 fits all of it inside 420 ms (ring sweep, shape draw-on 140–420, dots 160–420, chips 40–420), so "fully drawn" is true when the clock starts. Chips are disabled until then (the reducer ignored those taps anyway). Reduced motion: a 200 ms fade, clock from its end |
| Clamp slack vs the entry (§9.8) | **§9.8 had it backwards.** The server measures the wall-clock gap between picks, which includes the feedback and the next entry; the client's round clock excludes both. The 420 ms only adds headroom, so `CLAMP_SLACK_MS` stays 250. What does matter is round 1: its clamp anchor is `/api/run/start`, so the client now waits for that reply (up to 3 s) before round 1 can be drawn; otherwise a slow start request could cost the round its quick bonus |
| Unconfirmed picks | **Plan gap.** A view can close mid-request (expand, collapse, reload). Picks are posted one at a time, in order, retried with backoff on network errors; on a 4xx the client rebuilds from `/api/init`. Picks not yet confirmed are kept in `localStorage` (`culori:pending`) and the next view sends them before restoring. The server's first-write rule makes repeats harmless |
| `focus` as the "back to inline" signal (§3.2) | **Also fires on the first tap into the frame**, so it can't mean "rebuild". The view rebuilds on `focus` only if it asked for the switch itself, or if the server has more picks than it does (the other view played on). `visibilitychange` pauses and resumes the clock |
| Round clock carry (§3.1) | Banked to `localStorage` every second while a round runs, on hide, on expand and collapse, and on `pagehide`; restored only for the same plate and round. The run reducer's `restore` gained an optional `roundMs` (tested) |
| Tips (§9.11) | As planned: `/api/run/pick` claims `tip:{kind}` with `hSetNX` on a miss and returns `tip` only to the winner (tested: once per account and kind, never on a hit or a duplicate, across plates, and two concurrent misses show one). `/api/init` also returns `tipsSeen`. The client waits up to 900 ms for the reply; if it's slower, local knowledge decides (seen list plus `culori:tips`). Tips for Fan, Arrow, Stair and Crossing are M8 copy |
| Tip size | A two-line tip is 230–260 px tall at 512 px high, more than the 180 px tray, so it also covers the lower part of the stage (the design pages did the same). §5.1 updated. If you want it strictly over the tray, the lines need shortening |
| S3 and S4 (§2.3, M8) | **Weekend plates already contain them** (Sat and Sun R11–R12 are S3, the Sunday finale S4), so an M4 run on those days would break without them. S3 is drawn (no ring, no socket, only the known corners and the edges between them); S4 is drawn as S3 until M8 builds the swatch row |
| S2+ after the pick | Not in the plan: once a pick lands, the ring lights up on S2–S4 too, so the player sees where the hues sit (S1's fog lifts the same way) |
| `ShapeOverlay` (§9.4, §9.8) | Vertices sorted by hue (perimeter order) and the draw-on length computed from the points, as required. Tested on the square with a middle corner hidden |
| Disc labels (§9.9) | Set in px: font size = max(11.5 units, 14 px at the ring's rendered size), so they are ≥ 14 px at any ring size. The harness checks every text element ≥ 14 px at all five sizes |
| Expanded chips | **The design's 132 px rows overflow at 320×568** (2×2 needed 274 px in a 227 px tray). Rows now share the tray's height, at least 72 px each, at most 132 |
| `describeMiss` | Moved to `src/shared/color/describe.ts` with tests; `scripts/design-data.ts` imports it. Identical colours used to come out as "A touch darker and greener" (rounding noise); now "The same colour" (only the design data ever hit this) |
| Inline budget | Bundle 84 KB gzipped (React is most of it), CSS 3.5 KB, Manrope preloaded (22 KB), Fraunces loaded on use. Lighthouse 12, mobile, 390×512, against the harness: **performance 98 with gzip** (89 served uncompressed), FCP 1.8 s and LCP 2.1 s under Lighthouse's simulated slow 4G, TBT 0, CLS 0. "First paint under 1 s" can't be measured off Reddit; check on the phone. Preact isn't needed. Accessibility 92: `user-scalable=no` (kept from the template) is the main deduction |
| Static first paint | No inline `<style>` (Devvit's CSP for inline styles is unknown): the HTML carries the "Culori" boot markup and the linked stylesheet paints it before the script runs. `/api/init` starts before React renders |
| Menu | The header keeps its menu control so the layout is final, but until M5 it only shows a toast |
| Logged out | Plays locally with a "won't be saved" note; nothing persists (M12) |
| `joined`, `onboarded` (§9.11) | Not written yet; they belong to the prologue (M8) |
| Rehearsal plates | Plate numbers ≤ 0 show "Test" in the header and "Rehearsal plate" on the start placeholder |
| CI | `.github/workflows/ci.yaml` still ran `npm run test:unit`, removed in M1 (§9.1), so CI's test step had been failing. Now `npm test` |
| AGENTS.md | Described the template's `splash.html`/`game.html` and Tailwind; updated to the two entries and plain CSS |
| Still for the play-test | Whether the inline view reloads after collapse (both paths handled); whether inline and expanded share `localStorage` (if not, the round in progress restarts its clock after a switch, and an unconfirmed pick is re-sent only by the view that made it); how `requestExpandedMode` feels on iOS and Android |

### 9.17 Week view (requested 13 Nov 2026)

After playing M4 you liked how gradually the wheel is hidden (the S1 fog widening with difficulty, §9.16) and asked for an option to reveal a whole week, both for players and for the demo, to show the game getting harder day by day. Planned in §2.2; built in M8 alongside Practice, which it reuses.

| Item | Proposal |
|---|---|
| What it shows | Seven day cards, Mon–Sun, for the current week. Each shows the day's scaffold for rounds 11 and 12, the chip count and the finale target, and opens that day's 12 rounds as unscored practice |
| Spoilers | Past and current days use the real plates (already practice once played, §2.2). Future days use a demo copy of the week: same shape, `slotSpecs` and chip counts, a separate seed, never stored or scored. So nobody can learn tomorrow's answers or the Sunday boss early |
| Where it opens | The header menu (§9.13), and a "See the whole week" link on the result card. **Moderators only until launch** (decided 13 Nov): the menu item and the link show only to moderators of the subreddit until r/Culori goes public; then to everyone |
| Server | None needed for future days: the demo copy is generated on the client like Practice (§2.2). Plates must still be generated on the server for anything scored (§9.2 determinism); demo rounds aren't scored, so client generation is fine |
| Demo and video (§7) | Record the week view stepping Monday → Sunday: three chips → four, the lit ring → fog widening → dots only → open shape → swatch row |

### 9.18 Found in M5 (13 Nov 2026)

The start screen, result card, leaderboard, trophy shelf and header menu are built, with the server behind them: `lbw:{monday}` and `lba` boards written in the same `doneAt` winner block as `lb:{n}`, `streak`/`streakDate` and the avatar cached on `user:{id}` at finish, `GET /api/leaderboard`, `POST /api/leaderboard/hide`, `GET /api/trophies`, `POST /api/subscribe`, and the moderator post action "Remove from leaderboard" (menu item plus a `removeFromBoard` form in `devvit.json`). Server tests cover the three boards, late runs, streak fields, ranks and ties, the fastest line, hiding, removal (once, subtracting from the week and all time), trophies (once; not for a missed boss, a weekday or a late Sunday) and the fallback disc. Layout was checked in a local harness (built client, a mock `/api` running the real engine, headless Chromium) at 288×512, 390×512 and 880×512 inline and 320×568 and 390×844 expanded, light and dark: no page scroll, nothing clipped, every text ≥ 14 px, on the start screen, How to play, the result card logged in and out, the menu, the board (narrow, wide half, and opened from the start screen) and the shelf. A run started from the new start screen plays, and the clock stops while the menu or a panel is open. On Reddit itself it is your play-test.

**Waiting for your call (built with a default that is easy to change).**

| Item | Default built |
|---|---|
| All time ranked by total or by average (§9.12) | **Total points.** Average over ≥ 7 plates would be a second sorted set written at finish |
| "Yesterday: <name>" on the start screen (§9.13) | **Not reserved.** Names arrive in M6; the line fits under the plate line (the start stage has room at 288×512), so M6 can add it without moving anything |
| Logged-out result card (§2.8) | As §2.8: Share and Name are replaced by **Log in to keep your streak** (`showLoginPrompt`). The standing line shows "1,204 played · 62% got the finale" without a rank. The run itself is not kept (M12) |
| Result lines (§2.8) | 39 drafts in `src/shared/lines.ts`, six bands (12, 11, 10, 8–9, 5–7, 0–4), chosen by plate number |
| Sound in the menu | A stored on/off (`localStorage`). No sound plays until M12's synth; the toast says so. Drop the item until M12 if that counts as a dead item |

**Plan corrections and gaps.**

| Item | Result |
|---|---|
| "Hide me" storage (§3.4, §9.12) | **Plan had it per plate** (`lb:{n}:hidden`). A player hides from every board, so it's one flag, `user:{id}.lbHidden`. Hidden players stay in the sorted sets, so everyone's rank stays true and theirs is kept privately; reads skip them. Rows can therefore skip a rank number (1, 3, 4). `lb:{n}:hidden` now only marks moderator removals |
| Where "Hide me" sits (§2.6) | **Moved.** §2.6 put "You're on today's board · Hide me" on the result card the first time. At 390×512 the card has no free line, so Hide me / Show me is a button in the leaderboard's header, always available |
| Moderator removal (§9.12) | Removes the run from `lb:{n}` and `fast:{n}` and subtracts its score and one play from `lbw:{monday}` and `lba`; a player whose only counted plate it was leaves those boards. Streak, `dist:{n}`, `fin:{n}` and `plays` are kept (they're stats, not the board). The form asks for a username and the plate number (prefilled), because whether form submissions carry `context.postId` is unconfirmed: play-test |
| "62% got the finale" (§2.8) | **No key held it.** Added `fin:{n}` (`n`, `c`), written in the winner block |
| "Disc in the colour of their best-matched round" (§2.6) | Undefined. Now the finale's colour if they got it, else the last round they lit, else the plate's featured colour (`discHex`), stored as `user:{id}.disc` |
| Streak on the result card | The round-12 pick reply carries the run, not the streak, so the card takes the streak from its `today` board fetch (`you.streak`), falling back to `/api/init`'s |
| Played state (§2.1 step 4) | The result card itself, with "Next plate 5:12:09" beside the Leaderboard link (the tray has no other free line). The palette vote there is M9 |
| Menu and panels during a run | The leaderboard and shelf can be opened mid-run from the menu; the clock stops while the menu or a panel is open (extends §9.15) and resumes on close, and visibility changes don't restart it meanwhile |
| Week board "2 of 2" (§2.6) | The second number is plates posted so far that week (`weekPlates`). All time shows "N plates" |
| Trophy shelf | Seven slots, one per calendar shape: earned (filled in the finale colour, "Won 29 Nov"), missed, open ("Boss on Sunday") or to come. Glyphs are drawn as SVG, not the ╱ △ □ characters, which the subset fonts don't contain. Remix-week trophies (§2.6) need slots after 10 Jan (M8) |
| Trophy on the result card (§2.6) | A won Sunday shows the trophy glyph and "Bridge trophy" as the sticker's last line; a missed boss shows the empty dashed glyph only. `RunView` gained `trophy` |
| Join r/… (§2.7) | **Name clash:** §9.11's `joined` already means "first run started", so Join's flag is `user:{id}.subscribed`. The item shows the actual subreddit (r/Culori_dev in the dev sub) and is hidden once used and when logged out |
| Start screen colours (§9.8) | "Never today's answers" is implemented by turning the 14 evenly spaced ring hues to sit as far as possible from the plate's harmony answers. Match answers aren't ring colours, so they can't coincide |
| Avatars | `getSnoovatarUrl` is called once per finished run (soft-fail). An `<img>` that fails to load falls back to the disc, so the image-host question (§9 M0 table) shows on the phone as discs everywhere if it's blocked |
| Board reads | Each read scans the top 40 for hidden players and reads one user hash per row. The result card fetches once; the open board refetches every 15 s, skipped while the page is hidden |
| M4's harness | **Wasn't committed** (§9.16 describes it). M5 rebuilt one outside the repo. Worth adding to `scripts/` before M12's device pass |
| Client tests | The first test under `src/client`. `tools/tsconfig.test.json` now references `tsconfig.client.json`; the client tsconfig and the client block in `eslint.config.js` exclude `*.test.ts`, which the test block lints |
| Not re-measured | Lighthouse and first paint with the start screen's 14 animated spans. The infinite animations pause off screen, as §9.8 asked |
| Not in M5 | r/Culori going public and Plate № 1 queued: text and steps are in `SUBREDDIT.md`, waiting for you. Share and Name this colour are placeholders that show a toast (M6) |


### 9.19 Repost and reset for testing (requested 13 Nov 2026)

After M5 you found no way to play a plate twice in r/Culori_dev: once finished, the post shows the result card for good. Two moderator actions were added, with tests (`reset.test.ts`).

| Item | Result |
|---|---|
| Repost today's plate (subreddit menu) | `repostPlate` makes a new post for the live plate even when it has one, makes it the plate's post (`plate:post`) and pins it. The old post keeps working: `plate:byPost` still maps it, and runs, streaks and boards belong to the plate number, not the post. The daily rollover then sees the new post and doesn't post again. Works for rehearsal plates too. "Post today's plate now" is unchanged (posts only if there's no post) |
| Reset my run on this plate (post menu) | `resetRun` deletes the moderator's own run and undoes what its finish counted: the plate, week and all-time boards, the fastest line, `dist`, `fin`, `plays`, the streak day (and `streak`/`streakDate` fall back to the day before) and a trophy won on that plate. Not undone: `bestStreak` (no history to recompute it from) and first-miss tips (M8's "Reset my tutorial flags", §9.11, covers those). An unfinished run is simply deleted |
| Where reset is allowed | Rehearsal plates anywhere, and real plates only outside r/Culori (`PUBLIC_SUBREDDIT`), so nobody can replay a live public plate for a better score. Moderators only |
| After a reset | The view rebuilds when it next gets focus if it shows a finished run and the server has none, so tapping back into the post returns to the start screen; reopening the post also works. Mid-run resets need the post reopened (a focus rebuild there could also fire after a failed `/run/start`) |
| Repost vs §9.3 | §9.3's rollover lock (`lock:post:{n}`) is shared, so a repost and a rollover can't post at the same instant |

### 9.20 Play-test feedback on M5 (13 Nov 2026)

| Item | Result |
|---|---|
| Full screen from the start | **Changes §9.16's "inline stays the default" for the run.** The post still opens inline on the start screen (a webview can't expand without a tap), but Play in the inline view calls `requestExpandedMode` with that tap and the run plays in the expanded view. The inline view asks the server to start the run and leaves a short-lived `culori:autoplay` flag; the expanded view starts round 1 if the server says the run started or the flag is fresh, so it skips its own start screen. If the host refuses to expand, the run plays inline as before. Collapsing mid-run still works (§9.16) |
| Start screen vs the design | At 390×512 and 390×844 the built start screen renders like `design/lantern.html` (checked side by side in the harness). What differs on the phone is still to be found |
| Leaderboard link | Now the design's quiet link (`--ink-2`, no underline); underlined in ink only while the wide board is open |
| Next plate | Moved again (§9.21): under the standing line, inside the card |
| Windows | Smaller with narrower mullions than the design: 100 px wide with 3 px gaps inline (was 112 / 4), at most 168 px with 4 px gaps expanded (was 220 / 7), 128 px on wide frames |
| Tips "missing" | The tip code works (a first miss shows "How colours differ" in the harness). They're once per account (§9.11), and the play-test account used them up in M4. **Reset my run** now also clears `tip:*` (and `joined`, `onboarded`), folding in §9.11's "Reset my tutorial flags". Logged-in players now take seen tips from the server only, so a reset isn't undone by the device's local copy |

### 9.21 Play-test feedback, round two (13 Nov 2026)

| Item | Result |
|---|---|
| Splash replayed on focus | **Bug.** Every `focus` (alt-tab, the first click in the frame, How to play) refetches `/api/init`, and the new plate object made the start screen rebuild its colours and replay the entry. The view now keeps the plate object it has when the number is unchanged (plates are immutable), and the entry plays once per start screen. Checked in the harness: no entry animation runs after a focus or a How to play click |
| Next plate | Under the standing line ("41st of 1,204 · …"), in the card. Result tray back to 124 px |
| Full screen "from the hover" | **Not possible:** `requestExpandedMode` needs a trusted tap or click, and hover isn't one. Instead, a tap anywhere on the inline start screen's stage goes full screen (the start screen, no autoplay), and Play goes full screen and starts round 1 (§9.20) |
| Desktop | The inline start screen is now one column at every width, so on a wide post the name and colours use the whole frame instead of the left half (the design's 720 × 512 frame split it). Desktop goes full screen the same way as phones; whether Reddit's desktop expanded view is a true full window or a large modal is a play-test item. Expanded still caps the game at 960 px wide (§5.2) |


### 9.22 Full screen as the default (asked 13 Nov 2026)

| Item | Result |
|---|---|
| Open full screen by default on mobile | **Not possible in Devvit 0.15.3.** `requestExpandedMode` "must be a trusted event" (a tap), and an entrypoint's config has only `entry`, `height` and `styles`; there is no default or auto-expand mode. (The docs site couldn't be fetched from here; this is from the installed types and the `devvit.json` schema.) So the first tap is the one that goes full screen: anywhere on the start screen or the result card, or Play, which also starts round 1 (§9.20–§9.21) |
| The header toggle | **Superseded by §9.23** (both directions again). Was: **One way only.** Inline shows no expand button; expanded shows collapse. The header keeps at most two controls inline (menu) and three expanded. A run that is collapsed mid-way, or that the host refused to expand, keeps playing inline with no way back to full screen except reopening the post |

### 9.23 Expand and collapse on the phone (play-test, 13 Nov 2026)

| Item | Result |
|---|---|
| What the phone does | **Answers §9.16's open play-test item.** On mobile, collapsing doesn't return to the post's original inline document: the expanded document (`expanded.html`) stays and shrinks into the post. It still thought it was expanded (it read the mode only on `focus`, which doesn't fire there), so it kept the expanded layout (2×2 chips) and the collapse icon; a second tap hit "already inline" and only then switched. On desktop the expanded view is a separate modal and the inline document stays, as M4 assumed |
| Fix | The mode is read from `devvit.webViewMode` (via `getWebViewMode`) on the host's immersive-mode message, on `resize`, on `focus` and on `visibilitychange`, and a collapse switches the layout at once. Reads of "expanded" are ignored for 1.5 s after the view collapses itself, in case the resize beats the host's update. When the same document goes full screen again, it resumes the run there (it can't wait for a `focus` that never comes), and starts round 1 if Play sent it |
| The toggle (reverses §9.22) | Both ways again: the normal view has the expand button ("Full screen"), full screen has collapse ("Leave full screen"). A tap on the start screen, the result card or Play also goes full screen. What you wanted in §9.22 was one tap from full screen to the normal view, not the loss of the way back |
| Re-expanding the same document | `requestExpandedMode` with the entry already loaded "may cause a reload" (its type docs). Either way works: a reload restores from the server and the banked clock |
| Checked | In the harness with a stand-in for the host's mode value: full screen (2×2 on a four-chip plate) → one collapse tap → inline, one row, expand button → full screen again, 2×2. On the phone it is your play-test |


### 9.24 Full-screen chips and the loading splash (play-test, 13 Nov 2026)

| Item | Result |
|---|---|
| Chips in full screen | **Reverses §9.16's expanded 2×2.** Full screen on a phone now uses the inline layout: one row of three or four chips. The tray is `min(34cqh, 200px)` (was 40cqh), chips at most 168 px tall, minimum chip width 60 px (was 72), so four fit at 320 px; the stage gets the height. Wide frames (≥ 600 px, desktop) keep stage and tray side by side with 2×2 |
| Loading splash | The static first paint (§3.1) was a grey "Culori" in an empty frame, which the expanded view shows while its script loads. It's now the start screen without colours or buttons: header space, the name at the start screen's size, ink and position (measured within 0–6 px of it at four sizes), and the tray band. When the game arrives the colours spring out of the name. Still no inline `<style>` (§9.16); viewport units, since there's no container yet |

### 9.25 Loading splash, round two (13 Nov 2026)

You didn't want §9.24's start-screen copy: the earlier centred name was fine, it just needed colour. The static first paint is now the name centred in the whole frame (ink, Fraunces) with the fourteen ring colours around it, as plain spans placed by the stylesheet: no script, no inline style, and a CSS breathing (scale and opacity, out of step) that stops under reduced motion. Hues are the default ring's (L 0.72, C 0.12) evenly from yellow at 12 o'clock; the start screen then turns its own set away from the day's answers (§9.8). The boot shows only while the script loads, so it can't know the plate.

### 9.26 Splash felt too long (play-test, 13 Nov 2026)

| Item | Result |
|---|---|
| Where the time went | The boot shows until the script has loaded and `/api/init` has answered (the start screen needs the plate). The start screen then played its own entry on top: colours springing out, letters rising, Play fading in at 800 ms, so Play was usable about 1.2 s after the splash ended |
| Fix | The first start screen of a page follows the splash, which already shows the name and colours, so it skips the entry: colours in place, Play ready at once, only the slow drift continues. A later start screen (after a reset) still plays it. `/api/init` now reads the player count in parallel with the rest instead of after it. In the harness the start screen is interactive with no entry animation running |
| Left | The rest is the webview start, the script (84 KB gzipped, §9.16) and the `/api/init` round trip on Devvit, which only the phone can measure. If it still drags, the next step is painting the start screen from `postData` (plate number and date are already in it, §3.2) before `/api/init` returns |

### 9.27 Splash, faster still (13 Nov 2026)

| Item | Result |
|---|---|
| Where the time went | `/api/init` only started once the game script (92 KB gzipped now) had downloaded and run, so the splash lasted script + server round trip back to back. On the server, `/api/init` (and every `/api/run/*` call) looked up post → plate number, then read the plate: two Redis round trips in a row before anything else |
| Fix | `public/early.js`, a plain deferred script in `<head>` ahead of the game script, starts `/api/init` as soon as the page has parsed; `api.init` takes that response once (`globalThis.culoriInit`), later calls fetch as usual. It has to be a classic script: Vite folds a second module script into the game bundle, where it runs no earlier. It relies on Devvit's injected web view script (classic, in `<head>`) having patched `fetch` with the auth token, and starts nothing when `devvit` isn't there. Server: `plateForPost` reads the plate named by `postData.plate` alongside the post → plate lookup, which stays the authority (a wrong hint costs a second read, tested) |
| Measured | Harness with 400 ms added to the script and to `/api/init`: start screen at about 630 ms instead of 1,260 ms, still one `/api/init` call |
| Not done | Painting the start screen before `/api/init` returns: it needs the whole plate (the floating colours avoid the harmony answers, §9.8), which `postData` can't hold, and a played player would see the start screen flash before the result card. A per-post cache in local storage would help repeat visits only |

### 9.28 Found in M6 (13 Nov 2026)

Built: Share, the name sheet and name submission, the tally, yesterday's name on the start screen, the two moderator comment actions and `onCommentDelete`. Server: `core/comments.ts` (a small port over `reddit.submitComment` / `getCommentById` / `edit` / `distinguish`), `core/results.ts` (Results comment, share), `core/names.ts` (suggest, leading, tally, crown, disqualify, delete), `core/banned.ts`; routes `GET/POST /api/names`, `POST /api/share`, menu `/crown-name` and `/disqualify-name` (location `comment`), trigger `onCommentDelete`; `/api/init` gained `yesterday` and `shared`. `devvit.json` now has `"reddit": { "enable": true, "scope": "user", "asUser": ["SUBMIT_COMMENT"] }` (the first play-test, without `asUser`, posted everything as the app). "Reset my run" now also forgets the player's share and name on that plate. Leading names show the suggester's avatar (or disc), and the crowned or leading name gets a gold ring and a crown; board ranks 1–3 get gold, silver and bronze rings (`--medal-1…3` in tokens.css). Reddit's own avatar frames aren't in the Devvit API (only `getSnoovatarUrl`), so these rings are Culori's. After the play-test the share reply became just the score line, `**2,410** points · **11/12** colours · **1:48**`, plus an optional message from the player (Reddit form, up to 140 characters, one line, no links, banned words refused); no result line, streak or grid. The share sheet outside Reddit keeps the grid. Nothing the app posts uses an em dash: a name posts as `My name for Plate № N's colour: **Name**`, and credits are a separate line, `Suggested by u/x` / `Shared by u/x`. Client: `ShareCard`, `NameSheet`, `shared/names.ts` (format rules) and `shared/share.ts` (grid and text, used by both sides). 27 new tests; 242 in all. Layout checked in the local harness at the five sizes, light and dark, reduced motion: start with yesterday's name, the name sheet (with names, with yours, empty) and the share card. All clean.

**Waiting for your call (built with a default that is easy to change).**

| Item | Default built |
|---|---|
| Where the second share button goes (§2.7) | The result tray has no room for a third button at 390 × 512. **Share opens a card** over the tray: the grid as it will post, **Comment as u/you** and **Share elsewhere** (`showShareSheet`, falling back to the clipboard), and "Not now". Once shared, the first button becomes "See your comment" |
| Fallback when the user-scope call fails | §3.7 only covered a comment coming back under the app's name. If `runAs: 'USER'` **throws** (the player refused the grant, or the app isn't approved yet), M6 posts **as the app with "— suggested by u/name"** appended. The button said "Comment as u/you", so you may prefer to refuse instead ("Allow Culori to comment as you to post this") |
| Deleted names | `onCommentDelete` removes the entry entirely: the name is free again, the player may suggest another, and a crown on it is withdrawn |
| Disqualified names | Out of the list, the tally and the crown, but the name **stays reserved** and the player's one name is used. Removing the comment is the moderator's ordinary Reddit tool, and that removal also drops it from the tally (it reads `removed`) |

**Plan corrections and gaps.**

| Item | Result |
|---|---|
| Banned words (§2.7) | **Plan had a bundled list with leetspeak normalisation.** Now `@2toad/profanity` 3.3.0 (MIT, no dependencies), all 12 of its languages, **whole words only**: substring matching flags "Cumin", "Peacock", "Grape" and "Assam". The name is also checked with accents stripped and with its letters joined ("F Uck"). Leetspeak needs no decoding, because the format rule already rejects digits and symbols. Server only (`core/banned.ts`), so the inline bundle doesn't carry the lists. Whatever slips through is still a Reddit comment, open to reports, removal and AutoModerator |
| Results comment key (§3.4) | **Per post, not per plate.** A repost (§9.19) is a new post, and a reply must sit under a comment on the post being played. `results:byPost` replaces `cfg.resultsCommentId:{n}`. Made after the rollover or a menu post (soft-fail), and on the first Share if missing (pre-M6 posts, a failed rollover), under a 30 s lock |
| Sticky (§3.2) | `distinguish(true)` failing (app not a moderator) is logged and ignored; the comment still works as the reply target |
| `names-tally` job (§3.5) | **Not a separate job.** The daily rollover crowns the plate that just closed before it posts the new one, reading up to 400 names in batches of 20, well inside the 30 s limit at hackathon scale. Idempotent: a crown, the tally's or a moderator's, is never replaced by a later tally |
| Which plate the tally crowns | The plate dated the day before the live one, so rehearsal plates in r/Culori_dev get crowned too (the rollover runs daily even before the epoch) |
| Naming closes | When the plate closes (09:00 UTC next day) **or** once a name is crowned. A moderator crown during the day therefore ends suggestions for that plate. The sheet then shows "Crowned" and the winner |
| Leading names (§9.13) | Top three by votes, earliest on ties, **plus the player's own** if it isn't in the three (marked "Your name · posted as a comment"). Scores are read for the first 20 names by time and cached 60 s; a new suggestion clears the cache. A removed or deleted comment drops out at once |
| Validation (§9.13) | Letters in any script; single spaces, hyphens or apostrophes between them; 2 letters minimum, 24 characters maximum; "three words" counts spaces only, so "Blue-grey Morning Mist" is three. Duplicates compare lower case, accents dropped, letters only ("dusty-plum" = "Dusty Plum"). Messages are the §9.13 ones plus "Pick another name.", "One name per plate." and "Naming for this plate has closed." |
| Native form errors | `showForm` from the client can't show a field error. A rejected name **reopens the form with the message as its description** and the text kept, until it passes or the player cancels |
| One share per plate | `shared:{n}` (`hSetNX`). The comment is built on the server from the stored run (result line, headline, 3 × 4 grid), never from the client. The streak is shown only for an on-time run |
| Grid squares (§2.7) | Nearest of 🟥🟧🟨🟩🟦🟪🟫⬜ in OKLab with lightness at half weight. Misses ⬛. Markdown hard breaks (two trailing spaces) keep the grid rows apart in the comment |
| Yesterday's name (§9.18) | One line under the plate line with a dot in its colour: "Yesterday: **Weathered Driftwood**, named by u/…", ellipsed at 288 px. It comes in `/api/init` (no second request, §9.27) |
| Crowned names as match targets (§9.13) | Unchanged: M9 owns the `poolVersion` generator change. M6 only stores `named` |
| Tests | `@devvit/test` 0.15.3 doesn't implement comments (`LinksAndComments.Comment` throws), so the server logic takes a `CommentPort`, and tests pass `fakeComments` (in-memory, can simulate a refused grant or an app-authored reply) |
| Bundle | Inline `main.js` 92 → 96 KB gzipped |

**Play-test on Reddit (can't be settled locally).**

| Item | What to check |
|---|---|
| User-actions grant | After `npm run dev` uploads the new `scope: "user"`, does the tap on "Comment as u/you" show Reddit's consent prompt (`canRunAsUser`)? Do the comments appear under your name, not the app's? |
| `showForm` over an inline post | iOS, Android, web: does the form open over the inline post, and does it reopen after a rejected name? |
| `comment.score` | Do votes show in the sheet within a minute? If scores read 0 or 1 for the app, the tally can't rank |
| `distinguish(true)` | Is the Results comment stickied at the top as the app? |
| `onCommentDelete` | Deleting your name comment frees the name (try suggesting it again). Whether a moderator *removal* fires it too: unknown; the tally skips removed comments either way |
| Comment menu | "Crown this colour name" and "Disqualify this colour name" appear on comments for moderators (restart `npm run dev` to register them) |


### 9.29 Play-test feedback on M6 (14 Nov 2026)

M6 played on Reddit, including with a new account: all worked. Feedback:

| Item | Result |
|---|---|
| Full screen only on request | **Reverses §9.20–§9.23's auto-expand.** Play runs inline; taps on the start screen or the result card no longer go full screen. Only the header's expand button does. Full screen shows no collapse button of ours: Reddit's own collapse and close do it, and the view follows the host's mode change as before (§9.23). The autoplay hand-off (`culori:autoplay`) and `exitExpandedMode` are gone. (The mobile/desktop/full-screen picker seen on the moderator account is Reddit's developer tooling, not the app.) |
| Hide me | Thinner (30 px) with more side padding and a gap before the close button |
| Hidden first place | **Changes §9.12.** Hidden players no longer keep their place: ranks count visible players only, so whoever is behind a hidden first is shown first, with the gold ring. Standings ("41st of 1,204") use the same count; a hidden player still sees their own place. Hidden players ahead are found in the top 40 |
| Name this colour | The run header (plate, pips, score, time, menu) stays above the sheet |
| Stage labels | Name what the shape is: "Pick the opposite colour" (bridge), "Complete the triad", "Complete the tetrad" |
| Tips | Shorter and about the idea, not the tap: match is hue and shade; complementary is opposite on the wheel; triad is three a third apart; tetrad is two pairs of complements. "The answer is under the empty dot" dropped |
| CI failing since M2 | Two causes in turn. M2 to S1: the workflow ran `npm run test:unit`, which doesn't exist (fixed in M5's workflow). Since M5: the plate determinism test passed vitest's 5 s default on GitHub's runner. `testTimeout` is now 30 s in `vitest.config.ts` |

### 9.30 Play-test feedback, M6 round two (14 Nov 2026)

| Item | Result |
|---|---|
| Header over panels | The leaderboard, trophies and the name sheet all open under the screen's own header (start header, or the run header with plate, pips, score, expand, menu), so on the phone the top bar stays. A little more room above the board's title, and 8 px between Hide me and the tabs on the wide (half) board |
| Rename | "Name this colour" is now "Name today’s colour" (result card button, sheet title). Superseded by §9.31: the label is on one line at every size |

### 9.31 Comment your score (14 Nov 2026)

| Item | Result |
|---|---|
| Comment your score | Replaces Share and its card. The primary button opens Reddit's form straight away: title "Comment your score", the score line, "Posts under Results in this post on r/<sub>", an optional message, accept "Comment as u/<you>". So the player sees where it goes and whose name it posts under before anything is posted (Devvit user-actions rule), in two taps instead of three. After posting, the button reads "See your comment" |
| Share elsewhere | A 48 px icon button (box and arrow) beside the primary, `aria-label` "Share elsewhere": the native share sheet with the grid, or the clipboard |
| Layout | One column at every size: [Comment your score][share], then Name today’s colour. On posts under 600 px tall the buttons are 44 px. (The Leaderboard link moved up in §9.32.) |
| One-line labels | `.act` and `.more` never wrap. The standing line is one line with an ellipsis as a backstop, and at 300 px and below it drops the avatars to fit. The layout harness now flags any button whose label wraps (list rows on the name sheet excepted) |
| Results comment | Now says "tap **Comment your score**" |

### 9.32 Leaderboard row in the card (14 Nov 2026)

| Item | Result |
|---|---|
| Leaderboard row | The "Leaderboard" link under the buttons is gone. The standing line becomes a hairline pill in the card: top three avatars, **Leaderboard** · `41st of 1,204` (or `Not ranked`, or `1,204 played` logged out) and a chevron. It opens the board as before; the half board on the wide card closes with its own ×. Avatars drop at 300 px and below |
| Finale | "62% got the finale" is its own line under the row, above the countdown, so neither wraps |
| Tray | Only the two button rows now: the inline result tray is 120 px (124 before §9.31, 146 in §9.31) |

### 9.33 Comments: one place, and no posting against a refusal (14 Nov 2026)

| Item | Result |
|---|---|
| One place | Every score comment, with a message or without, is a reply under the Results comment. None go top-level, so all comments are treated the same |
| Refusal | If Reddit refuses to comment as the player (they declined, or no grant), nothing is posted: the form shows "Reddit didn’t let Culori comment as you, so nothing was posted." and a suggested name's reservation is released. Posting from the app account would go against the player's choice. If Reddit posts it under the app's name instead (an unapproved app, for anyone but its owner), the comment is still edited to add "Shared by u/…" / "Suggested by u/…" |

### 9.34 Found in M7 (14 Nov 2026)

Built: Journeys on both sides, per-pick stats and calibration counters, the moderator's Calibration report, `JOURNEY_MAP.md`. Server: `routes/telemetry.ts` (five Hono routes under `/api/telemetry`), `core/stats.ts` (`countPick`, `plateReport`), `countPick` called from `recordPick` on the winning write and, with −1, from `resetRun`; subreddit menu item **Calibration report** (`/internal/menu/calibration-report`) with forms `calibPlate` and `calibReport` in `devvit.json`; `permissions.journeys: true`. Client: `state/journeys.ts`, called from `useGame` (Play, each pick, round 12) and from the taps in §3.6. `@devvit/analytics` 0.15.3 added (exact). 11 new tests; 258 in all. No layout change.

**Plan corrections and gaps.**

| Item | Result |
|---|---|
| Server router (§3.2) | **`createTelemetryRouter()` is an Express router**; this server is Hono. M7 serves the same five paths (`/api/telemetry/journey/{start,progress,interaction,end,app-ready}`) over the server `telemetry` client, whose methods are `startJourney`, `journeyProgress`, `journeyInteraction`, `endJourney`, `appReady`. The package's index still imports the router, which pulled Express in (server `index.cjs` 1.6 → 2.5 MB); `vite.config.ts` now marks that one file free of side effects, so the build drops it and Express (back to 1.6 MB, §9.35) |
| Journey id storage | **Docs say `sessionStorage`; 0.15.3 uses `localStorage` first**, with a 30-minute rolling idle timeout. The inline and expanded documents therefore share one journey, and a run resumed within 30 minutes keeps its journey |
| Auto-start | **Docs say `progress()` and `interaction()` both auto-start a journey; in 0.15.3 only `progress()` does.** An interaction before Play (`how_open`, `menu_open`) goes out with no journey id, and so do the result card's taps after End, which clears the id. A run resumed after 30 idle minutes opens a new journey at its next round without a Start |
| Receipt statuses | 0.15.3 has two the docs don't list: `JOURNEY_RECEIPT_DENIED_DISABLED` and `JOURNEY_RECEIPT_DENIED_PLAYTEST`. Under `npm run dev` the status may be `…_DENIED_PLAYTEST` rather than `…_DENIED_NOT_ALLOWLISTED`: check in `devvit logs` |
| Free text (§3.6) | The server refuses any action outside `JOURNEY_ACTIONS` and any detail outside `^[a-z0-9_|]{1,40}$` (400, `JOURNEY_RECEIPT_INVALID`, logged) |
| `Journey.Start` (§3.6) | Fires on the Play tap, not "when round 1 is drawn" (the draw isn't a tap) |
| `Journey.End` score | The server's score (it clamps round times) when `/api/run/pick` answers within 5 s, else the client's; calls are queued so End always follows round 12's progress |
| Interaction names (§3.6) | `share_comment` is Comment your score and is sent once Reddit has posted it; `share_sheet` the share icon; `leaderboard_open` the result card's row (`card`) or the menu (`menu`). `more_open` → `menu_open`. Added: `names_open`, `how_open`, `hide_toggle` (`trophies_open` and `sound_toggle` were tried and dropped by the user, 15 Nov). `collapse` dropped (Reddit's control, §9.29) |
| Median time (§3.4) | `r{i}:ms` as a sum gives only the mean. Added `stats:{n}:ms:{s}` (userId → ms) so the median is exact by rank. Slots are 1-based (`r1` … `r12`), matching `r05` in the details |
| What counts | First write of a pick only (a retry, second view or replay counts nothing), and only before the plate closes (§9.35). "Reset my run" subtracts the run's picks from `stats`, the timing sets and `calib` |
| Report form | A menu can only answer with a toast, a form or a navigation, so the report is a read-only form: one disabled field per round, label `R5 triangle S1 δ32`, value `41/60 right (68%) · target 70%, sim 71% · median 3.4 s`. "Sim" is the designed success for harmony rounds (§9.5) and the predicted success for match rounds. The same lines go to the logs. Plate picker defaults to the live plate; any stored plate number works |
| "Mirror every event into Redis" (§1) | Not built: the per-pick stats and calibration counters carry tuning, and start/completion counts already follow from run hashes and `fin:{n}` |
| Bundle | Inline `main.js` 95.5 → 96.7 KB gzipped; the telemetry client is a separate 1.8 KB chunk loaded on first use |

**Play-test on Reddit (can't be settled locally).**

| Item | What to check |
|---|---|
| Receipts | `npm run dev`, play a plate, then `devvit logs`: one `journey app-ready`, `journey start`, twelve `journey progress … r01|…` to `r12|…`, one `journey end … win=… score=…`, and `journey interaction …` lines for the taps. Status expected `JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED` (or `…_DENIED_PLAYTEST`) |
| Calibration report | Subreddit menu → Calibration report → plate number → twelve lines. Restart `npm run dev` to register the new menu item and forms |

### 9.35 Decided after M7 (15 Nov 2026)

| Item | Decision |
|---|---|
| Express in the server bundle | Kept out without a stub: `vite.config.ts` passes the server build `treeshake.moduleSideEffects` false for `@devvit/analytics/server/reddit/router.js` only, so the unused Express router and Express drop out. Server `index.cjs` 2.5 → 1.6 MB. If a later `@devvit/analytics` uses Express for real, the build would drop code it needs; the telemetry route tests run against the source, so check `devvit logs` receipts after upgrading |
| Interactions | `trophies_open` and `sound_toggle` dropped. `names_open`, `how_open` and `hide_toggle` kept |
| Late runs in calibration | Not counted. A pick counts toward `stats:{n}`, the timing sets and `calib` only if it arrives before `plateClosesAt` (09:00 UTC the day after the plate's date), the same line the board uses. A run started on time and finished late keeps the picks made in time. Reset takes back only the picks that counted (by each pick's stored arrival time) |

### 9.36 Play-test feedback from other players (15 Nov 2026)

You gave the game to a few people other than yourself. What they said, what the code says about why, and what to change. Items marked **your call** are not decided.

| Feedback | Why it happens (from the code) | Proposal |
|---|---|---|
| **Too easy.** Match rounds showed shades of blue for a grey goal; Chromatic Valley used more similar shades | `match.ts` puts distractors in **uniformly random OKLab directions**. For a near-neutral goal, any step in a or b adds a tint, so a grey's distractors read as "bluish", "pinkish" and "greenish": a change of colour name, which is far easier than the ΔE says. Chromatic Valley's `generateSimilarColor` shifted HSL hue ±variance, saturation ±variance/4 and lightness ±0.4·variance, so a grey stayed grey (hue does nothing at low saturation) and a blue stayed a blue. Second cause: the dials are solved against the simulated player (`OBSERVER.colourRms` 0.025), which real players beat. Third: the weekday shift for match rounds was dropped in M2 (§9.2, "Day-of-week shift"), so match rounds are as easy on Saturday as on Monday | **Same-family distractors.** Draw distractor directions from a cone around the goal's own lightness and chroma axes instead of all of OKLab: hue offsets bounded (wide on easy tiers, near zero on hardest), and for goals under C 0.03 all distractors share the goal's tint direction or move in lightness only. **Weekday ramp on match targets:** Monday as now, then a few points lower each day to Sunday (the §9.2 note already suggested "+3 Monday, −3 Sunday"; feedback says go further). **Observer refit** once the calibration report has a few days of real answers. Bump `GENERATOR_VERSION`. Changes plates, so see "Stored plates" below |
| **Too short.** Everyone finished in about 30 s; your target is over 1 minute (the plan said 2 to 3 minutes, §2.1) | 12 rounds × ~2.5 s. The quick bonus pays its full 50 at **3 s or less** (`SCORING.quickFullMs`), so the score tells people to rush. Easy rounds are also answered at a glance | In order, measuring after each: (1) harder rounds (above) slow people down by themselves; (2) quick bonus full at 5 s or less, zero at 15 s, so careful play isn't punished; (3) a short feedback beat after each pick (see animations), which is time players enjoy rather than wait through; (4) only if still under a minute, more rounds (15 or 16). That last one changes the score maximum, the pips, the journey progress and every slot table, so it is **your call** and not for an unattended session |
| **Animations.** Players liked this UI but found Chromatic Valley's motion nicer | Chromatic Valley uses Reanimated across `ColorButton`, `Feedback`, `TargetColor`, `StreakCelebration`, `BackgroundShapes`, `HarmonyPalette` and haptics. Culori ported the logic and the Lantern look, not that motion | Inventory Chromatic Valley's animations (what moves, how long, which easing), rank them by how much they add to a 512 px inline view, and port the top ones in CSS (press, correct/miss feedback, target reveal, streak/multiplier pulse), each with a reduced-motion path. Layout rules (§5) still apply |
| **Free rounds** (later): extra unscored rounds would make community colour names appear faster | Today only one colour a day can be named (the plate's colour of the day) | **Your call on what "free rounds" means.** Proposal: after the daily run, an optional "Keep playing" stream of unscored match rounds whose goals are colours **with no crowned name yet**; each round can end with "Name this colour". More colours seen per player, more names suggested per day. Builds on Practice (M8) and the name pool (M6, M9). Not before M8 |
| **Sounds** not important | | Sound synth moves out of M12 into "later, if needed". The menu toggle stays as is |

**Stored plates.** Plates through 13 Dec are already generated and stored in Redis (M3's queue), in r/Culori too. A generator change only reaches them if they are regenerated. Nobody has played r/Culori yet (Plate № 1 is Mon 23 Nov), so regenerating the unposted queue there is safe, but **it is your call and your action**: a new moderator menu item "Regenerate unposted plates" (refuses any plate that already has a post), which you run on r/Culori_dev first and then on r/Culori before 23 Nov.

**Order.** A new milestone **M7b, "Harder and longer"**, before M8: same-family distractors, the weekday match ramp, the quick-bonus window, the regenerate action, the feedback beat and the first animations. The more-rounds question and the observer refit wait for your call and for real data. `REMOTE_SESSION.md` is the brief for an unattended session to start it.

### 9.37 Dependencies (16 Nov 2026)

`npm audit` before: 14 (2 low, 10 moderate, 2 high), all in tooling. After: **0**, with three `overrides` in `package.json` and no direct dependency changed. Type-check, lint, 259 tests, build and `npx devvit --version` (`@devvit/cli/0.15.3`) all pass.

| Advisory | Path | Fix |
|---|---|---|
| `tmp` ≤ 0.2.5 (high) | `devvit` → `@devvit/cli` → `inquirer` → `external-editor` → `tmp@0.0.33` | Override `external-editor > tmp` to `^0.2.7` (same API: `tmpNameSync`). Dedupes with `@devvit/test`'s copy |
| `isomorphic-git` ≤ 1.38.5 (high) | `@devvit/cli` → `isomorphic-git@1.33.1` | Override to `^1.44.14`: a minor bump within 1.x, so allowed. The CLI only uses it for `devvit new`-style template cloning; `devvit --version` starts. Check `npm run dev` once on your machine |
| `minimatch` 7.0.0–11.0.0 (moderate) | `eslint@10.14.0` and `@typescript-eslint/typescript-estree@8.72.2` → `minimatch@10.2.6` | Override both to `^11.0.8`. A major for minimatch itself, but only its named `minimatch` export is used by those two, and lint passes. Alternative without an override: `eslint` 10.15.0 (minor) once `typescript-eslint` ships a release on minimatch 11 |
| `minimatch` 3.1.5 and 5.1.9 | `@devvit/protos` → `glob@7`, `@oclif/core` → `filelist` | Not flagged (outside the advisory range) |

**`devvit@1.0.0` is not Devvit 1.0.** `npm audit` offers it only because it is the highest version number on the registry: it was published on 15 Feb 2022, is 202 bytes unpacked, has no dependencies and no description. It is a name-reservation placeholder. `latest` is `0.15.3` (9 Nov 2026), `next` is `0.15.4-next-…`, and `@devvit/web@1.0.0` does not exist. The Devvit changelog (developers.reddit.com/docs/changelog.md) tops out at 0.15.3 and mentions no 1.0. **Never run `npm audit fix --force`**: it would install that placeholder and break the CLI.

The CI workflow now runs `npm audit --audit-level=high` with `continue-on-error: true`, so the count shows on every push without failing it.

### 9.38 M7b engine work (16 Nov 2026, remote session)

Built on `remote/16-nov`: same-family distractors (`MATCH_CONES`, `GREY_GOAL` in `config.ts`, `frameFor`/`inFamily` in `match.ts`), the weekday ramp (`MATCH_RAMP`, `rampedTarget`, `matchBand`), the 5 s / 15 s quick bonus (§2.6 updated), `GENERATOR_VERSION` 2, the "Regenerate unposted plates" menu item (`core/regenerate.ts`, form `regenerateConfirm`), and `npm run match:stats`. Numbers are in `REMOTE_REPORT.md`.

**Plan corrections.**

| Item | Result |
|---|---|
| Weekday ramp vs tier bands | **The bands, not the targets, set the difficulty floor.** Measured at each band's low end, the simulated player still gets easy 98%, medium 87%, hard 76% and hardest 62% (4 chips), so a lower target on an easy slot changed nothing: the solver was already pinned at ΔE 0.08. A ramped slot (target below its tier's Monday target) now keeps its tier's upper end but may go down to the hardest band's 0.03 (`matchBand`). The clamp is a target floor of 66%, roughly what ΔE 0.03 reaches. Monday plates are unchanged |
| "Predicted success" after same-family | **The simulated player is isotropic in OKLab**, so it finds a same-family distractor exactly as easy as an off-hue one at the same ΔE. The solver therefore picks almost the same ΔE as before, and the predictions don't show the new difficulty. Real players will find these rounds harder than predicted. The observer refit (§9.36, your call) is what will capture it |
| Played-plate check | Runs can't be listed, so `startRun` now writes `plate:started` (plate → first start). For runs from before that, a board entry or counted stats also count as "played" |
| Grey rule | Goals under C 0.03: distractors stay under C 0.05; true greys (C < 0.012) move in lightness only; tinted greys only along their own tint, within 30° of it |
| Version bump order | `GENERATOR_VERSION` 2 and the new golden SHA went in with the first engine change, because the golden test must stay green on every commit |

### 9.39 Decided 16 Nov (after the remote session)

| Item | Decision and what was built |
|---|---|
| Weekday ramp | −2 points a day, floor 66%, as built. Judge by playing on r/Culori_dev |
| Colour family through the week | "Mondays can be easy, then tighten gradually": `coneFor(tier, weekday)` narrows the hue weight and limit by 8% a day, so Sunday allows about half of Monday's hue drift |
| Round times | Both a server floor and client timing. A reported time may be at most `FLOOR_ALLOWANCE_MS` (3 s) under the wall-clock gap between picks, plus 20 s after a miss that showed a tip. Picks carry the client's `sentAt`, trusted when at most 15 s old on arrival, so picks flushed after a short drop-out keep their timing. **Trade-off:** a round left in a background tab is no longer exempt: its time counts and it loses the bonus |
| Rehearsal plates | Used only on r/Culori_dev; no change to totals |
| Regenerate | A one-off after generator changes, not routine; the menu item exists |
| TypeScript 7 | Adopted for type-check (`@typescript/native`); `typescript` stays aliased to TS 6 for typescript-eslint, which refuses TS 7 (side-by-side setup from the TS 7.0 notes). Supersedes Dependabot #7 |
| `@devvit/test` | Pinned to 0.15.3 |
| Layout harness | `npm run harness` (fake server, real plate) with `npm run layout:check` and `npm run panel:check`. Use it for every UI change |
| Animations | Feedback beat built (items 1–2 of `ANIMATIONS.md`). Next: the multiplier pulse (item 3) and the staggered entrance (item 4) |

### 9.40 Play-test feedback, round 2 (16 Nov 2026)

| Feedback | Why (from the code) | Proposal (your call; detail in `HANDOFF.md` §1–2) |
|---|---|---|
| **Players don't read the colour names** | The name is a small corner tag on the goal *during* the round, when attention is on judging colour; nothing brings it back after | Move the name into the feedback beat (it rises with the points), name both colours in the miss reveal, list today's colours by name on the result card with "Name this colour" |
| **Players skip the tutorials** | Tips are text cards with "Got it" that interrupt at the moment the player wants to move on; How to play is optional | Captions on the reveal instead of cards (no button, no clock stop); full card only in How to play; the M8 prologue as a guided round. Add `tip_shown`/`tip_closed`/`name_seen` journeys to measure |
| **Animations could be richer** | Only the feedback beat is ported so far (§9.39) | Burst, multiplier pulse, staggered entrance, pulsing reveal, result confetti on 12/12 or boss, Android haptics; each with reduced motion and the layout check |

### 9.41 Names and captions (16 Nov 2026, HANDOFF §1)

Built: proposal A, the caption half of B, and the part of C that the journey map allows.

| Item | What was built |
|---|---|
| Name off the goal | `.goal-name` is gone from match rounds (replaces §9.16's tab). The goal is just the colour while the player judges it |
| Name on a right pick | A pill in the goal's centre, "Avocado / +100", while the feedback lasts. `TIMING.match.right` 700 → 1,100 ms so the name stays up about 650 ms. That adds about 0.4 s per right match round. The server's 3 s floor allowance still covers it |
| Names on a miss | The reveal's halves read "Target / Sage Tone 3" and "Yours / ≈ Tidal Pool". Yours gets the nearest named colour (ΔE ≤ 0.05) only when there is one and it differs from the goal's name |
| Captions, not cards | The first-miss tip card is gone from rounds (`useRound.firstMiss`, `CAPTIONS` in `ui/copy.ts`). Match: the caption ("Same hue, same shade") sits under the miss phrase, first miss only. Harmony: the stage label becomes the shape's rule ("Opposite: half a turn apart") on every miss. No button and no stop: a first-miss caption holds the reveal 1.2 s longer (`TIMING.captionHold`), within the server's 20 s tip allowance. The server's `tip:{kind}` claim is unchanged. `TipCard` is used only by How to play |
| Today's colours | The result card's windows are a button. It opens a list in the card's place: the twelve answers, named (match goals by their own name, harmony answers by ≈ nearest, or "Unnamed"), Right or Missed. The finale's row has "Name it" (the name sheet). Only the featured colour can be named today, so "Name this colour" per swatch would need free rounds (§9.36) |
| Measuring | New journeys: `tip_closed` (`how|s12`, the How to play card) and `colours_open`. **`tip_shown` and `name_seen` were not added**: they are views, and `JOURNEY_MAP.md` (sent for Devvit review) says events fire only on taps. The server already records each first-miss caption as `user:{id}.tip:{kind}` with its time. Read `names_open`, `name_submit` and `colours_open` rates against runs |
| Not built | The M8 prologue as a guided round (B, second half). It belongs to M8 |
| Tools | The harness server now claims first-miss tips like the real server, so `layout:check` reaches the captions. The check fails if a tip card shows during a run, opens and closes Today's colours, and measures SVG text as drawn (viewBox units × scale) |

### 9.42 Name Court (decided 17 Nov 2026)

**Problem.** Naming asks the most and pays the least. You face a blank field, post a comment, and wait until 09:00 UTC for one winner. Testers didn't name anything. Until the app is approved, those comments also post from the app account, so naming is the weakest part of the judges' demo.

**What the criteria and past winners say.** The four criteria are weighted equally: Delightful UX, Polish, Reddity and Daily Content ([rules §6](https://redditgameofday2026.devpost.com/rules)). "Reddity" is "community-minded… The best apps will bring a community together", plus "human-first, embracing community, meritocracy, creativity" from the overview. Being about Reddit itself earns nothing. The overview also says "Don't overwhelm players with multiple end screens", and lists collaborative storytelling and trivia as overdone. Three winners of the previous hackathon (Games with a Hook, 708 entries) show the pattern:

| Winner | Lesson |
|---|---|
| Sketchy Solutions (Best App with a Hook): silly drawn inventions, a top-voted board in the post | Creating is cheap because it ships a 10,000-sticker library. The top entries are shown in the post, "to quickly see and have a chuckle" |
| Reddictionary (Best Retention): suggestions in comments, upvotes pick the winner, winners become permanent searchable entries | This is our naming system. It won because the results pile up into a visible collection |
| Guess By (Honorable Mention): tricksters and sleuths | Creating is a role with its own leaderboard |

**Design.** It is one step on the result card, replacing "Name today's colour". No new end screen.

1. **Spin (short animation).** The hue wheel spins and lands on one of today's colours that has no crowned name yet: the featured colour, or a match goal or harmony answer from the run. That adds up to about 12 nameable colours a day instead of 1.
2. **Hand.** You get 5 word cards, half adjectives and half nouns, from a curated deck of about 150 each. Tap two to make the name ("Feral Pistachio", "Cursed Tuesday"). One redraw. The jokes come from the deck: internet-flavoured, cosy and absurd, nothing edgy, and no Reddit words (karma, upvote, Snoo). A **blank card** keeps the typed path, with today's validation, for people who want it.
3. **Post.** The name is posted as a comment, as you (app-account fallback as today, §9.33), so upvotes still count. Card names can't contain banned words, because we wrote the deck.
4. **Court (instant reward).** You judge three duels: one colour, two names, "Which fits?" After each tap: "68% agreed with you". Your own name enters other players' duels right away. On quiet days, crowned and palette names fill in as opponents, so a duel is always available. **Corrected 17 Nov (§9.43):** the duels are open to everyone who finished the run, whether or not they posted a name ("Skip to the duels" on the spin and the hand). Devvit's user-action rules say "Do not require or encourage posting, commenting, or subscribing as a condition of progress, access, or core functionality", so the Court can't be the reward for commenting.
5. **Crown.** At rollover each colour's winner is the best of duel win rate (minimum 5 duels) and comment score. The exact formula is to be decided with real data. Default: duel win rate, with comment score breaking ties. Moderators keep crown and disqualify.

**Where names show up.**
- **In play:** the next plates use crowned names ("Match this colour", and in the reveal from §9.41: "Feral Pistachio, named by u/x").
- **Colour Atlas** (new header menu item): every crowned colour with its name, its namer and the date. It grows daily, and it is the "this community made this" proof for a judge who visits once.
- **Start screen:** yesterday's line as now, plus "Your *Cursed Tuesday* won 9 of 12 duels" when you have one.
- **Namers board:** a fourth leaderboard tab (crowned names, then duel wins), plus a Namer flair tier (M10).

**Data (Redis).** `names:{plate}:{colourId}` (zset of names to entry ids), `name:{id}` (hash: text, cards, user, comment id, wins, duels), `duel:{user}:{plate}` (the 3 duels served, so a reload can't farm them), `atlas` (zset by date of crowned entries), `namers` (zset). **As built (§9.43):** `duel:{user}:{plate}` became `court:{n}:{userId}`, one hash for the spin, the redraw, the duels and the votes; added `crowned` (colour id → crown), `pair:{n}:{a}|{b}` (the agreement counters) and `names:{n}:{colourId}:norm`; the colour id is the hex. The deck lives in `shared/deck.ts` and is versioned like the generator. The duel percentage comes from the pair's counters. No realtime: the board refetches the way the leaderboard does (§2.6).

**Journeys (taps only, `JOURNEY_MAP.md`).** `name_spin`, `name_submit` (details `cards` / `typed`), `duel_vote`, `atlas_open`.

**Rules check before building.** Card names are assembled from app text, but they are still posted as comments by the user, which keeps them inside "submitted as the user". The duel is a vote inside the app, like the palette vote (M9), and is not a Reddit vote.

**Schedule (submission 8 Dec, judging 9–16 Dec).** Judges play during Square week (7–13 Dec) and the start of Fan week (14 Dec). **Arrow, Stair and Crossing are never seen during judging.** Proposal:

| Milestone | Change |
|---|---|
| **M8** (25–27 Nov) | Trim to Fan, S3/S4 rendering, prologue and week view. Arrow, Stair, Crossing, remixes and practice move after judging |
| **M8b Name Court** (new, 28–30 Nov) | Steps 1–5, Colour Atlas, Namers tab. Tests for duel serving, anti-farming, crowning, deck validation |
| M9 (palette vote) | Moves to 1–2 Dec. The crowned-name pool now grows by up to 12 a day |
| M10–M13 | Unchanged dates, M11 and M12 squeezed by a day each |

**Decided 17 Nov.** (1) Votes: duels plus comments, with crowning by duel win rate and comment score breaking ties. (2) Deck tone: cosy and absurd. (3) M8 trimmed as above, M8b added, M9 moved to 1–2 Dec.

### 9.43 Found in M8b, Name Court (17 Nov 2026)

Built, in four commits: the deck (`shared/deck.ts`, 150 adjectives and 150 nouns, `DECK_VERSION` 1; the full list is in that commit's message), the server (`core/court.ts`, `core/names.ts` rewritten), the client (`Court.tsx`, `Atlas.tsx`, the Namers tab, the start-screen record) and the journeys. The result card's second button is **Name a colour** (its dot is a tiny wheel of today's colours); it opens Name Court as a panel under the header, like the leaderboard, so there is no new end screen. The old name sheet (`NameSheet.tsx`, `GET/POST /api/names`, the cached "leading names") is gone. Today's colours no longer has "Name it". 300 tests (280 before: deck 10, court 10, telemetry 1 new; the name tests rewritten); `layout:check` covers the spin, the hand, two cards picked, each duel before and after the vote, the summary, the Atlas and the Namers tab at all five sizes, light and dark, with and without reduced motion. Inline `main.js` 96.7 → 98.7 KB gzipped (most of it the deck).

**How it works.**

| Step | Built |
|---|---|
| Spin | Lands once per player per plate on one of today's colours with no crown: the 12 answers, each hex once, minus the Atlas. Seeded by plate and player and stored on the first spin, so a reload can't re-spin. A ring of those colours turns three times in 1.2 s and stops under a pointer; reduced motion skips the turn |
| Hand | Five cards, two or three of each kind, from a seed of deck version, plate, player and draw. **Redraw once** deals five new cards, none repeated. Two cards make the name with the adjective first ("Feral Pistachio" whichever is tapped first); two of a kind keep the tap order. The server builds the name from the stored hand, so a client can't post words it wasn't dealt. The blank card, **Type a name**, is today's typed path in Reddit's form |
| Post | **Comment as u/you**, with "Posts as a comment by u/you on this post" above it, so the player sees whose name it posts under before anything is posted. The comment reads `My name for #A1B2C3 on Plate № 14: **Feral Pistachio**` (the hex says which colour, since it is no longer always the finale). Refusal and app-account fallback as §9.33 |
| Duels | Three per player per plate, served one at a time, each stored before it is shown, so a reload gets the same duel and a new one only comes after a vote. The least-judged name that isn't yours, on a colour you haven't judged yet, against the least-judged other name for that colour; failing that, the nearest palette or crowned name; with no names at all, two fill-ins. Never a pair you already judged. The first vote stands |
| Agreement | From the pair's counters, read **before** your vote is added: "68% agreed with you" counts only earlier judges. The first judge of a pair sees "First to judge this pair", never a made-up number |
| Crowning | At rollover, every named colour of the plate that just closed: names with at least 5 duels first, by win rate, comment score breaking ties; if none has 5, the most upvoted (earliest on ties), as before M8b. A colour crowned on an earlier plate is skipped. Moderator crown and disqualify work per colour; `onCommentDelete` deletes the entry's text and any crown |
| Atlas | Header menu, **Colour Atlas**: every crowned colour, newest plate first, with name, namer, date and hex (the newest 120) |
| Namers | Fourth leaderboard tab: crowns, then duel wins. "Hide me" applies. Its rows put crowns in `points` and duel wins in `plays` |
| Start screen | Under yesterday's line: "Your *Questionable Screensaver* won 9 of 12 duels", when your name on the previous plate has been judged at least once |

**Plan corrections.**

| Item | Result |
|---|---|
| Duels after posting (§9.42 step 4) | **Conflicted with Devvit's rules** ("Do not require or encourage posting, commenting, or subscribing as a condition of progress, access, or core functionality"). Decided 17 Nov: duels open to everyone who finished, with **Skip to the duels** on the spin and the hand. The deck itself is what the rules recommend: "limit the available forms of expression… predefined, safe dictionaries" |
| Keys (§9.42) | `duel:{user}:{plate}` → `court:{n}:{userId}`, one hash for spin, redraw, duels, votes and agreements. Added `crowned`, `pair:{n}:{a}|{b}` and per-colour duplicate checks. §3.4 updated |
| Deletion | Devvit's rules require deleting a deleted comment's content from Redis. Duels store only side ids and look the names up when shown, so a deleted name reads "Removed name" in a duel already served; `name:{id}` (the text) is deleted; pair counters keep ids only, which the rules allow as metadata |
| Crowns are per colour, not per plate | Pool colours repeat as match goals (`#7390A0` is on plates 1 and 2), so a crown is keyed by hex and takes that colour out of every later spin. `named` (per plate) stays read only for crowns from before M8b; the "Yesterday" line reads the featured colour's crown |
| "Minimum 5 duels" (§9.42 step 5) | The plan didn't say what happens when no name has 5. Built: fall back to comment score, so quiet colours still get crowned |
| Agreement at low traffic | With up to 12 colours a day and pairs chosen by fewest duels, pairs rarely repeat while traffic is low, so most votes will show "First to judge this pair" at first. True, but less rewarding than a percentage. If play-tests find it flat: serve each player the most-judged open pair instead of the least-judged name |
| Duplicate message | "Already suggested. Upvote it in the comments instead." → "Someone already gave this colour that name.", since duplicates are now per colour and votes happen in duels |
| Journeys | Added to `shared/journeys.ts` in the client commit (the code needs the names to compile); `JOURNEY_MAP.md` and a telemetry test in the journeys commit |

**Not built / known gaps.**

| Item | Note |
|---|---|
| Crowned names as match targets | M9's `poolVersion`, as planned. No plate was regenerated |
| A moderator removal without a delete trigger | A removed comment stays in duels until a moderator disqualifies it (the tally reads `removed` and skips it). Whether removal fires `onCommentDelete` is still the open §9.28 question |
| Reset my run | Clears the court, but votes already cast stay counted on the names they judged |
| Atlas paging | The newest 120 only |
| Namer flair tier | M10 |

**Play-test on Reddit.**

| Item | What to check |
|---|---|
| The spin and the hand | On the phone, inline: the turn feels short, the cards read at a glance, the name above them updates as you tap |
| Comment as u/you | Reddit's consent prompt appears on the first post; the comment is yours (or credited, before approval) and names the hex |
| Duels with two accounts | Your name appears in the other account's duels right away; the second judge of a pair sees a percentage |
| Rollover | After 09:00 UTC the colours you named appear in the Atlas, and the start screen shows "Your … won N of M duels" |

### 9.44 Play-test feedback on Name Court (17 Nov 2026)

| Feedback | Decision and what was built |
|---|---|
| The spin's wheel should look like the ring in a round's reveal | The spin is now the game's own hue ring: the painted band (`RingBand`, L 0.74, C 0.12), today's unnamed colours as glowing dots at their own hues, and a marker that runs about two turns round the band and stops on the chosen dot; the centre then fills with that colour like the pick disc. Reduced motion: the marker jumps |
| On desktop the wheel was a little oval | The old wheel was a CSS box sized by `height: 100%` plus `aspect-ratio`, which some engines stretch. The new one is an SVG with a square viewBox, sized with container units to the smaller side of its box, so it is a circle in every frame |
| "Why so complicated" (naming started from a friend saying this) | **Duels dropped.** Naming is spin, two cards, Comment as u/you: four taps. Crowning goes back to comment upvotes (most upvoted per colour, earliest on ties). Gone: `pair:*` keys, the duel fields on `name:{id}`, `/api/court/vote`, the `duel_vote` journey, "N% agreed with you", "Your X won N of M duels". The spin, cards, per-colour crowns, Atlas and Namers tab stay. Namers ranks by crowns, then names posted. §9.42's step 4 and step 5's formula are superseded |
| Naming isn't incentivised: a player doesn't know they'll be rewarded | The result card button says the prize: a gold crown and **Name a colour, win a crown** ("Name it, win a crown" on posts 340 px wide and under). After posting: "The most upvoted name for this colour is crowned at 09:00 UTC and goes in the Colour Atlas with your name". Next day, if crowned, the start screen says "Your *X* was crowned" |
| At least 15 rounds | **16 rounds: +2 match, +2 harmony**, a 4×4 grid. See §9.45 |

### 9.45 Sixteen rounds, and rerolling a plate (17 Nov 2026)

**Sixteen rounds** (decided 17 Nov: "at least 15"; picked 16, +2 match, +2 harmony). `GENERATOR_VERSION` 3, `ROUND_COUNT` 16, the finale is slot 16.

| Slot | Round | Target (Monday) |
|---|---|---|
| 1–2 | Match, easy | 95% |
| 3–4 | Match, medium | 88% |
| 5 | Week shape, S0 | 92% |
| 6 | Week shape, a step below the day | 85% |
| 7 | **Match, medium (new)** | 85% |
| 8 | Match, hard | 77.5% |
| 9 | **Week shape, a step below the day (new)** | 82% |
| 10 | Match, hard | 77.5% |
| 11 | Review (bridge or triangle, S1), or match hard in week 1 | 80% |
| 12 | **Match, hard (new)** | 75% |
| 13 | Match, hardest | 67.5% |
| 14 | Week shape at the day's level (was round 11) | finale + 10 |
| 15 | **Week shape at the day's level (new)** | finale + 10 |
| 16 | Finale (boss on Sunday), counts double, the featured colour | 85% Mon → 55% Sun |

| Item | Result |
|---|---|
| Score | Maximum 4,275 (16 fast and right; was 3,075) |
| Expected windows lit | About 13 of 16 by the simulated player across 60 plates (was about 10 of 12) |
| Result card and share | A 4 × 4 grid. The share sheet's grid is four rows of four |
| Result lines | Bands are relative now (all, one off, two off, two thirds, five twelfths), and no line names a number, so they read right on 12 and 16 |
| Plates made before v3 | Keep 12 rounds. Play, scoring, the finale, trophies, stats and journeys read `plate.rounds.length`, and the finale is always the last round, so rehearsal posts on r/Culori_dev still work |
| **Your action** | Run **Regenerate unposted plates** on r/Culori_dev, then on r/Culori before Plate № 1 (by Sat 21 Nov), so the queue is 16-round plates. Restart `npm run dev` first: the menu has a new item (below) |
| Run length | About 16 × 3 s plus feedback: roughly a minute, your target |
| Not changed | The observer refit, the quick-bonus window and the weekday ramp are as §9.38–§9.39 |

**Reroll a plate's colours** (asked 17 Nov). A new subreddit menu item for moderators, with a form `rerollPlate`: plate number (defaults to the live one) and a confirm box. It rebuilds that plate from the next seed attempts with the current generator and keeps the first that validates: same date, shape and slot table, new colours. It works on a posted plate (reopen the post to see it). It refuses a plate anyone has played, because stored picks would point at other colours; on r/Culori_dev use "Reset my run" first. Registered in `devvit.json`.

**Fixed the same day:** the played check read `plate:started`, which records the first start ever and is never cleared, plus stats fields that a reset sets to zero rather than deletes. So a plate whose only run was reset (rehearsal −5 on r/Culori_dev) was refused for ever. Now `startRun` adds the player to `plate:runs:{n}` and "Reset my run" removes them; a plate counts as played only with a player there, a board entry, or a stats count above zero. This also fixes "Regenerate unposted plates", which used the same check.

### 9.46 Naming: a text box, only colours you got right, challenges (17 Nov 2026)

Feedback: the cards don't help ("just a text box would be even simpler"); name only colours the player matched, whether or not they are named already; a colour already named has to be won by beating the old comment's upvotes.

| Item | Built |
|---|---|
| Entry | **Name a colour, win a crown** opens Today's colours (the windows open it too). A line on top: "Name a colour you got right. The best name wins a crown." |
| Rows | Every round's answer, in order: the crowned name with a gold crown and "u/x · 12 upvotes" when it has one, else the pool name, ≈ nearest, or Unnamed. Each colour you got right has **Name**; the rest say Missed (or Right once you have named one) |
| Name | Reddit's own form, one text box, today's validation, accept "Comment as u/you". Its description says where it posts and, on a crowned colour, the crown's name, namer and upvotes to beat. One name per player per plate |
| Server | `GET /api/court` lists the plate's colours with `lit` (from the stored run) and each crown with its comment's upvotes now. `POST /api/court/name {hex, name}` refuses a colour you missed ("Name a colour you got right today.") |
| Crowning | At rollover, per named colour: the most upvoted name (earliest on ties) is crowned if the colour has no crown, or if it has **more** upvotes than the crown's comment has then. A tie keeps the old crown. A crown whose comment is gone (deleted or removed) yields to any challenger. A taken crown moves in the Atlas to the new plate and its Namers points move with it |
| Gone | The spin and its ring, the word cards and `shared/deck.ts` (the 300-word list stays in commit 9b8742a's message), `court:{n}:{userId}`, `/api/court/spin` and `/redraw`, the `name_spin` journey. `name_submit` details are now `new` / `challenge` |
| Kept | Per-colour crowns, the Colour Atlas, the Namers tab (crowns, then names posted), "Your X was crowned" on the next start screen |
| Layout | `layout:check` opens the naming list at every size and checks for a Name button and a crowned row; Reddit's form can't open in the harness |

### 9.47 Naming: the spin again, and no Today's colours (17 Nov 2026)

Feedback: the colour to name should still be random, as with the spin; drop the Today's colours screen; keep missed colours off the wheel. And the result card's windows no longer made a square with sixteen rounds.

| Item | Built |
|---|---|
| Entry | **Name a colour, win a crown** opens a naming panel in the card's place: header "Name a colour", the hue ring, **Name #HEX** |
| Spin | Only the colours you got right sit on the ring, at their hues. The marker runs two turns and stops on one (1.4 s; reduced motion: it has landed from the first frame), and the centre fills with it. A crowned colour shows its crown under the wheel: the name, then "12 upvotes to beat · u/x" |
| Pick | Server side: `spinColour` takes the lit colours in round order and picks one with `createRng('spin:{n}:{userId}')`. Nothing is stored, since the lit set is fixed once the run is done, so a reload lands on the same colour. `GET /api/court` returns it as `colour`; `POST /api/court/name` refuses any other hex ("Name the colour your spin landed on.") |
| Name | Unchanged from §9.46: Reddit's form, one text box, challenge rule at 09:00 UTC. After posting, the panel shows your name, what happens next and **See your comment** |
| Sync | The panel asks for the court only once the server has the whole run (`serverRun.done`), since picks can still be in flight when the card shows |
| Gone | Today's colours (`Colours.tsx`, `colourRows.ts`) and the windows as a button: they are a picture again. `colours_open` stays in the allowlist for older views |
| Windows | Each window's aspect is rows/4 (`--rows` = ceil(rounds/4)): sixteen are square tiles in a 4×4 square, twelve stay 3:4 in a 4×3 square |
| Layout | `layout:check` checks the windows are square, the spin while turning and landed, the ring a circle, one dot per colour you got right, and the crown line |


### 9.48 A swatch in every name comment (17 Nov 2026)

Feedback: the comment says a hex code, which gives the thread nothing to look at before upvoting.

| Item | Built |
|---|---|
| Text | "My name for the round 7 colour (#9AA56A) on Plate № 12: **Dusty Plum**": the round lets players place it |
| Swatch | `server/core/swatch.ts` draws a 240×120 PNG of the colour (1-bit palette, stored deflate, no dependencies, about 4 KB), uploads it as a data URL with `media.upload` (the `media` permission; apps can only show Reddit-hosted media) and keeps its URL in `swatch:{RRGGBB}`, so each colour uploads once |
| Comment | Rich text: the line with the name in bold, then the image. If Reddit refuses it (images in comments can be off in a subreddit) or the upload failed, the text goes alone. The app-credit edit keeps the image |
| Check | On r/Culori and r/Culori_dev, turn on **Images** under Mod tools, Settings, Posts and comments, "Media in comments", or the comments stay text only |

### 9.49 The colour's current name, under the wheel and in the comment (17 Nov 2026)

Feedback: show what the colour is called now, so a namer (and the thread) can see what a new name is up against.

| Item | Built |
|---|---|
| Current name | Its crown if it has one; else a match round's own goal name; else the nearest pool name (`poolName` in `shared/court.ts`), marked ≈ |
| Panel | Once the spin lands, under the wheel: a crown shows its name with "12 upvotes to beat · u/x"; a named colour "Moss / Its name today. Yours can take its place."; a nearest name "≈ Moss / The nearest named colour. Give it its own." `GET /api/court` carries `pool` per colour |
| Comment | "My name for the round 7 colour (#9AA56A), now called Moss, on Plate № 12: **Dusty Plum**", or "crowned Old Brass", or "nearest name Moss"; then the swatch (§9.48) |
| Layout | The harness crowns the spin's colour on light runs and not on dark ones; the check needs the current-name line on both and the crown only on light |

### 9.50 Shorter naming text (17 Nov 2026)

Feedback: §9.49 is too wordy; it should be straightforward.

| Where | Now |
|---|---|
| Comment | Two lines and the swatch: **Dusty Plum**, then "Round 7 · #9AA56A · now Moss" ("· crown: Old Brass", "· ≈ Moss"). The plate is the post it sits on, so it is no longer said. Rich text gets one paragraph per line |
| Under the wheel | "Now: Moss" (≈ for a nearest name); a crown: "Now: 👑 Old Brass" and "12 upvotes to beat" |
| Lede | "Your colour. Best name wins a crown." (while spinning: "Spinning your colours…") |
| Form | "Posts as your comment. Most upvotes by 09:00 UTC wins the crown." On a crowned colour: "Beat Old Brass's 12 upvotes by 09:00 UTC to take the crown." After posting: "Posted. Most upvotes by 09:00 UTC wins the crown." |


### 9.51 The board on the result card, and Hide me across tabs (17 Nov 2026)

Feedback: with the leaderboard open, "Name a colour" is gone; and on a two-player board, hiding yourself then moving through the tabs acts oddly.

| Where | Now |
|---|---|
| Result card | The board takes the card's place at every size, not only from 600 px (§9.15 kept for wide); the tray stays, so "Name a colour, win a crown" is always in view. Tapping it closes the board and opens naming. Before a run is done, the board is still the full panel |
| Hide me | One setting for every tab: once toggled, the button reads the answer the server gave, not whichever tab's copy is showing. The other tabs' copies are dropped, so switching to a tab you already saw no longer flashes you back onto it |
| Loading a tab | The foot stays blank while it loads instead of "Log in to appear on the boards" for a logged-in player |
| Layout | The harness serves a two-player board with you first and a working Hide me; the check needs Name a colour in view with the board open, Hide me to hold across Week and back, and Name to swap the board for naming |
| Avatars | The result card's 22 px avatar dots no longer carry a hidden initial (it was sized to 0); the board's own avatars keep theirs |
| Screenshots | The layout check saves to `$TMPDIR/culori-layout/`, not `dist/layout/`: `devvit playtest` watches all of `dist/` and the root, so each screenshot started a new playtest upload. A run that crashes is reported by name with a screenshot, and the rest still run |

### 9.52 Fan built: 45° steps and the square's relief (18 Nov 2026)

M8 started with the Fan, which the queue needed by the 1 Dec rollover.

| Item | Decision |
|---|---|
| Problem with 30° | The chip run may not cross into the fan, so it has only 30° − δ/2 of room on the fan's side. At δ ≥ 24° every chip sits outside the fan and the answer is always the chip nearest it: a free answer for anyone who notices. At δ ≤ 20° it can sit elsewhere, but the simulated player then tops out at 73% on S0 (target 92%) and 43% on S4 (target 55%), and no Fan plate passed validation |
| Decided (you, 18 Nov) | **Corners 45° apart, chips 20°–30° apart, and the square's scaffold relief** (`SCAFFOLD_RELIEF`: Thu–Fri S1, Sat–Sun S2, the Sunday boss S3). Up to 30° the answer is the nearest chip or the next one (half each in the tests); above it, only the nearest, so 30° is the cap |
| Shape | `FAN` in `rounds/fan.ts`: offsets 0, 45, 90; only an end hidden (`hideable`, one rng draw as before, so other shapes' plates are unchanged); `gap` 20–30 (`gapFor`, used by the generator and the validator); `path`, drawn as an open line end to end (`pathOrder`, `placedOutline`), and at S3 only the edge between the known corners |
| Week | All seven days of 14–20 Dec generate and validate (attempts 0–4). Designed success per slot within 2–7 points of target (Tuesday's S1 rounds the widest: 83% against 90%) |
| Copy | Caption "A fan: an eighth of a turn apart". Trophy glyph at ±45° |
| Queue | Now runs through 20 Dec; the 8 Dec rollover is the first to report `2026-12-21: no generator for arrow`. Arrow, Stair and Crossing come after judging (§9.42), so before 21 Dec either Arrow is built or the calendar repeats a built shape |
| Tests | `fan.test.ts`: geometry, both completions, positions by δ, only ends hidden, δ range, exactly one chip completes and never the other end, no chip inside the fan, the answer nearest the fan 30–70% of the time. Outline tests for the path. The queue and calendar tests now stop at Arrow |


### 9.53 S4 drawn: the Sunday boss as a swatch row (18 Nov 2026)

Until now S4 drew as S3. The first S4 round is the boss on Sun 29 Nov (Bridge week), so it had to land before then.

| Item | Now |
|---|---|
| Before the pick | No wheel. The shape's glyph (44 px) over its known colours as square swatches in a row, the missing one last as a dashed empty slot. The stage label stays ("Pick the opposite colour" and so on) |
| Row order | `rowOrder` in `wheel.ts`: polygons read round the ring from just after the socket, so the empty slot is where the next corner would be; the fan reads towards the end being continued. Nothing about the answer's hue is in the order |
| The pick | The chip flies into the empty slot, the row gives way, and the wheel fades in (`TIMING.assemble`, 420 ms; 150 ms with reduced motion) with its corners and the open shape. Then the usual reveal: the pick lands on the ring, the band lights, and a miss goes lopsided and trues up |
| Layout | The check asserts the swatch row and the hidden wheel on any S4 round (the default date is a Sunday) and screenshots it |
| Square and Fan weeks | Their boss stays S3 (`SCAFFOLD_RELIEF`), so the first S4 boss after 29 Nov is Triangle's on 6 Dec |

### 9.54 Week view built (18 Nov 2026)

| Item | Now |
|---|---|
| What it is | **This week** in the header menu: the seven finales of the post's week, Monday to Sunday, one row each: the day, what the scaffold shows ("Lit ring", "Fogged ring", "Dots only", "Open shape", "Swatches"), the chip count and the target ("85% get it"). The ramp reads straight down the list. Tap a day to try its finale, unscored; the row comes back with ✓ or ✗ |
| Scope | Each day's **finale**, not the whole 16-round plate: the finale is where the ramp lives, and one round is a quick try for a judge |
| No spoilers | A day's real finale shows once that day has closed, or once you've finished its run. Every other day (today before you play, and all later days) shows a **demo finale**: same shape, scaffold, chip count and target, from its own seed (`demo:v{GENERATOR_VERSION}:{monday}:{weekday}:{attempt}`), never stored as a plate and never scored. `demoFinale` in `shared/engine/week.ts`; the server keeps each in Redis (`demo:{date}`, 21 days) |
| API | `GET /api/week` → `{ monday, shape, days: [{ date, weekday, today, real, round }] }`. Open to logged-out players, who see demos for today and later |
| Practice | `usePracticeActions`: the run's own round views with actions that score nothing, send nothing and keep no clock (no float of points, no first-miss caption; a miss still shows the shape's rule). The prologue will use the same |
| Telemetry | `week_open` (menu) and `week_try` with `d0`–`d6` |
| Tests | Server: closed days real and today a demo until played (for you only, not others or logged out); a demo matches the real finale's shape, scaffold, chips and target but not its colours; Sunday's demo is S4; demos are built once and kept. Layout: seven rows, Sunday tried (a swatch row on an S4 Sunday) and marked |

### 9.55 Prologue built (18 Nov 2026)

You kept the prologue on 13 Nov (§9.11), for a first-timer on a hard day only. Built as planned.

| Item | Now |
|---|---|
| Who | On a Friday, Saturday or Sunday plate (`prologueDay`), a player who has never started a run and never been shown it. `startRun` now writes `joined` on `user:{id}` (`hSetNX`; until now nothing did); `POST /api/prologue` writes `onboarded` as it starts. `GET /api/init` carries `prologue`. Logged out, the device remembers instead (`culori:prologue`) |
| What | Three unscored rounds before round 1: two chips, one plainly right (≈98% predicted); four chips, so a miss shows the reveal; the week's shape at S0 with three chips. Seeded `prologue:{date}:{attempt}`, so never a real round. "Warm-up 1 of 3" in its own header, with **Skip**. Then the run starts, its clock from there |
| How | `prologueRounds` in `shared/engine/prologue.ts`, played with `usePracticeActions` (§9.54) in the run's own round views |
| Telemetry | `prologue` with `start`, `skip` or `done` |
| Tests | Server: Friday to Sunday only, never after a run start or once shown. Shared: the three rounds' kinds, chip counts and scaffold on four dates, the first all but certain, every round valid, no answer shared with the plate. Layout: the reduced-motion runs start as first-timers and play the three warm-up rounds before the run |


### 9.56 "Post a test week" (18 Nov 2026)

Feedback: today's run shows none of M8 (it's a Wednesday, Bridge, at S1), so there's no way to play the other days. Asked for: a mod action that posts seven games, one per weekday.

| Item | Now |
|---|---|
| Menu | **Post a test week** (subreddit, moderators). A form picks the week, from the live week on while every day has a generator (today: 16–22 Nov rehearsal, then Bridge, Triangle, Square and Fan, through 20 Dec), and a confirm box. Refused in r/Culori |
| Posts | Seven, one per day, posted Sunday first so Monday sits on top of New. Titled "Plate № 4 · Thu 26 Nov · test". Each plays that day's real plate (stored now if not yet queued) |
| Not the day's post | Test posts are mapped post → plate only: not pinned, not recorded as the plate's post, `currentPlate` untouched. The daily rollover still posts as usual, and an earlier real post keeps working |
| Caveat | A run on a test post is a real run on that plate in r/Culori_dev: it counts on that day's boards, as on time, and in streaks. "Reset my run on this plate" undoes it, and also clears `joined` and `onboarded`, so the prologue shows again on a Friday to Sunday post |
| Tests | Weeks offered on 18 Nov; seven posts with titles in order, each mapped to its plate, none recorded as the day's post, `currentPlate` unset, and the day's rollover still creates its post |

### 9.57 M9 server side: pool, week configs, dry-run, vote, lock, watchdog (18 Nov 2026)

Built the server half of M9. The vote post itself (entrypoint, UI, the menu item, `vote` telemetry) waits for your decisions on the design (`M9_DECISIONS.md`). Until then a vote opens in Redis only and nothing is posted.

| Item | Now |
|---|---|
| Plan was wrong: "crowned names are only ever appended" | Since M8b a crown can be taken by a better name or removed, so a count of `crowned` can't name a plate's pool. **Fix:** an append-only pool, `pool:order` (index → hex), `pool:byHex`, `pool:len`. A colour enters once and never leaves. A plate's `poolVersion` is a prefix length of it |
| Plan gap: names frozen in plates | A plate stored `goalName` as text, so a name a moderator removed would stay in every stored plate. **Fix:** a goal from the pool stores `goalPool` (its index) and `goalName: null`. `/api/init` fills in the colour's current crowned name (`withPoolNames`), or none once uncrowned. Static-pool goals keep their stored names |
| Determinism | `buildPlate` takes `pool` (hexes in pool order). Pool 0 is the static pool draw for draw, and `poolVersion` and `goalPool` are left out of the JSON when absent. The golden hash and every stored plate are unchanged, and **no `GENERATOR_VERSION` bump** was needed |
| Palettes | `Palette` gains `name`, `region` (an OKLCH hue arc) and `paper` (hue and chroma, C ≤ 0.015). Library: Dawn, Noon, Tide, Moss, Ember, Dusk (`PALETTE_ORDER`). Values are provisional until you've played them. Once offered, a palette's values never change: a new look gets a new id |
| Region lean | With a region, 40% of match-goal draws (`REGION_SHARE`) come from the region's unused colours instead of the least-used hue zones. The variety check still applies. Measured: 18–34 of 63 match goals in the region per week. Dawn has no region and makes no extra rng draw |
| Plan was wrong: ring L/C as a free dial | The most chroma a ring can have at every hue is 0.126, at L 0.74. Below about C 0.12 Fan week fails. Dry-runs: Noon, Tide and Moss build 30 Nov, 7 Dec and 14 Dec; **Ember fails Fan week and Dusk fails Square and Fan**, so the dry-run doesn't offer them those weeks |
| Plan was wrong: generation time | §9.14 said about 85 ms a plate. Now 0.14–2 s a plate and 2–5 s a good week on a laptop. A failing day runs 50 attempts, about 17 s. **Fix:** `generateFrom` is resumable per attempt. The dry-run and the lock stop at a 15 s budget (8 s after the daily rollover), save a cursor and schedule the one-off `palette-work` task. The watchdog picks up a broken chain |
| Week config | `week:{monday}`: `palette`, `poolVersion`, `source` (`vote`, `kept`, `test`), the lock's `cursor`, `kept` (posted or played days left alone) and `fallback` (days built in Dawn). Every path that builds a plate reads it: the rollover, test weeks, the week view's demos (`demo:{date}:{palette}`; Dawn keeps the old key), regenerate and reroll. A week with no config gets the last locked palette and pool 0, which is exactly what the old queue built |
| Queue switch | **`QUEUE_DAYS` retired.** `topUpQueue` builds from the live plate through its Sunday. Next week's plates come from the lock. A day the week's palette can't build gets Dawn (`buildForDate`), so a failed vote never costs a plate |
| Plan gap: pre-queued plates | The 14-day queue had already built next week when the first lock runs. The lock **replaces** a day's plate that has no day's post and no runs, if its palette, pool or generator differ, and keeps the rest (`kept`). On r/Culori this means the Sun 22 Nov lock rebuilds 23–29 Nov in Dawn with the current pool, if M9 is deployed by then |
| State machine | `paletteWork(now)`. **Wednesday** (09:00 rollover): set up the vote (`vote:{monday}`, pool snapshot, three candidates from the rotation, never the live week's palette, turned one step a week), and dry-run each for all seven days. A failure is replaced by the next palette in rotation. **Thursday 09:00 on:** open it. **Sunday 20:00 to Monday 09:00:** lock it. A lock still going at Monday's rollover is finished by the next run |
| Vote rules (defaults, easy to change) | One vote each, movable until the lock (`hIncrBy` −1/+1 under a 5 s per-player lock, not `hSetNX` as §3.4 said). The tally shows once you've voted, and to everyone after the lock. Logged out you can read it but not vote. Most votes wins, ties go to the candidate listed first, and no votes keeps the live week's palette (`kept`) |
| Jobs | `weekly-lock` (`0 20 * * 0`), `watchdog` (`15 * * * *`: posts a missing day's plate from Plate № 1 on, then any palette work due), and the one-off `palette-work`. Three recurring jobs out of 10 |
| API | `GET /api/vote[?monday=]` (open to logged-out players) and `POST /api/vote {candidate}` → `VoteResponse` with the candidates' strips and paper tones (`shared/vote.ts`) |
| Moderators (r/Culori_dev only) | **Open palette vote now** (set up, dry-run and open next week's vote) and **Lock palette vote now** (lock it and build the week). "Post a test week" gains a **Palette** field: another palette writes a `test` config and rebuilds the week's unplayed plates in it before posting (today's plate keeps its own). The lock overwrites a `test` config |
| Calibration step | Not built: your call (decision 6) |
| Tests | 349 (was 317). Engine: palettes in gamut, the strip, wrapping arcs, the region lean, pool goals by index and reproducing, no fields when there is no pool, resumable generation equal to `generatePlate`. Server: the pool only grows, live names, week inputs and fallback, phases, rotation, the dry-run and its failures, voting, the winner, the lock (replace, keep, idempotent, no votes, Dawn fallback), the budget and the chain, the watchdog, both moderator actions and their refusal in r/Culori, test-week palettes, regenerate and reroll keeping the palette, the vote API |
| Not yet | The vote post (entrypoint, design, posting on Thursday, the header menu item), `vote` telemetry and `JOURNEY_MAP.md`, pinning, harness stubs for the vote. No UI changed, so no layout check this round |

### 9.58 Shapes are mixed: a shape of the day (decided 18 Nov 2026)

You decided plates shouldn't teach one shape a week. Of the three options (shape of the day, fully mixed, gradual unlock) you picked **a shape of the day**, landing **before launch**.

| Item | Decision / Now |
|---|---|
| Shape of the day | `dayShape(date)`: `SHAPE_ROTATION` (Bridge, Triangle, Square, Fan) in turn from the epoch, so Plate № 1 is a Bridge. Seven days over four shapes means every weekday meets every shape within four weeks. Launch week: Mon Bridge, Tue Triangle, Wed Square, Thu Fan, Fri Bridge, Sat Triangle, Sun Square |
| The 16 rounds | Slot 5 teaches the day's shape at S0; slots 14, 15 and the finale are the day's shape at the day's level. **Slots 6, 9 and 11 mix in the other three shapes, once each**, in an order drawn from the seed (`plate.mix`). Slot 11 is now always a harmony round (the old week-1 match round is gone): nine match rounds and seven harmony rounds every day |
| Difficulty | The Monday-to-Sunday ramp is unchanged (chips, scaffold, targets). A mixed Square or Fan round gets the same one-level relief as its own days (`slotScaffold`). The Sunday boss is S4 except on Square and Fan Sundays (S3); the first S4 boss is Sun 6 Dec (Triangle) |
| Arrow gap gone | Every day draws on the built shapes, so the queue no longer stops at 21 Dec. Arrow, Stair and Crossing join `SHAPE_ROTATION` when built; that only moves plates generated afterwards. `SHAPE_CALENDAR`, `weekShapes`, `withBuiltShapes` and the `calendar` option are removed |
| Generator | **`GENERATOR_VERSION` 4.** New golden hash for Plate № 1. All 60 plates from the epoch and every day of 23 Nov – 20 Dec validate. Slowest: Tue 8 Dec at attempt 27 (about 10 s), which the resumable lock handles (§9.57) |
| **You must run** | **"Regenerate unposted plates" on r/Culori_dev now and on r/Culori by Sat 21 Nov**, after uploading. If M9 is deployed by Sun 22 Nov 20:00, the weekly lock also rebuilds 23–29 Nov at v4 (it replaces unplayed plates whose generator differs) |
| Elsewhere | The week view shows each day's shape (glyph and name per row); its caption is now "Each day's shape and finale, not scored". Test weeks are labelled by dates only. The prologue's third round uses the day's shape. The first-miss tip shows for each shape's first miss, so a run can now show up to five (match plus four shapes). The layout check's default date is now Sun 6 Dec, a Triangle Sunday, so the S4 boss is still checked |
| Plan text | §2.2–§2.4 ("one harmony per week") are superseded by this section |

### 9.59 Trophies dropped; the Sunday boss pays points and (M10) flair (decided 18 Nov 2026)

| Item | Decision / Now |
|---|---|
| Trophies | **Dropped**: the trophy shelf (menu item, panel, `/api/trophies`), the trophy line on the result card, `trophies.ts`. `trophies:{id}` is no longer read or written |
| The boss | Sunday stays the hardest day and keeps its S4 swatch-row finale (§9.53). **A right Sunday finale adds `SCORING.bossBonus` = 500 points** (unmultiplied, once; a perfect finale is 600), so a perfect Sunday scores 4,775. It counts on the day's, week's and all-time boards. The amount is a dial; say if you want it changed |
| Result card | On a Sunday: "Boss beaten +500" with the day's shape glyph in the finale's colour, or the empty glyph when missed |
| Flair | Each on-time boss win is recorded once per Sunday (`bosses:{id}`: date → `shape,hex`, and `user:{id}.bosses`) for M10, which now gives flair for bosses beaten as well as for streaks. "Reset my run" undoes it |
| Scoring | `scoreRun(picks, count, boss)` and `isBossDay(plate)` in `shared/engine/scoring.ts`, used by the server, the client's running score and the end-of-run journey score |

### 9.60 The Colour Atlas is the Swatch Book (decided 18 Nov 2026)

| Item | Now |
|---|---|
| Name | **Swatch Book**, like a painter's swatch book: every crowned colour with its name and namer. The menu item, the panel title, the naming confirmation ("Crowned. It is in the Swatch Book with your name.") and the journey map's description |
| Kept | The code identifiers (`Atlas.tsx`, `/api/atlas`, Redis `atlas`) and the journey action `atlas_open`, so no data or event names move |

### 9.61 The vote picks colour themes, Monday to Thursday (decided 18 Nov 2026)

You decided the vote should be about colours, not the ring: "a selection of colours", some weeks yellow, some 80s pop, with Random and Mix options, themed Monday to Thursday only ("keep Friday, Saturday and Sunday mixed, because they are as hard as they can be"), every match round on a themed day, everyone asked to vote whatever their score, and the vote post kept. This replaces the palettes of §9.57 (ring L and C, hue region, paper tone).

| Item | Decision / Now |
|---|---|
| A theme | A named list of colours in `src/shared/themes.ts` (edit freely; a theme's colours must not change once offered, a new list gets a new id). Eight to start: **Sunflower, 80s Pop, Sea Glass, Autumn, Berry, Pastel, Clay, Night**, 20–30 colours each, our own names |
| What it changes | On Monday to Thursday of a themed week, **every match round's target comes from the theme** (distractors stay in its colour family, as now). Harmony rounds are untouched: they need the whole wheel. Friday to Sunday use the full mixed pool. Plates store `theme` (absent when none), so plates with no theme are byte-identical: no generator bump |
| Checks | `themes.test.ts`: every colour in gamut, no two in a theme closer than ΔE 0.03, names unique and at most three words. The validator refuses a goal outside the plate's theme and a theme on Friday to Sunday. On a themed day the hue-variety rule counts the harmony answers only, needing 3 of 6 zones (`VARIETY.themedMinZones`) |
| Tuning done | 80s Pop and Pastel sat on the edge of the sRGB gamut and failed often (80s Pop on 6 of 16 days). Their colours were moved 0.025 of chroma inside the edge (Pastel also to L ≤ 0.88), then near-duplicates dropped. All eight themes now build every Monday to Thursday from 23 Nov to 17 Dec. Tue 8 Dec (a hard Fan day) needs 27–43 attempts of 50 in every theme; the lock falls back to no theme for a day that fails |
| The ballot | Three themes from a rotation (never the live week's themes, turned a step each week), each dry-run Monday to Thursday on Wednesday, then **Random** (one theme drawn at the lock, maybe one not on the ballot) and **Mix** (a different theme each of Monday to Thursday). Random and Mix are resolved from a seed of the week, so a re-run lock gets the same themes |
| Winner | Most votes; ties to the one listed first. No votes: no theme that week |
| Vote post | Kept, for people who don't play that day. Still not built: it waits for your look at a mock |
| Result card | From Thursday to Sunday, every finisher sees **Pick next week's colours** under the result, whatever their score; it opens the vote in place. Logged out: the login prompt. Not built yet: same mock |
| Dev tools | "Open colour vote now", "Lock colour vote now" (renamed). "Post a test week" has **Colours, Monday to Thursday**: the week's own, any theme, Random or Mix |
| Removed | The palette library, ring and paper variation, the region lean (`REGION_SHARE`, `onArc`), `lastLockedPalette` |
| Telemetry | Comes with the UI: `vote` (candidate kind) and `vote_open` (`card`, `menu`, `post`) |

### 9.62 The vote UI built (18 Nov 2026)

You approved the mock as it was, chose to give the vote pin slot 2 from Thursday to Sunday, and asked that Random and Mix skip last week's themes.

| Item | Decision / Now |
|---|---|
| Vote post | New entrypoint `vote` (`vote.html`, `vote.tsx`) in `devvit.json`. It loads only the vote, none of the game. The post's `postData` is `{ vote: monday }`, and `/api/vote` reads it (`voteWeekOf`), so an old vote post keeps showing its own result |
| When it is posted | When the vote is open and has no post, from `paletteWork`: Thursday's 09:00 rollover, or "Open colour vote now" in r/Culori_dev. A failed submit leaves `postId` null, so the hourly watchdog tries again. `VoteRecord` gains `postId` (already there), `permalink` and `pinned` |
| Title | "Next week's colours · 30 Nov – 6 Dec" (`votePostTitle`): never "Daily…", no em dash |
| Pinning | The vote is pinned in **slot 2** from Thursday to Sunday. Whatever was in slot 2 (any pinned post other than the live plate's) is remembered as the explainer (`cfg.explainerPost`). Monday's rollover unpins the vote and pins the explainer back in slot 2 (`releaseVotePin`, idempotent). Every pin call soft-fails. Reddit goes through a small `PostPort` (`votePost.ts`), so the tests can stand in for submit and pin |
| Header menu | **Next week's colours** from Thursday's opening until Monday's rollover. It goes to the vote post (`navigateTo`); if the post isn't up, it opens the same vote as a panel |
| Result card | From Thursday to Sunday the "Next plate in" line is replaced by **Pick next week's colours ›** (after the lock, **See next week's colours ›**), with four theme dots, for every finisher. It opens the vote in the card's place, like naming. Logged out, it opens the login prompt. The countdown moves into the Leaderboard row as "next in 6h" (or "42m" in the last hour) |
| `/api/init` | Gains `vote` (`VoteLink`: week, open or locked, permalink, your vote), from Thursday's opening to Monday's rollover, otherwise null. One Redis read, and only in that window |
| `VoteResponse` | Gains `total` (votes so far: "128 votes so far" before you vote, while shares stay hidden). `days` is now each day's theme name **with six of its colours**, for the locked view |
| Layout | Rows fold to one line (name, strip, share) when the space is short: a container query at 400 px high, which is the result card's half on a phone. The vote post keeps the two-line rows of the mock. All text is 14 px or more (the mock's 12–13 px blurbs were raised) |
| Random and Mix | Skip last week's themes (`resolveThemes(choice, monday, recent)`), unless that leaves fewer than four. The lock uses the vote's `recent`; test weeks use the previous week's config. Mix's preview strip now shows all eight themes (it left out Night) |
| Telemetry | `vote` (`theme` / `random` / `mix`), sent once the server has counted it. `vote_open` (`card` / `menu`). **No `post` detail:** opening the vote post is a view, not a tap, and journeys never fire on a view. `JOURNEY_MAP.md` updated |
| Not in the mock | The vote post's header shows the wordmark only: no expand or menu icons, since there is nothing behind them. The menu panel fallback, the "See next week's colours" wording after the lock, and "Nobody voted, so every day is mixed" are new |
| Week view | Sunday's "· today" is dropped at every size; the underline already marks the day |
| Harness | `/api/vote` and `GET /harness/vote?status=open|locked|none&mine=0` stub the vote. `/harness/reset?vote=` sets it (default open, so the result card shows the line). The layout check opens the vote from the card (open, voted), checks the menu item and the countdown in the Leaderboard row, then the vote post (open, voted, locked) at every size |
| Tests | `votePost.test.ts`: the title; Thursday posts once, records it and pins over the explainer; a refused submit is retried and a refused pin is soft; Monday gives slot 2 back, once; the vote link by phase with your vote; the locked days with swatches; Random and Mix skip recent; the lock resolves Mix away from the live week; `voteWeekOf` |
| You must check on Reddit | Whether `sticky(2)` takes slot 2 from the explainer on r/Culori_dev (the test harness can't pin), and that the vote post opens inline at "tall" |

### 9.63 Flair built (M10, 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Earned by | A Sunday boss beaten (`user.bosses`, §9.59) or a streak tier: 10, 30 or 100 days, read from `bestStreak`, so flair never steps down |
| Text | `30 days · 3 bosses`, `10 days`, `1 boss`. A count of bosses, not one glyph per boss as §2.6 drew it: with a shape of the day (§9.58) every Sunday can be a different shape, and Reddit's flair text is short. Say if you want the glyphs back |
| Colour | The background is the plate colour of the latest award (`flairBg`, set when a tier or a boss first appears; `flairTier` / `flairBosses` hold the awards last seen). Text is black or white, whichever has the better WCAG contrast on it |
| Asked once | `user.flair` is absent until the player answers. On the result card, **Wear it as flair** with the chip takes the "62% got the finale" line's place until then. It opens the offer in the card's place: a preview beside `u/name`, **Wear it** and **No thanks**. "No thanks" is stored (`off`) and never asked again |
| Menu | **Flair On / Off** in the header menu once anything is earned, to change it later |
| Updates | Each on-time finish calls `refreshFlair`: if the player wears flair and its text or colour changed, it is set again. Nothing is sent otherwise |
| Fails soft | Every Reddit call is caught. If Reddit refuses "Wear it" (flair off in the subreddit, or no permission), nothing is stored, the offer stays, and the toast says "Flair is turned off in r/…" |
| Reset my run | Takes the flair off Reddit and forgets the choice, so testers see the offer again (`forgetFlair`) |
| API | `GET /api/flair`, `POST /api/flair {on}` → `FlairResponse`; `/api/init` gains `flair` (one more user-hash read). Reddit goes through `FlairPort` (`flair.ts`), as the vote post does, so tests stand in for it |
| Telemetry | `flair` with `on` / `off`, sent once Reddit accepted it. Replaces the planned `flair_optin`. `JOURNEY_MAP.md` updated |
| Harness | `/harness/reset?flair=1` gives an earned, unasked flair; the layout check runs it on every dark run: the line, the offer, Wear it, then Flair On in the menu |
| Tests | `flair.test.ts`: tiers and text, text colour, nothing earned, the offer in the plate colour and Wear it, updates with the boss colour (and none when unchanged), Reddit refusing, No thanks, a reset |
| You must check on Reddit | That the app account may set user flair on r/Culori_dev and r/Culori (user flair enabled in the subreddit settings), and how the chip looks beside your name in the app and on new Reddit |

### 9.64 Found in M11 (28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Keyboard | Keys 1–4 (1–3 on Mondays) pick the chip in that tray position while the round takes picks; ignored while typing in a text box or with a modifier held. Tab and Enter work as on any button. Chips carry `aria-keyshortcuts`. The layout check plays round 2 with a key |
| Chip names | Every chip is "Colour 2 of 4". Deliberately not the colour's name: in a match round the goal's name is on screen, so a named chip would give the answer away |
| Contrast | The tokens all clear 4.5:1 (lowest: `--form-muted` on the light tray, 4.53). The layout check now measures every visible text against the solid background behind it, with opacity, at every size, theme and motion setting: clean. It skips disabled controls, text mid-animation and a selected tab on its sliding thumb |
| Reduced motion | Already covered: every animation has a `prefers-reduced-motion` path, and half the layout-check runs use it |
| Colour-vision simulation | `shared/color/cvd.ts`: Machado 2009, full severity, in linear sRGB. `npm run cvd:report [-- FROM TO]` lists match rounds whose closest distractor falls under the floor |
| **What it found** | Plates 23 Nov – 10 Jan (themes off): **136 of 441 match rounds (31%)** have a distractor under ΔE 0.025 from the answer for a protan or deutan player, **59 of 147 (40%)** in rounds 10 and later. With tritan too, 217 (49%). Worst: ΔE 0.002 (Thu 26 Nov finale, protan), where normal vision sees 0.035. So §3.3's colour-vision rule is not met today, and enforcing it changes how match distractors are drawn: **your call** |
| Hue marks | Not built: it waits on the call above. Since M7b, match distractors come from the answer's own hue family, so a hue-family glyph doesn't help there; it helps the harmony rounds |

### 9.65 Colour vision: measured, not enforced (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| The floor | **Not enforced.** Culori tests how finely you see colour; a distractor that differs mostly in red–green is a fair hard round for most players and can't be told apart by a red–green deficient one. Removing those distractors would change the game for everyone. The generator stays as it is. §3.3's colour-vision row no longer applies |
| The smallest fix, not taken | Skipping only distractors under ΔE 0.005 / 0.01 / 0.015 for protan or deutan would touch 12 / 38 / 76 of 441 match rounds, but needs a generator version and a regenerate: not worth it before submission |
| Hue marks | **Dropped.** Match distractors share the answer's hue family (M7b), so a family glyph helps only harmony rounds |
| Kept | `cvd.ts` and `npm run cvd:report`, so the numbers stay measurable. `CVD_MIN_DELTA_E` is the report's threshold only |
| Telling players | No note in How to play or the README (your call: it reads strangely) |

### 9.66 M12 built (28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Share image | Each plate post gets `styles.shareImageUrl`: a 1200×630 PNG of the plate's sixteen windows on Lantern's dark ground, in the colour each round **shows before a pick** (a match round's goal, a harmony round's first corner), so it gives no answer away. Drawn on the server with no dependencies (`shareImage.ts`: 8-bit palette, "Up" filter, a small run-length deflate with fixed Huffman codes; about 10 KB), uploaded with `media.upload`. It soft-fails to Reddit's generic image. Reddit uses it for link previews and compact-feed thumbnails, **only on a public subreddit**, so it shows on r/Culori, not r/Culori_dev. Posts made before today keep the generic image |
| Logged out | A run played logged out is kept on the device (`culori:offline`), so a reload resumes it (before, it was lost). The result card's **Log in to keep your streak** is unchanged |
| Migration | On the next load logged in, on the same plate, the run goes to `POST /api/run/migrate` and is cleared from the device. The server replays it through `startRun` / `recordPick` at the times the picks were made, so the clamps, tips, stats, streak, boss, flair and on-time rule all apply as for a logged-in run; the run is marked `migrated`. Refused unless the times are in order, within the plate's day, not in the future, and the plate is still open (no filling in a missed day). An account that already has a run on the plate keeps it. A part run migrates and play goes on |
| Trust | A migrated run's round times come from the device, as a logged-in run's do within the clamp; nothing new to cheat with that a script can't already do (§2.6) |
| Watchdog | Built in M9 (§9.57): every hour at :15, a missing post runs the rollover, then any palette work due |
| Lighthouse | Mobile, 390×512, inline, against the harness, which now gzips as Reddit does: **performance 95–96** (FCP 2.0 s, LCP 2.6 s, TBT 0), accessibility 92 (the only flag is the viewport's `user-scalable=no`), best practices 96. JS is 112 KB gzipped (84 KB at M5) |
| Tests | `shareImage.test.ts` (Node's zlib reads the deflate back; the image is 1200×630, under 40 KB, colours as shown, no harmony answers), `migrate.test.ts` (a whole run, a part run, kept, refused) |
| Yours | The manual pass: iOS app, Android app, mobile web and desktop, both themes, inline and expanded. And a look at a shared r/Culori link once a new plate posts |

### 9.67 Share text without the emoji grid (asked 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Why | The grid of square emoji rounded every colour to one of seven emoji colours; it said little about a colour game. You asked for text instead |
| Now | The share sheet sends two lines: `Culori · Plate № 6` and `A new plate of colours every day on r/Culori. How many can you match?` (the subreddit the post is in). No score. Reddit puts the post's link first itself. (Earlier the same day it had the score, the result line and an invitation; you cut it down to this) |
| Image | The share sheet can't attach an image (`showShareSheet` takes only title, text, data and post). The picture comes from the link's preview: the post's `shareImageUrl` (§9.66), so only on r/Culori (public) and only on posts created by the new code |
| Gone | `squareFor`, `shareGrid`, `MISS_SQUARE`. The clipboard fallback says "Copied your score". The comment under Results is unchanged |

### 9.68 The Leaderboard pill cut off on desktop (found 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Bug | Inline on desktop (about 700 px wide, card and tray side by side), "Leaderboard · 2nd of 2 · next plate is up" was wider than the card's half and was cut at its edge |
| Cause | The result card's grid column sized itself to its widest line, so `max-width: 100%` on the pill never capped it (the flair line had the same problem at 288 px; its fix capped it at the whole app's width, wrong in the two-column layout) |
| Fix | `.stage-result` has one column as wide as the card (`minmax(0, 1fr)`); long lines shrink and end in "…", and the result line wraps. The flair line's workaround is gone |
| Check | The layout check gains a 700×512 inline size and fails when anything on the result card runs past its edge. With the fix undone, a long pill ran to 567 px on a 350 px card; with it, 338 px |

### 9.69 The weekend shows the whole shape (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Feedback | On Saturday (S3, "Open shape") only the known corners and their edge were drawn, with no outline to the missing corner and no marker for it: it wasn't obvious what the round asked |
| Decision | You chose the full outline with the empty corner, as on Thursday and Friday (S2), over a shape icon by the label |
| Now | `HarmonyStage` draws the whole shape and the socket at every level. S3 keeps its own number (the generator, the week view's ramp and the calibration report still tell it apart); the week view calls it "Dots only" like S2. S4 (the Sunday boss's swatch row) is unchanged |
| Tuning, knowingly off | The generator still models S3 as harder than S2 (observer noise 22° against 15°, §2.5) and widens δ to hold Saturday's target, so S3 rounds now play easier than predicted. Plates are not regenerated. The calibration step, last before submission, is where to bring S3's model down to S2's (that changes plates, so from a weekly lock) |

### 9.70 Say what we ask: plain labels, and the Sunday boss on the wheel (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Why | "The game is hard as it is; we should at least tell the player what we want." §9.69 already drew the whole shape on Saturday; two places still hid the task |
| Labels | Plain instructions on the drawing instead of theory words: Bridge "Pick the colour for the other end" (was "Pick the opposite colour"), Triangle and Square "Pick the colour for the empty corner" (were "Complete the triad / tetrad"), Fan "Pick the next colour along the fan" (was "Continue the fan"). The theory names stay in the caption after a miss ("A triad: a third of a turn apart") |
| Sunday boss | **(b)**: the swatch row is gone. The boss is drawn on the wheel with the whole shape and its empty corner, like every other harmony round. It stays the hardest round through its tighter colours. Removed: the row in `HarmonyStage`, `rowOrder`, the row's CSS and `TIMING.assemble`. The week view calls S4 "Dots only" too |
| Tuning | As §9.69: the generator still models S4 as hardest (observer noise 30°), so the boss now plays easier than predicted until the calibration step |
| Check | The layout check now fails if any harmony round, the boss included, has no empty corner on the wheel |

### 9.71 Feedback round: week view out, "Sunday plate", the right chip, sounds, namers (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Week view | "This week" is gone from the menu and `Week.tsx` with its CSS is deleted: not needed. `/api/week` stays on the server (unused by the client); `week_open` / `week_try` are retired but still accepted, like `colours_open` |
| "Boss" | Players never see "boss": the Sunday round is the **Sunday plate**. The result card says "Sunday plate +500" (or "Sunday plate missed" to a screen reader); flair says `30 days · 3 Sunday plates`, `1 Sunday plate`. Nothing in flair uses the week view's or the old trophy shelf's words. The code, Redis fields and `SCORING.bossBonus` keep the old name. A flair already worn with "boss" in it is rewritten at the player's next new award |
| Right chip | After any miss (match or harmony) the right chip is called out in the tray: the other chips dim to 40 %, it gets the outline and swells twice (the bar drawn under it at first was dropped the same day). Reduced motion: no swell, just the outline and the dimming. Harmony shows it as the shape goes lopsided, before the right chip glides to the wheel |
| Sounds | Two cues, no music, synthesised with Web Audio (`ui/sound.ts`, no files): a right pick is a bright rising fifth, a miss a low muted step down. Played the moment a pick is judged, in runs and the prologue. On by default (you chose this over §3.7's off-until-chosen, 28 Nov), remembered per device once toggled |
| Sound button | A speaker icon in the header between full screen and the menu (on: waves, off: a cross; `aria-pressed`), in every header with controls. Sound left the menu. Journey `sound` with `on` / `off` |
| Named colours | A match goal from the crowned pool shows a second tag under "Match this colour", in the same style: "**Name**, named by u/author". The crown's author is served as `goalBy` with `goalName` (`withPoolNames`); a crown without an author shows no tag. Hidden once a miss splits the stage (the Target half names it) |
| Check | The layout check: the harness's first match goal is player-named with a long name (the tag must show and fit); every miss must call out the right chip; the menu must have neither "This week" nor "Sound" |

### 9.72 Final touches: Named colours, Free play, closed plates marked (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Named colours | The Swatch Book is renamed **Named colours** (your pick over The Palette, Colour Archive, Hall of Names) in the menu, its panel and the naming spin's "crowned" line. Code names (`Atlas`, `atlas_open`, `/api/atlas`) stay |
| Its place | On the result card it opens in the card's place, the tray beside it, exactly like the leaderboard (`ResultCard` takes a `side` panel; `Atlas` gains a `wide` variant). From the start screen or mid-run it is still a full panel |
| Free play | Unlimited and unscored: no points, no clock, nothing sent to the server. Rounds are made on the client (`engine/freePlay.ts`): even rounds match a colour, odd ones complete a random built shape (Bridge, Triangle, Square, Fan). A staircase over four levels (3 chips/S0/easy up to 4 chips/S2/hardest) steps up after three right in a row and down after a miss; it starts at level 2 of 4. The header says "Free play · 5 of 7 right" and has a close button; sounds play as in a run. Recent answers aren't repeated |
| Free play entry | You chose the start screen (**Free play** beside How to play) and the result card (**Keep playing: Free play**, a quiet link under the tray's buttons), not the menu. Journey `free_play` with `start` / `card` |
| Closed plates | An old plate's post says so before Play: "This plate has closed: play for fun, it won't count on the leaderboards" in place of the player count. A run finished after the plate closed (`onTime: false`, §9.35) shows "Played after this plate closed: not on the leaderboards or your streak" in the result line's place |
| Check | The layout check plays three Free play rounds from the start screen (tally and close), needs the Free play link on every result card, runs light reduced-motion passes on a closed plate (both notes must show, and the start note never on an open plate), and needs Named colours to open in the card's place with the tray still there |

### 9.73 The result tray: Free play and the vote as buttons; one closed-plate message (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Redundant | On a closed plate the card said "Played after this plate closed…" and the Leaderboard row "Not ranked". Now only the row says it: "Leaderboard · Late, not ranked" (short enough not to be cut at 288 px). The card's note is gone and the result line is back |
| Free play | A full button with an infinity sign above Comment your score (and above Log in when logged out), replacing the quiet "Keep playing" link |
| Vote | "Pick next week's colours" is now **Vote next week's colours** ("See next week's colours" once locked), a tray button below Name a colour instead of a line on the card. "Next plate in …" is always on the card again, and the countdown left the Leaderboard row |
| Layout | Beside a wide card (≥ 600 px) the tray is one column: Free play, Comment your score + share, Name a colour, Vote. Stacked under the card (narrower), Name and Vote share the third row with short labels ("Name a colour", "Vote next week" / "Next week"); at ≤ 340 px their icons drop so the labels fit. The done screen's tray grows from 120 to 164 px for the three rows |
| Check | The layout check now fails if a tray button's label is cut, if the tray's buttons run past it, if the closed-plate row text is wrong either way, or if there is no Free play or vote button |

### 9.74 Comment your score at the bottom (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Order | Seen on desktop, you preferred the main action last: the tray now reads Free play, Name a colour (and Vote next week's colours), then **Comment your score** with the share icon at the bottom. Stacked under a narrow card it is the same order: Free play, Name + Vote side by side, Comment + share. Logged out: Free play, then Log in |
| Fit | With three tray rows, a Sunday result at 288×512 pushed "Next plate in …" under the tray. In a short post (≤ 600 px tall) with the card stacked, the facade shrinks to 76 px, the numeral to at most 72 px and the card's spacing tightens. The layout check now also fails when anything on the card runs past its top or bottom |

### 9.75 The result card loses its line; more room in the tray (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Result line | Gone, whatever the score ("Quiet night. The wheel will still be here tomorrow." and the rest). `shared/lines.ts` and its test are deleted; nothing else used them. The Leaderboard row keeps a 10 px gap under the score line instead |
| Tray spacing | Comment your score sits 16 px under the Name / Vote row (8 px more than between the others), in every layout |
| Phone (full screen) | The tray is taller, `max(28cqh, 200px)` (was 26cqh), and the facade smaller, `min(34cqw, 136px)` (was 42cqw / 168 px). 200 px keeps the naming wheel above 100 px at 320×568 (216 px made it 96 px) |

### 9.76 The result screen, balanced (decided 28 Nov 2026)

You asked for more space under the score row and before Comment your score, and for a pass to make the screen more symmetrical and polished on desktop, mobile inline and full screen.

| Item | Decision / Now |
|---|---|
| Card | Three blocks on one spacing scale, 22 px apart (12 px in short stacked posts): **score** (windows, numeral, one row with lit/time, streak and the Sunday glyph, which no longer takes a line of its own), **social** (Leaderboard and, when unasked, the flair offer), **footer** (one quiet line: "0% got the finale · Next plate in …", wrapping only when it must) |
| Symmetry | The Leaderboard pill is as wide as the tray's buttons (up to 360 px, 44 px tall). Beside a wide card the two halves mirror: the same width blocks, both centred on the same line |
| Tray | 10 px between buttons, 24 px before Comment your score. Stacked under the card the tray is as tall as its buttons (no empty band above Free play on a tall phone) and the card takes the rest, its blocks centred in it |
| Short posts | At 512 px tall a panel opened in the card's place (naming, the vote, the board) hides Free play while it is open, so the naming wheel keeps its 100 px |
| Follow-up (§9.77) | The Leaderboard block sits 12 px further under the score block (34 px in all; 18 px in short stacked posts), and the pill's avatars grow from 22 to 28 px (overlap 8 px). Below 300 px they still drop so the pill keeps to one line |

### 9.78 Desktop: the Leaderboard level with Comment your score (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Ask | Beside a wide card, line the Leaderboard up with the Comment your score row while keeping the spaces between the buttons |
| How | From 600 px wide the result screen's two halves share one grid of rows (CSS `subgrid`): row 2 holds the score block and the buttons above (both sitting on the row's floor), row 3 the Leaderboard and Comment your score with share, row 4 the footer. Spaces are unchanged: 34 px under the score block, 10 px between buttons, 24 px before Comment your score. The card's markup is now score block, Leaderboard, then a footer block (flair offer and the countdown line); the tray's is a top block (Free play, Name, Vote) then the main row (Comment, or Log in when logged out) |
| Catch | The card was a size container (`container: stage / size`), and containment lays it out on its own, which silently turns subgrid off (the first try shipped to the playtest misaligned by 15–27 px). On the wide result card the container is dropped, and its `cqw` sizes, now the whole post's, are halved to keep the windows and the numeral as they were |
| Check | At 700 and 880 px the layout check measures both centres and fails if they differ by more than 1 px |

### 9.79 The rollover moves to 05:00 UTC (decided 28 Nov 2026)

| Item | Decision / Now |
|---|---|
| Ask | Not 09:00 UTC (§8, item 1): "closer to midnight UTC, but closer to midnight US" |
| Hour | **05:00 UTC**: midnight on the US East Coast, 21:00 on the West Coast, 06:00 in central Europe (in US summer time, 01:00 Eastern). `ROLLOVER_HOUR_UTC = 5`, the `daily-rollover` cron `0 5 * * *`, and the player-facing times ("Most upvotes by 05:00 UTC wins the crown", Named colours) now read `ROLLOVER_TEXT` from config instead of a written 09:00. The streak deadline, plate closing, the vote's Thursday opening and the Monday handover move with it; the Sunday 20:00 UTC lock does not |
| Switch-over | Changed on Sat 28 Nov at 20:54 UTC, so plate № 6 (Sat 28 Nov) closes at 05:00 UTC Sun 29 Nov, four hours earlier than it would have. Nothing stored depends on the old hour |
| Follow-up | The full layout run after §9.78 found the card overflowing at 288 and 390 × 512 with a flair offer showing. In short stacked posts the unasked flair offer now takes the footer line's place (as before §9.76), the score block's gap is 6 px and the result tray's padding 10/12 px |

### 9.80 The calibration step (built 29 Nov 2026)

| Item | Decision / Now |
|---|---|
| Ask | The step decided for the Sunday lock (§8 item 7, M9 decision 6), last before submission, which includes bringing S3/S4's simulated player down to S2's (§9.69, §9.70) |
| Model | `OBSERVER.angleSigma` is now [0, 8, 15, **15, 15**]°: S3 and S4 draw the whole shape and its empty corner, so they read like S2. Measured with `npm run calib:compare` over 30 Nov–13 Dec: weekend rounds at S3/S4 had δ 32–45° under the old model (playing far easier than their 55–70% targets now that the shape is shown); the new model gives 20–30°. All 14 plates still generate, in the same time and attempts |
| Refit | Each Sunday lock, before building next week (`core/calibrate.ts`, `refitForWeek`), once per week: for colour match and each of S1–S4, the last seven plates' on-time answers (`stats:{n}`) against the model's own prediction for those rounds, weighted by answers. With at least 50 answers and a gap over 8 points the level's noise moves one step: angle ±3° (2–40°), colour ×/÷1.15 (0.015–0.045 OKLab RMS); players doing worse than predicted raise the noise, so the generator spaces those rounds wider. S0 is never touched. The model is stored in `calib:observer`, the week's report in `calib:log:{monday}`, and a line in the log |
| Plates | Every plate is built with the current model (`optionsFor`, the lock, the dry-run, regenerate and reroll). A plate built with anything but the default records it (`plate.observer`), and `validatePlate` replays with it. Stored plates are never rebuilt by a refit; the lock rebuilds an unposted, unplayed plate only if it was built with another model. Plate № 1's golden hash is unchanged (`GENERATOR_VERSION` stays 4) |
| When | Tonight's lock (Sun 29 Nov, 20:00 UTC) builds 30 Nov–6 Dec, if this version is installed by then. With r/Culori a day old there are no 50-answer levels yet, so the first refits will keep the model; the plates still get the S2-level weekend |
| Found on the way | The prologue never checked its rounds against the plate: with the new weekend plates one warm-up answer equalled a real one. The prologue now avoids every answer on the plate |

### 9.81 Demo data for recordings (built 29 Nov 2026)

| Item | Decision / Now |
|---|---|
| Ask | Hard-coded demo data for the submission recordings: colour names, leaderboard scores including all time, and players with and without flair |
| Where | Two moderator actions, r/Culori_dev only (refused in r/Culori): **Load demo data** and **Clear demo data** (`core/demo.ts`). Loading again clears first, so it refreshes for the day |
| What | 22 made-up players (half with Reddit's default avatars, the rest discs) with runs on every plate of this week up to today (plate board, fastest line, finale share, distribution), the week's sums, an all-time history, crowned names on up to 23 colours of the ten plates before today (names picked by colour family; the start screen's "Yesterday" line included), and the Namers board. Streaks and flair as a season in would look, not as plate № 7 does: some wear flair, some turned it down, some never earned any |
| Flair on the boards | New for this, kept for real players: a board row shows the flair a player wears (`flair` on), as Reddit colours it, beside the streak |
| Safety | Every demo row is listed in `demo:seed`, and the clear takes back only those: real runs, real crowns and the calibration answers (`stats:{n}`) are never touched. Crowned demo colours join the pool at the next lock like any crown; the pool is append-only, so after a clear they stay in it with no name |

### 9.82 The header on phones, and Hide me on a slow network (5 Dec 2026)

Feedback: on mobile, inline, the plate number is covered by the pips; and on a board where you are the only player, Hide me then moving through the tabs still breaks.

| Item | Decision / Now |
|---|---|
| Header | The pips strip (§9.16) was set below 360 px when there were 12 pips. With 16 pips, a four-digit score and the clock, one row needs about 461 px inline and 421 px expanded, so from 360 px up the pips ran out both sides over "№ 14" and the score. The strip now starts below 470 px inline and 430 px expanded, and only for the run header (`.hd:has(> .pips)`), so panel headers keep their height. The layout check fails if a pip covers the plate number or the score |
| Hide me, cause | The harness answers at once, Reddit's server in hundreds of ms and not in order. Hide me kept the tab it was tapped on: switch tabs while it was in flight and it kept that tab's old copy, dropped the one on screen and refetched the wrong one, and a board request sent before the hide could land after it and put you back on the board until the next 15 s refresh. On a board of one, that reads as "No one on this board yet" swapping with your own row |
| Hide me, now | Every board fetch is stamped with a Hide me count; a reply from before the latest Hide me / Show me is dropped. After the toggle the tab on screen (not the tapped one) loses your row at once and loads afresh; other tabs' copies are dropped. A failed load is per tab, so one tab's error no longer shows on another. GET calls skip the HTTP cache (`cache: 'no-store'`) |
| Harness | `?solo=1` on reset: you are the only player on the boards |

### 9.83 Sound into the menu, and the header measures itself (5 Dec 2026)

Feedback on 0.0.11 in r/Culori_dev: on a phone, inline, "№ 13" is still covered by the pips; suggestion: put the sound button under the menu.

| Item | Decision / Now |
|---|---|
| Cause | §9.82 picked the strip from fixed widths measured in the harness at 14 px. A phone drawing text larger (system font size, display zoom) needs a longer row than that, so the pips still ran over the plate number |
| Sound | Out of the header and into the menu as **Sound On/Off**, built like Flair (reverses the header button of §9.71). It saves about 44 px of header: one row now needs about 417 px inline, 377 px expanded at 14 px text |
| Strip | RunHeader adds up what one row needs (plate, the pips at full size, score, clock, buttons, gaps) and sets `data-strip` when it doesn't fit; a ResizeObserver redoes it when the frame, the score, the clock or the fonts change size. No breakpoint: checked at 320–480 px with 14 and 18 px header text, inline and expanded, with no overlap anywhere |
| Checks | The layout check looks for Sound in the menu and not in the header; the pip-overlap check of §9.82 stays. README's Sound line points to the menu |

### 9.84 One-row header inline: no plate number (6 Dec 2026)

Feedback on 0.0.12 (screenshot, iPhone, r/Culori_dev, inline): the plate number is clear but the pips sit on a second row; make it one line, and drop either the pips or the plate number.

| Item | Decision / Now |
|---|---|
| Choice | The plate number leaves the **inline** header: Reddit's post title right above already reads "Plate № 14 · Sun 6 Dec". The pips stay: they are the run's progress and the colours you lit. Expanded keeps "№ 14" (no post title in view, and the row has room) |
| Room | The inline post frame on that phone is about 361 px. Header gaps 8 → 6 px and pip gaps 3 → 2 px; the worst-case row (9,999 ×2.0, 12:59) now needs about 354 px inline |
| No flip mid-run | The score keeps room for "9,999 ×2.0" (5.2em) and the clock for "12:59" (4.6ch) from the first round, so the measured strip (§9.83) is decided once and never changes part way through a run. Checked at 288–430 px with 14, 16 and 18 px header text, inline and expanded: same rows before and after the widest score and clock, no overlap |
| Strip | When a frame is too narrow anyway (under ~354 px, or larger text), the strip is as before; inline, the score row is pushed right |
| Checks | The layout check fails if the inline header shows the plate number or if the header takes two rows from 360 px |

### 9.85 Plate and sound back wherever they fit (6 Dec 2026)

Feedback on 0.0.13: on desktop sizes and in full screen the header should still show the sound button and the plate number, even when the post is not expanded.

| Item | Decision / Now |
|---|---|
| Rule | The header is measured with everything in it and takes the first layout that fits. **Inline:** one row with plate and sound (desktop feed); else `data-lean` hides the plate and sound (a phone: the post title says the plate, the menu has Sound); else the pips strip as well. **Full screen:** the plate and sound always show; when the row is too narrow the pips take the strip, since full screen has height to spare |
| Where that lands | At 14 px text: inline from about 440 px everything is on one row (700 and 880 px feeds), phones inline (≈361–430 px) lean on one row; full screen on a phone (≤ 390 px) shows plate and sound with the pips on the strip, from 430 px one row. No overlap and no change of layout mid-run at 288–880 px with 14, 16 and 18 px text |
| Sound | The header button is back (§9.71) wherever it fits; Sound stays in the menu at every size, so a phone always has it in one place |
| Checks | The layout check wants plate and sound in the header in full screen and inline from 600 px, neither in a phone's inline header, and one row inline from 360 px |

### 9.86 Full screen on a phone: plate number, no sound button (6 Dec 2026)

Feedback on 0.0.14: full screen on a phone showed "№ 14" and the sound button with the pips on a second row; it should show only the plate number, without the sound.

| Item | Decision / Now |
|---|---|
| Rule | When the row doesn't fit, the sound button goes first at every size (`data-mute`; Sound is in the menu); inline the plate goes next (`data-lean`, the post title says it); the pips take the strip last. Full screen never drops the plate |
| Where that lands | At 14 px text: full screen on a phone (361–390 px) is one row with "№ 14" and no sound button; from about 430 px everything shows. Inline: phones as in §9.84, about 400–440 px plate without sound, desktop feeds everything. No overlap, no change mid-run at 288–880 px with 14–18 px text |
| Checks | The layout check wants the sound button only from 600 px, the plate in full screen and inline from 600 px, and one row from 360 px in both modes |

### 9.87 The Sunday bonus in the result card's score (6 Dec 2026)

Found while taking README screenshots: on a Sunday with the finale right, the header read 4,190 and the result card's big number 3,690, with "Sunday plate +500" beside it.

| Item | Decision / Now |
|---|---|
| Cause | The header scores with `isBossDay(plate)`; the run state (`runReducer`'s `withPicks`) called `scoreRun` without it, so `run.score` never held the bonus. The server's stored score did, so boards and the posted comment were right; the result card and the "Comment your score" form's preview line were 500 short |
| Now | `RunState.boss`, set by `createRun` from the plate's weekday, goes to `scoreRun`: the card, the form and the header all show the server's number. Tests in `runReducer.test.ts` (right finale, missed finale, weekday) |

### 9.88 A typed name that reaches the game empty (7 Dec 2026)

Found in a play-test recording (iPhone, Reddit app, GBoard EN·RO): typing "Woody" in the "Name #hex" form and tapping Comment brought the form back saying "Use 2 to 24 letters." with the field empty, every time, also with a space typed after the name.

| Item | Decision / Now |
|---|---|
| Evidence | `devvit logs r/Culori_dev`: `names_open` at 01:49:34 and 14:58:30, no `name_submit` and no `/api/court/name` call after either. The name sheet's own `checkName` refused it, so `askText` returned `''` although the form, whose field is required, accepted the text |
| Likely cause | `showForm` (`@devvit/client` 0.15.6, `getFormValues`) keeps a field only when `fieldType` is one it knows, and STRING is 0, the protobuf default. A reply whose type is left out or written by name (`"STRING"`) loses the field, and `askText` turned the missing value into `''`. Not yet confirmed on the device |
| Now | `askText` also reads the raw reply (a `message` listener beside Devvit's, `state/formReply.ts`) and takes `stringValue` whatever the type says. When a required field still comes back blank, the reply's shape (keys, `fieldType`, `stringValue` type and length; never the text) goes to `POST /api/telemetry/form-shape` and shows in `devvit logs` as `form-shape …` |
| Message | A blank name gets its own error: "The name did not come through. Please type it again." Short names still get the length message |
| Also | "Comment your score" uses the same `askText`, so its optional message gets the same raw-reply read |

### 9.89 The You banner filling a hidden board (7 Dec 2026)

Found in a play-test recording (iPhone, Reddit app, result card board): after Hide me / Show me and a tab change, the list area went to nothing (no rows, no "No one on this board yet") and the You banner grew to fill the board, with its text centred.

| Item | Decision / Now |
|---|---|
| Cause | Not reproduced in Chromium or desktop WebKit (harness, `?solo=1`). On iOS the `.lb` grid's `minmax(0, 1fr)` list row, nested in the result card's grid, collapsed after a refetch and the free space went to the banner's row |
| Now | `.lb` is a flex column: the list takes the free space (`flex: 1 1 0`), tabs, caption and the You banner keep their own height. An empty board stays empty above a banner-sized You row. Same sizes as before in both engines |

### 9.90 Yesterday's crown on the start screen (7 Dec 2026)

Found on Mon 7 Dec: plate 14's tally crowned #8B9A5C ("Guaca", round 8's colour) at 07:00 UTC, and plate 15's start screen had no "Yesterday:" line.

| Item | Decision / Now |
|---|---|
| Cause | `getCrowned(n)` looked only at the plate's featured colour, as before M8b. Since the spin, any colour you got right can be named and crowned, so yesterday's crown is often on another colour |
| Now | The featured colour's crown when it has one, else the first crowned colour of that plate in round order (`crownsOn`), else the pre-M8b record. Test in `names.test.ts` |

### 9.91 The countdown under the tray on an iPhone (7 Dec 2026)

Found in a play-test screenshot (iPhone, full screen, about 393 × 620): with the flair offer showing, "Next plate in …" sat half under the result tray.

| Item | Decision / Now |
|---|---|
| Cause | The rule that lets the unasked flair offer take the footer line's place (§9.76) applied only up to 600 px tall |
| Now | Up to 680 px, on phone widths. Harness (WebKit, `?flair=1`): at 620 the line overlapped the tray by 8 px, now it is dropped; at 700 it shows, 32 px clear |
