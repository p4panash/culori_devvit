# Naming (N0)

> **Decision (12 Nov): Culori**, Romanian for *colours*, /kuˈlorʲ/ (koo-LOHR). Chosen knowingly despite the "culo" giggle in Spanish and Italian. Public subreddit **r/Culori** (private until launch); dev subreddit **r/Culori_dev**. App slug: `culori` (`culori-game` as fallback), created from the CLI in M0.

Brief: PLAN.md §6.1. Target feel: short and catchy, like Syllo (a coined two-syllable word that ends in a vowel and is easy to say: "have you done today's …?").

**How I checked (12 Nov).** App Store: the iTunes Search API, looking for exact-name apps and for games containing the name. Web: one search for "<name> game" each on the leading candidates. **Not yet checked:** subreddit availability (reddit.com blocks lookups from the agent's machine) and Google Play. Both are still to do on the shortlist.

## Candidates

| # | Name | Reasoning | Check result |
|---|---|---|---|
| 1 | **Chordo** | A chord is three things here: a musical harmony, the line joining two points on a circle (every shape in the game is made of chords of the hue ring), and the sound a completed shape plays (§5.2). Has Syllo's -o ending | Clean: no app or game found |
| 2 | **Storey** | The tower grows one storey a day; also a pun on "story" | Clean. US players may read it as a misspelling, and it says nothing about colour |
| 3 | **Swatcho** | Swatch plus -o. Says colour straight away, sounds playful | Clean. Faint echo of the Swatch trademark |
| 4 | **Spoke** | Spokes of the wheel; also "spoke" as in named, the colour-naming loop | Only non-game apps. A common word, so the subreddit may be taken |
| 5 | **Triado** | Triad plus -o | Clean, but ties the name to one shape |
| 6 | **Tintra** | Tint plus -tra | Clean, but the meaning is weak |
| 7 | **Squint** | What you do to tell two close colours apart. Playful | A pixel movie-quiz game called Squint exists |
| 8 | **Mottle** | Patchy colour | Clean, but unpleasant associations (mottled skin) |
| 9 | Tondo | A round painting; the wheel | **Out:** "tondo!" is a ring-and-coloured-bars rhythm game |
| 10 | Dapple | Dappled light through the tower's windows | **Out:** Dapple, a 2009 colour-mixing puzzle game |
| 11 | Gamut | The range of colours; "run the gamut" | **Out:** "Gamut – Daily Color Hunt" game |
| 12 | Tinct | Tincture | **Out:** "Tinct – Think in Color" game |
| 13 | Tinto | Dyed (Italian) | **Out:** "Tinto: Personal Color Wheel" app |
| 14 | Tinge | A hint of colour, the thing you're spotting | "Tinge – Color Palette" app. Crowded |
| 15 | Speckle | Flecks of colour | **Out:** "SPECKLE: Chill Puzzle Game" |
| 16 | Inkling | Ink (plates and printing) plus a hunch (judging by eye) | **Out:** Splatoon's Inklings (Nintendo) |
| 17 | Rondo | A round form; themes that return, like the review rounds | Several games called Rondo |
| 18 | Tonic | Tone, plus the tonic chord | Music-theory and chord apps. Generic |
| 19 | Primer | Undercoat paint, plus a first lesson (the game teaches harmonies) | "Primer: Skin, Color & Style" app. Generic |
| 20 | Nuance | French for "shade of colour" | Nuance (Microsoft) trademark in software |

Also screened and dropped: Tessera, Hexo, Orbo and Prismo (all existing games), Lumio, Facet, Glint, Plato.

## Shortlist

1. **Chordo**, the recommendation. The only candidate whose meaning covers the game's core mechanic (shapes on a ring), its theme (harmony) and its feedback (the chord sound), and nothing came up when searching for it. Risk: heard aloud it could be spelled "Cordo". Owning both subreddits fixes that.
2. **Storey**. Strongest tie to the streak and tower, but no colour meaning.
3. **Swatcho**. Most obviously a colour game. Slightly novelty-sounding.
4. **Spoke**. Good double meaning, but the most likely to be taken on Reddit.
5. **Squint**. The most fun to say, but there's a name clash with an existing game.

## Round 2 (12 Nov): Romanian first, then other Romance languages

Your feedback: none of round 1 sounded right. You want the name to reflect colour theory and picking colours, sound a little fancy, and ideally be Romanian (the game's origin) while staying easy for Americans to say. The tower is dropped from the design.

| Name | Language, meaning | Said as | Check result |
|---|---|---|---|
| **Nuanța** | ro. *shade, nuance*. The exact skill the game tests | noo-AHN-tsa (Americans will say noo-AHN-ta, which is fine) | **Clean**: App Store and web |
| **Tenta** | ro. *tint, hue* | TEN-ta | Only a notifications app. The card game *Tentacolor* is close but not a clash |
| **Culori** | ro. *colours* | koo-LOR-ee | No game. A popular JavaScript colour library is called `culori`, which adds search noise |
| **Curcubeu** | ro. *rainbow* | koor-koo-BEH-oo | Clean, but Americans won't be able to spell it |
| **Ochi** | ro. *eye*: picking by eye | OH-kee | Only a website-blocker app |
| **Voroneț** | ro. The monastery famous for *Voroneț blue*, a pigment known worldwide | vo-ro-NETS | Clean, but it's a religious UNESCO site, so it's a sensitive choice for a game |
| Matiz | es. *shade* | ma-TEES | Clean on the App Store; also a Daewoo/Chevrolet car |
| Sfumato | it. Leonardo's soft blending | sfoo-MAH-to | A wallpaper app. Fancy, but it means blending, not picking |
| Nuancier | fr. *colour fan deck* | noo-ahn-SYAY | Clean, but hard to say |
| Tinta | es./it. *dye, tint* | TEEN-ta | **Out:** "Tinta: Color Logic Puzzle" game |

**Recommendation: Nuanța** (written *Nuanta* where diacritics won't fit: slug, subreddit). It means the thing the game measures, it sounds Italian-elegant to an American ear but is plainly Romanian, and it's still unclaimed. The Romanian origin goes in the README and the field guide ("*nuanță*, Romanian for shade"). Runner-up: **Tenta**, which is shorter and closer to Syllo's feel.

## Still to check for the pick

- [ ] reddit.com/r/<name> is free (also check the misspelling, e.g. r/Cordo)
- [ ] Google Play search
- [ ] Devvit app slug: the `@devvit/protos` app-info schema calls the slug "unique, immutable … URL-safe chars", which confirms it is fixed once created. The length limit is not documented. The CLI will report it in M0
- [ ] Trademark: a quick USPTO search on the pick
