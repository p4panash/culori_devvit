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
- App listing: https://developers.reddit.com/apps/culori-game
- Source code: https://github.com/p4panash/culori_devvit
- Original game (port source): https://github.com/p4panash/chromatic-valley

## Built with

devvit, devvit-web, reddit, react, typescript, hono, trpc, redis, vite, vitest, playwright, oklab, web-audio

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
- **The week is a difficulty curve.** Monday has three chips and a fully lit wheel. Through the week there are four chips, and the wheel fades to fog, then to bare dots, then to nothing but the shape. Each day has its own shape, taught in round 5 and tested in the last three rounds. Sunday's finale is the hardest round of the week and pays **+500**.
- **Score.** 100 a round plus up to 50 for speed. Right answers in a row build a multiplier up to ×2, and the finale counts double. Leaderboards cover today, this week and all time, plus one for crowned namers.

**The community part is where Reddit comes in:**

- **Name a colour, win a crown.** After your run, a spin picks one of the colours you got right, and you name it. Your name is posted as a comment on the plate, and the name with the most upvotes at the next rollover is crowned. Crowned colours come back in later plates as "Match this colour: *Weathered Driftwood*, named by u/…", and they're kept in a **Named colours** book.
- **Vote for next week's colours.** From Thursday to Sunday a vote post picks the colour theme (Sunflower, Sea Glass, 80s Pop and others) for the next Monday to Thursday.
- **Flair you earn.** Opt in, and the app sets subreddit flair for 10-, 30- and 100-day streaks and for each Sunday plate you beat.
- **Comment your score** posts your score line, with an optional message, to the plate's thread as you. The share button makes an image of your sixteen colours.

**Comfort and access.** It plays inline in the feed first, with an optional full screen. Logged-out players can play, and their run is kept and saved to their account after login. Keys 1–4 pick chips on a computer. Reduced-motion devices get simple fades. All text meets WCAG 4.5:1 contrast in light and dark mode. There's an unscored **Free play** that gets harder as you get answers right.

### How I built it

Culori is a Devvit Web app: a React 19 client in the post (plain CSS on design tokens, no UI library), a Hono + tRPC server, and Redis for plates, runs, boards, names and votes. Scheduled jobs post the daily plate, pin it, close the naming at rollover, and lock the weekly vote.

The core is a **plate generator with built-in calibration**:

1. Every plate is generated ahead from a seed and checked in **OKLab/OKLCH**, so "a bit lighter" means the same to the game as to your eye.
2. Each round's distractors are solved against a **simulated player** with perceptual noise, so every round lands near a target success rate (about 85% on Monday's finale, 55% on Sunday's), and chip spacing never gives away where the answer is.
3. A validator replays every plate before it's posted: the right answer is unique, colours stay in gamut, and the day has hue variety.
4. Each Sunday the simulated player is **refitted from real players' answers** from the past week, so next week's plates follow how the community actually plays.

I tested with Vitest (about 370 tests: engine, scoring, server routes with an in-memory Redis) and a local harness that plays whole plates in headless Chromium at six screen sizes. It fails the build on page scroll, text under 14 px, labels that wrap, or header parts that overlap.

### Challenges I ran into

- **Fair difficulty is hard to fake.** Early plates leaked the answer through chip spacing: the odd one out was the right one. I rewrote the solver to average over every answer position. Play-testers then found it too easy and too short, so I moved from 12 to 16 rounds, ramped the match rounds through the week, and narrowed the colour families.
- **Numbers mean nothing to players.** "Off by ΔE 8" was my first miss message. Testers ignored it. Splitting the difference along OKLab's lightness and opponent axes gave plain words people use.
- **Sixteen progress pips, a four-digit score and a clock on a 360 px phone, inline.** The header measures itself and picks the first layout that fits, and it never changes layout part way through a run.
- **Making naming worth doing.** A blank "name this colour" box got no takers. A spin that hands you one of *your* colours, one text box, and the crown going to the most-upvoted comment turned it into something people do.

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

Evidence: the repo's first commit is the unmodified Devvit template; the `port-baseline` tag adds only planning docs. Since that tag there are 111 commits and about 43,000 lines added across 240 files, all made between 12 November and 8 December 2026.

---

## Image gallery captions

1. The start screen: today's plate and yesterday's crowned colour.
2. Finish the shape: a triangle on a lit colour wheel early in the week.
3. A miss explains itself: "A bit lighter".
4. Sunday: the same kind of shape on a bare circle.
5. The result: your sixteen colours, the Sunday bonus, and what to do next.

Screenshots are in `docs/screens/`.

## Video (under one minute)

| Time | Show | Voice-over or caption |
|---|---|---|
| 0–5 s | The r/Culori feed, scroll to today's plate, tap Play | "A new plate of colours every day, right in your feed." |
| 5–15 s | Two quick match rounds, one miss with "A bit lighter" | "Match the colour. Miss, and it tells you why." |
| 15–25 s | A shape round on Monday's lit wheel, then the same shape on Sunday's bare circle | "Finish the shape. Easy on Monday, bare by Sunday." |
| 25–35 s | The result card, then Name a colour: spin, type a name, the comment appears | "Then name one of your colours. The top-voted name gets the crown." |
| 35–45 s | A later plate: "Match this colour: *name*, named by u/…"; the Named colours book | "Crowned colours come back, with your name on them." |
| 45–55 s | The vote post, then flair next to a username in the comments | "Vote on next week's colours. Earn flair for your streak." |
| 55–60 s | Logo on floating colours, "r/Culori" | "Culori. How many can you match?" |

Load the demo data on r/Culori_dev before recording (mod menu, "Load demo data") so the boards, names and flair look like a season in.
