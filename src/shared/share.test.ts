import { expect, test } from 'vitest';
import {
  MISS_SQUARE,
  checkMessage,
  scoreLine,
  shareComment,
  shareLines,
  squareFor,
} from './share';
import { generatePlate } from './engine/plate';

test('nearest square by hue', () => {
  expect(squareFor('#D23A3A')).toBe('🟥');
  expect(squareFor('#E8892B')).toBe('🟧');
  expect(squareFor('#E9CF4A')).toBe('🟨');
  expect(squareFor('#4FA65A')).toBe('🟩');
  expect(squareFor('#3C82D8')).toBe('🟦');
  expect(squareFor('#8A5CC8')).toBe('🟪');
  expect(squareFor('#E4E4E2')).toBe('⬜');
});

test('score line, comment and share sheet', () => {
  const plate = generatePlate('2026-11-26');
  const correct = Array.from({ length: 12 }, (_, i) => i !== 5);
  const run = { correct, score: 2410, lit: 11, ms: 108_000 };
  expect(scoreLine(plate, run)).toBe('2,410 points · 11/12 colours · 1:48');
  expect(shareComment(plate, run, '')).toBe(
    '**2,410** points · **11/12** colours · **1:48**'
  );
  expect(shareComment(plate, run, 'Missed the teal!')).toBe(
    '**2,410** points · **11/12** colours · **1:48**\n\nMissed the teal!'
  );
  const lines = shareLines(plate, run);
  expect(lines.slice(0, 2)).toEqual([
    'Culori · Plate № 4',
    '2,410 points · 11/12 colours · 1:48',
  ]);
  expect(lines).toHaveLength(5);
  expect([...(lines[3] ?? '')][1]).toBe(MISS_SQUARE);
  expect(shareComment(plate, run, 'x')).not.toMatch(/—|streak/);
});

test('messages: one line, short, no links, no markdown blocks', () => {
  expect(checkMessage('  so   close\n\nagain ')).toEqual({
    ok: true,
    text: 'so close again',
  });
  expect(checkMessage('')).toEqual({ ok: true, text: '' });
  expect(checkMessage('x'.repeat(141))).toEqual({ ok: false, error: 'length' });
  expect(checkMessage('x'.repeat(140)).ok).toBe(true);
  for (const link of [
    'see https://a.b',
    'www.spam.io',
    '[hi](x)',
    'go to culori.gg',
  ]) {
    expect(checkMessage(link)).toEqual({ ok: false, error: 'link' });
  }
  expect(checkMessage('# huge')).toEqual({ ok: true, text: '\\# huge' });
  expect(checkMessage('> quote')).toEqual({ ok: true, text: '\\> quote' });
});
