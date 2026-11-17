# Culori journey map

For review by the Devvit team before Journeys telemetry is turned on for `culori-game` ([Devvit Journeys](https://developers.reddit.com/docs/capabilities/analytics/devvit-journeys): "All journey maps must be reviewed and approved prior to activation").

## The game

Culori is a daily colour game. Everyone gets the same plate of 12 rounds each day: match a colour by eye, or complete a colour harmony drawn as a shape on a hue wheel. A visible clock counts up; there are no lives or time limit. After the run the player can comment their score, name one of the day's colours in Name Court (a short spin picks the colour, two word cards make the name, posted as their comment) and judge three duels between names, look at the leaderboard, and browse the Colour Atlas of names the community has crowned.

## One journey = one plate run

| | |
|---|---|
| Start | The player taps **Play** on the start screen |
| Progress | Each of the 12 rounds, once answered |
| End | Round 12 answered. Every run that starts can finish: no lives, no fail state |
| Abandonment | A run left part-way has no End. The player can come back to it later the same day (the run resumes at the same round, in the feed or full screen); the client reuses the open journey for up to 30 minutes idle, after which the next answered round opens a new one |

One plate a day, one run per player per plate, so at most one completed journey per player per day.

## Events

All events fire from the click handler of the tap they describe, never on a view, page load or hover (App.Ready excepted, as the docs require). The app runs in Devvit Web only, using `@devvit/analytics` 0.15.3 (`telemetry` on the client, five server routes under `/api/telemetry` that forward to the server `telemetry` client).

| # | Event | Fires when | Fields |
|---|---|---|---|
| 1 | `App.Ready` | The plate has loaded and the start screen (or the run, or the result card) is interactive. Once per view; the feed view and the full-screen view are separate documents | none |
| 2 | `Journey.Start` | Tap on **Play** | none |
| 3 | `Journey.Progress` | Tap on a colour chip answers a round (once per round; a double tap is ignored) | `progress` = rounds answered / 12 (0.083 … 1.0); `action` = `round`; `actionDetails` = round cell, see below |
| 4 | `Journey.Interaction` | One of the taps listed below | `action`; `actionDetails` where listed |
| 5 | `Journey.End` | Tap that answers round 12 | `complete: true`; `game.win` = the finale (round 12) answered right; `game.score` = the run's score, 0 to 3,075 |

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
| `names_open` | **Name a colour** on the result card opens Name Court | none |
| `name_spin` | **Spin** in Name Court | none |
| `name_submit` | **Comment as u/…** in Name Court, once Reddit has posted the name as the player's comment | `cards` (two word cards) or `typed` (the blank card, Reddit's form) |
| `duel_vote` | One of the two names in a Name Court duel ("Which fits?") | `d1`, `d2` or `d3`: which of the player's three duels |
| `atlas_open` | **Colour Atlas** in the header menu | none |
| `leaderboard_open` | The Leaderboard row on the result card, or Leaderboard in the header menu | `card` or `menu` |
| `menu_open` | The header menu button (opening only) | none |
| `how_open` | **How to play** on the start screen | none |
| `tip_closed` | **Got it** on the How to play card | `how|s12`: the card and whole seconds it was open, capped at 99 |
| `colours_open` | The result card's windows, which open Today's colours | none |
| `join` | **Join r/Culori** in the menu, once subscribed | none |
| `hide_toggle` | **Hide me** / **Show me** on the leaderboard | `on` (hidden) or `off` |
| `expand` | The header's full-screen button | none |

Not sent: collapsing from full screen, which is Reddit's own control, not ours; anything on a view.

Planned with later updates, same rules: `vote` (weekly palette vote), `practice_start`, `cvd_toggle` (colour-vision marks), `flair_optin`.

## Privacy

- No usernames, user ids, comment text, colour names, messages or any other free text in any field.
- The server accepts only the action names above and details matching `^[a-z0-9_|]{1,40}$`, and refuses anything else with `JOURNEY_RECEIPT_INVALID` before it reaches the telemetry plugin, so a modified client can't send free text either.
- `game.score` is the game score, not a personal metric.

## Volume

About 15 to 25 events per player per day: App.Ready (1 or 2), Start (1), Progress (12), End (1) and a handful of interactions (Name Court adds at most six: open, spin, submit and three duels).

## Receipts

Every call's receipt status is logged on the server (`journey <event> <status> …` in `devvit logs`) and in the browser console. Until the app is allowlisted the expected status is `JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED`.
