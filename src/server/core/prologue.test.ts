import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { generatePlate } from '../../shared/engine/plate';
import { markPrologue, needsPrologue } from './prologue';
import { startRun } from './runs';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const thu = generatePlate('2026-11-26');
const fri = generatePlate('2026-11-27');

test('a first-timer gets it on Friday to Sunday, not Monday to Thursday', async () => {
  expect(await needsPrologue(fri, 't2_new')).toBe(true);
  expect(await needsPrologue(thu, 't2_new')).toBe(false);
});

test('never after a run has started, or once it has been shown', async () => {
  await startRun(thu, 't2_played', Date.parse('2026-11-26T10:00:00Z'));
  expect(await needsPrologue(fri, 't2_played')).toBe(false);
  await markPrologue('t2_shown', Date.parse('2026-11-27T10:00:00Z'));
  expect(await needsPrologue(fri, 't2_shown')).toBe(false);
});
