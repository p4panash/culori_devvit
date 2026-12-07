# Culori: Devpost submission text

Paste-ready text for the Reddit Game of the Day hackathon form, one section per field. Items in [square brackets] are links to fill in on the day.

---

## Project name

Culori

## Elevator pitch (200 characters max)

A daily colour game in your feed. Match colours by eye, finish shapes on the colour wheel, then name the day's colours with your subreddit. Easy on Monday, hard by Sunday.

(171 characters)

## Try it out

- Subreddit: https://www.reddit.com/r/Culori/
- Today's plate: [link to the day's plate post]
- Demo video: https://youtu.be/Re6wbqTdMjc
- App listing: https://developers.reddit.com/apps/culori-game
- Source code: https://github.com/p4panash/culori_devvit
- Original game (port source): https://github.com/p4panash/chromatic-valley

## Built with

devvit, devvit-web, reddit, react, typescript, hono, trpc, redis, vite, vitest, playwright, oklab, web-audio, claude-code

---

## About the project

### Inspiration

Most people can tell two colours apart, but few can say *how* they differ, or which colour finishes a palette. Designers learn that by eye over years. I'd built a small colour-training game for phones, Chromatic Valley, and wanted to see what it becomes when a whole community plays the same colours on the same day, and talks about them afterwards.

*Culori* is Romanian for "colours". I'm Romanian, and I wanted the name to carry where the game comes from.

### What it does

Every day at 05:00 UTC a new **plate** goes up on r/Culori: sixteen rounds, the same for everyone, played right in the post. A run takes a minute or two.

- **Match the colour.** A colour fills the screen; tap the chip that's the same. Some are easy. Others differ by a touch of warmth or brightness.
- **Finish the shape.** A shape sits on a colour wheel with one corner empty: a Bridge (opposites), a Triangle, a Square or a Fan (neighbours). Pick the colour that belongs in the gap. These are the classic colour harmonies, taught without jargon.
- **Every miss teaches.** A wrong pick splits the screen into *Target* and *Yours* and says how they differ in plain words ("a bit lighter", "a bit greener"), measured in a perceptual colour space.
- **The week is a difficulty curve.** Monday has three chips and a fully lit wheel. Through the week there are four chips, and the wheel fades to fog, then to bare dots, then to nothing but the shape. Each day has a shape of the day, taught in round 5 and closing the run, with the other shapes mixed in along the way. Sunday's finale is the hardest round of the week and pays **+500**.
- **Score.** 100 a round plus up to 50 for speed. Right answers in a row build a multiplier up to ×2, and the finale counts double. Leaderboards cover today, this week and all time, plus one for crowned namers.

**The community part is where Reddit comes in:**

- **Name a colour, win a crown.** After your run, a spin picks one of the colours you got right, and you name it. Your name is posted as a comment on the plate, and the name with the most upvotes at the next rollover is crowned. Crowned colours come back in later plates as "Match this colour: *Weathered Driftwood*, named by u/…", and they're kept in a **Named colours** book.
- **Vote for next week's colours.** From Thursday to Sunday a vote post picks the colour theme (Sunflower, Sea Glass, 80s Pop and others) for the next Monday to Thursday.
- **Flair you earn.** Opt in, and the app sets subreddit flair for 10-, 30- and 100-day streaks and for each Sunday plate you beat.
- **Comment your score** posts your score line, with an optional message, to the plate's thread as you. The share button makes an image of your sixteen colours.

**Comfort and access.** It plays inline in the feed first, with an optional full screen. Logged-out players can play, and their run is kept and saved to their account after login. Keys 1–4 pick chips on a computer. Reduced-motion devices get simple fades. All text meets WCAG 4.5:1 contrast in light and dark mode. There's an unscored **Free play** that gets harder as you get answers right.

### How I built it

I built Culori with **Claude** (Claude Code) as my pair programmer, porting my earlier phone game and growing it into a daily Reddit game. I directed the design and play-tested every plate.

- **Devvit Web.** The game runs inside the Reddit post. Reddit hosts the server and stores the plates, runs, leaderboards, names and votes. Scheduled jobs post and pin each day's plate, crown the top name at rollover and close the weekly vote.
- **Colours measured the way eyes see them.** Every colour is checked in a perceptual colour space (OKLab), so "a bit lighter" means the same to the game as it does to you.
- **Every plate is played before you see it.** A simulated player with human-like colour vision plays each round ahead of time, and the wrong chips are tuned until the round is as hard as it should be for that day: most people get Monday's final round, about half get Sunday's. A check then makes sure every round has exactly one right answer.
- **It learns from the community.** Each Sunday the simulated player is refitted from the week's real answers, so the next week's plates follow how people actually play.
- **Tested hard.** About 380 automated tests, plus a script that plays whole plates on six screen sizes and fails the build if text gets too small, wraps or overlaps.

**Credits.** Based on my own earlier game, Chromatic Valley (React Native). Fonts: Fraunces and Manrope (SIL Open Font License, via Google Fonts). Sounds are made in the browser with Web Audio.

### Challenges I ran into

- **Fair difficulty is hard to fake.** This was the hardest part. Early plates gave the answer away: the odd chip out was the right one. I rewrote how the wrong chips are chosen so the answer can sit anywhere. Then play-testers found it too easy and too short, so the plate grew from 12 to 16 rounds, the match rounds get harder through the week, and the colours on each round got closer together.
- **Numbers mean nothing to players.** My first miss message was "Off by ΔE 8", and testers ignored it. Splitting the difference into lighter or darker, warmer or cooler, and the hue gave the plain words people use: "a bit lighter", "a bit greener".
- **Making naming worth doing.** A blank "name this colour" box got no takers. A spin that hands you one of *your* colours, one text box, and the crown going to the most-upvoted comment turned it into something people do.
- **Sixteen progress dots, a score and a clock on a small phone, right in the feed.** The header measures itself and picks the first layout that fits, and never changes layout part way through a run.

### Accomplishments that I'm proud of

- r/Culori has posted a new plate every day since Plate № 1 on Monday 23 November.
- Every plate is played and checked by a simulated player before anyone sees it, and the model updates itself weekly.
- Colour theory goes in through play: nobody is told what a "triadic harmony" is, but by Sunday they find the third corner of a triangle on a blank circle.

### What I learned

Perceptual colour spaces matter: HSL lies about lightness, and players notice. Daily games live or die by the first ten seconds and the last screen. And on Reddit, the comment thread is the multiplayer mode.

### What's next

More shapes (Arrow, Stair and Crossing are designed and join the rotation when built), and more colour themes for the weekly vote, suggested by the community.

---

## Port declaration and significant update

**Culori is a port** of my own open-source game [Chromatic Valley](https://github.com/p4panash/chromatic-valley) (Expo / React Native), from baseline commit `5d2801f` (21 Jan 2026). [`PORTING.md`](https://github.com/p4panash/culori_devvit/blob/main/PORTING.md) records every file that came across and what changed.

What changed during the submission period:

| | Chromatic Valley (before) | Culori (now) |
|---|---|---|
| Platform | Expo / React Native app | Devvit Web: React client in a Reddit post, Hono server, Redis, scheduler |
| Format | Endless run against a countdown, with lives | One shared daily plate of 16 rounds, a Monday-to-Sunday difficulty curve, streaks |
| Colour model | HSL | OKLab / OKLCH with perceptual validation |
| Harmonies | A swatch quiz | Shapes on a colour wheel whose scaffold fades through the week |
| Difficulty | A level counter | Plates generated ahead, solved against a simulated player, refitted weekly from real answers |
| Community | None | Colour naming with upvoted crowns, Named colours, weekly theme vote, earned flair, leaderboards, comment-your-score |

Evidence: the repo's first commit is the unmodified Devvit template; the `port-baseline` tag adds only planning docs. Since that tag there are over 120 commits and about 44,000 lines added across 248 files, all made between 12 November and 8 December 2026.

---

## Image gallery captions

1. The daily plate: match the colour, finish the shape, and less help as the week goes on.
2. The community side: name a colour, vote on next week's colours, and the winning name in everyone's game.

The gallery banners are 2400×1600 (3:2). README screenshots are in `docs/screens/`.

## Video (under one minute)

https://youtu.be/Re6wbqTdMjc (54 s)

1. Culori's start screen, then the game right in the Reddit feed on a phone.
2. Match the colour.
3. Finish the shape: the wheel gives less away as the week goes on (Monday's lit wheel, Wednesday's fog, Thursday's bare circle, Sunday's single dot).
4. Name one of your colours; the names land in the post's comments with flair, and upvotes decide the crown.
5. Crowned names come back in everyone's game, credited to the player who named them.
6. Vote on next week's colours.
