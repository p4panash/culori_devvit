import { expect, vi } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { plateDateAt } from '../../shared/engine/calendar';
import { ensurePlate, plateNumberFor } from '../core/plates';
import { recordPick, startRun } from '../core/runs';
import { CALIB_PLATE_FORM, CALIB_REPORT_FORM, forms, menu } from './menu';

const test = createDevvitTest();
vi.setConfig({ testTimeout: 60_000 });

const DAY = '2026-11-24';
const OPEN = Date.parse(`${DAY}T12:00:00Z`);

const call = async (
  router: typeof menu,
  path: string,
  body: unknown = {}
): Promise<Record<string, unknown>> => {
  const res = await router.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const out: unknown = await res.json();
  if (typeof out !== 'object' || out === null) throw new Error('not an object');
  return Object.fromEntries(Object.entries(out));
};

test('the menu item asks for a plate, defaulting to the live one', async () => {
  const res = await call(menu, '/calibration-report');
  expect(res.showForm).toMatchObject({
    name: CALIB_PLATE_FORM,
    form: {
      title: 'Calibration report',
      fields: [
        {
          name: 'plate',
          defaultValue: String(plateNumberFor(plateDateAt(Date.now()))),
        },
      ],
    },
  });
});

test('the report shows one read-only line per round', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const plate = await ensurePlate(DAY);
  await startRun(plate, 't2_a', OPEN);
  const r1 = plate.rounds[0];
  if (r1 === undefined) throw new Error('no round');
  await recordPick(plate, 't2_a', 'a', OPEN + 3000, { round: 0, choice: r1.answer, ms: 2500 });

  const res = await call(forms, '/calibration-plate', { plate: String(plate.number) });
  expect(res.showForm).toMatchObject({
    name: CALIB_REPORT_FORM,
    form: { title: `Plate № ${plate.number} calibration` },
  });
  const form: unknown = Reflect.get(Object(res.showForm), 'form');
  const fields: unknown = Reflect.get(Object(form), 'fields');
  if (!Array.isArray(fields)) throw new Error('no fields');
  expect(fields).toHaveLength(16);
  expect(fields[0]).toMatchObject({
    type: 'string',
    disabled: true,
    defaultValue: expect.stringMatching(/^1\/1 right \(100%\) · target \d+%, sim \d+% · median 2\.5 s$/),
  });
  expect(fields[1]).toMatchObject({ defaultValue: expect.stringMatching(/^No answers yet/) });
});

test('an unknown plate gets a toast', async () => {
  expect(await call(forms, '/calibration-plate', { plate: '9999' })).toEqual({
    showToast: 'No plate 9999',
  });
  expect(await call(forms, '/calibration-plate', { plate: 'abc' })).toEqual({
    showToast: 'No plate abc',
  });
});
