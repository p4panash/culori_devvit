/**
 * Flair (M10): what is earned, the opt-in asked once, the colour of the
 * latest award, updates while worn, and soft failure when Reddit refuses.
 */
import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { redis } from '@devvit/web/server';
import { generatePlate } from '../../shared/engine/plate';
import { chooseFlair, flairFg, flairText, forgetFlair, getFlair, refreshFlair, tierOf, type FlairPort } from './flair';
import { keys } from './keys';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

type FakeFlair = FlairPort & { worn: Map<string, string>; calls: number; refuse: boolean };

const fakeFlair = (): FakeFlair => {
  const fake: FakeFlair = {
    worn: new Map(),
    calls: 0,
    refuse: false,
    set: async (username, text, bg, fg) => {
      fake.calls++;
      if (fake.refuse) throw new Error('flair disabled');
      fake.worn.set(username, `${text}|${bg}|${fg}`);
    },
    remove: async (username) => {
      fake.worn.delete(username);
    },
  };
  return fake;
};

const sat = generatePlate('2026-11-28');
const sun = generatePlate('2026-11-29');

test('the text: tiers from the best streak, then the bosses', () => {
  expect(tierOf(9)).toBe(0);
  expect(tierOf(10)).toBe(10);
  expect(tierOf(45)).toBe(30);
  expect(tierOf(120)).toBe(100);
  expect(flairText(0, 0)).toBeNull();
  expect(flairText(10, 0)).toBe('10 days');
  expect(flairText(0, 1)).toBe('1 Sunday plate');
  expect(flairText(30, 3)).toBe('30 days · 3 Sunday plates');
});

test('the text colour has the better contrast', () => {
  expect(flairFg('#ffffff')).toBe('dark');
  expect(flairFg('#f2d64b')).toBe('dark');
  expect(flairFg('#000000')).toBe('light');
  expect(flairFg('#3b3f9c')).toBe('light');
});

test('nothing earned: no flair, and turning it on does nothing', async () => {
  const port = fakeFlair();
  expect(await getFlair('t2_none')).toBeNull();
  expect(await chooseFlair('t2_none', 'none', true, port)).toEqual({ flair: null, applied: false });
  expect(port.calls).toBe(0);
});

test('a 10-day streak is offered once, in that plate colour, and worn on yes', async () => {
  const port = fakeFlair();
  await redis.hSet(keys.user('t2_a'), { bestStreak: '10' });
  const view = await refreshFlair(sat, 't2_a', 'a', port);
  expect(view).toEqual({ state: 'unasked', text: '10 days', bg: sat.featured, fg: flairFg(sat.featured) });
  expect(port.calls).toBe(0);

  const on = await chooseFlair('t2_a', 'a', true, port);
  expect(on.applied).toBe(true);
  expect(on.flair?.state).toBe('on');
  expect(port.worn.get('a')).toBe(`10 days|${sat.featured}|${flairFg(sat.featured)}`);
});

test('while worn, a boss updates it with the boss colour; unchanged, no call', async () => {
  const port = fakeFlair();
  await redis.hSet(keys.user('t2_b'), { bestStreak: '12' });
  await refreshFlair(sat, 't2_b', 'b', port);
  await chooseFlair('t2_b', 'b', true, port);
  const calls = port.calls;
  await refreshFlair(sat, 't2_b', 'b', port);
  expect(port.calls).toBe(calls);

  await redis.hSet(keys.user('t2_b'), { bosses: '1' });
  await refreshFlair(sun, 't2_b', 'b', port);
  expect(port.worn.get('b')).toBe(`10 days · 1 Sunday plate|${sun.featured}|${flairFg(sun.featured)}`);
});

test('Reddit refusing: nothing is stored, the offer stays', async () => {
  const port = fakeFlair();
  port.refuse = true;
  await redis.hSet(keys.user('t2_c'), { bosses: '1' });
  await refreshFlair(sun, 't2_c', 'c', port);
  const res = await chooseFlair('t2_c', 'c', true, port);
  expect(res.applied).toBe(false);
  expect((await getFlair('t2_c'))?.state).toBe('unasked');
});

test('no thanks is remembered, takes it off, and stops updates', async () => {
  const port = fakeFlair();
  await redis.hSet(keys.user('t2_d'), { bestStreak: '30', name: 'd' });
  await refreshFlair(sat, 't2_d', 'd', port);
  await chooseFlair('t2_d', 'd', true, port);
  await chooseFlair('t2_d', 'd', false, port);
  expect(port.worn.has('d')).toBe(false);
  expect((await getFlair('t2_d'))?.state).toBe('off');

  const calls = port.calls;
  await redis.hSet(keys.user('t2_d'), { bosses: '1' });
  await refreshFlair(sun, 't2_d', 'd', port);
  expect(port.calls).toBe(calls);
});

test('a reset takes it off and asks again', async () => {
  const port = fakeFlair();
  await redis.hSet(keys.user('t2_e'), { bestStreak: '10', name: 'e' });
  await refreshFlair(sat, 't2_e', 'e', port);
  await chooseFlair('t2_e', 'e', true, port);
  await forgetFlair('t2_e', port);
  expect(port.worn.has('e')).toBe(false);
  expect((await getFlair('t2_e'))?.state).toBe('unasked');
});
