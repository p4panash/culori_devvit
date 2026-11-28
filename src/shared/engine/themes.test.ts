/**
 * M9 engine (PLAN §9.13, §9.57, §9.61): colour themes on Monday to Thursday,
 * crowned colours as match goals through an append-only pool, and resumable
 * generation. Plates with no theme and no pool must stay byte-identical (the
 * golden hash in plate.test.ts guards that).
 */
import { describe, expect, it } from 'vitest';
import { THEMED_WEEKDAYS } from '../config';
import { deltaEOKHex, hexToOklch } from '../color/oklab';
import { isInGamut } from '../color/gamut';
import { addDays } from './calendar';
import { generateFrom, generatePlate } from './plate';
import { goalColors } from './rounds/match';
import { validatePlate } from './validate';
import { NAMED_COLORS } from '../palette';
import { THEMES, themeById } from '../themes';
import { MIX_ID, RANDOM_ID, THEME_SWATCHES, candidateView } from '../vote';
import { oklchToHex } from '../color/oklab';

/** Ring colours at dawn's L and C, every 7°: a stand-in for crowned colours. */
const CROWNED = Array.from({ length: 50 }, (_, i) => oklchToHex({ l: 0.72, c: 0.12, h: (i * 7.2) % 360 }));

describe('themes', () => {
  it('every theme has 20 or more colours, all in gamut, none two alike, names unique and short', () => {
    expect(THEMES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      expect(t.colours.length, t.id).toBeGreaterThanOrEqual(20);
      expect(new Set(t.colours.map((c) => c.name)).size, t.id).toBe(t.colours.length);
      for (const c of t.colours) {
        expect(isInGamut(hexToOklch(c.hex), 1e-4), `${t.id} ${c.name}`).toBe(true);
        expect(c.name.split(' ').length, c.name).toBeLessThanOrEqual(3);
      }
      for (let i = 0; i < t.colours.length; i++) {
        for (let j = i + 1; j < t.colours.length; j++) {
          const a = t.colours[i];
          const b = t.colours[j];
          if (a === undefined || b === undefined) continue;
          expect(deltaEOKHex(a.hex, b.hex), `${t.id}: ${a.name} / ${b.name}`).toBeGreaterThanOrEqual(0.03);
        }
      }
    }
  });

  it('a themed Monday to Thursday takes every match goal from the theme, and validates', () => {
    for (const id of ['sunflower', 'pop80s', 'night']) {
      const theme = themeById(id);
      if (theme === undefined) throw new Error(id);
      const allowed = new Set(theme.colours.map((c) => c.hex.toUpperCase()));
      for (let i = 0; i < THEMED_WEEKDAYS; i++) {
        const plate = generatePlate(addDays('2026-11-30', i), { theme: id });
        expect(plate.theme).toBe(id);
        expect(validatePlate(plate).ok, `${id} ${plate.date}`).toBe(true);
        for (const r of plate.rounds) {
          if (r.kind === 'match') expect(allowed.has(r.goal.hex.toUpperCase()), `${id} ${plate.date} r${r.slot}`).toBe(true);
        }
      }
    }
  }, 180_000);

  it('Friday to Sunday ignore the theme: the plate is exactly the unthemed one', () => {
    for (const date of ['2026-12-04', '2026-12-05', '2026-12-06']) {
      const themed = generatePlate(date, { theme: 'sunflower' });
      expect('theme' in themed).toBe(false);
      expect(JSON.stringify(themed)).toBe(JSON.stringify(generatePlate(date)));
    }
  }, 60_000);

  it('the validator refuses a goal outside the theme and a theme on a Friday', () => {
    const plate = generatePlate('2026-11-30', { theme: 'berry' });
    expect(validatePlate({ ...plate, theme: 'sunflower' }).ok).toBe(false);
    const fri = generatePlate('2026-12-04');
    expect(validatePlate({ ...fri, theme: 'berry' }).ok).toBe(false);
  }, 60_000);

  it('an unknown theme is an error', () => {
    expect(() => generatePlate('2026-11-30', { theme: 'nope' })).toThrow(/Unknown theme/);
  });

  it('the vote draws a theme as its swatches, Random as none, Mix from several themes', () => {
    const sun = candidateView('sunflower');
    expect(sun).toMatchObject({ kind: 'theme', name: 'Sunflower' });
    expect(sun?.swatches).toHaveLength(THEME_SWATCHES);
    expect(candidateView(RANDOM_ID)).toMatchObject({ kind: 'random', swatches: [] });
    const mix = candidateView(MIX_ID);
    expect(mix?.kind).toBe('mix');
    const owners = new Set(mix?.swatches.map((h) => THEMES.find((t) => t.colours.some((c) => c.hex === h))?.id));
    expect(owners.size).toBeGreaterThanOrEqual(4);
    expect(candidateView('nope')).toBeNull();
  });
});

describe('the crowned pool', () => {
  it('no pool is the static pool, colour for colour', () => {
    expect(goalColors()).toBe(NAMED_COLORS);
    expect(goalColors([])).toBe(NAMED_COLORS);
  });

  it('crowned colours join after the static ones, deduplicated, with their pool index', () => {
    const first = NAMED_COLORS[0]?.hex ?? '';
    const g = goalColors([first, '#123456', '#123456', '#abcdef']);
    expect(g).toHaveLength(NAMED_COLORS.length + 2);
    expect(g.at(-2)).toEqual({ hex: '#123456', name: '', pool: 1 });
    expect(g.at(-1)).toEqual({ hex: '#ABCDEF', name: '', pool: 3 });
  });

  it('a plate with a pool records its version, draws pool goals by index with no name, and reproduces', () => {
    const dates = Array.from({ length: 4 }, (_, i) => addDays('2026-11-23', i));
    let fromPool = 0;
    for (const date of dates) {
      const plate = generatePlate(date, { pool: CROWNED });
      expect(plate.poolVersion).toBe(CROWNED.length);
      expect(validatePlate(plate).ok).toBe(true);
      expect(JSON.stringify(generatePlate(date, { pool: CROWNED }))).toBe(JSON.stringify(plate));
      for (const r of plate.rounds) {
        if (r.kind !== 'match' || r.goalPool === undefined) continue;
        fromPool++;
        expect(r.goalName).toBeNull();
        expect(CROWNED[r.goalPool]?.toUpperCase()).toBe(r.goal.hex.toUpperCase());
      }
    }
    expect(fromPool).toBeGreaterThan(0);
  }, 60_000);

  it('a plate without a pool has no poolVersion field at all', () => {
    const plate = generatePlate('2026-11-23');
    expect('poolVersion' in plate).toBe(false);
    expect(plate.rounds.some((r) => 'goalPool' in r)).toBe(false);
  });
});

describe('resumable generation', () => {
  it('run from 0 it finds what generatePlate finds, and resuming after a pause does too', () => {
    // 8 Dec (a Fan day) builds at attempt 27, so it can pause on the way.
    const date = '2026-12-08';
    const whole = generatePlate(date);
    expect(whole.attempt).toBeGreaterThan(0);
    const all = generateFrom(date, {}, 0, () => false);
    expect(all.kind === 'plate' && JSON.stringify(all.plate)).toBe(JSON.stringify(whole));

    let step = generateFrom(date, {}, 0, () => true);
    let calls = 1;
    while (step.kind === 'paused') {
      step = generateFrom(date, {}, step.next, () => true);
      calls++;
    }
    expect(calls).toBe(whole.attempt + 1);
    expect(step.kind === 'plate' && JSON.stringify(step.plate)).toBe(JSON.stringify(whole));
  }, 180_000);
});
