import { describe, expect, test } from 'vitest';
import { isBannedName } from '../server/core/banned';
import {
  ADJECTIVES,
  type Card,
  DECK_VERSION,
  HAND_SIZE,
  NOUNS,
  cardName,
  cardsForName,
  drawHand,
} from './deck';
import { checkName, normaliseName } from './names';

const ALL: readonly string[] = [...ADJECTIVES, ...NOUNS];

/** Reddit's own words: being about Reddit earns nothing (PLAN §9.42). */
// prettier-ignore
const REDDIT_WORDS = [
  'karma', 'upvote', 'downvote', 'snoo', 'subreddit', 'reddit', 'redditor',
  'mod', 'moderator', 'award', 'gold', 'cakeday', 'post', 'comment', 'thread',
  'sub', 'flair', 'repost', 'lurker', 'op',
];

describe('the deck', () => {
  test('about 150 of each kind', () => {
    expect(ADJECTIVES.length).toBeGreaterThanOrEqual(140);
    expect(NOUNS.length).toBeGreaterThanOrEqual(140);
    expect(DECK_VERSION).toBe(1);
  });

  test('no word appears twice, in either list', () => {
    const norms = ALL.map(normaliseName);
    expect(new Set(norms).size).toBe(norms.length);
  });

  test('every word passes the name rules and the banned-word check', () => {
    for (const w of ALL) {
      expect(checkName(w), w).toEqual({
        ok: true,
        name: w,
        norm: normaliseName(w),
      });
      expect(isBannedName(w), w).toBe(false);
    }
  });

  test('no Reddit words', () => {
    for (const w of ALL) {
      expect(REDDIT_WORDS, w).not.toContain(normaliseName(w));
    }
  });

  test('every two-card name passes the name rules and the banned-word check', () => {
    const bad: string[] = [];
    for (const a of ALL) {
      for (const b of ALL) {
        if (a === b) continue;
        const name = `${a} ${b}`;
        const check = checkName(name);
        if (!check.ok || check.name !== name || isBannedName(name))
          bad.push(name);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('hands', () => {
  test('five cards, two or three of each kind, no repeats', () => {
    for (let n = 1; n <= 40; n++) {
      for (const draw of [0, 1]) {
        const hand = drawHand(n, `t2_u${n}`, draw);
        expect(hand).toHaveLength(HAND_SIZE);
        const adjectives = hand.filter((c) => c.kind === 'adj').length;
        expect([2, 3]).toContain(adjectives);
        expect(new Set(hand.map((c) => c.word)).size).toBe(HAND_SIZE);
      }
    }
  });

  test('the same player, plate and draw always get the same hand', () => {
    expect(drawHand(9, 't2_a', 0)).toEqual(drawHand(9, 't2_a', 0));
    expect(drawHand(9, 't2_a', 1)).toEqual(drawHand(9, 't2_a', 1));
    expect(drawHand(9, 't2_a', 0)).not.toEqual(drawHand(9, 't2_b', 0));
    expect(drawHand(9, 't2_a', 0)).not.toEqual(drawHand(10, 't2_a', 0));
  });

  test('the redraw shares no card with the first hand', () => {
    for (let n = 1; n <= 40; n++) {
      const first = new Set(drawHand(n, 't2_x', 0).map((c) => c.word));
      for (const c of drawHand(n, 't2_x', 1))
        expect(first.has(c.word)).toBe(false);
    }
  });

  test('an adjective goes first; two of a kind keep their order', () => {
    const feral: Card = { word: 'Feral', kind: 'adj' };
    const pistachio: Card = { word: 'Pistachio', kind: 'noun' };
    const tuesday: Card = { word: 'Tuesday', kind: 'noun' };
    expect(cardName(feral, pistachio)).toBe('Feral Pistachio');
    expect(cardName(pistachio, feral)).toBe('Feral Pistachio');
    expect(cardName(tuesday, pistachio)).toBe('Tuesday Pistachio');
  });

  test('a card name is accepted only from the hand it was dealt', () => {
    const hand = drawHand(3, 't2_h', 0);
    const [a, b] = hand;
    if (!a || !b) throw new Error('empty hand');
    const name = cardName(a, b);
    expect(cardsForName(name, hand)).not.toBeNull();
    expect(cardsForName(name, drawHand(3, 't2_h', 1))).toBeNull();
    expect(cardsForName('Dusty Plum', hand)).toBeNull();
  });
});
