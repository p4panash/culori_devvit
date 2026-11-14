/**
 * Banned words for colour names (PLAN §2.7), from `@2toad/profanity`'s lists
 * in all twelve of its languages. Whole words only: substring matching
 * flags "Cumin", "Peacock" and "Grape". Names are letters only by then
 * (`checkName`), so there is no leetspeak to decode. Whatever slips through
 * is still a Reddit comment, open to reports, removal and AutoModerator.
 */
import { Profanity, profaneWords } from '@2toad/profanity';

const filter = new Profanity({
  languages: [...profaneWords.keys()],
  wholeWord: true,
});

const stripAccents = (s: string): string =>
  s.normalize('NFKD').replace(/\p{M}/gu, '');

export const isBannedName = (name: string): boolean => {
  const plain = stripAccents(name);
  // Joined, so "F Uck" or "Fu-ck" is checked as one word too.
  const joined = plain.replace(/[^\p{L}]/gu, '');
  return [name, plain, joined].some((t) => filter.exists(t));
};
