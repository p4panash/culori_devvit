/**
 * Name Court's word deck (PLAN §9.42). A hand of five cards, two or three
 * of each kind, and two cards make a colour name: "Feral Pistachio",
 * "Cursed Tuesday". Cosy and absurd, internet-flavoured, no Reddit words.
 *
 * Every word was picked to be safe next to any other: no bodies, no food
 * or animals with a known innuendo or slur, no skin-tone colour words, no
 * people, no drugs, no religion or politics. `deck.test.ts` runs each word
 * and every two-card name through the same format and banned-word checks a
 * typed name gets.
 *
 * Versioned like `GENERATOR_VERSION`: a hand is drawn from a seed that
 * carries `DECK_VERSION`, so changing the lists changes every hand. Names
 * already posted keep their text, so old names never change.
 */
import { createRng, shuffle } from './rng';

export const DECK_VERSION = 1;

// prettier-ignore
export const ADJECTIVES = [
  // Soft things
  'Cosy', 'Comfy', 'Snug', 'Toasty', 'Fluffy', 'Fuzzy', 'Squishy', 'Wobbly',
  'Woolly', 'Knitted', 'Quilted', 'Velvety', 'Silky', 'Crumbly', 'Bubbly',
  'Fizzy',
  // Sleep
  'Sleepy', 'Drowsy', 'Dozy', 'Yawning', 'Mellow',
  // Kitchen
  'Soggy', 'Crispy', 'Crunchy', 'Chewy', 'Buttery', 'Toasted', 'Roasted',
  'Melted', 'Frosted', 'Candied', 'Minty', 'Jammy', 'Syrupy', 'Lukewarm',
  'Decaf', 'Caffeinated',
  // Weather
  'Damp', 'Drizzly', 'Foggy', 'Misty', 'Mossy', 'Dusty', 'Rusty', 'Breezy',
  'Stormy', 'Frosty', 'Autumnal', 'Moonlit',
  // Old things
  'Vintage', 'Retro', 'Ancient', 'Faded', 'Thrifted', 'Overdue', 'Forgotten',
  'Lost', 'Lonely', 'Wistful', 'Nostalgic',
  // Spooky
  'Haunted', 'Cursed', 'Blessed', 'Enchanted', 'Forbidden', 'Spooky',
  'Uncanny', 'Ominous', 'Mysterious', 'Suspicious', 'Sentient',
  // Size
  'Smol', 'Chonky', 'Tiny', 'Giant', 'Mighty',
  // Temperament
  'Humble', 'Polite', 'Shy', 'Bashful', 'Brave', 'Plucky', 'Feisty', 'Feral',
  'Rogue', 'Sneaky', 'Chaotic', 'Gentle', 'Lazy', 'Jolly', 'Cheeky', 'Grumpy',
  'Moody', 'Dreamy', 'Smug', 'Dramatic', 'Petty', 'Fancy', 'Posh', 'Dapper',
  'Unbothered', 'Emotional', 'Confused', 'Startled', 'Bewildered',
  'Flustered', 'Frazzled', 'Baffled', 'Puzzled',
  // Odd
  'Silly', 'Goofy', 'Wacky', 'Zany', 'Daft', 'Absurd', 'Peculiar', 'Curious',
  'Whimsical', 'Quirky', 'Odd', 'Wonky', 'Lopsided', 'Wiggly', 'Squiggly',
  'Bendy', 'Prickly', 'Questionable',
  // Shine and sky
  'Sparkly', 'Glittery', 'Shiny', 'Glowing', 'Twinkly', 'Cosmic', 'Lunar',
  'Solar', 'Stellar', 'Galactic', 'Celestial',
  // Online
  'Electric', 'Analog', 'Digital', 'Pixelated', 'Glitchy', 'Buffering',
  'Offline', 'Iconic', 'Legendary', 'Mythical', 'Zippy', 'Sluggish',
] as const;

// prettier-ignore
export const NOUNS = [
  // Creatures
  'Capybara', 'Axolotl', 'Hedgehog', 'Badger', 'Wombat', 'Possum', 'Raccoon',
  'Ferret', 'Hamster', 'Sloth', 'Koala', 'Panda', 'Tortoise', 'Doggo', 'Cat',
  'Fox', 'Alpaca', 'Moose', 'Goat', 'Penguin', 'Puffin', 'Pelican',
  'Flamingo', 'Seagull', 'Raven', 'Magpie', 'Pigeon', 'Goose', 'Duck', 'Owl',
  'Moth', 'Bee', 'Snail', 'Toad', 'Lobster', 'Squid', 'Octopus', 'Jellyfish',
  'Narwhal', 'Walrus',
  // Kitchen
  'Toast', 'Biscuit', 'Pancake', 'Waffle', 'Porridge', 'Soup', 'Custard',
  'Pudding', 'Scone', 'Crumb', 'Toffee', 'Marmalade', 'Jam', 'Gravy',
  'Crouton', 'Noodle', 'Potato', 'Turnip', 'Parsnip', 'Pumpkin', 'Pistachio',
  'Sprout', 'Bean', 'Cabbage', 'Butter', 'Cheddar', 'Latte', 'Espresso',
  'Teapot', 'Kettle', 'Teacup', 'Mug', 'Teaspoon', 'Whisk', 'Toaster',
  // House
  'Candle', 'Lantern', 'Blanket', 'Pillow', 'Cardigan', 'Mitten', 'Slipper',
  'Sock', 'Wellies', 'Umbrella', 'Hammock', 'Bookmark', 'Postcard', 'Crayon',
  'Pencil', 'Sticker', 'Doodle', 'Puzzle', 'Marble', 'Button', 'Lamp',
  'Nightlight', 'Lighthouse', 'Cottage', 'Greenhouse',
  // Outside
  'Puddle', 'Moss', 'Mushroom', 'Toadstool', 'Pinecone', 'Leaf', 'Cloud',
  'Breeze', 'Sunbeam', 'Moonbeam', 'Comet', 'Nebula', 'Galaxy', 'Eclipse',
  // Time
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  'Sunday', 'Teatime', 'Nap',
  // Folk
  'Gremlin', 'Wizard', 'Ghost', 'Cryptid', 'Yeti', 'Dragon', 'Unicorn',
  'Gnome', 'Troll',
  // Goings-on
  'Vibes', 'Lore', 'Sidequest', 'Glitch', 'Wifi', 'Chaos', 'Gossip',
  'Nonsense', 'Mischief', 'Shenanigans', 'Kerfuffle', 'Hullabaloo', 'Ruckus',
  'Malarkey', 'Snack', 'Crisis', 'Menace', 'Situation',
] as const;

export type CardKind = 'adj' | 'noun';
export type Card = { word: string; kind: CardKind };

/** Cards in a hand: two or three of each kind (PLAN §9.42). */
export const HAND_SIZE = 5;
/** A hand can be swapped once: draw 0, then draw 1. */
export const DRAWS = 2;

const CARDS: Record<CardKind, readonly string[]> = {
  adj: ADJECTIVES,
  noun: NOUNS,
};

/**
 * One player's hand for one plate. The same player, plate and draw always
 * get the same five cards, so a reload can't deal a new hand. The redraw
 * (draw 1) never repeats a card from draw 0.
 */
export const drawHand = (
  plate: number,
  userId: string,
  draw: number
): Card[] => {
  const dealt = new Set<string>();
  let hand: Card[] = [];
  for (let d = 0; d <= draw; d++) {
    const rng = createRng(`deck:v${DECK_VERSION}:${plate}:${userId}:${d}`);
    const adjectives = rng() < 0.5 ? 2 : 3;
    const take = (kind: CardKind, count: number): Card[] =>
      shuffle(
        rng,
        CARDS[kind].filter((w) => !dealt.has(w))
      )
        .slice(0, count)
        .map((word) => ({ word, kind }));
    hand = shuffle(rng, [
      ...take('adj', adjectives),
      ...take('noun', HAND_SIZE - adjectives),
    ]);
    for (const c of hand) dealt.add(c.word);
  }
  return hand;
};

/**
 * The name two cards make. An adjective goes first whichever was tapped
 * first ("Feral Pistachio"); two of a kind keep the order they were tapped.
 */
export const cardName = (first: Card, second: Card): string =>
  first.kind === 'noun' && second.kind === 'adj'
    ? `${second.word} ${first.word}`
    : `${first.word} ${second.word}`;

/**
 * The two cards of `hand` that make `name`, or null. The server uses it to
 * accept a card name only from the player's own hand.
 */
export const cardsForName = (
  name: string,
  hand: readonly Card[]
): [Card, Card] | null => {
  for (const a of hand) {
    for (const b of hand) {
      if (a !== b && cardName(a, b) === name) return [a, b];
    }
  }
  return null;
};
