# Culori

**A new plate of colours every day on [r/Culori](https://www.reddit.com/r/Culori/). How many can you match?**

Culori (Romanian for "colours", said *koo-LOR*) is a daily colour game that you play right in your Reddit feed. Everyone gets the same sixteen rounds each day, called the day's *plate*. A run takes a minute or two, and you can compare your score with everyone who played the same plate.

**[Play today's plate on r/Culori](https://www.reddit.com/r/Culori/)** · Built for Reddit's Game of the Day hackathon on the [Developer Platform](https://developers.reddit.com/)

<p align="center">
  <img src="docs/screens/start.jpg" width="19%" alt="The start screen: the word Culori among floating colour dots, today's plate number, yesterday's crowned colour name and a Play button">
  <img src="docs/screens/shape.jpg" width="19%" alt="A shape round: a triangle on a lit colour wheel with one empty corner and four colour chips below">
  <img src="docs/screens/miss.jpg" width="19%" alt="A missed match: the screen splits into Target, Bronze, and Yours, Carrot, with the hint A bit lighter">
  <img src="docs/screens/shape-late.jpg" width="19%" alt="The Sunday plate: the same kind of triangle on a bare grey circle, with no colours on the wheel to help">
  <img src="docs/screens/result.jpg" width="19%" alt="The result card: a four by four grid of the colours played, the score, the streak, the Sunday bonus and buttons to name a colour, vote and comment">
</p>

## How to play

Open today's plate post on r/Culori and tap **Play**. There are two kinds of round.

**Match the colour.** A colour fills the screen. Tap the chip below it that is the same colour. Some are easy. Others differ only by a touch of warmth or brightness.

**Finish the shape.** A colour wheel shows a shape, such as a line, a triangle or a square, with one corner empty. Pick the chip whose colour belongs in that corner. The shapes are the classic colour harmonies:

| Shape | What it means |
|---|---|
| Bridge | The opposite colour, half a turn around the wheel |
| Triangle | Three colours a third of a turn apart |
| Square | Four colours a quarter turn apart |
| Fan | Neighbouring colours, an eighth of a turn apart |

If you get one wrong, the game shows you the right chip and how your pick differed (for example "a bit lighter"). That way every miss teaches you something.

## Scoring

- A right answer scores **100 points**, plus up to **50 more** for answering quickly (full bonus within 5 seconds).
- Right answers in a row build a **multiplier**, from ×1.0 up to ×2.0. A miss resets it.
- The **16th round is the finale** and counts double.
- A perfect run scores 4,275 points.

The leaderboards rank today, this week and all time (by total points). There is also one for the players whose colour names were crowned.

## The week

The plates get harder from Monday to Sunday:

- **Monday** has three chips per round and a fully lit wheel.
- **During the week** there are four chips. The wheel fades to a fog, then to bare dots, and the colours sit closer together.
- **Sunday** brings the hardest finale of the week. Get it right for a **+500** bonus.

Each day has a shape of its own, which round 5 teaches and the last three rounds test. The other three shapes each appear once in between.

## Play every day

- **Streak.** Finish a plate before the next one arrives at **05:00 UTC** (midnight on the US East Coast) to keep your streak going.
- **Old plates.** You can still play them for fun from their posts, but they don't count on the leaderboards or toward your streak.
- **Free play.** For as many rounds as you like, with no score and no clock, tap **Free play** on the start screen or after your run. It gets harder as you get answers right and eases off after a miss.

## The community

- **Name a colour, win a crown.** After your run, a spin picks one of the colours you got right, and you give it a name. Your name is posted as a comment. The name with the most upvotes at the next 05:00 UTC wins the crown.
- **Named colours.** Every crowned name is kept in **Named colours** (in the menu), along with who named it. Crowned colours come back in later plates: "Match this colour", with the colour's name and who named it.
- **Vote for next week's colours.** From Thursday to Sunday you can vote on a colour theme for the following Monday to Thursday.
- **Flair.** Earn a flair next to your name on r/Culori for streaks of 10, 30 and 100 days and for each Sunday plate you get right. It's optional: you're asked once, and you can turn it off in the menu.

## Comfort and access

- **Sound.** There's a short chime for a right answer and a soft tone for a miss. Turn it on and off with the speaker button at the top, or with Sound in the menu (☰) when the post is narrow.
- **Full screen.** Tap the arrows at the top to play full screen.
- **Keyboard.** On a computer, keys 1–4 pick a chip.
- **Reduced motion.** If your device asks for less motion, the game uses simple fades instead of animations.
- **Contrast.** All text meets WCAG contrast (4.5:1) in both light and dark themes.

## Fair by design

Every plate is generated ahead of time, checked in a perceptual colour space (OKLab), and played through by a simulated player before it is posted, so each round is solvable and lands near its intended difficulty. Each Sunday the simulated player is adjusted to match how real players did that week.

## Credits

Culori is a port of my earlier game [chromatic-valley](https://github.com/p4panash/chromatic-valley) (React Native), rebuilt for Reddit's Developer Platform for the Reddit Game of the Day hackathon. [`PORTING.md`](PORTING.md) records what came from the original and what is new.

---

## For developers

Built with [Devvit Web](https://developers.reddit.com/) 0.15: a React 19 client in the post, a Hono server, and Redis for plates, runs, leaderboards and names. The design notes and every decision are in [`PLAN.md`](PLAN.md).

| Command | What it does |
|---|---|
| `npm run dev` | Playtest on a test subreddit |
| `npm run deploy` | Type-check, lint, then upload a new version |
| `npm test` | Run the test suite |
| `npm run type-check` / `npm run lint` | Check types / lint |
| `npm run build` then `npm run harness` | Play the game locally against a fake server at `localhost:5199` (no Reddit needed) |
| `npm run plates:preview` | HTML contact sheet of upcoming plates |
| `npm run calib:compare` | Compare plates under two simulated players |
| `NODE_PATH=$(npm root -g) npm run layout:check` | Play the game in a headless browser at six sizes and check its layout |
