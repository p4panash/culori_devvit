import { describe, expect, test } from 'vitest';
import { NAME_ERRORS, checkName, nameCommentText, normaliseName } from './names';

const err = (raw: string) => {
  const r = checkName(raw);
  return r.ok ? null : NAME_ERRORS[r.error];
};

describe('checkName', () => {
  test('accepts plain colour names, tidied', () => {
    expect(checkName('  Dusty   Plum ')).toEqual({ ok: true, name: 'Dusty Plum', norm: 'dustyplum' });
    expect(checkName('Robin’s-egg Blue').ok).toBe(true);
    expect(checkName('Bleu de Prusse').ok).toBe(true);
    expect(checkName('Ox').ok).toBe(true);
  });
  test('length: 2 to 24', () => {
    expect(err('A')).toBe('Use 2 to 24 letters.');
    expect(err('Extraordinarily Long Names')).toBe('Use 2 to 24 letters.');
  });
  test('nothing typed, or a word the keyboard never handed over', () => {
    expect(err('')).toBe('The name did not come through. Tap space after it, then Comment.');
    expect(err('   ')).toBe('The name did not come through. Tap space after it, then Comment.');
  });
  test('letters, spaces, hyphens and apostrophes only', () => {
    expect(err('Plum 2')).toBe('Letters, spaces, hyphens and apostrophes only.');
    expect(err('u/someone')).toBe('Letters, spaces, hyphens and apostrophes only.');
    expect(err('plum.com')).toBe('Letters, spaces, hyphens and apostrophes only.');
    expect(err('Plum--Red')).toBe('Letters, spaces, hyphens and apostrophes only.');
    expect(err("-Plum")).toBe('Letters, spaces, hyphens and apostrophes only.');
  });
  test('three words at most; hyphenated words count once', () => {
    expect(err('One Two Three Four')).toBe('Three words at most.');
    expect(checkName('Blue-grey Morning Mist').ok).toBe(true);
  });
});

test('duplicates normalise case, accents and separators', () => {
  expect(normaliseName('Dusty Plum')).toBe(normaliseName('dusty-plum'));
  expect(normaliseName('Dústy plum')).toBe('dustyplum');
});

test('the comment text: the name, then round, hex and what it is called now', () => {
  expect(nameCommentText('Dusty Plum', '#a1b2c3', 7)).toBe('**Dusty Plum**\n\nRound 7 · #A1B2C3');
  expect(nameCommentText('Dusty Plum', '#a1b2c3', 7, { name: 'Moss', how: 'named' })).toBe(
    '**Dusty Plum**\n\nRound 7 · #A1B2C3 · now Moss'
  );
  expect(nameCommentText('Dusty Plum', '#a1b2c3', 7, { name: 'Moss', how: 'near' })).toBe(
    '**Dusty Plum**\n\nRound 7 · #A1B2C3 · ≈ Moss'
  );
  expect(nameCommentText('Dusty Plum', '#a1b2c3', 7, { name: 'Old Brass', how: 'crowned' })).toBe(
    '**Dusty Plum**\n\nRound 7 · #A1B2C3 · crown: Old Brass'
  );
});
