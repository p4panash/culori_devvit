import { expect, test } from 'vitest';
import { isBannedName } from './banned';

test('colour words that contain a bad word still pass', () => {
  for (const ok of ['Cumin', 'Peacock', 'Grape', 'Assam Tea', 'Analog Blue', 'Cocktail Pink', 'Spice', 'Sussex Green', 'Dusty Plum']) {
    expect(isBannedName(ok), ok).toBe(false);
  }
});

test('profanity is caught in several languages, spaced or accented', () => {
  for (const bad of ['Fuck', 'Fucking Teal', 'F Uck', 'Fú-ck', 'Merde', 'Puta Roja']) {
    expect(isBannedName(bad), bad).toBe(true);
  }
});
