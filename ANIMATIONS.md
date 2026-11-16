# Animations: Chromatic Valley → Culori (16 Nov 2026)

Write-up for M7b (PLAN §9.36). Source: `p4panash/chromatic-valley` at the port baseline `5d2801f`, `src/components/` and `src/hooks/useHaptics.ts`. Nothing here is built yet; see "Why not built" at the end.

## 1. What Chromatic Valley does

Everything uses Reanimated (`withTiming`, `withSpring`, `withSequence`, `withDelay`, `withRepeat`). Springs are given as damping/stiffness. The nearest CSS equivalent is in brackets.

| Component | What moves | Duration and easing | When |
|---|---|---|---|
| `ColorButton`, entrance | scale 0.8 → 1, opacity 0 → 1, translateY 15 → 0, staggered 100 ms per chip | scale spring d12 s180, Y spring d14 s160 (≈ 350 ms, slight overshoot: `cubic-bezier(.3,1.3,.5,1)`); opacity 250 ms ease-out | Each new round |
| `ColorButton`, press | scale down on press-in, back on release | spring (≈ 120 ms) | Touch down/up |
| `ColorButton`, correct | pulse scale 1 → 1.12 (120 ms ease-out) → 1.05 → 1 (two springs, ≈ 400 ms); glow 0 → 0.8 (150 ms) → 0.3 (400 ms); ring scale 0 → 1.4 (300 ms ease-out) → 1.5 (200 ms); shadow dips 0.5 then springs back | ≈ 550 ms total | Right answer picked |
| `ColorButton`, wrong | shake X −8, 8, −6, 6, −4, 4, 0 px, 40 ms each (280 ms); red overlay 0.4 (100 ms) → 0.15 (300 ms); shadow press 0.3 then spring back after 200 ms | ≈ 450 ms | Wrong chip picked |
| `ColorButton`, reveal | ring fades in 150 ms, then pulses 0.8 ↔ 1 at 500 ms, with a scale pulse | Loops until next round | After a miss, on the right chip |
| `Feedback` | Word ("Perfect" / "Miss") pops in; 12 particles burst out radially (60–100 px right, 40–70 px wrong), staggered 15 ms, spring scale, 500 / 400 ms ease-out cubic travel, rotate 360° / 180°, fade 200 ms; 6 sparkles spring to 1.2 then shrink 300 ms | ≈ 700 ms | Every pick |
| `TargetColor` | Drop shadow under the target breathes: scaleX 1 ↔ 0.9 | 1,000 ms ease-in-out, repeat forever | Always |
| `StreakCelebration` | Confetti (varied shapes) with 2-D and 3-D spin, 900 ms travel (X ease-out cubic, Y ease-in quad = gravity), 1,100 ms spin, 400 ms fade; rings spring to 1.5 then shrink 600 ms; stars | ≈ 1.5 s | Streak milestones |
| `BackgroundShapes` | Soft shapes fade in (1 s), then float ±Y and drift ±X forever, sine easing | 4–7 s per leg | Always, behind the game |
| `HarmonyPalette` | Unlocked swatches breathe scale 1 ↔ 1.04 | `timing.breathe`, bezier(.4,0,.2,1) | Menu / palette screen |
| `Timer` | Under 25%: opacity pulse 1 ↔ 0.5 every 200 ms plus glow; under 50%: slow pulse 0.7 at 400 ms | Repeat | Countdown low |
| Haptics (`useHaptics`) | Light impact on tap; success notification on right; error notification on wrong; medium and warning exist | — | `GameScreen`: success / error per pick, light on press |

## 2. What Culori does now

Culori already has a restrained, Lantern-styled motion set in `src/client/styles/game.css` and `ui/motion.ts`:

- Round entry 420 ms (200 ms reduced); the clock starts after it.
- Pick: the chip dips (`scale`, 140 ms) and a disc flies to the target or ring (300 ms).
- Match feedback holds 700 ms right / 1,400 ms wrong; harmony 1,200 / 2,200. The round clock is stopped throughout.
- `ripple` 600 ms on the target, `swell` 420 ms, `reveal-open` 300 ms on a miss, `name-tag` 240 ms.
- Header: `pip-pop` 380 ms, `roll-up` 320 ms on the score.
- Result card: `win-light` 420 ms staggered, `sticker-in` 360 ms.
- Panels and menus slide in (180–300 ms); the boot dot breathes.
- Reduced motion: a block in `game.css` (line ~1679) turns these into fades or nothing.
- **Missing compared with CV:** no staggered chip entrance with overshoot, no press-down, no shake on a miss, no burst or celebration, no looping reveal pulse, no multiplier or streak beat, no ambient motion, and no haptics (`navigator.vibrate` doesn't appear in the client).

## 3. What to port, ranked

Ranked by value in a 512 px inline view. "Time added" means time per round added to wall-clock run time. The round clock stays stopped during feedback, so scores don't change.

| # | Item | CSS sketch | Reduced motion | Time added |
|---|---|---|---|---|
| 1 | **Correct beat**: chip pulse 1 → 1.12 → 1 plus an expanding ring and glow behind the chip, then a short burst of 8 dots in the goal's colour from the target | `@keyframes chip-right { 0% {scale:1} 25% {scale:1.12} 60% {scale:.98} 100% {scale:1} }` 450 ms `cubic-bezier(.3,1.4,.5,1)`; ring is a `::after` with `scale` 0 → 1.5 and `opacity` .6 → 0, 500 ms ease-out; dots are 8 absolutely placed spans with `--dx/--dy` custom properties, `translate` 0 → var, 450 ms ease-out, 15 ms stagger | Ring fades in and out in place (opacity only, 300 ms); no burst, no scale | +0 to +150 ms: it fits the existing 700 ms hold. Raise `match.right` to 850 ms if the burst feels cut off |
| 2 | **Miss beat**: horizontal shake of the picked chip, then the right chip's ring pulses until the round ends | `@keyframes shake` with −6, 6, −4, 4, −2, 0 px, 240 ms linear; reveal ring `opacity` .7 ↔ 1, 500 ms ease-in-out, `alternate infinite` | No shake: the picked chip dims to .5 opacity. The reveal ring is static | 0: fits the 1,400 ms hold |
| 3 | **Multiplier / streak pulse** in the header: on each correct answer the ×1.3 chip scales 1 → 1.18 → 1; at ×1.5 and ×2.0 a one-off ring and a colour flash. This is the cheap stand-in for `StreakCelebration` | 300 ms `cubic-bezier(.3,1.5,.5,1)` on `.mult`; milestone ring 600 ms | Number change only, with a 150 ms colour fade | 0 (runs during the existing hold) |
| 4 | **Staggered chip entrance with overshoot**: each chip from scale .85 / Y +10 px / opacity 0, 60 ms stagger | Inside the existing 420 ms entry: 300 ms each, `cubic-bezier(.3,1.3,.5,1)`, `animation-delay: calc(var(--i) * 60ms)` | Existing 200 ms fade, no stagger | 0 if the stagger fits the 420 ms entry (4 × 60 + 300 = 540 ms), so either use 40 ms or accept about +120 ms |
| 5 | **Press feedback**: `:active` scale .94, 80 ms; release spring back 160 ms | `transition: scale 80ms ease-out` (Culori already has an 80 ms `scale` transition on one element; extend it to chips) | Keep: it isn't motion that triggers vestibular issues, but cap it at scale .97 | 0 |
| 6 | **Haptics**: `navigator.vibrate(10)` on a correct answer, `[20, 40, 20]` on a miss, behind the Sound/feedback toggle | n/a (JS) | Unaffected; honour the toggle. iOS Safari and the Reddit iOS app ignore `vibrate`, so it works on Android only | 0 |
| 7 | **Target breathe**: the target swatch's shadow breathes, 2 s, ease-in-out, infinite | `@keyframes breathe { to { box-shadow: … smaller } }` | None | 0; but always-on motion in a feed post is distracting, and it fights "colour judgement on a still field", so I'd skip it |
| 8 | **Background shapes, confetti, palette breathe** | — | — | Not recommended inline. They cost paint time on low-end Android in a feed, and the Lantern surround is designed to be neutral (`design/SURROUND.md`). Confetti could suit the result card on a perfect 12/12 or a boss win, once |

**Recommended first build: items 1 and 2** (the feedback beat after each pick, §9.36 step 3), then 3. Together they add about 0–2 s per run at most, all during the stopped clock. That is the kind of time players enjoy rather than wait through. The other way to lengthen runs is to raise the holds: `match.right` 700 → 900 ms adds 2.4 s over 12 rounds.

## 4. Why not built in this session

The brief allows building only if the layout can be checked headless at 288×512, 390×512, 880×512, 320×568 and 390×844. Chromium and Playwright are here, but the run screens need `/api/init` and a plate from the Devvit server. That means `npm run dev` (`devvit playtest`), which the brief forbids, or a local mock of the API that doesn't exist yet. Checking only the static start screen wouldn't cover the chips, header and feedback layers these items touch. So this stops at the write-up.

**To unblock it:** a small `vite` dev harness that serves `inline.html` with a stubbed `/api/*` returning a generated plate (the engine runs in Node). With that, a Playwright script can screenshot mid-round, mid-feedback and the reveal at all five sizes, in both themes and with `reducedMotion: 'reduce'`. About an hour of work; worth doing before M8's UI work too.
