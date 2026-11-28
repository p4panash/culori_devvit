# Culori journey map

For review by the Devvit team before Journeys telemetry is turned on for `culori-game` ([Devvit Journeys](https://developers.reddit.com/docs/capabilities/analytics/devvit-journeys): "All journey maps must be reviewed and approved prior to activation").

## The game

Culori is a daily colour game. Everyone gets the same plate of 16 rounds each day: match a colour by eye, or complete a colour harmony drawn as a shape on a hue wheel. A visible clock counts up; there are no lives or time limit. After the run the player can comment their score, name one of the day's colours they got right (a typed name, posted as their comment; the most upvoted is crowned), look at the leaderboard, and browse the Swatch Book of names the community has crowned.

## One journey = one plate run

| | |
|---|---|
| Start | The player taps **Play** on the start screen |
| Progress | Each of the 16 rounds, once answered (12 on plates made before 18 Nov) |
| End | The last round answered. Every run that starts can finish: no lives, no fail state |
| Abandonment | A run left part-way has no End. The player can come back to it later the same day (the run resumes at the same round, in the feed or full screen); the client reuses the open journey for up to 30 minutes idle, after which the next answered round opens a new one |

One plate a day, one run per player per plate, so at most one completed journey per player per day.

## Events

All events fire from the click handler of the tap they describe, never on a view, page load or hover (App.Ready excepted, as the docs require). The app runs in Devvit Web only, using `@devvit/analytics` 0.15.3 (`telemetry` on the client, five server routes under `/api/telemetry` that forward to the server `telemetry` client).

| # | Event | Fires when | Fields |
|---|---|---|---|
| 1 | `App.Ready` | The plate has loaded and the start screen (or the run, or the result card) is interactive. Once per view; the feed view and the full-screen view are separate documents | none |
| 2 | `Journey.Start` | Tap on **Play** | none |
| 3 | `Journey.Progress` | Tap on a colour chip answers a round (once per round; a double tap is ignored) | `progress` = rounds answered / 16 (0.0625 … 1.0); `action` = `round`; `actionDetails` = round cell, see below |
| 4 | `Journey.Interaction` | One of the taps listed below | `action`; `actionDetails` where listed |
| 5 | `Journey.End` | Tap that answers the last round (16) | `complete: true`; `game.win` = the finale (the last round) answered right; `game.score` = the run's score, 0 to 4,275 |

### Round details (`Journey.Progress.actionDetails`)

`r{slot}|{kind}|{dial}|{outcome}`, for example:

- `r02|match|easy|hit`: round 2, a colour match from the easy band, right.
- `r05|triangle|s1|d32|miss`: round 5, a triad on the wheel at scaffold level 1 with a 32° hue gap between chips, missed.

Kinds: `match` (bands `easy`, `medium`, `hard`, `hardest`) and the harmony shapes `bridge`, `triangle`, `square`, `fan`, `arrow`, `stair`, `crossing`. Outcome is `hit` or `miss`.

### Interactions (`Journey.Interaction.action`)

| Action | Tap | `actionDetails` |
|---|---|---|
| `share_comment` | **Comment your score**, once Reddit has posted the comment (the form's accept button is the commitment) | `user` (posted as the player) or `app` (posted by the app account and credited) |
| `share_sheet` | The share icon beside it (native share sheet, or copy on desktop) | none |
| `names_open` | **Name a colour, win a crown** on the result card opens the naming spin | none |
| `name_submit` | **Comment as u/…** in Reddit's form after **Name** on a colour, once Reddit has posted the name as the player's comment | `new` (the colour had no crown) or `challenge` (it had one) |
| `atlas_open` | **Swatch Book** in the header menu (called the Colour Atlas until 18 Nov; the action name is kept) | none |
| `week_open` | Retired 28 Nov with the week view (PLAN §9.71); was **This week** in the header menu (§9.54); still accepted from older views | none |
| `week_try` | Retired with the week view; was a day in it, to try its finale unscored | `d0`–`d6`: Monday to Sunday |
| `prologue` | **Play** that opens the prologue, then **Skip** or the end of its third round (PLAN §9.55) | `start`, `skip` or `done` |
| `leaderboard_open` | The Leaderboard row on the result card, or Leaderboard in the header menu | `card` or `menu` |
| `menu_open` | The header menu button (opening only) | none |
| `how_open` | **How to play** on the start screen | none |
| `tip_closed` | **Got it** on the How to play card | `how|s12`: the card and whole seconds it was open, capped at 99 |
| `colours_open` | Retired 17 Nov with Today's colours (PLAN §9.47); still accepted from older views | none |
| `join` | **Join r/Culori** in the menu, once subscribed | none |
| `hide_toggle` | **Hide me** / **Show me** on the leaderboard | `on` (hidden) or `off` |
| `expand` | The header's full-screen button | none |
| `vote` | A vote for next week's colours that counted (the vote post, or the result card's vote) | `theme`, `random` or `mix` |
| `vote_open` | "Vote next week's colours" in the result tray (opens in the card's place, §9.73), or "Next week's colours" in the header menu (goes to the vote post) | `card` or `menu` |
| `free_play` | **Free play** on the start screen, or the **Free play** button above Comment your score on the result card (PLAN §9.72, §9.73) | `start` or `card` |
| `sound` | The header's sound button, between full screen and the menu (PLAN §9.71) | `on` or `off` |
| `flair` | **Wear it** / **No thanks** on the flair offer, or **Flair** in the header menu, when Reddit accepted the change | `on` or `off` |

Not sent: collapsing from full screen, which is Reddit's own control, not ours; anything on a view.

Planned with later updates, same rules: `practice_start`, `cvd_toggle` (colour-vision marks).

## Privacy

- No usernames, user ids, comment text, colour names, messages or any other free text in any field.
- The server accepts only the action names above and details matching `^[a-z0-9_|]{1,40}$`, and refuses anything else with `JOURNEY_RECEIPT_INVALID` before it reaches the telemetry plugin, so a modified client can't send free text either.
- `game.score` is the game score, not a personal metric.

## Volume

About 15 to 25 events per player per day: App.Ready (1 or 2), Start (1), Progress (16), End (1) and a handful of interactions (naming adds at most two: open and submit).

## Receipts

Every call's receipt status is logged on the server (`journey <event> <status> …` in `devvit logs`) and in the browser console. Until the app is allowlisted the expected status is `JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED`.
