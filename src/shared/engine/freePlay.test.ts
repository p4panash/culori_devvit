import { expect, test } from 'vitest';
import { FREE_LEVELS, FREE_START_LEVEL, freeRound, freeStep } from './freePlay';

test('every level makes match and harmony rounds with its chip count', () => {
  FREE_LEVELS.forEach((lv, level) => {
    for (let n = 0; n < 8; n++) {
      const r = freeRound('t', n, level, []);
      expect(r).not.toBeNull();
      if (r === null) continue;
      expect(r.kind).toBe(n % 2 === 0 ? 'match' : 'harmony');
      expect(r.choices).toHaveLength(lv.chips);
      expect(r.answer).toBeGreaterThanOrEqual(0);
      expect(r.answer).toBeLessThan(r.choices.length);
    }
  });
});

test('the same seed makes the same rounds; another seed, others', () => {
  expect(freeRound('a', 3, 1, [])).toEqual(freeRound('a', 3, 1, []));
  expect(freeRound('a', 2, 1, [])?.choices).not.toEqual(freeRound('b', 2, 1, [])?.choices);
});

test('three right in a row step up, a miss steps down, within the levels', () => {
  let s = { level: FREE_START_LEVEL, run: 0 };
  s = freeStep(s, true);
  s = freeStep(s, true);
  expect(s.level).toBe(FREE_START_LEVEL);
  s = freeStep(s, true);
  expect(s).toEqual({ level: FREE_START_LEVEL + 1, run: 0 });
  s = freeStep(s, false);
  expect(s).toEqual({ level: FREE_START_LEVEL, run: 0 });
  expect(freeStep({ level: 0, run: 2 }, false)).toEqual({ level: 0, run: 0 });
  const top = FREE_LEVELS.length - 1;
  expect(freeStep({ level: top, run: 2 }, true)).toEqual({ level: top, run: 0 });
});
