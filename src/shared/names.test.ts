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
    expect(err('')).toBe('Use 2 to 24 letters.');
    expect(err('Extraordinarily Long Names')).toBe('Use 2 to 24 letters.');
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

test('the comment text', () => {
  expect(nameCommentText('Dusty Plum', 'Plate № 14', '#a1b2c3', 7)).toBe(
    'My name for the round 7 colour (#A1B2C3) on Plate № 14: **Dusty Plum**'
  );
  expect(nameCommentText('Dusty Plum', 'Plate № 14', '#a1b2c3', 7, { name: 'Moss', how: 'named' })).toBe(
    'My name for the round 7 colour (#A1B2C3), now called Moss, on Plate № 14: **Dusty Plum**'
  );
  expect(nameCommentText('Dusty Plum', 'Plate № 14', '#a1b2c3', 7, { name: 'Moss', how: 'near' })).toBe(
    'My name for the round 7 colour (#A1B2C3), nearest name Moss, on Plate № 14: **Dusty Plum**'
  );
  expect(nameCommentText('Dusty Plum', 'Plate № 14', '#a1b2c3', 7, { name: 'Old Brass', how: 'crowned' })).toBe(
    'My name for the round 7 colour (#A1B2C3), crowned Old Brass, on Plate № 14: **Dusty Plum**'
  );
});
