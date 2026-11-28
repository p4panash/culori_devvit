import { expect, test } from 'vitest';
import { checkMessage, scoreLine, shareComment, shareLines } from './share';
import { generatePlate } from './engine/plate';

test('score line, comment and share sheet', () => {
  const plate = generatePlate('2026-11-26');
  const correct = Array.from({ length: 16 }, (_, i) => i !== 5);
  const run = { correct, score: 2410, lit: 11, ms: 108_000 };
  expect(scoreLine(plate, run)).toBe('2,410 points · 11/16 colours · 1:48');
  expect(shareComment(plate, run, '')).toBe('**2,410** points · **11/16** colours · **1:48**');
  expect(shareComment(plate, run, 'Missed the teal!')).toBe(
    '**2,410** points · **11/16** colours · **1:48**\n\nMissed the teal!'
  );
  expect(shareLines(plate, 'Culori')).toEqual([
    'Culori · Plate № 4',
    'A new plate of colours every day on r/Culori. How many can you match?',
  ]);
  expect(shareComment(plate, run, 'x')).not.toMatch(/—|streak/);
});

test('messages: one line, short, no links, no markdown blocks', () => {
  expect(checkMessage('  so   close\n\nagain ')).toEqual({ ok: true, text: 'so close again' });
  expect(checkMessage('')).toEqual({ ok: true, text: '' });
  expect(checkMessage('x'.repeat(141))).toEqual({ ok: false, error: 'length' });
  expect(checkMessage('x'.repeat(140)).ok).toBe(true);
  for (const link of ['see https://a.b', 'www.spam.io', '[hi](x)', 'go to culori.gg']) {
    expect(checkMessage(link)).toEqual({ ok: false, error: 'link' });
  }
  expect(checkMessage('# huge')).toEqual({ ok: true, text: '\\# huge' });
  expect(checkMessage('> quote')).toEqual({ ok: true, text: '\\> quote' });
});
