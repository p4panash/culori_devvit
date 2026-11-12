# Porting record

Culori is a port of my own game, **chromatic-valley**, an Expo/React Native app, to Devvit Web for Reddit's Game of the Day hackathon (Nov–Dec 2026).

## Source

- Original repo (public): https://github.com/p4panash/chromatic-valley
- Port baseline: commit [`5d2801f71f6a579173b2e704a7a37edd8e2a1ac9`](https://github.com/p4panash/chromatic-valley/tree/5d2801f71f6a579173b2e704a7a37edd8e2a1ac9) (last commit 2026-01-21). The original repo is not modified.
- Template: [`reddit/devvit-template-react@d6ca73a`](https://github.com/reddit/devvit-template-react/commit/d6ca73ab2a60b6721920e44cc3889ce6419cc789), imported unmodified as this repo's first commit.

## Trail in this repo

| Ref | Contents |
|---|---|
| first commit | The React template, byte-for-byte |
| `port-baseline` tag | Template plus planning docs (`PLAN.md`, `COMPETITORS.md`, `NAMING.md`). No game code yet |
| after the tag | Everything here is hackathon work |

Original code is not copied into this repo. Each ported file is rewritten or adapted from the original at the baseline commit above; the map below records where each piece went. At submission this file gets the output of `git diff --stat port-baseline..HEAD`.

## File map

See `PLAN.md` §4.2. Each row moves into this table as it's ported (original path → new path, status, what changed).

| Original (`chromatic-valley@5d2801f`) | New | Status | Change |
|---|---|---|---|

## Change log after launch

Daily notes from 23 Nov 2026: calibration changes, fixes, tuning.
